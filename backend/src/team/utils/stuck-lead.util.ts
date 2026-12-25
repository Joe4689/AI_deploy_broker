import { LeadStatus, Prisma } from '@prisma/client';
import { isClosedLeadStatus } from '../../leads/utils/lead-transition.util';

export const STUCK_INACTIVITY_DAYS = 3;

const STUCK_INACTIVITY_MS = STUCK_INACTIVITY_DAYS * 24 * 60 * 60 * 1000;

export type StuckReason = 'OVERDUE_FOLLOW_UP' | 'NO_RECENT_ACTIVITY';

export interface StuckLeadSnapshot {
  status: LeadStatus;
  nextFollowUpAt: Date | null;
  lastContactedAt: Date | null;
  assignedAt: Date | null;
}

export function getStuckReasons(
  lead: StuckLeadSnapshot,
  now: Date = new Date(),
): StuckReason[] {
  if (isClosedLeadStatus(lead.status)) {
    return [];
  }

  const reasons: StuckReason[] = [];
  const nowMs = now.getTime();

  if (lead.nextFollowUpAt && lead.nextFollowUpAt.getTime() < nowMs) {
    reasons.push('OVERDUE_FOLLOW_UP');
  }

  const inactivityCutoffMs = nowMs - STUCK_INACTIVITY_MS;
  const lastActivityAt = lead.lastContactedAt ?? lead.assignedAt;
  if (lastActivityAt && lastActivityAt.getTime() < inactivityCutoffMs) {
    reasons.push('NO_RECENT_ACTIVITY');
  }

  return reasons;
}

export function buildStuckLeadFilter(
  now: Date = new Date(),
): Prisma.LeadWhereInput {
  const inactivityCutoff = new Date(now.getTime() - STUCK_INACTIVITY_MS);

  return {
    status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
    OR: [
      { nextFollowUpAt: { lt: now } },
      { lastContactedAt: { lt: inactivityCutoff } },
      {
        AND: [
          { lastContactedAt: null },
          { assignedAt: { lt: inactivityCutoff } },
        ],
      },
    ],
  };
}
