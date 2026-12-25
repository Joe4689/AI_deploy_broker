/** Egyptian mobile numbers: 010, 011, 012, 015 followed by 8 digits. */

const LOCAL = /^01[0125]\d{8}$/;

/** Accepts "0100 123 4567", "+20 100 123 4567", "201001234567". Returns E.164 or null. */
export function normalizeEgyptPhone(input: string): string | null {
  const digits = input.replace(/[^\d]/g, '');
  let local = digits;
  if (digits.startsWith('20') && digits.length === 12) local = `0${digits.slice(2)}`;
  if (!LOCAL.test(local)) return null;
  return `+20${local.slice(1)}`;
}

/** "+201001234567" -> "+20 100 123 4567". Always Latin digits; render inside an LTR run. */
export function displayPhone(e164: string): string {
  const m = /^\+20(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+20 ${m[1]} ${m[2]} ${m[3]}` : e164;
}
