import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { CUID_REGEX } from '../../../common/pipes/parse-cuid.pipe';
import { NoControlCharacters } from '../../../common/validation/no-control-characters.decorator';

export class CreateCoachingReviewCommentDto {
  @ApiProperty({
    description: 'WhatsApp activity ID on the review lead to anchor this comment (CUID)',
  })
  @IsNotEmpty()
  @IsString()
  @Matches(CUID_REGEX, { message: 'afterActivityId must be a valid CUID' })
  afterActivityId!: string;

  @ApiProperty({
    maxLength: 1000,
    description: 'Leader-only coaching comment (1–1000 chars, multiline allowed)',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters({ allowNewlines: true })
  text!: string;
}
