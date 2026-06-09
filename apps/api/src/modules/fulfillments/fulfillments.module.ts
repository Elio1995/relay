import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditModule } from '../audit/audit.module';

import { Fulfillment } from './fulfillment.entity';
import { FulfillmentsController } from './fulfillments.controller';
import { FulfillmentsService } from './fulfillments.service';

@Module({
  imports: [TypeOrmModule.forFeature([Fulfillment]), AuditModule],
  controllers: [FulfillmentsController],
  providers: [FulfillmentsService],
  exports: [FulfillmentsService],
})
export class FulfillmentsModule {}
