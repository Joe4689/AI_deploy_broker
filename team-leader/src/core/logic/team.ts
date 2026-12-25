import type { Lead, TargetRow, TargetStatus } from '../types';
import { calendarDaysBetween, MINUTE, parse } from './dates';

/** Team rules, shared by the API (mock today, backend later) and the screens. */

export const STALE_DAYS = 4;

/** No touch (call, message, note) for 4 or more calendar days. */
export const isStale = (lead: Lead, now: Date) => calendarDaysBetween(parse(lead.lastActivityAt), now) >= STALE_DAYS;

/** The broker never answered this lead. */
export const isUnreplied = (lead: Lead) => lead.waiting.kind === 'no_first_reply';

export const minutesWaiting = (lead: Lead, now: Date) => Math.max(0, Math.round((now.getTime() - parse(lead.waiting.since).getTime()) / MINUTE));

/**
 * Pace against the Q4 target, from the projected finish:
 * ahead = even the low projection beats the target · on track = the high projection reaches it ·
 * at risk = one deal short at worst · behind = two or more short.
 */
export function targetStatus(row: Pick<TargetRow, 'target' | 'projected'>): TargetStatus {
  if (row.projected.min > row.target) return 'ahead';
  if (row.projected.max >= row.target) return 'on_track';
  if (row.target - row.projected.min <= 1) return 'at_risk';
  return 'behind';
}

export const splitTotal = (rows: Pick<TargetRow, 'target'>[]) => rows.reduce((sum, r) => sum + r.target, 0);
