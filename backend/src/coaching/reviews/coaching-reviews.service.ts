import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivityType,
  CoachingReviewReason,
  CoachingReviewStatus,
  CoachingTopic,
  Prisma,
  User,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { firstOutboundAtByLead } from '../../team/metrics/broker-metrics.util';
import { TeamAccessService } from '../../team/team-access.service';
import { CoachingService } from '../coaching.service';
import { CoachingSessionDto } from '../dto/coaching-session.dto';
import { appendAgendaItem } from '../one-on-ones/one-on-ones.service';
import {
  CoachingCandidateDto,
  CoachingReviewCommentDto,
  CoachingReviewDetailDto,
  CoachingReviewDto,
} from './dto/coaching-review.dto';
import { CreateCoachingReviewCommentDto } from './dto/create-coaching-review-comment.dto';
import { CreateCoachingReviewDto } from './dto/create-coaching-review.dto';
import { GetCoachingReviewsQueryDto } from './dto/get-coaching-reviews-query.dto';
import { SaveReviewFeedbackDto } from './dto/save-review-feedback.dto';
import {
  extractFirstSentence,
  MAX_REVIEW_CANDIDATES,
  REVIEW_CANDIDATE_REPLY_DAYS,
  REVIEW_CANDIDATE_WON_DAYS,
  reviewCandidateReason,
} from './review-candidates.util';

type ReviewActor = Pick<User, 'id' | 'role' | 'brokerageId'>;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_REVIEWS_LIST = 50;
const MAX_REVIEW_MESSAGES = 200;

const TOPIC_BY_REASON: Record<CoachingReviewReason, CoachingTopic> = {
  [CoachingReviewReason.SLOW_FIRST_REPLY]: CoachingTopic.FOLLOW_UP_DISCIPLINE,
  [CoachingReviewReason.WON_EXAMPLE]: CoachingTopic.CLOSING,
  [CoachingReviewReason.OTHER]: CoachingTopic.OTHER,
};

const REVIEW_INCLUDE = {
  lead: { select: { id: true, fullName: true } },
  broker: { select: { id: true, fullName: true } },
  teamLeader: { select: { id: true, fullName: true } },
  _count: { select: { comments: true } },
} satisfies Prisma.CoachingReviewInclude;

type CoachingReviewEntity = Prisma.CoachingReviewGetPayload<{
  include: typeof REVIEW_INCLUDE;
}>;

function toReviewDto(entity: CoachingReviewEntity): CoachingReviewDto {
  return {
    id: entity.id,
    reason: entity.reason,
    status: entity.status,
    lead: entity.lead,
    broker: entity.broker,
    teamLeader: entity.teamLeader,
    feedback:
      entity.feedbackSavedAt !== null
        ? {
            rating: entity.feedbackRating,
            message: entity.feedbackMessage,
            addToOneOnOne: entity.feedbackAddToOneOnOne,
            savedAt: entity.feedbackSavedAt,
          }
        : null,
    coachingSessionId: entity.coachingSessionId,
    commentCount: entity._count.comments,
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
  };
}

