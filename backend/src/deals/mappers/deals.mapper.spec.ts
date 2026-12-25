import { ContractDocumentStatus, Prisma } from '@prisma/client';
import { ContractDocumentMapper } from './contract-document.mapper';
import { DealMapper, DealWithFullRelations, DealWithListItemRelations } from './deal.mapper';

describe('Deals Mappers', () => {
  const contractDocumentMapper = new ContractDocumentMapper();
  const dealMapper = new DealMapper();

  describe('ContractDocumentMapper', () => {
    it('maps contract document to DTO strictly without storageKey', () => {
      const mockDocument = {
        id: 'cldoc00000000000000000001',
        brokerageId: 'brk-cairo-1',
        dealId: 'cldeal000000000000000001',
        uploadedById: 'usr-cairo-1',
        storageKey: 'brokerages/brk-cairo-1/deals/cldeal000000000000000001/uuid.pdf',
        fileName: 'contract-v1.pdf',
        contentType: 'application/pdf',
        sizeBytes: 1048576,
        status: ContractDocumentStatus.UPLOADED,
        uploadedAt: new Date('2026-10-24T10:05:00.000Z'),
        createdAt: new Date('2026-10-24T10:00:00.000Z'),
        uploadedBy: {
          id: 'usr-cairo-1',
          fullName: 'Amr Hassan',
        },
      };

      const dto = contractDocumentMapper.toDto(mockDocument);

      expect(dto.id).toBe(mockDocument.id);
      expect(dto.fileName).toBe(mockDocument.fileName);
      expect(dto.contentType).toBe(mockDocument.contentType);
      expect(dto.sizeBytes).toBe(mockDocument.sizeBytes);
      expect(dto.status).toBe(ContractDocumentStatus.UPLOADED);
      expect(dto.uploadedBy.fullName).toBe('Amr Hassan');

      // CRITICAL: Ensure storageKey never appears in the DTO
      expect((dto as any).storageKey).toBeUndefined();
      expect(Object.keys(dto)).not.toContain('storageKey');
      expect(JSON.stringify(dto)).not.toContain('storageKey');
      expect(JSON.stringify(dto)).not.toContain('brokerages/');
    });
  });

  describe('DealMapper', () => {
    const mockFullDeal: DealWithFullRelations = {
      id: 'cldeal000000000000000001',
      brokerageId: 'brk-cairo-1',
      leadId: 'clh1cairo0001000000000010',
      offerId: 'clh1cairooff0000000000003',
      propertyId: 'clh1cairoprop000000000002',
      closedById: 'usr-cairo-1',
      contractNumber: 'CT-2026/042',
      signedAt: new Date('2026-10-24T10:00:00.000Z'),
      finalPrice: new Prisma.Decimal('22000000.00'),
      downPaymentAmount: new Prisma.Decimal('3300000.00'),
      installmentYears: 7,
      commissionPercent: new Prisma.Decimal('2.50'),
      commissionAmount: new Prisma.Decimal('550000.00'),
      notes: 'Closing notes',
      createdAt: new Date('2026-10-24T10:00:00.000Z'),
      updatedAt: new Date('2026-10-24T10:00:00.000Z'),
      property: {
        id: 'clh1cairoprop000000000002',
        title: 'Palm Hills Villa',
        project: {
          id: 'proj-1',
          name: 'Palm Hills October',
          developerName: 'Palm Hills',
        },
      },
      closedBy: {
        id: 'usr-cairo-1',
        fullName: 'Amr Hassan',
      },
      offer: {
        id: 'clh1cairooff0000000000003',
        version: 1,
        unitCode: 'V-102',
      },
      lead: {
        id: 'clh1cairo0001000000000010',
        fullName: 'Nader Seif',
      },
      documents: [
        { id: 'doc-1', status: ContractDocumentStatus.UPLOADED },
        { id: 'doc-2', status: ContractDocumentStatus.PENDING_UPLOAD },
      ],
    };

    it('maps Deal to DealDto with numeric financial snapshots and document summaries', () => {
      const dto = dealMapper.toDto(mockFullDeal);

      expect(dto.id).toBe(mockFullDeal.id);
      expect(dto.finalPrice).toBe(22000000);
      expect(typeof dto.finalPrice).toBe('number');
      expect(dto.downPaymentAmount).toBe(3300000);
      expect(dto.installmentYears).toBe(7);
      expect(dto.commissionPercent).toBe(2.5);
      expect(dto.commissionAmount).toBe(550000);
      expect(dto.documentsSummary).toEqual({
        totalCount: 2,
        uploadedCount: 1,
        pendingCount: 1,
      });
      expect(dto.property.title).toBe('Palm Hills Villa');
      expect(dto.lead.fullName).toBe('Nader Seif');
    });

    it('maps Deal to DealListItemDto', () => {
      const mockListItem: DealWithListItemRelations = {
        ...mockFullDeal,
        _count: {
          documents: 3,
        },
      };

      const itemDto = dealMapper.toListItemDto(mockListItem);
      expect(itemDto.id).toBe(mockListItem.id);
      expect(itemDto.leadName).toBe('Nader Seif');
      expect(itemDto.propertyTitle).toBe('Palm Hills Villa');
      expect(itemDto.projectName).toBe('Palm Hills October');
      expect(itemDto.unitCode).toBe('V-102');
      expect(itemDto.finalPrice).toBe(22000000);
      expect(itemDto.documentsCount).toBe(3);
    });
  });
});
