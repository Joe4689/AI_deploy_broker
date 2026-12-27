import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import {
  SiteVisitStatus,
  FollowUpStatus,
  LeadStatus,
  MessageAnalysisStatus,
  Prisma,
  User,
} from '@prisma/client';
import { FieldCryptoService } from '../crypto/field-crypto.service';
import { recomputeLeadNextFollowUp } from '../follow-ups/utils/recompute-next-follow-up.util';
import { PrismaService } from '../prisma/prisma.service';
import { ChangeLeadStatusDto } from './dto/change-lead-status.dto';
import { ChatDetailDto } from './dto/chat-detail.dto';
import { CreateLeadDto } from './dto/create-lead.dto';
import { GetMyLeadsQueryDto } from './dto/get-my-leads-query.dto';
import { LeadDetailDto } from './dto/lead-detail.dto';
import { LeadListResponseDto } from './dto/lead-list-response.dto';
import { ScoreTrendPointDto } from './dto/lead-scoring.dto';
import { LeadQueueSummaryDto } from './dto/lead-queue-summary.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { LeadAccessService } from './leads.access.service';
import {
  LEAD_INCLUDE,
  LeadMapper,
  toNullableNumber,
} from './mappers/lead.mapper';
import {
  buildCairoDayRangeFilter,
  getCairoDayBounds,
} from './utils/cairo-date.util';
import { toChatDetails } from './utils/chat-details.util';
import { buildBucketFilter } from './utils/lead-score.util';
import { buildLeadSearchFilter } from './utils/lead-search.util';
import {
  canTransition,
  executeStatusTransition,
} from './utils/lead-transition.util';

