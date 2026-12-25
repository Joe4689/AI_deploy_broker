import { jest } from '@jest/globals';
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  CallOutcome,
  FollowUpStatus,
  LeadStatus,
  MessageAnalysisStatus,
  Role,
} from '@prisma/client';
import { LeadAccessService } from '../leads/leads.access.service';
import { MessageAnalysisService } from '../m1/message-analysis.service';
import { PrismaService } from '../prisma/prisma.service';
import { ActivitiesService } from './activities.service';
import { CreateActivityDto } from './dto/create-activity.dto';
import { ActivityMapper } from './mappers/activity.mapper';

describe('ActivitiesService (Unit)', () => {
  let service: ActivitiesService;
  let mockPrisma: any;
  let mockAccessService: any;
  let mockMessageAnalysisService: any;
  let mapper: ActivityMapper;

  const mockUser = {
    id: 'user-broker-1',
    role: Role.BROKER,
    brokerageId: 'brk-cairo-1',
  };

  beforeEach(() => {
    mockPrisma = {
      tenant: {
        activity: {
          findMany: jest.fn(),
        },
      },
      tenantTransaction: jest.fn(),
    };

    mockAccessService = {
      findReadable: jest.fn(),
      findWritable: jest.fn(),
    };

    mockMessageAnalysisService = {
      createPending: jest.fn().mockResolvedValue(null),
      analyzeActivity: jest.fn(),
    };

    mapper = new ActivityMapper();

    service = new ActivitiesService(
      mockPrisma as unknown as PrismaService,
      mockAccessService as unknown as LeadAccessService,
      mapper,
      mockMessageAnalysisService as unknown as MessageAnalysisService,
    );
  });

  describe('createActivity', () => {
    it('creates CALL activity, updates lastContactedAt, and auto-transitions NEW lead to CONTACTED', async () => {
      const mockLead = {
        id: 'lead-1',
        status: LeadStatus.NEW,
        brokerageId: 'brk-cairo-1',
        assignedToId: 'user-broker-1',
        lastContactedAt: null,
      };

      const now = new Date('2026-10-24T10:00:00Z');

      const mockCreatedActivity = {
        id: 'act-1',
        brokerageId: 'brk-cairo-1',
        leadId: 'lead-1',
        userId: 'user-broker-1',
        type: ActivityType.CALL,
        direction: ActivityDirection.OUTBOUND,
        callOutcome: CallOutcome.ANSWERED,
        durationSeconds: 120,
        content: 'Call placed',
        fromStatus: null,
        toStatus: null,
        occurredAt: now,
        createdAt: now,
        user: { id: 'user-broker-1', fullName: 'Amr Hassan' },
      };

      const mockUpdatedLead = {
        id: 'lead-1',
        status: LeadStatus.CONTACTED,
        lastContactedAt: now,
        nextFollowUpAt: null,
      };

      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          lead: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            update: jest.fn().mockResolvedValue(mockUpdatedLead),
            findUniqueOrThrow: jest.fn().mockResolvedValue(mockUpdatedLead),
          },
          activity: {
            create: jest.fn().mockResolvedValue(mockCreatedActivity),
          },
        };
        mockAccessService.findWritable.mockResolvedValue(mockLead);
        return cb(tx);
      });

      const dto: CreateActivityDto = {
        type: ActivityType.CALL,
        direction: ActivityDirection.OUTBOUND,
        callOutcome: CallOutcome.ANSWERED,
        durationSeconds: 120,
        content: 'Call placed',
        occurredAt: now.toISOString(),
      };

      const result = await service.createActivity('lead-1', dto, mockUser);

      expect(result.id).toBe('act-1');
      expect(result.type).toBe(ActivityType.CALL);
      expect(result.direction).toBe(ActivityDirection.OUTBOUND);
      expect(result.aiAnalysis).toBeNull();
      expect(result.callOutcome).toBe(CallOutcome.ANSWERED);
      expect(result.lead.status).toBe(LeadStatus.CONTACTED);
      expect(result.lead.lastContactedAt).toEqual(now);
      expect(mockMessageAnalysisService.analyzeActivity).not.toHaveBeenCalled();
    });

    it('creates INBOUND WHATSAPP without updating lastContactedAt or NEW status, and runs M1 after commit', async () => {
      const mockLead = {
        id: 'lead-1',
        status: LeadStatus.NEW,
        brokerageId: 'brk-cairo-1',
        assignedToId: 'user-broker-1',
        lastContactedAt: null,
      };
      const now = new Date('2026-10-24T10:00:00Z');
      const mockCreatedActivity = {
        id: 'act-in-1',
        brokerageId: 'brk-cairo-1',
        leadId: 'lead-1',
        userId: 'user-broker-1',
        type: ActivityType.WHATSAPP,
        direction: ActivityDirection.INBOUND,
        callOutcome: null,
        durationSeconds: null,
        content: 'Client asked price',
        fromStatus: null,
        toStatus: null,
        occurredAt: now,
        createdAt: now,
        user: { id: 'user-broker-1', fullName: 'Amr Hassan' },
      };
      const mockUnchangedLead = {
        id: 'lead-1',
        status: LeadStatus.NEW,
        lastContactedAt: null,
        nextFollowUpAt: null,
      };

      const leadUpdateMany = jest.fn();
      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          lead: {
            updateMany: leadUpdateMany,
            findUniqueOrThrow: jest.fn().mockResolvedValue(mockUnchangedLead),
          },
          activity: {
            create: jest.fn().mockResolvedValue(mockCreatedActivity),
          },
        };
        mockAccessService.findWritable.mockResolvedValue(mockLead);
        return cb(tx);
      });

      mockMessageAnalysisService.createPending.mockResolvedValue('ma-1');
      mockMessageAnalysisService.analyzeActivity.mockResolvedValue({
        id: 'ma-1',
        status: MessageAnalysisStatus.DONE,
        needsReview: false,
      });

      const result = await service.createActivity(
        'lead-1',
        {
          type: ActivityType.WHATSAPP,
          direction: ActivityDirection.INBOUND,
          content: 'Client asked price',
          occurredAt: now.toISOString(),
        },
        mockUser,
      );

      expect(leadUpdateMany).not.toHaveBeenCalled();
      expect(result.direction).toBe(ActivityDirection.INBOUND);
      expect(result.lead.status).toBe(LeadStatus.NEW);
      expect(result.lead.lastContactedAt).toBeNull();
      expect(mockMessageAnalysisService.createPending).toHaveBeenCalledWith(
        expect.anything(),
        {
          brokerageId: 'brk-cairo-1',
          leadId: 'lead-1',
          activityId: 'act-in-1',
        },
      );
      expect(mockMessageAnalysisService.analyzeActivity).toHaveBeenCalledWith(
        'brk-cairo-1',
        'ma-1',
      );
      expect(result.aiAnalysis).toEqual({
        id: 'ma-1',
        status: MessageAnalysisStatus.DONE,
        needsReview: false,
      });
    });

    it('returns aiAnalysis: null and skips M1 when M1 is not configured', async () => {
      const now = new Date('2026-10-24T10:00:00Z');
      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          lead: {
            updateMany: jest.fn(),
            findUniqueOrThrow: jest.fn().mockResolvedValue({
              id: 'lead-1',
              status: LeadStatus.NEW,
              lastContactedAt: null,
              nextFollowUpAt: null,
            }),
          },
          activity: {
            create: jest.fn().mockResolvedValue({
              id: 'act-in-2',
              brokerageId: 'brk-cairo-1',
              leadId: 'lead-1',
              userId: 'user-broker-1',
              type: ActivityType.WHATSAPP,
              direction: ActivityDirection.INBOUND,
              callOutcome: null,
              durationSeconds: null,
              content: 'Hello',
              fromStatus: null,
              toStatus: null,
              occurredAt: now,
              createdAt: now,
              user: { id: 'user-broker-1', fullName: 'Amr Hassan' },
            }),
          },
        };
        mockAccessService.findWritable.mockResolvedValue({
          id: 'lead-1',
          status: LeadStatus.NEW,
          brokerageId: 'brk-cairo-1',
          assignedToId: 'user-broker-1',
        });
        return cb(tx);
      });

      mockMessageAnalysisService.createPending.mockResolvedValue(null);

      const result = await service.createActivity(
        'lead-1',
        {
          type: ActivityType.WHATSAPP,
          direction: ActivityDirection.INBOUND,
          content: 'Hello',
        },
        mockUser,
      );

      expect(result.id).toBe('act-in-2');
      expect(result.aiAnalysis).toBeNull();
      expect(mockMessageAnalysisService.analyzeActivity).not.toHaveBeenCalled();
    });

    it('throws BadRequestException if completeFollowUpId does not exist or does not belong to lead', async () => {
      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          lead: {
            update: jest.fn(),
            findUniqueOrThrow: jest.fn(),
          },
          activity: {
            create: jest.fn().mockResolvedValue({ id: 'act-1' }),
          },
          followUp: {
            findUnique: jest.fn().mockResolvedValue(null), // follow-up not found
          },
        };
        mockAccessService.findWritable.mockResolvedValue({
          id: 'lead-1',
          status: LeadStatus.CONTACTED,
          brokerageId: 'brk-cairo-1',
          assignedToId: 'user-broker-1',
        });
        return cb(tx);
      });

      const dto: CreateActivityDto = {
        type: ActivityType.NOTE,
        content: 'Follow-up done note',
        completeFollowUpId: 'clh1cairo0001000000000099',
      };

      await expect(
        service.createActivity('lead-1', dto, mockUser),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException if the follow-up stopped being PENDING before the conditional update', async () => {
      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          lead: {
            update: jest.fn(),
            findUniqueOrThrow: jest.fn(),
          },
          activity: {
            create: jest.fn().mockResolvedValue({ id: 'act-1' }),
          },
          followUp: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'fu-1',
              leadId: 'lead-1',
              userId: 'user-broker-1',
              status: FollowUpStatus.PENDING,
            }),
            // A concurrent cancel/complete committed first
            updateMany: jest.fn().mockResolvedValue({ count: 0 }),
          },
        };
        mockAccessService.findWritable.mockResolvedValue({
          id: 'lead-1',
          status: LeadStatus.CONTACTED,
          brokerageId: 'brk-cairo-1',
          assignedToId: 'user-broker-1',
        });
        return cb(tx);
      });

      await expect(
        service.createActivity(
          'lead-1',
          {
            type: ActivityType.NOTE,
            content: 'Done',
            completeFollowUpId: 'clh1cairofu00000000000101',
          },
          mockUser,
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('getTimeline', () => {
    it('returns timeline items and nextCursor when there are more items than limit', async () => {
      mockAccessService.findReadable.mockResolvedValue({
        id: 'lead-1',
        assignedToId: 'user-broker-1',
      });

      const items = [
        {
          id: 'act-2',
          brokerageId: 'brk-1',
          leadId: 'lead-1',
          userId: 'usr-1',
          type: ActivityType.NOTE,
          direction: ActivityDirection.OUTBOUND,
          callOutcome: null,
          durationSeconds: null,
          content: 'Note 2',
          fromStatus: null,
          toStatus: null,
          occurredAt: new Date('2026-10-24T12:00:00Z'),
          createdAt: new Date('2026-10-24T12:00:00Z'),
          user: { id: 'usr-1', fullName: 'Broker 1' },
        },
        {
          id: 'act-1',
          brokerageId: 'brk-1',
          leadId: 'lead-1',
          userId: 'usr-1',
          type: ActivityType.NOTE,
          direction: ActivityDirection.OUTBOUND,
          callOutcome: null,
          durationSeconds: null,
          content: 'Note 1',
          fromStatus: null,
          toStatus: null,
          occurredAt: new Date('2026-10-24T10:00:00Z'),
          createdAt: new Date('2026-10-24T10:00:00Z'),
          user: { id: 'usr-1', fullName: 'Broker 1' },
        },
      ];

      // If limit is 1, take: 2 returns 2 items -> hasMore = true
      mockPrisma.tenant.activity.findMany.mockResolvedValue(items);

      const result = await service.getTimeline(
        'lead-1',
        { limit: 1 },
        mockUser,
      );

      expect(result.items.length).toBe(1);
      expect(result.items[0].id).toBe('act-2');
      expect(result.nextCursor).toBeDefined();
    });
  });
});
