import { ApiPropertyOptional } from '@nestjs/swagger';
import { OfferStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsArray, IsEnum, IsOptional, IsString } from 'class-validator';

export class GetLeadOffersQueryDto {
  @ApiPropertyOptional({
    description: 'Filter by property unique identifier (CUID)',
    example: 'clh1cairoprop000000000001',
  })
  @IsOptional()
  @IsString()
  propertyId?: string;

  @ApiPropertyOptional({
    description: 'Filter by offer status (repeatable or single value)',
    enum: OfferStatus,
    isArray: true,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null) {
      return undefined;
    }
    if (Array.isArray(value)) {
      return value;
    }
    return [value];
  })
  @IsArray()
  @IsEnum(OfferStatus, {
    each: true,
    message: 'Each status must be a valid OfferStatus',
  })
  status?: OfferStatus[];
}
