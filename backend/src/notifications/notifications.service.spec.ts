import { jest } from '@jest/globals';
import { NotificationType } from '@prisma/client';
import { BrokeragesDirectory } from '../prisma/brokerages-directory.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationMapper } from './mappers/notification.mapper';
import { NotificationsService } from './notifications.service';

describe('NotificationsService (Unit)', () => {
  let service: NotificationsService;
  let mockPrisma: any;
  let mockBrokeragesDirectory: any;
  let mockMapper: any;
  let mockTenantClient: any;

  beforeEach(() => {
    mockTenantClient = {
      notification: {
        createMany: jest.fn().mockResolvedValue({ count: 1 } as never),
        findMany: jest.fn().mockResolvedValue([] as never),
        findUnique: jest.fn().mockResolvedValue(null as never),
        update: jest.fn().mockResolvedValue({} as never),
        updateMany: jest.fn().mockResolvedValue({ count: 0 } as never),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 } as never),
        count: jest.fn().mockResolvedValue(0 as never),
      },
      followUp: {
        findMany: jest.fn().mockResolvedValue([] as never),
      },
      siteVisit: {
        findMany: jest.fn().mockResolvedValue([] as never),
      },
      coachingActionItem: {
        findMany: jest.fn().mockResolvedValue([] as never),
      },
    };

    mockPrisma = {
      tenant: mockTenantClient,
      withTenant: jest.fn().mockReturnValue(mockTenantClient),
    };

    mockBrokeragesDirectory = {
      listActiveIds: jest.fn().mockResolvedValue(['brk-1', 'brk-2'] as never),
      listAllIds: jest
        .fn()
        .mockResolvedValue(['brk-1', 'brk-2', 'brk-inactive'] as never),
    };

    mockMapper = {
      toDto: jest.fn((n: any) => ({ id: n.id, title: n.title })),
    };

    service = new NotificationsService(
      mockPrisma as unknown as PrismaService,
      mockBrokeragesDirectory as unknown as BrokeragesDirectory,
      mockMapper as unknown as NotificationMapper,
    );
  });

  describe('notify', () => {
    it('uses createMany with skipDuplicates: true', async () => {
      await service.notify({
        userId: 'usr-1',
        brokerageId: 'brk-1',
        type: NotificationType.LEAD_ASSIGNED,
        title: 'Lead Assigned',
        body: 'Lead John Doe was assigned to you',
        leadId: 'lead-1',
        dedupeKey: 'LEAD_ASSIGNED:lead-1:usr-1',
      });

      expect(mockPrisma.withTenant).toHaveBeenCalledWith('brk-1');
      expect(mockTenantClient.notification.createMany).toHaveBeenCalledTimes(1);
      expect(mockTenantClient.notification.createMany).toHaveBeenCalledWith({
        data: [
          {
            brokerageId: 'brk-1',
            userId: 'usr-1',
            type: NotificationType.LEAD_ASSIGNED,
            title: 'Lead Assigned',
            body: 'Lead John Doe was assigned to you',
            leadId: 'lead-1',
            entityId: null,
            dedupeKey: 'LEAD_ASSIGNED:lead-1:usr-1',
          },
        ],
        skipDuplicates: true,
      });
    });
  });

  describe('purgeOld', () => {
    it('iterates every brokerage, including inactive ones', async () => {
      await service.purgeOld(new Date('2026-10-24T10:00:00.000Z'));

      expect(mockBrokeragesDirectory.listAllIds).toHaveBeenCalled();
      expect(mockBrokeragesDirectory.listActiveIds).not.toHaveBeenCalled();
      expect(mockPrisma.withTenant).toHaveBeenCalledWith('brk-inactive');
    });
  });

  describe('generateDueReminders error handling', () => {
    it('continues processing remaining brokerages if one brokerage query fails', async () => {
      mockPrisma.withTenant.mockImplementation((brokerageId: string) => {
        if (brokerageId === 'brk-1') {
          throw new Error('Database connection failed for tenant');
        }
        return mockTenantClient;
      });

      await expect(
        service.generateDueReminders(new Date()),
      ).resolves.not.toThrow();

      // Verified brk-2 was still attempted
      expect(mockPrisma.withTenant).toHaveBeenCalledWith('brk-2');
    });
  });
});
