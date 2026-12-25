import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  CoachingReviewStatus,
  LeadStatus,
  NotificationType,
  Prisma,
  Role,
  Seniority,
  SiteVisitStatus,
  User,
} from '@prisma/client';
import { OneOnOneDto } from '../coaching/one-on-ones/dto/one-on-one.dto';
import { getCairoPeriodBounds } from '../dashboard/utils/period-bounds.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  TeamAttentionItemDto,
} from './dto/team-attention-item.dto';
import {
  TeamBrokerDetailDto,
  TeamBrokerRowDto,
} from './dto/team-broker.dto';
import { TeamOverviewResponseDto } from './dto/team-overview-response.dto';
import {
  FIRST_REPLY_WINDOW_DAYS,
  activeLeadCounts,
  capacityFor,
  firstReplyMinutes,
  medianNumber,
} from './metrics/broker-metrics.util';
import {
  FIRST_REPLY_TARGET_MIN,
  STALE_DAYS,
  STALE_PATTERN_MIN_COUNT,
  UNREPLIED_ATTENTION_ACTIVE_MIN,
  brokerHealthStatus,
  emptyOpenPipeline,
  findOverdueCoachingCounts,
  findStaleTeamLeads,
  findUnrepliedTeamLeads,
  getCairoTomorrowBounds,
  getStaleCutoff,
} from './metrics/team-read-metrics.util';
import { activeMinutesBetween } from './rotation/active-minutes.util';
import {
  projectDeals,
  remainingQuarterDays,
  targetStatus,
} from './targets/projection.util';
import {
  cairoQuarter,
  cairoQuarterStartDate,
} from './targets/quarter.util';
import { TeamAccessService } from './team-access.service';

type TeamLeaderActor = Pick<User, 'id' | 'role' | 'brokerageId'>;

const MS_PER_DAY = 86_400_000;

interface ActiveMemberInfo {
  id: string;
  fullName: string;
  role: Role;
  seniority: Seniority;
  createdAt: Date;
}

function roundFirstReply(value: number | null | undefined): number | null {
  return value !== null && value !== undefined ? Math.round(value) : null;
}

function countByOwner(pairs: ReadonlyArray<{ assignedToId: string }>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const pair of pairs) {
    counts.set(pair.assignedToId, (counts.get(pair.assignedToId) ?? 0) + 1);
  }
  return counts;
}