const SCORE_TREND_LENGTH = 7;

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: FieldCryptoService,
    private readonly leadAccessService: LeadAccessService,
    private readonly leadMapper: LeadMapper,
  ) {}

  /**
   * POST /leads: creates a NEW lead assigned to the caller with assignedManually = true,
   * rejecting duplicate phone numbers within the same brokerage with 409 DUPLICATE_PHONE.
   */
  async createLead(
    dto: CreateLeadDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    now: Date = new Date(),
  ): Promise<LeadDetailDto> {
    if (
      dto.budgetMin !== undefined &&
      dto.budgetMax !== undefined &&
      dto.budgetMin > dto.budgetMax
    ) {
      throw new BadRequestException('budgetMin cannot exceed budgetMax');
    }

    let preferredAreas: string[] = [];
    if (dto.preferredAreas !== undefined) {
      preferredAreas = Array.from(
        new Set(dto.preferredAreas.map((a) => a.trim())),
      );
      if (preferredAreas.length > 10) {
        throw new BadRequestException('preferredAreas cannot exceed 10 items');
      }
    }

    const normalizedPhone = this.crypto.normalizePhone(dto.phone);
    const phoneEncrypted = this.crypto.encrypt(normalizedPhone);
    const phoneHash = this.crypto.blindIndex(normalizedPhone);

    const normalizedEmail = dto.email
      ? this.crypto.normalizeEmail(dto.email)
      : null;
    const emailEncrypted = normalizedEmail
      ? this.crypto.encrypt(normalizedEmail)
      : null;
    const emailHash = normalizedEmail
      ? this.crypto.blindIndex(normalizedEmail)
      : null;

    return this.prisma.tenantTransaction(async (tx) => {
      // Serialize concurrent creations within the brokerage so the duplicate phone check is race-free
      await tx.$executeRaw`SELECT id FROM brokerages WHERE id = ${user.brokerageId} FOR NO KEY UPDATE`;

      const existing = await tx.lead.findFirst({
        where: { phoneHash },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException({
          code: 'DUPLICATE_PHONE',
          message: 'A lead with this phone number already exists',
        });
      }

      const created = await tx.lead.create({
        data: {
          brokerageId: user.brokerageId,
          fullName: dto.fullName,
          phoneEncrypted,
          phoneHash,
          emailEncrypted,
          emailHash,
          status: LeadStatus.NEW,
          budgetMin: dto.budgetMin ?? null,
          budgetMax: dto.budgetMax ?? null,
          preferredAreas,
          propertyType: dto.propertyType ?? null,
          notes: dto.notes ?? null,
          assignedToId: user.id,
          assignedAt: now,
          assignedManually: true,
        },
        include: LEAD_INCLUDE,
      });

      return this.leadMapper.toDetailDto(created);
    });
  }

  /**
   * GET /leads/my: retrieves paginated leads assigned to the caller.
   */
  async getMyLeads(
    query: GetMyLeadsQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<LeadListResponseDto> {
    const {
      status,
      priority,
      propertyType,
      search,
      searchMessages,
      followUp,
      bucket,
      sortBy,
      order = 'asc',
      page,
      limit,
    } = query;

    const where: Prisma.LeadWhereInput = {
      assignedToId: user.id,
    };

    if (status && status.length > 0) {
      where.status = { in: status };
    }

    if (priority) {
      where.priority = priority;
    }

    if (propertyType) {
      where.propertyType = propertyType;
    }

    if (bucket) {
      where.score = buildBucketFilter(bucket);
    }

    // Search: phone blind index exact match vs partial name
    const searchFilter = buildLeadSearchFilter(
      search,
      this.crypto,
      searchMessages,
    );
    if (searchFilter) {
      Object.assign(where, searchFilter);
    }

    // Follow-up: based on Africa/Cairo day bounds
    if (followUp) {
      where.nextFollowUpAt = buildCairoDayRangeFilter(followUp);
    }

    // Sorting: default nextFollowUpAt asc nulls last, then createdAt desc
    const sortOrder: Prisma.SortOrder = order === 'desc' ? 'desc' : 'asc';
    let orderBy: Prisma.LeadOrderByWithRelationInput[];

    if (!sortBy || sortBy === 'nextFollowUpAt') {
      orderBy = [
        { nextFollowUpAt: { sort: sortOrder, nulls: 'last' } },
        { createdAt: 'desc' },
        { id: 'asc' },
      ];
    } else if (sortBy === 'createdAt') {
      orderBy = [{ createdAt: sortOrder }, { id: 'asc' }];
    } else if (sortBy === 'priority') {
      orderBy = [{ priority: sortOrder }, { createdAt: 'desc' }, { id: 'asc' }];
    } else {
      // score, lastContactedAt (both nullable)
      orderBy = [
        { [sortBy]: { sort: sortOrder, nulls: 'last' } },
        { createdAt: 'desc' },
        { id: 'asc' },
      ];
    }

    const skip = (page - 1) * limit;
    const take = limit;

    const [total, items] = await Promise.all([
      this.prisma.tenant.lead.count({ where }),
      this.prisma.tenant.lead.findMany({
        where,
        orderBy,
        skip,
        take,
        include: LEAD_INCLUDE,
      }),
    ]);

    const mappedItems = items.map((item) =>
      this.leadMapper.toListItemDto(item),
    );

    return {
      items: mappedItems,
      page,
      limit,
      total,
    };
  }

  /**
   * GET /leads/my/summary: queue counts for the caller.
   */
  async getMyQueueSummary(
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<LeadQueueSummaryDto> {
    const dayBounds = getCairoDayBounds();

    const [statusGroups, overdueCount, dueTodayCount, newTodayCount, total] =
      await Promise.all([
        this.prisma.tenant.lead.groupBy({
          by: ['status'],
          where: { assignedToId: user.id },
          _count: { status: true },
        }),
        this.prisma.tenant.lead.count({
          where: {
            assignedToId: user.id,
            nextFollowUpAt: buildCairoDayRangeFilter('overdue', dayBounds),
          },
        }),
        this.prisma.tenant.lead.count({
          where: {
            assignedToId: user.id,
            nextFollowUpAt: buildCairoDayRangeFilter('today', dayBounds),
          },
        }),
        this.prisma.tenant.lead.count({
          where: {
            assignedToId: user.id,
            assignedAt: buildCairoDayRangeFilter('today', dayBounds),
          },
        }),
        this.prisma.tenant.lead.count({
          where: { assignedToId: user.id },
        }),
      ]);

    const byStatus: Record<LeadStatus, number> = {
      [LeadStatus.NEW]: 0,
      [LeadStatus.CONTACTED]: 0,
      [LeadStatus.QUALIFIED]: 0,
      [LeadStatus.PROPERTIES_SENT]: 0,
      [LeadStatus.SITE_VISIT]: 0,
      [LeadStatus.NEGOTIATION]: 0,
      [LeadStatus.WON]: 0,
      [LeadStatus.LOST]: 0,
    };

    for (const group of statusGroups) {
      byStatus[group.status] = group._count.status;
    }

    return {
      byStatus,
      overdueFollowUps: overdueCount,
      dueToday: dueTodayCount,
      newToday: newTodayCount,
      total,
    };
  }

  /**
   * GET /leads/:id: lead details for assignee or team leader.
   */
  async getLeadById(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<LeadDetailDto> {
    const lead = await this.leadAccessService.findReadable(id, user);
    const detail = this.leadMapper.toDetailDto(lead);
    const [chatDetails, trend] = await Promise.all([
      this.loadChatDetails(lead.id),
      detail.scoring ? this.loadScoreTrend(lead.id) : undefined,
    ]);
    detail.chatDetails = chatDetails;
    if (detail.scoring) {
      detail.scoring.trend = trend;
    }
    return detail;
  }

  private async loadChatDetails(leadId: string): Promise<ChatDetailDto[]> {
    const messages = await this.prisma.tenant.messageAnalysis.findMany({
      where: { leadId, status: MessageAnalysisStatus.DONE },
      select: {
        activityId: true,
        abstained: true,
        slots: true,
        activity: { select: { occurredAt: true } },
      },
    });
    return toChatDetails(messages);
  }

  private async loadScoreTrend(leadId: string): Promise<ScoreTrendPointDto[]> {
    const scores = await this.prisma.tenant.leadScore.findMany({
      where: { leadId, score: { not: null } },
      orderBy: [{ scoredAt: 'desc' }, { id: 'desc' }],
      take: SCORE_TREND_LENGTH,
      select: { score: true, scoredAt: true },
    });
    return scores
      .map(({ score, scoredAt }) => ({ score: score!, scoredAt }))
      .reverse();
  }

  /**
   * PATCH /leads/:id: updates editable fields (assignee only).
   */
  async updateLead(
    id: string,
    dto: UpdateLeadDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<LeadDetailDto> {
    const lead = await this.leadAccessService.findWritable(id, user);

    // Merge and validate budgetMin <= budgetMax. An explicit null in the
    // request is kept (not replaced by the stored value), so it skips the check.
    const effectiveMin =
      dto.budgetMin !== undefined
        ? dto.budgetMin
        : toNullableNumber(lead.budgetMin);
    const effectiveMax =
      dto.budgetMax !== undefined
        ? dto.budgetMax
        : toNullableNumber(lead.budgetMax);

    if (
      effectiveMin !== null &&
      effectiveMax !== null &&
      effectiveMin > effectiveMax
    ) {
      throw new BadRequestException('budgetMin cannot exceed budgetMax');
    }

    // Preferred areas deduplication
    let preferredAreas: string[] | undefined;
    if (dto.preferredAreas !== undefined) {
      preferredAreas = Array.from(
        new Set(dto.preferredAreas.map((a) => a.trim())),
      );
      if (preferredAreas.length > 10) {
        throw new BadRequestException('preferredAreas cannot exceed 10 items');
      }
    }

    const data: Prisma.LeadUpdateInput = {};

    if (dto.budgetMin !== undefined) {
      data.budgetMin = dto.budgetMin;
    }
    if (dto.budgetMax !== undefined) {
      data.budgetMax = dto.budgetMax;
    }
    if (preferredAreas !== undefined) {
      data.preferredAreas = preferredAreas;
    }
    if (dto.propertyType !== undefined) {
      data.propertyType = dto.propertyType;
    }
    if (dto.priority !== undefined) {
      data.priority = dto.priority;
    }
    if (dto.notes !== undefined) {
      data.notes = dto.notes;
    }

    const updated = await this.prisma.tenant.lead.update({
      where: {
        id: lead.id,
        assignedToId: user.id,
      },
      data,
      include: LEAD_INCLUDE,
    });

    return this.leadMapper.toDetailDto(updated);
  }

  /**
   * PATCH /leads/:id/status: transition lead status with STATUS_CHANGE activity.
   */
  async changeLeadStatus(
    id: string,
    dto: ChangeLeadStatusDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<LeadDetailDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      // Re-read lead and check assignee inside transaction
      const lead = await this.leadAccessService.findWritable(id, user, tx);

      if (lead.status === dto.status) {
        throw new BadRequestException('Cannot transition to the same status');
      }

      if (!canTransition(lead.status, dto.status)) {
        throw new BadRequestException(
          `Invalid status transition from ${lead.status} to ${dto.status}`,
        );
      }

      // Validate lostReason rules
      if (dto.status === LeadStatus.LOST) {
        if (
          !dto.lostReason ||
          dto.lostReason.trim().length < 3 ||
          dto.lostReason.trim().length > 500
        ) {
          throw new BadRequestException(
            'lostReason (3-500 chars) is required when status is LOST',
          );
        }
      } else if (dto.lostReason !== undefined && dto.lostReason !== null) {
        throw new BadRequestException(
          'lostReason is only allowed when status is LOST',
        );
      }

      await executeStatusTransition(tx, {
        leadId: lead.id,
        fromStatus: lead.status,
        toStatus: dto.status,
        brokerageId: lead.brokerageId,
        userId: user.id,
        note: dto.note,
        lostReason: dto.lostReason,
      });

      // A lost lead has nothing left to follow up or visit (same as closing a deal)
      if (dto.status === LeadStatus.LOST) {
        await tx.followUp.updateMany({
          where: { leadId: lead.id, status: FollowUpStatus.PENDING },
          data: { status: FollowUpStatus.CANCELLED },
        });
        await tx.siteVisit.updateMany({
          where: { leadId: lead.id, status: SiteVisitStatus.SCHEDULED },
          data: {
            status: SiteVisitStatus.CANCELLED,
            cancelReason: 'Lead lost',
          },
        });
        await recomputeLeadNextFollowUp(tx, lead.id);
      }

      const updated = await tx.lead.findUniqueOrThrow({
        where: { id: lead.id },
        include: LEAD_INCLUDE,
      });

      return this.leadMapper.toDetailDto(updated);
    });
  }
}
