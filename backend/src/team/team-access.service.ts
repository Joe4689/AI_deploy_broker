import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TeamAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns all member user IDs (active and inactive) of the team led by leaderId,
   * always including the leaderId itself. Returns [] if leaderId leads no team.
   */
  async getLedTeamMemberIds(
    leaderId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<string[]> {
    const client = tx ?? this.prisma.tenant;

    const team = await client.team.findUnique({
      where: { leaderId },
      select: {
        id: true,
        members: { select: { id: true } },
      },
    });

    if (!team) {
      return [];
    }

    const memberIds = new Set(team.members.map((m) => m.id));
    memberIds.add(leaderId);
    return Array.from(memberIds);
  }

  /**
   * Asserts that userId is an active member of the team led by leaderId (the leader counts).
   * Throws 404 (never 403) otherwise.
   */
  async assertActiveMember(
    leaderId: string,
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<User> {
    const client = tx ?? this.prisma.tenant;

    const team = await client.team.findUnique({
      where: { leaderId },
      select: { id: true },
    });

    if (!team) {
      throw new NotFoundException('Team member not found');
    }

    const member = await client.user.findUnique({
      where: { id: userId },
    });

    if (
      !member ||
      !member.isActive ||
      (member.teamId !== team.id && member.id !== leaderId)
    ) {
      throw new NotFoundException('Team member not found');
    }

    return member;
  }
}
