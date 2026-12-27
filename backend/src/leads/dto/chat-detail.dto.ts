import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  M1_EXTRACTION_KINDS,
  M1_PERIODS,
  M1_REASONS,
  M1_SLOT_NAMES,
} from '../../m1/m1.types';
import type {
  M1ExtractionKind,
  M1Period,
  M1Range,
  M1Reason,
  M1SlotName,
} from '../../m1/m1.types';

export class ChatDetailDto {
  @ApiProperty({ enum: M1_SLOT_NAMES })
  name!: M1SlotName;

  @ApiProperty({
    oneOf: [
      { type: 'string' },
      { type: 'number' },
      { type: 'boolean' },
      {
        type: 'object',
        properties: {
          min: { type: 'number' },
          max: { type: 'number', nullable: true },
        },
      },
    ],
    description: 'The value, or a range. The max of "4+" is null',
  })
  value!: string | number | boolean | M1Range;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'A currency code, m2 or %, or null',
  })
  unit!: string | null;

  @ApiPropertyOptional({
    enum: M1_PERIODS,
    description: 'How often an installment is paid, when the client says it',
  })
  period?: M1Period;

  @ApiPropertyOptional({
    enum: M1_SLOT_NAMES,
    description: 'What an "excluded" detail refuses, such as location',
  })
  kind?: M1SlotName;

  @ApiProperty({
    enum: M1_EXTRACTION_KINDS,
    description:
      "explicit: the client's own words. inferred: from what they imply. calculated: worked out from their words by a rule",
  })
  extractionKind!: M1ExtractionKind;

  @ApiPropertyOptional({
    enum: M1_REASONS,
    description: "Why the value is not the client's own words",
  })
  reason?: M1Reason;

  @ApiProperty({ example: '12 مليون', description: "The client's own words" })
  raw!: string;

  @ApiProperty({ example: 0.9, description: '0 to 1' })
  confidence!: number;

  @ApiProperty({
    description: 'True when M1 was not sure about the message it comes from',
  })
  needsReview!: boolean;

  @ApiProperty({ description: 'When the client wrote it' })
  at!: Date;

  @ApiProperty({ description: 'The message on the timeline' })
  activityId!: string;
}
