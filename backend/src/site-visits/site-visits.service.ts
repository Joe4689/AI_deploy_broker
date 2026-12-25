import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivityType,
  LeadStatus,
  Prisma,
  SiteVisitStatus,
  User,
} from '@prisma/client';
import { LeadAccessService } from '../leads/leads.access.service';
import { isClosedLeadStatus } from '../leads/utils/lead-transition.util';
import { getCairoDayBounds } from '../leads/utils/cairo-date.util';
import { executeStatusTransition } from '../leads/utils/lead-transition.util';
import { PrismaService } from '../prisma/prisma.service';
import { CancelSiteVisitDto } from './dto/cancel-site-visit.dto';
import { CompleteSiteVisitDto } from './dto/complete-site-visit.dto';
import { CreateSiteVisitDto } from './dto/create-site-visit.dto';
import { GetLeadSiteVisitsQueryDto } from './dto/get-lead-site-visits-query.dto';
import {
  GetSiteVisitsAgendaQueryDto,
  SiteVisitAgendaRange,
} from './dto/get-site-visits-agenda-query.dto';
import { NoShowSiteVisitDto } from './dto/no-show-site-visit.dto';
import { SiteVisitAgendaResponseDto, SiteVisitDto } from './dto/site-visit.dto';
import { UpdateSiteVisitDto } from './dto/update-site-visit.dto';
import {
  SITE_VISIT_INCLUDE,
  SiteVisitMapper,
  SiteVisitPrismaEntity,
} from './mappers/site-visit.mapper';
import { formatCairoDateTime } from './utils/cairo-format.util';
import { isSiteVisitOverlapping } from './utils/site-visit-overlap.util';
import { isSiteVisitTimeWindowReached } from './utils/site-visit-time-window.util';

/** Upper bound of a visit's duration (DTO @Max), used to bound the overlap candidate query. */
const MAX_SITE_VISIT_DURATION_MINUTES = 480;

type SiteVisitWithRelations = SiteVisitPrismaEntity & {
  lead: {
    id: string;
    assignedToId: string | null;
    brokerageId: string;
    status: LeadStatus;
  };
};

// Two-key advisory lock: this namespace keeps per-broker visit locks apart from any other
// advisory lock in the database
const SITE_VISIT_LOCK_NAMESPACE = 1001;

