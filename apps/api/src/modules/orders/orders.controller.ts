import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { EventsService } from '../events/events.service';
import { FulfillmentsService } from '../fulfillments/fulfillments.service';

import { CreateOrderDto } from './dto/create-order.dto';
import { Order } from './order.entity';
import { OrdersService } from './orders.service';

@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly fulfillmentsService: FulfillmentsService,
    private readonly eventsService: EventsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List orders (newest first, capped at 100)' })
  @ApiOkResponse({ description: 'Recent orders + total count.' })
  async list(): Promise<{ orders: Order[]; total: number }> {
    return this.ordersService.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Order detail — order, items, fulfillments, event log' })
  async findOne(@Param('id', ParseUUIDPipe) id: string): Promise<{
    order: Order;
    fulfillments: unknown[];
    events: unknown[];
  }> {
    const [order, fulfillments, events] = await Promise.all([
      this.ordersService.findById(id),
      this.fulfillmentsService.listForOrder(id),
      this.eventsService.listForOrder(id),
    ]);
    return { order, fulfillments, events };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create an order',
    description:
      'Persists the order, emits `order.received`, and returns the order. ' +
      'The splitter handler then asynchronously creates one fulfillment per vendor.',
  })
  @ApiCreatedResponse({ type: Order })
  async create(@Body() dto: CreateOrderDto): Promise<Order> {
    return this.ordersService.create(dto, { id: null, email: null });
  }
}
