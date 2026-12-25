import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateOfferDto } from './create-offer.dto';
import { ClientOfferResponse, ClientResponseDto } from './client-response.dto';
import { WithdrawOfferDto } from './withdraw-offer.dto';
import { GetLeadOffersQueryDto } from './get-lead-offers-query.dto';
import { OfferStatus } from '@prisma/client';

describe('Offers DTOs Validation (Unit)', () => {
  const validatorOptions = {
    whitelist: true,
    forbidNonWhitelisted: true,
  };

  describe('CreateOfferDto', () => {
    it('validates a valid offer with installments', async () => {
      const futureDate = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
      const plain = {
        propertyId: 'clh1cairoprop000000000001',
        unitCode: 'B12-304/A',
        floor: 3,
        areaSqm: 180,
        totalPrice: 10500000,
        downPaymentAmount: 1575000,
        installmentYears: 8,
        discountPercent: 5,
        maintenanceDeposit: 800000,
        deliveryDate: futureDate,
        paymentPlanNotes: 'Quarterly payment plan',
      };

      const dto = plainToInstance(CreateOfferDto, plain);
      const errors = await validate(dto, validatorOptions);

      expect(errors.length).toBe(0);
    });

    it('validates a valid cash offer where downPaymentAmount equals totalPrice', async () => {
      const plain = {
        propertyId: 'clh1cairoprop000000000001',
        areaSqm: 100,
        totalPrice: 5000000,
        downPaymentAmount: 5000000,
        installmentYears: 0,
      };

      const dto = plainToInstance(CreateOfferDto, plain);
      const errors = await validate(dto, validatorOptions);

      expect(errors.length).toBe(0);
    });

    it('rejects cash offer where downPaymentAmount is less than totalPrice', async () => {
      const plain = {
        propertyId: 'clh1cairoprop000000000001',
        areaSqm: 100,
        totalPrice: 5000000,
        downPaymentAmount: 2000000,
        installmentYears: 0,
      };

      const dto = plainToInstance(CreateOfferDto, plain);
      const errors = await validate(dto, validatorOptions);

      expect(errors.length).toBeGreaterThan(0);
      const hasError = errors.some(
        (e) =>
          e.property === 'downPaymentAmount' ||
          e.property === 'installmentYears',
      );
      expect(hasError).toBe(true);
    });

    it('rejects downPaymentAmount exceeding totalPrice', async () => {
      const plain = {
        propertyId: 'clh1cairoprop000000000001',
        areaSqm: 100,
        totalPrice: 5000000,
        downPaymentAmount: 6000000,
        installmentYears: 5,
      };

      const dto = plainToInstance(CreateOfferDto, plain);
      const errors = await validate(dto, validatorOptions);

      expect(errors.some((e) => e.property === 'downPaymentAmount')).toBe(true);
    });

    it('rejects maintenanceDeposit exceeding totalPrice', async () => {
      const plain = {
        propertyId: 'clh1cairoprop000000000001',
        areaSqm: 100,
        totalPrice: 5000000,
        downPaymentAmount: 1000000,
        installmentYears: 5,
        maintenanceDeposit: 6000000,
      };

      const dto = plainToInstance(CreateOfferDto, plain);
      const errors = await validate(dto, validatorOptions);

      expect(errors.some((e) => e.property === 'maintenanceDeposit')).toBe(true);
    });

    it('rejects areaSqm out of bounds (20..5000)', async () => {
      const tooSmall = plainToInstance(CreateOfferDto, {
        propertyId: 'clh1cairoprop000000000001',
        areaSqm: 15,
        totalPrice: 5000000,
        downPaymentAmount: 5000000,
        installmentYears: 0,
      });
      const errorsSmall = await validate(tooSmall, validatorOptions);
      expect(errorsSmall.some((e) => e.property === 'areaSqm')).toBe(true);

      const tooLarge = plainToInstance(CreateOfferDto, {
        propertyId: 'clh1cairoprop000000000001',
        areaSqm: 5500,
        totalPrice: 5000000,
        downPaymentAmount: 5000000,
        installmentYears: 0,
      });
      const errorsLarge = await validate(tooLarge, validatorOptions);
      expect(errorsLarge.some((e) => e.property === 'areaSqm')).toBe(true);
    });

    it('rejects floor out of bounds (-2..100)', async () => {
      const tooLow = plainToInstance(CreateOfferDto, {
        propertyId: 'clh1cairoprop000000000001',
        floor: -3,
        areaSqm: 100,
        totalPrice: 5000000,
        downPaymentAmount: 5000000,
        installmentYears: 0,
      });
      const errorsLow = await validate(tooLow, validatorOptions);
      expect(errorsLow.some((e) => e.property === 'floor')).toBe(true);

      const tooHigh = plainToInstance(CreateOfferDto, {
        propertyId: 'clh1cairoprop000000000001',
        floor: 101,
        areaSqm: 100,
        totalPrice: 5000000,
        downPaymentAmount: 5000000,
        installmentYears: 0,
      });
      const errorsHigh = await validate(tooHigh, validatorOptions);
      expect(errorsHigh.some((e) => e.property === 'floor')).toBe(true);
    });

    it('rejects unitCode with invalid characters', async () => {
      const plain = {
        propertyId: 'clh1cairoprop000000000001',
        unitCode: 'Unit#12@$',
        areaSqm: 100,
        totalPrice: 5000000,
        downPaymentAmount: 5000000,
        installmentYears: 0,
      };

      const dto = plainToInstance(CreateOfferDto, plain);
      const errors = await validate(dto, validatorOptions);

      expect(errors.some((e) => e.property === 'unitCode')).toBe(true);
    });

    it('rejects past deliveryDate', async () => {
      const pastDate = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const plain = {
        propertyId: 'clh1cairoprop000000000001',
        areaSqm: 100,
        totalPrice: 5000000,
        downPaymentAmount: 5000000,
        installmentYears: 0,
        deliveryDate: pastDate,
      };

      const dto = plainToInstance(CreateOfferDto, plain);
      const errors = await validate(dto, validatorOptions);

      expect(errors.some((e) => e.property === 'deliveryDate')).toBe(true);
    });

    it('rejects control characters in paymentPlanNotes', async () => {
      const plain = {
        propertyId: 'clh1cairoprop000000000001',
        areaSqm: 100,
        totalPrice: 5000000,
        downPaymentAmount: 5000000,
        installmentYears: 0,
        paymentPlanNotes: 'Illegal \x00 null byte',
      };

      const dto = plainToInstance(CreateOfferDto, plain);
      const errors = await validate(dto, validatorOptions);

      expect(errors.some((e) => e.property === 'paymentPlanNotes')).toBe(true);
    });

    it('forbids tampering fields (version, status, createdById, brokerageId, leadId, respondedAt)', async () => {
      const plain = {
        propertyId: 'clh1cairoprop000000000001',
        areaSqm: 100,
        totalPrice: 5000000,
        downPaymentAmount: 5000000,
        installmentYears: 0,
        version: 99,
        status: 'ACCEPTED',
        createdById: 'usr-attacker',
        brokerageId: 'brk-attacker',
        leadId: 'lead-attacker',
        respondedAt: new Date().toISOString(),
      };

      const dto = plainToInstance(CreateOfferDto, plain);
      const errors = await validate(dto, validatorOptions);

      expect(errors.length).toBeGreaterThanOrEqual(6);
      const tamperedProps = errors.map((e) => e.property);
      expect(tamperedProps).toContain('version');
      expect(tamperedProps).toContain('status');
      expect(tamperedProps).toContain('createdById');
      expect(tamperedProps).toContain('brokerageId');
      expect(tamperedProps).toContain('leadId');
      expect(tamperedProps).toContain('respondedAt');
    });
  });

  describe('ClientResponseDto', () => {
    it('validates ACCEPTED and REJECTED responses', async () => {
      const acceptDto = plainToInstance(ClientResponseDto, {
        response: ClientOfferResponse.ACCEPTED,
        note: 'Agreed on terms',
      });
      const acceptErrors = await validate(acceptDto, validatorOptions);
      expect(acceptErrors.length).toBe(0);

      const rejectDto = plainToInstance(ClientResponseDto, {
        response: ClientOfferResponse.REJECTED,
      });
      const rejectErrors = await validate(rejectDto, validatorOptions);
      expect(rejectErrors.length).toBe(0);
    });

    it('rejects invalid response string', async () => {
      const invalidDto = plainToInstance(ClientResponseDto, {
        response: 'PENDING',
      });
      const errors = await validate(invalidDto, validatorOptions);
      expect(errors.some((e) => e.property === 'response')).toBe(true);
    });

    it('forbids tampering fields on ClientResponseDto', async () => {
      const plain = {
        response: ClientOfferResponse.ACCEPTED,
        status: 'ACCEPTED',
        version: 5,
        createdById: 'usr-attacker',
        brokerageId: 'brk-attacker',
        leadId: 'lead-attacker',
        respondedAt: new Date().toISOString(),
      };
      const dto = plainToInstance(ClientResponseDto, plain);
      const errors = await validate(dto, validatorOptions);

      expect(errors.length).toBeGreaterThanOrEqual(6);
    });
  });

  describe('WithdrawOfferDto', () => {
    it('validates a valid reason', async () => {
      const dto = plainToInstance(WithdrawOfferDto, {
        reason: 'Client chose a competing developer offer',
      });
      const errors = await validate(dto, validatorOptions);
      expect(errors.length).toBe(0);
    });

    it('rejects reason shorter than 3 or longer than 500 characters', async () => {
      const shortDto = plainToInstance(WithdrawOfferDto, { reason: 'No' });
      const errorsShort = await validate(shortDto, validatorOptions);
      expect(errorsShort.some((e) => e.property === 'reason')).toBe(true);

      const longDto = plainToInstance(WithdrawOfferDto, {
        reason: 'a'.repeat(501),
      });
      const errorsLong = await validate(longDto, validatorOptions);
      expect(errorsLong.some((e) => e.property === 'reason')).toBe(true);
    });

    it('forbids tampering fields on WithdrawOfferDto', async () => {
      const plain = {
        reason: 'Valid withdrawal reason',
        status: 'WITHDRAWN',
        version: 1,
      };
      const dto = plainToInstance(WithdrawOfferDto, plain);
      const errors = await validate(dto, validatorOptions);
      expect(errors.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('GetLeadOffersQueryDto', () => {
    it('transforms single status into array', async () => {
      const dto = plainToInstance(GetLeadOffersQueryDto, {
        status: OfferStatus.PROPOSED,
      });
      expect(dto.status).toEqual([OfferStatus.PROPOSED]);
      const errors = await validate(dto, validatorOptions);
      expect(errors.length).toBe(0);
    });

    it('handles multiple statuses in array', async () => {
      const dto = plainToInstance(GetLeadOffersQueryDto, {
        status: [OfferStatus.PROPOSED, OfferStatus.ACCEPTED],
      });
      expect(dto.status).toEqual([OfferStatus.PROPOSED, OfferStatus.ACCEPTED]);
      const errors = await validate(dto, validatorOptions);
      expect(errors.length).toBe(0);
    });
  });
});
