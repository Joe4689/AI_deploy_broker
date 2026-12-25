import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivityType,
  LeadStatus,
  Prisma,
  PropertyFeedback,
  ShareChannel,
  User,
} from '@prisma/client';
import { FieldCryptoService } from '../crypto/field-crypto.service';
import { LeadAccessService } from '../leads/leads.access.service';
import { toNullableNumber } from '../leads/mappers/lead.mapper';
import {
  executeStatusTransition,
  isClosedLeadStatus,
} from '../leads/utils/lead-transition.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePropertyOptionDto } from './dto/create-property-option.dto';
import { GetPropertiesQueryDto } from './dto/get-properties-query.dto';
import { GetPropertyMatchesQueryDto } from './dto/get-property-matches-query.dto';
import { GetPropertyOptionsQueryDto } from './dto/get-property-options-query.dto';
import { PropertyDetailDto } from './dto/property-detail.dto';
import { PropertyListResponseDto } from './dto/property-list-response.dto';
import { PropertyMatchDto } from './dto/property-match.dto';
import { PropertyOptionDto } from './dto/property-option.dto';
import { SharePropertyOptionsResponseDto } from './dto/share-property-options-response.dto';
import { UpdateFeedbackDto } from './dto/update-feedback.dto';
import {
  PROPERTY_OPTION_INCLUDE,
  PropertyMapper,
} from './mappers/property.mapper';
import { scorePropertyForLead } from './utils/property-scoring.util';
import { buildWhatsAppShareMessage } from './utils/whatsapp-message.util';

