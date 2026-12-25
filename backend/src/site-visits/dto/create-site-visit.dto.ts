import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import { IsValidScheduledAt } from './validators/site-visit.validators';

export class CreateSiteVisitDto {
  @ApiProperty({
    description: 'Project unique identifier (CUID)',
    example: 'clh1cairo0001000000000001',
  })
  @IsNotEmpty()
  @IsString()
  projectId!: string;

  @ApiPropertyOptional({
    description: 'Optional property unique identifier (CUID), must belong to project',
    example: 'clh1cairo0001000000000002',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  propertyId?: string;

  @ApiProperty({
    type: String,
    description:
      'Scheduled visit start time in ISO 8601 format (>= now - 5 min, <= now + 90 days)',
    example: '2026-10-25T14:00:00.000Z',
  })
  @IsNotEmpty()
  @IsISO8601(
    { strict: true },
    { message: 'scheduledAt must be a valid ISO 8601 date string' },
  )
  @IsValidScheduledAt()
  scheduledAt!: string;

  @ApiPropertyOptional({
    default: 60,
    minimum: 15,
    maximum: 480,
    description: 'Duration of the site visit in minutes (15..480, default 60)',
    example: 60,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(480)
  durationMinutes: number = 60;

  @ApiPropertyOptional({
    maxLength: 300,
    description: 'Designated meeting point at the project (max 300 characters, no control characters)',
    example: 'Sales Centre Main Gate',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  meetingPoint?: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Internal notes about the visit (max 1000 characters, no control characters)',
    example: 'Client requested to see 3-bedroom corner units.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  note?: string;
}
