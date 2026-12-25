import { validateNewPassword } from './password-policy.util';

describe('validateNewPassword (Password Policy)', () => {
  const currentPassword = 'CurrentPassword123!';
  const email = 'broker.cairo@brokeriq.com';

  it('rejects passwords shorter than 10 characters', () => {
    const res = validateNewPassword('Short1!', currentPassword, email);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('between 10 and 128');
  });

  it('rejects passwords longer than 128 characters', () => {
    const longPass = 'A1' + 'a'.repeat(127); // 129 chars
    const res = validateNewPassword(longPass, currentPassword, email);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('between 10 and 128');
  });

  it('accepts boundary lengths of 10 and 128 characters', () => {
    const pass10 = 'Strong123!'; // 10 chars
    const res10 = validateNewPassword(pass10, currentPassword, email);
    expect(res10.valid).toBe(true);

    const pass128 = 'A1' + 'a'.repeat(126); // 128 chars
    const res128 = validateNewPassword(pass128, currentPassword, email);
    expect(res128.valid).toBe(true);
  });

  it('rejects passwords with no letters', () => {
    const res = validateNewPassword('1234567890123!', currentPassword, email);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('at least one letter and one digit');
  });

  it('rejects passwords with no digits', () => {
    const res = validateNewPassword('OnlyLettersHere!', currentPassword, email);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('at least one letter and one digit');
  });

  it('rejects new password equal to current password', () => {
    const res = validateNewPassword(
      currentPassword,
      currentPassword,
      email,
    );
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('not be equal to current password');
  });

  it('rejects password containing email local part (exact case)', () => {
    // email local part is 'broker.cairo' (>= 4 chars)
    const res = validateNewPassword(
      'Pass123_broker.cairo',
      currentPassword,
      email,
    );
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('email local part');
  });

  it('rejects password containing email local part (case-insensitive)', () => {
    const res = validateNewPassword(
      'Pass123_BROKER.CAIRO!',
      currentPassword,
      email,
    );
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('email local part');
  });

  it('allows password containing email local part when local part is shorter than 4 chars', () => {
    const shortEmail = 'ali@brokeriq.com'; // 'ali' length 3 (< 4)
    const res = validateNewPassword(
      'AliSecurePass123!',
      currentPassword,
      shortEmail,
    );
    expect(res.valid).toBe(true);
  });

  it('accepts valid passwords that meet all criteria', () => {
    const res = validateNewPassword(
      'SuperSecret2026!Pass',
      currentPassword,
      email,
    );
    expect(res.valid).toBe(true);
    expect(res.reason).toBeUndefined();
  });
});
