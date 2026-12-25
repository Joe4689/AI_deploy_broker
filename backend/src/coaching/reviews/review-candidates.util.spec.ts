import { reviewCandidateReason } from './review-candidates.util';

describe('reviewCandidateReason', () => {
  it('returns null when first outbound is 59 active minutes after Sun 10:00 Cairo assignment', () => {
    const assignedAt = new Date('2026-11-29T10:00:00+02:00');
    const firstOutboundAt = new Date('2026-11-29T10:59:00+02:00');
    const now = new Date('2026-11-29T12:00:00+02:00');

    expect(
      reviewCandidateReason({ assignedAt, firstOutboundAt, now }),
    ).toBeNull();
  });

  it('returns SLOW_FIRST_REPLY when first outbound is 61 active minutes after Sun 10:00 Cairo assignment', () => {
    const assignedAt = new Date('2026-11-29T10:00:00+02:00');
    const firstOutboundAt = new Date('2026-11-29T11:01:00+02:00');
    const now = new Date('2026-11-29T12:00:00+02:00');

    expect(
      reviewCandidateReason({ assignedAt, firstOutboundAt, now }),
    ).toBe('SLOW_FIRST_REPLY');
  });

  it('returns null when assigned 23:30 Cairo and first outbound is 08:30 next day (exactly 60 active min, night paused)', () => {
    const assignedAt = new Date('2026-11-29T23:30:00+02:00');
    const firstOutboundAt = new Date('2026-11-30T08:30:00+02:00');
    const now = new Date('2026-11-30T10:00:00+02:00');

    expect(
      reviewCandidateReason({ assignedAt, firstOutboundAt, now }),
    ).toBeNull();
  });

  it('returns SLOW_FIRST_REPLY when assigned 23:30 Cairo and first outbound is 08:31 next day (61 active min)', () => {
    const assignedAt = new Date('2026-11-29T23:30:00+02:00');
    const firstOutboundAt = new Date('2026-11-30T08:31:00+02:00');
    const now = new Date('2026-11-30T10:00:00+02:00');

    expect(
      reviewCandidateReason({ assignedAt, firstOutboundAt, now }),
    ).toBe('SLOW_FIRST_REPLY');
  });

  it('returns SLOW_FIRST_REPLY when there is no outbound activity and 61 active min have passed', () => {
    const assignedAt = new Date('2026-11-29T10:00:00+02:00');
    const now = new Date('2026-11-29T11:01:00+02:00');

    expect(
      reviewCandidateReason({ assignedAt, firstOutboundAt: null, now }),
    ).toBe('SLOW_FIRST_REPLY');
  });

  it('returns null when there is no outbound activity and 60 or fewer active min have passed', () => {
    const assignedAt = new Date('2026-11-29T10:00:00+02:00');
    const now = new Date('2026-11-29T11:00:00+02:00');

    expect(
      reviewCandidateReason({ assignedAt, firstOutboundAt: null, now }),
    ).toBeNull();
  });
});
