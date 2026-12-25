import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ReassignLeadDto } from './reassign-lead.dto';

describe('ReassignLeadDto (Validation Unit)', () => {
  it('accepts seeded user ID such as usr-cairo-broker-1 without reason', async () => {
    const dto = plainToInstance(ReassignLeadDto, {
      toUserId: 'usr-cairo-broker-1',
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('accepts CUID user ID and multiline reason (trimmed)', async () => {
    const dto = plainToInstance(ReassignLeadDto, {
      toUserId: 'clh1cairo0001000000000002',
      reason: '  First line\nSecond line\r\nThird line  ',
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
    expect(dto.reason).toBe('First line\nSecond line\r\nThird line');
  });

  it('rejects missing or invalid toUserId', async () => {
    const missingErrors = await validate(plainToInstance(ReassignLeadDto, {}));
    expect(missingErrors.some((e) => e.property === 'toUserId')).toBe(true);

    const emptyErrors = await validate(
      plainToInstance(ReassignLeadDto, { toUserId: '' }),
    );
    expect(emptyErrors.some((e) => e.property === 'toUserId')).toBe(true);

    const invalidCharErrors = await validate(
      plainToInstance(ReassignLeadDto, { toUserId: 'usr cairo@1' }),
    );
    expect(invalidCharErrors.some((e) => e.property === 'toUserId')).toBe(true);

    const tooLongErrors = await validate(
      plainToInstance(ReassignLeadDto, { toUserId: 'a'.repeat(65) }),
    );
    expect(tooLongErrors.some((e) => e.property === 'toUserId')).toBe(true);
  });

  it('rejects reason exceeding 500 characters', async () => {
    const dto = plainToInstance(ReassignLeadDto, {
      toUserId: 'usr-cairo-broker-1',
      reason: 'a'.repeat(501),
    });

    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'reason')).toBe(true);
  });

  it('accepts reason of exactly 500 characters', async () => {
    const dto = plainToInstance(ReassignLeadDto, {
      toUserId: 'usr-cairo-broker-1',
      reason: 'a'.repeat(500),
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('rejects reason containing NUL or other disallowed control characters', async () => {
    const nulDto = plainToInstance(ReassignLeadDto, {
      toUserId: 'usr-cairo-broker-1',
      reason: 'Reassigned\u0000now',
    });
    const nulErrors = await validate(nulDto);
    expect(nulErrors.some((e) => e.property === 'reason')).toBe(true);

    const bellDto = plainToInstance(ReassignLeadDto, {
      toUserId: 'usr-cairo-broker-1',
      reason: 'Reassigned\x07now',
    });
    const bellErrors = await validate(bellDto);
    expect(bellErrors.some((e) => e.property === 'reason')).toBe(true);
  });
});
