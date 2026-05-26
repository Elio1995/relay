/**
 * The event topology.
 *
 * Every event in Relay is a discriminated-union member of `RelayEvent`, keyed
 * by `type`. This is the single source of truth — the bus, the handlers, and
 * the audit log all consume the same shape.
 *
 * Naming: `<entity>.<verb-past-tense>` (e.g. `order.received`, not `OrderReceived`
 * or `order:receive`). The convention matches how this would map to a Pub/Sub
 * topic name in production.
 */

export const EVENT_TYPES = [
  'order.received',
  'order.split',
  'order.dispatched',
  'order.completed',
  'order.failed',
  'fulfillment.created',
  'fulfillment.dispatched',
  'fulfillment.delivered',
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

interface EventEnvelope<T extends EventType, P> {
  /** Unique event id (uuid v4). */
  id: string;
  /** Discriminator. */
  type: T;
  /** The order this event relates to. */
  orderId: string;
  /** ISO-8601 timestamp the event occurred (set by the emitter, not the handler). */
  occurredAt: string;
  /**
   * Idempotency key — a deterministic string derived from the source operation.
   * Handlers MUST check this against the persisted log before processing.
   * Re-emitting the same logical event must use the same key.
   */
  idempotencyKey: string;
  /** Domain-specific payload. */
  payload: P;
}

export type OrderReceivedEvent = EventEnvelope<
  'order.received',
  {
    customerEmail: string;
    totalCents: number;
    itemCount: number;
  }
>;

export type OrderSplitEvent = EventEnvelope<
  'order.split',
  {
    fulfillmentIds: string[];
    vendorIds: string[];
  }
>;

export type OrderDispatchedEvent = EventEnvelope<
  'order.dispatched',
  {
    fulfillmentCount: number;
  }
>;

export type OrderCompletedEvent = EventEnvelope<
  'order.completed',
  {
    fulfillmentCount: number;
  }
>;

export type OrderFailedEvent = EventEnvelope<
  'order.failed',
  {
    reason: string;
  }
>;

export type FulfillmentCreatedEvent = EventEnvelope<
  'fulfillment.created',
  {
    fulfillmentId: string;
    vendorId: string;
    itemCount: number;
  }
>;

export type FulfillmentDispatchedEvent = EventEnvelope<
  'fulfillment.dispatched',
  {
    fulfillmentId: string;
    vendorId: string;
  }
>;

export type FulfillmentDeliveredEvent = EventEnvelope<
  'fulfillment.delivered',
  {
    fulfillmentId: string;
    vendorId: string;
  }
>;

export type RelayEvent =
  | OrderReceivedEvent
  | OrderSplitEvent
  | OrderDispatchedEvent
  | OrderCompletedEvent
  | OrderFailedEvent
  | FulfillmentCreatedEvent
  | FulfillmentDispatchedEvent
  | FulfillmentDeliveredEvent;

export type EventOfType<T extends EventType> = Extract<RelayEvent, { type: T }>;
