import { LeadStatus, Prisma } from '@prisma/client';
import { getCairoMidnightForDate } from '../../dashboard/utils/period-bounds.util';
import { utcWallTime } from '../../prisma/utc-wall-time.util';
import type { TargetStatus } from '../targets/projection.util';
import { getCairoCalendarParts } from '../targets/quarter.util';

export const STALE_DAYS = 4;
export const FIRST_REPLY_TARGET_MIN = 15;
export const UNREPLIED_ATTENTION_ACTIVE_MIN = 40;
export const STALE_PATTERN_MIN_COUNT = 5;

export type BrokerHealthStatus =
  | 'at_capacity'
  | 'needs_coaching'
  | 'behind'
  | 'on_track';

export const OPEN_LEAD_STATUSES: readonly LeadStatus[] = [
  LeadStatus.NEW,
  LeadStatus.CONTACTED,
  LeadStatus.QUALIFIED,
  LeadStatus.PROPERTIES_SENT,
  LeadStatus.SITE_VISIT,
  LeadStatus.NEGOTIATION,
];

/**
 * Computes the Cairo midnight cutoff for stale leads:
 * leads whose latest non-ownership activity (or assignedAt when none) is strictly
 * before this instant are 4+ Cairo calendar days old and therefore stale.
 * Example: 2026-12-05 10:00 Cairo -> 2026-12-01 00:00:00.000 Cairo.
 */
export function getStaleCutoff(now: Date = new Date()): Date {
  const { year, month, day } = getCairoCalendarParts(now);
  return getCairoMidnightForDate(
    new Date(Date.UTC(year, month - 1, day - STALE_DAYS, 12, 0, 0)),
  );
}

/**
 * Returns [start, end) instant bounds for tomorrow in Africa/Cairo timezone.
 */
export function getCairoTomorrowBounds(now: Date = new Date()): {
  start: Date;
  end: Date;
} {
  const { year, month, day } = getCairoCalendarParts(now);
  const start = getCairoMidnightForDate(
    new Date(Date.UTC(year, month - 1, day + 1, 12, 0, 0)),
  );
  const end = getCairoMidnightForDate(
    new Date(Date.UTC(year, month - 1, day + 2, 12, 0, 0)),
  );
  return { start, end };
}

/**
 * Computes a broker's overall health status with precedence:
 * at_capacity (active > capacity) > needs_coaching (overdue open coaching items) >
 * behind (target status behind) > on_track.
 */
export function brokerHealthStatus(input: {
  active: number;
  capacity: number;
  overdueCoachingItems: number;
  targetStatus: TargetStatus;
}): BrokerHealthStatus {
  if (input.active > input.capacity) {
    return 'at_capacity';
  }
  if (input.overdueCoachingItems > 0) {
    return 'needs_coaching';
  }
  if (input.targetStatus === 'behind') {
    return 'behind';
  }
  return 'on_track';
}

/**
 * Creates a fresh zero-initialized map of open LeadStatus counts.
 */
export function emptyOpenPipeline(): Record<
  'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPERTIES_SENT' | 'SITE_VISIT' | 'NEGOTIATION',
  number
> {
  return {
    NEW: 0,
    CONTACTED: 0,
    QUALIFIED: 0,
    PROPERTIES_SENT: 0,
    SITE_VISIT: 0,
    NEGOTIATION: 0,
  };
}

export interface LeadOwnerPair {
  id: string;
  assignedToId: string;
}

/**
 * Finds all open unreplied leads (no OUTBOUND non-ownership activity by assignee since assignedAt)
 * owned by `memberIds`. Returns IDs only (never timestamps).
 */
export async function findUnrepliedTeamLeads(
  tx: Prisma.TransactionClient,
  memberIds: string[],
): Promise<LeadOwnerPair[]> {
  if (memberIds.length === 0) {
    return [];
  }
  return tx.$queryRaw<LeadOwnerPair[]>`
    SELECT l.id, l."assignedToId" AS "assignedToId"
    FROM leads l
    WHERE l."assignedToId" = ANY(${memberIds}::text[])
      AND l.status NOT IN ('WON', 'LOST')
      AND l."assignedAt" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM activities a
        WHERE a."leadId" = l.id
          AND a."userId" = l."assignedToId"
          AND a."occurredAt" >= l."assignedAt"
          AND a."direction" = 'OUTBOUND'
          AND a.type::text NOT IN ('LEAD_REASSIGNED', 'LEAD_WITHDRAWN')
      )
    ORDER BY l.id ASC
  `;
}

/**
 * Finds all open stale leads (latest non-ownership activity, or assignedAt when none,
 * strictly before `staleCutoff`) owned by `memberIds`. Returns IDs only (never timestamps).
 */
export async function findStaleTeamLeads(
  tx: Prisma.TransactionClient,
  memberIds: string[],
  staleCutoff: Date,
): Promise<LeadOwnerPair[]> {
  if (memberIds.length === 0) {
    return [];
  }
  return tx.$queryRaw<LeadOwnerPair[]>`
    SELECT l.id, l."assignedToId" AS "assignedToId"
    FROM leads l
    LEFT JOIN LATERAL (
      SELECT MAX(a."occurredAt") AS last_at
      FROM activities a
      WHERE a."leadId" = l.id
        AND a.type::text NOT IN ('LEAD_REASSIGNED', 'LEAD_WITHDRAWN')
    ) act ON true
    WHERE l."assignedToId" = ANY(${memberIds}::text[])
      AND l.status NOT IN ('WON', 'LOST')
      AND COALESCE(act.last_at, l."assignedAt") < ${utcWallTime(staleCutoff)}
    ORDER BY l.id ASC
  `;
}

/**
 * Counts overdue OPEN coaching action items per broker.
 */
export async function findOverdueCoachingCounts(
  tx: Prisma.TransactionClient,
  userIds: string[],
  now: Date,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>(userIds.map((id) => [id, 0]));
  if (userIds.length === 0) {
    return counts;
  }

  const rows = await tx.$queryRaw<{ userId: string; count: number }[]>`
    SELECT "brokerId" AS "userId", COUNT(*)::int AS "count"
    FROM "coaching_action_items"
    WHERE "brokerId" = ANY(${userIds}::text[])
      AND "status" = 'OPEN'
      AND "dueAt" < ${utcWallTime(now)}
    GROUP BY "brokerId"
  `;

  for (const row of rows) {
    counts.set(row.userId, Number(row.count));
  }
  return counts;
}
