import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, type Repository } from 'typeorm';

import {
  FULFILLMENT_STATUS_TRANSITIONS,
  type FulfillmentStatusValue,
} from '../../common/constants';
import { AuditService } from '../audit/audit.service';

import { Fulfillment } from './fulfillment.entity';

interface CreateFulfillmentInput {
  orderId: string;
  vendorId: string;
  manager: EntityManager;
}

@Injectable()
export class FulfillmentsService {
  constructor(
    @InjectRepository(Fulfillment)
    private readonly fulfillmentRepo: Repository<Fulfillment>,
    private readonly auditService: AuditService,
  ) {}

  async listForOrder(orderId: string): Promise<Fulfillment[]> {
    return this.fulfillmentRepo.find({
      where: { orderId },
      relations: { vendor: true },
      order: { createdAt: 'ASC' },
    });
  }

  async findById(id: string): Promise<Fulfillment> {
    const row = await this.fulfillmentRepo.findOne({
      where: { id },
      relations: { vendor: true },
    });
    if (!row) {
      throw new NotFoundException(`Fulfillment ${id} not found`);
    }
    return row;
  }

  /**
   * Insert a fulfillment row. The (order_id, vendor_id) unique index protects
   * against duplicates on retry — re-running the splitter for the same order
   * is a no-op rather than an error.
   *
   * Always runs in a caller-provided transaction so the matching audit row
   * commits atomically.
   */
  async createInTransaction(input: CreateFulfillmentInput): Promise<Fulfillment> {
    const repo = input.manager.getRepository(Fulfillment);

    const existing = await repo.findOne({
      where: { orderId: input.orderId, vendorId: input.vendorId },
    });
    if (existing) {
      return existing;
    }

    const entity = repo.create({
      orderId: input.orderId,
      vendorId: input.vendorId,
      status: 'pending',
    });
    const saved = await repo.save(entity);

    await this.auditService.record({
      actorId: 'system',
      actorEmail: null,
      action: 'fulfillment.create',
      entityType: 'fulfillment',
      entityId: saved.id,
      before: null,
      after: {
        orderId: saved.orderId,
        vendorId: saved.vendorId,
        status: saved.status,
      },
      manager: input.manager,
    });

    return saved;
  }

  async transitionStatus(
    id: string,
    next: FulfillmentStatusValue,
    actor: { id: string | null; email: string | null },
    manager?: EntityManager,
  ): Promise<Fulfillment> {
    const repo = manager ? manager.getRepository(Fulfillment) : this.fulfillmentRepo;
    const row = await repo.findOne({ where: { id } });
    if (!row) {
      throw new NotFoundException(`Fulfillment ${id} not found`);
    }

    const allowed = FULFILLMENT_STATUS_TRANSITIONS[row.status];
    if (!allowed.includes(next)) {
      throw new BadRequestException(
        `Illegal fulfillment status transition: ${row.status} -> ${next}`,
      );
    }

    const before = { status: row.status };
    row.status = next;
    const saved = await repo.save(row);

    await this.auditService.record({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'fulfillment.status.transition',
      entityType: 'fulfillment',
      entityId: saved.id,
      before,
      after: { status: saved.status },
      manager,
    });

    return saved;
  }
}
