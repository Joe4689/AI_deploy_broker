import { ApiPropertyOptional } from '@nestjs/swagger';
import { LeadStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { LeadBucket } from '../../scoring/score-lead';
import { LEAD_BUCKETS } from '../../leads/dto/lead-scoring.dto';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import {
  USER_ID_MAX_LENGTH,
  USER_ID_REGEX,
} from '../../common/validation/user-id.constant';

export const TEAM_LEADS_TABS = ['all', 'unreplied', 'stale', 'won'] as const;
export type TeamLeadsTab = (typeof TEAM_LEADS_TABS)[number];

export class GetTeamLeadsQueryDto {
  @ApiPropertyOptional({
    enum: TEAM_LEADS_TABS,
    default: 'all',
    description: 'Filter leads by tab (all, unreplied, stale, won)',
  })
  @IsOptional()
  @IsIn(TEAM_LEADS_TABS)
  tab: TeamLeadsTab = 'all';
  @ApiPropertyOptional({
    description: 'Filter by team member user ID',
  })
  @IsOptional()
  @IsString()
  @MaxLength(USER_ID_MAX_LENGTH)
  @NoControlCharacters()
  @Matches(USER_ID_REGEX, {
    message:
      'assigneeId must contain only alphanumeric characters, hyphens, or underscores',
  })
  assigneeId?: string;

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
    type: Boolean,
    description: 'When true, return only stuck open leads',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
  @IsBoolean()
  stuck?: boolean;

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
    enum: LEAD_BUCKETS,
    description: 'Filter by score: HOT from 70, WARM from 40, COLD below',
  })
  @IsOptional()
  @IsIn(LEAD_BUCKETS)
  bucket?: LeadBucket;

  @ApiPropertyOptional({
    enum: ['nextFollowUpAt', 'score'],
    default: 'nextFollowUpAt',
    description:
      'Sort by next follow-up (soonest first) or score (highest first)',
  })
  @IsOptional()
  @IsIn(['nextFollowUpAt', 'score'])
  sortBy: 'nextFollowUpAt' | 'score' = 'nextFollowUpAt';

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
