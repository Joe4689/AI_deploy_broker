import { DAY, HOUR, MINUTE, calendarDaysBetween } from '../logic/dates';
import type { Lang, Numerals, PriceStyle } from '../types';

/**
 * Number, price, time and relative-time formatting for English and Egyptian Arabic.
 * Customer messages are never passed through here: they are shown exactly as written.
 */

export interface FormatPrefs {
  lang: Lang;
  numerals: Numerals;
  priceStyle: PriceStyle;
}

export const defaultPrefs = (lang: Lang): FormatPrefs => ({
  lang,
  numerals: lang === 'ar' ? 'arab' : 'latn',
  priceStyle: lang === 'ar' ? 'words' : 'short',
});

/** First Strong Isolate … Pop Directional Isolate: keeps a run's direction inside other text. */
export const isolate = (value: string): string => `⁨${value}⁩`;
/** Left-to-Right Isolate: forces an LTR run (phone numbers, Arabizi). */
export const ltr = (value: string): string => `⁦${value}⁩`;

const WEEKDAYS = {
  en: { long: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], short: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  // Egyptian colloquial day names, as in the Figma frames.
  ar: { long: ['الحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'], short: ['الحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'] },
} as const;

const MONTHS = {
  en: {
    long: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    short: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  },
  ar: {
    long: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
    short: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  },
} as const;

type UnitName = 'second' | 'minute' | 'hour' | 'day' | 'week';

/** Arabic counted nouns: 1 and 2 drop the number, 3–10 take the plural, 11+ the singular. */
const AR_UNITS: Record<UnitName, [one: string, two: string, few: string, many: string]> = {
  second: ['ثانية', 'ثانيتين', 'ثواني', 'ثانية'],
  minute: ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'],
  hour: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
  day: ['يوم', 'يومين', 'أيام', 'يوم'],
  week: ['أسبوع', 'أسبوعين', 'أسابيع', 'أسبوع'],
};

const EN_UNITS: Record<UnitName, [short: string, one: string, other: string]> = {
  second: ['s', 'second', 'seconds'],
  minute: ['min', 'minute', 'minutes'],
  hour: ['h', 'hour', 'hours'],
  day: ['days', 'day', 'days'],
  week: ['weeks', 'week', 'weeks'],
};

export interface Formatter {
  prefs: FormatPrefs;
  number(value: number, maxFractionDigits?: number): string;
  percent(ratio: number): string;
  price(amount: number): string;
  priceRange(min: number, max: number): string;
  /** US dollars, with 4 decimals below $1: AI calls cost fractions of a cent. */
  usd(amount: number): string;
  /** "+20 100 123 4567", always Latin digits. */
  phone(e164: string): string;
  time(date: Date): string;
  /** "11:00 AM" -> "11 AM" style is not used; always minutes. */
  weekday(date: Date, style?: 'long' | 'short'): string;
  dayMonth(date: Date): string;
  /** "31 December" / "٣١ ديسمبر" */
  dayMonthLong(date: Date): string;
  /** Decimal day counts: "2.4 days" / "٢٫٤ يوم". */
  days(value: number): string;
  weekdayDayMonth(date: Date): string;
  longDate(date: Date): string;
  dayTime(date: Date): string;
  /** "12 min", "3 h", "4 days" / "١٢ دقيقة", "٣ ساعات", "٤ أيام". */
  duration(msValue: number, unit?: UnitName): string;
  /** "6 min 40 s" / "٦ دقايق و٤٠ ثانية" */
  minSec(totalSec: number): string;
  /** "0:24" */
  clock(totalSec: number): string;
  /** "12 min ago" / "من ١٢ دقيقة"; future: "in 3 days" / "بعد ٣ أيام". */
  relative(date: Date, now: Date): string;
  area(sqm: number): string;
  year(value: number): string;
  /** "June 2026" / "يونيو ٢٠٢٦". */
  monthYear(date: Date): string;
  /** Short minutes: "42 min" / "٤٢ دقيقة". */
  minutes(value: number): string;
  count(value: number, unit: UnitName): string;
}

