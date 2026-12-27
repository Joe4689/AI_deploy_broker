import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AI_SUGGESTION_FIELDS,
  M1_EXTRACTION_KINDS,
  M1_PERIODS,
} from '../m1.types';
import type {
  AiSuggestionField,
  M1ExtractionKind,
  M1Period,
} from '../m1.types';

export class AiSuggestionFieldDto {
  @ApiProperty({
    enum: AI_SUGGESTION_FIELDS,
    description: 'Target lead field for this suggestion',
  })
  field!: AiSuggestionField;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'number' }],
    description: 'Suggested field value',
  })
  value!: string | number;

  @ApiProperty({
    description: 'Human-readable label describing the suggestion',
  })
  label!: string;

  @ApiProperty({
    enum: M1_EXTRACTION_KINDS,
    description:
      "explicit: the client's own words. inferred and calculated: for the broker to check first",
  })
  extractionKind!: M1ExtractionKind;

  @ApiProperty({ description: "The client's own words", example: 'budget 7' })
  raw!: string;
}

export class AiSuggestionDetailDto {
  @ApiProperty({ description: 'Extracted M1 slot name' })
  name!: string;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }],
    description: 'Normalized slot value',
  })
  value!: string | number | boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Unit for numeric values (e.g. EGP), or null',
  })
  unit!: string | null;

  @ApiPropertyOptional({
    enum: M1_PERIODS,
    description: 'How often an installment is paid, when the client says it',
  })
  period?: M1Period;
}

export class AiSuggestionAnalysisDto {
  @ApiProperty({ description: 'Message analysis unique identifier (CUID)' })
  analysisId!: string;

  @ApiProperty({
    description: 'Analyzed inbound WhatsApp activity identifier (CUID)',
  })
  activityId!: string;

  @ApiProperty({ description: 'Timestamp when the analysis was created' })
  createdAt!: Date;

  @ApiProperty({
    description: 'First 120 characters of the analyzed inbound message',
  })
  messageExcerpt!: string;

  @ApiProperty({
    type: [String],
    description: 'Predicted M1 intents',
  })
  intents!: string[];

  @ApiProperty({
    type: () => [AiSuggestionFieldDto],
    description: 'Actionable lead field suggestions (empty when abstained)',
  })
  suggestions!: AiSuggestionFieldDto[];

  @ApiProperty({
    type: () => [AiSuggestionDetailDto],
    description: 'Additional informational slots extracted from the message',
  })
  details!: AiSuggestionDetailDto[];

  @ApiProperty({
    description: 'Whether M1 abstained from confident prediction',
  })
  abstained!: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Reason M1 abstained, or null',
  })
  abstainReason!: string | null;

  @ApiProperty({
    description: 'True when the analysis abstained and needs broker review',
  })
  needsReview!: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the suggestions were applied or dismissed (null = still pending)',
  })
  resolvedAt!: Date | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'M1 trace identifier',
  })
  traceId!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'M1 model version string',
  })
  modelVersion!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'M1 intent provider identifier',
  })
  intentProvider!: string | null;
}

export class DismissAiSuggestionResponseDto {
  @ApiProperty({ description: 'Resolved message analysis identifier (CUID)' })
  analysisId!: string;

  @ApiProperty({ description: 'Timestamp when the analysis was dismissed' })
  resolvedAt!: Date;
}
