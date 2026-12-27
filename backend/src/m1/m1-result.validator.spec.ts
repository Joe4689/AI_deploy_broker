import { M1RejectedError } from './m1.types';
import { validateM1Result, validateTagMatch } from './m1-result.validator';

const validContextMdSample = () => ({
  intents: ['price_inquiry', 'financing'],
  intent_scores: { price_inquiry: 0.78, financing: 0.66, other: 0.03 },
  slots: [
    {
      name: 'total_price',
      raw: '2 مليون',
      clean: 2000000,
      unit: 'EGP',
      confidence: 0.84,
      source: 'model+rule',
    },
    {
      name: 'payment_type',
      raw: 'تقسيط',
      clean: 'installments',
      unit: null,
      confidence: 0.94,
      source: 'rule',
    },
  ],
  abstained: false,
  abstain_reason: null,
  warnings: ['currency_assumed_EGP'],
  intent_provider: 'marbert',
  intent_provider_version: 'marbert-baseline-heuristic-1.0.0',
  calibration_version: 'calibration-default-1.0.0',
  model_version: 'marbert-baseline-heuristic-1.0.0',
  normalizer_version: 'normalizer-1.0.0',
  trace_id: 'tr_abc123',
});

describe('validateM1Result', () => {
  it('accepts the valid sample from CONTEXT.md', () => {
    const sample = validContextMdSample();
    expect(validateM1Result(sample)).toEqual(sample);
  });

  it('rejects intent score > 1 (e.g. 1.2)', () => {
    const sample = validContextMdSample();
    sample.intent_scores.price_inquiry = 1.2;
    expect(() => validateM1Result(sample)).toThrow(M1RejectedError);
  });

  it('rejects unknown intent in intents', () => {
    const sample = validContextMdSample();
    sample.intents.push('invented_intent');
    expect(() => validateM1Result(sample)).toThrow(M1RejectedError);
  });

  it('rejects unknown intent key in intent_scores', () => {
    const sample = validContextMdSample();
    (sample.intent_scores as Record<string, number>).invented_intent = 0.5;
    expect(() => validateM1Result(sample)).toThrow(M1RejectedError);
  });

  it('rejects missing trace_id', () => {
    const sample = validContextMdSample() as Record<string, unknown>;
    delete sample.trace_id;
    expect(() => validateM1Result(sample)).toThrow(M1RejectedError);
  });

  it('rejects NaN score', () => {
    const sample = validContextMdSample();
    sample.intent_scores.price_inquiry = Number.NaN;
    expect(() => validateM1Result(sample)).toThrow(M1RejectedError);
  });

  it('rejects unknown slot name and out-of-range slot confidence', () => {
    const badSlotName = validContextMdSample();
    badSlotName.slots[0].name = 'unknown_slot';
    expect(() => validateM1Result(badSlotName)).toThrow(M1RejectedError);

    const badConfidence = validContextMdSample();
    badConfidence.slots[0].confidence = -0.1;
    expect(() => validateM1Result(badConfidence)).toThrow(M1RejectedError);
  });

  it('accepts the new intents and slots', () => {
    const sample = {
      ...validContextMdSample(),
      intents: ['not_interested'],
      intent_scores: { not_interested: 0.9, buying_readiness: 0.1 },
    };
    sample.slots[0].name = 'project';
    sample.slots[1].name = 'meeting_datetime';
    expect(validateM1Result(sample)).toEqual(sample);
  });

  it('accepts a range, and rejects a malformed one', () => {
    const withClean = (clean: unknown) => {
      const sample = validContextMdSample();
      (sample.slots[0] as { clean: unknown }).clean = clean;
      return sample;
    };
    const range = withClean({ min: 3_000_000, max: 5_000_000 });
    expect(validateM1Result(range)).toEqual(range);

    for (const clean of [
      {},
      { min: 1 },
      { min: 5, max: 3 },
      { min: '3', max: '5' },
      { min: 1, max: Number.POSITIVE_INFINITY },
      { min: 1, max: 2, extra: 3 },
      [1, 2],
    ]) {
      expect(() => validateM1Result(withClean(clean))).toThrow(M1RejectedError);
    }
  });

  it('keeps the period of an installment, and rejects an unknown one', () => {
    const withPeriod = (period: unknown) => {
      const sample = validContextMdSample();
      Object.assign(sample.slots[0], { name: 'monthly_installment', period });
      return sample;
    };
    expect(validateM1Result(withPeriod('quarterly')).slots[0].period).toBe(
      'quarterly',
    );
    // M1 sends null when the client did not say
    expect(validateM1Result(withPeriod(null)).slots[0]).not.toHaveProperty(
      'period',
    );
    expect(() => validateM1Result(withPeriod('weekly'))).toThrow(
      M1RejectedError,
    );
  });

  it('keeps how a slot was read, and accepts "4 or more"', () => {
    const sample = validContextMdSample();
    const read = {
      name: 'excluded',
      kind: 'bedrooms',
      extraction_kind: 'calculated',
      reason: 'shorthand',
      clean: { min: 4, max: null },
    };
    Object.assign(sample.slots[0], read);
    expect(validateM1Result(sample).slots[0]).toMatchObject(read);
    for (const wrong of [
      { kind: 'color' },
      { extraction_kind: 'guessed' },
      { reason: 'because' },
      { clean: { min: null, max: 4 } },
    ]) {
      const bad = validContextMdSample();
      Object.assign(bad.slots[0], wrong);
      expect(() => validateM1Result(bad)).toThrow(M1RejectedError);
    }
  });

  it('throws M1RejectedError with reason invalid_response', () => {
    try {
      validateM1Result(null);
      throw new Error('expected throw');
    } catch (err) {
      expect(err).toBeInstanceOf(M1RejectedError);
      expect((err as M1RejectedError).reason).toBe('invalid_response');
    }
  });
});

describe('validateTagMatch', () => {
  it('keeps the intent and how sure M1 is', () => {
    const found = { intent: 'timeline_postponement', sure: true };
    expect(validateTagMatch({ ...found, matcher_version: 'x' })).toEqual(found);
    expect(validateTagMatch({ intent: null, sure: false }).intent).toBeNull();
  });

  it.each([null, {}, { intent: 'rich', sure: true }, { intent: 'other' }])(
    'rejects %j',
    (body) => {
      expect(() => validateTagMatch(body)).toThrow(M1RejectedError);
    },
  );
});
