import { jest } from '@jest/globals';
import { NotificationsService } from '../../notifications/notifications.service';
import { BrokeragesDirectory } from '../../prisma/brokerages-directory.service';
import { PrismaService } from '../../prisma/prisma.service';
import { LeadRotationService } from './lead-rotation.service';

describe('LeadRotationService', () => {
  it('keeps rotating the rest of the batch when one lead fails', async () => {
    const now = new Date('2026-11-27T14:00:00+02:00');
    const assignedAt = new Date('2026-11-27T10:00:00+02:00');
    const tenantClient = {
      brokerage: {
        findUnique: jest.fn(async () => ({ freshLeadLifetimeMinutes: 60 })),
      },
      lead: {
        findMany: jest.fn(async () => [
          { id: 'lead-a', assignedAt },
          { id: 'lead-b', assignedAt },
        ]),
      },
    };
    const prisma = {
      withTenant: () => tenantClient,
      tenantTransactionFor: jest.fn(
        async (_id: string, fn: (tx: unknown) => Promise<unknown>) =>
          fn({ $queryRaw: async () => [{ id: 'lead-a' }, { id: 'lead-b' }] }),
      ),
    } as unknown as PrismaService;
    const directory = {
      listActiveIds: async () => ['brk-1'],
    } as unknown as BrokeragesDirectory;
    const notify = jest.fn(async () => undefined);
    const notifications = { notify } as unknown as NotificationsService;

    const service = new LeadRotationService(prisma, directory, notifications);
    const rotateSingle = jest
      .spyOn(
        service as unknown as {
          rotateSingleLead: (...args: unknown[]) => Promise<unknown>;
        },
        'rotateSingleLead',
      )
      .mockRejectedValueOnce(new Error('constraint violation'))
      .mockResolvedValueOnce({
        activityId: 'act-1',
        leadId: 'lead-b',
        leadName: 'Lead B',
        fromUserId: 'usr-1',
        toUserId: 'usr-2',
        kind: 'LEAD_WITHDRAWN',
      });

    await service.rotateExpiredLeads(now);

    expect(rotateSingle).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledTimes(2);
  });
});
