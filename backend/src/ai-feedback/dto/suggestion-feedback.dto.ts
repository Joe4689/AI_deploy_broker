import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AiFeedbackTarget } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import {
  MAX_SUGGESTION_REASON_LENGTH,
  SUGGESTION_ACTIONS,
  type SuggestionAction,
} from '../ai-feedback.constants';

export class SuggestionFeedbackDto {
  @ApiProperty({ enum: [AiFeedbackTarget.SUGGESTION] })
  @IsIn([AiFeedbackTarget.SUGGESTION])
  target!: typeof AiFeedbackTarget.SUGGESTION;

  @ApiProperty({ description: 'Lead ID (CUID)' })
  @IsString()
  @Matches(CUID_REGEX, { message: 'leadId must be a valid CUID' })
  leadId!: string;

  @ApiProperty({
    enum: SUGGESTION_ACTIONS,
    description: 'Action taken on the AI suggestion',
  })
  @IsIn(SUGGESTION_ACTIONS)
  action!: SuggestionAction;

  @ApiPropertyOptional({
    maxLength: MAX_SUGGESTION_REASON_LENGTH,
    description: 'Optional single-line reason (max 200 chars)',
  })
  @ValidateIf((o: SuggestionFeedbackDto) => o.reason !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(MAX_SUGGESTION_REASON_LENGTH)
  @NoControlCharacters()
  reason?: string;
}