@Injectable()
export class SiteVisitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leadAccessService: LeadAccessService,
    private readonly mapper: SiteVisitMapper,
  ) {}

  /**
   * POST /leads/:id/site-visits (assignee only)
   * Serialized with advisory lock per broker, checks overlap, books visit, logs activity,
   * and auto-transitions lead to SITE_VISIT if in NEW, CONTACTED, QUALIFIED, or PROPERTIES_SENT.
   */
  async createSiteVisit(
    leadId: string,
    dto: CreateSiteVisitDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<SiteVisitDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      // 1. Assignee only check (throws 404 if not found or caller not assignee)
      const lead = await this.leadAccessService.findWritable(leadId, user, tx);
      if (isClosedLeadStatus(lead.status)) {
        throw new BadRequestException(
          'Cannot book site visits for a lead that is WON or LOST',
        );
      }

      // 2. Advisory transaction lock per broker to serialize overlap checks
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SITE_VISIT_LOCK_NAMESPACE}, hashtext(${user.id}))`;

      // 3. Project validation within tenant
      const project = await tx.project.findUnique({
        where: { id: dto.projectId },
      });
      if (!project) {
        // A bad id in the request body is a validation error, like an unknown propertyId
        throw new BadRequestException('Project not found');
      }

      // 4. Property validation (must belong to projectId, available or not)
      if (dto.propertyId) {
        const property = await tx.property.findUnique({
          where: { id: dto.propertyId },
        });
        if (!property) {
          throw new BadRequestException('Property not found');
        }
        if (property.projectId !== dto.projectId) {
          throw new BadRequestException(
            'Property does not belong to the specified project',
          );
        }
      }

      // 5. Overlap detection against broker's existing SCHEDULED visits
      const scheduledAt = new Date(dto.scheduledAt);
      const durationMinutes = dto.durationMinutes ?? 60;
      await this.assertNoOverlap(tx, user.id, scheduledAt, durationMinutes);

      // 6. Create the site visit record
      const visit = await tx.siteVisit.create({
        data: {
          brokerageId: lead.brokerageId,
          leadId: lead.id,
          projectId: dto.projectId,
          propertyId: dto.propertyId ?? null,
          userId: user.id,
          scheduledAt,
          durationMinutes,
          meetingPoint: dto.meetingPoint?.trim() ?? null,
          note: dto.note?.trim() ?? null,
          status: SiteVisitStatus.SCHEDULED,
          rescheduleCount: 0,
        },
        include: SITE_VISIT_INCLUDE,
      });

      // 7. Create SITE_VISIT activity
      const formattedDate = formatCairoDateTime(scheduledAt);
      await this.createSiteVisitActivity(
        tx,
        visit,
        user.id,
        `Site visit scheduled at ${project.name} on ${formattedDate}`,
        new Date(),
      );

      // 8. Auto-transition lead status if applicable
      const autoTransitionStatuses: LeadStatus[] = [
        LeadStatus.NEW,
        LeadStatus.CONTACTED,
        LeadStatus.QUALIFIED,
        LeadStatus.PROPERTIES_SENT,
      ];
      if (autoTransitionStatuses.includes(lead.status)) {
        await executeStatusTransition(tx, {
          leadId: lead.id,
          fromStatus: lead.status,
          toStatus: LeadStatus.SITE_VISIT,
          brokerageId: lead.brokerageId,
          userId: user.id,
        });
      }

      return this.mapper.toDto(visit);
    });
  }

  /**
   * GET /leads/:id/site-visits (readable: assignee or team leader)
   */
  async getLeadSiteVisits(
    leadId: string,
    query: GetLeadSiteVisitsQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<SiteVisitDto[]> {
    const lead = await this.leadAccessService.findReadable(leadId, user);

    const where: Prisma.SiteVisitWhereInput = {
      leadId: lead.id,
    };
    if (query.status && query.status.length > 0) {
      where.status = { in: query.status };
    }

    const visits = await this.prisma.tenant.siteVisit.findMany({
      where,
      orderBy: {
        scheduledAt: 'desc',
      },
      include: SITE_VISIT_INCLUDE,
    });

    return visits.map((v) => this.mapper.toDto(v));
  }

  /**
   * GET /site-visits/my (caller's agenda across leads still assigned to caller)
   */
  async getMyAgenda(
    query: GetSiteVisitsAgendaQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<SiteVisitAgendaResponseDto> {
    const { range, status, page, limit } = query;

    const where: Prisma.SiteVisitWhereInput = {
      userId: user.id,
      lead: {
        assignedToId: user.id,
      },
    };

    if (status && status.length > 0) {
      where.status = { in: status };
    }

    if (range && range !== SiteVisitAgendaRange.ALL) {
      const { startOfDay, endOfDay } = getCairoDayBounds();
      if (range === SiteVisitAgendaRange.TODAY) {
        where.scheduledAt = { gte: startOfDay, lte: endOfDay };
      } else if (range === SiteVisitAgendaRange.UPCOMING) {
        where.scheduledAt = { gt: endOfDay };
      } else if (range === SiteVisitAgendaRange.PAST) {
        where.scheduledAt = { lt: startOfDay };
      }
    }

    const skip = (page - 1) * limit;
    const take = limit;

    const [total, items] = await Promise.all([
      this.prisma.tenant.siteVisit.count({ where }),
      this.prisma.tenant.siteVisit.findMany({
        where,
        orderBy: {
          scheduledAt: 'asc',
        },
        skip,
        take,
        include: {
          ...SITE_VISIT_INCLUDE,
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
      items: items.map((i) => this.mapper.toAgendaItemDto(i)),
      page,
      limit,
      total,
    };
  }

  /**
   * PATCH /site-visits/:id (reschedule/edit; owner and current lead assignee; SCHEDULED only)
   */
  async updateSiteVisit(
    id: string,
    dto: UpdateSiteVisitDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<SiteVisitDto> {
    return this.mutateScheduledSiteVisit(
      id,
      user,
      'rescheduled/edited',
      async (tx, visit) => {
        if (isClosedLeadStatus(visit.lead.status)) {
          throw new BadRequestException(
            'Cannot reschedule site visits of a lead that is WON or LOST',
          );
        }

        const data: Prisma.SiteVisitUpdateManyMutationInput = {};
        let activityContent: string | null = null;

        const scheduledAtChanged =
          dto.scheduledAt !== undefined &&
          new Date(dto.scheduledAt).getTime() !== visit.scheduledAt.getTime();

        const durationChanged =
          dto.durationMinutes !== undefined &&
          dto.durationMinutes !== visit.durationMinutes;

        const targetScheduledAt = dto.scheduledAt
          ? new Date(dto.scheduledAt)
          : visit.scheduledAt;
        const targetDuration = dto.durationMinutes ?? visit.durationMinutes;

        // If timing or duration changed, perform overlap check against other SCHEDULED visits of this broker
        if (scheduledAtChanged || durationChanged) {
          await this.assertNoOverlap(
            tx,
            user.id,
            targetScheduledAt,
            targetDuration,
            visit.id,
          );
        }

        if (scheduledAtChanged) {
          data.scheduledAt = targetScheduledAt;
          data.rescheduleCount = { increment: 1 };
          const oldFormatted = formatCairoDateTime(visit.scheduledAt);
          const newFormatted = formatCairoDateTime(targetScheduledAt);
          activityContent = `Site visit rescheduled from ${oldFormatted} to ${newFormatted}`;
        }

        if (durationChanged) {
          data.durationMinutes = targetDuration;
        }

        if (dto.meetingPoint !== undefined) {
          data.meetingPoint = dto.meetingPoint?.trim() || null;
        }

        if (dto.note !== undefined) {
          data.note = dto.note?.trim() || null;
        }

        return {
          data,
          afterUpdate: async (t) => {
            if (activityContent) {
              await this.createSiteVisitActivity(
                t,
                visit,
                user.id,
                activityContent,
                new Date(),
              );
            }
          },
        };
      },
      { takeBrokerLock: true },
    );
  }

  /**
   * POST /site-visits/:id/complete
   * COMPLETED, completedAt = now. Permitted only once scheduledAt <= now + 30 min.
   */
  async completeSiteVisit(
    id: string,
    dto: CompleteSiteVisitDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<SiteVisitDto> {
    return this.mutateScheduledSiteVisit(
      id,
      user,
      'completed',
      async (tx, visit) => {
        if (!isSiteVisitTimeWindowReached(visit.scheduledAt)) {
          throw new BadRequestException(
            'Site visit cannot be marked completed before the allowed time window',
          );
        }

        const now = new Date();
        const note = dto.note?.trim() ?? null;

        const data: Prisma.SiteVisitUpdateManyMutationInput = {
          status: SiteVisitStatus.COMPLETED,
          completedAt: now,
          outcome: dto.outcome,
          outcomeNote: note,
        };

        const activityContent = `Site visit completed: outcome ${dto.outcome}${
          note ? ` - ${note}` : ''
        }`;

        return {
          data,
          afterUpdate: async (t) => {
            await this.createSiteVisitActivity(
              t,
              visit,
              user.id,
              activityContent,
              now,
            );
          },
        };
      },
    );
  }

  /**
   * POST /site-visits/:id/no-show
   * NO_SHOW. Permitted only once scheduledAt <= now + 30 min.
   */
  async noShowSiteVisit(
    id: string,
    dto: NoShowSiteVisitDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<SiteVisitDto> {
    return this.mutateScheduledSiteVisit(
      id,
      user,
      'marked as no-show',
      async (tx, visit) => {
        if (!isSiteVisitTimeWindowReached(visit.scheduledAt)) {
          throw new BadRequestException(
            'Site visit cannot be marked no-show before the allowed time window',
          );
        }

        const now = new Date();
        const note = dto.note?.trim() ?? null;

        const data: Prisma.SiteVisitUpdateManyMutationInput = {
          status: SiteVisitStatus.NO_SHOW,
          outcomeNote: note,
        };

        const activityContent = `Site visit marked as no-show${
          note ? `: ${note}` : ''
        }`;

        return {
          data,
          afterUpdate: async (t) => {
            await this.createSiteVisitActivity(
              t,
              visit,
              user.id,
              activityContent,
              now,
            );
          },
        };
      },
    );
  }

  /**
   * POST /site-visits/:id/cancel
   * CANCELLED with reason (3..500).
   */
  async cancelSiteVisit(
    id: string,
    dto: CancelSiteVisitDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<SiteVisitDto> {
    return this.mutateScheduledSiteVisit(
      id,
      user,
      'cancelled',
      async (tx, visit) => {
        const now = new Date();
        const reason = dto.reason.trim();

        const data: Prisma.SiteVisitUpdateManyMutationInput = {
          status: SiteVisitStatus.CANCELLED,
          cancelReason: reason,
        };

        const activityContent = `Site visit cancelled: ${reason}`;

        return {
          data,
          afterUpdate: async (t) => {
            await this.createSiteVisitActivity(
              t,
              visit,
              user.id,
              activityContent,
              now,
            );
          },
        };
      },
    );
  }

  /**
   * Shared write helper for SCHEDULED site visits. In ONE tenant transaction:
   * 1. Optional broker lock (for reschedule)
   * 2. Ownership check: caller must be owner AND caller still lead's assignee (else 404)
   * 3. State check: status must be SCHEDULED (else 400)
   * 4. Prepare mutation (validation, time-window, overlap check)
   * 5. Conditional updateMany where { id, status: SCHEDULED } -> 409 if 0
   * 6. Run afterUpdate callback (e.g. activity creation)
   * 7. Return updated site visit DTO
   */
  private async mutateScheduledSiteVisit(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    action: string,
    prepareMutation: (
      tx: Prisma.TransactionClient,
      visit: SiteVisitWithRelations,
    ) => Promise<{
      data: Prisma.SiteVisitUpdateManyMutationInput;
      afterUpdate?: (tx: Prisma.TransactionClient) => Promise<void>;
    }>,
    options?: { takeBrokerLock?: boolean },
  ): Promise<SiteVisitDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      if (options?.takeBrokerLock) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SITE_VISIT_LOCK_NAMESPACE}, hashtext(${user.id}))`;
      }

      const visit = await tx.siteVisit.findUnique({
        where: { id },
        include: {
          ...SITE_VISIT_INCLUDE,
          lead: {
            select: {
              id: true,
              assignedToId: true,
              brokerageId: true,
              status: true,
            },
          },
        },
      });

      if (
        !visit ||
        visit.userId !== user.id ||
        visit.lead.assignedToId !== user.id
      ) {
        throw new NotFoundException('Site visit not found');
      }

      if (visit.status !== SiteVisitStatus.SCHEDULED) {
        throw new BadRequestException(
          `Only scheduled site visits can be ${action}`,
        );
      }

      const { data, afterUpdate } = await prepareMutation(tx, visit);

      const { count } = await tx.siteVisit.updateMany({
        // userId too: a reassign that commits after the owner check moves the visit away
        where: { id, status: SiteVisitStatus.SCHEDULED, userId: user.id },
        data,
      });

      if (count === 0) {
        throw new ConflictException(
          'Site visit was concurrently modified by another request',
        );
      }

      if (afterUpdate) {
        await afterUpdate(tx);
      }

      const updated = await tx.siteVisit.findUniqueOrThrow({
        where: { id },
        include: SITE_VISIT_INCLUDE,
      });

      return this.mapper.toDto(updated);
    });
  }

  /**
   * Throws 409 if the broker's other SCHEDULED visits overlap [scheduledAt, scheduledAt + duration).
   * Only visits starting within MAX_SITE_VISIT_DURATION_MINUTES before the new start can overlap,
   * so the candidate query is bounded to that window.
   */
  private async assertNoOverlap(
    tx: Prisma.TransactionClient,
    userId: string,
    scheduledAt: Date,
    durationMinutes: number,
    excludeVisitId?: string,
  ): Promise<void> {
    const newStart = scheduledAt.getTime();
    const newEnd = newStart + durationMinutes * 60 * 1000;

    const candidateVisits = await tx.siteVisit.findMany({
      where: {
        userId,
        status: SiteVisitStatus.SCHEDULED,
        ...(excludeVisitId !== undefined
          ? { id: { not: excludeVisitId } }
          : {}),
        scheduledAt: {
          lt: new Date(newEnd),
          gt: new Date(newStart - MAX_SITE_VISIT_DURATION_MINUTES * 60 * 1000),
        },
      },
      select: {
        id: true,
        scheduledAt: true,
        durationMinutes: true,
      },
    });

    const hasOverlap = candidateVisits.some((v) =>
      isSiteVisitOverlapping(
        { scheduledAt, durationMinutes },
        { scheduledAt: v.scheduledAt, durationMinutes: v.durationMinutes },
      ),
    );

    if (hasOverlap) {
      throw new ConflictException(
        'Broker has an overlapping scheduled site visit',
      );
    }
  }

  private async createSiteVisitActivity(
    tx: Prisma.TransactionClient,
    visit: Pick<SiteVisitPrismaEntity, 'brokerageId' | 'leadId'>,
    userId: string,
    content: string,
    occurredAt: Date,
  ): Promise<void> {
    await tx.activity.create({
      data: {
        brokerageId: visit.brokerageId,
        leadId: visit.leadId,
        userId,
        type: ActivityType.SITE_VISIT,
        content,
        occurredAt,
      },
    });
  }
}
