import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { FollowUpStatus, FollowUpType, Role } from '@prisma/client';
import { LeadAccessService } from '../leads/leads.access.service';
import { PrismaService } from '../prisma/prisma.service';
import { FollowUpsService } from './follow-ups.service';
import { FollowUpMapper } from './mappers/follow-up.mapper';

describe('FollowUpsService (Unit)', () => {
  let service: FollowUpsService;
  let mockPrisma: any;
  let mockAccessService: any;
  let mockMapper: any;

  const mockUser = {
    id: 'user-broker-1',
    role: Role.BROKER,
    brokerageId: 'brk-cairo-1',
  };

  beforeEach(() => {
    mockPrisma = {
      tenant: {
        followUp: {
          findUnique: jest.fn(),
          findMany: jest.fn(),
          count: jest.fn(),
        },
      },
      tenantTransaction: jest.fn(),
    };

    mockAccessService = {
      findReadable: jest.fn(),
      findWritable: jest.fn(),
    };

    mockMapper = {
      toDto: jest.fn((fu: any) => ({
        id: fu.id,
        leadId: fu.leadId,
        type: fu.type,
        dueAt: fu.dueAt,
        status: fu.status,
      })),
      toAgendaItemDto: jest.fn((fu: any) => ({
        id: fu.id,
        leadId: fu.leadId,
        type: fu.type,
        dueAt: fu.dueAt,
        status: fu.status,
        lead: {
          id: fu.lead.id,
          fullName: fu.lead.fullName,
          phone: '+201001234567',
          status: fu.lead.status,
        },
      })),
    };

    service = new FollowUpsService(
      mockPrisma as unknown as PrismaService,
      mockAccessService as unknown as LeadAccessService,
      mockMapper as unknown as FollowUpMapper,
    );
  });

  describe('createFollowUp', () => {
    it('creates follow-up and recomputes nextFollowUpAt', async () => {
      const mockLead = {
        id: 'lead-1',
        brokerageId: 'brk-cairo-1',
        assignedToId: 'user-broker-1',
      };

      const dueAt = new Date('2026-10-26T10:00:00Z');

      const mockCreated = {
        id: 'fu-1',
        leadId: 'lead-1',
        type: FollowUpType.CALL,
        dueAt,
        status: FollowUpStatus.PENDING,
        user: { id: 'user-broker-1', fullName: 'Amr Hassan' },
      };

      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(1),
          followUp: {
            count: jest.fn().mockResolvedValue(2),
            create: jest.fn().mockResolvedValue(mockCreated),
            findFirst: jest.fn().mockResolvedValue({ dueAt }),
          },
          lead: {
            update: jest
              .fn()
              .mockResolvedValue({ id: 'lead-1', nextFollowUpAt: dueAt }),
          },
        };
        mockAccessService.findWritable.mockResolvedValue(mockLead);
        return cb(tx);
      });

      const result = await service.createFollowUp(
        'lead-1',
        { type: FollowUpType.CALL, dueAt: dueAt.toISOString() },
        mockUser,
      );

      expect(result.id).toBe('fu-1');
      expect(result.type).toBe(FollowUpType.CALL);
    });

    it('rejects creation if lead already has 20 pending follow-ups', async () => {
      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(1),
          followUp: {
            count: jest.fn().mockResolvedValue(20),
          },
        };
        mockAccessService.findWritable.mockResolvedValue({
          id: 'lead-1',
          brokerageId: 'brk-cairo-1',
          assignedToId: 'user-broker-1',
        });
        return cb(tx);
      });

      await expect(
        service.createFollowUp(
          'lead-1',
          {
            type: FollowUpType.CALL,
            dueAt: new Date(Date.now() + 3600000).toISOString(),
          },
          mockUser,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // The write paths read and update inside one tenant transaction; this builds that tx client.
  const mockPendingTx = (
    followUp: Record<string, unknown> | null,
    updateCount = 1,
    onActivity?: (data: any) => void,
  ) => {
    mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        followUp: {
          findUnique: jest.fn().mockResolvedValue(followUp),
          updateMany: jest.fn().mockResolvedValue({ count: updateCount }),
          findUniqueOrThrow: jest.fn().mockResolvedValue({
            ...followUp,
            status: FollowUpStatus.DONE,
            completedAt: new Date(),
            user: { id: 'user-broker-1', fullName: 'Amr' },
          }),
          findFirst: jest.fn().mockResolvedValue(null),
        },
        activity: {
          create: jest.fn().mockImplementation((args: any) => {
            onActivity?.(args.data);
            return Promise.resolve(args.data);
          }),
        },
        lead: {
          update: jest
            .fn()
            .mockResolvedValue({ id: 'lead-1', nextFollowUpAt: null }),
        },
      };
      return cb(tx);
    });
  };

  const pendingFollowUp = {
    id: 'fu-1',
    brokerageId: 'brk-cairo-1',
    leadId: 'lead-1',
    userId: 'user-broker-1',
    status: FollowUpStatus.PENDING,
    lead: { assignedToId: 'user-broker-1' },
  };

  describe('updateFollowUp', () => {
    it('throws NotFoundException if caller is not the owner or caller is no longer lead assignee', async () => {
      mockPendingTx({ ...pendingFollowUp, userId: 'other-user' });

      await expect(
        service.updateFollowUp('fu-1', { note: 'new note' }, mockUser),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException if follow-up is not PENDING', async () => {
      mockPendingTx({ ...pendingFollowUp, status: FollowUpStatus.DONE });

      await expect(
        service.updateFollowUp('fu-1', { note: 'new note' }, mockUser),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException if the follow-up stopped being PENDING before the conditional update', async () => {
      mockPendingTx(pendingFollowUp, 0);

      await expect(
        service.updateFollowUp('fu-1', { note: 'new note' }, mockUser),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('completeFollowUp', () => {
    it('marks follow-up DONE and creates NOTE activity if note is provided', async () => {
      let activityCreated: any = null;
      mockPendingTx(pendingFollowUp, 1, (data) => {
        activityCreated = data;
      });

      const result = await service.completeFollowUp(
        'fu-1',
        { note: 'Completed and lead answered' },
        mockUser,
      );

      expect(result.status).toBe(FollowUpStatus.DONE);
      expect(activityCreated).toBeDefined();
      expect(activityCreated.type).toBe('NOTE');
      expect(activityCreated.content).toBe('Completed and lead answered');
    });
  });
});
