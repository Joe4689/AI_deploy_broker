import { ApiPropertyOptional } from '@nestjs/swagger';
import { SiteVisitStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsArray, IsEnum, IsOptional } from 'class-validator';

export class GetLeadSiteVisitsQueryDto {
  @ApiPropertyOptional({
    enum: SiteVisitStatus,
    isArray: true,
    description: 'Filter site visits by status (repeatable query parameter)',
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
}
