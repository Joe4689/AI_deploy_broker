import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LeadStatus } from '@prisma/client';
import { ChangeLeadStatusDto } from './change-lead-status.dto';

describe('ChangeLeadStatusDto (Validation Unit)', () => {
  it('validates a transition to an active status without lostReason', async () => {
    const raw = {
      status: LeadStatus.CONTACTED,
      note: 'Spoke with lead regarding budget',
    };

    const dto = plainToInstance(ChangeLeadStatusDto, raw);
    const errors = await validate(dto);
    expect(errors.length).toBe(0);
  });

  it('validates transition to LOST with valid lostReason (3-500 chars)', async () => {
    const raw = {
      status: LeadStatus.LOST,
      lostReason: 'Client purchased in another compound through direct sales.',
      note: 'Archive for 6 months',
    };

    const dto = plainToInstance(ChangeLeadStatusDto, raw);
    const errors = await validate(dto);
    expect(errors.length).toBe(0);
  });

  it('rejects status=LOST without lostReason or with lostReason < 3 chars', async () => {
    const rawMissing = {
      status: LeadStatus.LOST,
    };
    const dtoMissing = plainToInstance(ChangeLeadStatusDto, rawMissing);
    const errorsMissing = await validate(dtoMissing);
    expect(errorsMissing.length).toBeGreaterThan(0);
    expect(errorsMissing.some((e) => e.property === 'lostReason')).toBe(true);

    const rawShort = {
      status: LeadStatus.LOST,
      lostReason: 'No',
    };
    const dtoShort = plainToInstance(ChangeLeadStatusDto, rawShort);
    const errorsShort = await validate(dtoShort);
    expect(errorsShort.length).toBeGreaterThan(0);
  });

  it('rejects lostReason exceeding 500 characters', async () => {
    const rawLong = {
      status: LeadStatus.LOST,
      lostReason: 'a'.repeat(501),
    };
    const dtoLong = plainToInstance(ChangeLeadStatusDto, rawLong);
    const errorsLong = await validate(dtoLong);
    expect(errorsLong.length).toBeGreaterThan(0);
  });

  it('rejects note exceeding 1000 characters', async () => {
    const rawLongNote = {
      status: LeadStatus.CONTACTED,
      note: 'a'.repeat(1001),
    };
    const dtoLongNote = plainToInstance(ChangeLeadStatusDto, rawLongNote);
    const errorsLongNote = await validate(dtoLongNote);
    expect(errorsLongNote.length).toBeGreaterThan(0);
  });

  it('rejects control characters in lostReason and note', async () => {
    const rawLost = {
      status: LeadStatus.LOST,
      lostReason: 'Client not\0interested',
    };
    const dtoLost = plainToInstance(ChangeLeadStatusDto, rawLost);
    const errorsLost = await validate(dtoLost);
    expect(errorsLost.length).toBeGreaterThan(0);

    const rawNote = {
      status: LeadStatus.CONTACTED,
      note: 'Called client\x07today',
    };
    const dtoNote = plainToInstance(ChangeLeadStatusDto, rawNote);
    const errorsNote = await validate(dtoNote);
    expect(errorsNote.length).toBeGreaterThan(0);
  });

  it('rejects invalid status enum values', async () => {
    const rawInvalid = {
      status: 'INVALID_STATUS',
    };
    const dtoInvalid = plainToInstance(ChangeLeadStatusDto, rawInvalid);
    const errorsInvalid = await validate(dtoInvalid);
    expect(errorsInvalid.length).toBeGreaterThan(0);
  });
});
