import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CoachingItemStatus,
  CoachingTopic,
  NotificationType,
  Prisma,
  User,
} from '@prisma/client';
import { LeadAccessService } from '../leads/leads.access.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { TeamAccessService } from '../team/team-access.service';
import { CoachingActionItemDto } from './dto/coaching-action-item.dto';
import { CoachingSessionListResponseDto } from './dto/coaching-session-list-response.dto';
import { CoachingSessionDto } from './dto/coaching-session.dto';
import { CreateCoachingSessionDto } from './dto/create-coaching-session.dto';
import { GetMeCoachingQueryDto } from './dto/get-me-coaching-query.dto';
import { GetTeamCoachingQueryDto } from './dto/get-team-coaching-query.dto';
import {
  COACHING_SESSION_INCLUDE,
  CoachingMapper,
} from './mappers/coaching.mapper';

type CoachingActor = Pick<User, 'id' | 'role' | 'brokerageId'>;

@Injectable()
export class CoachingService {
  private readonly logger = new Logger(CoachingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly teamAccessService: TeamAccessService,
    private readonly leadAccessService: LeadAccessService,
    private readonly notificationsService: NotificationsService,
    private readonly mapper: CoachingMapper,
  ) {}

  /**
   * POST /team/members/:brokerId/coaching
   * Authoring TL creates a private coaching session with 0-10 future action items.
   */
  async createSession(
    tlUser: CoachingActor,
    brokerId: string,
    dto: CreateCoachingSessionDto,
  ): Promise<CoachingSessionDto> {
    if (brokerId === tlUser.id) {
      throw new NotFoundException('Team member not found');
    }

    const now = new Date();
    const actionItems = (dto.actionItems ?? []).map((item) => {
      const dueAt = new Date(item.dueAt);
      // Strict ISO 8601 still admits forms Date cannot parse (e.g. week dates "2026-W10")
      if (Number.isNaN(dueAt.getTime()) || dueAt.getTime() <= now.getTime()) {
        throw new BadRequestException(
          'Action item dueAt must be in the future',
        );
      }
      return {
        title: item.title,
        dueAt,
      };
    });

    // The coached broker sees the attached lead's name, so it must be one of their own leads
    if (dto.leadId) {
      const lead = await this.leadAccessService.findReadable(
        dto.leadId,
        tlUser,
      );
      if (lead.assignedToId !== brokerId) {
        throw new NotFoundException('Lead not found');
      }
    }

    const sessionDto = await this.prisma.tenantTransaction(async (tx) => {
      await this.teamAccessService.assertActiveMember(tlUser.id, brokerId, tx);

      return this.createSessionInTx(tx, {
        brokerageId: tlUser.brokerageId,
        teamLeaderId: tlUser.id,
        brokerId,
        topic: dto.topic,
        notes: dto.notes,
        leadId: dto.leadId ?? null,
        actionItems,
      });
    });

    await this.notifySessionCreated(tlUser.brokerageId, sessionDto);

    return sessionDto;
  }

  /**
   * Inserts a coaching session (and optional action items) inside an existing tenant transaction.
   * Caller is responsible for membership/lead validation and sending COACHING_SESSION after commit.
   */
  async createSessionInTx(
    tx: Prisma.TransactionClient,
    input: {
      brokerageId: string;
      teamLeaderId: string;
      brokerId: string;
      topic: CoachingTopic;
      notes: string;
      leadId: string | null;
      actionItems: { title: string; dueAt: Date }[];
    },
  ): Promise<CoachingSessionDto> {
    const itemsToCreate = input.actionItems.map((item) => ({
      brokerageId: input.brokerageId,
      brokerId: input.brokerId,
      title: item.title,
      dueAt: item.dueAt,
      status: CoachingItemStatus.OPEN,
    }));

    const session = await tx.coachingSession.create({
      data: {
        brokerageId: input.brokerageId,
        teamLeaderId: input.teamLeaderId,
        brokerId: input.brokerId,
        topic: input.topic,
        notes: input.notes,
        leadId: input.leadId,
        actionItems:
          itemsToCreate.length > 0 ? { create: itemsToCreate } : undefined,
      },
      include: COACHING_SESSION_INCLUDE,
    });

    return this.mapper.toSessionDto(session);
  }

