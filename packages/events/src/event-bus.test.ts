import { describe, expect, it } from 'vitest';

import { EventBus } from './event-bus';
import { deriveIdempotencyKey } from './idempotency';

import type { OrderReceivedEvent } from '@relay/types';

function makeOrderReceived(overrides: Partial<OrderReceivedEvent> = {}): OrderReceivedEvent {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    type: 'order.received',
    orderId: 'order-1',
    occurredAt: new Date('2026-06-01T00:00:00Z').toISOString(),
    idempotencyKey: deriveIdempotencyKey({ type: 'order.received', orderId: 'order-1' }),
    payload: {
      customerEmail: 'alice@example.com',
      totalCents: 12_000,
      itemCount: 2,
    },
    ...overrides,
  };
}

describe('EventBus', () => {
  it('delivers events to a registered handler', async () => {
    const bus = new EventBus();
    const received: string[] = [];

    bus.on('order.received', (e) => {
      received.push(e.orderId);
    });

    await bus.publish(makeOrderReceived());

    expect(received).toEqual(['order-1']);
  });

  it('does not throw when there are no handlers', async () => {
    const bus = new EventBus();
    await expect(bus.publish(makeOrderReceived())).resolves.toBeUndefined();
  });

  it('runs handlers in parallel and waits for all of them', async () => {
    const bus = new EventBus();
    const finished: string[] = [];

    bus.on('order.received', async () => {
      await new Promise((r) => setTimeout(r, 30));
      finished.push('slow');
    });
    bus.on('order.received', async () => {
      finished.push('fast');
    });

    await bus.publish(makeOrderReceived());

    expect(finished).toContain('fast');
    expect(finished).toContain('slow');
    expect(finished).toHaveLength(2);
  });

  it('throws an AggregateError when a handler rejects', async () => {
    const bus = new EventBus();
    bus.on('order.received', () => {
      throw new Error('boom');
    });

    await expect(bus.publish(makeOrderReceived())).rejects.toBeInstanceOf(AggregateError);
  });

  it('unsubscribe removes the handler', async () => {
    const bus = new EventBus();
    let calls = 0;
    const off = bus.on('order.received', () => {
      calls += 1;
    });

    await bus.publish(makeOrderReceived());
    off();
    await bus.publish(makeOrderReceived());

    expect(calls).toBe(1);
    expect(bus.handlerCount('order.received')).toBe(0);
  });
});

describe('deriveIdempotencyKey', () => {
  it('produces a stable key from the same parts', () => {
    const a = deriveIdempotencyKey({ type: 'order.received', orderId: 'o-1' });
    const b = deriveIdempotencyKey({ type: 'order.received', orderId: 'o-1' });
    expect(a).toBe(b);
    expect(a).toBe('order.received:o-1');
  });

  it('differentiates by vendorId', () => {
    const a = deriveIdempotencyKey({
      type: 'fulfillment.created',
      orderId: 'o-1',
      vendorId: 'v-a',
    });
    const b = deriveIdempotencyKey({
      type: 'fulfillment.created',
      orderId: 'o-1',
      vendorId: 'v-b',
    });
    expect(a).not.toBe(b);
  });
});
