import { ApiPropertyOptional } from '@nestjs/swagger';
import { LeadPriority, LeadStatus, PropertyType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { LeadBucket } from '../../scoring/score-lead';
import { LEAD_BUCKETS } from './lead-scoring.dto';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class GetMyLeadsQueryDto {
  @ApiPropertyOptional({
    enum: LeadStatus,
    isArray: true,
    description: 'Filter by one or more pipeline statuses',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
      return value.includes(',')
        ? value.split(',').map((s) => s.trim())
        : [value.trim()];
    }
    return [value];
  })
  @IsArray()
  @IsEnum(LeadStatus, { each: true })
  status?: LeadStatus[];

  @ApiPropertyOptional({
    enum: LeadPriority,
    description: 'Filter by lead priority',
  })
  @IsOptional()
  @IsEnum(LeadPriority)
  priority?: LeadPriority;

  @ApiPropertyOptional({
    enum: PropertyType,
    description: 'Filter by interested property type',
  })
  @IsOptional()
  @IsEnum(PropertyType)
  propertyType?: PropertyType;

  @ApiPropertyOptional({
    maxLength: 100,
    description:
      'Search string (phone number exact match via blind index, or partial name match)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @NoControlCharacters()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  search?: string;

  @ApiPropertyOptional({
    description: 'Look for the search string in the WhatsApp messages too',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === true || value === 'true')
  searchMessages?: boolean;

  @ApiPropertyOptional({
    enum: ['overdue', 'today', 'upcoming'],
    description:
      'Filter by follow-up timing relative to Africa/Cairo day bounds',
  })
  @IsOptional()
  @IsIn(['overdue', 'today', 'upcoming'])
  followUp?: 'overdue' | 'today' | 'upcoming';

  @ApiPropertyOptional({
    enum: LEAD_BUCKETS,
    description: 'Filter by score: HOT from 70, WARM from 40, COLD below',
  })
  @IsOptional()
  @IsIn(LEAD_BUCKETS)
  bucket?: LeadBucket;

  @ApiPropertyOptional({
    enum: [
      'nextFollowUpAt',
      'createdAt',
      'priority',
      'score',
      'lastContactedAt',
    ],
    default: 'nextFollowUpAt',
    description:
      'Sort field (default: nextFollowUpAt asc nulls last, then createdAt desc)',
  })
  @IsOptional()
  @IsIn(['nextFollowUpAt', 'createdAt', 'priority', 'score', 'lastContactedAt'])
  sortBy?:
    'nextFollowUpAt' | 'createdAt' | 'priority' | 'score' | 'lastContactedAt';

  @ApiPropertyOptional({
    enum: ['asc', 'desc'],
    default: 'asc',
    description: 'Sort direction',
  })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';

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