@Injectable()
export class CoachingReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teamAccessService: TeamAccessService,
    private readonly coachingService: CoachingService,
  ) {}

  /**
   * GET /team/coaching/candidates
   * Computes rule-based review candidates on read (SLOW_FIRST_REPLY and WON_EXAMPLE),
   * excluding the leader's own leads and leads that already have a review, max 20 newest first.
   */
  async getCandidates(
    tlUser: ReviewActor,
    now: Date = new Date(),
  ): Promise<CoachingCandidateDto[]> {
    const replySince = new Date(
      now.getTime() - REVIEW_CANDIDATE_REPLY_DAYS * MS_PER_DAY,
    );
    const wonSince = new Date(
      now.getTime() - REVIEW_CANDIDATE_WON_DAYS * MS_PER_DAY,
    );

    return this.prisma.tenantTransaction(async (tx) => {
      const team = await tx.team.findUnique({
        where: { leaderId: tlUser.id },
        select: {
          id: true,
          members: {
            where: { isActive: true, id: { not: tlUser.id } },
            select: { id: true, fullName: true },
          },
        },
      });

      if (!team || team.members.length === 0) {
        return [];
      }

      const memberIds = team.members.map((m) => m.id);
      const memberNameById = new Map(
        team.members.map((m) => [m.id, m.fullName]),
      );

      const [recentLeads, recentDeals] = await Promise.all([
        tx.lead.findMany({
          where: {
            assignedToId: { in: memberIds },
            assignedAt: { gte: replySince, lte: now },
          },
          select: {
            id: true,
            fullName: true,
            assignedToId: true,
            assignedAt: true,
          },
        }),
        tx.deal.findMany({
          where: {
            closedById: { in: memberIds },
            signedAt: { gte: wonSince, lte: now },
            lead: {
              assignedToId: { in: memberIds },
            },
          },
          select: {
            leadId: true,
            signedAt: true,
            lead: { select: { id: true, fullName: true, assignedToId: true } },
            closedBy: { select: { id: true, fullName: true } },
          },
        }),
      ]);

      const candidateLeadIds = Array.from(
        new Set([
          ...recentLeads.map((l) => l.id),
          ...recentDeals.map((d) => d.leadId),
        ]),
      );

      if (candidateLeadIds.length === 0) {
        return [];
      }

      const [existingReviews, chatLeads] = await Promise.all([
        tx.coachingReview.findMany({
          where: { leadId: { in: candidateLeadIds } },
          select: { leadId: true },
        }),
        tx.activity.groupBy({
          by: ['leadId'],
          where: {
            leadId: { in: candidateLeadIds },
            type: ActivityType.WHATSAPP,
          },
        }),
      ]);
      // A review needs a chat: leads without WhatsApp messages would fail POST /reviews (400)
      const chatLeadIds = new Set(chatLeads.map((a) => a.leadId));
      const excludedLeadIds = new Set([
        ...existingReviews.map((r) => r.leadId),
        ...candidateLeadIds.filter((id) => !chatLeadIds.has(id)),
      ]);

      const unreviewedLeads = recentLeads.flatMap((l) =>
        !excludedLeadIds.has(l.id) && l.assignedToId && l.assignedAt
          ? [
              {
                id: l.id,
                fullName: l.fullName,
                assignedToId: l.assignedToId,
                assignedAt: l.assignedAt,
              },
            ]
          : [],
      );
      const firstOutboundByLead = await firstOutboundAtByLead(
        tx,
        unreviewedLeads,
        memberIds,
        replySince,
        now,
      );

      const candidatesByLeadId = new Map<string, CoachingCandidateDto>();

      for (const lead of unreviewedLeads) {
        const firstOutboundAt = firstOutboundByLead.get(lead.id) ?? null;
        if (
          reviewCandidateReason({
            assignedAt: lead.assignedAt,
            firstOutboundAt,
            now,
          }) === 'SLOW_FIRST_REPLY'
        ) {
          candidatesByLeadId.set(lead.id, {
            leadId: lead.id,
            leadName: lead.fullName,
            brokerId: lead.assignedToId,
            brokerName: memberNameById.get(lead.assignedToId) ?? '',
            reason: CoachingReviewReason.SLOW_FIRST_REPLY,
            occurredAt: lead.assignedAt,
          });
        }
      }

      for (const deal of recentDeals) {
        // A review targets the current owner, so only suggest wins the owner closed
        if (
          excludedLeadIds.has(deal.leadId) ||
          deal.lead.assignedToId !== deal.closedBy.id
        ) {
          continue;
        }
        candidatesByLeadId.set(deal.leadId, {
          leadId: deal.leadId,
          leadName: deal.lead.fullName,
          brokerId: deal.closedBy.id,
          brokerName: deal.closedBy.fullName,
          reason: CoachingReviewReason.WON_EXAMPLE,
          occurredAt: deal.signedAt,
        });
      }

      return Array.from(candidatesByLeadId.values())
        .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
        .slice(0, MAX_REVIEW_CANDIDATES);
    });
  }

  /**
   * POST /team/coaching/reviews
   * Opens a TO_REVIEW coaching chat review for a lead owned by an active team member (not caller)
   * that has at least one WhatsApp activity. Enforces at most one TO_REVIEW review per lead (409).
   */
  async createReview(
    tlUser: ReviewActor,
    dto: CreateCoachingReviewDto,
  ): Promise<CoachingReviewDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM leads WHERE id = ${dto.leadId} FOR NO KEY UPDATE`;

      const lead = await tx.lead.findUnique({
        where: { id: dto.leadId },
        select: { id: true, assignedToId: true },
      });

      if (!lead || !lead.assignedToId || lead.assignedToId === tlUser.id) {
        throw new NotFoundException('Lead not found');
      }

      try {
        await this.teamAccessService.assertActiveMember(
          tlUser.id,
          lead.assignedToId,
          tx,
        );
      } catch (err) {
        if (err instanceof NotFoundException) {
          throw new NotFoundException('Lead not found');
        }
        throw err;
      }

      const whatsappCount = await tx.activity.count({
        where: {
          leadId: lead.id,
          type: ActivityType.WHATSAPP,
        },
      });
      if (whatsappCount === 0) {
        throw new BadRequestException(
          'Lead must have at least one WhatsApp activity',
        );
      }

      const existingOpen = await tx.coachingReview.findFirst({
        where: {
          leadId: lead.id,
          status: CoachingReviewStatus.TO_REVIEW,
        },
        select: { id: true },
      });
      if (existingOpen) {
        throw new ConflictException(
          'An open coaching review already exists for this lead',
        );
      }

      try {
        const created = await tx.coachingReview.create({
          data: {
            brokerageId: tlUser.brokerageId,
            teamLeaderId: tlUser.id,
            brokerId: lead.assignedToId,
            leadId: lead.id,
            reason: dto.reason,
            status: CoachingReviewStatus.TO_REVIEW,
          },
          include: REVIEW_INCLUDE,
        });
        return toReviewDto(created);
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          throw new ConflictException(
            'An open coaching review already exists for this lead',
          );
        }
        throw err;
      }
    });
  }

  /**
   * GET /team/coaching/reviews
   * Lists reviews authored by caller, optionally filtered by status, newest first, max 50.
   */
  async listReviews(
    tlUser: ReviewActor,
    query: GetCoachingReviewsQueryDto,
  ): Promise<CoachingReviewDto[]> {
    const reviews = await this.prisma.tenant.coachingReview.findMany({
      where: {
        teamLeaderId: tlUser.id,
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MAX_REVIEWS_LIST,
      include: REVIEW_INCLUDE,
    });

    return reviews.map(toReviewDto);
  }

  /**
   * GET /team/coaching/reviews/:id
   * Returns review details, lead WhatsApp activities (both directions, oldest first, max 200),
   * and leader-only comments.
   */
  async getReviewDetail(
    tlUser: ReviewActor,
    reviewId: string,
  ): Promise<CoachingReviewDetailDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const review = await tx.coachingReview.findUnique({
        where: { id: reviewId },
        include: {
          ...REVIEW_INCLUDE,
          comments: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              afterActivityId: true,
              text: true,
              createdAt: true,
            },
          },
        },
      });

      if (!review || review.teamLeaderId !== tlUser.id) {
        throw new NotFoundException('Coaching review not found');
      }

      // Once the lead has left my team, show only the chat as it was when the review opened
      const [lead, memberIds] = await Promise.all([
        tx.lead.findUnique({
          where: { id: review.leadId },
          select: { assignedToId: true },
        }),
        this.teamAccessService.getLedTeamMemberIds(tlUser.id, tx),
      ]);
      const stillInTeam =
        !!lead?.assignedToId && memberIds.includes(lead.assignedToId);

      const messages = await tx.activity.findMany({
        where: {
          leadId: review.leadId,
          type: ActivityType.WHATSAPP,
          ...(stillInTeam ? {} : { occurredAt: { lte: review.createdAt } }),
        },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
        take: MAX_REVIEW_MESSAGES,
        select: {
          id: true,
          direction: true,
          content: true,
          occurredAt: true,
          user: { select: { id: true, fullName: true } },
        },
      });

      const base = toReviewDto(review);
      return {
        id: base.id,
        reason: base.reason,
        status: base.status,
        lead: base.lead,
        broker: base.broker,
        teamLeader: base.teamLeader,
        feedback: base.feedback,
        coachingSessionId: base.coachingSessionId,
        commentCount: base.commentCount,
        createdAt: base.createdAt,
        updatedAt: base.updatedAt,
        messages,
        comments: review.comments,
      };
    });
  }

  /**
   * POST /team/coaching/reviews/:id/comments
   * Adds a leader-only comment anchored to a WhatsApp activity of the review's lead.
   * Rejects with 409 once REVIEWED, 404 for unknown review or activity on another lead.
   */
  async addComment(
    tlUser: ReviewActor,
    reviewId: string,
    dto: CreateCoachingReviewCommentDto,
  ): Promise<CoachingReviewCommentDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM coaching_reviews WHERE id = ${reviewId} FOR UPDATE`;

      const review = await tx.coachingReview.findUnique({
        where: { id: reviewId },
        select: { id: true, teamLeaderId: true, leadId: true, status: true },
      });

      if (!review || review.teamLeaderId !== tlUser.id) {
        throw new NotFoundException('Coaching review not found');
      }

      if (review.status === CoachingReviewStatus.REVIEWED) {
        throw new ConflictException(
          'Cannot add comments to a review that has already been reviewed',
        );
      }

      const activity = await tx.activity.findUnique({
        where: { id: dto.afterActivityId },
        select: { id: true, leadId: true, type: true },
      });

      if (!activity || activity.leadId !== review.leadId) {
        throw new NotFoundException('Activity not found');
      }

      if (activity.type !== ActivityType.WHATSAPP) {
        throw new BadRequestException(
          'Comment target must be a WhatsApp activity',
        );
      }

      return tx.coachingReviewComment.create({
        data: {
          brokerageId: tlUser.brokerageId,
          reviewId: review.id,
          afterActivityId: activity.id,
          text: dto.text,
        },
        select: {
          id: true,
          afterActivityId: true,
          text: true,
          createdAt: true,
        },
      });
    });
  }

  /**
   * PUT /team/coaching/reviews/:id/feedback
   * Saves draft feedback (send: false) or finalizes & sends coaching feedback (send: true).
   * Sending runs in one transaction with conditional updateMany on status = TO_REVIEW,
   * verifies the broker is still an active team member (else 409 and rollback),
   * creates a CoachingSession via CoachingService.createSessionInTx, optionally appends
   * the first sentence to the broker's future 1:1 agenda, and notifies after commit.
   */
  async saveFeedback(
    tlUser: ReviewActor,
    reviewId: string,
    dto: SaveReviewFeedbackDto,
    now: Date = new Date(),
  ): Promise<CoachingReviewDto> {
    const txResult = await this.prisma.tenantTransaction(
      async (
        tx,
      ): Promise<{
        review: CoachingReviewDto;
        session: CoachingSessionDto | null;
      }> => {
        const existing = await tx.coachingReview.findUnique({
          where: { id: reviewId },
          select: {
            id: true,
            teamLeaderId: true,
            brokerId: true,
            leadId: true,
            reason: true,
          },
        });

        if (!existing || existing.teamLeaderId !== tlUser.id) {
          throw new NotFoundException('Coaching review not found');
        }

        const nextStatus = dto.send
          ? CoachingReviewStatus.REVIEWED
          : CoachingReviewStatus.TO_REVIEW;

        const { count } = await tx.coachingReview.updateMany({
          where: {
            id: reviewId,
            status: CoachingReviewStatus.TO_REVIEW,
          },
          data: {
            status: nextStatus,
            feedbackRating: dto.rating,
            feedbackMessage: dto.message,
            feedbackAddToOneOnOne: dto.addToOneOnOne,
            feedbackSavedAt: now,
          },
        });

        if (count === 0) {
          throw new ConflictException(
            'Coaching review has already been reviewed',
          );
        }

        let createdSession: CoachingSessionDto | null = null;

        if (dto.send) {
          if (existing.brokerId === tlUser.id) {
            throw new ConflictException(
              'Broker is no longer an active member of your team',
            );
          }

          try {
            await this.teamAccessService.assertActiveMember(
              tlUser.id,
              existing.brokerId,
              tx,
            );
          } catch (err) {
            if (err instanceof NotFoundException) {
              throw new ConflictException(
                'Broker is no longer an active member of your team',
              );
            }
            throw err;
          }

          const lead = await tx.lead.findUnique({
            where: { id: existing.leadId },
            select: { assignedToId: true },
          });
          const sessionLeadId =
            lead && lead.assignedToId === existing.brokerId
              ? existing.leadId
              : null;

          createdSession = await this.coachingService.createSessionInTx(tx, {
            brokerageId: tlUser.brokerageId,
            teamLeaderId: tlUser.id,
            brokerId: existing.brokerId,
            topic: TOPIC_BY_REASON[existing.reason],
            notes: dto.message,
            leadId: sessionLeadId,
            actionItems: [],
          });

          await tx.coachingReview.update({
            where: { id: reviewId },
            data: { coachingSessionId: createdSession.id },
          });

          if (dto.addToOneOnOne) {
            // Same lock as planOneOnOne: never append to a 1:1 that is being replaced
            await tx.$executeRaw`SELECT id FROM users WHERE id = ${existing.brokerId} FOR NO KEY UPDATE`;
            const latestOneOnOne = await tx.oneOnOne.findFirst({
              where: {
                teamLeaderId: tlUser.id,
                brokerId: existing.brokerId,
              },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              select: { id: true, scheduledAt: true },
            });

            if (
              latestOneOnOne &&
              latestOneOnOne.scheduledAt.getTime() > now.getTime()
            ) {
              const agendaText = extractFirstSentence(dto.message);
              try {
                await appendAgendaItem(tx, latestOneOnOne.id, agendaText);
              } catch (err) {
                // A full agenda must not block sending the feedback; the line is just not added.
                // appendAgendaItem checks the cap under the 1:1 row lock before any write.
                if (!(err instanceof BadRequestException)) {
                  throw err;
                }
              }
            }
          }
        }

        const updated = await tx.coachingReview.findUniqueOrThrow({
          where: { id: reviewId },
          include: REVIEW_INCLUDE,
        });

        return {
          review: toReviewDto(updated),
          session: createdSession,
        };
      },
    );

    if (txResult.session) {
      await this.coachingService.notifySessionCreated(
        tlUser.brokerageId,
        txResult.session,
      );
    }

    return txResult.review;
  }
}
