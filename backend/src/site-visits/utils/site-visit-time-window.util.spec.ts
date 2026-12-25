import { isSiteVisitTimeWindowReached } from './site-visit-time-window.util';

describe('SiteVisitTimeWindowUtil', () => {
  const now = new Date('2026-10-24T12:00:00.000Z');

  it('rejects if visit is scheduled more than 30 minutes in the future', () => {
    // 31 minutes in future
    const scheduledAt = new Date(now.getTime() + 31 * 60 * 1000);
    expect(isSiteVisitTimeWindowReached(scheduledAt, now)).toBe(false);
  });

  it('allows if visit is scheduled exactly 30 minutes in the future', () => {
    // exactly 30 minutes in future
    const scheduledAt = new Date(now.getTime() + 30 * 60 * 1000);
    expect(isSiteVisitTimeWindowReached(scheduledAt, now)).toBe(true);
  });

  it('allows if visit is scheduled less than 30 minutes in the future', () => {
    // 10 minutes in future
    const scheduledAt = new Date(now.getTime() + 10 * 60 * 1000);
    expect(isSiteVisitTimeWindowReached(scheduledAt, now)).toBe(true);
  });

  it('allows if visit is happening now or was in the past', () => {
    const scheduledAtNow = new Date(now.getTime());
    const scheduledAtPast = new Date(now.getTime() - 60 * 60 * 1000);
    expect(isSiteVisitTimeWindowReached(scheduledAtNow, now)).toBe(true);
    expect(isSiteVisitTimeWindowReached(scheduledAtPast, now)).toBe(true);
  });
});