export function createFormatter(prefs: FormatPrefs): Formatter {
  const { lang, numerals } = prefs;
  const locale = lang === 'ar' ? 'ar-EG' : 'en-US';
  const nf = (max = 0) => new Intl.NumberFormat(locale, { numberingSystem: numerals, maximumFractionDigits: max, useGrouping: true });
  const plain = nf(0);
  const oneDecimal = nf(1);
  const pct = new Intl.NumberFormat(locale, { numberingSystem: numerals, style: 'percent', maximumFractionDigits: 0 });
  const timeFmt = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', numberingSystem: numerals, hour12: true });
  const yearFmt = new Intl.NumberFormat(locale, { numberingSystem: numerals, useGrouping: false });

  const number = (value: number, max = 0) => (max === 1 ? oneDecimal.format(value) : max === 0 ? plain.format(value) : nf(max).format(value));

  const count = (value: number, unit: UnitName): string => {
    const n = Math.max(0, Math.round(value));
    if (lang === 'en') {
      const [, one, other] = EN_UNITS[unit];
      return `${number(n)} ${n === 1 ? one : other}`;
    }
    const [one, two, few, many] = AR_UNITS[unit];
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return `${number(n)} ${few}`;
    return `${number(n)} ${many}`;
  };

  const shortUnit = (value: number, unit: UnitName): string => {
    if (lang === 'ar') return count(value, unit);
    const n = Math.round(value);
    if (unit === 'day' || unit === 'week') return `${number(n)} ${n === 1 ? EN_UNITS[unit][1] : EN_UNITS[unit][2]}`;
    return `${number(n)} ${EN_UNITS[unit][0]}`;
  };

  const millions = (amount: number) => number(Math.round((amount / 1_000_000) * 10) / 10, 1);
  const thousands = (amount: number) => number(Math.round(amount / 1_000));

  const price = (amount: number): string => {
    const big = Math.abs(amount) >= 1_000_000;
    if (prefs.priceStyle === 'short') return big ? `EGP ${millions(amount)}M` : `EGP ${thousands(amount)}K`;
    if (lang === 'ar') return big ? `${millions(amount)} مليون ج.م` : `${thousands(amount)} ألف ج.م`;
    return big ? `${millions(amount)} million` : `${thousands(amount)}K EGP`;
  };

  const priceRange = (min: number, max: number): string => {
    if (min <= 0 || min === max) return price(max);
    const a = millions(min);
    const b = millions(max);
    if (prefs.priceStyle === 'short') return `EGP ${a}–${b}M`;
    return lang === 'ar' ? `${a}–${b} مليون ج.م` : `${a}–${b} million`;
  };

  const usd = (amount: number): string => {
    const isTiny = amount > 0 && amount < 0.0001;
    const text = new Intl.NumberFormat(locale, { numberingSystem: numerals, minimumFractionDigits: 2, maximumFractionDigits: amount < 1 ? 4 : 2 }).format(isTiny ? 0.0001 : amount);
    if (lang === 'ar') return `${isTiny ? 'أقل من ' : ''}${text} دولار`;
    return `${isTiny ? 'under ' : ''}$${text}`;
  };

  const weekday = (date: Date, style: 'long' | 'short' = 'short') => WEEKDAYS[lang][style][date.getDay()] ?? '';
  const monthShort = (date: Date) => MONTHS[lang].short[date.getMonth()] ?? '';
  const monthLong = (date: Date) => MONTHS[lang].long[date.getMonth()] ?? '';
  const time = (date: Date) => timeFmt.format(date);

  const duration = (msValue: number, unit?: UnitName): string => {
    const abs = Math.abs(msValue);
    const chosen: UnitName = unit ?? (abs < HOUR ? 'minute' : abs < DAY ? 'hour' : 'day');
    const divisor = { second: 1000, minute: MINUTE, hour: HOUR, day: DAY, week: 7 * DAY }[chosen];
    const value = Math.max(1, Math.floor(abs / divisor));
    return shortUnit(value, chosen);
  };

  return {
    prefs,
    number,
    count,
    percent: (ratio) => pct.format(ratio),
    price,
    priceRange,
    usd,
    phone: (e164) => {
      const m = /^\+20(\d{3})(\d{3})(\d{4})$/.exec(e164);
      return m ? `+20 ${m[1]} ${m[2]} ${m[3]}` : e164;
    },
    time,
    weekday,
    dayMonth: (date) => `${number(date.getDate())} ${monthShort(date)}`,
    dayMonthLong: (date) => `${number(date.getDate())} ${monthLong(date)}`,
    days: (value) => {
      const whole = Number.isInteger(value);
      const text = number(value, whole ? 0 : 1);
      if (lang === 'ar') return whole ? count(value, 'day') : `${text} يوم`;
      return `${text} ${value === 1 ? 'day' : 'days'}`;
    },
    weekdayDayMonth: (date) => `${weekday(date)} ${number(date.getDate())} ${monthShort(date)}`,
    longDate: (date) =>
      lang === 'ar' ? `${weekday(date, 'long')} ${number(date.getDate())} ${monthLong(date)}` : `${weekday(date, 'long')}, ${number(date.getDate())} ${monthLong(date)}`,
    dayTime: (date) => `${weekday(date)} ${time(date)}`,
    duration,
    minSec: (totalSec) => {
      const m = Math.floor(totalSec / 60);
      const s = Math.round(totalSec % 60);
      if (lang === 'ar') {
        const minPart = m > 0 ? count(m, 'minute') : '';
        const secPart = s > 0 ? `${number(s)} ${s === 1 ? 'ثانية' : s === 2 ? 'ثانيتين' : s <= 10 ? 'ثواني' : 'ثانية'}` : '';
        return [minPart, secPart].filter(Boolean).join(' و');
      }
      return [m > 0 ? `${number(m)} min` : '', s > 0 ? `${number(s)} s` : ''].filter(Boolean).join(' ') || `${number(0)} s`;
    },
    clock: (totalSec) => `${number(Math.floor(totalSec / 60))}:${number(Math.round(totalSec % 60)).padStart(2, numerals === 'arab' ? '٠' : '0')}`,
    relative: (date, ref) => {
      const diff = ref.getTime() - date.getTime();
      const abs = Math.abs(diff);
      if (abs < MINUTE) return lang === 'ar' ? 'دلوقتي' : 'just now';
      let label: string;
      if (abs < HOUR) label = shortUnit(Math.floor(abs / MINUTE), 'minute');
      else if (abs < DAY) label = shortUnit(Math.floor(abs / HOUR), 'hour');
      else label = shortUnit(Math.max(1, Math.abs(calendarDaysBetween(date, ref))), 'day');
      if (diff >= 0) return lang === 'ar' ? `من ${label}` : `${label} ago`;
      return lang === 'ar' ? `بعد ${label}` : `in ${label}`;
    },
    area: (sqm) => (lang === 'ar' ? `${number(sqm)} م²` : `${number(sqm)} m²`),
    year: (value) => yearFmt.format(value),
    minutes: (value) => shortUnit(Math.max(0, Math.round(value)), 'minute'),
    monthYear: (date) => `${monthLong(date)} ${yearFmt.format(date.getFullYear())}`,
  };
}

/** Bucket thresholds for the 3-bar confidence meter. */
export function confidenceLevel(confidence: number): 'high' | 'medium' | 'low' {
  if (confidence >= 0.9) return 'high';
  if (confidence >= 0.75) return 'medium';
  return 'low';
}
