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

import { CreateVendorDto } from './dto/create-vendor.dto';
import { Vendor } from './vendor.entity';
import { VendorsService } from './vendors.service';

@ApiTags('vendors')
@Controller('vendors')
export class VendorsController {
  constructor(private readonly vendorsService: VendorsService) {}

  @Get()
  @ApiOperation({ summary: 'List all vendors (alphabetical)' })
  @ApiOkResponse({ type: Vendor, isArray: true })
  async list(): Promise<Vendor[]> {
    return this.vendorsService.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Fetch a single vendor by id' })
  @ApiOkResponse({ type: Vendor })
  async findOne(@Param('id', ParseUUIDPipe) id: string): Promise<Vendor> {
    return this.vendorsService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a vendor' })
  @ApiCreatedResponse({ type: Vendor })
  async create(@Body() dto: CreateVendorDto): Promise<Vendor> {
    // The console runs unauthenticated against the API in dev; in production
    // we'd resolve the actor from a JWT. For now: null actor.
    return this.vendorsService.create(dto, { id: null, email: null });
  }
}
