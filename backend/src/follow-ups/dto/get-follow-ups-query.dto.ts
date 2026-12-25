import { ApiPropertyOptional } from '@nestjs/swagger';
import { FollowUpStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsArray, IsEnum, IsOptional } from 'class-validator';

export class GetFollowUpsQueryDto {
  @ApiPropertyOptional({
    enum: FollowUpStatus,
    isArray: true,
    default: [FollowUpStatus.PENDING],
    description: 'Filter follow-ups by status (repeatable parameter, default PENDING)',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') {
      return [FollowUpStatus.PENDING];
    }
    return Array.isArray(value) ? value : [value];
  })
  @IsArray()
  @IsEnum(FollowUpStatus, { each: true })
  status: FollowUpStatus[] = [FollowUpStatus.PENDING];
}
