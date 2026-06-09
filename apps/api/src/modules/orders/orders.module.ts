import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditModule } from '../audit/audit.module';
import { EventsModule } from '../events/events.module';
import { FulfillmentsModule } from '../fulfillments/fulfillments.module';
import { VendorsModule } from '../vendors/vendors.module';

import { OrdersHandlers } from './orders.handlers';
import { Order } from './order.entity';
import { OrderItem } from './order-item.entity';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, OrderItem]),
    AuditModule,
    EventsModule,
    VendorsModule,
    FulfillmentsModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService, OrdersHandlers],
  exports: [OrdersService],
})
export class OrdersModule {}
