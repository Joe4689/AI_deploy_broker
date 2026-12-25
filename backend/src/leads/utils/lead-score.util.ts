import { Prisma } from '@prisma/client';
import {
  bucketOf,
  Contribution,
  HOT_FROM,
  LeadBucket,
  WARM_FROM,
} from '../../scoring/score-lead';
import { LeadScoringDto } from '../dto/lead-scoring.dto';

const MAX_REASONS = 3;
// Anything smaller has faded to nothing, and would read as "+0"
const MIN_REASON_POINTS = 0.5;

export const CURRENT_SCORE_SELECT = {
  state: true,
  score: true,
  contributions: true,
  rulesVersion: true,
  scoredAt: true,
  rules: { select: { version: true } },
} satisfies Prisma.LeadScoreSelect;

export type CurrentScore = Prisma.LeadScoreGetPayload<{
  select: typeof CURRENT_SCORE_SELECT;
}>;

export function toLeadScoringDto(current: CurrentScore): LeadScoringDto {
  const contributions = current.contributions as unknown as Contribution[];
  // Without a normal score there is one reason at most, and it carries no points
  const reasons =
    current.state === 'SCORED'
      ? contributions.filter(
          ({ points }) => Math.abs(points) >= MIN_REASON_POINTS,
        )
      : contributions;
  return {
    state: current.state,
    score: current.score,
    bucket: current.score === null ? null : bucketOf(current.score),
    reasons: reasons.slice(0, MAX_REASONS).map((reason) => ({
      ...reason,
      points: Math.round(reason.points * 10) / 10,
    })),
    rulesVersion: current.rulesVersion,
    pointsVersion: current.rules?.version ?? 0,
    scoredAt: current.scoredAt,
  };
}

/** Matches leads.score, which mirrors the current score. */
export function buildBucketFilter(
  bucket: LeadBucket,
): Prisma.FloatNullableFilter {
  switch (bucket) {
    case 'HOT':
      return { gte: HOT_FROM };
    case 'WARM':
      return { gte: WARM_FROM, lt: HOT_FROM };
    case 'COLD':
      return { lt: WARM_FROM };
  }
}
