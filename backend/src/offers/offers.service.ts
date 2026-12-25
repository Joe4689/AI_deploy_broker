import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivityType,
  LeadStatus,
  OfferStatus,
  Prisma,
  User,
} from '@prisma/client';
import { LeadAccessService } from '../leads/leads.access.service';
import {
  executeStatusTransition,
  isClosedLeadStatus,
} from '../leads/utils/lead-transition.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  ClientOfferResponse,
  ClientResponseDto,
} from './dto/client-response.dto';
import { CreateOfferDto } from './dto/create-offer.dto';
import { GetLeadOffersQueryDto } from './dto/get-lead-offers-query.dto';
import { OfferDto } from './dto/offer.dto';
import { WithdrawOfferDto } from './dto/withdraw-offer.dto';
import {
  OFFER_INCLUDE,
  OfferMapper,
  OfferWithRelations,
} from './mappers/offer.mapper';
import {
  buildClientResponseActivityContent,
  buildOfferCreatedActivityContent,
  buildOfferWithdrawnActivityContent,
} from './utils/offer-activity.util';

const ACTIVE_STATUSES_BEFORE_NEGOTIATION: readonly LeadStatus[] = [
  LeadStatus.NEW,
  LeadStatus.CONTACTED,
  LeadStatus.QUALIFIED,
  LeadStatus.PROPERTIES_SENT,
  LeadStatus.SITE_VISIT,
] as const;

