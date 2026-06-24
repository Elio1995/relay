/**
 * Minimal in-process event bus.
 *
 * Why not Node's built-in EventEmitter? Two reasons:
 *   1. We want async handlers awaited end-to-end. EventEmitter swallows
 *      rejections silently — a footgun for an event-driven service.
 *   2. We want the same shape that maps cleanly to GCP Pub/Sub later (publish
 *      returns a promise, subscribers receive a typed envelope). Swapping this
 *      bus for `@google-cloud/pubsub` should be one file's worth of work.
 *
 * Semantics:
 *   - publish() is awaited until every registered handler has either resolved
 *     or rejected. In production with Pub/Sub, publish() would resolve as soon
 *     as the message is ack'd by the broker — this synchronous fan-out is a
 *     local-only convenience that makes tests deterministic.
 *   - Handler errors are logged and re-thrown to the publisher. There's no
 *     retry policy — handlers are responsible for being idempotent and the
 *     audit log records what was attempted.
 */

import type { EventOfType, EventType, RelayEvent } from '@relay/types';

export type EventHandler<T extends EventType> = (event: EventOfType<T>) => Promise<void> | void;

export interface EventBusLogger {
  info: (msg: string, meta?: Record<string, unknown>) => void;
  warn: (msg: string, meta?: Record<string, unknown>) => void;
  error: (msg: string, meta?: Record<string, unknown>) => void;
}

const noopLogger: EventBusLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

export class EventBus {
  private readonly handlers = new Map<EventType, EventHandler<EventType>[]>();
  private readonly logger: EventBusLogger;

  constructor(logger: EventBusLogger = noopLogger) {
    this.logger = logger;
  }

  /**
   * Register a handler for a specific event type. Returns an unsubscribe fn
   * so tests can clean up between cases without re-instantiating the bus.
   */
  on<T extends EventType>(type: T, handler: EventHandler<T>): () => void {
    const existing = this.handlers.get(type) ?? [];
    existing.push(handler as unknown as EventHandler<EventType>);
    this.handlers.set(type, existing);

    return () => {
      const list = this.handlers.get(type);
      if (!list) return;
      const idx = list.indexOf(handler as unknown as EventHandler<EventType>);
      if (idx >= 0) {
        list.splice(idx, 1);
      }
    };
  }

  /**
   * Publish an event. Awaits every registered handler in parallel. If any
   * handler rejects, the others still complete, but publish() rejects with an
   * AggregateError so the publisher sees the full picture.
   */
  async publish(event: RelayEvent): Promise<void> {
    const list = this.handlers.get(event.type) ?? [];
    if (list.length === 0) {
      this.logger.warn('event published with no handlers', {
        type: event.type,
        idempotencyKey: event.idempotencyKey,
      });
      return;
    }

    this.logger.info('publishing event', {
      type: event.type,
      orderId: event.orderId,
      idempotencyKey: event.idempotencyKey,
      handlers: list.length,
    });

    const results = await Promise.allSettled(
      list.map(async (h) => h(event as EventOfType<typeof event.type>)),
    );

    const failures = results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
    if (failures.length > 0) {
      this.logger.error('event handler(s) failed', {
        type: event.type,
        idempotencyKey: event.idempotencyKey,
        failures: failures.map((f) => (f instanceof Error ? f.message : String(f))),
      });
      throw new AggregateError(failures, `handler(s) failed for ${event.type}`);
    }
  }

  /** Test/inspection helper: how many handlers are wired to a given event. */
  handlerCount(type: EventType): number {
    return this.handlers.get(type)?.length ?? 0;
  }
}
