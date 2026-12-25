import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { LeadStatus, OfferStatus, Role } from '@prisma/client';
import { DealsService } from './deals.service';
import { ContractDocumentMapper } from './mappers/contract-document.mapper';
import { DealMapper } from './mappers/deal.mapper';

describe('DealsService (Unit)', () => {
  let service: DealsService;
  let mockPrisma: any;
  let mockLeadAccess: any;
  let mockDealsAccess: any;
  let mockStorage: any;
  const dealMapper = new DealMapper();
  const contractDocumentMapper = new ContractDocumentMapper();

  const user = {
    id: 'usr-broker-1',
    role: Role.BROKER,
    brokerageId: 'brk-1',
  };

  beforeEach(() => {
    mockPrisma = {
      tenantTransaction: jest.fn(async (fn: any) => fn(mockTx)),
      tenant: {
        deal: {
          findUnique: jest.fn(),
          findMany: jest.fn(),
          count: jest.fn(),
          aggregate: jest.fn(),
        },
        contractDocument: {
          create: jest.fn(),
          count: jest.fn(),
          findMany: jest.fn(),
          findUnique: jest.fn(),
          delete: jest.fn(),
        },
      },
    };

    mockLeadAccess = {
      findReadable: jest.fn(),
      findWritable: jest.fn(),
    };

    mockDealsAccess = {
      findReadableDeal: jest.fn(),
      findWritableDeal: jest.fn(),
      findDealDocumentForUploader: jest.fn(),
      findDealDocumentForReader: jest.fn(),
    };

    mockStorage = {
      isConfigured: jest.fn().mockReturnValue(true),
      createPresignedPut: jest.fn(),
      createPresignedGet: jest.fn(),
      headObject: jest.fn(),
      readFirstBytes: jest.fn(),
      deleteObject: jest.fn(),
    };

    service = new DealsService(
      mockPrisma,
      mockLeadAccess,
      mockDealsAccess,
      mockStorage,
      dealMapper,
      contractDocumentMapper,
    );
  });

  const mockTx: any = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    deal: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    offer: {
      findUnique: jest.fn(),
    },
    lead: {
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    activity: {
      create: jest.fn().mockResolvedValue({ id: 'act-1' }),
    },
    followUp: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    siteVisit: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    contractDocument: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn(),
    },
  };

  it('createDeal rejects when lead is not in NEGOTIATION', async () => {
    mockTx.deal.findUnique.mockResolvedValue(null);
    mockLeadAccess.findWritable.mockResolvedValue({
      id: 'lead-1',
      status: LeadStatus.CONTACTED,
      brokerageId: 'brk-1',
    });

    await expect(
      service.createDeal(
        'lead-1',
        {
          offerId: 'clh1cairooff0000000000003',
          signedAt: new Date().toISOString(),
        },
        user,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('createDeal rejects when deal already exists for lead (409)', async () => {
    mockTx.deal.findUnique.mockResolvedValue({ id: 'existing-deal' });
    mockLeadAccess.findWritable.mockResolvedValue({
      id: 'lead-1',
      status: LeadStatus.NEGOTIATION,
      brokerageId: 'brk-1',
    });

    await expect(
      service.createDeal(
        'lead-1',
        {
          offerId: 'clh1cairooff0000000000003',
          signedAt: new Date().toISOString(),
        },
        user,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('createDeal rejects when offer is not ACCEPTED (400)', async () => {
    mockTx.deal.findUnique.mockResolvedValue(null);
    mockLeadAccess.findWritable.mockResolvedValue({
      id: 'lead-1',
      status: LeadStatus.NEGOTIATION,
      brokerageId: 'brk-1',
    });
    mockTx.offer.findUnique.mockResolvedValue({
      id: 'offer-1',
      leadId: 'lead-1',
      status: OfferStatus.PROPOSED,
      property: { id: 'prop-1', title: 'Villa' },
    });

    await expect(
      service.createDeal(
        'lead-1',
        {
          offerId: 'clh1cairooff0000000000003',
          signedAt: new Date().toISOString(),
        },
        user,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('upload-url rejects with 503 when storage is not configured', async () => {
    mockStorage.isConfigured.mockReturnValue(false);
    mockDealsAccess.findWritableDeal.mockResolvedValue({ id: 'deal-1' });

    await expect(
      service.getUploadUrl(
        'deal-1',
        {
          fileName: 'contract.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1024,
        },
        user,
      ),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('upload-url rejects with 400 when document limit is exceeded', async () => {
    mockDealsAccess.findWritableDeal.mockResolvedValue({ id: 'deal-1' });
    // No expired pending uploads to purge
    mockPrisma.tenant.contractDocument.findMany = jest
      .fn()
      .mockResolvedValue([]) as any;
    // Limits are checked inside the deal-locked transaction
    const create = jest.fn();
    mockPrisma.tenantTransaction = jest.fn(async (cb: any) =>
      cb({
        $executeRaw: jest.fn().mockResolvedValue(1),
        contractDocument: {
          count: jest.fn().mockResolvedValue(20),
          create,
        },
      }),
    ) as any;

    await expect(
      service.getUploadUrl(
        'deal-1',
        {
          fileName: 'contract.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1024,
        },
        user,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });
});
