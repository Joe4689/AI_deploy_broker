import { ApiProperty } from '@nestjs/swagger';
import { CoachingReviewReason } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsString, Matches } from 'class-validator';
import { CUID_REGEX } from '../../../common/pipes/parse-cuid.pipe';

export class CreateCoachingReviewDto {
  @ApiProperty({ description: 'Lead ID to review (CUID)' })
  @IsNotEmpty()
  @IsString()
  @Matches(CUID_REGEX, { message: 'leadId must be a valid CUID' })
  leadId!: string;

  @ApiProperty({
    enum: CoachingReviewReason,
    description: 'Reason for opening the coaching chat review',
  })
  @IsNotEmpty()
  @IsEnum(CoachingReviewReason)
  reason!: CoachingReviewReason;
}
