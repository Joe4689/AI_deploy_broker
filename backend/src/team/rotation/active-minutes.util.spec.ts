import { activeMinutesBetween } from './active-minutes.util';

describe('activeMinutesBetween', () => {
  it('10:00 -> 11:00 Cairo = 60 minutes', () => {
    const from = new Date('2026-11-27T10:00:00+02:00');
    const to = new Date('2026-11-27T11:00:00+02:00');
    expect(activeMinutesBetween(from, to)).toBe(60);
  });

  it('23:30 -> 00:30 Cairo = 30 minutes', () => {
    const from = new Date('2026-11-27T23:30:00+02:00');
    const to = new Date('2026-11-28T00:30:00+02:00');
    expect(activeMinutesBetween(from, to)).toBe(30);
  });

  it('23:30 -> 08:30 next day Cairo = 60 minutes', () => {
    const from = new Date('2026-11-27T23:30:00+02:00');
    const to = new Date('2026-11-28T08:30:00+02:00');
    expect(activeMinutesBetween(from, to)).toBe(60);
  });

  it('07:00 -> 09:00 Cairo = 60 minutes', () => {
    const from = new Date('2026-11-27T07:00:00+02:00');
    const to = new Date('2026-11-27T09:00:00+02:00');
    expect(activeMinutesBetween(from, to)).toBe(60);
  });

  it('23:00 day 1 -> 09:00 day 3 Cairo = 60 + 960 + 60 = 1080 minutes', () => {
    const from = new Date('2026-11-27T23:00:00+02:00');
    const to = new Date('2026-11-29T09:00:00+02:00');
    expect(activeMinutesBetween(from, to)).toBe(1080);
  });

  it('returns 0 when to <= from', () => {
    const d = new Date('2026-11-27T10:00:00+02:00');
    expect(activeMinutesBetween(d, d)).toBe(0);
    expect(
      activeMinutesBetween(d, new Date('2026-11-27T09:00:00+02:00')),
    ).toBe(0);
  });

  it('handles Egypt DST spring-forward and fall-back transitions accurately', () => {
    // Spring-forward: 2026-04-23 23:30 Cairo (+02:00) -> 2026-04-24 08:30 Cairo (+03:00)
    // Active: 23:30..24:00 on Apr 23 (30m) + 08:00..08:30 on Apr 24 (30m) = 60m
    expect(
      activeMinutesBetween(
        new Date('2026-04-23T23:30:00+02:00'),
        new Date('2026-04-24T08:30:00+03:00'),
      ),
    ).toBe(60);

    // Fall-back: 2026-10-29 22:30 Cairo (+03:00) -> 2026-10-30 08:30 Cairo (+02:00)
    // Oct 29 ends at 2026-10-29T22:00:00Z (2.5h after 19:30Z = 150m active) + 30m on Oct 30 = 180m
    expect(
      activeMinutesBetween(
        new Date('2026-10-29T22:30:00+03:00'),
        new Date('2026-10-30T08:30:00+02:00'),
      ),
    ).toBe(180);
  });

  it('spring-forward day (2026-04-24 Cairo, 00:00 -> 01:00) still has a 16h window', () => {
    // Apr 24 starts at 01:00 +03:00 (22:00Z); Apr 25 starts at 00:00 +03:00
    expect(
      activeMinutesBetween(
        new Date('2026-04-23T22:00:00Z'),
        new Date('2026-04-25T00:00:00+03:00'),
      ),
    ).toBe(960);
    expect(
      activeMinutesBetween(
        new Date('2026-04-24T07:30:00+03:00'),
        new Date('2026-04-24T09:00:00+03:00'),
      ),
    ).toBe(60);
  });

  it('fall-back day (2026-10-29 Cairo, 24:00 -> 23:00) counts the repeated hour', () => {
    // Oct 29 08:00 +03:00 (05:00Z) until Oct 30 00:00 +02:00 (22:00Z) = 17h
    expect(
      activeMinutesBetween(
        new Date('2026-10-29T00:00:00+03:00'),
        new Date('2026-10-30T00:00:00+02:00'),
      ),
    ).toBe(1020);
    // Inside the repeated 23:00 hour (second pass, +02:00) up to Oct 30 08:30 +02:00
    expect(
      activeMinutesBetween(
        new Date('2026-10-29T23:15:00+02:00'),
        new Date('2026-10-30T08:30:00+02:00'),
      ),
    ).toBe(75);
    // Oct 30 is an ordinary 16h window
    expect(
      activeMinutesBetween(
        new Date('2026-10-30T00:00:00+02:00'),
        new Date('2026-10-31T00:00:00+02:00'),
      ),
    ).toBe(960);
  });
});
