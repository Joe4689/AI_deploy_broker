export interface PasswordValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Validates a new password against the system password policy:
 * - 10..128 characters
 * - At least one letter and at least one digit
 * - Not equal to currentPassword
 * - Must not contain the email local part (case-insensitive, when local part is >= 4 chars)
 */
export function validateNewPassword(
  newPassword: string,
  currentPassword: string,
  email: string,
): PasswordValidationResult {
  if (
    typeof newPassword !== 'string' ||
    newPassword.length < 10 ||
    newPassword.length > 128
  ) {
    return {
      valid: false,
      reason: 'New password must be between 10 and 128 characters',
    };
  }

  const hasLetter = /[a-zA-Z]/.test(newPassword);
  const hasDigit = /\d/.test(newPassword);
  if (!hasLetter || !hasDigit) {
    return {
      valid: false,
      reason: 'New password must contain at least one letter and one digit',
    };
  }

  if (newPassword === currentPassword) {
    return {
      valid: false,
      reason: 'New password must not be equal to current password',
    };
  }

  const localPart = typeof email === 'string' ? email.split('@')[0] : '';
  if (
    localPart.length >= 4 &&
    newPassword.toLowerCase().includes(localPart.toLowerCase())
  ) {
    return {
      valid: false,
      reason: 'New password must not contain the email local part',
    };
  }

  return { valid: true };
}
