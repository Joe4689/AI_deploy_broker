export type BrokerFact =
  | { kind: 'deals_in_area'; count: number }
  | { kind: 'first_reply'; minutes: number }
  | { kind: 'knows_area'; count: number }
  | { kind: 'load'; active: number; capacity: number };

const MIN_FIT = 0.4;
const MAX_FIT = 0.95;

/**
 * Computes candidate suitability score in [0.4, 0.95] for lead reassignment.
 */
export function brokerFit(input: {
  dealsInArea: number;
  firstReplyMin: number;
  overCapacity: boolean;
}): number {
  const raw =
    0.7 +
    0.05 * Math.min(input.dealsInArea, 3) -
    0.006 * input.firstReplyMin -
    (input.overCapacity ? 0.12 : 0);

  const clamped = Math.min(MAX_FIT, Math.max(MIN_FIT, raw));
  return Math.round(clamped * 10_000) / 10_000;
}

/**
 * Builds explanation chips for a suggested broker per spec §6:
 * - `deals_in_area` when dealsInArea >= 2
 * - always `first_reply`
 * - `knows_area` when dealsInArea === 1, else `load` when not over capacity
 */
export function brokerFacts(input: {
  dealsInArea: number;
  firstReplyMin: number;
  active: number;
  capacity: number;
  overCapacity: boolean;
}): BrokerFact[] {
  const facts: BrokerFact[] = [];

  if (input.dealsInArea >= 2) {
    facts.push({ kind: 'deals_in_area', count: input.dealsInArea });
  }

  facts.push({
    kind: 'first_reply',
    minutes: Math.round(input.firstReplyMin),
  });

  if (input.dealsInArea === 1) {
    facts.push({ kind: 'knows_area', count: 1 });
  } else if (!input.overCapacity) {
    facts.push({
      kind: 'load',
      active: input.active,
      capacity: input.capacity,
    });
  }

  return facts;
}
