export const FOLLOW_UP_WINDOW_PAST_MS = 24 * 60 * 60 * 1000; // 24 hours
export const FOLLOW_UP_WINDOW_FUTURE_MS = 15 * 60 * 1000; // 15 minutes
export const SITE_VISIT_WINDOW_FUTURE_MS = 60 * 60 * 1000; // 60 minutes
export const COACHING_DUE_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

export function buildFollowUpDedupeKey(followUpId: string, dueAt: Date): string {
  return `FOLLOW_UP_DUE:${followUpId}:${dueAt.toISOString()}`;
}

export function buildSiteVisitDedupeKey(visitId: string, scheduledAt: Date): string {
  return `SITE_VISIT_UPCOMING:${visitId}:${scheduledAt.toISOString()}`;
}

export function buildCoachingDueDedupeKey(itemId: string): string {
  return `coaching-due:${itemId}`;
}

export function formatCairoTime(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour}:${minute}`;
}

export function getFollowUpWindow(now: Date): { gt: Date; lte: Date } {
  return {
    gt: new Date(now.getTime() - FOLLOW_UP_WINDOW_PAST_MS),
    lte: new Date(now.getTime() + FOLLOW_UP_WINDOW_FUTURE_MS),
  };
}

export function isFollowUpInWindow(dueAt: Date, now: Date): boolean {
  const time = dueAt.getTime();
  const lower = now.getTime() - FOLLOW_UP_WINDOW_PAST_MS;
  const upper = now.getTime() + FOLLOW_UP_WINDOW_FUTURE_MS;
  return time > lower && time <= upper;
}

export function getSiteVisitWindow(now: Date): { gt: Date; lte: Date } {
  return {
    gt: now,
    lte: new Date(now.getTime() + SITE_VISIT_WINDOW_FUTURE_MS),
  };
}

export function isSiteVisitInWindow(scheduledAt: Date, now: Date): boolean {
  const time = scheduledAt.getTime();
  const lower = now.getTime();
  const upper = now.getTime() + SITE_VISIT_WINDOW_FUTURE_MS;
  return time > lower && time <= upper;
}

export function getCoachingDueWindow(now: Date): { gte: Date; lte: Date } {
  return {
    gte: new Date(now.getTime() - COACHING_DUE_WINDOW_MS),
    lte: new Date(now.getTime() + COACHING_DUE_WINDOW_MS),
  };
}

export function isCoachingDueInWindow(dueAt: Date, now: Date): boolean {
  const time = dueAt.getTime();
  const lower = now.getTime() - COACHING_DUE_WINDOW_MS;
  const upper = now.getTime() + COACHING_DUE_WINDOW_MS;
  return time >= lower && time <= upper;
}
