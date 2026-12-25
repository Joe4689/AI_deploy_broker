import { M1Intent, M1SlotName } from '../m1/m1.types';
import { bucketOf, ClientMessage, scoreLead, ScoreInput } from './score-lead';
import { POINTS_INTENTS, ScoringPoints, THESIS_POINTS } from './scoring-points';

const NOW = new Date('2026-12-25T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

let nextId = 0;
const message = (
  hours: number,
  intents: M1Intent[] | null,
  slots: M1SlotName[] = [],
): ClientMessage => ({
  activityId: `act-${nextId++}`,
  at: hoursAgo(hours),
  intents,
  slots,
});

const score = (
  clientMessages: ClientMessage[],
  options: Partial<ScoreInput> = {},
) =>
  scoreLead({
    clientMessages,
    brokerMessageBeforeLatest: null,
    points: THESIS_POINTS,
    now: NOW,
    ...options,
  });

const withPoints = (change: (points: ScoringPoints) => void): ScoringPoints => {
  const points = structuredClone(THESIS_POINTS);
  change(points);
  return points;
};

describe('scoreLead', () => {
  describe('worked examples in docs/scoring/plan.md', () => {
    it('viewing now, a budget and a fast reply is 100, Hot', () => {
      const result = score([message(0, ['viewing_request'], ['total_price'])], {
        brokerMessageBeforeLatest: hoursAgo(1),
      });
      expect(result.score).toBe(100);
      expect(bucketOf(100)).toBe('HOT');
    });

    it('the same lead after 4 days of silence is 68, Warm', () => {
      const result = score(
        [message(96, ['viewing_request'], ['total_price'])],
        {
          brokerMessageBeforeLatest: hoursAgo(97),
        },
      );
      expect(result.score).toBe(68);
      expect(bucketOf(68)).toBe('WARM');
    });

    it('not interested 10 days ago stays at 20, Cold', () => {
      expect(score([message(240, ['not_interested'])]).score).toBe(20);
      expect(bucketOf(20)).toBe('COLD');
    });

    it('asking the price five times counts once', () => {
      const messages = [0, 0, 0, 0, 0].map((h) =>
        message(h, ['price_inquiry']),
      );
      expect(score(messages).score).toBe(60);
    });

    it('a rejected unit 10 days ago and a viewing request today is 70, Hot', () => {
      const result = score([
        message(240, ['product_or_location_mismatch']),
        message(0, ['viewing_request']),
      ]);
      expect(result.score).toBe(70);
      expect(bucketOf(70)).toBe('HOT');
    });
  });

  it.each(POINTS_INTENTS)('gives %s its own points', (intent) => {
    expect(score([message(0, [intent])]).score).toBe(
      50 + THESIS_POINTS.intents[intent],
    );
  });

  it.each([
    [0, 80],
    [24, 71],
    [48, 65],
    [96, 58],
  ])('a viewing request %i hours old gives %i', (hours, expected) => {
    expect(score([message(hours, ['viewing_request'])]).score).toBe(expected);
  });

  it('counts a repeated intent at its latest mention', () => {
    const result = score([
      message(0, ['viewing_request']),
      message(96, ['viewing_request']),
    ]);
    expect(result.score).toBe(80);
  });

  it.each([
    [100, 'HOT'],
    [70, 'HOT'],
    [69, 'WARM'],
    [40, 'WARM'],
    [39, 'COLD'],
    [0, 'COLD'],
  ])('score %i is %s', (value, bucket) => {
    expect(bucketOf(value)).toBe(bucket);
  });

  it('stays between 0 and 100', () => {
    const everything = POINTS_INTENTS.filter(
      (intent) => THESIS_POINTS.intents[intent] > 0,
    );
    expect(score([message(0, everything)]).score).toBe(100);
    const rejections = POINTS_INTENTS.filter(
      (intent) => THESIS_POINTS.intents[intent] < 0,
    );
    expect(score([message(0, rejections)]).score).toBe(0);
  });

  describe('details', () => {
    it('counts each group once, does not fade, and stops at the maximum', () => {
      const result = score([
        message(1000, ['other'], ['total_price', 'down_payment', 'location']),
        message(900, ['other'], ['project', 'property_type', 'bedrooms']),
      ]);
      expect(result.score).toBe(70);
      expect(result.contributions).toEqual([
        { code: 'detail_budget', points: 10 },
        { code: 'detail_place', points: 5 },
        { code: 'detail_propertyType', points: 5 },
      ]);
    });

    it('ignores details with no points, such as a meeting time', () => {
      expect(
        score([
          message(
            0,
            ['other'],
            [
              'meeting_datetime',
              'features',
              'floor',
              'levels',
              'bathrooms',
              'plan_years',
              'purpose',
            ],
          ),
        ]).score,
      ).toBe(50);
    });
  });

  describe('fast reply', () => {
    it.each([
      ['2 hours after the broker', 1, 3, 60],
      ['more than 2 hours after', 1, 3.1, 50],
      ['47 hours ago', 47, 48, 60],
      ['48 hours ago', 48, 49, 50],
    ])('client replied %s', (_name, clientHours, brokerHours, expected) => {
      const result = score([message(clientHours, ['other'])], {
        brokerMessageBeforeLatest: hoursAgo(brokerHours),
      });
      expect(result.score).toBe(expected);
    });
  });

  describe('no score', () => {
    it('has no score without a client message', () => {
      expect(score([])).toEqual({
        state: 'NO_MESSAGES',
        score: null,
        contributions: [],
      });
    });

    it('needs review when no message could be read', () => {
      expect(score([message(0, null, ['total_price'])])).toEqual({
        state: 'NEEDS_REVIEW',
        score: null,
        contributions: [],
      });
    });

    it('gives an unread message no points beside a readable one', () => {
      const result = score([
        message(0, null, ['total_price']),
        message(0, ['price_inquiry']),
      ]);
      expect(result.score).toBe(60);
    });
  });

  describe('do not contact and wrong number', () => {
    it('sets the score to 0 with its reason, whatever came before', () => {
      const result = score([
        message(5, ['viewing_request']),
        message(1, ['opt_out_or_complaint']),
      ]);
      expect(result).toMatchObject({
        state: 'DO_NOT_CONTACT',
        score: 0,
        contributions: [{ code: 'opt_out_or_complaint' }],
      });
    });

    it('holds after a later message with no interest', () => {
      const result = score([
        message(5, ['opt_out_or_complaint']),
        message(1, ['other']),
      ]);
      expect(result.state).toBe('DO_NOT_CONTACT');
    });

    it.each(['opt_out_or_complaint', 'wrong_number_or_invalid'] as const)(
      '%s is lifted by later interest',
      (intent) => {
        const result = score([
          message(5, [intent]),
          message(0, ['price_inquiry']),
        ]);
        expect(result).toMatchObject({ state: 'SCORED', score: 60 });
      },
    );

    it('sends a wrong number to review with no score', () => {
      expect(score([message(0, ['wrong_number_or_invalid'])])).toMatchObject({
        state: 'NEEDS_REVIEW',
        score: null,
      });
    });
  });

  describe('edited points', () => {
    it('uses the team points', () => {
      const points = withPoints((p) => (p.intents.price_inquiry = 40));
      expect(score([message(0, ['price_inquiry'])], { points }).score).toBe(90);
    });

    it('fades positive points and keeps negative ones, also after an edit', () => {
      const points = withPoints((p) => {
        p.intents.other = -20;
        p.intents.not_interested = 20;
      });
      expect(score([message(48, ['other'])], { points }).score).toBe(30);
      expect(score([message(48, ['not_interested'])], { points }).score).toBe(
        60,
      );
    });
  });

  it('lists what moved the score, largest first, with its message', () => {
    const viewing = message(96, ['viewing_request'], ['total_price']);
    const no = message(0, ['timeline_postponement', 'other']);
    expect(score([viewing, no]).contributions).toEqual([
      {
        code: 'timeline_postponement',
        points: -15,
        at: no.at.toISOString(),
        activityId: no.activityId,
      },
      { code: 'detail_budget', points: 10 },
      {
        code: 'viewing_request',
        points: 7.5,
        at: viewing.at.toISOString(),
        activityId: viewing.activityId,
      },
    ]);
  });
});