@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leadAccessService: LeadAccessService,
    private readonly crypto: FieldCryptoService,
    private readonly mapper: PropertyMapper,
  ) {}

  /**
   * GET /properties - Catalog search for caller's brokerage.
   */
  async getProperties(
    query: GetPropertiesQueryDto,
  ): Promise<PropertyListResponseDto> {
    const where: Prisma.PropertyWhereInput = {};

    if (query.availableOnly) {
      where.isAvailable = true;
    }

    if (query.q) {
      where.OR = [
        { title: { contains: query.q, mode: 'insensitive' } },
        { project: { name: { contains: query.q, mode: 'insensitive' } } },
        {
          project: {
            developerName: { contains: query.q, mode: 'insensitive' },
          },
        },
      ];
    }

    if (query.area && query.area.length > 0) {
      where.project = {
        OR: query.area.map((a) => ({
          area: { equals: a, mode: 'insensitive' },
        })),
      };
    }

    if (query.propertyType && query.propertyType.length > 0) {
      where.propertyType = { in: query.propertyType };
    }

    if (query.bedroomsMin !== undefined) {
      where.bedrooms = { gte: query.bedroomsMin };
    }

    if (query.priceMin !== undefined) {
      where.priceMax = { gte: query.priceMin };
    }

    if (query.priceMax !== undefined) {
      where.priceMin = { lte: query.priceMax };
    }

    if (query.finishing && query.finishing.length > 0) {
      where.finishing = { in: query.finishing };
    }

    if (query.deliveryBefore !== undefined) {
      where.deliveryDate = { lte: query.deliveryBefore };
    }

    const order = query.order ?? 'desc';
    let orderBy: Prisma.PropertyOrderByWithRelationInput;
    if (query.sortBy === 'price') {
      orderBy = { priceMin: order };
    } else if (query.sortBy === 'deliveryDate') {
      orderBy = { deliveryDate: order };
    } else {
      orderBy = { createdAt: order };
    }

    const skip = (query.page - 1) * query.limit;
    const take = query.limit;

    const [items, total] = await Promise.all([
      this.prisma.tenant.property.findMany({
        where,
        orderBy,
        skip,
        take,
        include: { project: true },
      }),
      this.prisma.tenant.property.count({ where }),
    ]);

    return {
      items: items.map((p) => this.mapper.toListItemDto(p)),
      page: query.page,
      limit: query.limit,
      total,
    };
  }

  /**
   * GET /properties/:id - Property details.
   */
  async getPropertyById(id: string): Promise<PropertyDetailDto> {
    const property = await this.prisma.tenant.property.findUnique({
      where: { id },
      include: { project: true },
    });

    if (!property) {
      throw new NotFoundException('Property not found');
    }

    return this.mapper.toDetailDto(property);
  }

  /**
   * GET /leads/:id/property-matches - Rule-based ranking (readable access).
   */
  async getPropertyMatchesForLead(
    leadId: string,
    query: GetPropertyMatchesQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<PropertyMatchDto[]> {
    const lead = await this.leadAccessService.findReadable(leadId, user);

    const existingOptions = await this.prisma.tenant.propertyOption.findMany({
      where: { leadId: lead.id },
      select: { propertyId: true },
    });
    const sharedPropertyIdSet = new Set(
      existingOptions.map((o) => o.propertyId),
    );

    const where: Prisma.PropertyWhereInput = {
      isAvailable: true,
    };

    const lMin = toNullableNumber(lead.budgetMin);
    const lMax = toNullableNumber(lead.budgetMax);

    if (lMin !== null) {
      where.priceMax = { gte: Math.round(lMin * 0.7) };
    }
    if (lMax !== null) {
      where.priceMin = { lte: Math.round(lMax * 1.3) };
    }
    // Without a budget the cap would otherwise keep just the cheapest units: narrow the
    // candidates to the lead's preferred areas or type (anything else scores 0 anyway)
    if (
      lMin === null &&
      lMax === null &&
      (lead.preferredAreas.length > 0 || lead.propertyType)
    ) {
      where.OR = [
        ...lead.preferredAreas.map((area) => ({
          project: { area: { equals: area, mode: 'insensitive' as const } },
        })),
        ...(lead.propertyType ? [{ propertyType: lead.propertyType }] : []),
      ];
    }
    // Exclude already-shared properties before the cap so they cannot crowd out new candidates
    if (!query.includeShared && sharedPropertyIdSet.size > 0) {
      where.id = { notIn: [...sharedPropertyIdSet] };
    }

    // Bounded candidate query: filter in SQL by availability & widened price, cap at 200,
    // stable order so the candidate set is deterministic
    const candidates = await this.prisma.tenant.property.findMany({
      where,
      orderBy: [{ priceMin: 'asc' }, { id: 'asc' }],
      take: 200,
      include: { project: true },
    });

    const matches = candidates
      .map((candidate) => {
        const alreadyShared = sharedPropertyIdSet.has(candidate.id);
        const { score, reasons } = scorePropertyForLead(lead, candidate);
        return {
          property: candidate,
          score,
          reasons,
          alreadyShared,
        };
      })
      .filter((item) => query.includeShared || !item.alreadyShared)
      .sort((a, b) => {
        if (b.score !== a.score) {
          return b.score - a.score;
        }
        return b.property.createdAt.getTime() - a.property.createdAt.getTime();
      })
      .slice(0, query.limit ?? 10);

    return matches.map((m) =>
      this.mapper.toMatchDto(m.property, m.score, m.reasons, m.alreadyShared),
    );
  }

  /**
   * POST /leads/:id/property-options (assignee only).
   */
  async sharePropertyOptions(
    leadId: string,
    dto: CreatePropertyOptionDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<SharePropertyOptionsResponseDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      // Serialize shares for one lead (e.g. a double tap) so the option upsert below cannot
      // race into a unique violation or lose a sendCount increment
      await tx.$executeRaw`SELECT id FROM leads WHERE id = ${leadId} FOR UPDATE`;

      const lead = await this.leadAccessService.findWritable(leadId, user, tx);
      if (isClosedLeadStatus(lead.status)) {
        throw new BadRequestException(
          'Cannot share properties with a lead that is WON or LOST',
        );
      }

      // Fetch requested properties in tenant
      const properties = await tx.property.findMany({
        where: {
          id: { in: dto.propertyIds },
        },
        include: { project: true },
      });

      if (
        properties.length !== dto.propertyIds.length ||
        properties.some((p) => !p.isAvailable)
      ) {
        throw new BadRequestException(
          'One or more selected properties are unavailable or do not exist',
        );
      }

      // Preserve requested order
      const propertyMap = new Map(properties.map((p) => [p.id, p]));
      const orderedProperties = dto.propertyIds.map((id) =>
        propertyMap.get(id)!,
      );

      const now = new Date();
      const options: PropertyOptionDto[] = [];

      for (const prop of orderedProperties) {
        const existing = await tx.propertyOption.findUnique({
          where: {
            leadId_propertyId: {
              leadId: lead.id,
              propertyId: prop.id,
            },
          },
        });

        let savedOption;
        if (existing) {
          savedOption = await tx.propertyOption.update({
            where: { id: existing.id },
            data: {
              sendCount: existing.sendCount + 1,
              lastSentAt: now,
              channel: dto.channel,
              sentById: user.id,
            },
            include: PROPERTY_OPTION_INCLUDE,
          });
        } else {
          savedOption = await tx.propertyOption.create({
            data: {
              brokerageId: lead.brokerageId,
              leadId: lead.id,
              propertyId: prop.id,
              sentById: user.id,
              channel: dto.channel,
              sendCount: 1,
              firstSentAt: now,
              lastSentAt: now,
              feedback: PropertyFeedback.PENDING,
            },
            include: PROPERTY_OPTION_INCLUDE,
          });
        }

        options.push(this.mapper.toOptionDto(savedOption));
      }

      // Create Activity: PROPERTIES_SHARED
      const titles = orderedProperties.map((p) => p.title).join(', ');
      const content =
        `Shared ${orderedProperties.length} properties via ${dto.channel}: ${titles}`.slice(
          0,
          2000,
        );
      await tx.activity.create({
        data: {
          brokerageId: lead.brokerageId,
          leadId: lead.id,
          userId: user.id,
          type: ActivityType.PROPERTIES_SHARED,
          content,
          occurredAt: now,
        },
      });

      // Update lead.lastContactedAt if WHATSAPP or CALL
      let newLastContactedAt = lead.lastContactedAt;
      if (
        dto.channel === ShareChannel.WHATSAPP ||
        dto.channel === ShareChannel.CALL
      ) {
        newLastContactedAt =
          lead.lastContactedAt && lead.lastContactedAt > now
            ? lead.lastContactedAt
            : now;
        await tx.lead.update({
          where: { id: lead.id },
          data: { lastContactedAt: newLastContactedAt },
        });
      }

      // Transition to PROPERTIES_SENT if status is NEW, CONTACTED or QUALIFIED
      let currentStatus = lead.status;
      if (
        lead.status === LeadStatus.NEW ||
        lead.status === LeadStatus.CONTACTED ||
        lead.status === LeadStatus.QUALIFIED
      ) {
        await executeStatusTransition(tx, {
          leadId: lead.id,
          fromStatus: lead.status,
          toStatus: LeadStatus.PROPERTIES_SENT,
          brokerageId: lead.brokerageId,
          userId: user.id,
        });
        currentStatus = LeadStatus.PROPERTIES_SENT;
      }

      // WhatsApp builder (Arabic text + wa.me URL)
      let whatsappPayload: { text: string; url: string } | null = null;
      if (dto.channel === ShareChannel.WHATSAPP) {
        const leadPhone = this.crypto.decrypt(lead.phoneEncrypted);
        whatsappPayload = buildWhatsAppShareMessage({
          leadName: lead.fullName,
          leadPhone,
          properties: orderedProperties,
          message: dto.message,
        });
      }

      return {
        options,
        lead: {
          id: lead.id,
          status: currentStatus,
          lastContactedAt: newLastContactedAt,
        },
        whatsapp: whatsappPayload,
      };
    });
  }

  /**
   * GET /leads/:id/property-options (readable: assignee or team leader).
   */
  async getLeadPropertyOptions(
    leadId: string,
    query: GetPropertyOptionsQueryDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<PropertyOptionDto[]> {
    const lead = await this.leadAccessService.findReadable(leadId, user);

    const where: Prisma.PropertyOptionWhereInput = {
      leadId: lead.id,
    };

    if (query.feedback && query.feedback.length > 0) {
      where.feedback = { in: query.feedback };
    }

    const options = await this.prisma.tenant.propertyOption.findMany({
      where,
      orderBy: { lastSentAt: 'desc' },
      include: PROPERTY_OPTION_INCLUDE,
    });

    return options.map((opt) => this.mapper.toOptionDto(opt));
  }

  /**
   * PATCH /property-options/:id/feedback (lead's CURRENT assignee only).
   */
  async updatePropertyOptionFeedback(
    id: string,
    dto: UpdateFeedbackDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<PropertyOptionDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const option = await tx.propertyOption.findUnique({
        where: { id },
        include: {
          lead: { select: { id: true, assignedToId: true, brokerageId: true } },
          property: { select: { id: true, title: true } },
        },
      });

      if (!option || option.lead.assignedToId !== user.id) {
        throw new NotFoundException('Property option not found');
      }

      const now = new Date();
      const { count } = await tx.propertyOption.updateMany({
        where: {
          id: option.id,
          updatedAt: option.updatedAt,
        },
        data: {
          feedback: dto.feedback,
          feedbackNote: dto.note?.trim() ?? null,
          feedbackAt: now,
          updatedAt: now,
        },
      });

      if (count === 0) {
        throw new ConflictException(
          'Property option was concurrently modified by another request',
        );
      }

      const content = dto.note?.trim()
        ? `Feedback on ${option.property.title}: ${dto.feedback} - ${dto.note.trim()}`
        : `Feedback on ${option.property.title}: ${dto.feedback}`;

      await tx.activity.create({
        data: {
          brokerageId: option.lead.brokerageId,
          leadId: option.lead.id,
          userId: user.id,
          type: ActivityType.NOTE,
          content,
          occurredAt: now,
        },
      });

      const updated = await tx.propertyOption.findUniqueOrThrow({
        where: { id: option.id },
        include: PROPERTY_OPTION_INCLUDE,
      });

      return this.mapper.toOptionDto(updated);
    });
  }
}
