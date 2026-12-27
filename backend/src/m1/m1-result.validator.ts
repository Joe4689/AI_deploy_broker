import {
  M1_EXTRACTION_KINDS,
  M1_INTENTS,
  M1_PERIODS,
  M1_REASONS,
  M1_SLOT_NAMES,
  M1AnalysisResult,
  M1ExtractionKind,
  M1Intent,
  M1Period,
  M1Range,
  M1Reason,
  M1RejectedError,
  M1Slot,
  M1SlotName,
  M1TagMatch,
} from './m1.types';

const INTENT_SET = new Set<string>(M1_INTENTS);
const SLOT_NAME_SET = new Set<string>(M1_SLOT_NAMES);
/** Fields that only some slots have, and the words each can hold. */
const OPTIONAL_WORDS = {
  period: new Set<unknown>(M1_PERIODS),
  kind: SLOT_NAME_SET as ReadonlySet<unknown>,
  extraction_kind: new Set<unknown>(M1_EXTRACTION_KINDS),
  reason: new Set<unknown>(M1_REASONS),
} as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isUnitProbability(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
  );
}

/** A range has a lowest and a highest number, in that order. The highest is null in "4+". */
export function isM1Range(value: unknown): value is M1Range {
  return (
    isPlainObject(value) &&
    Object.keys(value).length === 2 &&
    Number.isFinite(value.min) &&
    (value.max === null ||
      (Number.isFinite(value.max) &&
        (value.min as number) <= (value.max as number)))
  );
}

function isValidSlotCleanValue(value: unknown): value is M1Slot['clean'] {
  if (value === null) return true;
  if (typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  return isM1Range(value);
}

function rejectInvalid(detail: string): never {
  throw new M1RejectedError(
    'invalid_response',
    `Invalid M1 response: ${detail}`,
  );
}

function validateSlot(rawSlot: unknown, index: number): M1Slot {
  if (!isPlainObject(rawSlot)) {
    rejectInvalid(`slots[${index}] must be an object`);
  }
  if (typeof rawSlot.name !== 'string' || !SLOT_NAME_SET.has(rawSlot.name)) {
    rejectInvalid(`slots[${index}].name is invalid`);
  }
  if (typeof rawSlot.raw !== 'string') {
    rejectInvalid(`slots[${index}].raw must be a string`);
  }
  if (!('clean' in rawSlot) || !isValidSlotCleanValue(rawSlot.clean)) {
    rejectInvalid(
      `slots[${index}].clean must be a scalar JSON value or a range`,
    );
  }
  if (rawSlot.unit !== null && typeof rawSlot.unit !== 'string') {
    rejectInvalid(`slots[${index}].unit must be a string or null`);
  }
  const optional: Record<string, unknown> = {};
  for (const [field, words] of Object.entries(OPTIONAL_WORDS)) {
    const value = rawSlot[field] ?? null;
    if (value !== null && !words.has(value)) {
      rejectInvalid(`slots[${index}].${field} is invalid`);
    }
    if (value !== null) {
      optional[field] = value;
    }
  }
  if (!isUnitProbability(rawSlot.confidence)) {
    rejectInvalid(`slots[${index}].confidence must be finite in [0, 1]`);
  }
  if (!isNonEmptyString(rawSlot.source)) {
    rejectInvalid(`slots[${index}].source must be a non-empty string`);
  }

  return {
    name: rawSlot.name as M1SlotName,
    raw: rawSlot.raw,
    clean: rawSlot.clean,
    unit: rawSlot.unit,
    ...(optional as {
      period?: M1Period;
      kind?: M1SlotName;
      extraction_kind?: M1ExtractionKind;
      reason?: M1Reason;
    }),
    confidence: rawSlot.confidence,
    source: rawSlot.source,
  };
}

/** Checks the answer of `/v1/match-tag`. */
export function validateTagMatch(body: unknown): M1TagMatch {
  if (
    !isPlainObject(body) ||
    typeof body.sure !== 'boolean' ||
    (body.intent !== null &&
      (typeof body.intent !== 'string' || !INTENT_SET.has(body.intent)))
  ) {
    rejectInvalid('not a tag match');
  }
  return { intent: body.intent as M1Intent | null, sure: body.sure };
}

/**
 * Strictly validates an M1 `/v1/analyze` JSON payload against the Feature 1 contract.
 * Never repairs malformed values; throws `M1RejectedError('invalid_response')` on any mismatch.
 */
export function validateM1Result(body: unknown): M1AnalysisResult {
  if (!isPlainObject(body)) {
    rejectInvalid('body must be a JSON object');
  }

  if (!Array.isArray(body.intents)) {
    rejectInvalid('intents must be an array');
  }
  const intents: M1Intent[] = [];
  for (const intent of body.intents) {
    if (typeof intent !== 'string' || !INTENT_SET.has(intent)) {
      rejectInvalid('intents contains an unknown value');
    }
    intents.push(intent as M1Intent);
  }

  if (!isPlainObject(body.intent_scores)) {
    rejectInvalid('intent_scores must be an object');
  }
  const intentScores: Partial<Record<M1Intent, number>> = {};
  for (const [key, score] of Object.entries(body.intent_scores)) {
    if (!INTENT_SET.has(key)) {
      rejectInvalid(`intent_scores contains unknown intent "${key}"`);
    }
    if (!isUnitProbability(score)) {
      rejectInvalid(`intent_scores["${key}"] must be finite in [0, 1]`);
    }
    intentScores[key as M1Intent] = score;
  }

  if (!Array.isArray(body.slots)) {
    rejectInvalid('slots must be an array');
  }
  const slots = body.slots.map((slot, index) => validateSlot(slot, index));

  if (typeof body.abstained !== 'boolean') {
    rejectInvalid('abstained must be a boolean');
  }
  if (
    !('abstain_reason' in body) ||
    (body.abstain_reason !== null && typeof body.abstain_reason !== 'string')
  ) {
    rejectInvalid('abstain_reason must be a string or null');
  }

  if (
    !Array.isArray(body.warnings) ||
    !body.warnings.every((w) => typeof w === 'string')
  ) {
    rejectInvalid('warnings must be an array of strings');
  }

  const requiredStrings = [
    'intent_provider',
    'intent_provider_version',
    'calibration_version',
    'model_version',
    'normalizer_version',
    'trace_id',
  ] as const;

  for (const field of requiredStrings) {
    if (!isNonEmptyString(body[field])) {
      rejectInvalid(`${field} must be a non-empty string`);
    }
  }

  return {
    intents,
    intent_scores: intentScores,
    slots,
    abstained: body.abstained,
    abstain_reason: body.abstain_reason,
    warnings: body.warnings,
    intent_provider: body.intent_provider as string,
    intent_provider_version: body.intent_provider_version as string,
    calibration_version: body.calibration_version as string,
    model_version: body.model_version as string,
    normalizer_version: body.normalizer_version as string,
    trace_id: body.trace_id as string,
  };
}
