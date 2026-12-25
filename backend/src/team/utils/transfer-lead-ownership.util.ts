import { Logger } from '@nestjs/common';
import {
  ActivityType,
  FollowUpStatus,
  NotificationType,
  Prisma,
  SiteVisitStatus,
} from '@prisma/client';
import { NotificationsService } from '../../notifications/notifications.service';

export type OwnershipChangeKind = 'LEAD_REASSIGNED' | 'LEAD_WITHDRAWN';

export interface OwnershipChange {
  activityId: string;
  leadId: string;
  leadName: string;
  fromUserId: string;
  toUserId: string;
  kind: OwnershipChangeKind;
}

export interface TransferLeadOwnershipInput {
  brokerageId: string;
  leadId: string;
  fromUserId: string;
  toUserId: string;
  actorUserId: string;
  kind: OwnershipChangeKind;
  assignedManually?: boolean;
  reason?: string;
  now: Date;
}

/**
 * Transfers lead ownership and open scheduled obligations (PENDING follow-ups, SCHEDULED visits)
 * within an existing transaction. Caller must already hold the lead row lock (`FOR UPDATE`).
 */
export async function transferLeadOwnership(
  tx: Prisma.TransactionClient,
  input: TransferLeadOwnershipInput,
): Promise<OwnershipChange> {
  const lead = await tx.lead.update({
    where: { id: input.leadId },
    data: {
      assignedToId: input.toUserId,
      assignedAt: input.now,
      assignedManually:
        input.assignedManually ?? (input.kind === 'LEAD_REASSIGNED'),
    },
    select: { fullName: true },
  });

  await tx.followUp.updateMany({
    where: {
      leadId: input.leadId,
      status: FollowUpStatus.PENDING,
    },
    data: { userId: input.toUserId },
  });

  await tx.siteVisit.updateMany({
    where: {
      leadId: input.leadId,
      status: SiteVisitStatus.SCHEDULED,
    },
    data: { userId: input.toUserId },
  });

  const content =
    input.reason?.trim() ||
    (input.kind === 'LEAD_WITHDRAWN' ? 'Fresh lead lifetime expired' : null);

  const activity = await tx.activity.create({
    data: {
      brokerageId: input.brokerageId,
      leadId: input.leadId,
      userId: input.actorUserId,
      type:
        input.kind === 'LEAD_REASSIGNED'
          ? ActivityType.LEAD_REASSIGNED
          : ActivityType.LEAD_WITHDRAWN,
      fromUserId: input.fromUserId,
      toUserId: input.toUserId,
      content,
      occurredAt: input.now,
    },
    select: { id: true },
  });

  return {
    activityId: activity.id,
    leadId: input.leadId,
    leadName: lead.fullName,
    fromUserId: input.fromUserId,
    toUserId: input.toUserId,
    kind: input.kind,
  };
}

const logger = new Logger('LeadOwnership');

/**
 * Dispatches ownership change notifications after the transfer transaction has committed.
 * Never throws: the ownership change is already committed, so a failed notification is
 * logged instead of turning a successful reassign into an error the client would retry.
 */
export async function notifyOwnershipChange(
  notifications: NotificationsService,
  brokerageId: string,
  change: OwnershipChange,
  options?: { leftTeam?: boolean },
): Promise<void> {
  const dedupeKey = `ownership:${change.activityId}`;
  const isReassigned = change.kind === 'LEAD_REASSIGNED';
  let awayBody = `Lead ${change.leadName} was withdrawn due to inactivity`;
  if (isReassigned) {
    awayBody = options?.leftTeam
      ? `Lead ${change.leadName} was reassigned by your team leader`
      : `Lead ${change.leadName} was reassigned to another team member`;
  }

  const results = await Promise.allSettled([
    notifications.notify({
      userId: change.toUserId,
      brokerageId,
      type: NotificationType.LEAD_ASSIGNED,
      title: isReassigned ? 'Lead reassigned to you' : 'Lead assigned to you',
      body: isReassigned
        ? `Lead ${change.leadName} was reassigned to you`
        : `Lead ${change.leadName} was assigned to you`,
      leadId: change.leadId,
      entityId: change.activityId,
      dedupeKey,
    }),
    notifications.notify({
      userId: change.fromUserId,
      brokerageId,
      type: isReassigned
        ? NotificationType.LEAD_REASSIGNED_AWAY
        : NotificationType.LEAD_WITHDRAWN,
      title: isReassigned ? 'Lead reassigned' : 'Lead withdrawn',
      body: awayBody,
      leadId: change.leadId,
      entityId: change.activityId,
      dedupeKey,
    }),
  ]);

  for (const result of results) {
    if (result.status === 'rejected') {
      logger.error(
        `Failed to send ownership notification for activity ${change.activityId}: ${
          result.reason instanceof Error
            ? result.reason.message
            : String(result.reason)
        }`,
      );
    }
  }
}
