import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EventBus, deriveIdempotencyKey, type IdempotencyKeyParts } from '@relay/events';
import type { EventType, RelayEvent } from '@relay/types';
import { Logger as PinoLogger } from 'nestjs-pino';
import { type EntityManager, type Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { AuditService } from '../audit/audit.service';

import { EVENT_BUS } from './event-bus.provider';
import { OrderEvent } from './order-event.entity';

interface EmitOptions {
  type: EventType;
  orderId: string;
  payload: Record<string, unknown>;
  /** Parts that make the idempotency key unique within `type`. */
  keyParts: Omit<IdempotencyKeyParts, 'type' | 'orderId'>;
  /** If supplied, the event row insert participates in the caller's transaction. */
  manager?: EntityManager;
}

/**
 * Persisted-event helper. Every emission goes through this service so that:
 *   - the OrderEvent row (with its unique idempotency_key) is written first,
 *   - the audit log captures the emission,
 *   - the in-process bus only fires *after* the persistence step succeeds.
 *
 * That ordering means a crash between "fire" and "persist" can never leave the
 * system in a state where the bus has done work the audit log doesn't show.
 */
@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(OrderEvent)
    private readonly eventRepo: Repository<OrderEvent>,
    private readonly auditService: AuditService,
    private readonly logger: PinoLogger,
    @Inject(EVENT_BUS) private readonly bus: EventBus,
  ) {}

  /**
   * Idempotently emit an event. If an event with the derived key already
   * exists, this is a no-op and `false` is returned. Otherwise the row is
   * inserted, an audit entry is recorded, the bus fires, and `true` is
   * returned.
   */
  async emit(opts: EmitOptions): Promise<boolean> {
    const idempotencyKey = deriveIdempotencyKey({
      type: opts.type,
      orderId: opts.orderId,
      ...opts.keyParts,
    });

    const repo = opts.manager ? opts.manager.getRepository(OrderEvent) : this.eventRepo;
    const existing = await repo.findOne({ where: { idempotencyKey } });
    if (existing) {
      this.logger.warn(
        { idempotencyKey, type: opts.type },
        'event already emitted, skipping (idempotent no-op)',
      );
      return false;
    }

    const occurredAt = new Date();
    const id = uuidv4();
    const row = repo.create({
      id,
      orderId: opts.orderId,
      type: opts.type,
      payload: opts.payload,
      occurredAt,
      idempotencyKey,
    });
    await repo.save(row);

    await this.auditService.record({
      actorId: 'system',
      actorEmail: null,
      action: 'event.emit',
      entityType: 'event',
      entityId: id,
      before: null,
      after: {
        type: opts.type,
        orderId: opts.orderId,
        idempotencyKey,
        payload: opts.payload,
      },
      manager: opts.manager,
    });

    const envelope = {
      id,
      type: opts.type,
      orderId: opts.orderId,
      occurredAt: occurredAt.toISOString(),
      idempotencyKey,
      payload: opts.payload,
    } as RelayEvent;

    await this.bus.publish(envelope);
    return true;
  }

  /**
   * Has this exact event been processed before? Handlers call this BEFORE
   * doing side-effectful work so a re-delivery is safe.
   */
  async wasProcessed(idempotencyKey: string): Promise<boolean> {
    const row = await this.eventRepo.findOne({ where: { idempotencyKey } });
    return row != null;
  }

  async listForOrder(orderId: string): Promise<OrderEvent[]> {
    return this.eventRepo.find({ where: { orderId }, order: { occurredAt: 'ASC' } });
  }
}
