import { MessageAnalysisStatus } from '@prisma/client';

export const M1_CONTEXT_LIMIT = 8;
export const M1_MAX_ATTEMPTS = 3;
// A claimed attempt untouched this long is abandoned (well past the 30 s max timeout)
export const M1_STALE_CLAIM_MS = 5 * 60_000;
// Below this a value is not trusted, such as a price of 5 thousand. From 0.6 to 0.8 the broker sees it as
// a value to check
export const SUGGESTION_CONFIDENCE_FLOOR = 0.6;
export const MIN_BUDGET_SUGGESTION_EGP = 100_000;

export const AI_SUGGESTION_FIELDS = [
  'propertyType',
  'preferredAreas',
  'budgetMax',
] as const;

export type AiSuggestionField = (typeof AI_SUGGESTION_FIELDS)[number];

// Same list as ml/m1-fastapi/app/schemas.py. Stored readings use these names, so a new name for an old
// intent needs a migration, like 20261227010000_note_tags_and_complaints
export const M1_INTENTS = [
  'price_inquiry',
  'availability',
  'viewing_request',
  'property_search',
  'negotiation',
  'financing',
  'location_question',
  'follow_up',
  'unit_details_inquiry',
  'developer_or_roi_inquiry',
  'call_or_meeting_request',
  'buying_readiness',
  'price_objection',
  'product_or_location_mismatch',
  'decision_maker_blocker',
  'meeting_cancellation',
  'timeline_postponement',
  'passive_brush_off',
  'not_interested',
  'opt_out',
  'broker_complaint',
  'wrong_number_or_invalid',
  'sell_or_trade_in',
  'listing_forward',
  'other',
] as const;

export type M1Intent = (typeof M1_INTENTS)[number];

export const M1_SLOT_NAMES = [
  'location',
  'project',
  'property_type',
  'total_price',
  'down_payment',
  'monthly_installment',
  'bedrooms',
  'area_m2',
  'currency',
  'finishing',
  'payment_type',
  'delivery_date',
  'meeting_datetime',
  'features',
  'floor',
  'levels',
  'bathrooms',
  'plan_years',
  'purpose',
  'outdoor_area_m2',
  'price_per_m2',
  'resale_over',
  'excluded',
] as const;

export type M1SlotName = (typeof M1_SLOT_NAMES)[number];

/** How often a "monthly_installment" is paid, when the client says it. */
export const M1_PERIODS = [
  'monthly',
  'quarterly',
  'semi_annual',
  'yearly',
] as const;

export type M1Period = (typeof M1_PERIODS)[number];

/** In the client's words, from what they imply, or worked out from their words by a rule. */
export const M1_EXTRACTION_KINDS = [
  'explicit',
  'inferred',
  'calculated',
] as const;

export type M1ExtractionKind = (typeof M1_EXTRACTION_KINDS)[number];

/** Why a value is not the client's own words. */
export const M1_REASONS = [
  'shorthand',
  'implied_wish',
  'location_of_project',
  'relative_date',
  'months_to_years',
] as const;

export type M1Reason = (typeof M1_REASONS)[number];

export interface M1ContextMessage {
  role: 'client' | 'broker';
  text: string;
}

export interface M1AnalyzeRequest {
  conversation_id: string;
  message_id: string;
  sender: 'client';
  text: string;
  context: M1ContextMessage[];
  // Names M1 removes before any model reads the text
  redact_terms: string[];
  timestamp: string;
}

export interface M1Range {
  min: number;
  /** null in "4+ bedrooms". */
  max: number | null;
}

export interface M1Slot {
  name: M1SlotName;
  raw: string;
  clean: string | number | boolean | M1Range | null;
  unit: string | null;
  // Missing in readings from before 2026-12-25, and in every other slot
  period?: M1Period;
  /** What an "excluded" slot refuses, such as "location". */
  kind?: M1SlotName;
  // Missing in readings from before 2026-12-27, which were all explicit
  extraction_kind?: M1ExtractionKind;
  reason?: M1Reason;
  confidence: number;
  source: string;
}

export interface M1TagMatch {
  intent: M1Intent | null;
  sure: boolean;
}

export interface M1AnalysisResult {
  intents: M1Intent[];
  intent_scores: Partial<Record<M1Intent, number>>;
  slots: M1Slot[];
  abstained: boolean;
  abstain_reason: string | null;
  warnings: string[];
  intent_provider: string;
  intent_provider_version: string;
  calibration_version: string;
  model_version: string;
  normalizer_version: string;
  trace_id: string;
}

export interface AiAnalysisSummary {
  id: string;
  status: MessageAnalysisStatus;
  needsReview: boolean;
}

export type M1TransportErrorReason = 'timeout' | 'http_5xx';
export type M1RejectedErrorReason = 'http_4xx' | 'invalid_response';

/** M1 or its model provider is down for every message, so this is not the message's fault. */
export class M1UnavailableError extends Error {
  constructor(public readonly code: string) {
    super(`M1 unavailable: ${code}`);
    this.name = 'M1UnavailableError';
  }

  /** Trying again cannot help until someone changes a setting, a key or a credit limit. */
  get needsFixing(): boolean {
    return M1_CODES_TO_FIX.has(this.code);
  }
}

const M1_CODES_TO_FIX: ReadonlySet<string> = new Set([
  'm1_token_rejected',
  'provider_key_rejected',
  'provider_out_of_credit',
  'provider_rejected_request',
]);

/** This message got no answer. It counts as one of its attempts. */
export class M1TransportError extends Error {
  constructor(
    public readonly reason: M1TransportErrorReason,
    message?: string,
  ) {
    super(message ?? `M1 transport error: ${reason}`);
    this.name = 'M1TransportError';
  }
}

export class M1RejectedError extends Error {
  constructor(
    public readonly reason: M1RejectedErrorReason,
    message?: string,
  ) {
    super(message ?? `M1 rejected request: ${reason}`);
    this.name = 'M1RejectedError';
  }
}
