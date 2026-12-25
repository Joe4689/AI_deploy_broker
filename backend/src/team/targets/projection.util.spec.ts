import { projectDeals, targetStatus } from './projection.util';
import { cairoQuarter } from './quarter.util';

describe('projectDeals', () => {
  const q4 = cairoQuarter(new Date('2026-12-01T10:00:00.000Z'));

  it('projects 7 closed deals on 2026-12-01 noon Cairo (elapsed 61, remaining 31) to { min: 9, max: 12 }', () => {
    const now = new Date('2026-12-01T10:00:00.000Z'); // 12:00 Cairo
    expect(projectDeals(7, q4, now)).toEqual({ min: 9, max: 12 });
  });

  it('returns { min: 0, max: 0 } when closed is 0', () => {
    const now = new Date('2026-12-01T10:00:00.000Z');
    expect(projectDeals(0, q4, now)).toEqual({ min: 0, max: 0 });
  });

  it('clamps elapsed to 1 on the first day of the quarter and returns finite bounds', () => {
    const firstDay = new Date('2026-10-01T09:00:00.000Z'); // 12:00 Cairo on Oct 1
    const result = projectDeals(1, q4, firstDay);
    expect(Number.isFinite(result.min)).toBe(true);
    expect(Number.isFinite(result.max)).toBe(true);
    expect(result.min).toBeGreaterThanOrEqual(1);
    expect(result.max).toBeGreaterThanOrEqual(result.min);
  });
});

describe('targetStatus', () => {
  it('classifies ahead, on_track, at_risk, and behind per spec', () => {
    expect(targetStatus({ target: 12, projected: { min: 13, max: 14 } })).toBe('ahead');
    expect(targetStatus({ target: 12, projected: { min: 11, max: 12 } })).toBe('on_track');
    expect(targetStatus({ target: 12, projected: { min: 11, max: 11 } })).toBe('at_risk');
    expect(targetStatus({ target: 12, projected: { min: 9, max: 10 } })).toBe('behind');
    // two short at worst is behind even when the high projection is one short
    expect(targetStatus({ target: 12, projected: { min: 10, max: 11 } })).toBe('behind');
    expect(targetStatus({ target: 0, projected: { min: 0, max: 0 } })).toBe('on_track');
  });
});
