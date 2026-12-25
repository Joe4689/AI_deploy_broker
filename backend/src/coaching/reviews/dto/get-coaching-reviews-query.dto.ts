import { ApiPropertyOptional } from '@nestjs/swagger';
import { CoachingReviewStatus } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';

export class GetCoachingReviewsQueryDto {
  @ApiPropertyOptional({
    enum: CoachingReviewStatus,
    description: 'Optional status filter (TO_REVIEW or REVIEWED)',
  })
  @IsOptional()
  @IsEnum(CoachingReviewStatus)
  status?: CoachingReviewStatus;
}
