import {
  findSimilar,
  pointsOfIntent,
  pointsOfTag,
  READY_TAGS,
} from './note-tags';
import { THESIS_POINTS } from './scoring-points';

describe('note tags', () => {
  it('give the points in the plan, 20 at most', () => {
    expect(
      Object.values(READY_TAGS).map((intent) =>
        pointsOfIntent(intent, THESIS_POINTS),
      ),
    ).toEqual([20, 20, 15, -5, -10, -15, -20]);
    expect(pointsOfIntent(null, THESIS_POINTS)).toBe(0);
    expect(pointsOfIntent('opt_out', THESIS_POINTS)).toBe(0);
  });

  it('count own points only once they are approved', () => {
    const tag = { intent: null, points: 12 };
    expect(pointsOfTag({ ...tag, status: 'ACTIVE' }, THESIS_POINTS)).toBe(12);
    for (const status of ['WAITING', 'REJECTED', 'REMOVED'] as const) {
      expect(pointsOfTag({ ...tag, status }, THESIS_POINTS)).toBe(0);
    }
  });

  it('are found by a name that says nearly the same', () => {
    const tags = ['Waiting for bonus', 'Sick mother', 'مستني المكافأة'].map(
      (name) => ({ name }),
    );
    const find = (name: string) =>
      findSimilar(name, tags).map((tag) => tag.name);
    expect(find('waiting for his bonus')).toEqual(['Waiting for bonus']);
    expect(find('مستني المكافاة')).toEqual(['مستني المكافأة']);
    expect(find('Wants a discount')).toEqual([]);
    expect(find('x')).toEqual([]);
  });
});
