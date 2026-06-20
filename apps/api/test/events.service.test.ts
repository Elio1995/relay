import { EventBus } from '@relay/events';
import { describe, expect, it, vi } from 'vitest';

import { EventsService } from '../src/modules/events/events.service';

import type { OrderEvent } from '../src/modules/events/order-event.entity';

/**
 * Idempotency contract test.
 *
 * EventsService is the bottleneck for every event that gets emitted by the
 * service. If a re-emit of the same logical event ever produces two
 * order_events rows OR two bus publishes, we've lost the idempotency story.
 *
 * Strategy: hand the service a fake repository that records every find/save
 * call. Emit the same event twice. Assert that the second emit returns false,
 * the bus is only published to once, and the audit service is only called
 * once.
 */
describe('EventsService.emit (idempotency)', () => {
  const buildService = () => {
    const stored = new Map<string, Partial<OrderEvent>>();

    const repo = {
      findOne: vi.fn(async (args: { where: { idempotencyKey: string } }) => {
        return stored.get(args.where.idempotencyKey) ?? null;
      }),
      save: vi.fn(async (row: Partial<OrderEvent>) => {
        if (row.idempotencyKey) stored.set(row.idempotencyKey, row);
        return row;
      }),
      create: vi.fn((row: Partial<OrderEvent>) => row),
    };

    const auditRecord = vi.fn(async () => undefined);
    const auditService = { record: auditRecord } as unknown as ConstructorParameters<
      typeof EventsService
    >[1];

    const logger = {
      log: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    } as unknown as ConstructorParameters<typeof EventsService>[2];

    const bus = new EventBus();
    const publishSpy = vi.spyOn(bus, 'publish');

    const service = new EventsService(
      repo as unknown as ConstructorParameters<typeof EventsService>[0],
      auditService,
      logger,
      bus,
    );

    return { service, repo, auditRecord, publishSpy };
  };

  it('emits exactly once for the same logical event', async () => {
    const { service, repo, auditRecord, publishSpy } = buildService();

    const first = await service.emit({
      type: 'order.received',
      orderId: 'order-1',
      payload: { customerEmail: 'a@b.com', totalCents: 100, itemCount: 1 },
      keyParts: {},
    });
    expect(first).toBe(true);

    const second = await service.emit({
      type: 'order.received',
      orderId: 'order-1',
      payload: { customerEmail: 'a@b.com', totalCents: 100, itemCount: 1 },
      keyParts: {},
    });
    expect(second).toBe(false);

    expect(repo.save).toHaveBeenCalledTimes(1);
    expect(publishSpy).toHaveBeenCalledTimes(1);
    expect(auditRecord).toHaveBeenCalledTimes(1);
  });

  it('treats different vendorIds as different events', async () => {
    const { service, repo } = buildService();

    await service.emit({
      type: 'fulfillment.created',
      orderId: 'order-1',
      payload: { fulfillmentId: 'f-1', vendorId: 'v-1', itemCount: 1 },
      keyParts: { vendorId: 'v-1' },
    });
    await service.emit({
      type: 'fulfillment.created',
      orderId: 'order-1',
      payload: { fulfillmentId: 'f-2', vendorId: 'v-2', itemCount: 1 },
      keyParts: { vendorId: 'v-2' },
    });

    expect(repo.save).toHaveBeenCalledTimes(2);
  });
});
