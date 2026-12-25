import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ActivityType,
  ContractDocument,
  ContractDocumentStatus,
  FollowUpStatus,
  LeadStatus,
  OfferStatus,
  Prisma,
  SiteVisitStatus,
  User,
} from '@prisma/client';
import * as crypto from 'node:crypto';
import { LeadAccessService } from '../leads/leads.access.service';
import { getCairoDayBounds } from '../leads/utils/cairo-date.util';
import { executeStatusTransition } from '../leads/utils/lead-transition.util';
import { recomputeLeadNextFollowUp } from '../follow-ups/utils/recompute-next-follow-up.util';
import { PrismaService } from '../prisma/prisma.service';
import { HeadObjectResult, StorageService } from '../storage/storage.service';
import { DealsAccessService } from './deals.access.service';
import { ContractDocumentDto } from './dto/contract-document.dto';
import { CreateDealDto } from './dto/create-deal.dto';
import { DealDto } from './dto/deal.dto';
import { GetMyDealsResponseDto } from './dto/deal-list-item.dto';
import { DownloadUrlResponseDto } from './dto/download-url-response.dto';
import { GetMyDealsQueryDto } from './dto/get-my-deals-query.dto';
import { UploadUrlRequestDto } from './dto/upload-url-request.dto';
import { UploadUrlResponseDto } from './dto/upload-url-response.dto';
import { ContractDocumentMapper } from './mappers/contract-document.mapper';
import {
  DEAL_INCLUDE,
  DEAL_LIST_ITEM_INCLUDE,
  DealMapper,
} from './mappers/deal.mapper';
import { computeCommission } from './utils/commission.util';
import { buildDealClosedActivityContent } from './utils/deal-activity.util';
import { sanitizeFileName } from './utils/file-sanitizer.util';
import {
  getExtensionFromContentType,
  verifyMagicBytes,
} from './utils/magic-number.util';

const UPLOAD_URL_TTL_SEC = 300;
const DOWNLOAD_URL_TTL_SEC = 300;
const MAX_DOCUMENTS_PER_DEAL = 20;
const MAX_PENDING_UPLOADS_PER_DEAL = 5;
const MAGIC_BYTES_TO_READ = 8;
const UPLOADED_DELETE_WINDOW_MS = 24 * 60 * 60 * 1000;
// A pending upload older than this can no longer be completed (its presigned URL is long expired)
const PENDING_UPLOAD_EXPIRY_MS = 15 * 60 * 1000;

/**
 * A date-only bound (YYYY-MM-DD) means that whole Cairo calendar day: `to=2026-10-31` includes
 * deals signed on Oct 31. A full timestamp is used as given.
 */
function parseRangeBound(value: string, edge: 'start' | 'end'): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(value);
  }
  const bounds = getCairoDayBounds(new Date(`${value}T12:00:00Z`));
  return edge === 'start' ? bounds.startOfDay : bounds.endOfDay;
}

@Injectable()
export class DealsService {
  private readonly logger = new Logger(DealsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly leadAccessService: LeadAccessService,
    private readonly dealsAccessService: DealsAccessService,
    private readonly storageService: StorageService,
    private readonly dealMapper: DealMapper,
    private readonly contractDocumentMapper: ContractDocumentMapper,
  ) {}

