import { jest } from '@jest/globals';
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  ActivityType,
  LeadPriority,
  LeadStatus,
  PropertyType,
  Role,
} from '@prisma/client';
import { FieldCryptoService } from '../crypto/field-crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { ChangeLeadStatusDto } from './dto/change-lead-status.dto';
import { GetMyLeadsQueryDto } from './dto/get-my-leads-query.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { LeadAccessService } from './leads.access.service';
import { CURRENT_SCORE_SELECT } from './utils/lead-score.util';
import { LeadsService } from './leads.service';
import { LeadMapper } from './mappers/lead.mapper';

describe('LeadsService (Unit)', () => {
  let service: LeadsService;
  let mockPrisma: any;
  let mockCrypto: any;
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
        lead: {
          count: jest.fn(),
          findMany: jest.fn(),
          groupBy: jest.fn(),
          update: jest.fn(),
        },
      },
      tenantTransaction: jest.fn(),
    };

    mockCrypto = {
      normalizePhone: jest.fn((p: string) => `+20${p.replace(/\D/g, '')}`),
      blindIndex: jest.fn((v: string) => `hash_${v}`),
      decrypt: jest.fn((v: string) => `decrypted_${v}`),
    };

    mockAccessService = {
      findReadable: jest.fn(),
      findWritable: jest.fn(),
    };

    mockMapper = {
      toListItemDto: jest.fn((lead: any) => ({
        id: lead.id,
        fullName: lead.fullName,
      })),
      toDetailDto: jest.fn((lead: any) => ({
        id: lead.id,
        fullName: lead.fullName,
        email: 'decrypted@example.com',
      })),
    };

    service = new LeadsService(
      mockPrisma as unknown as PrismaService,
      mockCrypto as unknown as FieldCryptoService,
      mockAccessService as unknown as LeadAccessService,
      mockMapper as unknown as LeadMapper,
    );
  });

  describe('getMyLeads (Query building & pagination)', () => {
    it('builds query with default sort, user scoping, and returns paginated list', async () => {
      const query: GetMyLeadsQueryDto = {
        page: 1,
        limit: 20,
      };

      mockPrisma.tenant.lead.count.mockResolvedValue(1);
      mockPrisma.tenant.lead.findMany.mockResolvedValue([
        { id: 'lead-1', fullName: 'Lead One' },
      ]);

      const result = await service.getMyLeads(query, mockUser);

      expect(mockPrisma.tenant.lead.count).toHaveBeenCalledWith({
        where: { assignedToId: 'user-broker-1' },
      });
      expect(mockPrisma.tenant.lead.findMany).toHaveBeenCalledWith({
        where: { assignedToId: 'user-broker-1' },
        orderBy: [
          { nextFollowUpAt: { sort: 'asc', nulls: 'last' } },
          { createdAt: 'desc' },
          { id: 'asc' },
        ],
        skip: 0,
        take: 20,
        include: {
          campaign: { select: { id: true, name: true, platform: true } },
          assignedTo: { select: { id: true, fullName: true } },
          currentScore: { select: CURRENT_SCORE_SELECT },
        },
      });
      expect(result.total).toBe(1);
      expect(result.items.length).toBe(1);
    });

    it('builds query with filters: status, priority, propertyType, search, followUp', async () => {
      const query: GetMyLeadsQueryDto = {
        status: [LeadStatus.NEW, LeadStatus.CONTACTED],
        priority: LeadPriority.HIGH,
        propertyType: PropertyType.VILLA,
        search: '0100 123 4567', // phone search
        followUp: 'today',
        page: 2,
        limit: 10,
        sortBy: 'score',
        order: 'desc',
      };

      mockPrisma.tenant.lead.count.mockResolvedValue(0);
      mockPrisma.tenant.lead.findMany.mockResolvedValue([]);

      await service.getMyLeads(query, mockUser);

      const countCall = mockPrisma.tenant.lead.count.mock.calls[0][0];
      expect(countCall.where.assignedToId).toBe('user-broker-1');
      expect(countCall.where.status).toEqual({
        in: [LeadStatus.NEW, LeadStatus.CONTACTED],
      });
      expect(countCall.where.priority).toBe(LeadPriority.HIGH);
      expect(countCall.where.propertyType).toBe(PropertyType.VILLA);
      expect(countCall.where.phoneHash).toBeDefined();
      expect(countCall.where.nextFollowUpAt).toBeDefined();

      const findManyCall = mockPrisma.tenant.lead.findMany.mock.calls[0][0];
      expect(findManyCall.skip).toBe(10);
      expect(findManyCall.take).toBe(10);
      expect(findManyCall.orderBy).toEqual([
        { score: { sort: 'desc', nulls: 'last' } },
        { createdAt: 'desc' },
        { id: 'asc' },
      ]);
    });
  });

  describe('getMyQueueSummary', () => {
    it('returns all 8 status keys with counts and follow-up / newToday metrics', async () => {
      mockPrisma.tenant.lead.groupBy.mockResolvedValue([
        { status: LeadStatus.NEW, _count: { status: 3 } },
        { status: LeadStatus.QUALIFIED, _count: { status: 2 } },
      ]);
      mockPrisma.tenant.lead.count
        .mockResolvedValueOnce(1) // overdueCount
        .mockResolvedValueOnce(2) // dueTodayCount
        .mockResolvedValueOnce(3) // newTodayCount
        .mockResolvedValueOnce(5); // total

      const summary = await service.getMyQueueSummary(mockUser);

      expect(summary.total).toBe(5);
      expect(summary.overdueFollowUps).toBe(1);
      expect(summary.dueToday).toBe(2);
      expect(summary.newToday).toBe(3);
      expect(summary.byStatus.NEW).toBe(3);
      expect(summary.byStatus.QUALIFIED).toBe(2);
      expect(summary.byStatus.CONTACTED).toBe(0);
      expect(summary.byStatus.WON).toBe(0);
      expect(summary.byStatus.LOST).toBe(0);
    });
  });

  describe('updateLead', () => {
    it('rejects budget update when effective budgetMin exceeds budgetMax', async () => {
      const storedLead = {
        id: 'lead-1',
        assignedToId: 'user-broker-1',
        budgetMin: '5000000',
        budgetMax: '10000000',
      };
      mockAccessService.findWritable.mockResolvedValue(storedLead);

      const dto: UpdateLeadDto = {
        budgetMin: 12000000, // exceeds stored max 10,000,000
      };

      await expect(service.updateLead('lead-1', dto, mockUser)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('successfully updates lead fields when valid', async () => {
      const storedLead = {
        id: 'lead-1',
        assignedToId: 'user-broker-1',
        budgetMin: '5000000',
        budgetMax: '10000000',
      };
      mockAccessService.findWritable.mockResolvedValue(storedLead);
      mockPrisma.tenant.lead.update.mockResolvedValue({
        ...storedLead,
        budgetMin: 6000000,
        budgetMax: 9000000,
      });

      const dto: UpdateLeadDto = {
        budgetMin: 6000000,
        budgetMax: 9000000,
        preferredAreas: ['New Cairo', 'New Cairo'],
      };

      await service.updateLead('lead-1', dto, mockUser);

      expect(mockPrisma.tenant.lead.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'lead-1', assignedToId: 'user-broker-1' },
          data: expect.objectContaining({
            budgetMin: 6000000,
            budgetMax: 9000000,
            preferredAreas: ['New Cairo'],
          }),
        }),
      );
    });
  });

  describe('changeLeadStatus', () => {
    it('rejects transition to the same status with 400', async () => {
      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          lead: { updateMany: jest.fn() },
          activity: { create: jest.fn() },
        };
        mockAccessService.findWritable.mockResolvedValue({
          id: 'lead-1',
          status: LeadStatus.NEW,
          assignedToId: 'user-broker-1',
        });
        return cb(tx);
      });

      const dto: ChangeLeadStatusDto = {
        status: LeadStatus.NEW,
      };

      await expect(
        service.changeLeadStatus('lead-1', dto, mockUser),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects invalid transition (e.g. NEW -> WON)', async () => {
      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {};
        mockAccessService.findWritable.mockResolvedValue({
          id: 'lead-1',
          status: LeadStatus.NEW,
          assignedToId: 'user-broker-1',
        });
        return cb(tx);
      });

      const dto: ChangeLeadStatusDto = {
        status: LeadStatus.WON,
      };

      await expect(
        service.changeLeadStatus('lead-1', dto, mockUser),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException (409) if conditional updateMany count is 0', async () => {
      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          lead: {
            updateMany: jest.fn().mockResolvedValue({ count: 0 }),
          },
        };
        mockAccessService.findWritable.mockResolvedValue({
          id: 'lead-1',
          status: LeadStatus.NEW,
          assignedToId: 'user-broker-1',
        });
        return cb(tx);
      });

      const dto: ChangeLeadStatusDto = {
        status: LeadStatus.CONTACTED,
      };

      await expect(
        service.changeLeadStatus('lead-1', dto, mockUser),
      ).rejects.toThrow(ConflictException);
    });

    it('records STATUS_CHANGE activity on successful transition', async () => {
      let createdActivity: any = null;
      mockPrisma.tenantTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          lead: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            findUniqueOrThrow: jest.fn().mockResolvedValue({
              id: 'lead-1',
              status: LeadStatus.CONTACTED,
              brokerageId: 'brk-cairo-1',
            }),
          },
          activity: {
            create: jest.fn().mockImplementation((args) => {
              createdActivity = args.data;
              return Promise.resolve(args.data);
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

      const dto: ChangeLeadStatusDto = {
        status: LeadStatus.CONTACTED,
        note: 'Called client',
      };

      await service.changeLeadStatus('lead-1', dto, mockUser);

      expect(createdActivity).toBeDefined();
      expect(createdActivity.type).toBe(ActivityType.STATUS_CHANGE);
      expect(createdActivity.fromStatus).toBe(LeadStatus.NEW);
      expect(createdActivity.toStatus).toBe(LeadStatus.CONTACTED);
      expect(createdActivity.content).toBe('Called client');
      expect(createdActivity.userId).toBe('user-broker-1');
    });
  });
});