  /**
   * Notifies the coached broker after commit; logs and ignores notification failures.
   */
  async notifySessionCreated(
    brokerageId: string,
    session: CoachingSessionDto,
  ): Promise<void> {
    try {
      await this.notificationsService.notify({
        brokerageId,
        userId: session.broker.id,
        type: NotificationType.COACHING_SESSION,
        title: 'New coaching session',
        body: 'Your team leader recorded a new coaching session',
        leadId: session.lead?.id,
        entityId: session.id,
        dedupeKey: `coaching:${session.id}`,
      });
    } catch (error) {
      this.logger.error(
        `Failed to send COACHING_SESSION notification for session ${session.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * GET /team/members/:brokerId/coaching
   * Lists sessions authored by caller for brokerId, newest first.
   * No team-membership check on read so authoring history survives team moves.
   */
  async listForTeamMember(
    tlUser: CoachingActor,
    brokerId: string,
    query: GetTeamCoachingQueryDto,
  ): Promise<CoachingSessionListResponseDto> {
    return this.findPaginatedSessions(
      { teamLeaderId: tlUser.id, brokerId },
      query.page,
      query.limit,
    );
  }

  /**
   * PATCH /team/coaching/action-items/:id/cancel
   * Authoring TL cancels an OPEN action item (404 if not author; 409 if not OPEN).
   */
  async cancelActionItem(
    tlUser: CoachingActor,
    itemId: string,
  ): Promise<CoachingActionItemDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const item = await tx.coachingActionItem.findUnique({
        where: { id: itemId },
        include: {
          session: { select: { teamLeaderId: true } },
        },
      });

      if (!item || item.session.teamLeaderId !== tlUser.id) {
        throw new NotFoundException('Coaching action item not found');
      }

      const { count } = await tx.coachingActionItem.updateMany({
        where: {
          id: itemId,
          status: CoachingItemStatus.OPEN,
        },
        data: {
          status: CoachingItemStatus.CANCELLED,
        },
      });

      if (count === 0) {
        throw new ConflictException('Coaching action item is not open');
      }

      const updated = await tx.coachingActionItem.findUniqueOrThrow({
        where: { id: itemId },
      });

      return this.mapper.toActionItemDto(updated);
    });
  }

  /**
   * GET /me/coaching
   * Lists coaching sessions about the caller, newest first, optionally filtered by openItemsOnly.
   */
  async listForMe(
    brokerUser: CoachingActor,
    query: GetMeCoachingQueryDto,
  ): Promise<CoachingSessionListResponseDto> {
    const where: Prisma.CoachingSessionWhereInput = {
      brokerId: brokerUser.id,
    };

    if (query.openItemsOnly === true) {
      where.actionItems = {
        some: { status: CoachingItemStatus.OPEN },
      };
    }

    return this.findPaginatedSessions(where, query.page, query.limit);
  }

  /**
   * POST /me/coaching/:id/acknowledge
   * Idempotently records acknowledgedAt on first call by the coached broker.
   */
  async acknowledgeSession(
    brokerUser: CoachingActor,
    sessionId: string,
  ): Promise<CoachingSessionDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const session = await tx.coachingSession.findUnique({
        where: { id: sessionId },
        include: COACHING_SESSION_INCLUDE,
      });

      if (!session || session.brokerId !== brokerUser.id) {
        throw new NotFoundException('Coaching session not found');
      }

      if (session.acknowledgedAt !== null) {
        return this.mapper.toSessionDto(session);
      }

      await tx.coachingSession.updateMany({
        where: {
          id: sessionId,
          acknowledgedAt: null,
        },
        data: {
          acknowledgedAt: new Date(),
        },
      });

      const updated = await tx.coachingSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: COACHING_SESSION_INCLUDE,
      });

      return this.mapper.toSessionDto(updated);
    });
  }

  /**
   * POST /me/coaching/action-items/:id/done
   * Coached broker marks an OPEN action item DONE and notifies the authoring TL after commit.
   */
  async completeActionItem(
    brokerUser: CoachingActor,
    itemId: string,
  ): Promise<CoachingActionItemDto> {
    const now = new Date();

    const result = await this.prisma.tenantTransaction(async (tx) => {
      const item = await tx.coachingActionItem.findUnique({
        where: { id: itemId },
        include: {
          session: { select: { teamLeaderId: true, leadId: true } },
        },
      });

      if (!item || item.brokerId !== brokerUser.id) {
        throw new NotFoundException('Coaching action item not found');
      }

      const { count } = await tx.coachingActionItem.updateMany({
        where: {
          id: itemId,
          status: CoachingItemStatus.OPEN,
        },
        data: {
          status: CoachingItemStatus.DONE,
          completedAt: now,
        },
      });

      if (count === 0) {
        throw new ConflictException('Coaching action item is not open');
      }

      const updated = await tx.coachingActionItem.findUniqueOrThrow({
        where: { id: itemId },
      });

      return {
        dto: this.mapper.toActionItemDto(updated),
        teamLeaderId: item.session.teamLeaderId,
        leadId: item.session.leadId,
      };
    });

    try {
      await this.notificationsService.notify({
        brokerageId: brokerUser.brokerageId,
        userId: result.teamLeaderId,
        type: NotificationType.COACHING_ITEM_DONE,
        title: 'Coaching action item completed',
        body: 'A broker completed a coaching action item',
        leadId: result.leadId ?? undefined,
        entityId: itemId,
        dedupeKey: `coaching-done:${itemId}`,
      });
    } catch (error) {
      this.logger.error(
        `Failed to send COACHING_ITEM_DONE notification for item ${itemId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    return result.dto;
  }

  private async findPaginatedSessions(
    where: Prisma.CoachingSessionWhereInput,
    page: number,
    limit: number,
  ): Promise<CoachingSessionListResponseDto> {
    const skip = (page - 1) * limit;

    const [total, items] = await Promise.all([
      this.prisma.tenant.coachingSession.count({ where }),
      this.prisma.tenant.coachingSession.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        include: COACHING_SESSION_INCLUDE,
      }),
    ]);

    return {
      items: items.map((session) => this.mapper.toSessionDto(session)),
      page,
      limit,
      total,
    };
  }
}
