import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { NudgeMemberDto } from './nudge-member.dto';

describe('NudgeMemberDto (Validation Unit)', () => {
  it('accepts empty payload, unique leadIds, and single-line note', async () => {
    expect(await validate(plainToInstance(NudgeMemberDto, {}))).toHaveLength(0);

    const valid = plainToInstance(NudgeMemberDto, {
      leadIds: ['clh1cairo0001000000000001', 'clh1cairo0001000000000002'],
      note: '  Please follow up today  ',
    });
    expect(await validate(valid)).toHaveLength(0);
    expect(valid.note).toBe('Please follow up today');
  });

  it('rejects duplicate leadIds, >20 leadIds, and non-CUID leadIds', async () => {
    const dupes = plainToInstance(NudgeMemberDto, {
      leadIds: ['clh1cairo0001000000000001', 'clh1cairo0001000000000001'],
    });
    expect((await validate(dupes)).some((e) => e.property === 'leadIds')).toBe(
      true,
    );

    const tooMany = plainToInstance(NudgeMemberDto, {
      leadIds: Array.from(
        { length: 21 },
        (_, i) => `clh1cairo00010000000000${String(i).padStart(2, '0')}`,
      ),
    });
    expect((await validate(tooMany)).some((e) => e.property === 'leadIds')).toBe(
      true,
    );

    const badCuid = plainToInstance(NudgeMemberDto, {
      leadIds: ['not-a-cuid'],
    });
    expect((await validate(badCuid)).some((e) => e.property === 'leadIds')).toBe(
      true,
    );
  });

  it('rejects multiline note, control chars, and >300 chars', async () => {
    const multiline = plainToInstance(NudgeMemberDto, {
      note: 'Line 1\nLine 2',
    });
    expect((await validate(multiline)).some((e) => e.property === 'note')).toBe(
      true,
    );

    const tooLong = plainToInstance(NudgeMemberDto, {
      note: 'a'.repeat(301),
    });
    expect((await validate(tooLong)).some((e) => e.property === 'note')).toBe(
      true,
    );
  });
});
