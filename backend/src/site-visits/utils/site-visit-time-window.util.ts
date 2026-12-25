/**
 * Pure helper determining whether the site visit has reached its completion / no-show window.
 * Rule: May be called only once scheduledAt <= now + 30 minutes.
 */
export function isSiteVisitTimeWindowReached(
  scheduledAt: Date,
  now: Date = new Date(),
): boolean {
  return scheduledAt.getTime() <= now.getTime() + 30 * 60 * 1000;
}
