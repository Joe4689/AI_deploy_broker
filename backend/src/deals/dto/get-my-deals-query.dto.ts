import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, Max, Min } from 'class-validator';

export class GetMyDealsQueryDto {
  @ApiPropertyOptional({
    description: 'Filter deals signed on or after this ISO date/time',
    example: '2026-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString(
    { strict: true },
    { message: 'from must be a valid ISO 8601 date string' },
  )
  from?: string;

  @ApiPropertyOptional({
    description: 'Filter deals signed on or before this ISO date/time',
    example: '2026-12-31T23:59:59.999Z',
  })
  @IsOptional()
  @IsDateString(
    { strict: true },
    { message: 'to must be a valid ISO 8601 date string' },
  )
  to?: string;

  @ApiPropertyOptional({
    minimum: 1,
    default: 1,
    description: 'Page number (1-based)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 50,
    default: 20,
    description: 'Items per page (1 to 50)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;
}
