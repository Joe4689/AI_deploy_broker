import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

export enum AgendaRange {
  OVERDUE = 'overdue',
  TODAY = 'today',
  UPCOMING = 'upcoming',
  ALL = 'all',
}

export class GetAgendaQueryDto {
  @ApiPropertyOptional({
    enum: AgendaRange,
    default: AgendaRange.ALL,
    description: 'Filter agenda follow-ups by Cairo day bounds timing (overdue, today, upcoming, all)',
  })
  @IsOptional()
  @IsEnum(AgendaRange)
  range: AgendaRange = AgendaRange.ALL;

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    description: 'Page number (default 1)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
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
