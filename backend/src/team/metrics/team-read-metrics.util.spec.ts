import {
  brokerHealthStatus,
  getCairoTomorrowBounds,
  getStaleCutoff,
} from './team-read-metrics.util';

describe('team-read-metrics pure helpers', () => {
  describe('getStaleCutoff', () => {
    it('computes 2026-12-01 00:00 Cairo for 2026-12-05 10:00 Cairo', () => {
      // 2026-12-05 10:00 Africa/Cairo (UTC+2) = 2026-12-05T08:00:00Z
      const now = new Date('2026-12-05T08:00:00.000Z');
      const cutoff = getStaleCutoff(now);

      // 2026-12-01 00:00 Africa/Cairo (UTC+2) = 2026-11-30T22:00:00Z
      expect(cutoff.toISOString()).toBe('2026-11-30T22:00:00.000Z');

      const justBefore = new Date('2026-11-30T21:59:59.999Z'); // 2026-11-30 23:59:59.999 Cairo
      const atBoundary = new Date('2026-11-30T22:00:00.000Z'); // 2026-12-01 00:00:00.000 Cairo
      expect(justBefore.getTime() < cutoff.getTime()).toBe(true);
      expect(atBoundary.getTime() < cutoff.getTime()).toBe(false);
    });

    it('uses Cairo calendar date even late at night UTC before midnight', () => {
      // 2026-12-04T22:30:00Z is 2026-12-05 00:30 Cairo
      const now = new Date('2026-12-04T22:30:00.000Z');
      const cutoff = getStaleCutoff(now);
      expect(cutoff.toISOString()).toBe('2026-11-30T22:00:00.000Z');
    });
  });

  describe('getCairoTomorrowBounds', () => {
    it('returns [tomorrow 00:00 Cairo, dayAfter 00:00 Cairo)', () => {
      const now = new Date('2026-12-05T08:00:00.000Z'); // 2026-12-05 10:00 Cairo
      const bounds = getCairoTomorrowBounds(now);
      expect(bounds.start.toISOString()).toBe('2026-12-05T22:00:00.000Z'); // 2026-12-06 00:00 Cairo
      expect(bounds.end.toISOString()).toBe('2026-12-06T22:00:00.000Z'); // 2026-12-07 00:00 Cairo
    });
  });

  describe('brokerHealthStatus', () => {
    it('follows precedence: at_capacity > needs_coaching > behind > on_track', () => {
      // All conditions true -> at_capacity wins
      expect(
        brokerHealthStatus({
          active: 26,
          capacity: 25,
          overdueCoachingItems: 2,
          targetStatus: 'behind',
        }),
      ).toBe('at_capacity');

      // active === capacity is NOT at_capacity (strictly active > capacity)
      expect(
        brokerHealthStatus({
          active: 25,
          capacity: 25,
          overdueCoachingItems: 1,
          targetStatus: 'behind',
        }),
      ).toBe('needs_coaching');

      // No overdue coaching, behind target -> behind
      expect(
        brokerHealthStatus({
          active: 10,
          capacity: 25,
          overdueCoachingItems: 0,
          targetStatus: 'behind',
        }),
      ).toBe('behind');

      // at_risk / on_track / ahead target -> on_track
      for (const targetStatus of ['at_risk', 'on_track', 'ahead'] as const) {
        expect(
          brokerHealthStatus({
            active: 25,
            capacity: 25,
            overdueCoachingItems: 0,
            targetStatus,
          }),
        ).toBe('on_track');
      }
    });
  });
});
