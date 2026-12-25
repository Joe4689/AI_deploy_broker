import { getCairoPeriodBounds } from './period-bounds.util';

function formatInCairo(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: string;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(date);

  return {
    year: parseInt(parts.find((p) => p.type === 'year')!.value, 10),
    month: parseInt(parts.find((p) => p.type === 'month')!.value, 10),
    day: parseInt(parts.find((p) => p.type === 'day')!.value, 10),
    hour: parseInt(parts.find((p) => p.type === 'hour')!.value, 10),
    minute: parseInt(parts.find((p) => p.type === 'minute')!.value, 10),
    second: parseInt(parts.find((p) => p.type === 'second')!.value, 10),
    weekday: parts.find((p) => p.type === 'weekday')!.value,
  };
}

describe('getCairoPeriodBounds (Africa/Cairo Period Boundaries)', () => {
  describe('today period', () => {
    it('sets from to Cairo 00:00:00 and to to Cairo 23:59:59', () => {
      // 2026-10-24 14:30 UTC
      const ref = new Date('2026-10-24T14:30:00.000Z');
      const { from, to, period } = getCairoPeriodBounds('today', ref);

      expect(period).toBe('today');
      const fromParts = formatInCairo(from);
      expect(fromParts.hour).toBe(0);
      expect(fromParts.minute).toBe(0);
      expect(fromParts.second).toBe(0);

      const toParts = formatInCairo(to);
      expect(toParts.hour).toBe(23);
      expect(toParts.minute).toBe(59);
      expect(toParts.second).toBe(59);
      expect(toParts.day).toBe(fromParts.day);
    });
  });

  describe('week period (Egyptian work week: Saturday -> Friday)', () => {
    it('handles Friday/Saturday week edge correctly', () => {
      // 2026-10-23 is a Friday in Cairo
      const friday = new Date('2026-10-23T12:00:00.000Z');
      const fridayBounds = getCairoPeriodBounds('week', friday);

      const fridayFromParts = formatInCairo(fridayBounds.from);
      expect(fridayFromParts.weekday).toBe('Sat');
      expect(fridayFromParts.day).toBe(17); // Saturday Oct 17
      expect(fridayFromParts.hour).toBe(0);

      const fridayToParts = formatInCairo(fridayBounds.to);
      expect(fridayToParts.weekday).toBe('Fri');
      expect(fridayToParts.day).toBe(23); // Friday Oct 23
      expect(fridayToParts.hour).toBe(23);
      expect(fridayToParts.minute).toBe(59);

      // 2026-10-24 is Saturday in Cairo -> new Egyptian work week begins
      const saturday = new Date('2026-10-24T12:00:00.000Z');
      const saturdayBounds = getCairoPeriodBounds('week', saturday);

      const satFromParts = formatInCairo(saturdayBounds.from);
      expect(satFromParts.weekday).toBe('Sat');
      expect(satFromParts.day).toBe(24); // Saturday Oct 24
      expect(satFromParts.hour).toBe(0);

      const satToParts = formatInCairo(saturdayBounds.to);
      expect(satToParts.weekday).toBe('Fri');
      expect(satToParts.day).toBe(30); // Friday Oct 30
      expect(satToParts.hour).toBe(23);
      expect(satToParts.minute).toBe(59);

      // In a DST-free week (e.g. November 2026), boundary is exactly 7 days minus 1ms
      const novSat = new Date('2026-11-14T12:00:00.000Z');
      const novBounds = getCairoPeriodBounds('week', novSat);
      expect(novBounds.to.getTime() - novBounds.from.getTime()).toBe(
        7 * 24 * 3600 * 1000 - 1,
      );
    });

    it('mid-week Wednesday computes same week boundaries as Saturday', () => {
      // Wednesday 2026-10-28
      const wednesday = new Date('2026-10-28T15:00:00.000Z');
      const bounds = getCairoPeriodBounds('week', wednesday);

      const fromParts = formatInCairo(bounds.from);
      expect(fromParts.weekday).toBe('Sat');
      expect(fromParts.day).toBe(24);

      const toParts = formatInCairo(bounds.to);
      expect(toParts.weekday).toBe('Fri');
      expect(toParts.day).toBe(30);
    });
  });

  describe('month period (Calendar Month bounds)', () => {
    it('handles month end correctly (e.g. October 31)', () => {
      const oct31 = new Date('2026-10-31T20:00:00.000Z');
      const bounds = getCairoPeriodBounds('month', oct31);

      const fromParts = formatInCairo(bounds.from);
      expect(fromParts.month).toBe(10);
      expect(fromParts.day).toBe(1);
      expect(fromParts.hour).toBe(0);

      const toParts = formatInCairo(bounds.to);
      expect(toParts.month).toBe(10);
      expect(toParts.day).toBe(31);
      expect(toParts.hour).toBe(23);
      expect(toParts.minute).toBe(59);
    });

    it('handles leap year February (2024 has 29 days)', () => {
      const leapFeb = new Date('2024-02-15T10:00:00.000Z');
      const bounds = getCairoPeriodBounds('month', leapFeb);

      const fromParts = formatInCairo(bounds.from);
      expect(fromParts.month).toBe(2);
      expect(fromParts.day).toBe(1);

      const toParts = formatInCairo(bounds.to);
      expect(toParts.month).toBe(2);
      expect(toParts.day).toBe(29);
      expect(toParts.hour).toBe(23);
    });

    it('handles non-leap year February (2025 has 28 days)', () => {
      const nonLeapFeb = new Date('2025-02-10T10:00:00.000Z');
      const bounds = getCairoPeriodBounds('month', nonLeapFeb);

      const toParts = formatInCairo(bounds.to);
      expect(toParts.month).toBe(2);
      expect(toParts.day).toBe(28);
    });

    it('handles year boundary (December 31 -> January 1)', () => {
      // 12:00 UTC on Dec 31 is 14:00 Cairo time (Dec 31)
      const dec31 = new Date('2026-12-31T12:00:00.000Z');
      const bounds = getCairoPeriodBounds('month', dec31);

      const fromParts = formatInCairo(bounds.from);
      expect(fromParts.year).toBe(2026);
      expect(fromParts.month).toBe(12);
      expect(fromParts.day).toBe(1);

      const toParts = formatInCairo(bounds.to);
      expect(toParts.year).toBe(2026);
      expect(toParts.month).toBe(12);
      expect(toParts.day).toBe(31);
    });
  });
});
