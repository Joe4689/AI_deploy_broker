import { ApiProperty } from '@nestjs/swagger';
import { AiFeedbackTarget } from '@prisma/client';
import { IsIn, IsString, Matches } from 'class-validator';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import { SCORE_REASONS, type ScoreReason } from '../ai-feedback.constants';

export class ScoreFeedbackDto {
  @ApiProperty({ enum: [AiFeedbackTarget.SCORE] })
  @IsIn([AiFeedbackTarget.SCORE])
  target!: typeof AiFeedbackTarget.SCORE;

  @ApiProperty({ description: 'Lead ID (CUID)' })
  @IsString()
  @Matches(CUID_REGEX, { message: 'leadId must be a valid CUID' })
  leadId!: string;

  @ApiProperty({
    enum: SCORE_REASONS,
    description: 'Reason for disagreement with AI lead score',
  })
  @IsIn(SCORE_REASONS)
  reason!: ScoreReason;
}