  /**
   * POST /leads/:id/deal (assignee only)
   * Closes a deal in ONE tenantTransaction holding the lead row lock.
   */
  async createDeal(
    leadId: string,
    dto: CreateDealDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<DealDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      // 1. Lock the lead row for serializing deal closing and offer status mutations
      await tx.$executeRaw`SELECT id FROM leads WHERE id = ${leadId} FOR UPDATE`;

      // 2. Assignee-only check (throws 404 if not found or unauthorized)
      const lead = await this.leadAccessService.findWritable(leadId, user, tx);

      // 3. 409 Conflict if deal already exists for this lead
      const existingLeadDeal = await tx.deal.findUnique({
        where: { leadId },
        select: { id: true },
      });
      if (existingLeadDeal) {
        throw new ConflictException(
          'A deal has already been closed for this lead',
        );
      }

      // 4. Lead must be in NEGOTIATION status (400)
      if (lead.status !== LeadStatus.NEGOTIATION) {
        throw new BadRequestException(
          'Lead must be in NEGOTIATION status to close a deal',
        );
      }

      // 5. Offer must belong to the lead and be ACCEPTED (400)
      const offer = await tx.offer.findUnique({
        where: { id: dto.offerId },
        include: {
          property: {
            select: { id: true, title: true, brokerageId: true },
          },
        },
      });

      if (!offer || offer.leadId !== lead.id) {
        throw new BadRequestException('Offer does not belong to this lead');
      }

      if (offer.status !== OfferStatus.ACCEPTED) {
        throw new BadRequestException(
          'Only ACCEPTED offers can be closed into a deal',
        );
      }

      // 6. Check if offer is already associated with another deal
      const existingOfferDeal = await tx.deal.findUnique({
        where: { offerId: dto.offerId },
        select: { id: true },
      });
      if (existingOfferDeal) {
        throw new ConflictException('A deal already exists for this offer');
      }

      // 7. Compute commission amount from snapshot
      const finalPrice = Number(offer.totalPrice);
      const { commissionPercent, commissionAmount } = computeCommission(
        finalPrice,
        dto.commissionPercent,
      );

      // 8. Create Deal snapshot
      let deal;
      try {
        deal = await tx.deal.create({
          data: {
            brokerageId: lead.brokerageId,
            leadId: lead.id,
            offerId: offer.id,
            propertyId: offer.propertyId,
            closedById: user.id,
            contractNumber: dto.contractNumber?.trim() ?? null,
            signedAt: new Date(dto.signedAt),
            finalPrice: offer.totalPrice,
            downPaymentAmount: offer.downPaymentAmount,
            installmentYears: offer.installmentYears,
            commissionPercent:
              commissionPercent !== null
                ? new Prisma.Decimal(commissionPercent)
                : null,
            commissionAmount:
              commissionAmount !== null
                ? new Prisma.Decimal(commissionAmount)
                : null,
            notes: dto.notes?.trim() ?? null,
          },
          include: DEAL_INCLUDE,
        });
      } catch (err: any) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          throw new ConflictException(
            'A deal has already been closed for this lead or offer',
          );
        }
        throw err;
      }

      // 9. Lead -> WON via executeStatusTransition (writes STATUS_CHANGE activity)
      await executeStatusTransition(tx, {
        leadId: lead.id,
        fromStatus: LeadStatus.NEGOTIATION,
        toStatus: LeadStatus.WON,
        brokerageId: lead.brokerageId,
        userId: user.id,
        note: `Deal closed: ${offer.property.title}${offer.unitCode ? ` (unit ${offer.unitCode})` : ''}`,
      });

      // 10. Activity DEAL_CLOSED "Deal closed: <property title> (unit X) for 10.5M EGP"
      const activityContent = buildDealClosedActivityContent({
        propertyTitle: offer.property.title,
        unitCode: offer.unitCode,
        finalPrice,
      });

      await tx.activity.create({
        data: {
          brokerageId: lead.brokerageId,
          leadId: lead.id,
          userId: user.id,
          type: ActivityType.DEAL_CLOSED,
          content: activityContent,
          occurredAt: new Date(),
        },
      });

      // 11. Cancel lead's PENDING follow-ups and SCHEDULED site visits
      await tx.followUp.updateMany({
        where: {
          leadId: lead.id,
          status: FollowUpStatus.PENDING,
        },
        data: {
          status: FollowUpStatus.CANCELLED,
        },
      });

      await tx.siteVisit.updateMany({
        where: {
          leadId: lead.id,
          status: SiteVisitStatus.SCHEDULED,
        },
        data: {
          status: SiteVisitStatus.CANCELLED,
          cancelReason: 'Deal closed',
        },
      });

      // 12. Recompute lead.nextFollowUpAt with existing helper (now null)
      await recomputeLeadNextFollowUp(tx, lead.id);

      return this.dealMapper.toDto(deal);
    });
  }

  /**
   * GET /deals/:id (readable: closer/assignee or their team leader) -> DealDto
   */
  async getDealById(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<DealDto> {
    await this.dealsAccessService.findReadableDeal(id, user);

    const deal = await this.prisma.tenant.deal.findUnique({
      where: { id },
      include: DEAL_INCLUDE,
    });

    if (!deal) {
      throw new NotFoundException('Deal not found');
    }

    return this.dealMapper.toDto(deal);
  }

  /**
   * GET /leads/:id/deal (readable) -> DealDto or 404
   */
  async getDealByLeadId(
    leadId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<DealDto> {
    await this.leadAccessService.findReadable(leadId, user);

    const deal = await this.prisma.tenant.deal.findUnique({
      where: { leadId },
      include: DEAL_INCLUDE,
    });

    if (!deal) {
      throw new NotFoundException('Deal not found for lead');
    }

    return this.dealMapper.toDto(deal);
  }

  /**
   * GET /deals/my ?from&to &page&limit(1..50)
   * Paginated list of deals closed by the caller, newest first, plus totals.
   */
  async getMyDeals(
    query: GetMyDealsQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<GetMyDealsResponseDto> {
    const where: Prisma.DealWhereInput = {
      closedById: user.id,
    };

    if (query.from || query.to) {
      where.signedAt = {};
      if (query.from) {
        where.signedAt.gte = parseRangeBound(query.from, 'start');
      }
      if (query.to) {
        where.signedAt.lte = parseRangeBound(query.to, 'end');
      }
    }

    const [aggregate, deals] = await Promise.all([
      this.prisma.tenant.deal.aggregate({
        where,
        _count: { id: true },
        _sum: {
          finalPrice: true,
          commissionAmount: true,
        },
      }),
      this.prisma.tenant.deal.findMany({
        where,
        orderBy: [{ signedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: DEAL_LIST_ITEM_INCLUDE,
      }),
    ]);
    const total = aggregate._count.id;

    return {
      items: deals.map((deal) => this.dealMapper.toListItemDto(deal)),
      page: query.page,
      limit: query.limit,
      total,
      totals: {
        count: total,
        totalValue: Number(aggregate._sum.finalPrice ?? 0),
        totalCommission: Number(aggregate._sum.commissionAmount ?? 0),
      },
    };
  }

  /**
   * POST /deals/:id/documents/upload-url (closer only)
   * Creates a PENDING_UPLOAD contract document and returns a 5-minute presigned PUT URL.
   */
  async getUploadUrl(
    dealId: string,
    dto: UploadUrlRequestDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<UploadUrlResponseDto> {
    await this.dealsAccessService.findWritableDeal(dealId, user);

    this.assertStorageConfigured();

    await this.purgeExpiredPendingUploads(dealId);

    const ext = getExtensionFromContentType(dto.contentType);
    const storageKey = `brokerages/${user.brokerageId}/deals/${dealId}/${crypto.randomUUID()}.${ext}`;
    const sanitizedName = sanitizeFileName(dto.fileName);

    // Count-and-insert under the deal row lock so concurrent requests cannot exceed the limits
    const doc = await this.prisma.tenantTransaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM deals WHERE id = ${dealId} FOR UPDATE`;

      const totalDocs = await tx.contractDocument.count({
        where: { dealId },
      });
      if (totalDocs >= MAX_DOCUMENTS_PER_DEAL) {
        throw new BadRequestException(
          'A deal can have at most 20 contract documents',
        );
      }

      const pendingDocs = await tx.contractDocument.count({
        where: {
          dealId,
          status: ContractDocumentStatus.PENDING_UPLOAD,
        },
      });
      if (pendingDocs >= MAX_PENDING_UPLOADS_PER_DEAL) {
        throw new BadRequestException(
          'A deal can have at most 5 pending uploads simultaneously',
        );
      }

      return tx.contractDocument.create({
        data: {
          brokerageId: user.brokerageId,
          dealId,
          uploadedById: user.id,
          storageKey,
          fileName: sanitizedName,
          contentType: dto.contentType,
          sizeBytes: dto.sizeBytes,
          status: ContractDocumentStatus.PENDING_UPLOAD,
        },
      });
    });

    const uploadUrl = await this.storageService.createPresignedPut({
      key: storageKey,
      contentType: dto.contentType,
      contentLength: dto.sizeBytes,
      expiresInSec: UPLOAD_URL_TTL_SEC,
    });

    return {
      documentId: doc.id,
      uploadUrl,
      method: 'PUT',
      headers: {
        'Content-Type': dto.contentType,
        'Content-Length': dto.sizeBytes,
      },
      expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SEC * 1000),
    };
  }

  /**
   * POST /deals/:id/documents/:documentId/confirm (uploader only; PENDING_UPLOAD only)
   * Verifies file existence, size, content type, and magic bytes. On mismatch: deletes object and row -> 400.
   */
  async confirmUpload(
    dealId: string,
    documentId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<ContractDocumentDto> {
    const document = await this.dealsAccessService.findDealDocumentForUploader(
      dealId,
      documentId,
      user,
    );

    this.assertStorageConfigured();

    if (document.status !== ContractDocumentStatus.PENDING_UPLOAD) {
      throw new BadRequestException(
        'Only pending upload documents can be confirmed',
      );
    }

    // A failed confirm never deletes the row: its presigned URL may still be valid, and an
    // object uploaded later must stay reachable through the row (for a retry or the expiry purge)
    const head = await this.storageService.headObject(document.storageKey);
    if (!head) {
      throw new BadRequestException('The file has not been uploaded yet');
    }

    if (!(await this.matchesDeclaredFile(document, head))) {
      try {
        await this.storageService.deleteObject(document.storageKey);
      } catch (err) {
        this.logger.warn(
          'Failed to delete mismatched object from storage',
          err,
        );
      }
      // Row stays PENDING_UPLOAD: a corrected re-upload can be confirmed, otherwise it expires
      throw new BadRequestException(
        'Uploaded file does not match declared specifications or is invalid',
      );
    }

    return this.prisma.tenantTransaction(async (tx) => {
      const now = new Date();
      const updateResult = await tx.contractDocument.updateMany({
        where: {
          id: document.id,
          status: ContractDocumentStatus.PENDING_UPLOAD,
        },
        data: {
          status: ContractDocumentStatus.UPLOADED,
          uploadedAt: now,
        },
      });

      if (updateResult.count === 0) {
        throw new ConflictException(
          'Document status was concurrently modified',
        );
      }

      await tx.activity.create({
        data: {
          brokerageId: document.deal.brokerageId,
          leadId: document.deal.leadId,
          userId: user.id,
          type: ActivityType.NOTE,
          content: `Contract document uploaded: ${document.fileName}`,
          occurredAt: now,
        },
      });

      const updatedDoc = await tx.contractDocument.findUniqueOrThrow({
        where: { id: document.id },
        include: {
          uploadedBy: { select: { id: true, fullName: true } },
        },
      });

      return this.contractDocumentMapper.toDto(updatedDoc);
    });
  }

  /**
   * GET /deals/:id/documents (readable) -> list (no storageKey)
   */
  async listDocuments(
    dealId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<ContractDocumentDto[]> {
    await this.dealsAccessService.findReadableDeal(dealId, user);

    const documents = await this.prisma.tenant.contractDocument.findMany({
      where: { dealId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: {
        uploadedBy: { select: { id: true, fullName: true } },
      },
    });

    return documents.map((doc) => this.contractDocumentMapper.toDto(doc));
  }

  /**
   * GET /deals/:id/documents/:documentId/download-url (readable; UPLOADED only)
   */
  async getDownloadUrl(
    dealId: string,
    documentId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<DownloadUrlResponseDto> {
    const document = await this.dealsAccessService.findDealDocumentForReader(
      dealId,
      documentId,
      user,
    );

    this.assertStorageConfigured();

    if (document.status !== ContractDocumentStatus.UPLOADED) {
      throw new BadRequestException(
        'Only uploaded documents can be downloaded',
      );
    }

    const url = await this.storageService.createPresignedGet({
      key: document.storageKey,
      fileName: document.fileName,
      expiresInSec: DOWNLOAD_URL_TTL_SEC,
    });

    return {
      url,
      expiresAt: new Date(Date.now() + DOWNLOAD_URL_TTL_SEC * 1000),
    };
  }

  /**
   * DELETE /deals/:id/documents/:documentId (uploader only)
   * Allowed for PENDING_UPLOAD anytime, or UPLOADED within 24h of uploadedAt.
   * Deletes object from storage first; if storage deletion fails, keeps DB row and returns 502 Bad Gateway.
   */
  async deleteDocument(
    dealId: string,
    documentId: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<void> {
    const document = await this.dealsAccessService.findDealDocumentForUploader(
      dealId,
      documentId,
      user,
    );

    this.assertStorageConfigured();

    // The row stays locked for the whole delete, so a concurrent confirm waits and then finds it
    // gone (its conditional update matches nothing) instead of confirming a deleted file
    await this.prisma.tenantTransaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM contract_documents WHERE id = ${document.id} FOR UPDATE`;
      const current = await tx.contractDocument.findUnique({
        where: { id: document.id },
        select: { status: true, createdAt: true, uploadedAt: true },
      });
      if (!current) {
        throw new NotFoundException('Document not found');
      }

      if (current.status === ContractDocumentStatus.PENDING_UPLOAD) {
        // While its presigned PUT URL is valid, deleting the row would let a late upload land
        // on an object no row points to; it is purged automatically once expired
        if (
          Date.now() - current.createdAt.getTime() <
          UPLOAD_URL_TTL_SEC * 1000
        ) {
          throw new ConflictException(
            'This upload is still in progress; it expires automatically within 5 minutes',
          );
        }
      } else {
        const uploadedAt = current.uploadedAt ?? current.createdAt;
        if (Date.now() - uploadedAt.getTime() > UPLOADED_DELETE_WINDOW_MS) {
          throw new BadRequestException(
            'Uploaded documents can only be deleted within 24 hours of upload',
          );
        }
      }

      try {
        await this.storageService.deleteObject(document.storageKey);
      } catch (err) {
        this.logger.error(
          'Failed to delete document from storage provider',
          err instanceof Error ? err.stack : err,
        );
        throw new BadGatewayException(
          'Storage provider failed to delete document',
        );
      }

      await tx.contractDocument.delete({ where: { id: document.id } });
    });
  }

  private assertStorageConfigured(): void {
    if (!this.storageService.isConfigured()) {
      throw new ServiceUnavailableException('File storage is not configured');
    }
  }

  /** True if the stored object has the declared size, type and magic bytes. */
  private async matchesDeclaredFile(
    document: Pick<
      ContractDocument,
      'storageKey' | 'sizeBytes' | 'contentType'
    >,
    head: HeadObjectResult,
  ): Promise<boolean> {
    if (
      head.contentLength !== document.sizeBytes ||
      head.contentType !== document.contentType
    ) {
      return false;
    }

    const firstBytes = await this.storageService.readFirstBytes(
      document.storageKey,
      MAGIC_BYTES_TO_READ,
    );
    return verifyMagicBytes(firstBytes, document.contentType);
  }

  /**
   * Abandoned uploads (URL requested, never confirmed) would otherwise count against the
   * pending/total limits forever. Remove expired ones; an object that was uploaded but never
   * confirmed is deleted best-effort, and its row is kept if that delete fails (retried later).
   */
  private async purgeExpiredPendingUploads(dealId: string): Promise<void> {
    const expired = await this.prisma.tenant.contractDocument.findMany({
      where: {
        dealId,
        status: ContractDocumentStatus.PENDING_UPLOAD,
        createdAt: { lt: new Date(Date.now() - PENDING_UPLOAD_EXPIRY_MS) },
      },
      select: { id: true, storageKey: true },
    });

    for (const doc of expired) {
      try {
        await this.storageService.deleteObject(doc.storageKey);
      } catch (err) {
        this.logger.warn(
          `Could not delete expired pending upload ${doc.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
        continue;
      }
      await this.prisma.tenant.contractDocument.deleteMany({
        where: { id: doc.id, status: ContractDocumentStatus.PENDING_UPLOAD },
      });
    }
  }
}
