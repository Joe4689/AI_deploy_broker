import { jest } from '@jest/globals';
import { FollowUpStatus } from '@prisma/client';
import { recomputeLeadNextFollowUp } from './recompute-next-follow-up.util';

describe('recomputeLeadNextFollowUp', () => {
  it('updates lead.nextFollowUpAt to the earliest PENDING follow-up dueAt', async () => {
    const earliestDueAt = new Date('2026-11-01T10:00:00Z');
    const findFirstMock = jest.fn().mockResolvedValue({ dueAt: earliestDueAt });
    const updateMock = jest.fn().mockResolvedValue({ id: 'lead-1', nextFollowUpAt: earliestDueAt });

    const tx = {
      followUp: { findFirst: findFirstMock },
      lead: { update: updateMock },
    } as any;

    const result = await recomputeLeadNextFollowUp(tx, 'lead-1');

    expect(findFirstMock).toHaveBeenCalledWith({
      where: {
        leadId: 'lead-1',
        status: FollowUpStatus.PENDING,
      },
      orderBy: {
        dueAt: 'asc',
      },
      select: {
        dueAt: true,
      },
    });

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: 'lead-1' },
      data: { nextFollowUpAt: earliestDueAt },
    });

    expect(result).toBe(earliestDueAt);
  });

  it('sets lead.nextFollowUpAt to null when there are no PENDING follow-ups', async () => {
    const findFirstMock = jest.fn().mockResolvedValue(null);
    const updateMock = jest.fn().mockResolvedValue({ id: 'lead-1', nextFollowUpAt: null });

    const tx = {
      followUp: { findFirst: findFirstMock },
      lead: { update: updateMock },
    } as any;

    const result = await recomputeLeadNextFollowUp(tx, 'lead-1');

    expect(findFirstMock).toHaveBeenCalledWith({
      where: {
        leadId: 'lead-1',
        status: FollowUpStatus.PENDING,
      },
      orderBy: {
        dueAt: 'asc',
      },
      select: {
        dueAt: true,
      },
    });

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: 'lead-1' },
      data: { nextFollowUpAt: null },
    });

    expect(result).toBeNull();
  });
});
