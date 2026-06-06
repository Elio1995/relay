import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Length, Matches } from 'class-validator';

export class CreateVendorDto {
  @ApiProperty({ example: 'Atlas Apparel' })
  @IsString()
  @Length(2, 200)
  name!: string;

  /**
   * Slug must be url-safe — lowercase letters, digits, hyphens, no leading or
   * trailing hyphens. Mirrors GitHub-style slugs.
   */
  @ApiProperty({ example: 'atlas-apparel', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' })
  @IsString()
  @Length(2, 200)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    message: 'slug must be lowercase letters, digits, and hyphens (no leading/trailing hyphen)',
  })
  slug!: string;

  @ApiProperty({ required: false, default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
