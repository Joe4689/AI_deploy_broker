import { Injectable } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  CallOutcome,
  FollowUpStatus,
  LeadStatus,
  OfferStatus,
  Prisma,
  SiteVisitStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { utcWallTime } from '../prisma/utc-wall-time.util';
import { TeamAccessService } from '../team/team-access.service';
import { DashboardPeriod } from './dto/dashboard-query.dto';
import {
  DashboardActivityDto,
  DashboardDealsDto,
  DashboardFollowUpsDto,
  DashboardMovementDto,
  DashboardOffersDto,
  DashboardPipelineDto,
  DashboardResponseDto,
  DashboardVisitsDto,
} from './dto/dashboard-response.dto';
import {
  TeamDashboardMemberRowDto,
  TeamDashboardTotalsDto,
} from './dto/team-dashboard-member-row.dto';
import { TeamDashboardResponseDto } from './dto/team-dashboard-response.dto';
import { getCairoPeriodBounds } from './utils/period-bounds.util';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teamAccessService: TeamAccessService,
  ) {}

  private computeContactedRate(contacted: number, total: number): number {
    if (total === 0) {
      return 0;
    }
    return new Prisma.Decimal(contacted)
      .div(total)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      .toNumber();
  }

  private initStatusRecord(): Record<LeadStatus, number> {
    return {
      [LeadStatus.NEW]: 0,
      [LeadStatus.CONTACTED]: 0,
      [LeadStatus.QUALIFIED]: 0,
      [LeadStatus.PROPERTIES_SENT]: 0,
      [LeadStatus.SITE_VISIT]: 0,
      [LeadStatus.NEGOTIATION]: 0,
      [LeadStatus.WON]: 0,
      [LeadStatus.LOST]: 0,
    };
  }

  async getBrokerDashboard(
    callerId: string,
    period: DashboardPeriod = DashboardPeriod.WEEK,
    referenceDate?: Date,
  ): Promise<DashboardResponseDto> {
    const { from, to } = getCairoPeriodBounds(period, referenceDate);
    const now = referenceDate ?? new Date();
    const inPeriod = { gte: from, lte: to };
    const callerActivityInPeriod = { userId: callerId, occurredAt: inPeriod };

    const [
      activityTypeGroups,
      answeredCallsCount,
      uniqueLeadsRows,
      pipelineGroups,
      newLeadsAssignedCount,
      statusChangeGroups,
      visitGroups,
      offersProposedCount,
      offersAcceptedCount,
      offersRejectedCount,
      dealsAggregate,
      followUpsPeriodRaw,
      overdueNowCount,
    ] = await Promise.all([
      // 1. Outbound activity by type (inbound client messages never count as broker action)
      this.prisma.tenant.activity.groupBy({
        by: ['type'],
        where: {
          ...callerActivityInPeriod,
          direction: ActivityDirection.OUTBOUND,
        },
        _count: { id: true },
      }),

      // 1b. Answered calls
      this.prisma.tenant.activity.count({
        where: {
          ...callerActivityInPeriod,
          direction: ActivityDirection.OUTBOUND,
          type: ActivityType.CALL,
          callOutcome: CallOutcome.ANSWERED,
        },
      }),

      // 1c. Unique leads contacted (outbound CALL or WHATSAPP), counted in the database
      this.prisma.tenantTransaction(
        (tx) => tx.$queryRaw<{ count: number }[]>`
          SELECT COUNT(DISTINCT "leadId")::int AS "count"
          FROM "activities"
          WHERE "userId" = ${callerId}
            AND "direction" = 'OUTBOUND'
            AND "type" IN ('CALL', 'WHATSAPP')
            AND "occurredAt" >= ${utcWallTime(from)}
            AND "occurredAt" <= ${utcWallTime(to)}
        `,
      ),

      // 2. Pipeline (current snapshot of caller's queue)
      this.prisma.tenant.lead.groupBy({
        by: ['status'],
        where: {
          assignedToId: callerId,
        },
        _count: { id: true },
      }),

      // 3a. Movement: new leads assigned in period
      this.prisma.tenant.lead.count({
        where: {
          assignedToId: callerId,
          assignedAt: inPeriod,
        },
      }),

      // 3b. Movement: status change activities by caller in period
      this.prisma.tenant.activity.groupBy({
        by: ['toStatus'],
        where: {
          ...callerActivityInPeriod,
          type: ActivityType.STATUS_CHANGE,
          toStatus: { not: null },
        },
        _count: { id: true },
      }),

      // 4. Visits by status (by scheduledAt in period)
      this.prisma.tenant.siteVisit.groupBy({
        by: ['status'],
        where: {
          userId: callerId,
          scheduledAt: inPeriod,
        },
        _count: { id: true },
      }),

      // 5a. Offers proposed (by createdAt in period)
      this.prisma.tenant.offer.count({
        where: {
          createdById: callerId,
          createdAt: inPeriod,
        },
      }),

      // 5b. Offers accepted (by respondedAt in period)
      this.prisma.tenant.offer.count({
        where: {
          createdById: callerId,
          status: OfferStatus.ACCEPTED,
          respondedAt: inPeriod,
        },
      }),

      // 5c. Offers rejected (by respondedAt in period)
      this.prisma.tenant.offer.count({
        where: {
          createdById: callerId,
          status: OfferStatus.REJECTED,
          respondedAt: inPeriod,
        },
      }),

      // 6. Deals closed (by signedAt in period)
      this.prisma.tenant.deal.aggregate({
        where: {
          closedById: callerId,
          signedAt: inPeriod,
        },
        _count: { id: true },
        _sum: {
          finalPrice: true,
          commissionAmount: true,
        },
      }),

      // 7a. Follow-ups in period (dueAt in period)
      this.prisma.tenantTransaction(async (tx) => {
        return tx.$queryRaw<
          {
            dueInPeriod: number;
            completedOnTime: number;
            completedLate: number;
          }[]
        >`
          SELECT
            COUNT(*)::int AS "dueInPeriod",
            COUNT(*) FILTER (
              WHERE "status" = 'DONE'
                AND "completedAt" IS NOT NULL
                AND "completedAt" <= "dueAt" + INTERVAL '60 minutes'
            )::int AS "completedOnTime",
            COUNT(*) FILTER (
              WHERE "status" = 'DONE'
                AND "completedAt" IS NOT NULL
                AND "completedAt" > "dueAt" + INTERVAL '60 minutes'
            )::int AS "completedLate"
          FROM "follow_ups"
          WHERE "userId" = ${callerId}
            AND "dueAt" >= ${utcWallTime(from)}
            AND "dueAt" <= ${utcWallTime(to)}
        `;
      }),

      // 7b. Overdue now (caller's pending follow-ups with dueAt < now and lead still assigned to caller)
      this.prisma.tenant.followUp.count({
        where: {
          userId: callerId,
          status: FollowUpStatus.PENDING,
          dueAt: { lt: now },
          lead: {
            assignedToId: callerId,
          },
        },
      }),
    ]);

    const activityCounts = new Map(
      activityTypeGroups.map((g) => [g.type, g._count.id]),
    );
    const activity: DashboardActivityDto = {
      calls: activityCounts.get(ActivityType.CALL) ?? 0,
      answeredCalls: answeredCallsCount,
      whatsappMessages: activityCounts.get(ActivityType.WHATSAPP) ?? 0,
      notes: activityCounts.get(ActivityType.NOTE) ?? 0,
      propertiesShared: activityCounts.get(ActivityType.PROPERTIES_SHARED) ?? 0,
      uniqueLeadsContacted: uniqueLeadsRows[0]?.count ?? 0,
    };

    const pipelineByStatus = this.initStatusRecord();
    let pipelineTotal = 0;
    for (const g of pipelineGroups) {
      pipelineByStatus[g.status] = g._count.id;
      pipelineTotal += g._count.id;
    }

    const pipeline: DashboardPipelineDto = {
      byStatus: pipelineByStatus,
      total: pipelineTotal,
    };

    const movedTo = this.initStatusRecord();
    for (const g of statusChangeGroups) {
      if (g.toStatus) {
        movedTo[g.toStatus] = g._count.id;
      }
    }

    const movement: DashboardMovementDto = {
      newLeadsAssigned: newLeadsAssignedCount,
      movedTo,
      lost: movedTo[LeadStatus.LOST],
    };

    const visitCounts = new Map(
      visitGroups.map((g) => [g.status, g._count.id]),
    );
    const visits: DashboardVisitsDto = {
      scheduled: visitCounts.get(SiteVisitStatus.SCHEDULED) ?? 0,
      completed: visitCounts.get(SiteVisitStatus.COMPLETED) ?? 0,
      noShow: visitCounts.get(SiteVisitStatus.NO_SHOW) ?? 0,
      cancelled: visitCounts.get(SiteVisitStatus.CANCELLED) ?? 0,
    };

    const offers: DashboardOffersDto = {
      proposed: offersProposedCount,
      accepted: offersAcceptedCount,
      rejected: offersRejectedCount,
    };

    const deals: DashboardDealsDto = {
      count: dealsAggregate._count.id ?? 0,
      totalValue: Number(dealsAggregate._sum.finalPrice ?? 0),
      totalCommission: Number(dealsAggregate._sum.commissionAmount ?? 0),
    };

    const followUpPeriodData = followUpsPeriodRaw[0] ?? {
      dueInPeriod: 0,
      completedOnTime: 0,
      completedLate: 0,
    };

    const followUps: DashboardFollowUpsDto = {
      dueInPeriod: Number(followUpPeriodData.dueInPeriod ?? 0),
      completedOnTime: Number(followUpPeriodData.completedOnTime ?? 0),
      completedLate: Number(followUpPeriodData.completedLate ?? 0),
      overdueNow: overdueNowCount,
    };

    return {
      period,
      from: from.toISOString(),
      to: to.toISOString(),
      activity,
      pipeline,
      movement,
      visits,
      offers,
      deals,
      followUps,
    };
  }

  async getTeamDashboard(
    callerId: string,
    period: DashboardPeriod = DashboardPeriod.WEEK,
    referenceDate?: Date,
  ): Promise<TeamDashboardResponseDto> {
    const { from, to } = getCairoPeriodBounds(period, referenceDate);
    const now = referenceDate ?? new Date();
    const inPeriod = { gte: from, lte: to };

    const memberIds =
      await this.teamAccessService.getLedTeamMemberIds(callerId);
    if (memberIds.length === 0) {
      const emptyTotals: TeamDashboardTotalsDto = {
        activeLeads: 0,
        newLeadsInPeriod: 0,
        contactedRate: 0,
        overdueFollowUps: 0,
        siteVisitsCompleted: 0,
        dealsWon: 0,
        commission: '0.00',
        leadsWithdrawnFrom: 0,
        leadsReceived: 0,
        coachingOpenItems: 0,
        coachingOverdueItems: 0,
      };
      return {
        period,
        from: from.toISOString(),
        to: to.toISOString(),
        totals: emptyTotals,
        members: [],
      };
    }

    const [
      members,
      activeLeadGroups,
      newLeadsAndContactedRows,
      overdueFollowUpRows,
      completedVisitGroups,
      dealGroups,
      withdrawnFromGroups,
      receivedGroups,
      coachingRows,
    ] = await Promise.all([
      this.prisma.tenant.user.findMany({
        where: { id: { in: memberIds } },
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          fullName: true,
          seniority: true,
          isActive: true,
        },
      }),

      this.prisma.tenant.lead.groupBy({
        by: ['assignedToId'],
        where: {
          assignedToId: { in: memberIds },
          status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
        },
        _count: { id: true },
      }),

      this.prisma.tenantTransaction(
        (tx) => tx.$queryRaw<
          {
            userId: string | null;
            newLeadsInPeriod: number;
            contactedNewLeads: number;
          }[]
        >`
          WITH member_new_leads AS (
            SELECT "assignedToId" AS "userId", "id" AS "leadId"
            FROM "leads"
            WHERE "assignedToId" = ANY(${memberIds}::text[])
              AND "assignedAt" >= ${utcWallTime(from)}
              AND "assignedAt" <= ${utcWallTime(to)}
            UNION
            SELECT "fromUserId" AS "userId", "leadId"
            FROM "activities"
            WHERE "fromUserId" = ANY(${memberIds}::text[])
              AND "type" IN ('LEAD_REASSIGNED', 'LEAD_WITHDRAWN')
              AND "occurredAt" >= ${utcWallTime(from)}
              AND "occurredAt" <= ${utcWallTime(to)}
          )
          -- The () grouping set adds a team row (userId NULL) that counts each lead once,
          -- even when it moved between two members during the period
          SELECT
            mnl."userId" AS "userId",
            COUNT(DISTINCT mnl."leadId")::int AS "newLeadsInPeriod",
            COUNT(DISTINCT mnl."leadId") FILTER (
              WHERE l."assignedToId" = mnl."userId"
                AND l."status" <> 'NEW'
            )::int AS "contactedNewLeads"
          FROM member_new_leads mnl
          JOIN "leads" l ON l."id" = mnl."leadId"
          GROUP BY GROUPING SETS ((mnl."userId"), ())
        `,
      ),

      this.prisma.tenantTransaction(
        (tx) => tx.$queryRaw<{ userId: string; count: number }[]>`
          SELECT f."userId" AS "userId", COUNT(*)::int AS "count"
          FROM "follow_ups" f
          JOIN "leads" l ON l."id" = f."leadId"
          WHERE f."userId" = ANY(${memberIds}::text[])
            AND f."status" = 'PENDING'
            AND f."dueAt" < ${utcWallTime(now)}
            AND l."assignedToId" = f."userId"
            AND l."status" NOT IN ('WON', 'LOST')
          GROUP BY f."userId"
        `,
      ),

      this.prisma.tenant.siteVisit.groupBy({
        by: ['userId'],
        where: {
          userId: { in: memberIds },
          status: SiteVisitStatus.COMPLETED,
          scheduledAt: inPeriod,
        },
        _count: { id: true },
      }),

      this.prisma.tenant.deal.groupBy({
        by: ['closedById'],
        where: {
          closedById: { in: memberIds },
          signedAt: inPeriod,
        },
        _count: { id: true },
        _sum: { commissionAmount: true },
      }),

      this.prisma.tenant.activity.groupBy({
        by: ['fromUserId'],
        where: {
          fromUserId: { in: memberIds },
          type: {
            in: [ActivityType.LEAD_REASSIGNED, ActivityType.LEAD_WITHDRAWN],
          },
          occurredAt: inPeriod,
        },
        _count: { id: true },
      }),

      this.prisma.tenant.activity.groupBy({
        by: ['toUserId'],
        where: {
          toUserId: { in: memberIds },
          type: {
            in: [ActivityType.LEAD_REASSIGNED, ActivityType.LEAD_WITHDRAWN],
          },
          occurredAt: inPeriod,
        },
        _count: { id: true },
      }),

      this.prisma.tenantTransaction(
        (tx) => tx.$queryRaw<
          {
            userId: string;
            openItems: number;
            overdueItems: number;
          }[]
        >`
          SELECT
            "brokerId" AS "userId",
            COUNT(*)::int AS "openItems",
            COUNT(*) FILTER (WHERE "dueAt" < ${utcWallTime(now)})::int AS "overdueItems"
          FROM "coaching_action_items"
          WHERE "brokerId" = ANY(${memberIds}::text[])
            AND "status" = 'OPEN'
          GROUP BY "brokerId"
        `,
      ),
    ]);

    const activeLeadsMap = new Map(
      activeLeadGroups.map((g) => [g.assignedToId, g._count.id]),
    );
    // Keyed by userId; the null key holds the team row from the () grouping set
    const newLeadsMap = new Map(
      newLeadsAndContactedRows.map((r) => [r.userId, r]),
    );
    const overdueFollowUpsMap = new Map(
      overdueFollowUpRows.map((r) => [r.userId, r.count]),
    );
    const siteVisitsCompletedMap = new Map(
      completedVisitGroups.map((g) => [g.userId, g._count.id]),
    );
    const dealsMap = new Map(dealGroups.map((g) => [g.closedById, g]));
    const withdrawnFromMap = new Map(
      withdrawnFromGroups.map((g) => [g.fromUserId, g._count.id]),
    );
    const receivedMap = new Map(
      receivedGroups.map((g) => [g.toUserId, g._count.id]),
    );
    const coachingMap = new Map(coachingRows.map((r) => [r.userId, r]));

    const memberRows: TeamDashboardMemberRowDto[] = members.map((member) => {
      const newLeads = newLeadsMap.get(member.id);
      const newLeadsInPeriod = newLeads?.newLeadsInPeriod ?? 0;
      const deals = dealsMap.get(member.id);
      const coaching = coachingMap.get(member.id);
      return {
        member,
        activeLeads: activeLeadsMap.get(member.id) ?? 0,
        newLeadsInPeriod,
        contactedRate: this.computeContactedRate(
          newLeads?.contactedNewLeads ?? 0,
          newLeadsInPeriod,
        ),
        overdueFollowUps: overdueFollowUpsMap.get(member.id) ?? 0,
        siteVisitsCompleted: siteVisitsCompletedMap.get(member.id) ?? 0,
        dealsWon: deals?._count.id ?? 0,
        commission: new Prisma.Decimal(
          deals?._sum.commissionAmount ?? 0,
        ).toFixed(2),
        leadsWithdrawnFrom: withdrawnFromMap.get(member.id) ?? 0,
        leadsReceived: receivedMap.get(member.id) ?? 0,
        coachingOpenItems: coaching?.openItems ?? 0,
        coachingOverdueItems: coaching?.overdueItems ?? 0,
      };
    });

    const sum = (pick: (row: TeamDashboardMemberRowDto) => number): number =>
      memberRows.reduce((total, row) => total + pick(row), 0);
    const teamNewLeadsInPeriod = newLeadsMap.get(null)?.newLeadsInPeriod ?? 0;

    return {
      period,
      from: from.toISOString(),
      to: to.toISOString(),
      totals: {
        activeLeads: sum((r) => r.activeLeads),
        newLeadsInPeriod: teamNewLeadsInPeriod,
        contactedRate: this.computeContactedRate(
          newLeadsMap.get(null)?.contactedNewLeads ?? 0,
          teamNewLeadsInPeriod,
        ),
        overdueFollowUps: sum((r) => r.overdueFollowUps),
        siteVisitsCompleted: sum((r) => r.siteVisitsCompleted),
        dealsWon: sum((r) => r.dealsWon),
        commission: dealGroups
          .reduce(
            (total, g) => total.plus(g._sum.commissionAmount ?? 0),
            new Prisma.Decimal(0),
          )
          .toFixed(2),
        leadsWithdrawnFrom: sum((r) => r.leadsWithdrawnFrom),
        leadsReceived: sum((r) => r.leadsReceived),
        coachingOpenItems: sum((r) => r.coachingOpenItems),
        coachingOverdueItems: sum((r) => r.coachingOverdueItems),
      },
      members: memberRows,
    };
  }
}
