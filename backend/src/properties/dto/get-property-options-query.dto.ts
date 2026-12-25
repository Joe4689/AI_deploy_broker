import { ApiPropertyOptional } from '@nestjs/swagger';
import { PropertyFeedback } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsArray, IsEnum, IsOptional } from 'class-validator';

function transformRepeatable<T>(value: unknown): T[] | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (Array.isArray(value)) return value as T[];
  if (typeof value === 'string') {
    return (value.includes(',')
      ? value.split(',').map((s) => s.trim())
      : [value.trim()]) as T[];
  }
  return [value as T];
}

export class GetPropertyOptionsQueryDto {
  @ApiPropertyOptional({
    enum: PropertyFeedback,
    isArray: true,
    description: 'Filter options by one or more feedback values',
  })
  @IsOptional()
  @Transform(({ value }) => transformRepeatable<PropertyFeedback>(value))
  @IsArray()
  @IsEnum(PropertyFeedback, { each: true })
  feedback?: PropertyFeedback[];
}
