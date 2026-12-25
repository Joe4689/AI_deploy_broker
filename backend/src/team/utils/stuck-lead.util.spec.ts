import { LeadStatus } from '@prisma/client';
import {
  STUCK_INACTIVITY_DAYS,
  getStuckReasons,
} from './stuck-lead.util';

describe('stuck-lead.util', () => {
  const now = new Date('2026-11-27T12:00:00.000Z');
  const dayMs = 24 * 60 * 60 * 1000;

  it('returns OVERDUE_FOLLOW_UP when nextFollowUpAt < now', () => {
    const reasons = getStuckReasons(
      {
        status: LeadStatus.CONTACTED,
        nextFollowUpAt: new Date(now.getTime() - 60 * 1000),
        lastContactedAt: new Date(now.getTime() - 1 * dayMs),
        assignedAt: new Date(now.getTime() - 5 * dayMs),
      },
      now,
    );

    expect(reasons).toEqual(['OVERDUE_FOLLOW_UP']);
  });

  it('returns NO_RECENT_ACTIVITY when lastContactedAt is 3 days + 1 min old', () => {
    const reasons = getStuckReasons(
      {
        status: LeadStatus.QUALIFIED,
        nextFollowUpAt: new Date(now.getTime() + dayMs),
        lastContactedAt: new Date(
          now.getTime() - STUCK_INACTIVITY_DAYS * dayMs - 60 * 1000,
        ),
        assignedAt: new Date(now.getTime() - 10 * dayMs),
      },
      now,
    );

    expect(reasons).toEqual(['NO_RECENT_ACTIVITY']);
  });

  it('uses assignedAt when lastContactedAt is null', () => {
    const reasonsStuck = getStuckReasons(
      {
        status: LeadStatus.NEW,
        nextFollowUpAt: null,
        lastContactedAt: null,
        assignedAt: new Date(
          now.getTime() - STUCK_INACTIVITY_DAYS * dayMs - 60 * 1000,
        ),
      },
      now,
    );
    expect(reasonsStuck).toEqual(['NO_RECENT_ACTIVITY']);

    const reasonsFresh = getStuckReasons(
      {
        status: LeadStatus.NEW,
        nextFollowUpAt: null,
        lastContactedAt: null,
        assignedAt: new Date(now.getTime() - 2 * dayMs),
      },
      now,
    );
    expect(reasonsFresh).toEqual([]);
  });

  it('returns [] for WON and LOST leads', () => {
    const overdueAndInactive = {
      nextFollowUpAt: new Date(now.getTime() - dayMs),
      lastContactedAt: new Date(now.getTime() - 10 * dayMs),
      assignedAt: new Date(now.getTime() - 10 * dayMs),
    };

    expect(
      getStuckReasons({ ...overdueAndInactive, status: LeadStatus.WON }, now),
    ).toEqual([]);
    expect(
      getStuckReasons({ ...overdueAndInactive, status: LeadStatus.LOST }, now),
    ).toEqual([]);
  });

  it('returns both reasons when both apply', () => {
    const reasons = getStuckReasons(
      {
        status: LeadStatus.NEGOTIATION,
        nextFollowUpAt: new Date(now.getTime() - 60 * 1000),
        lastContactedAt: new Date(
          now.getTime() - STUCK_INACTIVITY_DAYS * dayMs - 60 * 1000,
        ),
        assignedAt: new Date(now.getTime() - 10 * dayMs),
      },
      now,
    );

    expect(reasons).toEqual(['OVERDUE_FOLLOW_UP', 'NO_RECENT_ACTIVITY']);
  });
});
