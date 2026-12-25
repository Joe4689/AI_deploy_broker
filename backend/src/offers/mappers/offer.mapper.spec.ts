import { OfferStatus, Prisma } from '@prisma/client';
import { OfferMapper, OfferWithRelations } from './offer.mapper';

describe('OfferMapper (Unit)', () => {
  let mapper: OfferMapper;

  beforeEach(() => {
    mapper = new OfferMapper();
  });

  it('maps an offer entity with installments and maintenance to OfferDto', () => {
    const mockOffer: OfferWithRelations = {
      id: 'offer-1',
      brokerageId: 'brokerage-1',
      leadId: 'lead-1',
      propertyId: 'prop-1',
      createdById: 'user-1',
      version: 2,
      unitCode: 'B12-304',
      floor: 3,
      areaSqm: 180,
      totalPrice: new Prisma.Decimal('10500000.00'),
      downPaymentAmount: new Prisma.Decimal('1575000.00'),
      installmentYears: 8,
      discountPercent: new Prisma.Decimal('5.00'),
      maintenanceDeposit: new Prisma.Decimal('800000.00'),
      deliveryDate: new Date('2028-06-30T00:00:00.000Z'),
      paymentPlanNotes: 'Quarterly checks',
      status: OfferStatus.PROPOSED,
      clientResponseNote: null,
      respondedAt: null,
      createdAt: new Date('2026-10-24T10:00:00.000Z'),
      updatedAt: new Date('2026-10-24T10:00:00.000Z'),
      property: {
        id: 'prop-1',
        title: 'Palm Hills Villa',
        project: {
          id: 'proj-1',
          name: 'Palm Hills New Cairo',
          developerName: 'Palm Hills',
        },
      },
      createdBy: {
        id: 'user-1',
        fullName: 'Karim Mansour',
      },
    };

    const dto = mapper.toDto(mockOffer);

    expect(dto.id).toBe('offer-1');
    expect(dto.leadId).toBe('lead-1');
    expect(dto.property.title).toBe('Palm Hills Villa');
    expect(dto.property.project.developerName).toBe('Palm Hills');
    expect(dto.createdBy.fullName).toBe('Karim Mansour');
    expect(dto.totalPrice).toBe(10500000);
    expect(dto.downPaymentAmount).toBe(1575000);
    expect(dto.downPaymentPercent).toBe(15);
    expect(dto.discountPercent).toBe(5);
    expect(dto.maintenanceDeposit).toBe(800000);
    // financed = 10,500,000 - 1,575,000 - 800,000 = 8,125,000 / 96 = 84635.4166... -> 84635.42
    expect(dto.monthlyInstallment).toBe(92968.75); // (10.5M - 1.575M) / 96; maintenance not financed
    expect(dto.status).toBe(OfferStatus.PROPOSED);
  });

  it('maps cash offer with null monthlyInstallment', () => {
    const mockCashOffer: OfferWithRelations = {
      id: 'offer-2',
      brokerageId: 'brokerage-1',
      leadId: 'lead-1',
      propertyId: 'prop-1',
      createdById: 'user-1',
      version: 1,
      unitCode: null,
      floor: null,
      areaSqm: 120,
      totalPrice: new Prisma.Decimal('5000000.00'),
      downPaymentAmount: new Prisma.Decimal('5000000.00'),
      installmentYears: 0,
      discountPercent: null,
      maintenanceDeposit: null,
      deliveryDate: null,
      paymentPlanNotes: null,
      status: OfferStatus.ACCEPTED,
      clientResponseNote: 'Full cash payment agreed',
      respondedAt: new Date('2026-10-24T12:00:00.000Z'),
      createdAt: new Date('2026-10-24T10:00:00.000Z'),
      updatedAt: new Date('2026-10-24T12:00:00.000Z'),
      property: {
        id: 'prop-1',
        title: 'Apartment 101',
        project: {
          id: 'proj-1',
          name: 'Project One',
          developerName: 'Dev One',
        },
      },
      createdBy: {
        id: 'user-1',
        fullName: 'Karim Mansour',
      },
    };

    const dto = mapper.toDto(mockCashOffer);

    expect(dto.installmentYears).toBe(0);
    expect(dto.downPaymentPercent).toBe(100);
    expect(dto.monthlyInstallment).toBeNull();
    expect(dto.clientResponseNote).toBe('Full cash payment agreed');
    expect(dto.status).toBe(OfferStatus.ACCEPTED);
  });
});
