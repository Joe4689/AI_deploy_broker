import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role, User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Relations needed to decide whether a caller may access a deal. */
const DEAL_ACCESS_INCLUDE = {
  lead: {
    select: {
      id: true,
      assignedToId: true,
      assignedTo: {
        select: {
          id: true,
          teamId: true,
          team: { select: { leaderId: true } },
        },
      },
    },
  },
  closedBy: {
    select: { id: true, teamId: true, team: { select: { leaderId: true } } },
  },
} satisfies Prisma.DealInclude;

const DEAL_DOCUMENT_INCLUDE = {
  deal: {
    select: {
      id: true,
      brokerageId: true,
      leadId: true,
      closedById: true,
    },
  },
  uploadedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.ContractDocumentInclude;

export type DealWithAccessRelations = Prisma.DealGetPayload<{
  include: typeof DEAL_ACCESS_INCLUDE;
}>;

export type DealDocumentWithRelations = Prisma.ContractDocumentGetPayload<{
  include: typeof DEAL_DOCUMENT_INCLUDE;
}>;

@Injectable()
export class DealsAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Finds a deal readable by the current user.
   * Access allowed if:
   * 1. Caller is the closer (deal.closedById === user.id)
   * 2. Caller is the lead assignee (deal.lead.assignedToId === user.id)
   * 3. Caller is a TEAM_LEADER and the closer or assignee is a member of the team they lead.
   * Any other case throws 404 (never 403, matching LeadAccessService).
   */
  async findReadableDeal(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    tx?: Prisma.TransactionClient,
  ): Promise<DealWithAccessRelations> {
    const client = tx ?? this.prisma.tenant;

    const deal = await client.deal.findUnique({
      where: { id },
      include: DEAL_ACCESS_INCLUDE,
    });

    if (!deal) {
      throw new NotFoundException('Deal not found');
    }

    if (deal.closedById === user.id || deal.lead?.assignedToId === user.id) {
      return deal;
    }

    // Team leader: the closer or the assignee is on the team they lead (loaded with the deal)
    if (
      user.role === Role.TEAM_LEADER &&
      (deal.closedBy?.team?.leaderId === user.id ||
        deal.lead?.assignedTo?.team?.leaderId === user.id)
    ) {
      return deal;
    }

    throw new NotFoundException('Deal not found');
  }

  /**
   * Finds a deal writable by the current user (CLOSER ONLY).
   * Team leader read access does NOT grant writable access.
   */
  async findWritableDeal(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    tx?: Prisma.TransactionClient,
  ): Promise<DealWithAccessRelations> {
    const deal = await this.findReadableDeal(id, user, tx);

    if (deal.closedById !== user.id) {
      throw new NotFoundException('Deal not found');
    }

    return deal;
  }

  /**
   * Finds a document for uploader-only operations (confirm, delete).
   * Throws 404 if document does not exist, belongs to another deal, or caller is not the uploader.
   */
  async findDealDocumentForUploader(
    dealId: string,
    documentId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    tx?: Prisma.TransactionClient,
  ): Promise<DealDocumentWithRelations> {
    const document = await this.findDocumentInDeal(dealId, documentId, tx);

    if (document.uploadedById !== user.id) {
      throw new NotFoundException('Document not found');
    }

    return document;
  }

  /**
   * Finds a document for reader operations (download-url).
   * Verifies deal readability and document existence.
   */
  async findDealDocumentForReader(
    dealId: string,
    documentId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    tx?: Prisma.TransactionClient,
  ): Promise<DealDocumentWithRelations> {
    await this.findReadableDeal(dealId, user, tx);
    return this.findDocumentInDeal(dealId, documentId, tx);
  }

  /** Throws 404 if the document does not exist or belongs to another deal. */
  private async findDocumentInDeal(
    dealId: string,
    documentId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DealDocumentWithRelations> {
    const client = tx ?? this.prisma.tenant;
    const document = await client.contractDocument.findUnique({
      where: { id: documentId },
      include: DEAL_DOCUMENT_INCLUDE,
    });

    if (!document || document.dealId !== dealId) {
      throw new NotFoundException('Document not found');
    }

    return document;
  }
}
