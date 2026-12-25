import { getCairoCalendarParts } from './quarter.util';

export const PROJECTION_LOW = 0.8;
export const PROJECTION_HIGH = 1.2;

export type TargetStatus = 'ahead' | 'on_track' | 'at_risk' | 'behind';

export interface DealProjection {
  min: number;
  max: number;
}

const MS_PER_DAY = 86_400_000;

function cairoDayNumber(date: Date): number {
  const { year, month, day } = getCairoCalendarParts(date);
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

function quarterDayProgress(
  quarter: { start: Date; end: Date },
  now: Date,
): { elapsed: number; remaining: number } {
  const startDay = cairoDayNumber(quarter.start);
  const endDay = cairoDayNumber(quarter.end);
  const todayDay = cairoDayNumber(now);

  const clampedToday = Math.min(Math.max(todayDay, startDay), endDay);
  return {
    elapsed: Math.max(1, clampedToday - startDay),
    remaining: Math.max(0, endDay - clampedToday),
  };
}

/**
 * Whole Africa/Cairo calendar days remaining in `quarter` from `now` (clamped to min 0).
 */
export function remainingQuarterDays(
  quarter: { start: Date; end: Date },
  now: Date = new Date(),
): number {
  return quarterDayProgress(quarter, now).remaining;
}

/**
 * Projects end-of-quarter closed deals from current pace using whole Africa/Cairo calendar days:
 * - elapsed = days from `quarter.start` to today (clamped to min 1)
 * - remaining = days from today to `quarter.end` (clamped to min 0)
 * - pace = closed / elapsed
 * - min = closed + floor(pace * remaining * PROJECTION_LOW)
 * - max = closed + ceil(pace * remaining * PROJECTION_HIGH)
 */
export function projectDeals(
  closed: number,
  quarter: { start: Date; end: Date },
  now: Date = new Date(),
): DealProjection {
  const { elapsed, remaining } = quarterDayProgress(quarter, now);
  const pace = closed / elapsed;

  return {
    min: closed + Math.floor(pace * remaining * PROJECTION_LOW),
    max: closed + Math.ceil(pace * remaining * PROJECTION_HIGH),
  };
}

/**
 * Pace against the target (same rule as the frontend's `targetStatus`): ahead = even the low
 * projection beats it · on track = the high projection reaches it · at risk = at most one deal
 * short at worst · behind = two or more short.
 */
export function targetStatus(row: {
  target: number;
  projected: DealProjection;
}): TargetStatus {
  if (row.projected.min > row.target) {
    return 'ahead';
  }
  if (row.projected.max >= row.target) {
    return 'on_track';
  }
  if (row.target - row.projected.min <= 1) {
    return 'at_risk';
  }
  return 'behind';
}
