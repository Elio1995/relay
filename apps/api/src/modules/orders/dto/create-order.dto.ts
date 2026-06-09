import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsInt,
  IsString,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateOrderItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  vendorId!: string;

  @ApiProperty({ example: 'SKU-001' })
  @IsString()
  @Length(1, 64)
  sku!: string;

  @ApiProperty({ minimum: 1, example: 1 })
  @IsInt()
  @Min(1)
  qty!: number;

  @ApiProperty({ minimum: 0, example: 1999, description: 'Unit price in cents' })
  @IsInt()
  @Min(0)
  priceCents!: number;
}

export class CreateOrderDto {
  @ApiProperty({ example: 'alice@example.com' })
  @IsEmail()
  customerEmail!: string;

  @ApiProperty({ type: [CreateOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[];
}
