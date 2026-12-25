import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SaveTeamTargetsDto } from './dto/save-team-targets.dto';
import { TeamTargetsResponseDto } from './dto/team-targets-response.dto';
import { projectDeals, targetStatus } from './projection.util';
import { cairoQuarter, cairoQuarterStartDate } from './quarter.util';

function noTeamTarget(): NotFoundException {
  return new NotFoundException({
    code: 'NO_TEAM_TARGET',
    message: 'No team target set for the current quarter',
  });
}

/** Returns the id of the team led by `leaderId`; no team means no target either. */
async function findLedTeamId(
  tx: Prisma.TransactionClient,
  leaderId: string,
): Promise<string> {
  const team = await tx.team.findUnique({
    where: { leaderId },
    select: { id: true },
  });
  if (!team) {
    throw noTeamTarget();
  }
  return team.id;
}

@Injectable()
export class TeamTargetsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * GET /team/targets: returns current-quarter team target, member split, closed deals,
   * and projected finish for the caller's led team.
   */
  async getTargets(
    user: Pick<User, 'id' | 'brokerageId'>,
    now: Date = new Date(),
  ): Promise<TeamTargetsResponseDto> {
    return this.prisma.tenantTransaction((tx) =>
      this.buildTargetsResponse(tx, user.id, now),
    );
  }

  /**
   * PUT /team/targets: validates and saves the current-quarter target split under a TeamTarget lock.
   */
  async saveTargets(
    user: Pick<User, 'id' | 'brokerageId'>,
    dto: SaveTeamTargetsDto,
    now: Date = new Date(),
  ): Promise<TeamTargetsResponseDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const teamId = await findLedTeamId(tx, user.id);

      const existingTarget = await tx.teamTarget.findUnique({
        where: {
          teamId_quarterStart: {
            teamId,
            quarterStart: cairoQuarterStartDate(now),
          },
        },
        select: { id: true },
      });
      if (!existingTarget) {
        throw noTeamTarget();
      }

      await tx.$executeRaw`SELECT id FROM team_targets WHERE id = ${existingTarget.id} FOR UPDATE`;

      const [lockedTarget, teamUsers] = await Promise.all([
        tx.teamTarget.findUnique({
          where: { id: existingTarget.id },
          select: { id: true, brokerageId: true, dealsTarget: true },
        }),
        tx.user.findMany({
          where: {
            OR: [{ teamId }, { id: user.id }],
          },
          select: { id: true, isActive: true },
        }),
      ]);

      if (!lockedTarget) {
        throw noTeamTarget();
      }

      const seenIds = new Set<string>();
      for (const row of dto.rows) {
        if (seenIds.has(row.userId)) {
          throw new BadRequestException(
            'Duplicate userId in target split rows',
          );
        }
        seenIds.add(row.userId);
      }

      const allTeamMemberIds = new Set(teamUsers.map((u) => u.id));
      const activeMemberIds = new Set(
        teamUsers.filter((u) => u.isActive).map((u) => u.id),
      );

      for (const row of dto.rows) {
        if (!allTeamMemberIds.has(row.userId)) {
          throw new NotFoundException('Team member not found');
        }
        if (!activeMemberIds.has(row.userId)) {
          throw new BadRequestException(
            'Inactive team member cannot be included in target split',
          );
        }
      }

      if (dto.rows.length !== activeMemberIds.size) {
        throw new BadRequestException(
          'Target split must include every active team member',
        );
      }

      const total = dto.rows.reduce((sum, row) => sum + row.target, 0);
      if (total !== lockedTarget.dealsTarget) {
        throw new BadRequestException({
          code: 'SPLIT_MISMATCH',
          total,
          teamTarget: lockedTarget.dealsTarget,
          message: `Target split total (${total}) must equal team target (${lockedTarget.dealsTarget})`,
        });
      }

      await tx.brokerTarget.deleteMany({
        where: {
          teamTargetId: lockedTarget.id,
          userId: { notIn: Array.from(activeMemberIds) },
        },
      });

      for (const row of dto.rows) {
        await tx.brokerTarget.upsert({
          where: {
            teamTargetId_userId: {
              teamTargetId: lockedTarget.id,
              userId: row.userId,
            },
          },
          update: { dealsTarget: row.target },
          create: {
            brokerageId: lockedTarget.brokerageId,
            teamTargetId: lockedTarget.id,
            userId: row.userId,
            dealsTarget: row.target,
          },
        });
      }

      await tx.teamTarget.update({
        where: { id: lockedTarget.id },
        data: {
          splitSavedAt: now,
          splitSavedById: user.id,
        },
      });

      return this.buildTargetsResponse(tx, user.id, now);
    });
  }

  private async buildTargetsResponse(
    tx: Prisma.TransactionClient,
    leaderId: string,
    now: Date,
  ): Promise<TeamTargetsResponseDto> {
    const quarter = cairoQuarter(now);
    const teamId = await findLedTeamId(tx, leaderId);

    const teamTarget = await tx.teamTarget.findUnique({
      where: {
        teamId_quarterStart: {
          teamId,
          quarterStart: cairoQuarterStartDate(now),
        },
      },
      include: {
        brokerTargets: {
          select: { userId: true, dealsTarget: true },
        },
      },
    });

    if (!teamTarget) {
      throw noTeamTarget();
    }

    const activeMembers = await tx.user.findMany({
      where: {
        isActive: true,
        OR: [{ teamId }, { id: leaderId }],
      },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      select: { id: true, fullName: true },
    });

    const activeMemberIds = activeMembers.map((m) => m.id);
    const closedGroups =
      activeMemberIds.length > 0
        ? await tx.deal.groupBy({
            by: ['closedById'],
            where: {
              closedById: { in: activeMemberIds },
              signedAt: { gte: quarter.start, lt: quarter.end },
            },
            _count: { id: true },
          })
        : [];

    const targetByUserId = new Map<string, number>(
      teamTarget.brokerTargets.map((bt) => [bt.userId, bt.dealsTarget]),
    );
    const closedByUserId = new Map<string, number>(
      closedGroups.map((g) => [g.closedById, g._count.id]),
    );

    const rows = activeMembers.map((member) => {
      const target = targetByUserId.get(member.id) ?? 0;
      const closed = closedByUserId.get(member.id) ?? 0;
      const projected = projectDeals(closed, quarter, now);
      return {
        userId: member.id,
        fullName: member.fullName,
        isYou: member.id === leaderId,
        target,
        closed,
        projected,
        status: targetStatus({ target, projected }),
      };
    });

    const totalTarget = rows.reduce((sum, r) => sum + r.target, 0);
    const totalClosed = rows.reduce((sum, r) => sum + r.closed, 0);

    return {
      quarter,
      teamTarget: teamTarget.dealsTarget,
      salesValue:
        teamTarget.salesValueEgp !== null
          ? Number(teamTarget.salesValueEgp)
          : null,
      setBy: teamTarget.setByLabel ?? null,
      savedAt: teamTarget.splitSavedAt ?? null,
      rows,
      totals: {
        target: totalTarget,
        closed: totalClosed,
        projected: projectDeals(totalClosed, quarter, now),
      },
    };
  }
}
