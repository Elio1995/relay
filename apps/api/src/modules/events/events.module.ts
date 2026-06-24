import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditModule } from '../audit/audit.module';

import { EventBusProvider } from './event-bus.provider';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { OrderEvent } from './order-event.entity';

/**
 * Marked @Global so the EventBus is injectable anywhere without importing the
 * whole EventsModule each time. The bus is a singleton — there's exactly one
 * per process and every module shares it.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([OrderEvent]), AuditModule],
  controllers: [EventsController],
  providers: [EventBusProvider, EventsService],
  exports: [EventBusProvider, EventsService],
})
export class EventsModule {}
