import { Injectable } from '@nestjs/common';
import {
  FollowUpStatus,
  FollowUpType,
  LeadStatus,
  Prisma,
} from '@prisma/client';
import { FieldCryptoService } from '../../crypto/field-crypto.service';
import { AgendaItemDto, FollowUpDto } from '../dto/follow-up.dto';

export interface FollowUpPrismaEntity {
  id: string;
  brokerageId: string;
  leadId: string;
  userId: string;
  type: FollowUpType;
  dueAt: Date;
  note: string | null;
  status: FollowUpStatus;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  user: {
    id: string;
    fullName: string;
  };
}

export interface FollowUpWithLeadPrismaEntity extends FollowUpPrismaEntity {
  lead: {
    id: string;
    fullName: string;
    phoneEncrypted: string;
    status: LeadStatus;
  };
}

/** Relations loaded for every follow-up returned as a FollowUpDto. */
export const FOLLOW_UP_INCLUDE = {
  user: { select: { id: true, fullName: true } },
} satisfies Prisma.FollowUpInclude;

@Injectable()
export class FollowUpMapper {
  constructor(private readonly crypto: FieldCryptoService) {}

  toDto(followUp: FollowUpPrismaEntity): FollowUpDto {
    return {
      id: followUp.id,
      leadId: followUp.leadId,
      type: followUp.type,
      dueAt: followUp.dueAt,
      note: followUp.note ?? null,
      status: followUp.status,
      completedAt: followUp.completedAt ?? null,
      createdAt: followUp.createdAt,
      updatedAt: followUp.updatedAt,
      user: {
        id: followUp.user.id,
        fullName: followUp.user.fullName,
      },
    };
  }

  toAgendaItemDto(followUp: FollowUpWithLeadPrismaEntity): AgendaItemDto {
    return Object.assign(this.toDto(followUp), {
      lead: {
        id: followUp.lead.id,
        fullName: followUp.lead.fullName,
        phone: this.crypto.decrypt(followUp.lead.phoneEncrypted),
        status: followUp.lead.status,
      },
    });
  }
}
