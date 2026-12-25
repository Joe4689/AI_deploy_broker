import { Injectable } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  CallOutcome,
  LeadStatus,
  Prisma,
} from '@prisma/client';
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
}

/** Relations loaded for every activity returned as an ActivityDto. */
export const ACTIVITY_INCLUDE = {
  user: { select: { id: true, fullName: true } },
  fromUser: { select: { id: true, fullName: true } },
  toUser: { select: { id: true, fullName: true } },
} satisfies Prisma.ActivityInclude;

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
