export type DashboardPeriodType = 'today' | 'week' | 'month';

export interface CairoPeriodBounds {
  period: DashboardPeriodType;
  from: Date;
  to: Date;
}

/**
 * Days offset from Saturday (0 = Saturday, 6 = Friday).
 * Used for Egyptian work week calculation.
 */
const SATURDAY_WEEK_OFFSETS: Record<string, number> = {
  Sat: 0,
  Sun: 1,
  Mon: 2,
  Tue: 3,
  Wed: 4,
  Thu: 5,
  Fri: 6,
};

/**
 * Computes exact Cairo midnight (00:00:00.000) for a given Date.
 */
export function getCairoMidnightForDate(date: Date): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month =
    parts.find((p) => p.type === 'month')?.value.padStart(2, '0') ?? '01';
  const day =
    parts.find((p) => p.type === 'day')?.value.padStart(2, '0') ?? '01';

  const testUtc = new Date(Date.UTC(+year, +month - 1, +day, 0, 0, 0));

  const cairoTimeParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(testUtc);

  const hour = parseInt(
    cairoTimeParts.find((p) => p.type === 'hour')?.value ?? '0',
    10,
  );
  const minute = parseInt(
    cairoTimeParts.find((p) => p.type === 'minute')?.value ?? '0',
    10,
  );

  return new Date(testUtc.getTime() - (hour * 3600000 + minute * 60000));
}

/**
 * Pure function computing period bounds for Africa/Cairo timezone:
 * - 'today': from Cairo 00:00:00.000 to Cairo 23:59:59.999
 * - 'week': Egyptian work week starting SATURDAY 00:00:00.000 to following Friday 23:59:59.999
 * - 'month': calendar month 1st 00:00:00.000 to last day 23:59:59.999
 */
export function getCairoPeriodBounds(
  period: DashboardPeriodType = 'week',
  referenceDate: Date = new Date(),
): CairoPeriodBounds {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
  }).formatToParts(referenceDate);

  const year = parseInt(parts.find((p) => p.type === 'year')!.value, 10);
  const month = parseInt(parts.find((p) => p.type === 'month')!.value, 10);
  const day = parseInt(parts.find((p) => p.type === 'day')!.value, 10);
  const weekday = parts.find((p) => p.type === 'weekday')!.value;

  if (period === 'today') {
    const from = getCairoMidnightForDate(referenceDate);
    const startOfTomorrow = getCairoMidnightForDate(
      new Date(from.getTime() + 30 * 3600 * 1000),
    );
    const to = new Date(startOfTomorrow.getTime() - 1);
    return { period, from, to };
  }

  if (period === 'week') {
    const daysSinceSat = SATURDAY_WEEK_OFFSETS[weekday] ?? 0;
    // Midday of Saturday to avoid DST/offset boundary issues
    const satMid = new Date(
      Date.UTC(year, month - 1, day - daysSinceSat, 12, 0, 0),
    );
    const from = getCairoMidnightForDate(satMid);

    // Next Saturday midday (+7 days from Saturday)
    const nextSatMid = new Date(
      Date.UTC(year, month - 1, day - daysSinceSat + 7, 12, 0, 0),
    );
    const nextSatStart = getCairoMidnightForDate(nextSatMid);
    const to = new Date(nextSatStart.getTime() - 1);

    return { period, from, to };
  }

  if (period === 'month') {
    // 1st of month midday
    const monthStartMid = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0));
    const from = getCairoMidnightForDate(monthStartMid);

    // 1st of next month midday
    const nextMonthStartMid = new Date(Date.UTC(year, month, 1, 12, 0, 0));
    const nextMonthStart = getCairoMidnightForDate(nextMonthStartMid);
    const to = new Date(nextMonthStart.getTime() - 1);

    return { period, from, to };
  }

  // Fallback to week if unrecognized
  return getCairoPeriodBounds('week', referenceDate);
}
