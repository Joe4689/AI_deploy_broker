import { createFormatter } from '../format';
import type { Gender, Lead, MeetingPoint, Project, Template, Unit } from '../types';

/**
 * Customer-facing WhatsApp drafts in Egyptian Arabic. Customer messages always use
 * Arabic-Indic digits, whatever the broker's UI settings are. Copilot only drafts: the broker sends.
 */

const fmt = createFormatter({ lang: 'ar', numerals: 'arab', priceStyle: 'words' });

const firstName = (lead: Lead) => lead.name.ar.split(' ')[0] ?? lead.name.ar;
const millions = (amount: number) => `${fmt.number(Math.round(amount / 100_000) / 10, 1)} مليون`;
const hour12 = (hour: number) => fmt.number(hour > 12 ? hour - 12 : hour);
const weekdayAr = (weekday: number) => ['الحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'][weekday] ?? '';

/** Reply to a price objection, offering a cheaper unit that still fits. */
export function priceObjectionDraft(lead: Lead, unit: Unit, project: Project, visitWeekday: number, visitHour: number): string {
  return `عندك حق يا ${firstName(lead)}. في ${project.name.ar} شقة ${fmt.number(unit.bedrooms)} أوض بـ ${millions(unit.price)} وبخطة سداد على ${fmt.number(unit.plan.years)} سنين. ينفع نعاين الاتنين يوم ${weekdayAr(visitWeekday)} الساعة ${hour12(visitHour)}؟`;
}

export function unitsMessage(lead: Lead, items: { unit: Unit; project: Project }[], visitWeekday: number | null, visitHour: number | null): string {
  const lines = items.map(
    ({ unit, project }, i) => `${fmt.number(i + 1)}. ${project.name.ar}، ${fmt.number(unit.bedrooms)} أوض، ${millions(unit.price)}، تقسيط ${fmt.number(unit.plan.years)} سنين`,
  );
  const area = items[0]?.project.location.ar ?? '';
  const count = items.length === 1 ? 'دي أقرب وحدة' : items.length === 2 ? 'دول أقرب وحدتين' : `دول أقرب ${fmt.number(items.length)} وحدات`;
  const ask =
    visitWeekday !== null && visitHour !== null
      ? `ينفع نعاين ${items.length > 1 ? 'الاتنين' : 'الوحدة'} يوم ${weekdayAr(visitWeekday)} الساعة ${hour12(visitHour)}؟`
      : 'تحب نحدد معاد معاينة؟';
  return `أهلاً يا ${firstName(lead)}، ${count} لطلبك في ${area}:\n${lines.join('\n')}\n${ask}`;
}

export function visitConfirmation(lead: Lead, project: Project, startsAt: Date, meetingPoint: MeetingPoint): string {
  const day = weekdayAr(startsAt.getDay());
  const date = `${fmt.number(startsAt.getDate())} ${['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][startsAt.getMonth()]}`;
  const minutes = startsAt.getMinutes();
  const time = minutes ? `${hour12(startsAt.getHours())}:${fmt.number(minutes).padStart(2, '٠')}` : hour12(startsAt.getHours());
  const place = meetingPoint === 'sales_office' ? `في مكتب مبيعات ${project.name.ar}، ${project.location.ar}` : lead.gender === 'female' ? 'وهعدّي عليكي' : 'وهعدّي عليك';
  const location = meetingPoint === 'sales_office' ? 'هبعتلك اللوكيشن قبلها بساعة.' : 'هكلمك قبلها بساعة.';
  return `تمام يا ${firstName(lead)}، معادنا يوم ${day} ${date} الساعة ${time} ${place}. ${location}`;
}

/** Fills an approved template. Variables depend on the customer's and broker's gender. */
export function fillTemplate(template: Template, lead: Lead, project: Project, broker: Gender, extra: Record<string, string> = {}): string {
  const female = lead.gender === 'female';
  const vars: Record<string, string> = {
    name: firstName(lead),
    project: project.name.ar,
    onYou: female ? 'عليكي' : 'عليك',
    wouldLike: female ? 'حابة' : 'حابب',
    interested: female ? 'مهتمة' : 'مهتم',
    available: broker === 'female' ? 'متاحة' : 'متاح',
    place: `مكتب مبيعات ${project.name.ar}`,
    ...extra,
  };
  return template.body.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? '');
}

export function visitTemplateVars(startsAt: Date): Record<string, string> {
  const minutes = startsAt.getMinutes();
  return {
    day: weekdayAr(startsAt.getDay()),
    date: `${fmt.number(startsAt.getDate())} ${['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][startsAt.getMonth()]}`,
    time: minutes ? `${hour12(startsAt.getHours())}:${fmt.number(minutes).padStart(2, '٠')}` : hour12(startsAt.getHours()),
  };
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const toLatin = (value: string) => value.replace(/[٠-٩]/g, (c) => String(AR_DIGITS.indexOf(c)));

const WEEKDAY_WORDS: [RegExp, number][] = [
  [/\b(sun(day)?)\b|الحد|الأحد/i, 0],
  [/\b(mon(day)?)\b|الاتنين|الإثنين/i, 1],
  [/\b(tue(s(day)?)?)\b|التلات|الثلاثاء/i, 2],
  [/\b(wed(nesday)?)\b|الأربع|الاربع/i, 3],
  [/\b(thu(rs(day)?)?)\b|الخميس|el 5ames|5ames/i, 4],
  [/\b(fri(day)?)\b|الجمعة|الجمعه/i, 5],
  [/\b(sat(urday)?)\b|السبت/i, 6],
];

/** Picks up "free Thursday after 4" / "فاضي الخميس بعد ٤" from a call note. */
export function detectAvailability(note: string): { weekday: number; afterHour: number } | null {
  const text = toLatin(note);
  const weekday = WEEKDAY_WORDS.find(([re]) => re.test(text))?.[1];
  if (weekday === undefined) return null;
  const after = /(?:after|بعد|ba3d)\s*(\d{1,2})\s*(am|pm|ص|م)?/i.exec(text);
  if (!after) return null;
  let hour = Number(after[1]);
  const suffix = after[2]?.toLowerCase();
  if ((suffix === 'pm' || suffix === 'م' || (!suffix && hour < 9)) && hour < 12) hour += 12;
  return { weekday, afterHour: hour };
}
