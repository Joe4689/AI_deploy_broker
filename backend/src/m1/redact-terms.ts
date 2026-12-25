export const M1_REDACT_TERMS_LIMIT = 10;
const MAX_TERM_LENGTH = 200;
const TITLES = new Set([
  'dr', 'mr', 'mrs', 'ms', 'miss', 'eng', 'prof',
  'د', 'م', 'أ', 'دكتور', 'دكتورة', 'مهندس', 'مهندسة', 'أستاذ', 'أستاذة',
]);

/**
 * The names M1 removes from a chat before a hosted model reads it: each full name, and the first
 * name people actually write. Family names alone are left out, because some are also places
 * ("Zayed"). A name written in another script than the CRM's is not caught.
 */
export function buildRedactTerms(
  fullNames: readonly (string | null | undefined)[],
): string[] {
  const terms = new Set<string>();
  for (const fullName of fullNames) {
    const words = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
    while (
      words.length > 1 &&
      TITLES.has(words[0].replace(/\.$/, '').toLowerCase())
    ) {
      words.shift();
    }
    if (words.length === 0) continue;
    terms.add(words.join(' '));
    terms.add(words[0]);
  }
  return [...terms]
    .filter((term) => term.length > 1 && term.length <= MAX_TERM_LENGTH)
    .slice(0, M1_REDACT_TERMS_LIMIT);
}