@Injectable()
export class TeamReadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teamAccessService: TeamAccessService,
  ) {}

  /**
   * GET /team/overview: team-level snapshot metrics, target progress, stale breakdown,
   * today's lead distribution counts, and TO_REVIEW coaching queue.
   */
  async getOverview(
    user: TeamLeaderActor,
    now: Date = new Date(),
  ): Promise<TeamOverviewResponseDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const team = await tx.team.findUnique({
        where: { leaderId: user.id },
        select: { id: true, name: true },
      });
      if (!team) {
        throw new NotFoundException('Team not found');
      }

      const teamUsers = await tx.user.findMany({
        where: { OR: [{ teamId: team.id }, { id: user.id }] },
        select: { id: true, isActive: true },
      });

      const allMemberIds = Array.from(
        new Set([...teamUsers.map((u) => u.id), user.id]),
      );
      const activeMemberIds = Array.from(
        new Set([
          ...teamUsers.filter((u) => u.isActive).map((u) => u.id),
          ...teamUsers.filter((u) => u.id === user.id && u.isActive).map((u) => u.id),
        ]),
      );

      const todayBounds = getCairoPeriodBounds('today', now);
      const quarter = cairoQuarter(now);
      const since30d = new Date(
        now.getTime() - FIRST_REPLY_WINDOW_DAYS * MS_PER_DAY,
      );
      const staleCutoff = getStaleCutoff(now);

      const [
        activeLeads,
        unrepliedPairs,
        stalePairs,
        replyMinutesMap,
        teamTarget,
        quarterDealsDone,
        autoToday,
        manualToday,
        openReviews,
      ] = await Promise.all([
        tx.lead.count({
          where: {
            assignedToId: { in: allMemberIds },
            status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
          },
        }),
        findUnrepliedTeamLeads(tx, allMemberIds),
        findStaleTeamLeads(tx, allMemberIds, staleCutoff),
        firstReplyMinutes(tx, activeMemberIds, since30d, now),
        tx.teamTarget.findUnique({
          where: {
            teamId_quarterStart: {
              teamId: team.id,
              quarterStart: cairoQuarterStartDate(now),
            },
          },
          select: { dealsTarget: true },
        }),
        activeMemberIds.length > 0
          ? tx.deal.count({
              where: {
                closedById: { in: activeMemberIds },
                signedAt: { gte: quarter.start, lt: quarter.end },
              },
            })
          : Promise.resolve(0),
        tx.activity.count({
          where: {
            type: ActivityType.LEAD_WITHDRAWN,
            occurredAt: { gte: todayBounds.from, lte: todayBounds.to },
            lead: { assignedToId: { in: allMemberIds } },
          },
        }),
        tx.activity.count({
          where: {
            type: ActivityType.LEAD_REASSIGNED,
            userId: user.id,
            occurredAt: { gte: todayBounds.from, lte: todayBounds.to },
          },
        }),
        tx.coachingReview.findMany({
          where: {
            teamLeaderId: user.id,
            status: CoachingReviewStatus.TO_REVIEW,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { id: true, brokerId: true, reason: true },
        }),
      ]);

      let longestMin = 0;
      let longestBrokerId: string | null = null;
      if (unrepliedPairs.length > 0) {
        const unrepliedLeads = await tx.lead.findMany({
          where: { id: { in: unrepliedPairs.map((p) => p.id) } },
          orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }],
          select: { id: true, assignedToId: true, assignedAt: true },
        });
        for (const lead of unrepliedLeads) {
          if (!lead.assignedToId || !lead.assignedAt) {
            continue;
          }
          const minutes = activeMinutesBetween(lead.assignedAt, now);
          if (longestBrokerId === null || minutes > longestMin) {
            longestMin = minutes;
            longestBrokerId = lead.assignedToId;
          }
        }
      }

      const staleCountsByBroker = countByOwner(stalePairs);
      const topStaleBrokers = Array.from(staleCountsByBroker.entries())
        .sort((a, b) => {
          if (b[1] !== a[1]) return b[1] - a[1];
          return a[0].localeCompare(b[0]);
        })
        .slice(0, 2);

      const teamReplyValues = activeMemberIds
        .map((id) => replyMinutesMap.get(id))
        .filter((v): v is number => v !== null && v !== undefined);
      const teamMin = roundFirstReply(medianNumber(teamReplyValues));

      const queueBrokerIds = Array.from(
        new Set(openReviews.map((r) => r.brokerId)),
      );
      const oneOnOneByBroker = new Map<string, Date | null>();
      if (queueBrokerIds.length > 0) {
        const oneOnOnes = await tx.oneOnOne.findMany({
          where: {
            teamLeaderId: user.id,
            brokerId: { in: queueBrokerIds },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { brokerId: true, scheduledAt: true },
        });
        for (const item of oneOnOnes) {
          if (!oneOnOneByBroker.has(item.brokerId)) {
            oneOnOneByBroker.set(
              item.brokerId,
              item.scheduledAt.getTime() > now.getTime()
                ? item.scheduledAt
                : null,
            );
          }
        }
      }

      return {
        asOf: now,
        team: { id: team.id, name: team.name },
        brokerCount: activeMemberIds.length,
        activeLeads,
        unreplied: {
          count: unrepliedPairs.length,
          longestMin,
          brokerId: longestBrokerId,
        },
        firstReply: {
          teamMin,
          targetMin: FIRST_REPLY_TARGET_MIN,
        },
        target: teamTarget
          ? {
              done: quarterDealsDone,
              total: teamTarget.dealsTarget,
              endsAt: quarter.end,
              daysLeft: remainingQuarterDays(quarter, now),
            }
          : null,
        stale: {
          count: stalePairs.length,
          days: STALE_DAYS,
          topBrokerIds: topStaleBrokers.map(([brokerId]) => brokerId),
          topCount: topStaleBrokers.reduce((sum, [, count]) => sum + count, 0),
        },
        distributionToday: {
          auto: autoToday,
          manual: manualToday,
        },
        coachingQueue: openReviews.map((review) => ({
          brokerId: review.brokerId,
          reason: review.reason,
          reviewId: review.id,
          oneOnOneAt: oneOnOneByBroker.get(review.brokerId) ?? null,
        })),
      };
    });
  }

  /**
   * GET /team/attention: actionable attention items for active team members
   * (unreplied >= 40 active min, at_capacity, stale_pattern >= 5, visit_tomorrow) with nudgedAt.
   */
  async getAttention(
    user: TeamLeaderActor,
    now: Date = new Date(),
  ): Promise<TeamAttentionItemDto[]> {
    return this.prisma.tenantTransaction(async (tx) => {
      const team = await tx.team.findUnique({
        where: { leaderId: user.id },
        select: { id: true },
      });
      if (!team) {
        return [];
      }

      const activeMembers = await tx.user.findMany({
        where: {
          isActive: true,
          OR: [{ teamId: team.id }, { id: user.id }],
        },
        orderBy: [{ id: 'asc' }],
        select: { id: true, role: true },
      });

      const activeMemberIds = activeMembers.map((m) => m.id);
      if (activeMemberIds.length === 0) {
        return [];
      }

      const staleCutoff = getStaleCutoff(now);
      const tomorrow = getCairoTomorrowBounds(now);

      const [
        unrepliedPairs,
        stalePairs,
        activeCountsMap,
        tomorrowVisits,
        nudges,
      ] = await Promise.all([
        findUnrepliedTeamLeads(tx, activeMemberIds),
        findStaleTeamLeads(tx, activeMemberIds, staleCutoff),
        activeLeadCounts(tx, activeMemberIds),
        tx.siteVisit.findMany({
          where: {
            userId: { in: activeMemberIds },
            status: SiteVisitStatus.SCHEDULED,
            scheduledAt: { gte: tomorrow.start, lt: tomorrow.end },
          },
          orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            leadId: true,
            userId: true,
            scheduledAt: true,
            projectId: true,
            project: { select: { name: true } },
          },
        }),
        tx.notification.findMany({
          where: {
            type: NotificationType.NUDGE,
            entityId: user.id,
            userId: { in: activeMemberIds },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { userId: true, leadId: true, createdAt: true },
        }),
      ]);

      const latestNudgeByBroker = new Map<string, Date>();
      const latestNudgeByBrokerLead = new Map<string, Date>();
      for (const nudge of nudges) {
        if (!latestNudgeByBroker.has(nudge.userId)) {
          latestNudgeByBroker.set(nudge.userId, nudge.createdAt);
        }
        if (nudge.leadId) {
          const key = `${nudge.userId}:${nudge.leadId}`;
          if (!latestNudgeByBrokerLead.has(key)) {
            latestNudgeByBrokerLead.set(key, nudge.createdAt);
          }
        }
      }

      const nudgeFor = (brokerId: string, leadId?: string): Date | undefined =>
        leadId
          ? latestNudgeByBrokerLead.get(`${brokerId}:${leadId}`)
          : latestNudgeByBroker.get(brokerId);

      const items: TeamAttentionItemDto[] = [];

      if (unrepliedPairs.length > 0) {
        const unrepliedLeads = await tx.lead.findMany({
          where: { id: { in: unrepliedPairs.map((p) => p.id) } },
          select: { id: true, assignedToId: true, assignedAt: true },
        });
        const unrepliedItems: Array<{
          item: TeamAttentionItemDto;
          minutes: number;
        }> = [];
        for (const lead of unrepliedLeads) {
          if (!lead.assignedToId || !lead.assignedAt) {
            continue;
          }
          const minutes = activeMinutesBetween(lead.assignedAt, now);
          if (minutes < UNREPLIED_ATTENTION_ACTIVE_MIN) {
            continue;
          }
          const nudgedAt = nudgeFor(lead.assignedToId, lead.id);
          unrepliedItems.push({
            minutes,
            item: {
              id: `unreplied:${lead.id}`,
              kind: 'unreplied',
              brokerId: lead.assignedToId,
              leadId: lead.id,
              params: { minutes },
              ...(nudgedAt ? { nudgedAt } : {}),
            },
          });
        }
        unrepliedItems.sort((a, b) => {
          if (b.minutes !== a.minutes) return b.minutes - a.minutes;
          return a.item.id.localeCompare(b.item.id);
        });
        items.push(...unrepliedItems.map((u) => u.item));
      }

      const overCapacityItems: Array<{
        item: TeamAttentionItemDto;
        excess: number;
      }> = [];
      for (const member of activeMembers) {
        const active = activeCountsMap.get(member.id) ?? 0;
        const capacity = capacityFor(member.role);
        if (active > capacity) {
          const nudgedAt = nudgeFor(member.id);
          overCapacityItems.push({
            excess: active - capacity,
            item: {
              id: `at_capacity:${member.id}`,
              kind: 'at_capacity',
              brokerId: member.id,
              params: { active, capacity },
              ...(nudgedAt ? { nudgedAt } : {}),
            },
          });
        }
      }
      overCapacityItems.sort((a, b) => {
        if (b.excess !== a.excess) return b.excess - a.excess;
        return a.item.brokerId.localeCompare(b.item.brokerId);
      });
      items.push(...overCapacityItems.map((c) => c.item));

      const staleCountsByBroker = countByOwner(stalePairs);
      const stalePatternItems: Array<{
        item: TeamAttentionItemDto;
        count: number;
      }> = [];
      for (const member of activeMembers) {
        const count = staleCountsByBroker.get(member.id) ?? 0;
        if (count >= STALE_PATTERN_MIN_COUNT) {
          const nudgedAt = nudgeFor(member.id);
          stalePatternItems.push({
            count,
            item: {
              id: `stale_pattern:${member.id}`,
              kind: 'stale_pattern',
              brokerId: member.id,
              params: { count },
              ...(nudgedAt ? { nudgedAt } : {}),
            },
          });
        }
      }
      stalePatternItems.sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.item.brokerId.localeCompare(b.item.brokerId);
      });
      items.push(...stalePatternItems.map((s) => s.item));

      for (const visit of tomorrowVisits) {
        const nudgedAt = nudgeFor(visit.userId, visit.leadId);
        items.push({
          id: `visit_tomorrow:${visit.id}`,
          kind: 'visit_tomorrow',
          brokerId: visit.userId,
          leadId: visit.leadId,
          params: {
            scheduledAt: visit.scheduledAt.toISOString(),
            projectId: visit.projectId,
            projectName: visit.project.name,
          },
          ...(nudgedAt ? { nudgedAt } : {}),
        });
      }

      return items;
    });
  }

  /**
   * GET /team/brokers: per-member metrics, target pace, status, week activity, and open pipeline
   * for every active team member including the caller.
   */
  async getBrokers(
    user: TeamLeaderActor,
    now: Date = new Date(),
  ): Promise<TeamBrokerRowDto[]> {
    return this.prisma.tenantTransaction(async (tx) => {
      const result = await this.computeTeamBrokerRows(tx, user.id, now);
      return result.rows;
    });
  }

  /**
   * GET /team/brokers/:userId: broker row + team comparison averages, newest 1:1, and latest
   * 10 coaching sessions authored by the caller for that member (404 when outside caller's team).
   */
  async getBrokerDetail(
    user: TeamLeaderActor,
    userId: string,
    now: Date = new Date(),
  ): Promise<TeamBrokerDetailDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      await this.teamAccessService.assertActiveMember(user.id, userId, tx);

      const { rows, team } = await this.computeTeamBrokerRows(tx, user.id, now);
      const row = rows.find((r) => r.userId === userId);
      if (!row) {
        throw new NotFoundException('Team member not found');
      }

      const [latestOneOnOne, coachingNotes] = await Promise.all([
        userId !== user.id
          ? tx.oneOnOne.findFirst({
              where: {
                teamLeaderId: user.id,
                brokerId: userId,
              },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              include: {
                agendaItems: {
                  orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                  select: { id: true, text: true, done: true },
                },
              },
            })
          : Promise.resolve(null),
        tx.coachingSession.findMany({
          where: {
            teamLeaderId: user.id,
            brokerId: userId,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 10,
          select: {
            id: true,
            createdAt: true,
            topic: true,
            notes: true,
          },
        }),
      ]);

      const oneOnOne: OneOnOneDto | null = latestOneOnOne
        ? {
            id: latestOneOnOne.id,
            scheduledAt: latestOneOnOne.scheduledAt,
            durationMin: latestOneOnOne.durationMin,
            agenda: latestOneOnOne.agendaItems,
          }
        : null;

      return {
        userId: row.userId,
        fullName: row.fullName,
        role: row.role,
        seniority: row.seniority,
        isYou: row.isYou,
        joinedAt: row.joinedAt,
        capacity: row.capacity,
        stats: row.stats,
        team,
        oneOnOne,
        notes: coachingNotes,
      };
    });
  }

  private async computeTeamBrokerRows(
    tx: Prisma.TransactionClient,
    leaderId: string,
    now: Date,
  ): Promise<{
    rows: TeamBrokerRowDto[];
    team: {
      firstReplyMin: number | null;
      activeAvg: number;
      staleAvg: number;
      visitsToDeals: { deals: number; visits: number };
    };
  }> {
    const team = await tx.team.findUnique({
      where: { leaderId },
      select: { id: true },
    });
    if (!team) {
      return {
        rows: [],
        team: {
          firstReplyMin: null,
          activeAvg: 0,
          staleAvg: 0,
          visitsToDeals: { deals: 0, visits: 0 },
        },
      };
    }

    const activeMembers: ActiveMemberInfo[] = await tx.user.findMany({
      where: {
        isActive: true,
        OR: [{ teamId: team.id }, { id: leaderId }],
      },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        fullName: true,
        role: true,
        seniority: true,
        createdAt: true,
      },
    });

    const activeMemberIds = activeMembers.map((m) => m.id);
    if (activeMemberIds.length === 0) {
      return {
        rows: [],
        team: {
          firstReplyMin: null,
          activeAvg: 0,
          staleAvg: 0,
          visitsToDeals: { deals: 0, visits: 0 },
        },
      };
    }

    const quarter = cairoQuarter(now);
    const week = getCairoPeriodBounds('week', now);
    const since30d = new Date(
      now.getTime() - FIRST_REPLY_WINDOW_DAYS * MS_PER_DAY,
    );
    const staleCutoff = getStaleCutoff(now);

    const [
      activeCountsMap,
      unrepliedPairs,
      stalePairs,
      replyMinutesMap,
      overdueCoachingMap,
      teamTarget,
      quarterDealsGroups,
      quarterVisitsGroups,
      weekActivityGroups,
      weekVisitsGroups,
      pipelineGroups,
    ] = await Promise.all([
      activeLeadCounts(tx, activeMemberIds),
      findUnrepliedTeamLeads(tx, activeMemberIds),
      findStaleTeamLeads(tx, activeMemberIds, staleCutoff),
      firstReplyMinutes(tx, activeMemberIds, since30d, now),
      findOverdueCoachingCounts(tx, activeMemberIds, now),
      tx.teamTarget.findUnique({
        where: {
          teamId_quarterStart: {
            teamId: team.id,
            quarterStart: cairoQuarterStartDate(now),
          },
        },
        include: {
          brokerTargets: { select: { userId: true, dealsTarget: true } },
        },
      }),
      tx.deal.groupBy({
        by: ['closedById'],
        where: {
          closedById: { in: activeMemberIds },
          signedAt: { gte: quarter.start, lt: quarter.end },
        },
        _count: { id: true },
      }),
      tx.siteVisit.groupBy({
        by: ['userId'],
        where: {
          userId: { in: activeMemberIds },
          status: SiteVisitStatus.COMPLETED,
          scheduledAt: { gte: quarter.start, lt: quarter.end },
        },
        _count: { id: true },
      }),
      tx.activity.groupBy({
        by: ['userId', 'type'],
        where: {
          userId: { in: activeMemberIds },
          direction: ActivityDirection.OUTBOUND,
          type: {
            in: [ActivityType.CALL, ActivityType.WHATSAPP, ActivityType.NOTE],
          },
          occurredAt: { gte: week.from, lte: week.to },
        },
        _count: { id: true },
      }),
      tx.siteVisit.groupBy({
        by: ['userId'],
        where: {
          userId: { in: activeMemberIds },
          status: SiteVisitStatus.COMPLETED,
          scheduledAt: { gte: week.from, lte: week.to },
        },
        _count: { id: true },
      }),
      tx.lead.groupBy({
        by: ['assignedToId', 'status'],
        where: {
          assignedToId: { in: activeMemberIds },
          status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
        },
        _count: { id: true },
      }),
    ]);

    const unrepliedByMember = countByOwner(unrepliedPairs);
    const staleByMember = countByOwner(stalePairs);
    const targetByMember = new Map<string, number>(
      (teamTarget?.brokerTargets ?? []).map((bt) => [bt.userId, bt.dealsTarget]),
    );
    const closedByMember = new Map<string, number>(
      quarterDealsGroups.map((g) => [g.closedById, g._count.id]),
    );
    const quarterVisitsByMember = new Map<string, number>(
      quarterVisitsGroups.map((g) => [g.userId, g._count.id]),
    );
    const weekVisitsByMember = new Map<string, number>(
      weekVisitsGroups.map((g) => [g.userId, g._count.id]),
    );

    const weekActivitiesByMember = new Map<
      string,
      { calls: number; replies: number; notes: number }
    >();
    for (const g of weekActivityGroups) {
      const entry = weekActivitiesByMember.get(g.userId) ?? {
        calls: 0,
        replies: 0,
        notes: 0,
      };
      if (g.type === ActivityType.CALL) entry.calls = g._count.id;
      if (g.type === ActivityType.WHATSAPP) entry.replies = g._count.id;
      if (g.type === ActivityType.NOTE) entry.notes = g._count.id;
      weekActivitiesByMember.set(g.userId, entry);
    }

    const pipelineByMember = new Map<string, ReturnType<typeof emptyOpenPipeline>>();
    for (const g of pipelineGroups) {
      if (!g.assignedToId) continue;
      if (g.status === LeadStatus.WON || g.status === LeadStatus.LOST) continue;
      const pipe =
        pipelineByMember.get(g.assignedToId) ?? emptyOpenPipeline();
      pipe[g.status] = g._count.id;
      pipelineByMember.set(g.assignedToId, pipe);
    }

    const rows: TeamBrokerRowDto[] = activeMembers.map((member) => {
      const active = activeCountsMap.get(member.id) ?? 0;
      const stale = staleByMember.get(member.id) ?? 0;
      const unreplied = unrepliedByMember.get(member.id) ?? 0;
      const firstReplyMin = roundFirstReply(replyMinutesMap.get(member.id));
      const closed = closedByMember.get(member.id) ?? 0;
      const target = targetByMember.get(member.id) ?? 0;
      const projected = projectDeals(closed, quarter, now);
      const capacity = capacityFor(member.role);
      const overdueCoachingItems = overdueCoachingMap.get(member.id) ?? 0;
      const status = brokerHealthStatus({
        active,
        capacity,
        overdueCoachingItems,
        targetStatus: targetStatus({ target, projected }),
      });
      const weekActs = weekActivitiesByMember.get(member.id) ?? {
        calls: 0,
        replies: 0,
        notes: 0,
      };

      return {
        userId: member.id,
        fullName: member.fullName,
        role: member.role,
        seniority: member.seniority,
        isYou: member.id === leaderId,
        joinedAt: member.createdAt,
        capacity,
        stats: {
          active,
          stale,
          unreplied,
          firstReplyMin,
          closed,
          target,
          projected,
          status,
          visitsToDeals: {
            deals: closed,
            visits: quarterVisitsByMember.get(member.id) ?? 0,
          },
          week: {
            calls: weekActs.calls,
            replies: weekActs.replies,
            visits: weekVisitsByMember.get(member.id) ?? 0,
            notes: weekActs.notes,
          },
          pipeline: pipelineByMember.get(member.id) ?? emptyOpenPipeline(),
        },
      };
    });

    const teamReplyValues = activeMemberIds
      .map((id) => replyMinutesMap.get(id))
      .filter((v): v is number => v !== null && v !== undefined);
    const memberCount = rows.length;
    const totalActive = rows.reduce((sum, r) => sum + r.stats.active, 0);
    const totalStale = rows.reduce((sum, r) => sum + r.stats.stale, 0);
    const totalDeals = rows.reduce(
      (sum, r) => sum + r.stats.visitsToDeals.deals,
      0,
    );
    const totalVisits = rows.reduce(
      (sum, r) => sum + r.stats.visitsToDeals.visits,
      0,
    );

    return {
      rows,
      team: {
        firstReplyMin: roundFirstReply(medianNumber(teamReplyValues)),
        activeAvg:
          memberCount > 0 ? Math.round((totalActive / memberCount) * 10) / 10 : 0,
        staleAvg:
          memberCount > 0 ? Math.round((totalStale / memberCount) * 10) / 10 : 0,
        visitsToDeals: {
          deals: totalDeals,
          visits: totalVisits,
        },
      },
    };
  }
}
