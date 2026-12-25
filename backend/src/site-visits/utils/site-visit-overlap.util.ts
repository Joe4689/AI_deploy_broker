export interface SiteVisitTimeInterval {
  scheduledAt: Date;
  durationMinutes: number;
}

/**
 * Pure function determining whether two site visit time intervals overlap.
 * Intervals are treated as half-open: [scheduledAt, scheduledAt + durationMinutes).
 * Two intervals overlap if and only if: start1 < end2 AND end1 > start2.
 */
export function isSiteVisitOverlapping(
  v1: SiteVisitTimeInterval,
  v2: SiteVisitTimeInterval,
): boolean {
  const start1 = v1.scheduledAt.getTime();
  const end1 = start1 + v1.durationMinutes * 60 * 1000;
  const start2 = v2.scheduledAt.getTime();
  const end2 = start2 + v2.durationMinutes * 60 * 1000;

  return start1 < end2 && end1 > start2;
}
