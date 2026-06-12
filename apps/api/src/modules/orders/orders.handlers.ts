import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { deriveIdempotencyKey, type EventBus } from '@relay/events';
import { Logger as PinoLogger } from 'nestjs-pino';
import { type DataSource } from 'typeorm';

import { EVENT_BUS } from '../events/event-bus.provider';
import { EventsService } from '../events/events.service';
import { FulfillmentsService } from '../fulfillments/fulfillments.service';

import { OrdersService } from './orders.service';

/**
 * The handler set that drives the order lifecycle.
 *
 *   order.received          → split into one fulfillment per vendor + emit
 *                             fulfillment.created
 *   fulfillment.created     → (mock dispatch) transition fulfillment → shipped
 *                             and emit fulfillment.dispatched
 *   fulfillment.dispatched  → check if all fulfillments for the order are
 *                             shipped; if so, transition order → completed
 *
 * Every handler:
 *   1. Computes its idempotency key first.
 *   2. Checks the order_events table — if a row with that key already exists,
 *      we've processed this event before and the handler exits.
 *   3. Otherwise it does its work inside a transaction, including emitting the
 *      next event(s) via EventsService.emit (which writes the new row).
 *
 * The combination of "check first" + "unique constraint on insert" means a
 * concurrent re-delivery is safe: one handler wins the insert, the other gets
 * a duplicate-key error and surfaces it as a 409 — never double-work.
 */
@Injectable()
export class OrdersHandlers implements OnModuleInit {
  constructor(
    @Inject(EVENT_BUS) private readonly bus: EventBus,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly ordersService: OrdersService,
    private readonly fulfillmentsService: FulfillmentsService,
    private readonly eventsService: EventsService,
    private readonly logger: PinoLogger,
  ) {}

  onModuleInit(): void {
    this.bus.on('order.received', (event) => this.onOrderReceived(event.orderId));
    this.bus.on('fulfillment.created', (event) =>
      this.onFulfillmentCreated(event.orderId, event.payload.fulfillmentId, event.payload.vendorId),
    );
    this.bus.on('fulfillment.dispatched', (event) =>
      this.onFulfillmentDispatched(event.orderId, event.payload.fulfillmentId),
    );
  }

  /**
   * Split the order into one fulfillment per unique vendor.
   * Idempotent via `order.split:<orderId>` event row.
   */
  private async onOrderReceived(orderId: string): Promise<void> {
    const splitKey = deriveIdempotencyKey({ type: 'order.split', orderId });
    if (await this.eventsService.wasProcessed(splitKey)) {
      this.logger.warn({ orderId }, 'order.received handler: already split, skipping');
      return;
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        await this.ordersService.transitionStatus(
          orderId,
          'splitting',
          { id: 'system', email: null },
          manager,
        );

        const itemsByVendor = await this.ordersService.getItemsByVendor(orderId);
        const fulfillmentIds: string[] = [];
        const vendorIds: string[] = [];

        for (const [vendorId, items] of itemsByVendor.entries()) {
          const fulfillment = await this.fulfillmentsService.createInTransaction({
            orderId,
            vendorId,
            manager,
          });
          fulfillmentIds.push(fulfillment.id);
          vendorIds.push(vendorId);

          // Emit fulfillment.created. The handler below picks it up to
          // proceed to "dispatched" — but it's a separate event with its
          // own idempotency key, so a redelivery of order.received that
          // gets this far is still safe.
          await this.eventsService.emit({
            type: 'fulfillment.created',
            orderId,
            payload: {
              fulfillmentId: fulfillment.id,
              vendorId,
              itemCount: items.length,
            },
            keyParts: { vendorId },
            manager,
          });
        }

        await this.eventsService.emit({
          type: 'order.split',
          orderId,
          payload: { fulfillmentIds, vendorIds },
          keyParts: {},
          manager,
        });
      });
    } catch (err) {
      this.logger.error(
        { err: err instanceof Error ? err.message : String(err), orderId },
        'order.received handler failed; transitioning order to failed',
      );
      await this.dataSource.transaction(async (manager) => {
        await this.ordersService.transitionStatus(
          orderId,
          'failed',
          { id: 'system', email: null },
          manager,
        );
        await this.eventsService.emit({
          type: 'order.failed',
          orderId,
          payload: { reason: err instanceof Error ? err.message : 'unknown error' },
          keyParts: {},
          manager,
        });
      });
    }
  }

  /**
   * Mock-dispatch a fulfillment to its vendor. In production this would be a
   * webhook call to the vendor's API; here we simply flip status to "shipped"
   * and emit a fulfillment.dispatched event.
   *
   * Idempotent via `fulfillment.dispatched:<orderId>:<fulfillmentId>` key.
   */
  private async onFulfillmentCreated(
    orderId: string,
    fulfillmentId: string,
    vendorId: string,
  ): Promise<void> {
    const dispatchKey = deriveIdempotencyKey({
      type: 'fulfillment.dispatched',
      orderId,
      fulfillmentId,
    });
    if (await this.eventsService.wasProcessed(dispatchKey)) {
      this.logger.warn(
        { fulfillmentId, orderId },
        'fulfillment.created handler: already dispatched, skipping',
      );
      return;
    }

    await this.dataSource.transaction(async (manager) => {
      // The fulfillment was created as `pending`. Move through accepted →
      // shipped to keep the lifecycle honest. Real dispatch would happen
      // between accepted and shipped.
      await this.fulfillmentsService.transitionStatus(
        fulfillmentId,
        'accepted',
        { id: 'system', email: null },
        manager,
      );
      await this.fulfillmentsService.transitionStatus(
        fulfillmentId,
        'shipped',
        { id: 'system', email: null },
        manager,
      );

      await this.eventsService.emit({
        type: 'fulfillment.dispatched',
        orderId,
        payload: { fulfillmentId, vendorId },
        keyParts: { fulfillmentId },
        manager,
      });
    });
  }

  /**
   * When a fulfillment is dispatched, check whether every fulfillment for the
   * order is now shipped or delivered. If so, transition the order to
   * `dispatched` and then to `completed`.
   *
   * Idempotent via `order.dispatched:<orderId>` and `order.completed:<orderId>`.
   */
  private async onFulfillmentDispatched(orderId: string, _fulfillmentId: string): Promise<void> {
    const dispatchedKey = deriveIdempotencyKey({ type: 'order.dispatched', orderId });
    const completedKey = deriveIdempotencyKey({ type: 'order.completed', orderId });

    const fulfillments = await this.fulfillmentsService.listForOrder(orderId);
    const allShipped = fulfillments.every(
      (f) => f.status === 'shipped' || f.status === 'delivered',
    );
    if (!allShipped) {
      return;
    }

    await this.dataSource.transaction(async (manager) => {
      if (!(await this.eventsService.wasProcessed(dispatchedKey))) {
        await this.ordersService.transitionStatus(
          orderId,
          'dispatched',
          { id: 'system', email: null },
          manager,
        );
        await this.eventsService.emit({
          type: 'order.dispatched',
          orderId,
          payload: { fulfillmentCount: fulfillments.length },
          keyParts: {},
          manager,
        });
      }

      if (!(await this.eventsService.wasProcessed(completedKey))) {
        await this.ordersService.transitionStatus(
          orderId,
          'completed',
          { id: 'system', email: null },
          manager,
        );
        await this.eventsService.emit({
          type: 'order.completed',
          orderId,
          payload: { fulfillmentCount: fulfillments.length },
          keyParts: {},
          manager,
        });
      }
    });
  }
}
