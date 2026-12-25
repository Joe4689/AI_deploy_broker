import { ConflictException } from '@nestjs/common';
import { ActivityType, LeadStatus, Prisma } from '@prisma/client';

export const ACTIVE_LEAD_STATUSES: readonly LeadStatus[] = [
  LeadStatus.NEW,
  LeadStatus.CONTACTED,
  LeadStatus.QUALIFIED,
  LeadStatus.PROPERTIES_SENT,
  LeadStatus.SITE_VISIT,
  LeadStatus.NEGOTIATION,
] as const;

/** WON and LOST leads are closed: no new offers, visits or shares until the lead is reopened. */
export function isClosedLeadStatus(status: LeadStatus): boolean {
  return status === LeadStatus.WON || status === LeadStatus.LOST;
}

export function isActiveStatus(status: LeadStatus): boolean {
  return (ACTIVE_LEAD_STATUSES as readonly string[]).includes(status);
}

/**
 * Pure function determining whether a transition from one LeadStatus to another is allowed.
 * - same status -> false (caller throws 400)
 * - WON is terminal (no transitions out)
 * - LOST -> only CONTACTED (reopen; clears lostReason)
 * - any active status (NEW..NEGOTIATION) -> any other active status, or LOST
 * - -> WON only from NEGOTIATION
 */
export function canTransition(from: LeadStatus, to: LeadStatus): boolean {
  // 1. Same status is not allowed
  if (from === to) {
    return false;
  }

  // 2. WON is terminal (no transitions out)
  if (from === LeadStatus.WON) {
    return false;
  }

  // 3. LOST -> only CONTACTED
  if (from === LeadStatus.LOST) {
    return to === LeadStatus.CONTACTED;
  }

  // 4. Any active status (NEW..NEGOTIATION)
  if (isActiveStatus(from)) {
    // -> WON only from NEGOTIATION
    if (to === LeadStatus.WON) {
      return from === LeadStatus.NEGOTIATION;
    }

    // -> any other active status, or LOST
    if (isActiveStatus(to) || to === LeadStatus.LOST) {
      return true;
    }
  }

  return false;
}

/**
 * Shared helper for executing conditional status transition and writing STATUS_CHANGE activity.
 * Reused by LeadsService.changeLeadStatus and ActivitiesService auto-first-contact.
 */
type StatusTransitionParams = {
  leadId: string;
  fromStatus: LeadStatus;
  toStatus: LeadStatus;
  brokerageId: string;
  userId: string;
  note?: string | null;
  lostReason?: string | null;
};

/**
 * Conditionally moves the lead from `fromStatus` and writes the STATUS_CHANGE activity.
 * Returns false (and writes nothing) when the lead is no longer in `fromStatus` or no longer
 * assigned to the user, e.g. a concurrent request already moved it.
 */
export async function tryStatusTransition(
  tx: Prisma.TransactionClient,
  params: StatusTransitionParams,
): Promise<boolean> {
  const updateResult = await tx.lead.updateMany({
    where: {
      id: params.leadId,
      status: params.fromStatus,
      assignedToId: params.userId,
    },
    data: {
      status: params.toStatus,
      lostReason:
        params.toStatus === LeadStatus.LOST
          ? (params.lostReason?.trim() ?? null)
          : null,
    },
  });

  if (updateResult.count === 0) {
    return false;
  }

  await tx.activity.create({
    data: {
      brokerageId: params.brokerageId,
      leadId: params.leadId,
      userId: params.userId,
      type: ActivityType.STATUS_CHANGE,
      fromStatus: params.fromStatus,
      toStatus: params.toStatus,
      content: params.note?.trim() ?? null,
    },
  });
  return true;
}

/** Like tryStatusTransition, but a lost race is a 409 (explicit status changes). */
export async function executeStatusTransition(
  tx: Prisma.TransactionClient,
  params: StatusTransitionParams,
): Promise<void> {
  if (!(await tryStatusTransition(tx, params))) {
    throw new ConflictException(
      'Lead status was concurrently modified by another request',
    );
  }
}
