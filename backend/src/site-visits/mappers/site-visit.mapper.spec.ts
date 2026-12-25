import { jest } from '@jest/globals';
import { LeadStatus, SiteVisitStatus, VisitOutcome } from '@prisma/client';
import { FieldCryptoService } from '../../crypto/field-crypto.service';
import {
  SiteVisitMapper,
  SiteVisitPrismaEntity,
  SiteVisitWithLeadPrismaEntity,
} from './site-visit.mapper';

describe('SiteVisitMapper', () => {
  let mapper: SiteVisitMapper;
  let decryptMock: any;
  let cryptoService: FieldCryptoService;

  beforeEach(() => {
    decryptMock = jest.fn((val: string) => `decrypted:${val}`);
    cryptoService = {
      decrypt: decryptMock,
    } as any;
    mapper = new SiteVisitMapper(cryptoService);
  });

  const mockVisit: SiteVisitPrismaEntity = {
    id: 'sv-1',
    brokerageId: 'brk-1',
    leadId: 'lead-1',
    projectId: 'proj-1',
    propertyId: 'prop-1',
    userId: 'user-1',
    scheduledAt: new Date('2026-10-25T10:00:00.000Z'),
    durationMinutes: 90,
    meetingPoint: 'Clubhouse Entrance',
    note: 'VIP customer',
    status: SiteVisitStatus.SCHEDULED,
    rescheduleCount: 1,
    outcome: VisitOutcome.VERY_INTERESTED,
    outcomeNote: 'Ready to sign',
    cancelReason: null,
    completedAt: new Date('2026-10-25T11:30:00.000Z'),
    createdAt: new Date('2026-10-24T10:00:00.000Z'),
    updatedAt: new Date('2026-10-24T12:00:00.000Z'),
    user: {
      id: 'user-1',
      fullName: 'Ahmed Broker',
    },
    project: {
      id: 'proj-1',
      name: 'Palm Hills',
      developerName: 'Palm Hills Dev',
      area: 'New Cairo',
    },
    property: {
      id: 'prop-1',
      title: 'Villa 101',
    },
  };

  it('correctly maps SiteVisitPrismaEntity to SiteVisitDto and computes endsAt', () => {
    const dto = mapper.toDto(mockVisit);

    expect(dto.id).toBe('sv-1');
    expect(dto.leadId).toBe('lead-1');
    expect(dto.scheduledAt).toEqual(mockVisit.scheduledAt);
    expect(dto.durationMinutes).toBe(90);
    // endsAt = 10:00 + 90 min = 11:30
    expect(dto.endsAt).toEqual(new Date('2026-10-25T11:30:00.000Z'));
    expect(dto.meetingPoint).toBe('Clubhouse Entrance');
    expect(dto.note).toBe('VIP customer');
    expect(dto.status).toBe(SiteVisitStatus.SCHEDULED);
    expect(dto.rescheduleCount).toBe(1);
    expect(dto.outcome).toBe(VisitOutcome.VERY_INTERESTED);
    expect(dto.project).toEqual({
      id: 'proj-1',
      name: 'Palm Hills',
      developerName: 'Palm Hills Dev',
      area: 'New Cairo',
    });
    expect(dto.property).toEqual({
      id: 'prop-1',
      title: 'Villa 101',
    });
    expect(dto.user).toEqual({
      id: 'user-1',
      fullName: 'Ahmed Broker',
    });
  });

  it('handles null property gracefully', () => {
    const visitWithoutProperty: SiteVisitPrismaEntity = {
      ...mockVisit,
      propertyId: null,
      property: null,
    };
    const dto = mapper.toDto(visitWithoutProperty);
    expect(dto.property).toBeNull();
  });

  it('correctly maps SiteVisitWithLeadPrismaEntity to SiteVisitAgendaItemDto with decrypted phone', () => {
    const agendaVisit: SiteVisitWithLeadPrismaEntity = {
      ...mockVisit,
      lead: {
        id: 'lead-1',
        fullName: 'Omar Lead',
        phoneEncrypted: 'enc-phone-123',
        status: LeadStatus.SITE_VISIT,
      },
    };

    const agendaDto = mapper.toAgendaItemDto(agendaVisit);

    expect(agendaDto.lead).toEqual({
      id: 'lead-1',
      fullName: 'Omar Lead',
      phone: 'decrypted:enc-phone-123',
      status: LeadStatus.SITE_VISIT,
    });
    expect(decryptMock).toHaveBeenCalledWith('enc-phone-123');
  });
});
