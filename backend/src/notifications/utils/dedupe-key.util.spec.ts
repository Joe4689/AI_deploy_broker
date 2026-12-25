import {
  buildCoachingDueDedupeKey,
  buildFollowUpDedupeKey,
  buildSiteVisitDedupeKey,
  formatCairoTime,
  getCoachingDueWindow,
  getFollowUpWindow,
  getSiteVisitWindow,
  isCoachingDueInWindow,
  isFollowUpInWindow,
  isSiteVisitInWindow,
} from './dedupe-key.util';

describe('dedupe-key.util and reminder windows', () => {
  describe('dedupeKey builders', () => {
    it('builds follow-up dedupeKey with followUpId and dueAt ISO string', () => {
      const dueAt = new Date('2026-10-24T12:00:00.000Z');
      const key = buildFollowUpDedupeKey('fu-123', dueAt);
      expect(key).toBe('FOLLOW_UP_DUE:fu-123:2026-10-24T12:00:00.000Z');
    });

    it('builds site visit dedupeKey with visitId and scheduledAt ISO string', () => {
      const scheduledAt = new Date('2026-10-24T14:30:00.000Z');
      const key = buildSiteVisitDedupeKey('sv-456', scheduledAt);
      expect(key).toBe('SITE_VISIT_UPCOMING:sv-456:2026-10-24T14:30:00.000Z');
    });

    it('produces distinct dedupeKeys when dates change (e.g. rescheduling)', () => {
      const date1 = new Date('2026-10-24T10:00:00.000Z');
      const date2 = new Date('2026-10-24T11:00:00.000Z');
      const key1 = buildFollowUpDedupeKey('fu-1', date1);
      const key2 = buildFollowUpDedupeKey('fu-1', date2);
      expect(key1).not.toBe(key2);
    });
  });

  describe('formatCairoTime', () => {
    it('formats date to Cairo local HH:mm string', () => {
      // 10:00 UTC is 13:00 Cairo (UTC+3 in summer / standard depending on DST)
      const date = new Date('2026-10-24T10:15:00.000Z');
      const formatted = formatCairoTime(date);
      expect(formatted).toMatch(/^\d{2}:\d{2}$/);
      expect(formatted.endsWith(':15')).toBe(true);
    });
  });

  describe('FOLLOW_UP_DUE window boundaries: (now - 24h, now + 15 min]', () => {
    const now = new Date('2026-10-24T12:00:00.000Z');
    const twentyFourHoursMs = 24 * 60 * 60 * 1000;
    const fifteenMinMs = 15 * 60 * 1000;

    it('returns correct query window bounds', () => {
      const bounds = getFollowUpWindow(now);
      expect(bounds.gt.getTime()).toBe(now.getTime() - twentyFourHoursMs);
      expect(bounds.lte.getTime()).toBe(now.getTime() + fifteenMinMs);
    });

    it('excludes lower edge: now - 24h exactly is NOT in window', () => {
      const exactLower = new Date(now.getTime() - twentyFourHoursMs);
      expect(isFollowUpInWindow(exactLower, now)).toBe(false);
    });

    it('includes slightly above lower edge: now - 24h + 1ms IS in window', () => {
      const justAboveLower = new Date(now.getTime() - twentyFourHoursMs + 1);
      expect(isFollowUpInWindow(justAboveLower, now)).toBe(true);
    });

    it('includes upper edge: now + 15m exactly IS in window', () => {
      const exactUpper = new Date(now.getTime() + fifteenMinMs);
      expect(isFollowUpInWindow(exactUpper, now)).toBe(true);
    });

    it('excludes slightly above upper edge: now + 15m + 1ms is NOT in window', () => {
      const justAboveUpper = new Date(now.getTime() + fifteenMinMs + 1);
      expect(isFollowUpInWindow(justAboveUpper, now)).toBe(false);
    });

    it('includes current time: now IS in window', () => {
      expect(isFollowUpInWindow(now, now)).toBe(true);
    });
  });

  describe('SITE_VISIT_UPCOMING window boundaries: (now, now + 60 min]', () => {
    const now = new Date('2026-10-24T12:00:00.000Z');
    const sixtyMinMs = 60 * 60 * 1000;

    it('returns correct query window bounds', () => {
      const bounds = getSiteVisitWindow(now);
      expect(bounds.gt.getTime()).toBe(now.getTime());
      expect(bounds.lte.getTime()).toBe(now.getTime() + sixtyMinMs);
    });

    it('excludes lower edge: now exactly is NOT in window', () => {
      expect(isSiteVisitInWindow(now, now)).toBe(false);
    });

    it('includes slightly above lower edge: now + 1ms IS in window', () => {
      const justAboveLower = new Date(now.getTime() + 1);
      expect(isSiteVisitInWindow(justAboveLower, now)).toBe(true);
    });

    it('includes upper edge: now + 60m exactly IS in window', () => {
      const exactUpper = new Date(now.getTime() + sixtyMinMs);
      expect(isSiteVisitInWindow(exactUpper, now)).toBe(true);
    });

    it('excludes slightly above upper edge: now + 60m + 1ms is NOT in window', () => {
      const justAboveUpper = new Date(now.getTime() + sixtyMinMs + 1);
      expect(isSiteVisitInWindow(justAboveUpper, now)).toBe(false);
    });

    it('excludes past dates: now - 1ms is NOT in window', () => {
      const past = new Date(now.getTime() - 1);
      expect(isSiteVisitInWindow(past, now)).toBe(false);
    });
  });

  describe('COACHING_ITEM_DUE window boundaries: [now - 24h, now + 24h]', () => {
    const now = new Date('2026-10-24T12:00:00.000Z');
    const twentyFourHoursMs = 24 * 60 * 60 * 1000;

    it('builds coaching due dedupeKey with itemId', () => {
      expect(buildCoachingDueDedupeKey('item-123')).toBe('coaching-due:item-123');
    });

    it('returns inclusive query window bounds', () => {
      const bounds = getCoachingDueWindow(now);
      expect(bounds.gte.getTime()).toBe(now.getTime() - twentyFourHoursMs);
      expect(bounds.lte.getTime()).toBe(now.getTime() + twentyFourHoursMs);
    });

    it('includes both exact boundaries and excludes outside', () => {
      expect(
        isCoachingDueInWindow(new Date(now.getTime() - twentyFourHoursMs), now),
      ).toBe(true);
      expect(
        isCoachingDueInWindow(new Date(now.getTime() + twentyFourHoursMs), now),
      ).toBe(true);
      expect(
        isCoachingDueInWindow(
          new Date(now.getTime() - twentyFourHoursMs - 1),
          now,
        ),
      ).toBe(false);
      expect(
        isCoachingDueInWindow(
          new Date(now.getTime() + twentyFourHoursMs + 1),
          now,
        ),
      ).toBe(false);
    });
  });
});
