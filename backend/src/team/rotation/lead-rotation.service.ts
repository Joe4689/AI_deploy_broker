import { Injectable, Logger } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  LeadStatus,
} from '@prisma/client';
import { NotificationsService } from '../../notifications/notifications.service';
import { BrokeragesDirectory } from '../../prisma/brokerages-directory.service';
import { PrismaService } from '../../prisma/prisma.service';
import { utcWallTime } from '../../prisma/utc-wall-time.util';
import {
  OwnershipChange,
  notifyOwnershipChange,
  transferLeadOwnership,
} from '../utils/transfer-lead-ownership.util';
import { activeMinutesBetween } from './active-minutes.util';
import { advanceRotation } from './rotation-target.util';

const ROTATION_BATCH_CAP = 200;
const IGNORED_ACTIVITY_TYPES: ActivityType[] = [
  ActivityType.LEAD_REASSIGNED,
  ActivityType.LEAD_WITHDRAWN,
];

@Injectable()
export class LeadRotationService {
  private readonly logger = new Logger(LeadRotationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly brokeragesDirectory: BrokeragesDirectory,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * Checks every active brokerage for untouched fresh leads whose active-hours lifetime
   * has expired and rotates each one round-robin to the next eligible agent.
   */
  async rotateExpiredLeads(now: Date = new Date()): Promise<void> {
    const activeBrokerageIds = await this.brokeragesDirectory.listActiveIds();

    for (const brokerageId of activeBrokerageIds) {
      try {
        await this.rotateForBrokerage(brokerageId, now);
      } catch (error) {
        this.logger.error(
          `Failed to rotate expired fresh leads for brokerage ${brokerageId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  private async rotateForBrokerage(
    brokerageId: string,
    now: Date,
  ): Promise<void> {
    const tenantClient = this.prisma.withTenant(brokerageId);
    const brokerage = await tenantClient.brokerage.findUnique({
      where: { id: brokerageId },
      select: { freshLeadLifetimeMinutes: true },
    });

    if (!brokerage) {
      return;
    }

    const lifetimeMinutes = brokerage.freshLeadLifetimeMinutes;
    const cutoff = new Date(now.getTime() - lifetimeMinutes * 60_000);

    // Leads the assignee already acted on are excluded here, before the cap, so a block of
    // still-NEW but worked leads cannot fill every batch and starve newer untouched ones
    const candidateRows = await this.prisma.tenantTransactionFor(
      brokerageId,
      (tx) => tx.$queryRaw<{ id: string }[]>`
        SELECT l.id
        FROM leads l
        WHERE l."brokerageId" = ${brokerageId}
          AND l.status = 'NEW'
          AND l."assignedToId" IS NOT NULL
          AND l."assignedManually" = false
          AND l."assignedAt" < ${utcWallTime(cutoff)}
          AND NOT EXISTS (
            SELECT 1 FROM activities a
            WHERE a."leadId" = l.id
              AND a."userId" = l."assignedToId"
              AND a."occurredAt" >= l."assignedAt"
              AND a."direction" = 'OUTBOUND'
              AND a.type::text NOT IN ('LEAD_REASSIGNED', 'LEAD_WITHDRAWN')
          )
        ORDER BY l."assignedAt" ASC, l.id ASC
        LIMIT ${ROTATION_BATCH_CAP}
      `,
    );
    // Dates come from a model query: raw timestamp results are read in the server's time zone
    const candidates = await tenantClient.lead.findMany({
      where: { id: { in: candidateRows.map((row) => row.id) } },
      orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }],
      select: { id: true, assignedAt: true },
    });

    const expiredIds = candidates
      .filter(
        (lead) =>
          lead.assignedAt !== null &&
          activeMinutesBetween(lead.assignedAt, now) >= lifetimeMinutes,
      )
      .map((lead) => lead.id);

    for (const leadId of expiredIds) {
      // One failing lead must not block every newer expired lead behind it, run after run
      let change: OwnershipChange | null;
      try {
        change = await this.rotateSingleLead(brokerageId, leadId, now);
      } catch (error) {
        this.logger.error(
          `Failed to rotate lead ${leadId} in brokerage ${brokerageId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        continue;
      }
      if (change) {
        await notifyOwnershipChange(
          this.notificationsService,
          brokerageId,
          change,
        );
      }
    }
  }

  private async rotateSingleLead(
    brokerageId: string,
    leadId: string,
    now: Date,
  ): Promise<OwnershipChange | null> {
    return this.prisma.tenantTransactionFor(brokerageId, async (tx) => {
      await tx.$executeRaw`SELECT id FROM leads WHERE id = ${leadId} FOR UPDATE`;
      // NO KEY UPDATE: serializes the cursor without blocking inserts that reference the brokerage
      await tx.$executeRaw`SELECT id FROM brokerages WHERE id = ${brokerageId} FOR NO KEY UPDATE`;

      const [lead, brokerage] = await Promise.all([
        tx.lead.findUnique({
          where: { id: leadId },
          select: {
            id: true,
            status: true,
            assignedToId: true,
            assignedManually: true,
            assignedAt: true,
          },
        }),
        tx.brokerage.findUnique({
          where: { id: brokerageId },
          select: {
            freshLeadLifetimeMinutes: true,
          },
        }),
      ]);

      if (
        !lead ||
        !brokerage ||
        lead.status !== LeadStatus.NEW ||
        !lead.assignedToId ||
        !lead.assignedAt ||
        lead.assignedManually
      ) {
        return null;
      }

      if (
        activeMinutesBetween(lead.assignedAt, now) <
        brokerage.freshLeadLifetimeMinutes
      ) {
        return null;
      }

      const assigneeActivity = await tx.activity.findFirst({
        where: {
          leadId: lead.id,
          userId: lead.assignedToId,
          occurredAt: { gte: lead.assignedAt },
          direction: ActivityDirection.OUTBOUND,
          type: { notIn: IGNORED_ACTIVITY_TYPES },
        },
        select: { id: true },
      });

      if (assigneeActivity) {
        return null;
      }

      const nextUserId = await advanceRotation(
        tx,
        brokerageId,
        lead.assignedToId,
      );
      if (!nextUserId) {
        return null;
      }

      return transferLeadOwnership(tx, {
        brokerageId,
        leadId: lead.id,
        fromUserId: lead.assignedToId,
        toUserId: nextUserId,
        actorUserId: lead.assignedToId,
        kind: 'LEAD_WITHDRAWN',
        now,
      });
    });
  }
}
