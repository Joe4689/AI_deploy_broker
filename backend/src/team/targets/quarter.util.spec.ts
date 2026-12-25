import { cairoQuarter, cairoQuarterStartDate, nextCairoQuarterStartDate } from './quarter.util';

describe('cairoQuarter', () => {
  it('returns Q4 2026 bounds in Africa/Cairo for 2026-12-01T10:00Z', () => {
    const result = cairoQuarter(new Date('2026-12-01T10:00:00.000Z'));
    expect(result.label).toBe('Q4 2026');
    // 2026-10-01 00:00 Cairo (EEST UTC+3) = 2026-09-30T21:00:00.000Z
    expect(result.start.toISOString()).toBe('2026-09-30T21:00:00.000Z');
    // 2027-01-01 00:00 Cairo (EET UTC+2) = 2026-12-31T22:00:00.000Z
    expect(result.end.toISOString()).toBe('2026-12-31T22:00:00.000Z');
  });

  it('rolls over to Q1 2027 at 2026-12-31T22:30Z (00:30 Cairo, 1 Jan)', () => {
    const result = cairoQuarter(new Date('2026-12-31T22:30:00.000Z'));
    expect(result.label).toBe('Q1 2027');
    expect(result.start.toISOString()).toBe('2026-12-31T22:00:00.000Z');
    // 2027-04-01 00:00 Cairo (EET UTC+2) = 2027-03-31T22:00:00.000Z
    expect(result.end.toISOString()).toBe('2027-03-31T22:00:00.000Z');
  });

  it('stays in Q1 2026 at 2026-03-31T21:59Z (23:59 Cairo, 31 Mar)', () => {
    const result = cairoQuarter(new Date('2026-03-31T21:59:00.000Z'));
    expect(result.label).toBe('Q1 2026');
    expect(result.start.toISOString()).toBe('2025-12-31T22:00:00.000Z');
    expect(result.end.toISOString()).toBe('2026-03-31T22:00:00.000Z');
  });

  it('computes calendar date keys for current and next quarter', () => {
    const now = new Date('2026-12-01T10:00:00.000Z');
    expect(cairoQuarterStartDate(now).toISOString()).toBe('2026-10-01T00:00:00.000Z');
    expect(nextCairoQuarterStartDate(now).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});