@Injectable()
export class OffersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leadAccessService: LeadAccessService,
    private readonly mapper: OfferMapper,
  ) {}

  /**
   * POST /leads/:id/offers (assignee only)
   * Creates a new negotiation offer version in ONE tenant transaction.
   */
  async createOffer(
    leadId: string,
    dto: CreateOfferDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<OfferDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      // 1. Lock the lead row for versioning and serializing state transitions
      await tx.$executeRaw`SELECT id FROM leads WHERE id = ${leadId} FOR UPDATE`;

      // 2. Assignee-only check
      const lead = await this.leadAccessService.findWritable(leadId, user, tx);

      // 3. Lead must not be WON or LOST (400)
      if (isClosedLeadStatus(lead.status)) {
        throw new BadRequestException(
          'Cannot create offers for a lead that is WON or LOST',
        );
      }

      // 4. Property must exist in tenant (availability not required)
      const property = await tx.property.findUnique({
        where: { id: dto.propertyId },
        select: { id: true, title: true, brokerageId: true },
      });
      if (!property) {
        throw new NotFoundException('Property not found');
      }

      // 5. Reject 409 if the lead already has an ACCEPTED offer (must be withdrawn first)
      const existingAccepted = await tx.offer.findFirst({
        where: {
          leadId: lead.id,
          status: OfferStatus.ACCEPTED,
        },
        select: { id: true },
      });
      if (existingAccepted) {
        throw new ConflictException(
          'Lead already has an accepted offer; withdraw it before creating a new offer',
        );
      }

      // 6. Next version = max(version for lead+property) + 1
      const aggregate = await tx.offer.aggregate({
        where: {
          leadId: lead.id,
          propertyId: dto.propertyId,
        },
        _max: {
          version: true,
        },
      });
      const nextVersion = (aggregate._max.version ?? 0) + 1;

      // 7. Every PROPOSED offer for the same lead+property becomes SUPERSEDED
      await tx.offer.updateMany({
        where: {
          leadId: lead.id,
          propertyId: dto.propertyId,
          status: OfferStatus.PROPOSED,
        },
        data: {
          status: OfferStatus.SUPERSEDED,
        },
      });

      // 8. Create the offer
      const offer = await tx.offer.create({
        data: {
          brokerageId: lead.brokerageId,
          leadId: lead.id,
          propertyId: dto.propertyId,
          createdById: user.id,
          version: nextVersion,
          unitCode: dto.unitCode?.trim() ?? null,
          floor: dto.floor ?? null,
          areaSqm: dto.areaSqm,
          totalPrice: new Prisma.Decimal(dto.totalPrice),
          downPaymentAmount: new Prisma.Decimal(dto.downPaymentAmount),
          installmentYears: dto.installmentYears,
          discountPercent:
            dto.discountPercent != null
              ? new Prisma.Decimal(dto.discountPercent)
              : null,
          maintenanceDeposit:
            dto.maintenanceDeposit != null
              ? new Prisma.Decimal(dto.maintenanceDeposit)
              : null,
          deliveryDate: dto.deliveryDate ? new Date(dto.deliveryDate) : null,
          paymentPlanNotes: dto.paymentPlanNotes?.trim() ?? null,
          status: OfferStatus.PROPOSED,
        },
        include: OFFER_INCLUDE,
      });

      // 9. Activity { type: OFFER, content: "Offer v2 for <title> (unit B12-304): 10.5M EGP, 15% down, 8 years" }
      const offerDto = this.mapper.toDto(offer);
      const activityContent = buildOfferCreatedActivityContent({
        version: offer.version,
        propertyTitle: property.title,
        unitCode: offer.unitCode,
        totalPrice: offerDto.totalPrice,
        downPaymentPercent: offerDto.downPaymentPercent,
        installmentYears: offer.installmentYears,
      });

      await tx.activity.create({
        data: {
          brokerageId: lead.brokerageId,
          leadId: lead.id,
          userId: user.id,
          type: ActivityType.OFFER,
          content: activityContent,
          occurredAt: new Date(),
        },
      });

      // 10. If lead.status is any active status before NEGOTIATION -> NEGOTIATION via executeStatusTransition
      if (ACTIVE_STATUSES_BEFORE_NEGOTIATION.includes(lead.status)) {
        await executeStatusTransition(tx, {
          leadId: lead.id,
          fromStatus: lead.status,
          toStatus: LeadStatus.NEGOTIATION,
          brokerageId: lead.brokerageId,
          userId: user.id,
          note: `Offer v${nextVersion} created`,
        });
      }

      return offerDto;
    });
  }

  /**
   * GET /leads/:id/offers (readable) ?propertyId= &status= (repeatable) -> OfferDto[] newest first.
   */
  async getLeadOffers(
    leadId: string,
    query: GetLeadOffersQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<OfferDto[]> {
    const lead = await this.leadAccessService.findReadable(leadId, user);

    const where: Prisma.OfferWhereInput = {
      leadId: lead.id,
      ...(query.propertyId ? { propertyId: query.propertyId } : {}),
      ...(query.status && query.status.length > 0
        ? { status: { in: query.status } }
        : {}),
    };

    const offers = await this.prisma.tenant.offer.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: OFFER_INCLUDE,
    });

    return offers.map((o) => this.mapper.toDto(o));
  }

  /**
   * GET /offers/:id (readable via its lead) -> OfferDto.
   */
  async getOfferById(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<OfferDto> {
    const offer = await this.prisma.tenant.offer.findUnique({
      where: { id },
      include: OFFER_INCLUDE,
    });

    if (!offer) {
      throw new NotFoundException('Offer not found');
    }

    try {
      await this.leadAccessService.findReadable(offer.leadId, user);
    } catch {
      throw new NotFoundException('Offer not found');
    }

    return this.mapper.toDto(offer);
  }

  /**
   * POST /offers/:id/client-response (assignee only) { response: 'ACCEPTED' | 'REJECTED', note? max 1000 }
   * -> PROPOSED only; ACCEPTED: also SUPERSEDE every other PROPOSED offer of this lead (any property)
   * and 409 if another offer of the lead is already ACCEPTED. Activity OFFER.
   */
  async respondToOffer(
    id: string,
    dto: ClientResponseDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<OfferDto> {
    return this.mutateOffer(
      id,
      user,
      'receive client response',
      [OfferStatus.PROPOSED],
      async (tx, offer) => {
        if (dto.response === ClientOfferResponse.ACCEPTED) {
          const existingAccepted = await tx.offer.findFirst({
            where: {
              leadId: offer.leadId,
              status: OfferStatus.ACCEPTED,
              id: { not: offer.id },
            },
            select: { id: true },
          });
          if (existingAccepted) {
            throw new ConflictException(
              'Lead already has an accepted offer; cannot accept another offer',
            );
          }
        }

        const now = new Date();
        const data: Prisma.OfferUpdateManyMutationInput = {
          status:
            dto.response === ClientOfferResponse.ACCEPTED
              ? OfferStatus.ACCEPTED
              : OfferStatus.REJECTED,
          clientResponseNote: dto.note?.trim() ?? null,
          respondedAt: now,
        };

        return {
          data,
          afterUpdate: async (t) => {
            if (dto.response === ClientOfferResponse.ACCEPTED) {
              await t.offer.updateMany({
                where: {
                  leadId: offer.leadId,
                  status: OfferStatus.PROPOSED,
                  id: { not: offer.id },
                },
                data: {
                  status: OfferStatus.SUPERSEDED,
                },
              });
            }

            const activityContent = buildClientResponseActivityContent({
              version: offer.version,
              propertyTitle: offer.property.title,
              response: dto.response,
              note: dto.note,
            });

            await t.activity.create({
              data: {
                brokerageId: offer.brokerageId,
                leadId: offer.leadId,
                userId: user.id,
                type: ActivityType.OFFER,
                content: activityContent,
                occurredAt: now,
              },
            });
          },
        };
      },
    );
  }

  /**
   * POST /offers/:id/withdraw (assignee only) { reason 3..500 }
   * -> PROPOSED or ACCEPTED -> WITHDRAWN. Activity.
   */
  async withdrawOffer(
    id: string,
    dto: WithdrawOfferDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<OfferDto> {
    return this.mutateOffer(
      id,
      user,
      'withdrawn',
      [OfferStatus.PROPOSED, OfferStatus.ACCEPTED],
      async (_tx, offer) => {
        const now = new Date();
        const data: Prisma.OfferUpdateManyMutationInput = {
          status: OfferStatus.WITHDRAWN,
        };

        return {
          data,
          afterUpdate: async (t) => {
            const activityContent = buildOfferWithdrawnActivityContent({
              version: offer.version,
              propertyTitle: offer.property.title,
              reason: dto.reason,
            });

            await t.activity.create({
              data: {
                brokerageId: offer.brokerageId,
                leadId: offer.leadId,
                userId: user.id,
                type: ActivityType.OFFER,
                content: activityContent,
                occurredAt: now,
              },
            });
          },
        };
      },
    );
  }

  /**
   * Shared write helper modeled on mutateScheduledSiteVisit:
   * 1. In ONE tenant transaction, holding the lead row lock (same lock as createOffer), so
   *    mutations of different offers of one lead are serialized (e.g. two concurrent accepts).
   * 2. Ownership check: caller must be lead's current assignee (else 404).
   * 3. State check: status must be in expectedStatuses (else 400).
   * 4. Prepare mutation.
   * 5. Conditional updateMany where { id, status: offer.status } -> 409 if count === 0.
   * 6. Run afterUpdate callback (e.g. activity, superseding).
   * 7. Refetch and return updated offer DTO.
   */
  private async mutateOffer(
    id: string,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
    action: string,
    expectedStatuses: OfferStatus[],
    prepareMutation: (
      tx: Prisma.TransactionClient,
      offer: OfferWithRelations,
    ) => Promise<{
      data: Prisma.OfferUpdateManyMutationInput;
      afterUpdate?: (tx: Prisma.TransactionClient) => Promise<void>;
    }>,
  ): Promise<OfferDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM leads WHERE id = (SELECT "leadId" FROM offers WHERE id = ${id}) FOR UPDATE`;

      const offer = await tx.offer.findUnique({
        where: { id },
        include: {
          ...OFFER_INCLUDE,
          lead: {
            select: {
              id: true,
              assignedToId: true,
              brokerageId: true,
              status: true,
            },
          },
        },
      });

      if (!offer || offer.lead.assignedToId !== user.id) {
        throw new NotFoundException('Offer not found');
      }

      // A closed lead's offers are frozen (the accepted one backs the deal)
      if (isClosedLeadStatus(offer.lead.status)) {
        throw new BadRequestException(
          'Cannot change offers of a lead that is WON or LOST',
        );
      }

      if (!expectedStatuses.includes(offer.status)) {
        throw new BadRequestException(
          `Only ${expectedStatuses.map((s) => s.toLowerCase()).join(' or ')} offers can be ${action}`,
        );
      }

      const { data, afterUpdate } = await prepareMutation(tx, offer);

      const { count } = await tx.offer.updateMany({
        where: { id, status: offer.status },
        data,
      });

      if (count === 0) {
        throw new ConflictException(
          'Offer was concurrently modified by another request',
        );
      }

      if (afterUpdate) {
        await afterUpdate(tx);
      }

      const updated = await tx.offer.findUniqueOrThrow({
        where: { id },
        include: OFFER_INCLUDE,
      });

      return this.mapper.toDto(updated);
    });
  }
}
