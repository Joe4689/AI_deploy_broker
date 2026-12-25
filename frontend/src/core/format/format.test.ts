import { describe, expect, it } from 'vitest';
import { createFormatter, confidenceLevel, ltr } from './index';

const en = createFormatter({ lang: 'en', numerals: 'latn', priceStyle: 'short' });
const ar = createFormatter({ lang: 'ar', numerals: 'arab', priceStyle: 'words' });
const arLatin = createFormatter({ lang: 'ar', numerals: 'latn', priceStyle: 'short' });

describe('formatters', () => {
  it('uses Arabic-Indic digits and the Arabic decimal separator in Arabic', () => {
    expect(ar.number(6.4, 1)).toBe('٦٫٤');
    expect(ar.number(1279)).toBe('١٬٢٧٩');
    expect(arLatin.number(6.4, 1)).toBe('6.4');
  });

  it('formats prices in both styles', () => {
    expect(en.price(6_400_000)).toBe('EGP 6.4M');
    expect(ar.price(6_400_000)).toBe('٦٫٤ مليون ج.م');
    expect(en.priceRange(6_000_000, 7_000_000)).toBe('EGP 6–7M');
    expect(ar.priceRange(6_000_000, 7_000_000)).toBe('٦–٧ مليون ج.م');
  });

  it('formats times and Egyptian day names', () => {
    const d = new Date(2026, 10, 29, 10, 42);
    expect(en.time(d)).toBe('10:42 AM');
    expect(ar.time(d)).toContain('١٠:٤٢');
    expect(ar.longDate(d)).toBe('الحد ٢٩ نوفمبر');
    expect(en.longDate(d)).toBe('Sunday, 29 November');
  });

  it('uses Arabic counted-noun forms', () => {
    expect(ar.count(1, 'hour')).toBe('ساعة');
    expect(ar.count(2, 'hour')).toBe('ساعتين');
    expect(ar.count(3, 'hour')).toBe('٣ ساعات');
    expect(ar.count(18, 'minute')).toBe('١٨ دقيقة');
    expect(ar.minSec(400)).toBe('٦ دقايق و٤٠ ثانية');
    expect(en.minSec(400)).toBe('6 min 40 s');
  });

  it('formats relative times', () => {
    const now = new Date(2026, 10, 29, 11, 19);
    expect(en.relative(new Date(2026, 10, 29, 11, 7), now)).toBe('12 min ago');
    expect(ar.relative(new Date(2026, 10, 29, 11, 7), now)).toBe('من ١٢ دقيقة');
    expect(ar.relative(new Date(2026, 10, 25, 11, 0), now)).toBe('من ٤ أيام');
  });

  it('keeps phone numbers in Latin digits and isolates LTR runs', () => {
    expect(ar.phone('+201001234567')).toBe('+20 100 123 4567');
    expect(ltr('+20 100 123 4567')).toBe('⁦+20 100 123 4567⁩');
  });

  it('buckets confidence', () => {
    expect(confidenceLevel(0.93)).toBe('high');
    expect(confidenceLevel(0.82)).toBe('medium');
    expect(confidenceLevel(0.6)).toBe('low');
  });
});
