import { getCairoMidnightForDate } from '../../dashboard/utils/period-bounds.util';

export interface CairoQuarter {
  label: string;
  start: Date;
  end: Date;
}

const CAIRO_CALENDAR_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

/** Extracts year, month (1-12), and day (1-31) in Africa/Cairo for a Date. */
export function getCairoCalendarParts(date: Date): {
  year: number;
  month: number;
  day: number;
} {
  const parts = CAIRO_CALENDAR_FORMATTER.formatToParts(date);
  return {
    year: Number(parts.find((p) => p.type === 'year')!.value),
    month: Number(parts.find((p) => p.type === 'month')!.value),
    day: Number(parts.find((p) => p.type === 'day')!.value),
  };
}

function getQuarterParts(date: Date): {
  year: number;
  quarterNum: number;
  startMonth: number;
  nextYear: number;
  nextMonth: number;
} {
  const { year, month } = getCairoCalendarParts(date);
  const quarterNum = Math.floor((month - 1) / 3) + 1;
  const startMonth = (quarterNum - 1) * 3 + 1;
  const nextYear = quarterNum === 4 ? year + 1 : year;
  const nextMonth = quarterNum === 4 ? 1 : startMonth + 3;
  return { year, quarterNum, startMonth, nextYear, nextMonth };
}

/**
 * Returns Cairo calendar-quarter bounds:
 * - `start`: Africa/Cairo midnight on the quarter's first day
 * - `end`: Africa/Cairo midnight on the next quarter's first day (exclusive)
 * - `label`: e.g. "Q4 2026"
 */
export function cairoQuarter(now: Date = new Date()): CairoQuarter {
  const { year, quarterNum, startMonth, nextYear, nextMonth } =
    getQuarterParts(now);

  const start = getCairoMidnightForDate(
    new Date(Date.UTC(year, startMonth - 1, 1, 12, 0, 0)),
  );
  const end = getCairoMidnightForDate(
    new Date(Date.UTC(nextYear, nextMonth - 1, 1, 12, 0, 0)),
  );

  return {
    label: `Q${quarterNum} ${year}`,
    start,
    end,
  };
}

/**
 * Returns the UTC Date representing the calendar date (00:00:00Z) of the first day
 * of the Africa/Cairo quarter containing `now`, for `@db.Date` storage/lookups.
 */
export function cairoQuarterStartDate(now: Date = new Date()): Date {
  const { year, startMonth } = getQuarterParts(now);
  return new Date(Date.UTC(year, startMonth - 1, 1));
}

/**
 * Returns the UTC Date representing the calendar date (00:00:00Z) of the first day
 * of the Africa/Cairo quarter immediately following the quarter containing `now`.
 */
export function nextCairoQuarterStartDate(now: Date = new Date()): Date {
  const { nextYear, nextMonth } = getQuarterParts(now);
  return new Date(Date.UTC(nextYear, nextMonth - 1, 1));
}
