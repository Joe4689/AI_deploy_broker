import { MessageAnalysisStatus } from '@prisma/client';

export const M1_CONTEXT_LIMIT = 8;
export const M1_MAX_ATTEMPTS = 3;
export const M1_RETRY_AGE_MS = 60_000;
// A claimed attempt untouched this long is abandoned (well past the 30 s max timeout)
export const M1_STALE_CLAIM_MS = 5 * 60_000;
export const SUGGESTION_CONFIDENCE_FLOOR = 0.8;
export const MIN_BUDGET_SUGGESTION_EGP = 100_000;

export const AI_SUGGESTION_FIELDS = [
  'propertyType',
  'preferredAreas',
  'budgetMax',
] as const;

export type AiSuggestionField = (typeof AI_SUGGESTION_FIELDS)[number];

// Same list as ml/m1-fastapi/app/schemas.py. Stored readings use these names: add, never rename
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
  'opt_out_or_complaint',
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
] as const;

export type M1SlotName = (typeof M1_SLOT_NAMES)[number];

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
  max: number;
}

export interface M1Slot {
  name: M1SlotName;
  raw: string;
  clean: string | number | boolean | M1Range | null;
  unit: string | null;
  confidence: number;
  source: string;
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

export type M1TransportErrorReason = 'transport' | 'timeout' | 'http_5xx';
export type M1RejectedErrorReason = 'http_4xx' | 'invalid_response';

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
