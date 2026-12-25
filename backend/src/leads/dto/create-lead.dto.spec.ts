import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateLeadDto } from './create-lead.dto';

describe('CreateLeadDto Validation', () => {
  async function validateDto(plain: Record<string, unknown>) {
    const instance = plainToInstance(CreateLeadDto, plain);
    const errors = await validate(instance);
    return { instance, errors };
  }

  it('normalizes Egyptian phones and trims fullName/email/notes', async () => {
    const { instance, errors } = await validateDto({
      fullName: '  Karim Mansour  ',
      phone: '010-1234-5678',
      email: '  Karim@Example.COM ',
      preferredAreas: [' New Cairo ', 'New Cairo', 'Sheikh Zayed'],
      notes: '  Interested in villas  ',
    });
    expect(errors).toHaveLength(0);
    expect(instance.fullName).toBe('Karim Mansour');
    expect(instance.phone).toBe('+201012345678');
    expect(instance.email).toBe('Karim@Example.COM');
    expect(instance.preferredAreas).toEqual(['New Cairo', 'Sheikh Zayed']);
    expect(instance.notes).toBe('Interested in villas');
  });

  it('rejects invalid phone numbers including letters or non-mobile prefixes', async () => {
    for (const phone of ['not-a-phone', '01012345678abc', '01912345678', '0223456789', '+14155552671']) {
      const { errors } = await validateDto({ fullName: 'Test Lead', phone });
      expect(errors.map((e) => e.property)).toContain('phone');
    }
  });

  it('rejects invalid email and control characters', async () => {
    const badEmail = await validateDto({
      fullName: 'Test Lead',
      phone: '01012345678',
      email: 'not-an-email',
    });
    expect(badEmail.errors.map((e) => e.property)).toContain('email');

    const badName = await validateDto({
      fullName: 'Test\u0000Lead',
      phone: '01012345678',
    });
    expect(badName.errors.map((e) => e.property)).toContain('fullName');
  });
});
