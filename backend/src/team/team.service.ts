import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  FollowUpStatus,
  LeadStatus,
  NotificationType,
  Prisma,
  User,
} from '@prisma/client';
import { FieldCryptoService } from '../crypto/field-crypto.service';
import { getCairoPeriodBounds } from '../dashboard/utils/period-bounds.util';
import { LEAD_INCLUDE, LeadMapper } from '../leads/mappers/lead.mapper';
import { buildBucketFilter } from '../leads/utils/lead-score.util';
import { buildLeadSearchFilter } from '../leads/utils/lead-search.util';
import { isClosedLeadStatus } from '../leads/utils/lead-transition.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { AutoAssignLeadResponseDto } from './dto/auto-assign-lead-response.dto';
import { GetTeamLeadsQueryDto } from './dto/get-team-leads-query.dto';
import { NudgeMemberResponseDto } from './dto/nudge-member-response.dto';
import { NudgeMemberDto } from './dto/nudge-member.dto';
import { ReassignLeadResponseDto } from './dto/reassign-lead-response.dto';
import { ReassignLeadDto } from './dto/reassign-lead.dto';
import { TeamLeadListItemDto } from './dto/team-lead-list-item.dto';
import { TeamLeadListResponseDto } from './dto/team-lead-list-response.dto';
import { TeamMemberDto } from './dto/team-member.dto';
import {
  findStaleTeamLeads,
  findUnrepliedTeamLeads,
  getStaleCutoff,
} from './metrics/team-read-metrics.util';
import { advanceRotation } from './rotation/rotation-target.util';
import { TeamAccessService } from './team-access.service';
import { buildStuckLeadFilter, getStuckReasons } from './utils/stuck-lead.util';
import {
  notifyOwnershipChange,
  transferLeadOwnership,
} from './utils/transfer-lead-ownership.util';

export const NUDGE_WINDOW_MS = 10 * 60_000;

