import { isSiteVisitOverlapping } from './site-visit-overlap.util';

describe('SiteVisitOverlapUtil', () => {
  const base = new Date('2026-10-24T10:00:00.000Z');

  it('detects identical intervals as overlapping', () => {
    const v1 = { scheduledAt: base, durationMinutes: 60 };
    const v2 = { scheduledAt: base, durationMinutes: 60 };
    expect(isSiteVisitOverlapping(v1, v2)).toBe(true);
  });

  it('detects partial overlap when v1 starts before v2 and ends during v2', () => {
    const v1 = { scheduledAt: base, durationMinutes: 60 }; // 10:00 - 11:00
    const v2 = {
      scheduledAt: new Date(base.getTime() + 30 * 60 * 1000), // 10:30 - 11:30
      durationMinutes: 60,
    };
    expect(isSiteVisitOverlapping(v1, v2)).toBe(true);
    expect(isSiteVisitOverlapping(v2, v1)).toBe(true);
  });

  it('detects inclusion when one interval contains another', () => {
    const v1 = { scheduledAt: base, durationMinutes: 120 }; // 10:00 - 12:00
    const v2 = {
      scheduledAt: new Date(base.getTime() + 30 * 60 * 1000), // 10:30 - 11:00
      durationMinutes: 30,
    };
    expect(isSiteVisitOverlapping(v1, v2)).toBe(true);
    expect(isSiteVisitOverlapping(v2, v1)).toBe(true);
  });

  it('considers abutting intervals non-overlapping (half-open [start, end))', () => {
    const v1 = { scheduledAt: base, durationMinutes: 60 }; // 10:00 - 11:00
    const v2 = {
      scheduledAt: new Date(base.getTime() + 60 * 60 * 1000), // 11:00 - 12:00
      durationMinutes: 60,
    };
    expect(isSiteVisitOverlapping(v1, v2)).toBe(false);
    expect(isSiteVisitOverlapping(v2, v1)).toBe(false);
  });

  it('returns false for completely separated intervals', () => {
    const v1 = { scheduledAt: base, durationMinutes: 30 }; // 10:00 - 10:30
    const v2 = {
      scheduledAt: new Date(base.getTime() + 120 * 60 * 1000), // 12:00 - 13:00
      durationMinutes: 60,
    };
    expect(isSiteVisitOverlapping(v1, v2)).toBe(false);
    expect(isSiteVisitOverlapping(v2, v1)).toBe(false);
  });
});
