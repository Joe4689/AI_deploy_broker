import { ApiProperty } from '@nestjs/swagger';
import { CoachingFeedbackRating } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { NoControlCharacters } from '../../../common/validation/no-control-characters.decorator';

export class SaveReviewFeedbackDto {
  @ApiProperty({
    enum: CoachingFeedbackRating,
    description: 'Overall feedback rating (KEEP or WORK_ON)',
  })
  @IsNotEmpty()
  @IsEnum(CoachingFeedbackRating)
  rating!: CoachingFeedbackRating;

  @ApiProperty({
    maxLength: 2000,
    description: 'Coaching feedback message (1–2000 chars, multiline allowed)',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @IsString()
  @MaxLength(2000)
  @NoControlCharacters({ allowNewlines: true })
  message!: string;

  @ApiProperty({
    description:
      'Whether to append the first sentence of the message to the broker’s future 1:1 agenda on send',
  })
  @IsBoolean()
  addToOneOnOne!: boolean;

  @ApiProperty({
    description:
      'False saves a draft; true marks REVIEWED, creates a coaching session, and notifies the broker',
  })
  @IsBoolean()
  send!: boolean;
}
