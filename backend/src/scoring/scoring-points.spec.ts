import { findPointsProblems, THESIS_POINTS } from './scoring-points';

const edited = (change: (points: any) => void): unknown => {
  const points = structuredClone(THESIS_POINTS);
  change(points);
  return points;
};

describe('findPointsProblems', () => {
  it('accepts the thesis points and the limits', () => {
    expect(findPointsProblems(THESIS_POINTS)).toEqual([]);
    expect(
      findPointsProblems(
        edited((p) => {
          p.intents.other = -50;
          p.intents.price_inquiry = 50;
          p.details.budget = 0;
          p.fastReply = 50;
        }),
      ),
    ).toEqual([]);
  });

  it.each<[string, (points: any) => void, string]>([
    ['above 50', (p) => (p.intents.other = 51), 'intents.other must be'],
    ['below -50', (p) => (p.intents.other = -51), 'intents.other must be'],
    ['a fraction', (p) => (p.intents.other = 1.5), 'intents.other must be'],
    ['text', (p) => (p.intents.other = '10'), 'intents.other must be'],
    [
      'a missing intent',
      (p) => delete p.intents.other,
      'intents.other must be',
    ],
    [
      'an unknown intent',
      (p) => (p.intents.salary = 5),
      'intents.salary is not known',
    ],
    [
      'a fixed intent',
      (p) => (p.intents.opt_out_or_complaint = 5),
      'intents.opt_out_or_complaint is not known',
    ],
    [
      'negative details',
      (p) => (p.details.budget = -1),
      'details.budget must be',
    ],
    [
      'a negative fast reply',
      (p) => (p.fastReply = -1),
      'points.fastReply must be',
    ],
    [
      'a missing maximum',
      (p) => delete p.detailsMax,
      'points.detailsMax must be',
    ],
    ['no details', (p) => delete p.details, 'details must be an object'],
    ['an extra field', (p) => (p.base = 10), 'points.base is not known'],
  ])('refuses %s', (_name, change, problem) => {
    const problems = findPointsProblems(edited(change));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(problem);
  });

  it.each([null, [], 'points', undefined])('refuses %j', (value) => {
    expect(findPointsProblems(value)).toEqual(['points must be an object']);
  });
});
