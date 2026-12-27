import { NoteTagStatus } from '@prisma/client';
import type { M1Intent } from '../m1/m1.types';
import { NOTES_LIMIT } from './score-lead';
import { POINTS_INTENTS, PointsIntent, ScoringPoints } from './scoring-points';

/** Tags every team has. Each stands for an intent, so the team's own points table applies to it. */
export const READY_TAGS = {
  READY_TO_RESERVE: 'buying_readiness',
  WANTS_A_VISIT: 'viewing_request',
  MADE_AN_OFFER: 'negotiation',
  MUST_ASK_FAMILY: 'decision_maker_blocker',
  DISLIKED_UNIT: 'product_or_location_mismatch',
  POSTPONED: 'timeline_postponement',
  BOUGHT_ELSEWHERE: 'not_interested',
} as const satisfies Record<string, PointsIntent>;

export type ReadyTag = keyof typeof READY_TAGS;

export const READY_TAG_CODES = Object.keys(READY_TAGS) as ReadyTag[];

export const TAG_NAME_MAX = 40;
export const TAG_DESCRIPTION_MAX = 200;
const SIMILAR_FROM = 0.6;

export function isPointsIntent(
  intent: M1Intent | string | null,
): intent is PointsIntent {
  return (POINTS_INTENTS as readonly (string | null)[]).includes(intent);
}

export interface TagSource {
  intent: string | null;
  points: number | null;
  status: NoteTagStatus;
}

/** What a tag adds to a new note, inside the limit for notes. Nothing until it is approved, or after it is removed. */
export function pointsOfTag(tag: TagSource, table: ScoringPoints): number {
  if (tag.status !== NoteTagStatus.ACTIVE) {
    return 0;
  }
  return tag.points ?? pointsOfIntent(tag.intent, table);
}

export function pointsOfIntent(
  intent: string | null,
  table: ScoringPoints,
): number {
  const points = isPointsIntent(intent) ? table.intents[intent] : 0;
  return Math.min(NOTES_LIMIT, Math.max(-NOTES_LIMIT, points));
}

/** The names that say nearly the same, closest first: "Waiting for bonus" and "waiting for his bonus". */
export function findSimilar<T extends { name: string }>(
  name: string,
  tags: readonly T[],
): T[] {
  return tags
    .map((tag) => ({ tag, likeness: likeness(name, tag.name) }))
    .filter((item) => item.likeness >= SIMILAR_FROM)
    .sort((a, b) => b.likeness - a.likeness)
    .map(({ tag }) => tag);
}

/** The share of letter pairs that two names have in common, from 0 to 1. */
function likeness(first: string, second: string): number {
  const [a, b] = [pairsOf(first), pairsOf(second)];
  const total = a.length + b.length;
  const shared = a.filter((pair) => {
    const at = b.indexOf(pair);
    if (at >= 0) {
      b.splice(at, 1);
    }
    return at >= 0;
  }).length;
  return total === 0 ? 0 : (2 * shared) / total;
}

function pairsOf(name: string): string[] {
  const letters = name
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return Array.from({ length: Math.max(0, letters.length - 1) }, (_, index) =>
    letters.slice(index, index + 2),
  );
}
