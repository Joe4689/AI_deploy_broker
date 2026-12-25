import { Prisma } from '@prisma/client';

/**
 * Utilities for computing Day Bounds in Africa/Cairo timezone.
 */

export function getCairoStartOfDay(date: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value.padStart(2, '0') ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value.padStart(2, '0') ?? '01';

  // Base UTC midnight for that year, month, day
  const testUtc = new Date(Date.UTC(+year, +month - 1, +day, 0, 0, 0));

  // Determine what time testUtc corresponds to in Cairo to find the offset
  const cairoTimeParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(testUtc);

  const hour = parseInt(cairoTimeParts.find((p) => p.type === 'hour')?.value ?? '0', 10);
  const minute = parseInt(cairoTimeParts.find((p) => p.type === 'minute')?.value ?? '0', 10);

  // Cairo is ahead of UTC, so midnight in Cairo is (testUtc - hour * 3600000 - minute * 60000)
  return new Date(testUtc.getTime() - (hour * 3600000 + minute * 60000));
}

export function getCairoDayBounds(date: Date = new Date()): {
  startOfDay: Date;
  endOfDay: Date;
} {
  const startOfDay = getCairoStartOfDay(date);
  // Start of next day in Cairo (evaluated by jumping 30 hours ahead to ensure crossing the boundary, even during 25-hour DST switch)
  const startOfNextDay = getCairoStartOfDay(
    new Date(startOfDay.getTime() + 30 * 3600 * 1000),
  );
  const endOfDay = new Date(startOfNextDay.getTime() - 1);

  return { startOfDay, endOfDay };
}

export type CairoDayRange = 'overdue' | 'today' | 'upcoming';

/**
 * Date filter for timestamps before, within, or after the current Cairo day.
 */
export function buildCairoDayRangeFilter(
  range: CairoDayRange,
  { startOfDay, endOfDay } = getCairoDayBounds(),
): Prisma.DateTimeFilter {
  switch (range) {
    case 'overdue':
      return { lt: startOfDay };
    case 'today':
      return { gte: startOfDay, lte: endOfDay };
    case 'upcoming':
      return { gt: endOfDay };
  }
}
