import {
  FinishingType,
  PropertyFeedback,
  PropertyType,
  ShareChannel,
} from '@prisma/client';
import {
  PropertyMapper,
  PropertyOptionWithRelations,
  PropertyWithProject,
} from './property.mapper';

describe('PropertyMapper (Unit)', () => {
  let mapper: PropertyMapper;

  beforeEach(() => {
    mapper = new PropertyMapper();
  });

  const mockProject = {
    id: 'proj-1',
    brokerageId: 'secret-brokerage-id-123',
    name: 'Palm Hills New Cairo',
    developerName: 'Palm Hills Developments',
    city: 'Cairo',
    area: 'New Cairo',
    description: 'Luxury community',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockProperty: PropertyWithProject = {
    id: 'prop-1',
    brokerageId: 'secret-brokerage-id-123',
    projectId: 'proj-1',
    title: 'Palm Hills 3-Bed Apartment',
    propertyType: PropertyType.APARTMENT,
    bedrooms: 3,
    bathrooms: 2,
    areaSqm: 180,
    priceMin: { toString: () => '9000000.00' } as any,
    priceMax: { toString: () => '11000000.00' } as any,
    downPaymentPercent: 10,
    installmentYears: 8,
    finishing: FinishingType.SEMI_FINISHED,
    deliveryDate: new Date('2028-06-30T00:00:00.000Z'),
    isAvailable: true,
    description: 'Unit overlooking garden',
    imageUrls: ['https://images.brokeriq.com/1.jpg'],
    project: mockProject,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockOption: PropertyOptionWithRelations = {
    id: 'opt-1',
    brokerageId: 'secret-brokerage-id-123',
    leadId: 'lead-1',
    propertyId: 'prop-1',
    sentById: 'usr-1',
    channel: ShareChannel.WHATSAPP,
    sendCount: 2,
    firstSentAt: new Date(),
    lastSentAt: new Date(),
    feedback: PropertyFeedback.INTERESTED,
    feedbackNote: 'Interested in financing plan',
    feedbackAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    property: mockProperty,
    sentBy: {
      id: 'usr-1',
      fullName: 'Amr Hassan',
    },
  };

  it('toListItemDto strips brokerageId and exposes prices as numbers', () => {
    const dto = mapper.toListItemDto(mockProperty);

    expect((dto as any).brokerageId).toBeUndefined();
    expect((dto.project as any).brokerageId).toBeUndefined();
    expect(typeof dto.priceMin).toBe('number');
    expect(dto.priceMin).toBe(9000000);
    expect(typeof dto.priceMax).toBe('number');
    expect(dto.priceMax).toBe(11000000);
    expect(dto.title).toBe('Palm Hills 3-Bed Apartment');
    expect(dto.project.name).toBe('Palm Hills New Cairo');
  });

  it('toOptionDto strips brokerageId and maps sentBy summary cleanly', () => {
    const dto = mapper.toOptionDto(mockOption);

    expect((dto as any).brokerageId).toBeUndefined();
    expect((dto.property as any).brokerageId).toBeUndefined();
    expect(dto.sentBy.id).toBe('usr-1');
    expect(dto.sentBy.fullName).toBe('Amr Hassan');
    expect(dto.feedback).toBe(PropertyFeedback.INTERESTED);
    expect(dto.sendCount).toBe(2);
  });

  it('toMatchDto produces clean PropertyMatchDto without internal leakage', () => {
    const match = mapper.toMatchDto(
      mockProperty,
      95,
      ['Price within budget', 'Location matches preferred area (New Cairo)'],
      false,
    );

    expect((match as any).brokerageId).toBeUndefined();
    expect((match.property as any).brokerageId).toBeUndefined();
    expect(match.score).toBe(95);
    expect(match.alreadyShared).toBe(false);
    expect(match.reasons.length).toBe(2);
  });
});
