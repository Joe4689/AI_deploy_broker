import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LeadPriority, PropertyType } from '@prisma/client';
import { UpdateLeadDto } from './update-lead.dto';

describe('UpdateLeadDto (Validation Unit)', () => {
  it('validates a correct payload with all optional fields', async () => {
    const raw = {
      budgetMin: 5000000,
      budgetMax: 10000000,
      preferredAreas: ['New Cairo', 'Sheikh Zayed'],
      propertyType: PropertyType.APARTMENT,
      priority: LeadPriority.HIGH,
      notes: 'Client looking for delivery in 2027.',
    };

    const dto = plainToInstance(UpdateLeadDto, raw);
    const errors = await validate(dto);
    expect(errors.length).toBe(0);
    expect(dto.preferredAreas).toEqual(['New Cairo', 'Sheikh Zayed']);
  });

  it('validates empty payload (all fields optional)', async () => {
    const dto = plainToInstance(UpdateLeadDto, {});
    const errors = await validate(dto);
    expect(errors.length).toBe(0);
  });

  it('deduplicates preferredAreas and trims them', async () => {
    const raw = {
      preferredAreas: ['  New Cairo  ', 'New Cairo', 'Sheikh Zayed'],
    };

    const dto = plainToInstance(UpdateLeadDto, raw);
    const errors = await validate(dto);
    expect(errors.length).toBe(0);
    expect(dto.preferredAreas).toEqual(['New Cairo', 'Sheikh Zayed']);
  });

  it('rejects preferredAreas with more than 10 items', async () => {
    const raw = {
      preferredAreas: Array.from({ length: 11 }, (_, i) => `Area ${i + 1}`),
    };

    const dto = plainToInstance(UpdateLeadDto, raw);
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].property).toBe('preferredAreas');
  });

  it('rejects preferredAreas with strings shorter than 1 or longer than 60 characters', async () => {
    const rawShort = { preferredAreas: [''] };
    const dtoShort = plainToInstance(UpdateLeadDto, rawShort);
    const errorsShort = await validate(dtoShort);
    expect(errorsShort.length).toBeGreaterThan(0);

    const rawLong = { preferredAreas: ['a'.repeat(61)] };
    const dtoLong = plainToInstance(UpdateLeadDto, rawLong);
    const errorsLong = await validate(dtoLong);
    expect(errorsLong.length).toBeGreaterThan(0);
  });

  it('rejects budgetMin < 0 or budgetMax > 1,000,000,000', async () => {
    const rawNegative = { budgetMin: -1 };
    const dtoNegative = plainToInstance(UpdateLeadDto, rawNegative);
    const errorsNeg = await validate(dtoNegative);
    expect(errorsNeg.length).toBeGreaterThan(0);

    const rawOverMax = { budgetMax: 1_000_000_001 };
    const dtoOverMax = plainToInstance(UpdateLeadDto, rawOverMax);
    const errorsMax = await validate(dtoOverMax);
    expect(errorsMax.length).toBeGreaterThan(0);
  });

  it('rejects notes exceeding 2000 characters', async () => {
    const raw = { notes: 'a'.repeat(2001) };
    const dto = plainToInstance(UpdateLeadDto, raw);
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].property).toBe('notes');
  });

  it('rejects control characters in notes and preferredAreas', async () => {
    const rawNote = { notes: 'Notes with null byte\0injection' };
    const dtoNote = plainToInstance(UpdateLeadDto, rawNote);
    const errorsNote = await validate(dtoNote);
    expect(errorsNote.length).toBeGreaterThan(0);

    const rawArea = { preferredAreas: ['New\x07Cairo'] };
    const dtoArea = plainToInstance(UpdateLeadDto, rawArea);
    const errorsArea = await validate(dtoArea);
    expect(errorsArea.length).toBeGreaterThan(0);
  });

  it('allows multiline notes with standard newlines and tabs', async () => {
    const raw = { notes: 'Line 1\nLine 2\r\nLine 3\tindented' };
    const dto = plainToInstance(UpdateLeadDto, raw);
    const errors = await validate(dto);
    expect(errors.length).toBe(0);
  });
});
