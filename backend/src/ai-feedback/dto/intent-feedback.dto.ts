import { ApiProperty } from '@nestjs/swagger';
import { AiFeedbackTarget } from '@prisma/client';
import { IsIn, IsString, Matches, ValidateIf } from 'class-validator';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import { SNAKE_CASE_IDENTIFIER_REGEX } from '../ai-feedback.constants';

export class IntentFeedbackDto {
  @ApiProperty({ enum: [AiFeedbackTarget.INTENT] })
  @IsIn([AiFeedbackTarget.INTENT])
  target!: typeof AiFeedbackTarget.INTENT;

  @ApiProperty({ description: 'Inbound WhatsApp activity ID (CUID)' })
  @IsString()
  @Matches(CUID_REGEX, { message: 'activityId must be a valid CUID' })
  activityId!: string;

  @ApiProperty({
    pattern: '^[a-z_]{1,40}$',
    description: 'Predicted intent name (snake_case, 1-40 chars)',
  })
  @IsString()
  @Matches(SNAKE_CASE_IDENTIFIER_REGEX, {
    message: 'intent must match ^[a-z_]{1,40}$',
  })
  intent!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    pattern: '^[a-z_]{1,40}$',
    description: 'Corrected intent name (snake_case, 1-40 chars) or null',
  })
  @ValidateIf((o: IntentFeedbackDto) => o.correctTo !== null)
  @IsString()
  @Matches(SNAKE_CASE_IDENTIFIER_REGEX, {
    message: 'correctTo must match ^[a-z_]{1,40}$ or be null',
  })
  correctTo!: string | null;
}
