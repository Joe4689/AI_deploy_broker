import { M1Intent, M1SlotName } from '../m1/m1.types';
import {
  bucketOf,
  ClientMessage,
  scoreLead,
  ScoreInput,
  TaggedNote,
} from './score-lead';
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

const note = (hours: number, patch: Partial<TaggedNote>): TaggedNote => ({
  activityId: `act-${nextId++}`,
  at: hoursAgo(hours),
  tagKey: 'WANTS_A_VISIT',
  tagName: null,
  intent: null,
  points: null,
  by: 'Ahmed',
  ...patch,
});

const score = (
  clientMessages: ClientMessage[],
  options: Partial<ScoreInput> = {},
) =>
  scoreLead({
    clientMessages,
    notes: [],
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
    it('viewing now, a budget and a fast reply is 90, Hot', () => {
      const result = score([message(0, ['viewing_request'], ['total_price'])], {
        brokerMessageBeforeLatest: hoursAgo(1),
      });
      expect(result.score).toBe(90);
      expect(bucketOf(90)).toBe('HOT');
    });

    it('the same lead after 4 days of silence is 58, Warm', () => {
      const result = score(
        [message(96, ['viewing_request'], ['total_price'])],
        {
          brokerMessageBeforeLatest: hoursAgo(97),
        },
      );
      expect(result.score).toBe(58);
      expect(bucketOf(58)).toBe('WARM');
    });

    it('not interested 10 days ago stays at 10, Cold', () => {
      expect(score([message(240, ['not_interested'])]).score).toBe(10);
      expect(bucketOf(10)).toBe('COLD');
    });

    it('asking the price five times counts once', () => {
      const messages = [0, 0, 0, 0, 0].map((h) =>
        message(h, ['price_inquiry']),
      );
      expect(score(messages).score).toBe(50);
    });

    it('a rejected unit 10 days ago and a viewing request today is 60, Warm', () => {
      const result = score([
        message(240, ['product_or_location_mismatch']),
        message(0, ['viewing_request']),
      ]);
      expect(result.score).toBe(60);
      expect(bucketOf(60)).toBe('WARM');
    });
  });

  it.each(POINTS_INTENTS)('gives %s its own points', (intent) => {
    expect(score([message(0, [intent])]).score).toBe(
      40 + THESIS_POINTS.intents[intent],
    );
  });

  it.each([
    [0, 70],
    [24, 61],
    [48, 55],
    [96, 48],
  ])('a viewing request %i hours old gives %i', (hours, expected) => {
    expect(score([message(hours, ['viewing_request'])]).score).toBe(expected);
  });

  it('counts a repeated intent at its latest mention', () => {
    const result = score([
      message(0, ['viewing_request']),
      message(96, ['viewing_request']),
    ]);
    expect(result.score).toBe(70);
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
      expect(result.score).toBe(60);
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
      ).toBe(40);
    });
  });

  describe('fast reply', () => {
    it.each([
      ['2 hours after the broker', 1, 3, 50],
      ['more than 2 hours after', 1, 3.1, 40],
      ['47 hours ago', 47, 48, 50],
      ['48 hours ago', 48, 49, 40],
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

    it('counts the details of a message with no clear intent', () => {
      expect(score([message(0, [], ['location', 'bedrooms'])]).score).toBe(50);
    });

    it('gives an unread message no points beside a readable one', () => {
      const result = score([
        message(0, null, ['total_price']),
        message(0, ['price_inquiry']),
      ]);
      expect(result.score).toBe(50);
    });
  });

  describe('do not contact and wrong number', () => {
    it('sets the score to 0 with its reason, whatever came before', () => {
      const result = score([
        message(5, ['viewing_request']),
        message(1, ['opt_out']),
      ]);
      expect(result).toMatchObject({
        state: 'DO_NOT_CONTACT',
        score: 0,
        contributions: [{ code: 'opt_out' }],
      });
    });

    it('holds after a later message with no interest', () => {
      const result = score([message(5, ['opt_out']), message(1, ['other'])]);
      expect(result.state).toBe('DO_NOT_CONTACT');
    });

    it.each(['opt_out', 'wrong_number_or_invalid'] as const)(
      '%s is lifted by later interest',
      (intent) => {
        const result = score([
          message(5, [intent]),
          message(0, ['price_inquiry']),
        ]);
        expect(result).toMatchObject({ state: 'SCORED', score: 50 });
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
      expect(score([message(0, ['price_inquiry'])], { points }).score).toBe(80);
    });

    it('fades positive points and keeps negative ones, also after an edit', () => {
      const points = withPoints((p) => {
        p.intents.other = -20;
        p.intents.not_interested = 20;
      });
      expect(score([message(48, ['other'])], { points }).score).toBe(20);
      expect(score([message(48, ['not_interested'])], { points }).score).toBe(
        50,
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
      {
        code: 'postponed_limit',
        points: -7.5,
        at: no.at.toISOString(),
        activityId: no.activityId,
      },
    ]);
  });

  describe('a client who postponed', () => {
    const rich = [
      message(3, ['viewing_request', 'buying_readiness'], ['total_price']),
      message(2, ['timeline_postponement']),
    ];

    it('scores 35 at most, and the reason says so', () => {
      const result = score(rich);
      expect(result.score).toBe(35);
      expect(result.contributions).toContainEqual(
        expect.objectContaining({ code: 'postponed_limit' }),
      );
      expect(score([message(0, ['timeline_postponement'])]).score).toBe(25);
    });

    it.each([
      ['asks again', [message(0, ['price_inquiry'])], []],
      ['told the agent so', [], [note(0, { intent: 'viewing_request' })]],
    ])('is free of the limit after they %s', (_name, messages, notes) => {
      const result = score([...rich, ...messages], { notes });
      expect(result.score).toBeGreaterThan(70);
    });
  });

  describe('agent notes', () => {
    it.each([
      ['+30, limited to +20', { intent: 'viewing_request' }, 60],
      ['-30, limited to -20', { intent: 'not_interested' }, 20],
      ['-15', { intent: 'timeline_postponement' }, 25],
      ['the own points of a tag', { points: 12 }, 52],
      ['nothing without points', {}, 40],
    ] as const)('give %s', (_name, patch, expected) => {
      const result = score([message(0, ['other'])], {
        notes: [note(0, patch)],
      });
      expect(result.score).toBe(expected);
    });

    it('fade like interest does, and stay when negative', () => {
      const at48 = (points: number) =>
        score([message(0, ['other'])], { notes: [note(48, { points })] }).score;
      expect(at48(20)).toBe(50);
      expect(at48(-20)).toBe(20);
    });

    it('count each tag once, and 20 points at most together', () => {
      const notes = [
        note(96, { points: 15, tagKey: 'a' }),
        note(0, { points: 15, tagKey: 'a' }),
        note(0, { points: 15, tagKey: 'b' }),
      ];
      const result = score([message(0, ['other'])], { notes });
      expect(result.score).toBe(60);
      expect(result.contributions).toEqual([
        expect.objectContaining({ code: 'note', points: 15, tagKey: 'a' }),
        expect.objectContaining({ code: 'note', points: 15, tagKey: 'b' }),
        { code: 'notes_limit', points: -10 },
      ]);
    });

    it('add nothing that the chat already gave', () => {
      const notes = [note(0, { intent: 'viewing_request' })];
      const fresh = score([message(0, ['viewing_request'])], { notes });
      expect(fresh.score).toBe(70);
      // The chat faded to 15, so the note brings back the other 15
      const old = score([message(48, ['viewing_request'])], { notes });
      expect(old.score).toBe(70);
      const no = [note(0, { intent: 'not_interested' })];
      expect(score([message(5, ['not_interested'])], { notes: no }).score).toBe(
        10,
      );
    });

    it('score a lead with no messages, and never lift "do not contact"', () => {
      const notes = [note(0, { intent: 'viewing_request' })];
      expect(score([], { notes })).toMatchObject({
        state: 'SCORED',
        score: 60,
        contributions: [
          { code: 'note', points: 30, tagKey: 'WANTS_A_VISIT', by: 'Ahmed' },
          { code: 'notes_limit', points: -10 },
        ],
      });
      expect(score([message(5, ['opt_out'])], { notes }).state).toBe(
        'DO_NOT_CONTACT',
      );
    });
  });
});
