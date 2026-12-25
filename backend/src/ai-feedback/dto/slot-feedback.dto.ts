import { ApiProperty } from '@nestjs/swagger';
import { AiFeedbackTarget, Prisma } from '@prisma/client';
import { IsIn, IsString, Matches } from 'class-validator';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import {
  MAX_SLOT_JSON_BYTES,
  SNAKE_CASE_IDENTIFIER_REGEX,
} from '../ai-feedback.constants';
import { IsJsonWithinBytes } from '../validators/json-within-bytes.validator';

export class SlotFeedbackDto {
  @ApiProperty({ enum: [AiFeedbackTarget.SLOT] })
  @IsIn([AiFeedbackTarget.SLOT])
  target!: typeof AiFeedbackTarget.SLOT;

  @ApiProperty({ description: 'Lead ID (CUID)' })
  @IsString()
  @Matches(CUID_REGEX, { message: 'leadId must be a valid CUID' })
  leadId!: string;

  @ApiProperty({
    pattern: '^[a-z_]{1,40}$',
    description: 'Slot name (snake_case, 1-40 chars)',
  })
  @IsString()
  @Matches(SNAKE_CASE_IDENTIFIER_REGEX, {
    message: 'slot must match ^[a-z_]{1,40}$',
  })
  slot!: string;

  @ApiProperty({
    nullable: true,
    description: 'New slot JSON value (max 1024 bytes serialized, null allowed)',
  })
  @IsJsonWithinBytes(MAX_SLOT_JSON_BYTES)
  value!: Prisma.InputJsonValue | null;

  @ApiProperty({
    nullable: true,
    description:
      'Previous slot JSON value (max 1024 bytes serialized, null allowed)',
  })
  @IsJsonWithinBytes(MAX_SLOT_JSON_BYTES)
  previous!: Prisma.InputJsonValue | null;
}
