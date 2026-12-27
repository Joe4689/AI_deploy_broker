import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  CallOutcome,
  FollowUpStatus,
  LeadStatus,
  NoteTagStatus,
  Prisma,
  User,
} from '@prisma/client';
import { recomputeLeadNextFollowUp } from '../follow-ups/utils/recompute-next-follow-up.util';
import { LeadAccessService } from '../leads/leads.access.service';
import { tryStatusTransition } from '../leads/utils/lead-transition.util';
import { MessageAnalysisService } from '../m1/message-analysis.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActivityDto,
  AiAnalysisSummaryDto,
  CreateActivityResponseDto,
  TimelineResponseDto,
} from './dto/activity.dto';
import { CreateActivityDto } from './dto/create-activity.dto';
import { GetTimelineQueryDto } from './dto/get-timeline-query.dto';
import { ACTIVITY_INCLUDE, ActivityMapper } from './mappers/activity.mapper';
import {
  decodeTimelineCursor,
  encodeTimelineCursor,
} from './utils/timeline-cursor.util';

@Injectable()
export class ActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leadAccessService: LeadAccessService,
    private readonly mapper: ActivityMapper,
    private readonly messageAnalysisService: MessageAnalysisService,
  ) {}

  /**
   * POST /leads/:id/activities (assignee only)
   */
  async createActivity(
    leadId: string,
    dto: CreateActivityDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<CreateActivityResponseDto> {
    const direction = dto.direction ?? ActivityDirection.OUTBOUND;
    const isInbound = direction === ActivityDirection.INBOUND;
    if (dto.readyTag && dto.noteTagId) {
      throw new BadRequestException('Send readyTag or noteTagId, not both');
    }

    const { activity, updatedLead, aiAnalysis } =
      await this.prisma.tenantTransaction(async (tx) => {
        // 1. Verify assignee write access inside transaction
        const lead = await this.leadAccessService.findWritable(
          leadId,
          user,
          tx,
        );

        const occurredAt = dto.occurredAt
          ? new Date(dto.occurredAt)
          : new Date();

        // 2. Auto first contact transition if lead is NEW and outbound interaction is answered call or WhatsApp
        const isAutoFirstContact =
          !isInbound &&
          lead.status === LeadStatus.NEW &&
          ((dto.type === ActivityType.CALL &&
            (dto.callOutcome === CallOutcome.ANSWERED ||
              dto.callOutcome === CallOutcome.CALLBACK_REQUESTED)) ||
            dto.type === ActivityType.WHATSAPP);

        if (isAutoFirstContact) {
          // Best-effort: if a concurrent request already moved the lead out of NEW, the
          // interaction is still logged below
          await tryStatusTransition(tx, {
            leadId: lead.id,
            fromStatus: LeadStatus.NEW,
            toStatus: LeadStatus.CONTACTED,
            brokerageId: lead.brokerageId,
            userId: user.id,
          });
        }

        // 3. Outbound CALL or WHATSAPP: lead.lastContactedAt = greatest(existing, occurredAt)
        if (
          !isInbound &&
          (dto.type === ActivityType.CALL || dto.type === ActivityType.WHATSAPP)
        ) {
          // Conditional so a concurrent, older interaction can never move it backwards
          await tx.lead.updateMany({
            where: {
              id: lead.id,
              OR: [
                { lastContactedAt: null },
                { lastContactedAt: { lt: occurredAt } },
              ],
            },
            data: { lastContactedAt: occurredAt },
          });
        }

        if (dto.noteTagId) {
          await this.checkNoteTag(tx, dto.noteTagId, user.id);
        }

        // 4. Create primary activity
        const createdActivity = await tx.activity.create({
          data: {
            brokerageId: lead.brokerageId,
            leadId: lead.id,
            userId: user.id,
            type: dto.type,
            direction,
            callOutcome: dto.callOutcome ?? null,
            durationSeconds: dto.durationSeconds ?? null,
            content: dto.content?.trim() || null,
            readyTag: dto.readyTag ?? null,
            noteTagId: dto.noteTagId ?? null,
            occurredAt,
          },
          include: ACTIVITY_INCLUDE,
        });

        // 4b. Queue the client message for the next scoring run
        const aiAnalysis: AiAnalysisSummaryDto | null = isInbound
          ? await this.messageAnalysisService.createPending(tx, {
              brokerageId: lead.brokerageId,
              leadId: lead.id,
              activityId: createdActivity.id,
            })
          : null;

        // 5. Atomic follow-up completion if completeFollowUpId provided
        if (dto.completeFollowUpId) {
          const followUp = await tx.followUp.findUnique({
            where: { id: dto.completeFollowUpId },
          });

          if (
            !followUp ||
            followUp.leadId !== lead.id ||
            followUp.status !== FollowUpStatus.PENDING ||
            followUp.userId !== user.id
          ) {
            throw new BadRequestException(
              'completeFollowUpId must belong to this lead, be PENDING, and owned by the caller',
            );
          }

          const { count } = await tx.followUp.updateMany({
            where: { id: followUp.id, status: FollowUpStatus.PENDING },
            data: {
              status: FollowUpStatus.DONE,
              completedAt: new Date(),
            },
          });
          if (count === 0) {
            throw new ConflictException(
              'Follow-up was concurrently modified by another request',
            );
          }

          await recomputeLeadNextFollowUp(tx, lead.id);
        }

        // 6. Fetch updated lead summary
        const leadSummary = await tx.lead.findUniqueOrThrow({
          where: { id: lead.id },
          select: {
            id: true,
            status: true,
            lastContactedAt: true,
            nextFollowUpAt: true,
          },
        });

        return {
          activity: createdActivity,
          updatedLead: leadSummary,
          aiAnalysis,
        };
      });

    return this.mapper.toCreateResponseDto(activity, updatedLead, aiAnalysis);
  }

  /**
   * POST /leads/:id/activities/:activityId/undo (assignee only): the note stays on the timeline, and
   * no longer moves the score.
   */
  async undoNote(
    leadId: string,
    activityId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<ActivityDto> {
    const activity = await this.prisma.tenantTransaction(async (tx) => {
      const lead = await this.leadAccessService.findWritable(leadId, user, tx);
      // Only the first press writes, so undoing twice keeps the first time
      await tx.activity.updateMany({
        where: {
          id: activityId,
          leadId: lead.id,
          type: ActivityType.NOTE,
          undoneAt: null,
        },
        data: { undoneAt: new Date(), undoneById: user.id },
      });
      return tx.activity.findFirst({
        where: { id: activityId, leadId: lead.id, type: ActivityType.NOTE },
        include: ACTIVITY_INCLUDE,
      });
    });
    if (!activity) {
      throw new NotFoundException('Note not found');
    }
    return this.mapper.toDto(activity);
  }

  /** A note can have a tag of the author's own team, also while it waits for the team leader. */
  private async checkNoteTag(
    tx: Prisma.TransactionClient,
    id: string,
    userId: string,
  ): Promise<void> {
    const tag = await tx.noteTag.findFirst({
      where: {
        id,
        status: { in: [NoteTagStatus.ACTIVE, NoteTagStatus.WAITING] },
        team: {
          OR: [{ leaderId: userId }, { members: { some: { id: userId } } }],
        },
      },
      select: { id: true },
    });
    if (!tag) {
      throw new BadRequestException(
        "noteTagId must be a tag that the caller's team can use",
      );
    }
  }

  /**
   * GET /leads/:id/timeline (readable: assignee or team leader)
   */
  async getTimeline(
    leadId: string,
    query: GetTimelineQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<TimelineResponseDto> {
    // 1. Verify read access (assignee or their team leader)
    const lead = await this.leadAccessService.findReadable(leadId, user);

    // 2. Decode cursor if present
    const cursorData = query.cursor ? decodeTimelineCursor(query.cursor) : null;

    // 3. Build where clause
    const where: Prisma.ActivityWhereInput = {
      leadId: lead.id,
    };

    if (query.type && query.type.length > 0) {
      where.type = { in: query.type };
    }

    if (cursorData) {
      where.OR = [
        { occurredAt: { lt: cursorData.occurredAt } },
        {
          occurredAt: cursorData.occurredAt,
          id: { lt: cursorData.id },
        },
      ];
    }

    const limit = query.limit ?? 20;

    // 4. Query items ordered by (occurredAt desc, id desc)
    const rawItems = await this.prisma.tenant.activity.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: ACTIVITY_INCLUDE,
    });

    const hasMore = rawItems.length > limit;
    const items = hasMore ? rawItems.slice(0, limit) : rawItems;
    const nextCursor =
      hasMore && items.length > 0
        ? encodeTimelineCursor(items[items.length - 1])
        : null;

    return {
      items: items.map((item) => this.mapper.toDto(item)),
      nextCursor,
    };
  }
}
