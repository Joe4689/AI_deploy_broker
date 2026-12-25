import { getCairoDayBounds, getCairoStartOfDay } from './cairo-date.util';

describe('Cairo Date Utilities', () => {
  it('correctly calculates start of day in Africa/Cairo', () => {
    // 2026-05-15 12:00:00 UTC (during summer time UTC+3)
    const summerDate = new Date('2026-05-15T12:00:00Z');
    const summerStart = getCairoStartOfDay(summerDate);

    // Midnight in Cairo (UTC+3) is 21:00 UTC of previous day
    expect(summerStart.toISOString()).toBe('2026-05-14T21:00:00.000Z');

    // Format in Cairo to confirm it is 12:00:00 AM on 2026-05-15
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Cairo',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    }).format(summerStart);
    expect(formatted).toBe('00:00:00');
  });

  it('correctly calculates day bounds (startOfDay and endOfDay)', () => {
    const date = new Date('2026-05-15T15:30:00Z');
    const { startOfDay, endOfDay } = getCairoDayBounds(date);

    expect(startOfDay.toISOString()).toBe('2026-05-14T21:00:00.000Z');
    expect(endOfDay.toISOString()).toBe('2026-05-15T20:59:59.999Z');
    expect(endOfDay.getTime() - startOfDay.getTime()).toBe(24 * 3600 * 1000 - 1);
  });
});
