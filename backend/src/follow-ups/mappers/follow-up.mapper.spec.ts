import { jest } from '@jest/globals';
import { FollowUpStatus, FollowUpType, LeadStatus } from '@prisma/client';
import { FieldCryptoService } from '../../crypto/field-crypto.service';
import {
  FollowUpMapper,
  FollowUpPrismaEntity,
  FollowUpWithLeadPrismaEntity,
} from './follow-up.mapper';

describe('FollowUpMapper', () => {
  let mapper: FollowUpMapper;
  let mockCrypto: any;

  beforeEach(() => {
    mockCrypto = {
      decrypt: jest.fn((val: string) => `decrypted_${val}`),
    };
    mapper = new FollowUpMapper(mockCrypto as unknown as FieldCryptoService);
  });

  it('maps FollowUp entity to FollowUpDto and excludes brokerageId', () => {
    const entity: FollowUpPrismaEntity = {
      id: 'fu-1',
      brokerageId: 'brk-secret-1',
      leadId: 'lead-1',
      userId: 'usr-1',
      type: FollowUpType.CALL,
      dueAt: new Date('2026-10-25T12:00:00Z'),
      note: 'Call client about project',
      status: FollowUpStatus.PENDING,
      completedAt: null,
      createdAt: new Date('2026-10-24T10:00:00Z'),
      updatedAt: new Date('2026-10-24T10:00:00Z'),
      user: {
        id: 'usr-1',
        fullName: 'Broker Amr',
      },
    };

    const dto = mapper.toDto(entity);

    expect(dto.id).toBe('fu-1');
    expect(dto.leadId).toBe('lead-1');
    expect(dto.type).toBe(FollowUpType.CALL);
    expect(dto.status).toBe(FollowUpStatus.PENDING);
    expect(dto.user).toEqual({ id: 'usr-1', fullName: 'Broker Amr' });

    const keys = Object.keys(dto);
    expect(keys).not.toContain('brokerageId');
    expect(keys).not.toContain('userId');
  });

  it('maps to AgendaItemDto with decrypted phone and no encrypted fields', () => {
    const entity: FollowUpWithLeadPrismaEntity = {
      id: 'fu-1',
      brokerageId: 'brk-secret-1',
      leadId: 'lead-1',
      userId: 'usr-1',
      type: FollowUpType.WHATSAPP,
      dueAt: new Date('2026-10-25T14:00:00Z'),
      note: 'WhatsApp message',
      status: FollowUpStatus.PENDING,
      completedAt: null,
      createdAt: new Date('2026-10-24T10:00:00Z'),
      updatedAt: new Date('2026-10-24T10:00:00Z'),
      user: {
        id: 'usr-1',
        fullName: 'Broker Amr',
      },
      lead: {
        id: 'lead-1',
        fullName: 'Lead Ahmed',
        phoneEncrypted: 'enc_01001234567',
        status: LeadStatus.NEW,
      },
    };

    const dto = mapper.toAgendaItemDto(entity);

    expect(dto.id).toBe('fu-1');
    expect(dto.lead.fullName).toBe('Lead Ahmed');
    expect(dto.lead.phone).toBe('decrypted_enc_01001234567');
    expect(dto.lead.status).toBe(LeadStatus.NEW);

    const leadKeys = Object.keys(dto.lead);
    expect(leadKeys).not.toContain('phoneEncrypted');
    expect(leadKeys).not.toContain('phoneHash');
  });
});
