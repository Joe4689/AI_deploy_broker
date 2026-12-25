import {
  ActivityDirection,
  ActivityType,
  LeadStatus,
  Prisma,
  Role,
} from '@prisma/client';
import { activeMinutesBetween } from '../rotation/active-minutes.util';

export const BROKER_CAPACITY = 25;
export const TEAM_LEADER_CAPACITY = 12;
export const FIRST_REPLY_WINDOW_DAYS = 30;

const IGNORED_REPLY_TYPES: ActivityType[] = [
  ActivityType.LEAD_REASSIGNED,
  ActivityType.LEAD_WITHDRAWN,
];

/**
 * Display-only capacity threshold for a user's role.
 */
export function capacityFor(role: Role): number {
  return role === Role.TEAM_LEADER ? TEAM_LEADER_CAPACITY : BROKER_CAPACITY;
}

/**
 * Computes the arithmetic median of a numeric array, or null when empty.
 */
export function medianNumber(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface AssignedLead {
  id: string;
  assignedToId: string;
  assignedAt: Date;
}

/**
 * Finds, per lead, the first OUTBOUND non-ownership activity by the lead's current owner
 * at or after `assignedAt`, within `[since, now]`. Leads with no such activity are absent.
 */
export async function firstOutboundAtByLead(
  tx: Prisma.TransactionClient,
  leads: readonly AssignedLead[],
  userIds: string[],
  since: Date,
  now: Date,
): Promise<Map<string, Date>> {
  const firstOutboundByLead = new Map<string, Date>();
  if (leads.length === 0) {
    return firstOutboundByLead;
  }

  const activities = await tx.activity.findMany({
    where: {
      leadId: { in: leads.map((l) => l.id) },
      userId: { in: userIds },
      direction: ActivityDirection.OUTBOUND,
      type: { notIn: IGNORED_REPLY_TYPES },
      occurredAt: { gte: since, lte: now },
    },
    orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
    select: {
      leadId: true,
      userId: true,
      occurredAt: true,
    },
  });

  const leadById = new Map(leads.map((l) => [l.id, l]));
  for (const act of activities) {
    if (firstOutboundByLead.has(act.leadId)) {
      continue;
    }
    const lead = leadById.get(act.leadId);
    if (
      lead &&
      act.userId === lead.assignedToId &&
      act.occurredAt >= lead.assignedAt
    ) {
      firstOutboundByLead.set(act.leadId, act.occurredAt);
    }
  }

  return firstOutboundByLead;
}

/**
 * Computes the median first-reply duration (in active Cairo minutes) per user over leads
 * assigned in `[since, now]` whose first OUTBOUND non-ownership activity by that user
 * occurred at or after `assignedAt`. Returns `null` for users with no replied leads.
 * Uses a fixed number of Prisma model queries regardless of lead count.
 */
export async function firstReplyMinutes(
  tx: Prisma.TransactionClient,
  userIds: string[],
  since: Date,
  now: Date,
): Promise<Map<string, number | null>> {
  const result = new Map<string, number | null>();
  for (const userId of userIds) {
    result.set(userId, null);
  }
  if (userIds.length === 0) {
    return result;
  }

  const leads = await tx.lead.findMany({
    where: {
      assignedToId: { in: userIds },
      assignedAt: { gte: since, lte: now },
    },
    select: {
      id: true,
      assignedToId: true,
      assignedAt: true,
    },
  });

  const assignedLeads = leads.flatMap((lead) =>
    lead.assignedToId && lead.assignedAt
      ? [
          {
            id: lead.id,
            assignedToId: lead.assignedToId,
            assignedAt: lead.assignedAt,
          },
        ]
      : [],
  );
  const firstOutboundByLead = await firstOutboundAtByLead(
    tx,
    assignedLeads,
    userIds,
    since,
    now,
  );

  const samplesByUser = new Map<string, number[]>();
  for (const lead of assignedLeads) {
    const firstOutboundAt = firstOutboundByLead.get(lead.id);
    if (!firstOutboundAt) {
      continue;
    }
    const minutes = activeMinutesBetween(lead.assignedAt, firstOutboundAt);
    const list = samplesByUser.get(lead.assignedToId);
    if (list) {
      list.push(minutes);
    } else {
      samplesByUser.set(lead.assignedToId, [minutes]);
    }
  }

  for (const [userId, samples] of samplesByUser) {
    result.set(userId, medianNumber(samples));
  }

  return result;
}

/**
 * Counts open leads (status not WON or LOST) assigned to each user in `userIds`.
 */
export async function activeLeadCounts(
  tx: Prisma.TransactionClient,
  userIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const userId of userIds) {
    counts.set(userId, 0);
  }
  if (userIds.length === 0) {
    return counts;
  }

  const groups = await tx.lead.groupBy({
    by: ['assignedToId'],
    where: {
      assignedToId: { in: userIds },
      status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
    },
    _count: { id: true },
  });

  for (const group of groups) {
    if (group.assignedToId) {
      counts.set(group.assignedToId, group._count.id);
    }
  }

  return counts;
}