function nudgeBody(note: string | undefined, leadCount: number): string {
  const trimmedNote = note?.trim();
  if (trimmedNote) {
    return trimmedNote;
  }
  if (leadCount === 1) {
    return 'About 1 lead';
  }
  if (leadCount > 1) {
    return `About ${leadCount} leads`;
  }
  return 'Please follow up on your leads';
}

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: FieldCryptoService,
    private readonly leadMapper: LeadMapper,
    private readonly teamAccessService: TeamAccessService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * GET /team/members: returns members of the team led by caller with active lead and overdue follow-up counts.
   */
  async getTeamMembers(
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    now: Date = new Date(),
  ): Promise<TeamMemberDto[]> {
    const memberIds = await this.teamAccessService.getLedTeamMemberIds(user.id);
    if (memberIds.length === 0) {
      return [];
    }

    const [members, activeLeadGroups, overdueFollowUps] = await Promise.all([
      this.prisma.tenant.user.findMany({
        where: { id: { in: memberIds } },
        orderBy: { fullName: 'asc' },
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
      this.prisma.tenant.followUp.findMany({
        where: {
          userId: { in: memberIds },
          status: FollowUpStatus.PENDING,
          dueAt: { lt: now },
          lead: {
            assignedToId: { in: memberIds },
            status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
          },
        },
        select: {
          userId: true,
          lead: { select: { assignedToId: true } },
        },
      }),
    ]);

    const activeLeadsByMember = new Map<string, number>();
    for (const group of activeLeadGroups) {
      if (group.assignedToId) {
        activeLeadsByMember.set(group.assignedToId, group._count.id);
      }
    }

    const overdueByMember = new Map<string, number>();
    for (const fu of overdueFollowUps) {
      if (fu.lead.assignedToId === fu.userId) {
        overdueByMember.set(
          fu.userId,
          (overdueByMember.get(fu.userId) ?? 0) + 1,
        );
      }
    }

    return members.map((member) => ({
      ...member,
      activeLeads: activeLeadsByMember.get(member.id) ?? 0,
      overdueFollowUps: overdueByMember.get(member.id) ?? 0,
    }));
  }

  /**
   * GET /team/leads: returns paginated leads assigned to members of the caller's team.
   */
  async getTeamLeads(
    query: GetTeamLeadsQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    now: Date = new Date(),
  ): Promise<TeamLeadListResponseDto> {
    const {
      assigneeId,
      status,
      stuck,
      search,
      tab,
      bucket,
      sortBy,
      page,
      limit,
    } = query;

    return this.prisma.tenantTransaction(async (tx) => {
      const memberIds = await this.teamAccessService.getLedTeamMemberIds(
        user.id,
        tx,
      );
      if (
        memberIds.length === 0 ||
        (assigneeId && !memberIds.includes(assigneeId))
      ) {
        return {
          items: [],
          page,
          limit,
          total: 0,
          counts: { all: 0, unreplied: 0, stale: 0, won: 0 },
        };
      }

      const targetMemberIds = assigneeId ? [assigneeId] : memberIds;
      const searchFilter = buildLeadSearchFilter(search, this.crypto);
      const baseWhere: Prisma.LeadWhereInput = {
        assignedToId: assigneeId ?? { in: memberIds },
        ...(searchFilter ? searchFilter : {}),
      };

      const staleCutoff = getStaleCutoff(now);
      const monthBounds = getCairoPeriodBounds('month', now);
      const wonThisMonthFilter: Prisma.LeadWhereInput = {
        status: LeadStatus.WON,
        deal: {
          signedAt: { gte: monthBounds.from, lte: monthBounds.to },
        },
      };

      const [unrepliedPairs, stalePairs] = await Promise.all([
        findUnrepliedTeamLeads(tx, targetMemberIds),
        findStaleTeamLeads(tx, targetMemberIds, staleCutoff),
      ]);
      const unrepliedIds = unrepliedPairs.map((p) => p.id);
      const staleIds = stalePairs.map((p) => p.id);

      const andConditions: Prisma.LeadWhereInput[] = [];
      if (searchFilter) {
        andConditions.push(searchFilter);
      }
      if (status && status.length > 0) {
        andConditions.push({ status: { in: status } });
      }
      if (stuck === true) {
        andConditions.push(buildStuckLeadFilter(now));
      }
      if (bucket) {
        andConditions.push({ score: buildBucketFilter(bucket) });
      }
      if (tab === 'unreplied') {
        andConditions.push({ id: { in: unrepliedIds } });
      } else if (tab === 'stale') {
        andConditions.push({ id: { in: staleIds } });
      } else if (tab === 'won') {
        andConditions.push(wonThisMonthFilter);
      }

      const where: Prisma.LeadWhereInput = {
        assignedToId: assigneeId ?? { in: memberIds },
        ...(andConditions.length > 0 ? { AND: andConditions } : {}),
      };

      const orderBy: Prisma.LeadOrderByWithRelationInput[] = [
        ...(sortBy === 'score'
          ? [{ score: { sort: 'desc', nulls: 'last' } } as const]
          : []),
        { nextFollowUpAt: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'desc' },
        { id: 'asc' },
      ];

      const skip = (page - 1) * limit;
      const take = limit;

      const [total, items, allCount, unrepliedCount, staleCount, wonCount] =
        await Promise.all([
          tx.lead.count({ where }),
          tx.lead.findMany({
            where,
            orderBy,
            skip,
            take,
            include: LEAD_INCLUDE,
          }),
          tx.lead.count({ where: baseWhere }),
          searchFilter
            ? tx.lead.count({
                where: { AND: [baseWhere, { id: { in: unrepliedIds } }] },
              })
            : Promise.resolve(unrepliedIds.length),
          searchFilter
            ? tx.lead.count({
                where: { AND: [baseWhere, { id: { in: staleIds } }] },
              })
            : Promise.resolve(staleIds.length),
          tx.lead.count({
            where: { AND: [baseWhere, wonThisMonthFilter] },
          }),
        ]);

      const mappedItems: TeamLeadListItemDto[] = items.map((item) =>
        Object.assign(this.leadMapper.toListItemDto(item), {
          assignee: item.assignedTo
            ? { id: item.assignedTo.id, fullName: item.assignedTo.fullName }
            : { id: item.assignedToId ?? '', fullName: '' },
          stuckReasons: getStuckReasons(item, now),
        }),
      );

      return {
        items: mappedItems,
        page,
        limit,
        total,
        counts: {
          all: allCount,
          unreplied: unrepliedCount,
          stale: staleCount,
          won: wonCount,
        },
      };
    });
  }

  /**
   * POST /team/leads/:id/reassign: manually transfers an open team lead to an active team member (or caller).
   */
  async reassignLead(
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    leadId: string,
    dto: ReassignLeadDto,
  ): Promise<ReassignLeadResponseDto> {
    const now = new Date();

    const { change, response } = await this.prisma.tenantTransaction(
      async (tx) => {
        // Snapshot initial owner before blocking on the row lock so concurrent reassigns reject stale state
        const preLockLead = await tx.lead.findUnique({
          where: { id: leadId },
          select: { assignedToId: true },
        });

        await tx.$executeRaw`SELECT id FROM leads WHERE id = ${leadId} FOR UPDATE`;

        const [lead, memberIds] = await Promise.all([
          tx.lead.findUnique({
            where: { id: leadId },
            select: {
              id: true,
              brokerageId: true,
              status: true,
              assignedToId: true,
              assignedTo: { select: { id: true, fullName: true } },
            },
          }),
          this.teamAccessService.getLedTeamMemberIds(user.id, tx),
        ]);

        if (
          !lead ||
          !lead.assignedToId ||
          !memberIds.includes(lead.assignedToId)
        ) {
          throw new NotFoundException('Lead not found');
        }

        if (isClosedLeadStatus(lead.status)) {
          throw new ConflictException(
            'Cannot reassign a lead that is WON or LOST',
          );
        }

        if (preLockLead && preLockLead.assignedToId !== lead.assignedToId) {
          throw new ConflictException(
            'Lead ownership was concurrently modified by another request',
          );
        }

        if (lead.assignedToId === dto.toUserId) {
          throw new ConflictException(
            'Lead is already assigned to this team member',
          );
        }

        const toUser = await this.teamAccessService.assertActiveMember(
          user.id,
          dto.toUserId,
          tx,
        );

        const transferChange = await transferLeadOwnership(tx, {
          brokerageId: lead.brokerageId,
          leadId: lead.id,
          fromUserId: lead.assignedToId,
          toUserId: toUser.id,
          actorUserId: user.id,
          kind: 'LEAD_REASSIGNED',
          reason: dto.reason,
          now,
        });

        return {
          change: transferChange,
          response: {
            leadId: lead.id,
            fromUser: {
              id: lead.assignedToId,
              fullName: lead.assignedTo?.fullName ?? '',
            },
            toUser: {
              id: toUser.id,
              fullName: toUser.fullName,
            },
            assignedAt: now,
          },
        };
      },
    );

    await notifyOwnershipChange(
      this.notificationsService,
      user.brokerageId,
      change,
    );

    return response;
  }

  /**
   * POST /team/leads/:id/auto-assign: lets the round-robin rotation pick the next eligible
   * brokerage agent for an open team lead, clears assignedManually, and notifies both agents.
   */
  async autoAssignLead(
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    leadId: string,
    now: Date = new Date(),
  ): Promise<AutoAssignLeadResponseDto> {
    const { change, response } = await this.prisma.tenantTransaction(
      async (tx) => {
        // Snapshot initial owner before blocking on the row lock so concurrent rotation/reassign rejects stale state
        const preLockLead = await tx.lead.findUnique({
          where: { id: leadId },
          select: { assignedToId: true },
        });

        await tx.$executeRaw`SELECT id FROM leads WHERE id = ${leadId} FOR UPDATE`;
        await tx.$executeRaw`SELECT id FROM brokerages WHERE id = ${user.brokerageId} FOR NO KEY UPDATE`;

        const [lead, memberIds] = await Promise.all([
          tx.lead.findUnique({
            where: { id: leadId },
            select: {
              id: true,
              brokerageId: true,
              status: true,
              assignedToId: true,
            },
          }),
          this.teamAccessService.getLedTeamMemberIds(user.id, tx),
        ]);

        if (
          !lead ||
          !lead.assignedToId ||
          !memberIds.includes(lead.assignedToId) ||
          isClosedLeadStatus(lead.status)
        ) {
          throw new NotFoundException('Lead not found');
        }

        if (preLockLead && preLockLead.assignedToId !== lead.assignedToId) {
          throw new ConflictException(
            'Lead ownership was concurrently modified by another request',
          );
        }

        const nextUserId = await advanceRotation(
          tx,
          lead.brokerageId,
          lead.assignedToId,
        );
        if (!nextUserId) {
          throw new ConflictException(
            'No eligible agent available for automatic assignment',
          );
        }

        const nextUser = await tx.user.findUnique({
          where: { id: nextUserId },
          select: { id: true, fullName: true },
        });
        if (!nextUser) {
          throw new ConflictException(
            'No eligible agent available for automatic assignment',
          );
        }

        const transferChange = await transferLeadOwnership(tx, {
          brokerageId: lead.brokerageId,
          leadId: lead.id,
          fromUserId: lead.assignedToId,
          toUserId: nextUser.id,
          actorUserId: user.id,
          kind: 'LEAD_REASSIGNED',
          assignedManually: false,
          now,
        });

        return {
          change: transferChange,
          response: {
            leadId: lead.id,
            assignedTo: {
              id: nextUser.id,
              fullName: nextUser.fullName,
            },
            leftTeam: !memberIds.includes(nextUser.id),
          },
        };
      },
    );

    await notifyOwnershipChange(
      this.notificationsService,
      user.brokerageId,
      change,
      { leftTeam: response.leftTeam },
    );

    return response;
  }

  /**
   * POST /team/members/:userId/nudge: sends an in-app nudge notification to an active team member,
   * rate-limited to one nudge per leader+member in any sliding 10-minute window.
   */
  async nudgeMember(
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    memberId: string,
    dto: NudgeMemberDto,
    now: Date = new Date(),
  ): Promise<NudgeMemberResponseDto> {
    const leadIds = dto.leadIds ?? [];

    return this.prisma.tenantTransaction(async (tx) => {
      const member = await this.teamAccessService.assertActiveMember(
        user.id,
        memberId,
        tx,
      );
      // Serializes nudges to this member so the 10-minute window check below is race-free
      await tx.$executeRaw`SELECT id FROM users WHERE id = ${member.id} FOR NO KEY UPDATE`;

      if (leadIds.length > 0) {
        const ownedLeads = await tx.lead.findMany({
          where: {
            id: { in: leadIds },
            assignedToId: member.id,
          },
          select: { id: true },
        });
        if (ownedLeads.length !== leadIds.length) {
          throw new NotFoundException('Lead not found');
        }
      }

      const windowStart = new Date(now.getTime() - NUDGE_WINDOW_MS);
      const recentNudge = await tx.notification.findFirst({
        where: {
          userId: member.id,
          type: NotificationType.NUDGE,
          entityId: user.id,
          createdAt: { gte: windowStart },
        },
        select: { id: true },
      });

      if (recentNudge) {
        throw new HttpException(
          {
            message:
              'You can only nudge this team member once every 10 minutes',
            error: 'Too Many Requests',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      const created = await tx.notification.create({
        data: {
          brokerageId: user.brokerageId,
          userId: member.id,
          type: NotificationType.NUDGE,
          title: 'Your team leader nudged you',
          body: nudgeBody(dto.note, leadIds.length),
          leadId: leadIds.length === 1 ? leadIds[0] : null,
          entityId: user.id,
          dedupeKey: `nudge:${randomUUID()}`,
          createdAt: now,
        },
        select: { createdAt: true },
      });

      return { sentAt: created.createdAt };
    });
  }
}
