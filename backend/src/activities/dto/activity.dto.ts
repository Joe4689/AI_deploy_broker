import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ActivityDirection,
  ActivityType,
  CallOutcome,
  LeadStatus,
  MessageAnalysisStatus,
  NoteTagStatus,
  TranscriptStatus,
  VoiceAudioStatus,
} from '@prisma/client';
import { READY_TAG_CODES } from '../../scoring/note-tags';
import type { ReadyTag } from '../../scoring/note-tags';

export class ActivityUserSummaryDto {
  @ApiProperty({ description: 'User unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Full name of user who recorded the activity' })
  fullName!: string;
}

export class ActivityLeadSummaryDto {
  @ApiProperty({ description: 'Lead unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ enum: LeadStatus, description: 'Current status of the lead' })
  status!: LeadStatus;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Timestamp when lead was last contacted, or null',
  })
  lastContactedAt!: Date | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Timestamp when next follow-up is due, or null',
  })
  nextFollowUpAt!: Date | null;
}

export class ActivityTagDto {
  @ApiProperty({
    enum: READY_TAG_CODES,
    nullable: true,
    description: "A ready-made tag, or null for one of the team's own",
  })
  code!: ReadyTag | null;

  @ApiProperty({ type: String, nullable: true })
  id!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The name of the team's own tag",
  })
  name!: string | null;

  @ApiProperty({
    enum: NoteTagStatus,
    description: 'Only an ACTIVE tag moves the score',
  })
  status!: NoteTagStatus;
}

export class VoiceNoteDto {
  @ApiProperty()
  seconds!: number;

  @ApiProperty({
    enum: VoiceAudioStatus,
    description:
      'SAVED: the sound is at GET /leads/:id/voice-notes/:activityId',
  })
  audio!: VoiceAudioStatus;

  @ApiProperty({
    enum: TranscriptStatus,
    description:
      'DONE: the text is in `content`. WAITING: no transcription module has read it yet',
  })
  transcript!: TranscriptStatus;

  @ApiProperty({ type: Number, nullable: true, description: '0 to 1' })
  confidence!: number | null;

  @ApiProperty({ type: String, nullable: true })
  transcriber!: string | null;
}

export class ActivityDto {
  @ApiProperty({ description: 'Activity unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ enum: ActivityType, description: 'Activity type' })
  type!: ActivityType;

  @ApiProperty({
    enum: ActivityDirection,
    description: 'Activity direction (OUTBOUND or INBOUND)',
  })
  direction!: ActivityDirection;

  @ApiPropertyOptional({
    enum: CallOutcome,
    nullable: true,
    description: 'Outcome of call activity, or null',
  })
  callOutcome!: CallOutcome | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Duration in seconds for call activity, or null',
  })
  durationSeconds!: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Content or notes of activity, or null',
  })
  content!: string | null;

  @ApiPropertyOptional({
    enum: LeadStatus,
    nullable: true,
    description: 'Previous lead status for STATUS_CHANGE activity, or null',
  })
  fromStatus!: LeadStatus | null;

  @ApiPropertyOptional({
    enum: LeadStatus,
    nullable: true,
    description: 'New lead status for STATUS_CHANGE activity, or null',
  })
  toStatus!: LeadStatus | null;

  @ApiProperty({
    type: Date,
    description: 'Timestamp when the activity occurred',
  })
  occurredAt!: Date;

  @ApiProperty({
    type: Date,
    description: 'Timestamp when the activity record was created',
  })
  createdAt!: Date;

  @ApiProperty({
    type: () => ActivityUserSummaryDto,
    description: 'User who created the activity',
  })
  user!: ActivityUserSummaryDto;

  @ApiPropertyOptional({
    type: () => ActivityUserSummaryDto,
    nullable: true,
    description:
      'Previous owner for LEAD_REASSIGNED / LEAD_WITHDRAWN activities',
  })
  fromUser?: ActivityUserSummaryDto | null;

  @ApiPropertyOptional({
    type: () => ActivityUserSummaryDto,
    nullable: true,
    description: 'New owner for LEAD_REASSIGNED / LEAD_WITHDRAWN activities',
  })
  toUser?: ActivityUserSummaryDto | null;

  @ApiPropertyOptional({
    type: () => ActivityTagDto,
    description: 'What a tagged NOTE says about the client',
  })
  tag?: ActivityTagDto;

  @ApiPropertyOptional({
    type: Date,
    description: 'When a NOTE was undone. It no longer moves the score',
  })
  undoneAt?: Date;

  @ApiPropertyOptional({
    type: () => VoiceNoteDto,
    description: 'Set on a WHATSAPP activity that is a voice note',
  })
  voiceNote?: VoiceNoteDto;
}

export class AiAnalysisSummaryDto {
  @ApiProperty({ description: 'Message analysis unique identifier (CUID)' })
  id!: string;

  @ApiProperty({
    enum: MessageAnalysisStatus,
    description: 'Current status of the M1 analysis',
  })
  status!: MessageAnalysisStatus;

  @ApiProperty({
    description:
      'True when the completed analysis abstained and needs broker review',
  })
  needsReview!: boolean;
}

export class CreateActivityResponseDto extends ActivityDto {
  @ApiProperty({
    type: () => ActivityLeadSummaryDto,
    description: 'Summary of the updated lead after activity was recorded',
  })
  lead!: ActivityLeadSummaryDto;

  @ApiPropertyOptional({
    type: () => AiAnalysisSummaryDto,
    nullable: true,
    description:
      'Place in the queue for the next scoring run (null unless INBOUND WHATSAPP and M1 is configured)',
  })
  aiAnalysis!: AiAnalysisSummaryDto | null;
}

export class TimelineResponseDto {
  @ApiProperty({
    type: () => [ActivityDto],
    description: 'List of activities on the lead timeline',
  })
  items!: ActivityDto[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Opaque base64url cursor for the next page of activities, or null',
  })
  nextCursor!: string | null;
}
