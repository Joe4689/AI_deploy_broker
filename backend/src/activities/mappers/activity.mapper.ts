import { Injectable } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  CallOutcome,
  LeadStatus,
  NoteTagStatus,
  Prisma,
  TranscriptStatus,
  VoiceAudioStatus,
} from '@prisma/client';
import type { ReadyTag } from '../../scoring/note-tags';
import {
  ActivityDto,
  ActivityLeadSummaryDto,
  AiAnalysisSummaryDto,
  CreateActivityResponseDto,
} from '../dto/activity.dto';

export interface ActivityPrismaEntity {
  id: string;
  brokerageId: string;
  leadId: string;
  userId: string;
  type: ActivityType;
  direction: ActivityDirection;
  callOutcome: CallOutcome | null;
  durationSeconds: number | null;
  content: string | null;
  fromStatus: LeadStatus | null;
  toStatus: LeadStatus | null;
  occurredAt: Date;
  createdAt: Date;
  user: {
    id: string;
    fullName: string;
  };
  fromUser?: {
    id: string;
    fullName: string;
  } | null;
  toUser?: {
    id: string;
    fullName: string;
  } | null;
  readyTag?: string | null;
  noteTag?: { id: string; name: string; status: NoteTagStatus } | null;
  undoneAt?: Date | null;
  voiceNote?: {
    seconds: number;
    audioStatus: VoiceAudioStatus;
    transcriptStatus: TranscriptStatus;
    confidence: number | null;
    transcriberVersion: string | null;
    createdAt: Date;
  } | null;
}

/** Relations loaded for every activity returned as an ActivityDto. */
export const ACTIVITY_INCLUDE = {
  user: { select: { id: true, fullName: true } },
  fromUser: { select: { id: true, fullName: true } },
  toUser: { select: { id: true, fullName: true } },
  noteTag: { select: { id: true, name: true, status: true } },
  // Without the sound itself
  voiceNote: {
    select: {
      seconds: true,
      audioStatus: true,
      transcriptStatus: true,
      confidence: true,
      transcriberVersion: true,
      createdAt: true,
    },
  },
} satisfies Prisma.ActivityInclude;

// A download still open after this ended with its server
const SAVING_LIMIT_MS = 2 * 60_000;

@Injectable()
export class ActivityMapper {
  toDto(activity: ActivityPrismaEntity): ActivityDto {
    return {
      id: activity.id,
      type: activity.type,
      direction: activity.direction,
      callOutcome: activity.callOutcome ?? null,
      durationSeconds: activity.durationSeconds ?? null,
      content: activity.content ?? null,
      fromStatus: activity.fromStatus ?? null,
      toStatus: activity.toStatus ?? null,
      occurredAt: activity.occurredAt,
      createdAt: activity.createdAt,
      user: {
        id: activity.user.id,
        fullName: activity.user.fullName,
      },
      ...(activity.fromUser
        ? {
            fromUser: {
              id: activity.fromUser.id,
              fullName: activity.fromUser.fullName,
            },
          }
        : {}),
      ...(activity.toUser
        ? {
            toUser: {
              id: activity.toUser.id,
              fullName: activity.toUser.fullName,
            },
          }
        : {}),
      ...tagOf(activity),
      ...(activity.undoneAt ? { undoneAt: activity.undoneAt } : {}),
      ...voiceNoteOf(activity),
    };
  }

  toCreateResponseDto(
    activity: ActivityPrismaEntity,
    lead: ActivityLeadSummaryDto,
    aiAnalysis: AiAnalysisSummaryDto | null = null,
  ): CreateActivityResponseDto {
    return Object.assign(this.toDto(activity), { lead, aiAnalysis });
  }
}

function tagOf({
  readyTag,
  noteTag,
}: ActivityPrismaEntity): Pick<ActivityDto, 'tag'> {
  if (readyTag) {
    return {
      tag: {
        code: readyTag as ReadyTag,
        id: null,
        name: null,
        status: NoteTagStatus.ACTIVE,
      },
    };
  }
  return noteTag ? { tag: { code: null, ...noteTag } } : {};
}

function voiceNoteOf({
  voiceNote,
}: ActivityPrismaEntity): Pick<ActivityDto, 'voiceNote'> {
  if (!voiceNote) {
    return {};
  }
  const wasLeft =
    voiceNote.audioStatus === VoiceAudioStatus.SAVING &&
    voiceNote.createdAt.getTime() < Date.now() - SAVING_LIMIT_MS;
  return {
    voiceNote: {
      seconds: voiceNote.seconds,
      audio: wasLeft ? VoiceAudioStatus.FAILED : voiceNote.audioStatus,
      transcript: voiceNote.transcriptStatus,
      confidence: voiceNote.confidence,
      transcriber: voiceNote.transcriberVersion,
    },
  };
}
