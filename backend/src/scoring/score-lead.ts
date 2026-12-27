import { LeadScoreState } from '@prisma/client';
import { M1Intent, M1SlotName } from '../m1/m1.types';
import {
  DETAIL_GROUPS,
  DetailGroup,
  PointsIntent,
  ScoringPoints,
} from './scoring-points';

// Raise this when a rule in this file changes. Stored scores keep the version that made them
export const RULES_VERSION = 'm2-policy-1.1.0';

const BASE_SCORE = 40;
const HOUR_MS = 3_600_000;
const INTEREST_HALF_LIFE_HOURS = 48;
const FAST_REPLY_WITHIN_HOURS = 2;
const FAST_REPLY_LASTS_HOURS = 48;
/** The most that all agent notes together can add or take away. */
export const NOTES_LIMIT = 20;
/** A client who postponed scores at most this, until they show interest again. */
const POSTPONED_MAX = 35;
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

/** A note that an agent tagged. Its points come from an intent, or from the tag itself. */
export interface TaggedNote {
  activityId: string;
  at: Date;
  /** A ready-made tag's code, or the id of a tag of the team. */
  tagKey: string;
  intent: PointsIntent | null;
  points: number | null;
  /** The name of a team's own tag, or null for a ready-made one. */
  tagName: string | null;
  by: string;
}

export interface ScoreInput {
  clientMessages: readonly ClientMessage[];
  notes: readonly TaggedNote[];
  /** The broker's last WhatsApp message before the client's latest one. */
  brokerMessageBeforeLatest: Date | null;
  points: ScoringPoints;
  now: Date;
}

export type ContributionCode =
  | M1Intent
  | `detail_${DetailGroup}`
  | 'fast_reply'
  | 'note'
  | 'notes_limit'
  | 'postponed_limit';

export interface Contribution {
  code: ContributionCode;
  points: number;
  at?: string;
  activityId?: string;
  /** Only for "note": the tag, and who wrote it. */
  tagKey?: string;
  tagName?: string | null;
  by?: string;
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
  const lastMentions = findLastMentions(clientMessages);
  const intents = intentContributions(lastMentions, points, now);
  const notes = noteContributions(input, intents);
  if (clientMessages.length === 0 && notes.length === 0) {
    return {
      state: LeadScoreState.NO_MESSAGES,
      score: null,
      contributions: [],
    };
  }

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

  const optOut = holds('opt_out');
  if (optOut) {
    return {
      state: LeadScoreState.DO_NOT_CONTACT,
      score: 0,
      contributions: [contribution('opt_out', 0, optOut)],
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
  if (
    notes.length === 0 &&
    clientMessages.every((message) => message.intents === null)
  ) {
    return {
      state: LeadScoreState.NEEDS_REVIEW,
      score: null,
      contributions: [],
    };
  }

  const contributions = [
    ...intents,
    ...detailContributions(clientMessages, points),
    ...fastReplyContribution(input),
    ...notes,
  ];
  const total = Math.min(100, Math.max(0, BASE_SCORE + sumOf(contributions)));
  const postponed = holds('timeline_postponement');
  // An agent can hear by phone that the client is back
  const isBack = input.notes.some(
    ({ intent, at }) =>
      postponed && intent && INTEREST_INTENTS.has(intent) && at > postponed.at,
  );
  const score = postponed && !isBack ? Math.min(total, POSTPONED_MAX) : total;
  if (postponed && score < total) {
    contributions.push(
      contribution('postponed_limit', score - total, postponed),
    );
  }
  return {
    state: LeadScoreState.SCORED,
    score: Math.round(score),
    contributions: contributions
      .filter((item) => item.points !== 0)
      .sort((a, b) => Math.abs(b.points) - Math.abs(a.points)),
  };
}

const sumOf = (contributions: readonly Contribution[]) =>
  contributions.reduce((sum, item) => sum + item.points, 0);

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
    return contribution(intent, fade(full, mention.at, now), mention);
  });
}

/** Interest halves every 48 hours. Rejections stay. */
function fade(points: number, since: Date, now: Date): number {
  return points > 0
    ? points * 0.5 ** (hoursBetween(since, now) / INTEREST_HALF_LIFE_HOURS)
    : points;
}

/**
 * What the agents' tagged notes add. A tag counts once per lead, at its latest note. An intent counts
 * once too: when the chat already gave its points, a note only adds what is missing.
 */
function noteContributions(
  { notes, points, now }: ScoreInput,
  fromChat: readonly Contribution[],
): Contribution[] {
  const byMeaning = new Map<string, Contribution>();
  for (const note of [...notes].sort((a, b) => +a.at - +b.at)) {
    const full = note.points ?? (note.intent ? points.intents[note.intent] : 0);
    const alreadyGiven = note.intent
      ? sumOf(fromChat.filter(({ code }) => code === note.intent))
      : 0;
    const given = fade(full ?? 0, note.at, now);
    const missing =
      given > 0
        ? Math.max(0, given - Math.max(0, alreadyGiven))
        : Math.min(0, given - Math.min(0, alreadyGiven));
    byMeaning.set(note.intent ?? note.tagKey, {
      ...contribution('note', missing, note),
      tagKey: note.tagKey,
      tagName: note.tagName,
      by: note.by,
    });
  }
  const counted = [...byMeaning.values()].filter((item) => item.points !== 0);
  const total = sumOf(counted);
  const over = Math.min(NOTES_LIMIT, Math.max(-NOTES_LIMIT, total)) - total;
  return over === 0
    ? counted
    : [...counted, { code: 'notes_limit', points: over }];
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
  if (clientMessages.length === 0) {
    return [];
  }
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
