import { ApiPropertyOptional } from '@nestjs/swagger';
import { FinishingType, PropertyType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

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

export class GetPropertiesQueryDto {
  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Search string on property title, project name, or developer name',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @NoControlCharacters()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  q?: string;

  @ApiPropertyOptional({
    isArray: true,
    type: String,
    description: 'Filter by one or more project areas (repeatable or comma-separated)',
  })
  @IsOptional()
  @Transform(({ value }) => transformRepeatable<string>(value))
  @IsArray()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  @NoControlCharacters()
  area?: string[];

  @ApiPropertyOptional({
    enum: PropertyType,
    isArray: true,
    description: 'Filter by one or more property types (repeatable or comma-separated)',
  })
  @IsOptional()
  @Transform(({ value }) => transformRepeatable<PropertyType>(value))
  @IsArray()
  @IsEnum(PropertyType, { each: true })
  propertyType?: PropertyType[];

  @ApiPropertyOptional({
    minimum: 0,
    description: 'Minimum number of bedrooms',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  bedroomsMin?: number;

  @ApiPropertyOptional({
    minimum: 0,
    description: 'Minimum price in EGP (matches overlapping property price range)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  priceMin?: number;

  @ApiPropertyOptional({
    minimum: 0,
    description: 'Maximum price in EGP (matches overlapping property price range)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  priceMax?: number;

  @ApiPropertyOptional({
    enum: FinishingType,
    isArray: true,
    description: 'Filter by one or more finishing types (repeatable or comma-separated)',
  })
  @IsOptional()
  @Transform(({ value }) => transformRepeatable<FinishingType>(value))
  @IsArray()
  @IsEnum(FinishingType, { each: true })
  finishing?: FinishingType[];

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description: 'Filter by delivery date on or before this date',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  deliveryBefore?: Date;

  @ApiPropertyOptional({
    type: Boolean,
    default: true,
    description: 'Filter available properties only (default: true)',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return true;
    if (value === 'false' || value === false) return false;
    return true;
  })
  @IsBoolean()
  availableOnly: boolean = true;

  @ApiPropertyOptional({
    enum: ['price', 'deliveryDate', 'createdAt'],
    default: 'createdAt',
    description: 'Sort field',
  })
  @IsOptional()
  @IsIn(['price', 'deliveryDate', 'createdAt'])
  sortBy?: 'price' | 'deliveryDate' | 'createdAt' = 'createdAt';

  @ApiPropertyOptional({
    enum: ['asc', 'desc'],
    default: 'desc',
    description: 'Sort order',
  })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc' = 'desc';

  @ApiPropertyOptional({
    minimum: 1,
    default: 1,
    description: 'Page number (1-based)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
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
