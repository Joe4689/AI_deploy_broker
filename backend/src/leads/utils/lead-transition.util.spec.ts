import { jest } from '@jest/globals';
import { ConflictException } from '@nestjs/common';
import { ActivityType, LeadStatus } from '@prisma/client';
import {
  canTransition,
  executeStatusTransition,
} from './lead-transition.util';

describe('canTransition (Exhaustive Matrix)', () => {
  const allStatuses: LeadStatus[] = [
    LeadStatus.NEW,
    LeadStatus.CONTACTED,
    LeadStatus.QUALIFIED,
    LeadStatus.PROPERTIES_SENT,
    LeadStatus.SITE_VISIT,
    LeadStatus.NEGOTIATION,
    LeadStatus.WON,
    LeadStatus.LOST,
  ];

  const activeStatuses: LeadStatus[] = [
    LeadStatus.NEW,
    LeadStatus.CONTACTED,
    LeadStatus.QUALIFIED,
    LeadStatus.PROPERTIES_SENT,
    LeadStatus.SITE_VISIT,
    LeadStatus.NEGOTIATION,
  ];

  it('rejects transitioning to the same status for all statuses', () => {
    for (const status of allStatuses) {
      expect(canTransition(status, status)).toBe(false);
    }
  });

  it('rejects all transitions out of WON (WON is terminal)', () => {
    for (const to of allStatuses) {
      expect(canTransition(LeadStatus.WON, to)).toBe(false);
    }
  });

  it('allows LOST to transition ONLY to CONTACTED', () => {
    expect(canTransition(LeadStatus.LOST, LeadStatus.CONTACTED)).toBe(true);

    const nonContacted = allStatuses.filter((s) => s !== LeadStatus.CONTACTED);
    for (const to of nonContacted) {
      expect(canTransition(LeadStatus.LOST, to)).toBe(false);
    }
  });

  it('allows WON only from NEGOTIATION among all statuses', () => {
    expect(canTransition(LeadStatus.NEGOTIATION, LeadStatus.WON)).toBe(true);

    const nonNegotiation = allStatuses.filter(
      (s) => s !== LeadStatus.NEGOTIATION,
    );
    for (const from of nonNegotiation) {
      expect(canTransition(from, LeadStatus.WON)).toBe(false);
    }
  });

  it('allows any active status to transition to any other active status or LOST', () => {
    for (const from of activeStatuses) {
      // Can transition to LOST
      expect(canTransition(from, LeadStatus.LOST)).toBe(true);

      for (const to of activeStatuses) {
        if (from === to) {
          expect(canTransition(from, to)).toBe(false);
        } else {
          expect(canTransition(from, to)).toBe(true);
        }
      }
    }
  });

  it('exhaustively covers all 64 transition pairs', () => {
    let testedCount = 0;
    for (const from of allStatuses) {
      for (const to of allStatuses) {
        const result = canTransition(from, to);
        expect(typeof result).toBe('boolean');
        testedCount++;
      }
    }
    expect(testedCount).toBe(64);
  });
});

describe('executeStatusTransition', () => {
  it('updates lead status conditionally and creates STATUS_CHANGE activity', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const createActivity = jest.fn().mockResolvedValue({ id: 'act-1' });

    const tx = {
      lead: { updateMany },
      activity: { create: createActivity },
    } as any;

    await executeStatusTransition(tx, {
      leadId: 'lead-1',
      fromStatus: LeadStatus.NEW,
      toStatus: LeadStatus.CONTACTED,
      brokerageId: 'brk-1',
      userId: 'usr-1',
      note: 'Auto first contact note',
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 'lead-1',
        status: LeadStatus.NEW,
        assignedToId: 'usr-1',
      },
      data: {
        status: LeadStatus.CONTACTED,
        lostReason: null,
      },
    });

    expect(createActivity).toHaveBeenCalledWith({
      data: {
        brokerageId: 'brk-1',
        leadId: 'lead-1',
        userId: 'usr-1',
        type: ActivityType.STATUS_CHANGE,
        fromStatus: LeadStatus.NEW,
        toStatus: LeadStatus.CONTACTED,
        content: 'Auto first contact note',
      },
    });
  });

  it('throws ConflictException if conditional update matches 0 records', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const createActivity = jest.fn();

    const tx = {
      lead: { updateMany },
      activity: { create: createActivity },
    } as any;

    await expect(
      executeStatusTransition(tx, {
        leadId: 'lead-1',
        fromStatus: LeadStatus.NEW,
        toStatus: LeadStatus.CONTACTED,
        brokerageId: 'brk-1',
        userId: 'usr-1',
      }),
    ).rejects.toThrow(ConflictException);

    expect(createActivity).not.toHaveBeenCalled();
  });

  it('sets lostReason when toStatus is LOST', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const createActivity = jest.fn().mockResolvedValue({ id: 'act-1' });

    const tx = {
      lead: { updateMany },
      activity: { create: createActivity },
    } as any;

    await executeStatusTransition(tx, {
      leadId: 'lead-1',
      fromStatus: LeadStatus.CONTACTED,
      toStatus: LeadStatus.LOST,
      brokerageId: 'brk-1',
      userId: 'usr-1',
      lostReason: '  Budget too high  ',
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 'lead-1',
        status: LeadStatus.CONTACTED,
        assignedToId: 'usr-1',
      },
      data: {
        status: LeadStatus.LOST,
        lostReason: 'Budget too high',
      },
    });
  });
});

