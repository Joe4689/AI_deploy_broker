import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActivityDirection, ActivityType, CallOutcome } from '@prisma/client';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';
import { READY_TAG_CODES } from '../../scoring/note-tags';
import type { ReadyTag } from '../../scoring/note-tags';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import {
  IsCallOutcomeValid,
  IsContentValid,
  IsDirectionValid,
  IsDurationValid,
  IsOnlyForNotes,
  IsValidOccurredAt,
} from './validators/activity.validators';

export class CreateActivityDto {
  @ApiProperty({
    enum: [ActivityType.CALL, ActivityType.WHATSAPP, ActivityType.NOTE],
    description:
      'Type of activity (CALL, WHATSAPP, or NOTE; STATUS_CHANGE is forbidden)',
  })
  @IsIn([ActivityType.CALL, ActivityType.WHATSAPP, ActivityType.NOTE], {
    message: 'type must be CALL, WHATSAPP, or NOTE',
  })
  type!: ActivityType;

  @ApiPropertyOptional({
    enum: ActivityDirection,
    default: ActivityDirection.OUTBOUND,
    description:
      'Direction of the activity (OUTBOUND or INBOUND; INBOUND is only allowed for WHATSAPP and requires content)',
  })
  @IsOptional()
  @IsIn([ActivityDirection.OUTBOUND, ActivityDirection.INBOUND], {
    message: 'direction must be OUTBOUND or INBOUND',
  })
  @IsDirectionValid()
  direction?: ActivityDirection;

  @ApiPropertyOptional({
    enum: CallOutcome,
    description: 'Outcome of the call (required for CALL, forbidden otherwise)',
  })
  @ValidateIf(
    (o: CreateActivityDto) =>
      o.type === ActivityType.CALL || o.callOutcome !== undefined,
  )
  @IsCallOutcomeValid()
  callOutcome?: CallOutcome;

  @ApiPropertyOptional({
    type: Number,
    minimum: 0,
    maximum: 14400,
    description: 'Call duration in seconds (0..14400, optional, CALL only)',
  })
  @ValidateIf(
    (o: CreateActivityDto) =>
      o.type !== ActivityType.CALL || o.durationSeconds !== undefined,
  )
  @IsDurationValid()
  durationSeconds?: number;

  @ApiPropertyOptional({
    maxLength: 2000,
    description:
      'Activity content or note (required for INBOUND WHATSAPP and for a NOTE without a tag, optional otherwise, max 2000 characters)',
  })
  @ValidateIf(
    (o: CreateActivityDto) =>
      o.type === ActivityType.NOTE ||
      o.direction === ActivityDirection.INBOUND ||
      o.content !== undefined,
  )
  @IsContentValid()
  content?: string;

  @ApiPropertyOptional({
    enum: READY_TAG_CODES,
    description:
      'NOTE only: what the note says about the client. It moves the score. Not together with noteTagId',
  })
  @IsOptional()
  @IsIn(READY_TAG_CODES)
  @IsOnlyForNotes()
  readyTag?: ReadyTag;

  @ApiPropertyOptional({
    description: "NOTE only: one of the team's own tags, from GET /note-tags",
  })
  @IsOptional()
  @IsString()
  @Matches(CUID_REGEX, { message: 'noteTagId must be a valid CUID' })
  @IsOnlyForNotes()
  noteTagId?: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'ISO 8601 date string when activity occurred (default now; not > 2 min in future, not > 30 days in past)',
  })
  @IsOptional()
  @IsISO8601(
    { strict: true },
    { message: 'occurredAt must be a valid ISO 8601 date string' },
  )
  @IsValidOccurredAt()
  occurredAt?: string;

  @ApiPropertyOptional({
    description:
      'Optional CUID of a PENDING follow-up on this lead to complete atomically in the same transaction',
  })
  @IsOptional()
  @IsString()
  @Matches(CUID_REGEX, { message: 'completeFollowUpId must be a valid CUID' })
  completeFollowUpId?: string;
}
