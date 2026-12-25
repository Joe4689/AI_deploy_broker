import { Injectable } from '@nestjs/common';
import { ContractDocumentStatus, Deal, Prisma } from '@prisma/client';
import { toNullableNumber } from '../../leads/mappers/lead.mapper';
import { DealDto } from '../dto/deal.dto';
import { DealListItemDto } from '../dto/deal-list-item.dto';

export type DealWithFullRelations = Deal & {
  property: {
    id: string;
    title: string;
    project: {
      id: string;
      name: string;
      developerName: string;
    };
  };
  closedBy: {
    id: string;
    fullName: string;
  };
  offer: {
    id: string;
    version: number;
    unitCode: string | null;
  };
  lead: {
    id: string;
    fullName: string;
  };
  documents?: Array<{
    id: string;
    status: ContractDocumentStatus;
  }>;
};

export type DealWithListItemRelations = Deal & {
  property: {
    title: string;
    project: {
      name: string;
    };
  };
  lead: {
    fullName: string;
  };
  offer: {
    unitCode: string | null;
  };
  _count?: {
    documents: number;
  };
};

/** Relations loaded for every deal returned as a DealDto. */
export const DEAL_INCLUDE = {
  property: {
    select: {
      id: true,
      title: true,
      project: { select: { id: true, name: true, developerName: true } },
    },
  },
  closedBy: { select: { id: true, fullName: true } },
  offer: { select: { id: true, version: true, unitCode: true } },
  lead: { select: { id: true, fullName: true } },
  documents: { select: { id: true, status: true } },
} satisfies Prisma.DealInclude;

/** Relations loaded for every deal returned as a DealListItemDto. */
export const DEAL_LIST_ITEM_INCLUDE = {
  property: {
    select: {
      title: true,
      project: { select: { name: true } },
    },
  },
  lead: { select: { fullName: true } },
  offer: { select: { unitCode: true } },
  _count: { select: { documents: true } },
} satisfies Prisma.DealInclude;

@Injectable()
export class DealMapper {
  toDto(deal: DealWithFullRelations): DealDto {
    const documents = deal.documents ?? [];
    const countWithStatus = (status: ContractDocumentStatus): number =>
      documents.filter((document) => document.status === status).length;

    return {
      id: deal.id,
      leadId: deal.leadId,
      offerId: deal.offerId,
      propertyId: deal.propertyId,
      closedById: deal.closedById,
      contractNumber: deal.contractNumber,
      signedAt: deal.signedAt,
      finalPrice: Number(deal.finalPrice),
      downPaymentAmount: Number(deal.downPaymentAmount),
      installmentYears: deal.installmentYears,
      commissionPercent: toNullableNumber(deal.commissionPercent),
      commissionAmount: toNullableNumber(deal.commissionAmount),
      notes: deal.notes,
      createdAt: deal.createdAt,
      updatedAt: deal.updatedAt,
      property: {
        id: deal.property.id,
        title: deal.property.title,
        project: {
          id: deal.property.project.id,
          name: deal.property.project.name,
          developerName: deal.property.project.developerName,
        },
      },
      closedBy: {
        id: deal.closedBy.id,
        fullName: deal.closedBy.fullName,
      },
      offer: {
        id: deal.offer.id,
        version: deal.offer.version,
        unitCode: deal.offer.unitCode,
      },
      lead: {
        id: deal.lead.id,
        fullName: deal.lead.fullName,
      },
      documentsSummary: {
        totalCount: documents.length,
        uploadedCount: countWithStatus(ContractDocumentStatus.UPLOADED),
        pendingCount: countWithStatus(ContractDocumentStatus.PENDING_UPLOAD),
      },
    };
  }

  toListItemDto(deal: DealWithListItemRelations): DealListItemDto {
    return {
      id: deal.id,
      leadId: deal.leadId,
      leadName: deal.lead.fullName,
      propertyTitle: deal.property.title,
      projectName: deal.property.project.name,
      unitCode: deal.offer.unitCode,
      contractNumber: deal.contractNumber,
      signedAt: deal.signedAt,
      finalPrice: Number(deal.finalPrice),
      commissionPercent: toNullableNumber(deal.commissionPercent),
      commissionAmount: toNullableNumber(deal.commissionAmount),
      documentsCount: deal._count?.documents ?? 0,
      createdAt: deal.createdAt,
    };
  }
}
