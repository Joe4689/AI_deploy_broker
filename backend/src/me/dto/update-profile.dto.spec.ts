import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateProfileDto } from './update-profile.dto';

describe('UpdateProfileDto Validation', () => {
  async function validateDto(plain: Record<string, unknown>) {
    const instance = plainToInstance(UpdateProfileDto, plain);
    const errors = await validate(instance);
    return { instance, errors };
  }

  describe('fullName validation and trimming', () => {
    it('accepts valid fullName and trims whitespace', async () => {
      const { instance, errors } = await validateDto({
        fullName: '  Ahmed Hassan  ',
      });
      expect(errors.length).toBe(0);
      expect(instance.fullName).toBe('Ahmed Hassan');
    });

    it('rejects fullName shorter than 2 characters (after trimming)', async () => {
      const { errors } = await validateDto({ fullName: ' A ' });
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('fullName');
    });

    it('rejects whitespace-only fullName', async () => {
      const { errors } = await validateDto({ fullName: '     ' });
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('fullName');
    });

    it('rejects fullName longer than 100 characters', async () => {
      const { errors } = await validateDto({ fullName: 'a'.repeat(101) });
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('fullName');
    });

    it('rejects fullName containing control characters', async () => {
      const { errors } = await validateDto({
        fullName: 'Ahmed\u0000Hassan',
      });
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('fullName');
    });
  });

  describe('phone normalization and Egyptian mobile format (+201[0125]XXXXXXXX)', () => {
    it('normalizes local 010 number to +2010XXXXXXXX', async () => {
      const { instance, errors } = await validateDto({
        phone: '01012345678',
      });
      expect(errors.length).toBe(0);
      expect(instance.phone).toBe('+201012345678');
    });

    it('normalizes local 011, 012, 015 numbers', async () => {
      for (const prefix of ['011', '012', '015']) {
        const raw = `${prefix}98765432`;
        const { instance, errors } = await validateDto({ phone: raw });
        expect(errors.length).toBe(0);
        expect(instance.phone).toBe(`+20${prefix.slice(1)}98765432`);
      }
    });

    it('accepts already normalized +201012345678', async () => {
      const { instance, errors } = await validateDto({
        phone: '+201012345678',
      });
      expect(errors.length).toBe(0);
      expect(instance.phone).toBe('+201012345678');
    });

    it('normalizes numbers with 0020 prefix', async () => {
      const { instance, errors } = await validateDto({
        phone: '00201212345678',
      });
      expect(errors.length).toBe(0);
      expect(instance.phone).toBe('+201212345678');
    });

    it('rejects non-mobile Egyptian number (e.g. landline 02)', async () => {
      const { errors } = await validateDto({ phone: '0223456789' });
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('phone');
    });

    it('rejects invalid mobile prefix (e.g. 013)', async () => {
      const { errors } = await validateDto({ phone: '01312345678' });
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('phone');
    });

    it('rejects foreign phone numbers', async () => {
      const { errors } = await validateDto({ phone: '+14155552671' });
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('phone');
    });

    it('rejects malformed non-phone strings', async () => {
      const { errors } = await validateDto({ phone: 'not-a-number' });
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('phone');
    });
  });

  describe('optional fields', () => {
    it('accepts empty payload', async () => {
      const { errors } = await validateDto({});
      expect(errors.length).toBe(0);
    });
  });

  it('rejects fullName: null (required column) instead of passing it through', async () => {
    const { errors } = await validateDto({ fullName: null });
    expect(errors.map((e) => e.property)).toContain('fullName');
  });

  it('allows omitting fullName entirely', async () => {
    const { errors } = await validateDto({ phone: '01012345678' });
    expect(errors).toHaveLength(0);
  });
});
