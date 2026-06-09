import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { type DataSource, type EntityManager, type Repository } from 'typeorm';

import { ORDER_STATUS_TRANSITIONS, type OrderStatusValue } from '../../common/constants';
import { AuditService } from '../audit/audit.service';
import { EventsService } from '../events/events.service';

import { CreateOrderDto } from './dto/create-order.dto';
import { Order } from './order.entity';
import { OrderItem } from './order-item.entity';

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItemRepo: Repository<OrderItem>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    private readonly eventsService: EventsService,
  ) {}

  async list(): Promise<{ orders: Order[]; total: number }> {
    const [orders, total] = await this.orderRepo.findAndCount({
      order: { createdAt: 'DESC' },
      take: 100,
    });
    return { orders, total };
  }

  async findById(id: string): Promise<Order> {
    const order = await this.orderRepo.findOne({
      where: { id },
      relations: { items: { vendor: true } },
    });
    if (!order) {
      throw new NotFoundException(`Order ${id} not found`);
    }
    return order;
  }

  /**
   * Create an order in a transaction. The flow:
   *   1. Compute total from items
   *   2. Persist Order + OrderItem rows
   *   3. Record audit
   *   4. Emit `order.received` — the handler in OrdersHandlers picks this up
   *      and proceeds to split + dispatch
   *
   * The bus call happens INSIDE the transaction so that if persistence fails
   * we don't fire an event the system can never reconcile.
   */
  async create(
    dto: CreateOrderDto,
    actor: { id: string | null; email: string | null },
  ): Promise<Order> {
    if (dto.items.length === 0) {
      throw new BadRequestException('Order must contain at least one item');
    }

    const totalCents = dto.items.reduce((sum, item) => sum + item.qty * item.priceCents, 0);

    return this.dataSource.transaction(async (manager: EntityManager) => {
      const orderRepo = manager.getRepository(Order);
      const itemRepo = manager.getRepository(OrderItem);

      const order = orderRepo.create({
        customerEmail: dto.customerEmail,
        totalCents,
        status: 'received',
      });
      const savedOrder = await orderRepo.save(order);

      const items = dto.items.map((item) =>
        itemRepo.create({
          orderId: savedOrder.id,
          vendorId: item.vendorId,
          sku: item.sku,
          qty: item.qty,
          priceCents: item.priceCents,
        }),
      );
      await itemRepo.save(items);

      await this.auditService.record({
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'order.create',
        entityType: 'order',
        entityId: savedOrder.id,
        before: null,
        after: {
          customerEmail: savedOrder.customerEmail,
          totalCents: savedOrder.totalCents,
          status: savedOrder.status,
          itemCount: items.length,
        },
        manager,
      });

      await this.eventsService.emit({
        type: 'order.received',
        orderId: savedOrder.id,
        payload: {
          customerEmail: savedOrder.customerEmail,
          totalCents: savedOrder.totalCents,
          itemCount: items.length,
        },
        keyParts: {},
        manager,
      });

      savedOrder.items = items;
      return savedOrder;
    });
  }

  async getItemsByVendor(orderId: string): Promise<Map<string, OrderItem[]>> {
    const items = await this.orderItemRepo.find({ where: { orderId } });
    const grouped = new Map<string, OrderItem[]>();
    for (const item of items) {
      const list = grouped.get(item.vendorId) ?? [];
      list.push(item);
      grouped.set(item.vendorId, list);
    }
    return grouped;
  }

  async transitionStatus(
    id: string,
    next: OrderStatusValue,
    actor: { id: string | null; email: string | null },
    manager?: EntityManager,
  ): Promise<Order> {
    const repo = manager ? manager.getRepository(Order) : this.orderRepo;
    const order = await repo.findOne({ where: { id } });
    if (!order) {
      throw new NotFoundException(`Order ${id} not found`);
    }

    const allowed = ORDER_STATUS_TRANSITIONS[order.status];
    if (!allowed.includes(next)) {
      throw new BadRequestException(
        `Illegal order status transition: ${order.status} -> ${next}`,
      );
    }

    const before = { status: order.status };
    order.status = next;
    const saved = await repo.save(order);

    await this.auditService.record({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'order.status.transition',
      entityType: 'order',
      entityId: saved.id,
      before,
      after: { status: saved.status },
      manager,
    });

    return saved;
  }
}
