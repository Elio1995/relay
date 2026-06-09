import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Fulfillment } from './fulfillment.entity';
import { FulfillmentsService } from './fulfillments.service';

@ApiTags('fulfillments')
@Controller('fulfillments')
export class FulfillmentsController {
  constructor(private readonly fulfillmentsService: FulfillmentsService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Fetch a fulfillment by id' })
  @ApiOkResponse({ type: Fulfillment })
  async findOne(@Param('id', ParseUUIDPipe) id: string): Promise<Fulfillment> {
    return this.fulfillmentsService.findById(id);
  }
}
