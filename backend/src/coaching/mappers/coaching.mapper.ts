import { Injectable } from '@nestjs/common';
import { CoachingActionItem, Prisma } from '@prisma/client';
import { CoachingActionItemDto } from '../dto/coaching-action-item.dto';
import { CoachingSessionDto } from '../dto/coaching-session.dto';

export const COACHING_SESSION_INCLUDE = {
  lead: { select: { id: true, fullName: true } },
  teamLeader: { select: { id: true, fullName: true } },
  broker: { select: { id: true, fullName: true } },
  actionItems: {
    orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.CoachingSessionInclude;

export type CoachingSessionPrismaEntity = Prisma.CoachingSessionGetPayload<{
  include: typeof COACHING_SESSION_INCLUDE;
}>;

@Injectable()
export class CoachingMapper {
  toActionItemDto(item: CoachingActionItem): CoachingActionItemDto {
    return {
      id: item.id,
      title: item.title,
      dueAt: item.dueAt,
      status: item.status,
      completedAt: item.completedAt,
    };
  }

  toSessionDto(session: CoachingSessionPrismaEntity): CoachingSessionDto {
    return {
      id: session.id,
      topic: session.topic,
      notes: session.notes,
      // Relations are selected as exactly { id, fullName } by COACHING_SESSION_INCLUDE
      lead: session.lead,
      teamLeader: session.teamLeader,
      broker: session.broker,
      acknowledgedAt: session.acknowledgedAt,
      createdAt: session.createdAt,
      actionItems: session.actionItems.map((item) =>
        this.toActionItemDto(item),
      ),
    };
  }
}
