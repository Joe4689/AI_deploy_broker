import { Injectable } from '@nestjs/common';
import {
  LeadStatus,
  Prisma,
  SiteVisitStatus,
  VisitOutcome,
} from '@prisma/client';
import { FieldCryptoService } from '../../crypto/field-crypto.service';
import {
  SiteVisitAgendaItemDto,
  SiteVisitDto,
} from '../dto/site-visit.dto';

export interface SiteVisitPrismaEntity {
  id: string;
  brokerageId: string;
  leadId: string;
  projectId: string;
  propertyId: string | null;
  userId: string;
  scheduledAt: Date;
  durationMinutes: number;
  meetingPoint: string | null;
  note: string | null;
  status: SiteVisitStatus;
  rescheduleCount: number;
  outcome: VisitOutcome | null;
  outcomeNote: string | null;
  cancelReason: string | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  user: {
    id: string;
    fullName: string;
  };
  project: {
    id: string;
    name: string;
    developerName: string;
    area: string;
  };
  property: {
    id: string;
    title: string;
  } | null;
}

/** Relations loaded for every site visit returned as a SiteVisitDto. */
export const SITE_VISIT_INCLUDE = {
  user: { select: { id: true, fullName: true } },
  project: {
    select: { id: true, name: true, developerName: true, area: true },
  },
  property: { select: { id: true, title: true } },
} satisfies Prisma.SiteVisitInclude;

export interface SiteVisitWithLeadPrismaEntity extends SiteVisitPrismaEntity {
  lead: {
    id: string;
    fullName: string;
    phoneEncrypted: string;
    status: LeadStatus;
  };
}

@Injectable()
export class SiteVisitMapper {
  constructor(private readonly crypto: FieldCryptoService) {}

  toDto(visit: SiteVisitPrismaEntity): SiteVisitDto {
    const endsAt = new Date(
      visit.scheduledAt.getTime() + visit.durationMinutes * 60 * 1000,
    );

    return {
      id: visit.id,
      leadId: visit.leadId,
      project: {
        id: visit.project.id,
        name: visit.project.name,
        developerName: visit.project.developerName,
        area: visit.project.area,
      },
      property: visit.property
        ? {
            id: visit.property.id,
            title: visit.property.title,
          }
        : null,
      scheduledAt: visit.scheduledAt,
      durationMinutes: visit.durationMinutes,
      endsAt,
      meetingPoint: visit.meetingPoint ?? null,
      note: visit.note ?? null,
      status: visit.status,
      rescheduleCount: visit.rescheduleCount,
      outcome: visit.outcome ?? null,
      outcomeNote: visit.outcomeNote ?? null,
      cancelReason: visit.cancelReason ?? null,
      completedAt: visit.completedAt ?? null,
      createdAt: visit.createdAt,
      updatedAt: visit.updatedAt,
      user: {
        id: visit.user.id,
        fullName: visit.user.fullName,
      },
    };
  }

  toAgendaItemDto(visit: SiteVisitWithLeadPrismaEntity): SiteVisitAgendaItemDto {
    const base = this.toDto(visit);
    return {
      id: base.id,
      leadId: base.leadId,
      project: base.project,
      property: base.property,
      scheduledAt: base.scheduledAt,
      durationMinutes: base.durationMinutes,
      endsAt: base.endsAt,
      meetingPoint: base.meetingPoint,
      note: base.note,
      status: base.status,
      rescheduleCount: base.rescheduleCount,
      outcome: base.outcome,
      outcomeNote: base.outcomeNote,
      cancelReason: base.cancelReason,
      completedAt: base.completedAt,
      createdAt: base.createdAt,
      updatedAt: base.updatedAt,
      user: base.user,
      lead: {
        id: visit.lead.id,
        fullName: visit.lead.fullName,
        phone: this.crypto.decrypt(visit.lead.phoneEncrypted),
        status: visit.lead.status,
      },
    };
  }
}
