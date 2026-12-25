import { ApiPropertyOptional } from '@nestjs/swagger';
import { SiteVisitStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

export enum SiteVisitAgendaRange {
  TODAY = 'today',
  UPCOMING = 'upcoming',
  PAST = 'past',
  ALL = 'all',
}

export class GetSiteVisitsAgendaQueryDto {
  @ApiPropertyOptional({
    enum: SiteVisitAgendaRange,
    default: SiteVisitAgendaRange.ALL,
    description:
      'Filter site visits agenda by Cairo day bounds timing (today, upcoming, past, all)',
  })
  @IsOptional()
  @IsEnum(SiteVisitAgendaRange)
  range: SiteVisitAgendaRange = SiteVisitAgendaRange.ALL;

  @ApiPropertyOptional({
    enum: SiteVisitStatus,
    isArray: true,
    description: 'Filter by site visit status (repeatable query parameter)',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    return Array.isArray(value) ? value : [value];
  })
  @IsArray()
  @IsEnum(SiteVisitStatus, { each: true })
  status?: SiteVisitStatus[];

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    description: 'Page number (default 1)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    default: 20,
    minimum: 1,
    maximum: 50,
    description: 'Items per page (1..50, default 20)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;
}
