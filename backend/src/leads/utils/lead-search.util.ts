import { ActivityType, Prisma } from '@prisma/client';
import { FieldCryptoService } from '../../crypto/field-crypto.service';

/**
 * Checks if search string represents a phone number rather than a contact name.
 * Returns true if the query contains no letters (Latin/Arabic) and contains 7 to 15 digits.
 */
export function isPhoneNumberSearch(query: string): boolean {
  if (!query) return false;
  const trimmed = query.trim();
  // Any alphabet character (Latin or Arabic) means it's a name search
  if (/[a-zA-Z\u0600-\u06FF]/.test(trimmed)) {
    return false;
  }
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

/**
 * Builds Prisma where condition for the search query:
 * - If normalized to phone -> exact match on phoneHash via blindIndex(normalizePhone())
 * - Otherwise -> case-insensitive contains on fullName, and on the WhatsApp messages when asked
 */
export function buildLeadSearchFilter(
  query: string | undefined,
  crypto: FieldCryptoService,
  includeMessages = false,
): Prisma.LeadWhereInput | undefined {
  if (!query || !query.trim()) {
    return undefined;
  }

  const trimmed = query.trim();
  if (isPhoneNumberSearch(trimmed)) {
    const normalizedPhone = crypto.normalizePhone(trimmed);
    const phoneHash = crypto.blindIndex(normalizedPhone);
    return { phoneHash };
  }

  const text = {
    contains: trimmed,
    mode: 'insensitive',
  } satisfies Prisma.StringFilter;
  if (!includeMessages) {
    return { fullName: text };
  }
  return {
    OR: [
      { fullName: text },
      { activities: { some: { type: ActivityType.WHATSAPP, content: text } } },
    ],
  };
}
