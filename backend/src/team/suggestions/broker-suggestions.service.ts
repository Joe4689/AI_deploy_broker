import { Injectable, NotFoundException } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  FIRST_REPLY_WINDOW_DAYS,
  activeLeadCounts,
  capacityFor,
  firstReplyMinutes,
  medianNumber,
} from '../metrics/broker-metrics.util';
import { brokerFacts, brokerFit } from './broker-fit.util';
import { SuggestedBrokerDto } from './dto/suggested-broker.dto';

const MAX_SUGGESTIONS = 3;
const MS_PER_DAY = 86_400_000;

@Injectable()
export class BrokerSuggestionsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * GET /team/leads/:id/suggested-brokers: ranks active team members (excluding current
   * owner and caller) by area experience, first-reply speed, and capacity.
   */
  async suggestBrokers(
    user: Pick<User, 'id' | 'brokerageId'>,
    leadId: string,
    now: Date = new Date(),
  ): Promise<SuggestedBrokerDto[]> {
    return this.prisma.tenantTransaction(async (tx) => {
      const team = await tx.team.findUnique({
        where: { leaderId: user.id },
        select: { id: true },
      });
      if (!team) {
        throw new NotFoundException('Lead not found');
      }

      const [teamUsers, lead] = await Promise.all([
        tx.user.findMany({
          where: {
            OR: [{ teamId: team.id }, { id: user.id }],
          },
          select: {
            id: true,
            fullName: true,
            role: true,
            isActive: true,
          },
        }),
        tx.lead.findUnique({
          where: { id: leadId },
          select: {
            id: true,
            assignedToId: true,
            preferredAreas: true,
          },
        }),
      ]);

      const allTeamMemberIds = new Set(teamUsers.map((u) => u.id));
      if (
        !lead ||
        !lead.assignedToId ||
        !allTeamMemberIds.has(lead.assignedToId)
      ) {
        throw new NotFoundException('Lead not found');
      }

      const activeTeamMembers = teamUsers.filter((u) => u.isActive);
      const candidates = activeTeamMembers.filter(
        (u) => u.id !== lead.assignedToId && u.id !== user.id,
      );
      if (candidates.length === 0) {
        return [];
      }

      const since = new Date(
        now.getTime() - FIRST_REPLY_WINDOW_DAYS * MS_PER_DAY,
      );
      const activeTeamIds = activeTeamMembers.map((u) => u.id);
      const candidateIds = candidates.map((c) => c.id);

      const [replyMinutesMap, activeCountsMap, areaDealGroups] =
        await Promise.all([
          firstReplyMinutes(tx, activeTeamIds, since, now),
          activeLeadCounts(tx, candidateIds),
          lead.preferredAreas.length > 0
            ? tx.deal.groupBy({
                by: ['closedById'],
                where: {
                  closedById: { in: candidateIds },
                  property: {
                    project: { area: { in: lead.preferredAreas } },
                  },
                },
                _count: { id: true },
              })
            : Promise.resolve([]),
        ]);

      const teamReplyValues = activeTeamIds
        .map((id) => replyMinutesMap.get(id))
        .filter((v): v is number => v !== null && v !== undefined);
      const teamMedianReply = medianNumber(teamReplyValues) ?? 0;

      const dealsInAreaMap = new Map<string, number>(
        areaDealGroups.map((g) => [g.closedById, g._count.id]),
      );

      const ranked: SuggestedBrokerDto[] = candidates.map((candidate) => {
        const dealsInArea = dealsInAreaMap.get(candidate.id) ?? 0;
        const firstReplyMin =
          replyMinutesMap.get(candidate.id) ?? teamMedianReply;
        const active = activeCountsMap.get(candidate.id) ?? 0;
        const capacity = capacityFor(candidate.role);
        const overCapacity = active >= capacity;

        return {
          userId: candidate.id,
          fullName: candidate.fullName,
          fit: brokerFit({ dealsInArea, firstReplyMin, overCapacity }),
          facts: brokerFacts({
            dealsInArea,
            firstReplyMin,
            active,
            capacity,
            overCapacity,
          }),
          active,
          capacity,
          overCapacity,
        };
      });

      ranked.sort((a, b) => {
        if (b.fit !== a.fit) {
          return b.fit - a.fit;
        }
        if (a.active !== b.active) {
          return a.active - b.active;
        }
        const nameCmp = a.fullName.localeCompare(b.fullName);
        if (nameCmp !== 0) {
          return nameCmp;
        }
        return a.userId.localeCompare(b.userId);
      });

      return ranked.slice(0, MAX_SUGGESTIONS);
    });
  }
}
