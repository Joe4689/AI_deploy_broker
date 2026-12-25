import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivityType,
  LeadPriority,
  LeadStatus,
  OfferStatus,
  Prisma,
  Role,
  User,
} from '@prisma/client';
import { LeadAccessService } from '../leads/leads.access.service';
import { PrismaService } from '../prisma/prisma.service';
import { ClientOfferResponse } from './dto/client-response.dto';
import { OfferMapper } from './mappers/offer.mapper';
import { OffersService } from './offers.service';

describe('OffersService (Unit)', () => {
  let service: OffersService;
  let prisma: jest.Mocked<PrismaService>;
  let leadAccessService: jest.Mocked<LeadAccessService>;
  let mapper: OfferMapper;

  const mockUser: User = {
    id: 'usr-broker-1',
    email: 'broker1@cairoprime.com',
    fullName: 'Karim Mansour',
    role: Role.BROKER,
    seniority: 'JUNIOR',
    brokerageId: 'brk-cairo-1',
    passwordHash: 'hash',
    phone: null,
    teamId: null,
    failedLoginCount: 0,
    lockedUntil: null,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockProperty = {
    id: 'clh1cairoprop000000000001',
    brokerageId: 'brk-cairo-1',
    projectId: 'clh1cairoproj000000000001',
    title: 'Palm Hills Villa',
    project: {
      id: 'clh1cairoproj000000000001',
      name: 'Palm Hills New Cairo',
      developerName: 'Palm Hills',
    },
  };

  const mockLead = {
    id: 'clh1cairo0001000000000005',
    fullName: 'Sherif Radwan',
    phoneEncrypted: 'enc',
    phoneHash: 'hash',
    emailEncrypted: null,
    emailHash: null,
    status: LeadStatus.SITE_VISIT,
    priority: LeadPriority.HIGH,
    score: null,
    budgetMin: null,
    budgetMax: null,
    preferredAreas: [],
    propertyType: null,
    notes: null,
    lostReason: null,
    brokerageId: 'brk-cairo-1',
    campaignId: null,
    assignedToId: 'usr-broker-1',
    assignedAt: new Date(),
    lastContactedAt: null,
    nextFollowUpAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    prisma = {
      tenantTransaction: jest.fn(),
      tenant: {
        offer: {
          findMany: jest.fn(),
          findUnique: jest.fn(),
        },
      },
    } as any;

    leadAccessService = {
      findWritable: jest.fn(),
      findReadable: jest.fn(),
    } as any;

    mapper = new OfferMapper();
    service = new OffersService(prisma, leadAccessService, mapper);
  });

  describe('createOffer', () => {
    it('rejects offer creation on a lead in WON or LOST status', async () => {
      prisma.tenantTransaction.mockImplementation(async (callback) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(1),
        } as any;
        return callback(tx);
      });

      leadAccessService.findWritable.mockResolvedValue({
        ...mockLead,
        status: LeadStatus.WON,
      });

      await expect(
        service.createOffer(
          mockLead.id,
          {
            propertyId: mockProperty.id,
            areaSqm: 180,
            totalPrice: 10_000_000,
            downPaymentAmount: 1_500_000,
            installmentYears: 8,
          },
          mockUser,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects offer creation if property does not exist in tenant', async () => {
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        property: {
          findUnique: jest.fn().mockResolvedValue(null),
        },
      } as any;

      prisma.tenantTransaction.mockImplementation(async (callback) => {
        return callback(tx);
      });

      leadAccessService.findWritable.mockResolvedValue(mockLead);

      await expect(
        service.createOffer(
          mockLead.id,
          {
            propertyId: 'foreign-prop-id',
            areaSqm: 180,
            totalPrice: 10_000_000,
            downPaymentAmount: 1_500_000,
            installmentYears: 8,
          },
          mockUser,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects offer creation if lead already has an ACCEPTED offer', async () => {
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        property: {
          findUnique: jest.fn().mockResolvedValue(mockProperty),
        },
        offer: {
          findFirst: jest
            .fn()
            .mockResolvedValue({ id: 'existing-accepted-id' }),
        },
      } as any;

      prisma.tenantTransaction.mockImplementation(async (callback) => {
        return callback(tx);
      });

      leadAccessService.findWritable.mockResolvedValue(mockLead);

      await expect(
        service.createOffer(
          mockLead.id,
          {
            propertyId: mockProperty.id,
            areaSqm: 180,
            totalPrice: 10_000_000,
            downPaymentAmount: 1_500_000,
            installmentYears: 8,
          },
          mockUser,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('creates version 1, supersedes older proposed offers, transitions lead to NEGOTIATION and creates activity', async () => {
      const tx = {
        property: {
          findUnique: jest.fn().mockResolvedValue(mockProperty),
        },
        offer: {
          findFirst: jest.fn().mockResolvedValue(null),
          aggregate: jest.fn().mockResolvedValue({ _max: { version: null } }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          create: jest.fn().mockResolvedValue({
            id: 'offer-1',
            brokerageId: mockLead.brokerageId,
            leadId: mockLead.id,
            propertyId: mockProperty.id,
            createdById: mockUser.id,
            version: 1,
            unitCode: 'B12-304',
            floor: 3,
            areaSqm: 180,
            totalPrice: new Prisma.Decimal('10500000.00'),
            downPaymentAmount: new Prisma.Decimal('1575000.00'),
            installmentYears: 8,
            discountPercent: null,
            maintenanceDeposit: null,
            deliveryDate: null,
            paymentPlanNotes: null,
            status: OfferStatus.PROPOSED,
            clientResponseNote: null,
            respondedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            property: mockProperty,
            createdBy: {
              id: mockUser.id,
              fullName: mockUser.fullName,
            },
          }),
        },
        lead: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        activity: {
          create: jest.fn().mockResolvedValue({ id: 'act-1' }),
        },
        $executeRaw: jest.fn().mockResolvedValue(1),
      } as any;

      prisma.tenantTransaction.mockImplementation(async (callback) => {
        return callback(tx);
      });

      leadAccessService.findWritable.mockResolvedValue(mockLead);

      const result = await service.createOffer(
        mockLead.id,
        {
          propertyId: mockProperty.id,
          unitCode: 'B12-304',
          floor: 3,
          areaSqm: 180,
          totalPrice: 10_500_000,
          downPaymentAmount: 1_575_000,
          installmentYears: 8,
        },
        mockUser,
      );

      expect(result.version).toBe(1);
      expect(result.status).toBe(OfferStatus.PROPOSED);
      expect(tx.$executeRaw).toHaveBeenCalled();
      expect(tx.offer.updateMany).toHaveBeenCalledWith({
        where: {
          leadId: mockLead.id,
          propertyId: mockProperty.id,
          status: OfferStatus.PROPOSED,
        },
        data: {
          status: OfferStatus.SUPERSEDED,
        },
      });
      // Lead transitioned from SITE_VISIT to NEGOTIATION
      expect(tx.lead.updateMany).toHaveBeenCalled();
      // Activity OFFER created
      expect(tx.activity.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: ActivityType.OFFER,
            leadId: mockLead.id,
          }),
        }),
      );
    });
  });

  describe('respondToOffer', () => {
    it('throws 404 if caller is not assignee', async () => {
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        offer: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'offer-1',
            lead: { assignedToId: 'other-user', brokerageId: 'brk-1' },
            status: OfferStatus.PROPOSED,
          }),
        },
      } as any;

      prisma.tenantTransaction.mockImplementation(async (callback) => {
        return callback(tx);
      });

      await expect(
        service.respondToOffer(
          'offer-1',
          { response: ClientOfferResponse.ACCEPTED },
          mockUser,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws 400 if offer is not in PROPOSED status', async () => {
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        offer: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'offer-1',
            lead: { assignedToId: mockUser.id, brokerageId: 'brk-1' },
            status: OfferStatus.ACCEPTED,
          }),
        },
      } as any;

      prisma.tenantTransaction.mockImplementation(async (callback) => {
        return callback(tx);
      });

      await expect(
        service.respondToOffer(
          'offer-1',
          { response: ClientOfferResponse.ACCEPTED },
          mockUser,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws 409 if offer was concurrently modified', async () => {
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        offer: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'offer-1',
            leadId: 'lead-1',
            lead: { assignedToId: mockUser.id, brokerageId: 'brk-1' },
            status: OfferStatus.PROPOSED,
            property: mockProperty,
            createdBy: { id: mockUser.id, fullName: mockUser.fullName },
          }),
          findFirst: jest.fn().mockResolvedValue(null),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }), // 0 updated -> conflict
        },
      } as any;

      prisma.tenantTransaction.mockImplementation(async (callback) => {
        return callback(tx);
      });

      await expect(
        service.respondToOffer(
          'offer-1',
          { response: ClientOfferResponse.ACCEPTED },
          mockUser,
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('withdrawOffer', () => {
    it('throws 400 if offer is already WITHDRAWN or REJECTED', async () => {
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        offer: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'offer-1',
            leadId: 'lead-1',
            lead: { assignedToId: mockUser.id, brokerageId: 'brk-1' },
            status: OfferStatus.WITHDRAWN,
          }),
        },
      } as any;

      prisma.tenantTransaction.mockImplementation(async (callback) => {
        return callback(tx);
      });

      await expect(
        service.withdrawOffer(
          'offer-1',
          { reason: 'Customer changed mind completely' },
          mockUser,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it.each([LeadStatus.WON, LeadStatus.LOST])(
      'throws 400 when the lead is %s (offers of a closed lead are frozen)',
      async (leadStatus) => {
        const updateMany = jest.fn();
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(1),
          offer: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'offer-1',
              leadId: 'lead-1',
              lead: {
                assignedToId: mockUser.id,
                brokerageId: 'brk-1',
                status: leadStatus,
              },
              status: OfferStatus.ACCEPTED,
            }),
            updateMany,
          },
        } as any;

        prisma.tenantTransaction.mockImplementation(async (callback) => {
          return callback(tx);
        });

        await expect(
          service.withdrawOffer(
            'offer-1',
            { reason: 'Trying to undo a closed deal' },
            mockUser,
          ),
        ).rejects.toThrow(BadRequestException);
        expect(updateMany).not.toHaveBeenCalled();
      },
    );

    it('successfully withdraws a PROPOSED or ACCEPTED offer', async () => {
      const updatedOffer = {
        id: 'offer-1',
        leadId: 'lead-1',
        brokerageId: 'brk-1',
        propertyId: mockProperty.id,
        createdById: mockUser.id,
        version: 1,
        unitCode: null,
        floor: null,
        areaSqm: 100,
        totalPrice: new Prisma.Decimal('5000000.00'),
        downPaymentAmount: new Prisma.Decimal('5000000.00'),
        installmentYears: 0,
        discountPercent: null,
        maintenanceDeposit: null,
        deliveryDate: null,
        paymentPlanNotes: null,
        status: OfferStatus.WITHDRAWN,
        clientResponseNote: null,
        respondedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        property: mockProperty,
        createdBy: { id: mockUser.id, fullName: mockUser.fullName },
      };

      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        offer: {
          findUnique: jest.fn().mockResolvedValue({
            ...updatedOffer,
            status: OfferStatus.ACCEPTED,
            lead: { assignedToId: mockUser.id, brokerageId: 'brk-1' },
          }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          findUniqueOrThrow: jest.fn().mockResolvedValue(updatedOffer),
        },
        activity: {
          create: jest.fn().mockResolvedValue({ id: 'act-withdraw' }),
        },
      } as any;

      prisma.tenantTransaction.mockImplementation(async (callback) => {
        return callback(tx);
      });

      const result = await service.withdrawOffer(
        'offer-1',
        { reason: 'Client cancelled contract negotiation' },
        mockUser,
      );

      expect(result.status).toBe(OfferStatus.WITHDRAWN);
      expect(tx.activity.create).toHaveBeenCalled();
    });
  });
});
