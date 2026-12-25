import { ApiPropertyOptional } from '@nestjs/swagger';
import { LeadPriority, PropertyType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class UpdateLeadDto {
  @ApiPropertyOptional({
    minimum: 0,
    maximum: 1_000_000_000,
    description: 'Minimum budget in EGP',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000)
  budgetMin?: number;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 1_000_000_000,
    description: 'Maximum budget in EGP',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000)
  budgetMax?: number;

  @ApiPropertyOptional({
    type: [String],
    description: 'Preferred areas/compounds (up to 10 trimmed strings, 1-60 chars each, deduplicated)',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (!Array.isArray(value)) return value;
    const trimmed = value.map((v) =>
      typeof v === 'string' ? v.trim() : v,
    );
    return Array.from(new Set(trimmed));
  })
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Length(1, 60, { each: true })
  @NoControlCharacters()
  preferredAreas?: string[];

  @ApiPropertyOptional({
    enum: PropertyType,
    description: 'Interested property type',
  })
  @IsOptional()
  @IsEnum(PropertyType)
  propertyType?: PropertyType;

  @ApiPropertyOptional({
    enum: LeadPriority,
    description: 'Lead priority',
  })
  @IsOptional()
  @IsEnum(LeadPriority)
  priority?: LeadPriority;

  @ApiPropertyOptional({
    maxLength: 2000,
    description: 'Lead notes (max 2000 characters)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  notes?: string;
}
