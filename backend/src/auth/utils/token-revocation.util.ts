/**
 * Evaluates whether a JWT access token is revoked due to passwordChangedAt.
 * Access tokens whose `iat` (issued-at timestamp in seconds) is earlier than
 * `passwordChangedAt` (seconds, floor) are revoked.
 * Same-second issuance (iat === floor(passwordChangedAt)) is accepted.
 */
export function isTokenRevokedByPasswordChange(
  iat: number | undefined,
  passwordChangedAt: Date | null | undefined,
): boolean {
  if (!passwordChangedAt || iat === undefined) {
    return false;
  }
  const passwordChangedAtSeconds = Math.floor(
    passwordChangedAt.getTime() / 1000,
  );
  return iat < passwordChangedAtSeconds;
}
