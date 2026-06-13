/**
 * Seed script.
 *
 * Creates a deterministic set of vendors and a handful of orders in various
 * states so the console has something to render the first time you open it.
 *
 * Run: pnpm db:seed
 *
 * Idempotent: re-running is a no-op for vendors (by slug). Orders are always
 * created fresh so you can re-run after wiping the database without manually
 * cleaning up.
 */
import 'reflect-metadata';
import { Logger } from '@nestjs/common';

import { AppDataSource } from '../src/data-source';
import { ORDER_STATUS_TRANSITIONS } from '../src/common/constants';
import { AuditLog } from '../src/modules/audit/audit-log.entity';
import { Fulfillment } from '../src/modules/fulfillments/fulfillment.entity';
import { OrderEvent } from '../src/modules/events/order-event.entity';
import { Order } from '../src/modules/orders/order.entity';
import { OrderItem } from '../src/modules/orders/order-item.entity';
import { Vendor } from '../src/modules/vendors/vendor.entity';

const logger = new Logger('seed');

interface VendorSeed {
  name: string;
  slug: string;
  active: boolean;
}

interface OrderSeed {
  customerEmail: string;
  /** Final status the seeded order should end up in. */
  status: 'received' | 'splitting' | 'dispatched' | 'completed' | 'failed';
  items: { vendorSlug: string; sku: string; qty: number; priceCents: number }[];
}

const VENDORS: VendorSeed[] = [
  { name: 'Atlas Apparel', slug: 'atlas-apparel', active: true },
  { name: 'Beacon Books', slug: 'beacon-books', active: true },
  { name: 'Cedar Goods', slug: 'cedar-goods', active: true },
];

const ORDERS: OrderSeed[] = [
  {
    customerEmail: 'alice@example.com',
    status: 'completed',
    items: [
      { vendorSlug: 'atlas-apparel', sku: 'TSHIRT-BLACK-M', qty: 2, priceCents: 2500 },
      { vendorSlug: 'beacon-books', sku: 'BOOK-DDD', qty: 1, priceCents: 3500 },
    ],
  },
  {
    customerEmail: 'bob@example.com',
    status: 'dispatched',
    items: [
      { vendorSlug: 'cedar-goods', sku: 'MUG-CERAMIC', qty: 4, priceCents: 1200 },
    ],
  },
  {
    customerEmail: 'carol@example.com',
    status: 'splitting',
    items: [
      { vendorSlug: 'atlas-apparel', sku: 'CAP-NAVY', qty: 1, priceCents: 1800 },
      { vendorSlug: 'beacon-books', sku: 'BOOK-EVENTS', qty: 1, priceCents: 4200 },
      { vendorSlug: 'cedar-goods', sku: 'NOTEBOOK-A5', qty: 3, priceCents: 900 },
    ],
  },
  {
    customerEmail: 'dan@example.com',
    status: 'received',
    items: [
      { vendorSlug: 'cedar-goods', sku: 'PEN-FINELINER', qty: 6, priceCents: 350 },
    ],
  },
  {
    customerEmail: 'erin@example.com',
    status: 'failed',
    items: [
      { vendorSlug: 'atlas-apparel', sku: 'SOCKS-WOOL', qty: 2, priceCents: 1500 },
    ],
  },
];

async function seedVendors(): Promise<Map<string, Vendor>> {
  const repo = AppDataSource.getRepository(Vendor);
  const bySlug = new Map<string, Vendor>();

  for (const v of VENDORS) {
    const existing = await repo.findOne({ where: { slug: v.slug } });
    if (existing) {
      bySlug.set(v.slug, existing);
      logger.log(`vendor ${v.slug} already exists, skipping`);
      continue;
    }
    const saved = await repo.save(repo.create(v));
    bySlug.set(v.slug, saved);
    logger.log(`created vendor ${v.slug}`);
  }

  return bySlug;
}

