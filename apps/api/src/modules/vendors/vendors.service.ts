import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';

import { AuditService } from '../audit/audit.service';

import type { CreateVendorDto } from './dto/create-vendor.dto';
import { Vendor } from './vendor.entity';

@Injectable()
export class VendorsService {
  constructor(
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    private readonly auditService: AuditService,
  ) {}

  async list(): Promise<Vendor[]> {
    return this.vendorRepo.find({ order: { name: 'ASC' } });
  }

  async findById(id: string): Promise<Vendor> {
    const vendor = await this.vendorRepo.findOne({ where: { id } });
    if (!vendor) {
      throw new NotFoundException(`Vendor ${id} not found`);
    }
    return vendor;
  }

  async findBySlug(slug: string): Promise<Vendor | null> {
    return this.vendorRepo.findOne({ where: { slug } });
  }

  async create(
    dto: CreateVendorDto,
    actor: { id: string | null; email: string | null },
  ): Promise<Vendor> {
    const existing = await this.vendorRepo.findOne({ where: { slug: dto.slug } });
    if (existing) {
      throw new ConflictException(`Vendor with slug "${dto.slug}" already exists`);
    }

    const vendor = this.vendorRepo.create({
      name: dto.name,
      slug: dto.slug,
      active: dto.active ?? true,
    });
    const saved = await this.vendorRepo.save(vendor);

    await this.auditService.record({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'vendor.create',
      entityType: 'vendor',
      entityId: saved.id,
      before: null,
      after: { name: saved.name, slug: saved.slug, active: saved.active },
    });

    return saved;
  }
}
