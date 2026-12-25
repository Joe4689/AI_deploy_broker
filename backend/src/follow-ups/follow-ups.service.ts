import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ActivityType, FollowUpStatus, Prisma, User } from '@prisma/client';
import { LeadAccessService } from '../leads/leads.access.service';
import { buildCairoDayRangeFilter } from '../leads/utils/cairo-date.util';
import { PrismaService } from '../prisma/prisma.service';
import { CompleteFollowUpDto } from './dto/complete-follow-up.dto';
import { CreateFollowUpDto } from './dto/create-follow-up.dto';
import { AgendaRange, GetAgendaQueryDto } from './dto/get-agenda-query.dto';
import { GetFollowUpsQueryDto } from './dto/get-follow-ups-query.dto';
import { AgendaResponseDto, FollowUpDto } from './dto/follow-up.dto';
import { UpdateFollowUpDto } from './dto/update-follow-up.dto';
import {
  FOLLOW_UP_INCLUDE,
  FollowUpMapper,
} from './mappers/follow-up.mapper';
import { recomputeLeadNextFollowUp } from './utils/recompute-next-follow-up.util';

@Injectable()
export class FollowUpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leadAccessService: LeadAccessService,
    private readonly mapper: FollowUpMapper,
  ) {}

  /**
   * POST /leads/:id/follow-ups (assignee only)
   * Max 20 PENDING follow-ups per lead.
   */
  async createFollowUp(
    leadId: string,
    dto: CreateFollowUpDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<FollowUpDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      // Lead row lock: concurrent creates cannot both pass the cap below
      await tx.$executeRaw`SELECT id FROM leads WHERE id = ${leadId} FOR UPDATE`;
      const lead = await this.leadAccessService.findWritable(leadId, user, tx);

      // Max 20 PENDING follow-ups per lead
      const pendingCount = await tx.followUp.count({
        where: {
          leadId: lead.id,
          status: FollowUpStatus.PENDING,
        },
      });

      if (pendingCount >= 20) {
        throw new BadRequestException(
          'Lead cannot have more than 20 pending follow-ups',
        );
      }

      const followUp = await tx.followUp.create({
        data: {
          brokerageId: lead.brokerageId,
          leadId: lead.id,
          userId: user.id,
          type: dto.type,
          dueAt: new Date(dto.dueAt),
          note: dto.note?.trim() ?? null,
          status: FollowUpStatus.PENDING,
        },
        include: FOLLOW_UP_INCLUDE,
      });

      await recomputeLeadNextFollowUp(tx, lead.id);

      return this.mapper.toDto(followUp);
    });
  }

  /**
   * GET /leads/:id/follow-ups (readable: assignee or team leader)
   */
  async getLeadFollowUps(
    leadId: string,
    query: GetFollowUpsQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<FollowUpDto[]> {
    const lead = await this.leadAccessService.findReadable(leadId, user);

    const items = await this.prisma.tenant.followUp.findMany({
      where: {
        leadId: lead.id,
        status: { in: query.status },
      },
      orderBy: {
        dueAt: 'asc',
      },
      include: FOLLOW_UP_INCLUDE,
    });

    return items.map((item) => this.mapper.toDto(item));
  }

  /**
   * PATCH /follow-ups/:id
   * Caller must be owner AND caller still lead's assignee; PENDING only.
   */
  async updateFollowUp(
    id: string,
    dto: UpdateFollowUpDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<FollowUpDto> {
    const data: Prisma.FollowUpUpdateManyMutationInput = {};
    if (dto.type !== undefined) {
      data.type = dto.type;
    }
    if (dto.dueAt !== undefined) {
      data.dueAt = new Date(dto.dueAt);
    }
    if (dto.note !== undefined) {
      data.note = dto.note?.trim() ?? null;
    }

    return this.mutatePendingFollowUp(id, user, 'updated', data);
  }

  /**
   * POST /follow-ups/:id/complete
   * DONE, completedAt = now. Optional note creates NOTE activity in same transaction.
   */
  async completeFollowUp(
    id: string,
    dto: CompleteFollowUpDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<FollowUpDto> {
    const now = new Date();
    const note = dto.note?.trim();

    return this.mutatePendingFollowUp(
      id,
      user,
      'completed',
      { status: FollowUpStatus.DONE, completedAt: now },
      async (tx, followUp) => {
        if (note) {
          await tx.activity.create({
            data: {
              brokerageId: followUp.brokerageId,
              leadId: followUp.leadId,
              userId: user.id,
              type: ActivityType.NOTE,
              content: note,
              occurredAt: now,
            },
          });
        }
      },
    );
  }

  /**
   * POST /follow-ups/:id/cancel -> CANCELLED
   */
  async cancelFollowUp(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<FollowUpDto> {
    return this.mutatePendingFollowUp(id, user, 'cancelled', {
      status: FollowUpStatus.CANCELLED,
    });
  }

  /**
   * Shared write path for PENDING follow-ups. In one tenant transaction:
   * ownership check (owner AND current lead assignee, else 404), conditional
   * update on status = PENDING (409 if another request changed it first),
   * optional side effect, then the lead.nextFollowUpAt recompute.
   */
  private async mutatePendingFollowUp(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    action: string,
    data: Prisma.FollowUpUpdateManyMutationInput,
    afterUpdate?: (
      tx: Prisma.TransactionClient,
      followUp: { leadId: string; brokerageId: string },
    ) => Promise<void>,
  ): Promise<FollowUpDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const followUp = await tx.followUp.findUnique({
        where: { id },
        include: { lead: { select: { assignedToId: true } } },
      });

      if (
        !followUp ||
        followUp.userId !== user.id ||
        followUp.lead.assignedToId !== user.id
      ) {
        throw new NotFoundException('Follow-up not found');
      }

      if (followUp.status !== FollowUpStatus.PENDING) {
        throw new BadRequestException(
          `Only pending follow-ups can be ${action}`,
        );
      }

      const { count } = await tx.followUp.updateMany({
        // userId too: a reassign that commits after the owner check moves the follow-up away
        where: { id, status: FollowUpStatus.PENDING, userId: user.id },
        data,
      });
      if (count === 0) {
        throw new ConflictException(
          'Follow-up was concurrently modified by another request',
        );
      }

      if (afterUpdate) {
        await afterUpdate(tx, followUp);
      }

      await recomputeLeadNextFollowUp(tx, followUp.leadId);

      const updated = await tx.followUp.findUniqueOrThrow({
        where: { id },
        include: FOLLOW_UP_INCLUDE,
      });
      return this.mapper.toDto(updated);
    });
  }

  /**
   * GET /follow-ups/my
   * Caller's agenda across all leads still assigned to caller (PENDING only).
   */
  async getMyAgenda(
    query: GetAgendaQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<AgendaResponseDto> {
    const { range, page, limit } = query;

    const where: Prisma.FollowUpWhereInput = {
      userId: user.id,
      status: FollowUpStatus.PENDING,
      lead: {
        assignedToId: user.id,
      },
    };

    if (range && range !== AgendaRange.ALL) {
      where.dueAt = buildCairoDayRangeFilter(range);
    }

    const skip = (page - 1) * limit;
    const take = limit;

    const [total, items] = await Promise.all([
      this.prisma.tenant.followUp.count({ where }),
      this.prisma.tenant.followUp.findMany({
        where,
        orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
        skip,
        take,
        include: {
          ...FOLLOW_UP_INCLUDE,
          lead: {
            select: {
              id: true,
              fullName: true,
              phoneEncrypted: true,
              status: true,
            },
          },
        },
      }),
    ]);

    return {
      items: items.map((item) => this.mapper.toAgendaItemDto(item)),
      page,
      limit,
      total,
    };
  }
}
