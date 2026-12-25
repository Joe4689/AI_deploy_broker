import { Injectable } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  CampaignPlatform,
  LeadPriority,
  LeadStatus,
  Prisma,
  PropertyType,
} from '@prisma/client';
import { FieldCryptoService } from '../../crypto/field-crypto.service';
import { LeadDetailDto } from '../dto/lead-detail.dto';
import { LeadListItemDto } from '../dto/lead-list-item.dto';
import {
  CURRENT_SCORE_SELECT,
  CurrentScore,
  toLeadScoringDto,
} from '../utils/lead-score.util';

export interface LeadPrismaEntity {
  id: string;
  fullName: string;
  phoneEncrypted: string;
  phoneHash: string;
  emailEncrypted?: string | null;
  emailHash?: string | null;
  status: LeadStatus;
  priority: LeadPriority;
  score: number | null;
  currentScore?: CurrentScore | null;
  /** Only the newest client message, see LEAD_INCLUDE. */
  activities?: { occurredAt: Date }[];
  budgetMin: { toString(): string } | number | null;
  budgetMax: { toString(): string } | number | null;
  preferredAreas: string[];
  propertyType: PropertyType | null;
  notes?: string | null;
  lostReason?: string | null;
  brokerageId: string;
  campaignId?: string | null;
  assignedToId?: string | null;
  assignedAt: Date | null;
  lastContactedAt: Date | null;
  nextFollowUpAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  campaign?: {
    id: string;
    name: string;
    platform: CampaignPlatform;
  } | null;
  assignedTo?: {
    id: string;
    fullName: string;
  } | null;
}

/** Relations loaded for every lead returned as a list item or detail DTO. */
export const LEAD_INCLUDE = {
  campaign: { select: { id: true, name: true, platform: true } },
  assignedTo: { select: { id: true, fullName: true } },
  currentScore: { select: CURRENT_SCORE_SELECT },
  activities: {
    where: {
      type: ActivityType.WHATSAPP,
      direction: ActivityDirection.INBOUND,
    },
    orderBy: { occurredAt: 'desc' },
    take: 1,
    select: { occurredAt: true },
  },
} satisfies Prisma.LeadInclude;

/** Converts a nullable Prisma Decimal (or number) to a plain number. */
export function toNullableNumber(
  value: { toString(): string } | number | null | undefined,
): number | null {
  return value === null || value === undefined ? null : Number(value);
}

@Injectable()
export class LeadMapper {
  constructor(private readonly crypto: FieldCryptoService) {}

  toListItemDto(lead: LeadPrismaEntity): LeadListItemDto {
    return {
      id: lead.id,
      fullName: lead.fullName,
      phone: this.crypto.decrypt(lead.phoneEncrypted),
      status: lead.status,
      priority: lead.priority,
      score: lead.score ?? null,
      scoring: lead.currentScore ? toLeadScoringDto(lead.currentScore) : null,
      propertyType: lead.propertyType ?? null,
      budgetMin: toNullableNumber(lead.budgetMin),
      budgetMax: toNullableNumber(lead.budgetMax),
      preferredAreas: lead.preferredAreas ?? [],
      nextFollowUpAt: lead.nextFollowUpAt ?? null,
      lastContactedAt: lead.lastContactedAt ?? null,
      lastClientMessageAt: lead.activities?.[0]?.occurredAt ?? null,
      assignedAt: lead.assignedAt ?? null,
      createdAt: lead.createdAt,
      campaign: lead.campaign
        ? {
            id: lead.campaign.id,
            name: lead.campaign.name,
            platform: lead.campaign.platform,
          }
        : null,
    };
  }

  toDetailDto(lead: LeadPrismaEntity): LeadDetailDto {
    return Object.assign(this.toListItemDto(lead), {
      email: lead.emailEncrypted
        ? this.crypto.decrypt(lead.emailEncrypted)
        : null,
      notes: lead.notes ?? null,
      lostReason: lead.lostReason ?? null,
      updatedAt: lead.updatedAt,
      assignedTo: lead.assignedTo
        ? {
            id: lead.assignedTo.id,
            fullName: lead.assignedTo.fullName,
          }
        : null,
    });
  }
}
