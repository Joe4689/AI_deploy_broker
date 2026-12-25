import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PropertyFeedback, ShareChannel } from '@prisma/client';
import { CreatePropertyOptionDto } from './create-property-option.dto';
import { GetPropertiesQueryDto } from './get-properties-query.dto';
import { UpdateFeedbackDto } from './update-feedback.dto';

describe('Properties DTO Validation (Unit)', () => {
  describe('GetPropertiesQueryDto', () => {
    it('validates and transforms query params successfully', async () => {
      const plain = {
        q: 'Palm Hills',
        area: 'New Cairo, Sheikh Zayed',
        propertyType: 'APARTMENT',
        bedroomsMin: '3',
        priceMin: '5000000',
        priceMax: '10000000',
        availableOnly: 'true',
        sortBy: 'price',
        order: 'asc',
        page: '2',
        limit: '15',
      };

      const dto = plainToInstance(GetPropertiesQueryDto, plain);
      const errors = await validate(dto);

      expect(errors.length).toBe(0);
      expect(dto.area).toEqual(['New Cairo', 'Sheikh Zayed']);
      expect(dto.propertyType).toEqual(['APARTMENT']);
      expect(dto.bedroomsMin).toBe(3);
      expect(dto.priceMin).toBe(5000000);
      expect(dto.priceMax).toBe(10000000);
      expect(dto.availableOnly).toBe(true);
      expect(dto.page).toBe(2);
      expect(dto.limit).toBe(15);
    });

    it('rejects q longer than 100 characters', async () => {
      const plain = {
        q: 'a'.repeat(101),
      };
      const dto = plainToInstance(GetPropertiesQueryDto, plain);
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'q')).toBe(true);
    });

    it('rejects control characters in q and area', async () => {
      const plain = {
        q: 'Palm\x00Hills',
        area: 'New\x07Cairo',
      };
      const dto = plainToInstance(GetPropertiesQueryDto, plain);
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'q')).toBe(true);
      expect(errors.some((e) => e.property === 'area')).toBe(true);
    });
  });

  describe('CreatePropertyOptionDto', () => {
    it('accepts valid cuid array, channel, and message', async () => {
      const plain = {
        propertyIds: ['clh1prop0000000000000001', 'clh1prop0000000000000002'],
        channel: ShareChannel.WHATSAPP,
        message: 'Hello, please review these options.',
      };

      const dto = plainToInstance(CreatePropertyOptionDto, plain);
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('rejects empty propertyIds array or more than 10 propertyIds', async () => {
      const emptyDto = plainToInstance(CreatePropertyOptionDto, {
        propertyIds: [],
        channel: ShareChannel.WHATSAPP,
      });
      const errorsEmpty = await validate(emptyDto);
      expect(errorsEmpty.some((e) => e.property === 'propertyIds')).toBe(true);

      const tooManyDto = plainToInstance(CreatePropertyOptionDto, {
        propertyIds: Array.from(
          { length: 11 },
          (_, i) => `clh1prop00000000000000${String(i).padStart(2, '0')}`,
        ),
        channel: ShareChannel.WHATSAPP,
      });
      const errorsTooMany = await validate(tooManyDto);
      expect(errorsTooMany.some((e) => e.property === 'propertyIds')).toBe(true);
    });

    it('rejects duplicate propertyIds in create payload', async () => {
      const dupDto = plainToInstance(CreatePropertyOptionDto, {
        propertyIds: ['clh1prop0000000000000001', 'clh1prop0000000000000001'],
        channel: ShareChannel.WHATSAPP,
      });
      const errors = await validate(dupDto);
      expect(errors.some((e) => e.property === 'propertyIds')).toBe(true);
    });

    it('rejects invalid CUID formats', async () => {
      const invalidCuidDto = plainToInstance(CreatePropertyOptionDto, {
        propertyIds: ['invalid-id-format'],
        channel: ShareChannel.WHATSAPP,
      });
      const errors = await validate(invalidCuidDto);
      expect(errors.some((e) => e.property === 'propertyIds')).toBe(true);
    });
  });

  describe('UpdateFeedbackDto', () => {
    it('accepts non-PENDING feedback values', async () => {
      for (const feedback of [
        PropertyFeedback.INTERESTED,
        PropertyFeedback.NOT_INTERESTED,
        PropertyFeedback.NEEDS_INFO,
        PropertyFeedback.VISIT_REQUESTED,
      ]) {
        const dto = plainToInstance(UpdateFeedbackDto, {
          feedback,
          note: 'Client likes it',
        });
        const errors = await validate(dto);
        expect(errors.length).toBe(0);
      }
    });

    it('rejects PENDING feedback', async () => {
      const dto = plainToInstance(UpdateFeedbackDto, {
        feedback: PropertyFeedback.PENDING,
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'feedback')).toBe(true);
    });

    it('rejects note with control characters or longer than 1000 characters', async () => {
      const controlDto = plainToInstance(UpdateFeedbackDto, {
        feedback: PropertyFeedback.INTERESTED,
        note: 'Note with \x00 null byte',
      });
      const controlErrors = await validate(controlDto);
      expect(controlErrors.some((e) => e.property === 'note')).toBe(true);

      const longDto = plainToInstance(UpdateFeedbackDto, {
        feedback: PropertyFeedback.INTERESTED,
        note: 'x'.repeat(1001),
      });
      const longErrors = await validate(longDto);
      expect(longErrors.some((e) => e.property === 'note')).toBe(true);
    });
  });
});
