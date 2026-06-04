import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { AuditAction, AuditEntityType } from '@relay/types';
import { type EntityManager, type Repository } from 'typeorm';

import { AuditLog } from './audit-log.entity';

export interface RecordAuditOptions {
  actorId: string | null;
  actorEmail: string | null;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  /**
   * Optionally run the insert through a caller-supplied EntityManager so the
   * audit row participates in the same transaction as the underlying mutation.
   * If a write is rolled back, its audit entry must roll back too — anything
   * else leaves the log misleading.
   */
  manager?: EntityManager;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
  ) {}

  async record(options: RecordAuditOptions): Promise<AuditLog> {
    const repo = options.manager ? options.manager.getRepository(AuditLog) : this.auditRepo;
    const entry = repo.create({
      actorId: options.actorId,
      actorEmail: options.actorEmail,
      action: options.action,
      entityType: options.entityType,
      entityId: options.entityId,
      before: options.before,
      after: options.after,
      occurredAt: new Date(),
    });
    return repo.save(entry);
  }

  async list(opts: { limit?: number; offset?: number; entityType?: string }): Promise<{
    entries: AuditLog[];
    total: number;
  }> {
    const limit = Math.min(opts.limit ?? 100, 500);
    const offset = opts.offset ?? 0;

    const qb = this.auditRepo
      .createQueryBuilder('a')
      .orderBy('a.occurredAt', 'DESC')
      .limit(limit)
      .offset(offset);

    if (opts.entityType) {
      qb.where('a.entityType = :type', { type: opts.entityType });
    }

    const [entries, total] = await qb.getManyAndCount();
    return { entries, total };
  }

  async forEntity(entityType: AuditEntityType, entityId: string): Promise<AuditLog[]> {
    return this.auditRepo.find({
      where: { entityType, entityId },
      order: { occurredAt: 'ASC' },
    });
  }
}
