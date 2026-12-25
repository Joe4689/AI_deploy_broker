import { LeadScoreState } from '@prisma/client';
import { M1Intent, M1SlotName } from '../m1/m1.types';
import { DETAIL_GROUPS, DetailGroup, ScoringPoints } from './scoring-points';

// Raise this when a rule in this file changes. Stored scores keep the version that made them
export const RULES_VERSION = 'm2-policy-1.0.0';

const BASE_SCORE = 50;
const HOUR_MS = 3_600_000;
const INTEREST_HALF_LIFE_HOURS = 48;
const FAST_REPLY_WITHIN_HOURS = 2;
const FAST_REPLY_LASTS_HOURS = 48;
export const HOT_FROM = 70;
export const WARM_FROM = 40;

const DETAIL_SLOTS: Record<DetailGroup, readonly M1SlotName[]> = {
  budget: ['total_price', 'down_payment', 'monthly_installment'],
  place: ['location', 'project'],
  propertyType: ['property_type'],
  size: ['bedrooms', 'area_m2'],
};

// A later message with one of these lifts "do not contact" and "wrong number"
const INTEREST_INTENTS: ReadonlySet<M1Intent> = new Set<M1Intent>([
  'viewing_request',
  'buying_readiness',
  'call_or_meeting_request',
  'negotiation',
  'price_inquiry',
  'availability',
  'financing',
  'unit_details_inquiry',
  'property_search',
  'location_question',
  'developer_or_roi_inquiry',
  'follow_up',
]);

export type LeadBucket = 'HOT' | 'WARM' | 'COLD';

/** One client message. `intents` is null when nobody could read it with confidence. */
export interface ClientMessage {
  activityId: string;
  at: Date;
  intents: readonly M1Intent[] | null;
  slots: readonly M1SlotName[];
}

export interface ScoreInput {
  clientMessages: readonly ClientMessage[];
  /** The broker's last WhatsApp message before the client's latest one. */
  brokerMessageBeforeLatest: Date | null;
  points: ScoringPoints;
  now: Date;
}

export type ContributionCode =
  M1Intent | `detail_${DetailGroup}` | 'fast_reply';

export interface Contribution {
  code: ContributionCode;
  points: number;
  at?: string;
  activityId?: string;
}

export interface ScoreResult {
  state: LeadScoreState;
  score: number | null;
  /** Everything that moved the score, largest first. */
  contributions: Contribution[];
}

interface Mention {
  at: Date;
  activityId: string;
}

export function bucketOf(score: number): LeadBucket {
  if (score >= HOT_FROM) return 'HOT';
  return score >= WARM_FROM ? 'WARM' : 'COLD';
}

/** Scores one lead from its stored readings. See section 4 of docs/scoring/plan.md. */
export function scoreLead(input: ScoreInput): ScoreResult {
  const { clientMessages, points, now } = input;
  if (clientMessages.length === 0) {
    return {
      state: LeadScoreState.NO_MESSAGES,
      score: null,
      contributions: [],
    };
  }

  const lastMentions = findLastMentions(clientMessages);
  const lastInterest = Math.max(
    ...[...lastMentions]
      .filter(([intent]) => INTEREST_INTENTS.has(intent))
      .map(([, mention]) => mention.at.getTime()),
    -Infinity,
  );
  const holds = (intent: M1Intent): Mention | null => {
    const mention = lastMentions.get(intent);
    return mention && mention.at.getTime() >= lastInterest ? mention : null;
  };

  const optOut = holds('opt_out_or_complaint');
  if (optOut) {
    return {
      state: LeadScoreState.DO_NOT_CONTACT,
      score: 0,
      contributions: [contribution('opt_out_or_complaint', 0, optOut)],
    };
  }
  const wrongNumber = holds('wrong_number_or_invalid');
  if (wrongNumber) {
    return {
      state: LeadScoreState.NEEDS_REVIEW,
      score: null,
      contributions: [contribution('wrong_number_or_invalid', 0, wrongNumber)],
    };
  }
  if (clientMessages.every((message) => message.intents === null)) {
    return {
      state: LeadScoreState.NEEDS_REVIEW,
      score: null,
      contributions: [],
    };
  }

  const contributions = [
    ...intentContributions(lastMentions, points, now),
    ...detailContributions(clientMessages, points),
    ...fastReplyContribution(input),
  ]
    .filter((item) => item.points !== 0)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));

  const total = contributions.reduce(
    (sum, item) => sum + item.points,
    BASE_SCORE,
  );
  return {
    state: LeadScoreState.SCORED,
    score: Math.round(Math.min(100, Math.max(0, total))),
    contributions,
  };
}

/** Each intent counts once, at its latest mention. */
function findLastMentions(
  messages: readonly ClientMessage[],
): Map<M1Intent, Mention> {
  const mentions = new Map<M1Intent, Mention>();
  for (const { intents, at, activityId } of messages) {
    for (const intent of intents ?? []) {
      const known = mentions.get(intent);
      if (!known || at > known.at) {
        mentions.set(intent, { at, activityId });
      }
    }
  }
  return mentions;
}

function intentContributions(
  mentions: ReadonlyMap<M1Intent, Mention>,
  points: ScoringPoints,
  now: Date,
): Contribution[] {
  return [...mentions].map(([intent, mention]) => {
    const full =
      (points.intents as Partial<Record<M1Intent, number>>)[intent] ?? 0;
    const faded =
      0.5 ** (hoursBetween(mention.at, now) / INTEREST_HALF_LIFE_HOURS);
    return contribution(intent, full > 0 ? full * faded : full, mention);
  });
}

function detailContributions(
  messages: readonly ClientMessage[],
  points: ScoringPoints,
): Contribution[] {
  const known = new Set(
    messages.flatMap(({ intents, slots }) => (intents ? slots : [])),
  );
  let left = points.detailsMax;
  return DETAIL_GROUPS.filter((group) =>
    DETAIL_SLOTS[group].some((slot) => known.has(slot)),
  )
    .sort((a, b) => points.details[b] - points.details[a])
    .map((group) => {
      const given = Math.min(points.details[group], left);
      left -= given;
      return { code: `detail_${group}`, points: given };
    });
}

function fastReplyContribution({
  clientMessages,
  brokerMessageBeforeLatest,
  points,
  now,
}: ScoreInput): Contribution[] {
  const latest = clientMessages.reduce((a, b) => (b.at > a.at ? b : a));
  if (
    !brokerMessageBeforeLatest ||
    hoursBetween(brokerMessageBeforeLatest, latest.at) >
      FAST_REPLY_WITHIN_HOURS ||
    hoursBetween(latest.at, now) >= FAST_REPLY_LASTS_HOURS
  ) {
    return [];
  }
  return [contribution('fast_reply', points.fastReply, latest)];
}

function contribution(
  code: ContributionCode,
  points: number,
  { at, activityId }: Mention,
): Contribution {
  return { code, points, at: at.toISOString(), activityId };
}

/** Never negative: a message can be logged up to 2 minutes ahead of the server's clock. */
function hoursBetween(from: Date, to: Date): number {
  return Math.max(0, to.getTime() - from.getTime()) / HOUR_MS;
}
