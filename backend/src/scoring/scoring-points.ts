import { M1_INTENTS, M1Intent } from '../m1/m1.types';

// These two follow their own rule in score-lead.ts, so they have no points to edit
const RULE_INTENTS = [
  'opt_out',
  'wrong_number_or_invalid',
] as const satisfies readonly M1Intent[];

export type PointsIntent = Exclude<M1Intent, (typeof RULE_INTENTS)[number]>;

export const POINTS_INTENTS = M1_INTENTS.filter(
  (intent): intent is PointsIntent =>
    !(RULE_INTENTS as readonly M1Intent[]).includes(intent),
);

export const DETAIL_GROUPS = [
  'budget',
  'place',
  'propertyType',
  'size',
] as const;

export type DetailGroup = (typeof DETAIL_GROUPS)[number];

export interface ScoringPoints {
  /** Positive points fade with time, negative points stay. */
  intents: Record<PointsIntent, number>;
  details: Record<DetailGroup, number>;
  /** The most a lead can get from all details together. */
  detailsMax: number;
  fastReply: number;
}

export const POINTS_LIMIT = 50;

/** The starting points (Chapter 4, Tables 4.4 and 4.5, plus broker_complaint), used until a team saves its own. */
export const THESIS_POINTS: ScoringPoints = {
  intents: {
    viewing_request: 30,
    buying_readiness: 30,
    call_or_meeting_request: 20,
    negotiation: 15,
    price_inquiry: 10,
    availability: 10,
    financing: 10,
    unit_details_inquiry: 10,
    property_search: 10,
    location_question: 5,
    developer_or_roi_inquiry: 5,
    follow_up: 5,
    price_objection: -5,
    decision_maker_blocker: -5,
    product_or_location_mismatch: -10,
    passive_brush_off: -10,
    meeting_cancellation: -10,
    broker_complaint: -10,
    timeline_postponement: -15,
    not_interested: -30,
    other: 0,
    sell_or_trade_in: 0,
    listing_forward: 0,
  },
  details: { budget: 10, place: 5, propertyType: 5, size: 5 },
  detailsMax: 20,
  fastReply: 10,
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkNumbers(
  value: unknown,
  path: string,
  keys: readonly string[],
  min: number,
): string[] {
  if (!isObject(value)) {
    return [`${path} must be an object`];
  }
  const problems = Object.keys(value)
    .filter((key) => !keys.includes(key))
    .map((key) => `${path}.${key} is not known`);
  for (const key of keys) {
    const points = value[key];
    if (
      !Number.isInteger(points) ||
      (points as number) < min ||
      (points as number) > POINTS_LIMIT
    ) {
      problems.push(
        `${path}.${key} must be a whole number from ${min} to ${POINTS_LIMIT}`,
      );
    }
  }
  return problems;
}

/** Returns every problem in a points table. An empty list means that it is a valid ScoringPoints. */
export function findPointsProblems(value: unknown): string[] {
  if (!isObject(value)) {
    return ['points must be an object'];
  }
  const { intents, details, ...single } = value;
  return [
    ...checkNumbers(intents, 'intents', POINTS_INTENTS, -POINTS_LIMIT),
    ...checkNumbers(details, 'details', DETAIL_GROUPS, 0),
    ...checkNumbers(single, 'points', ['detailsMax', 'fastReply'], 0),
  ];
}
