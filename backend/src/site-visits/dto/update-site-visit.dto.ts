import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import { IsValidScheduledAt } from './validators/site-visit.validators';

export class UpdateSiteVisitDto {
  @ApiPropertyOptional({
    type: String,
    description:
      'Rescheduled visit start time in ISO 8601 format (>= now - 5 min, <= now + 90 days)',
    example: '2026-10-26T15:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601(
    { strict: true },
    { message: 'scheduledAt must be a valid ISO 8601 date string' },
  )
  @IsValidScheduledAt()
  scheduledAt?: string;

  @ApiPropertyOptional({
    minimum: 15,
    maximum: 480,
    description: 'Updated duration of the site visit in minutes (15..480)',
    example: 90,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(480)
  durationMinutes?: number;

  @ApiPropertyOptional({
    maxLength: 300,
    description: 'Updated meeting point (max 300 characters, no control characters)',
    example: 'Gate 2 Clubhouse',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  meetingPoint?: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Updated notes (max 1000 characters, no control characters)',
    example: 'Client requested to reschedule for afternoon.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  note?: string;
}
