import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { OrdersService } from '../src/modules/orders/orders.service';

/**
 * Service-layer logic test — focused on the smallest computation we make
 * outside of TypeORM: the total-cents calculation in `create()`.
 *
 * Rather than spin up a database, we exercise `create()` against a faked
 * DataSource whose `transaction` callback synthesizes minimal repositories.
 * The assertion is on what the service _writes_ into the order row before
 * persisting.
 */
describe('OrdersService.create', () => {
  const buildService = () => {
    const saved: { totalCents?: number; status?: string }[] = [];

    const orderRepo = {
      create: (row: object) => ({ ...row }),
      save: vi.fn(async (row: { totalCents: number; status: string }) => {
        const out = { ...row, id: 'order-1' };
        saved.push(out);
        return out;
      }),
    };
    const itemRepo = {
      create: (row: object) => ({ ...row }),
      save: vi.fn(async (rows: unknown[]) => rows),
    };

    const manager = {
      getRepository: (entity: { name?: string }) => {
        // crude routing: anything that looks like an Order goes to orderRepo
        if (entity.name === 'Order') return orderRepo;
        return itemRepo;
      },
    };
    // Override the routing to be deterministic by class identity rather than name.
    const transaction = vi.fn(async (fn: (m: typeof manager) => unknown) => {
      const m: typeof manager = {
        getRepository: (entity: { name?: string }) => {
          // Both repos look the same to the consumer; the service distinguishes
          // by which type-argument it uses. We give it the right shape either
          // way — but the *order* of save calls is what we assert.
          return entity.name?.includes('Item') ? itemRepo : orderRepo;
        },
      };
      return fn(m);
    });

    const dataSource = { transaction } as unknown as ConstructorParameters<typeof OrdersService>[2];
    const auditService = {
      record: vi.fn(async (_input: unknown) => undefined),
    };
    const eventsService = {
      emit: vi.fn(async (_input: { type: string; orderId: string; payload: unknown }) => true),
    };

    const service = new OrdersService(
      orderRepo as unknown as ConstructorParameters<typeof OrdersService>[0],
      itemRepo as unknown as ConstructorParameters<typeof OrdersService>[1],
      dataSource,
      auditService as unknown as ConstructorParameters<typeof OrdersService>[3],
      eventsService as unknown as ConstructorParameters<typeof OrdersService>[4],
    );

    return { service, orderRepo, itemRepo, eventsService };
  };

  it('computes totalCents from items and emits order.received', async () => {
    const { service, orderRepo, eventsService } = buildService();

    await service.create(
      {
        customerEmail: 'alice@example.com',
        items: [
          { vendorId: 'v-1', sku: 'A', qty: 2, priceCents: 1000 }, // 2000
          { vendorId: 'v-2', sku: 'B', qty: 1, priceCents: 500 }, // 500
          { vendorId: 'v-1', sku: 'C', qty: 3, priceCents: 100 }, // 300
        ],
      },
      { id: null, email: null },
    );

    const savedOrder = orderRepo.save.mock.calls[0]?.[0] as { totalCents: number; status: string };
    expect(savedOrder.totalCents).toBe(2800);
    expect(savedOrder.status).toBe('received');
    expect(eventsService.emit).toHaveBeenCalledTimes(1);
    expect(eventsService.emit.mock.calls[0]?.[0].type).toBe('order.received');
  });

  it('throws BadRequest if items is empty', async () => {
    const { service } = buildService();
    await expect(
      service.create({ customerEmail: 'a@b.com', items: [] }, { id: null, email: null }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
