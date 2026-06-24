import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { EventsService } from './events.service';
import type { OrderEvent } from './order-event.entity';

@ApiTags('events')
@Controller('orders/:orderId/events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  @ApiOperation({ summary: 'List the event log for a specific order (oldest first)' })
  @ApiOkResponse({ description: 'Chronological event log for the order.' })
  async listForOrder(@Param('orderId', ParseUUIDPipe) orderId: string): Promise<OrderEvent[]> {
    const events = await this.eventsService.listForOrder(orderId);
    if (events.length === 0) {
      // Distinguish "order exists but has no events" from "order does not exist"?
      // For the demo we treat empty as "no order or no events" — fine to evolve
      // later by joining against the orders table.
      throw new NotFoundException(`No events found for order ${orderId}`);
    }
    return events;
  }
}
