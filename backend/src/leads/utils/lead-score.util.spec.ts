import {
  CurrentScore,
  buildBucketFilter,
  toLeadScoringDto,
} from './lead-score.util';

const current = (overrides: Partial<CurrentScore> = {}): CurrentScore => ({
  state: 'SCORED',
  score: 68,
  contributions: [
    { code: 'detail_budget', points: 10 },
    {
      code: 'viewing_request',
      points: 7.46,
      at: '2026-12-21T16:00:00.000Z',
      activityId: 'a1',
    },
    {
      code: 'price_objection',
      points: -5,
      at: '2026-12-21T16:00:00.000Z',
      activityId: 'a1',
    },
    { code: 'follow_up', points: 1 },
  ],
  rulesVersion: 'm2-policy-1.0.0',
  scoredAt: new Date('2026-12-25T16:00:00Z'),
  rules: { version: 2 },
  ...overrides,
});

describe('toLeadScoringDto', () => {
  it('gives the bucket, the three largest reasons and the versions', () => {
    expect(toLeadScoringDto(current())).toEqual({
      state: 'SCORED',
      score: 68,
      bucket: 'WARM',
      reasons: [
        { code: 'detail_budget', points: 10 },
        {
          code: 'viewing_request',
          points: 7.5,
          at: '2026-12-21T16:00:00.000Z',
          activityId: 'a1',
        },
        {
          code: 'price_objection',
          points: -5,
          at: '2026-12-21T16:00:00.000Z',
          activityId: 'a1',
        },
      ],
      rulesVersion: 'm2-policy-1.0.0',
      pointsVersion: 2,
      scoredAt: new Date('2026-12-25T16:00:00Z'),
    });
  });

  it('leaves out interest that has faded to nothing', () => {
    const contributions = [{ code: 'viewing_request', points: 0.2 }];
    expect(toLeadScoringDto(current({ contributions })).reasons).toEqual([]);
  });

  it('keeps the reason for "do not contact", which has no points', () => {
    const contributions = [{ code: 'opt_out_or_complaint', points: 0 }];
    expect(
      toLeadScoringDto(
        current({
          state: 'DO_NOT_CONTACT',
          score: 0,
          contributions,
          rules: null,
        }),
      ),
    ).toMatchObject({
      bucket: 'COLD',
      reasons: contributions,
      pointsVersion: 0,
    });
  });

  it('has no bucket without a score', () => {
    expect(
      toLeadScoringDto(
        current({ state: 'NO_MESSAGES', score: null, contributions: [] }),
      ),
    ).toMatchObject({ score: null, bucket: null, reasons: [] });
  });
});

describe('buildBucketFilter', () => {
  it('uses the same limits as the bucket', () => {
    expect(buildBucketFilter('HOT')).toEqual({ gte: 70 });
    expect(buildBucketFilter('WARM')).toEqual({ gte: 40, lt: 70 });
    expect(buildBucketFilter('COLD')).toEqual({ lt: 40 });
  });
});
