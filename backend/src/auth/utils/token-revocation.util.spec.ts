import { isTokenRevokedByPasswordChange } from './token-revocation.util';

describe('isTokenRevokedByPasswordChange', () => {
  it('returns false when passwordChangedAt is null or undefined', () => {
    expect(isTokenRevokedByPasswordChange(1729760000, null)).toBe(false);
    expect(isTokenRevokedByPasswordChange(1729760000, undefined)).toBe(false);
  });

  it('returns false when iat is undefined', () => {
    const passwordChangedAt = new Date('2026-10-24T10:00:00.000Z');
    expect(isTokenRevokedByPasswordChange(undefined, passwordChangedAt)).toBe(
      false,
    );
  });

  it('returns true when token iat is strictly earlier than passwordChangedAt (seconds, floor)', () => {
    // passwordChangedAt is at second 1729760100
    const passwordChangedAt = new Date(1729760100 * 1000);
    // Token issued at second 1729760099 (1 second earlier)
    expect(isTokenRevokedByPasswordChange(1729760099, passwordChangedAt)).toBe(
      true,
    );
    // Token issued 10 minutes earlier
    expect(isTokenRevokedByPasswordChange(1729759500, passwordChangedAt)).toBe(
      true,
    );
  });

  it('returns false for same-second issuance (iat === floor(passwordChangedAt))', () => {
    // passwordChangedAt has milliseconds, e.g. 1729760100.850
    const passwordChangedAt = new Date(1729760100 * 1000 + 850);
    // Fresh token issued in the same second (iat is integer seconds)
    const freshTokenIat = 1729760100;
    expect(
      isTokenRevokedByPasswordChange(freshTokenIat, passwordChangedAt),
    ).toBe(false);
  });

  it('returns false when token iat is later than passwordChangedAt', () => {
    const passwordChangedAt = new Date(1729760100 * 1000);
    expect(isTokenRevokedByPasswordChange(1729760101, passwordChangedAt)).toBe(
      false,
    );
    expect(isTokenRevokedByPasswordChange(1729760200, passwordChangedAt)).toBe(
      false,
    );
  });
});
