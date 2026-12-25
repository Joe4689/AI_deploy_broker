import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  CoachingItemStatus,
  FollowUpStatus,
  NotificationType,
  Prisma,
  SiteVisitStatus,
} from '@prisma/client';
import {
  decodeTimelineCursor,
  encodeTimelineCursor,
} from '../activities/utils/timeline-cursor.util';
import { BrokeragesDirectory } from '../prisma/brokerages-directory.service';
import { PrismaService } from '../prisma/prisma.service';
import { GetNotificationsQueryDto } from './dto/get-notifications-query.dto';
import { NotificationDto } from './dto/notification.dto';
import { NotificationsListResponseDto } from './dto/notifications-list-response.dto';
import { ReadAllResponseDto } from './dto/read-all-response.dto';
import { UnreadCountResponseDto } from './dto/unread-count-response.dto';
import { NotifyInput } from './interfaces/notify-input.interface';
import {
  NOTIFICATION_INCLUDE,
  NotificationMapper,
} from './mappers/notification.mapper';
import {
  buildCoachingDueDedupeKey,
  buildFollowUpDedupeKey,
  buildSiteVisitDedupeKey,
  formatCairoTime,
  getCoachingDueWindow,
  getFollowUpWindow,
  getSiteVisitWindow,
} from './utils/dedupe-key.util';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly brokeragesDirectory: BrokeragesDirectory,
    private readonly mapper: NotificationMapper,
  ) {}

  /**
   * Generates due follow-up and upcoming site visit reminders across all active brokerages.
   * Idempotent per run and across distributed instances via unique(userId, dedupeKey)
   * and createMany({ skipDuplicates: true }).
   */
  async generateDueReminders(now: Date = new Date()): Promise<void> {
    const activeBrokerageIds = await this.brokeragesDirectory.listActiveIds();
    await this.forEachBrokerage(
      activeBrokerageIds,
      'generate due reminders',
      (brokerageId) => this.generateForBrokerage(brokerageId, now),
    );
  }

  /** Runs the task once per brokerage; a failing brokerage is logged and does not stop the rest. */
  private async forEachBrokerage(
    brokerageIds: string[],
    taskDescription: string,
    task: (brokerageId: string) => Promise<unknown>,
  ): Promise<void> {
    for (const brokerageId of brokerageIds) {
      try {
        await task(brokerageId);
      } catch (error) {
        this.logger.error(
          `Failed to ${taskDescription} for brokerage ${brokerageId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  private async generateForBrokerage(
    brokerageId: string,
    now: Date,
  ): Promise<void> {
    const tenantClient = this.prisma.withTenant(brokerageId);
    const notificationsToCreate: Prisma.NotificationCreateManyInput[] = [];

    // 1. FOLLOW_UP_DUE for PENDING follow-ups with dueAt in (now - 24h, now + 15 min]
    const followUpWindow = getFollowUpWindow(now);
    const pendingFollowUps = await tenantClient.followUp.findMany({
      where: {
        status: FollowUpStatus.PENDING,
        dueAt: {
          gt: followUpWindow.gt,
          lte: followUpWindow.lte,
        },
      },
      // Newest-due first: with a large overdue backlog the cap must keep the follow-ups coming
      // due now (older ones were already notified when they came due)
      take: 1000,
      orderBy: { dueAt: 'desc' },
      include: {
        lead: { select: { fullName: true, assignedToId: true } },
      },
    });

    for (const fu of pendingFollowUps) {
      // Skip when the lead has been reassigned away from the follow-up's owner
      if (fu.lead.assignedToId !== fu.userId) {
        continue;
      }

      notificationsToCreate.push({
        brokerageId,
        userId: fu.userId,
        type: NotificationType.FOLLOW_UP_DUE,
        title: 'Follow-up due',
        body: `${fu.type} with ${fu.lead.fullName} at ${formatCairoTime(fu.dueAt)}`,
        leadId: fu.leadId,
        entityId: fu.id,
        dedupeKey: buildFollowUpDedupeKey(fu.id, fu.dueAt),
      });
    }

    // 2. SITE_VISIT_UPCOMING for SCHEDULED visits with scheduledAt in (now, now + 60 min]
    const siteVisitWindow = getSiteVisitWindow(now);
    const upcomingVisits = await tenantClient.siteVisit.findMany({
      where: {
        status: SiteVisitStatus.SCHEDULED,
        scheduledAt: {
          gt: siteVisitWindow.gt,
          lte: siteVisitWindow.lte,
        },
      },
      take: 1000,
      orderBy: { scheduledAt: 'asc' },
      include: {
        lead: { select: { fullName: true, assignedToId: true } },
        project: { select: { name: true } },
      },
    });

    for (const visit of upcomingVisits) {
      // Skip when the lead has been reassigned away from the visit's owner
      if (visit.lead.assignedToId !== visit.userId) {
        continue;
      }

      notificationsToCreate.push({
        brokerageId,
        userId: visit.userId,
        type: NotificationType.SITE_VISIT_UPCOMING,
        title: 'Upcoming site visit',
        body: `Site visit at ${visit.project.name} at ${formatCairoTime(visit.scheduledAt)}`,
        leadId: visit.leadId,
        entityId: visit.id,
        dedupeKey: buildSiteVisitDedupeKey(visit.id, visit.scheduledAt),
      });
    }

    // 3. COACHING_ITEM_DUE for OPEN items with dueAt in [now - 24h, now + 24h]
    const coachingWindow = getCoachingDueWindow(now);
    // Paged: a due-soon item must not be crowded out by >1000 later-due ones (skipDuplicates
    // keeps reruns idempotent, so every eligible item is visited each run)
    let cursorId: string | undefined;
    for (;;) {
      const page = await tenantClient.coachingActionItem.findMany({
        where: {
          status: CoachingItemStatus.OPEN,
          dueAt: {
            gte: coachingWindow.gte,
            lte: coachingWindow.lte,
          },
        },
        take: 1000,
        ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          brokerId: true,
          session: { select: { leadId: true } },
        },
      });
      for (const item of page) {
        notificationsToCreate.push({
          brokerageId,
          userId: item.brokerId,
          type: NotificationType.COACHING_ITEM_DUE,
          title: 'Coaching action item due',
          body: 'You have a coaching action item due soon',
          leadId: item.session.leadId ?? undefined,
          entityId: item.id,
          dedupeKey: buildCoachingDueDedupeKey(item.id),
        });
      }
      if (page.length < 1000) break;
      cursorId = page[page.length - 1].id;
    }

    // 4. Batch insert; skipDuplicates makes reruns idempotent via unique(userId, dedupeKey)
    if (notificationsToCreate.length > 0) {
      await tenantClient.notification.createMany({
        data: notificationsToCreate,
        skipDuplicates: true,
      });
    }
  }

  /**
   * Deletes notifications older than 90 days per brokerage.
   */
  async purgeOld(now: Date = new Date()): Promise<void> {
    // All brokerages, not only active ones: retention applies to every tenant's PII
    const brokerageIds = await this.brokeragesDirectory.listAllIds();
    const cutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

    await this.forEachBrokerage(
      brokerageIds,
      'purge old notifications',
      (brokerageId) =>
        this.prisma
          .withTenant(brokerageId)
          .notification.deleteMany({ where: { createdAt: { lt: cutoff } } }),
    );
  }

  /**
   * Public notification dispatch method for automatic event engines.
   * Uses skipDuplicates on (userId, dedupeKey).
   */
  async notify(input: NotifyInput): Promise<void> {
    const tenantClient = this.prisma.withTenant(input.brokerageId);
    await tenantClient.notification.createMany({
      data: [
        {
          brokerageId: input.brokerageId,
          userId: input.userId,
          type: input.type,
          title: input.title,
          body: input.body,
          leadId: input.leadId ?? null,
          entityId: input.entityId ?? null,
          dedupeKey: input.dedupeKey,
        },
      ],
      skipDuplicates: true,
    });
  }

  /**
   * Retrieves caller's notifications feed, newest first by (createdAt desc, id desc),
   * paginated via base64url cursor.
   */
  async getMyNotifications(
    userId: string,
    query: GetNotificationsQueryDto,
  ): Promise<NotificationsListResponseDto> {
    const cursorData = query.cursor ? decodeTimelineCursor(query.cursor) : null;
    const limit = query.limit ?? 20;

    const where: Prisma.NotificationWhereInput = { userId };
    if (query.unreadOnly) {
      where.readAt = null;
    }

    if (cursorData) {
      where.OR = [
        { createdAt: { lt: cursorData.createdAt } },
        {
          createdAt: cursorData.createdAt,
          id: { lt: cursorData.id },
        },
      ];
    }

    const rawItems = await this.prisma.tenant.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: NOTIFICATION_INCLUDE,
    });

    const hasMore = rawItems.length > limit;
    const items = hasMore ? rawItems.slice(0, limit) : rawItems;
    const nextCursor =
      hasMore && items.length > 0
        ? encodeTimelineCursor({
            createdAt: items[items.length - 1].createdAt,
            id: items[items.length - 1].id,
          })
        : null;

    return {
      items: items.map((item) => this.mapper.toDto(item)),
      nextCursor,
    };
  }

  /**
   * Returns count of unread notifications for the caller.
   */
  async getUnreadCount(userId: string): Promise<UnreadCountResponseDto> {
    const count = await this.prisma.tenant.notification.count({
      where: {
        userId,
        readAt: null,
      },
    });
    return { count };
  }

  /**
   * Marks a notification as read. Caller's own only (else 404).
   * Idempotent: already read notification retains its original readAt.
   */
  async markAsRead(id: string, userId: string): Promise<NotificationDto> {
    const notification = await this.prisma.tenant.notification.findUnique({
      where: { id },
      include: NOTIFICATION_INCLUDE,
    });

    if (!notification || notification.userId !== userId) {
      throw new NotFoundException(`Notification with ID ${id} not found`);
    }

    if (notification.readAt !== null) {
      return this.mapper.toDto(notification);
    }

    const updated = await this.prisma.tenant.notification.update({
      where: { id },
      data: {
        readAt: new Date(),
      },
      include: NOTIFICATION_INCLUDE,
    });

    return this.mapper.toDto(updated);
  }

  /**
   * Marks all unread notifications of caller as read.
   */
  async markAllAsRead(userId: string): Promise<ReadAllResponseDto> {
    const result = await this.prisma.tenant.notification.updateMany({
      where: {
        userId,
        readAt: null,
      },
      data: {
        readAt: new Date(),
      },
    });

    return { updated: result.count };
  }
}
