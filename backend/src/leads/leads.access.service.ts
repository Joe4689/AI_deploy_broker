import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role, User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LEAD_INCLUDE, LeadPrismaEntity } from './mappers/lead.mapper';

/** LEAD_INCLUDE plus the assignee's team leader, needed for the team leader check. */
const LEAD_ACCESS_INCLUDE = {
  ...LEAD_INCLUDE,
  assignedTo: {
    select: {
      id: true,
      fullName: true,
      teamId: true,
      team: { select: { leaderId: true } },
    },
  },
} satisfies Prisma.LeadInclude;

@Injectable()
export class LeadAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Finds a lead readable by the current user.
   * Access allowed if:
   * 1. Caller is the assignee (lead.assignedToId === user.id)
   * 2. Caller is a TEAM_LEADER and the assignee is a member of the team they lead.
   * Any other case throws 404 (never 403, to prevent leaking lead existence).
   */
  async findReadable(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<LeadPrismaEntity> {
    const lead = await this.prisma.tenant.lead.findUnique({
      where: { id },
      include: LEAD_ACCESS_INCLUDE,
    });

    if (!lead) {
      throw new NotFoundException('Lead not found');
    }

    // 1. Caller is the assignee
    if (lead.assignedToId === user.id) {
      return lead;
    }

    // 2. Caller is a TEAM_LEADER and assignee belongs to their team
    if (
      user.role === Role.TEAM_LEADER &&
      lead.assignedTo?.team?.leaderId === user.id
    ) {
      return lead;
    }

    // Never return 403 - do not reveal lead existence to unauthorized callers
    throw new NotFoundException('Lead not found');
  }

  /**
   * Finds a lead writable by the current user.
   * Writable access is strictly ASSIGNEE ONLY (Team Leader read access does NOT grant write).
   * Any other case throws 404.
   */
  async findWritable(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    tx?: Prisma.TransactionClient,
  ): Promise<LeadPrismaEntity> {
    const client = tx ?? this.prisma.tenant;

    // Lock first so the owner check cannot race a reassign or rotation (both hold this lock)
    if (tx) {
      await tx.$executeRaw`SELECT id FROM leads WHERE id = ${id} FOR UPDATE`;
    }

    const lead = await client.lead.findUnique({
      where: { id },
      include: LEAD_ACCESS_INCLUDE,
    });

    if (!lead || lead.assignedToId !== user.id) {
      throw new NotFoundException('Lead not found');
    }

    return lead;
  }
}
