import { jest } from '@jest/globals';
import {
  CampaignPlatform,
  LeadPriority,
  LeadStatus,
  PropertyType,
} from '@prisma/client';
import { FieldCryptoService } from '../../crypto/field-crypto.service';
import { LeadMapper, LeadPrismaEntity } from './lead.mapper';

describe('LeadMapper (Unit)', () => {
  let mapper: LeadMapper;
  let mockCrypto: FieldCryptoService;

  beforeEach(() => {
    mockCrypto = {
      decrypt: jest.fn((token: string) => {
        if (token === 'enc_phone') return '+201012345678';
        if (token === 'enc_email') return 'lead@example.com';
        return 'decrypted';
      }),
    } as unknown as FieldCryptoService;

    mapper = new LeadMapper(mockCrypto);
  });

  const sampleLead: LeadPrismaEntity = {
    id: 'cjld2cyuq0000t3rmniod0001',
    fullName: 'Karim Ahmed',
    phoneEncrypted: 'enc_phone',
    phoneHash: 'hash_phone',
    emailEncrypted: 'enc_email',
    emailHash: 'hash_email',
    status: LeadStatus.QUALIFIED,
    priority: LeadPriority.HIGH,
    score: 87.5,
    budgetMin: '5000000' as any,
    budgetMax: '10000000' as any,
    preferredAreas: ['New Cairo', 'Mostakbal City'],
    propertyType: PropertyType.APARTMENT,
    notes: 'Looking for 3BR duplex',
    lostReason: null,
    brokerageId: 'brk-cairo-1',
    campaignId: 'camp-1',
    assignedToId: 'usr-broker-1',
    assignedAt: new Date('2026-10-24T00:00:00Z'),
    lastContactedAt: new Date('2026-10-24T01:00:00Z'),
    nextFollowUpAt: new Date('2026-10-25T10:00:00Z'),
    createdAt: new Date('2026-10-20T12:00:00Z'),
    updatedAt: new Date('2026-10-24T02:00:00Z'),
    campaign: {
      id: 'camp-1',
      name: 'Autumn Luxury 2026',
      platform: CampaignPlatform.FACEBOOK,
    },
    assignedTo: {
      id: 'usr-broker-1',
      fullName: 'Amr Hassan',
    },
  };

  it('maps to LeadListItemDto with decrypted phone, number budgets, and no sensitive leak', () => {
    const item = mapper.toListItemDto(sampleLead);

    expect(item.id).toBe(sampleLead.id);
    expect(item.fullName).toBe('Karim Ahmed');
    expect(item.phone).toBe('+201012345678');
    expect(item.status).toBe(LeadStatus.QUALIFIED);
    expect(item.priority).toBe(LeadPriority.HIGH);
    expect(item.score).toBe(87.5);
    expect(item.budgetMin).toBe(5000000);
    expect(typeof item.budgetMin).toBe('number');
    expect(item.budgetMax).toBe(10000000);
    expect(typeof item.budgetMax).toBe('number');
    expect(item.preferredAreas).toEqual(['New Cairo', 'Mostakbal City']);
    expect(item.propertyType).toBe(PropertyType.APARTMENT);
    expect(item.campaign).toEqual({
      id: 'camp-1',
      name: 'Autumn Luxury 2026',
      platform: CampaignPlatform.FACEBOOK,
    });

    // Verify sensitive internals are NOT present
    const keys = Object.keys(item);
    expect(keys).not.toContain('phoneHash');
    expect(keys).not.toContain('emailHash');
    expect(keys).not.toContain('phoneEncrypted');
    expect(keys).not.toContain('emailEncrypted');
    expect(keys).not.toContain('brokerageId');
    expect(keys).not.toContain('assignedToId');
    expect(keys).not.toContain('campaignId');
  });

  it('gives the time of the newest client message, or null without one', () => {
    const at = new Date('2026-10-24T03:00:00Z');
    expect(
      mapper.toListItemDto({ ...sampleLead, activities: [{ occurredAt: at }] })
        .lastClientMessageAt,
    ).toEqual(at);
    expect(
      mapper.toListItemDto({ ...sampleLead, activities: [] })
        .lastClientMessageAt,
    ).toBeNull();
  });

  it('maps to LeadDetailDto including decrypted email, notes, lostReason, and assignedTo', () => {
    const detail = mapper.toDetailDto(sampleLead);

    expect(detail.email).toBe('lead@example.com');
    expect(detail.notes).toBe('Looking for 3BR duplex');
    expect(detail.lostReason).toBeNull();
    expect(detail.updatedAt).toEqual(sampleLead.updatedAt);
    expect(detail.assignedTo).toEqual({
      id: 'usr-broker-1',
      fullName: 'Amr Hassan',
    });

    // Verify sensitive internals are NOT present
    const keys = Object.keys(detail);
    expect(keys).not.toContain('phoneHash');
    expect(keys).not.toContain('emailHash');
    expect(keys).not.toContain('phoneEncrypted');
    expect(keys).not.toContain('emailEncrypted');
    expect(keys).not.toContain('brokerageId');
    expect(keys).not.toContain('assignedToId');
  });

  it('handles null email and optional fields gracefully', () => {
    const minimalLead: LeadPrismaEntity = {
      ...sampleLead,
      emailEncrypted: null,
      budgetMin: null,
      budgetMax: null,
      campaign: null,
      assignedTo: null,
    };

    const detail = mapper.toDetailDto(minimalLead);
    expect(detail.email).toBeNull();
    expect(detail.budgetMin).toBeNull();
    expect(detail.budgetMax).toBeNull();
    expect(detail.campaign).toBeNull();
    expect(detail.assignedTo).toBeNull();
  });
});