function isValidTransition(from: string, to: string): boolean {
  const allowed = (ORDER_STATUS_TRANSITIONS as Record<string, string[]>)[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

async function seedOrders(vendors: Map<string, Vendor>): Promise<void> {
  for (const o of ORDERS) {
    await AppDataSource.transaction(async (manager) => {
      const orderRepo = manager.getRepository(Order);
      const itemRepo = manager.getRepository(OrderItem);

      const totalCents = o.items.reduce(
        (sum, item) => sum + item.qty * item.priceCents,
        0,
      );
      const order = await orderRepo.save(
        orderRepo.create({
          customerEmail: o.customerEmail,
          totalCents,
          status: 'received',
        }),
      );

      await itemRepo.save(
        o.items.map((item) => {
          const vendor = vendors.get(item.vendorSlug);
          if (!vendor) {
            throw new Error(`Vendor ${item.vendorSlug} missing from seed`);
          }
          return itemRepo.create({
            orderId: order.id,
            vendorId: vendor.id,
            sku: item.sku,
            qty: item.qty,
            priceCents: item.priceCents,
          });
        }),
      );

      // Walk the status forward in valid steps so we don't paper over the
      // state-machine invariants — even in a seed, an order that ends up
      // "completed" should have moved through "splitting" and "dispatched".
      const path: string[] = ['received'];
      const targets = ['splitting', 'dispatched', 'completed', 'failed'];
      let current = 'received';
      while (current !== o.status) {
        const next = targets.find((t) => isValidTransition(current, t) && t !== current);
        if (!next || next === current) {
          break;
        }
        // Bias toward the requested terminal — if "failed" is the target,
        // jump directly when allowed.
        if (o.status === 'failed' && isValidTransition(current, 'failed')) {
          current = 'failed';
        } else if (isValidTransition(current, o.status)) {
          current = o.status;
        } else {
          current = next;
        }
        path.push(current);
      }
      order.status = current as Order['status'];
      await orderRepo.save(order);

      logger.log(`seeded order ${order.id} ${o.customerEmail} → ${order.status}`);

      // For completed/dispatched orders, attach fulfillments in a sensible
      // state so the console renders something interesting.
      if (order.status === 'completed' || order.status === 'dispatched') {
        const fulfillmentRepo = manager.getRepository(Fulfillment);
        const vendorIds = new Set(o.items.map((i) => vendors.get(i.vendorSlug)?.id ?? ''));
        for (const vid of vendorIds) {
          if (!vid) continue;
          await fulfillmentRepo.save(
            fulfillmentRepo.create({
              orderId: order.id,
              vendorId: vid,
              status: order.status === 'completed' ? 'delivered' : 'shipped',
            }),
          );
        }
      } else if (order.status === 'splitting') {
        const fulfillmentRepo = manager.getRepository(Fulfillment);
        const vendorIds = new Set(o.items.map((i) => vendors.get(i.vendorSlug)?.id ?? ''));
        for (const vid of vendorIds) {
          if (!vid) continue;
          await fulfillmentRepo.save(
            fulfillmentRepo.create({
              orderId: order.id,
              vendorId: vid,
              status: 'pending',
            }),
          );
        }
      }
    });
  }
}

async function main(): Promise<void> {
  await AppDataSource.initialize();
  logger.log('connected to database');

  // Optionally clear prior seed data so re-running starts clean. Leaves
  // vendors alone (they're idempotent by slug); wipes orders, items,
  // fulfillments, events, and audit logs.
  if (process.argv.includes('--reset')) {
    logger.log('--reset flag: wiping orders/fulfillments/events/audit');
    await AppDataSource.getRepository(OrderEvent).delete({});
    await AppDataSource.getRepository(Fulfillment).delete({});
    await AppDataSource.getRepository(OrderItem).delete({});
    await AppDataSource.getRepository(Order).delete({});
    await AppDataSource.getRepository(AuditLog).delete({});
  }

  const vendors = await seedVendors();
  await seedOrders(vendors);

  await AppDataSource.destroy();
  logger.log('done.');
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('seed failed', err);
  process.exit(1);
});
