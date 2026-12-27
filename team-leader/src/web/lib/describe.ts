import type { Formatter } from '@/core/format';
import { isolate, ltr } from '@/core/format';
import { parse } from '@/core/logic/dates';
import { stageKey } from '@/core/logic/leads';
import { toAreaKey } from '@/core/api';
import type { AgendaItem, ChatDetail, ChatDetailName, FailedFilter, Intent, Lang, Lead, NextAction, Project, Reason, SlotKey, SlotValue } from '@/core/types';
import type { TFn } from '../i18n/LocaleProvider';

/** Turns model output (codes + params) into sentences. Shared by every screen so wording agrees. */

export interface DescribeCtx {
  t: TFn;
  fmt: Formatter;
  lang: Lang;
  now: Date;
  projects: Record<string, Project>;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' ? v : 0);

export const projectName = (ctx: DescribeCtx, id: unknown) => ctx.projects[str(id)]?.name[ctx.lang] ?? '';
export const leadName = (ctx: DescribeCtx, lead: Lead) => lead.name[ctx.lang];
export const firstName = (ctx: DescribeCtx, lead: Lead) => lead.name[ctx.lang].split(' ')[0] ?? '';

export function waitFor(ctx: DescribeCtx, sinceIso: string): string {
  return ctx.fmt.duration(ctx.now.getTime() - parse(sinceIso).getTime());
}

export function reasonText(ctx: DescribeCtx, reason: Reason): string {
  const p = reason.params ?? {};
  if (reason.code === 'note') {
    const tag = p.tagName ? isolate(str(p.tagName)) : ctx.t(`noteTag.ready.${str(p.tag)}`);
    return ctx.t('reason.note', { tag, by: str(p.by), ago: p.at ? ctx.fmt.relative(parse(str(p.at)), ctx.now) : '' });
  }
  return ctx.t(`reason.${reason.code}`, {
    label: p.intent ? ctx.t(`intent.${str(p.intent)}`) : '',
    ago: p.at ? ctx.fmt.relative(parse(str(p.at)), ctx.now) : '',
    minutes: p.minutes ? ctx.fmt.count(num(p.minutes), 'minute') : '',
    times: p.times ? ctx.fmt.number(num(p.times)) : '',
    count: p.count ? ctx.fmt.number(num(p.count)) : '',
    when: p.at ? ctx.fmt.dayTime(parse(str(p.at))) : '',
    project: projectName(ctx, p.projectId),
    source: p.source ? ctx.t(`source.short.${str(p.source)}`) : '',
    wait: p.since ? waitFor(ctx, str(p.since)) : '',
    days: p.since ? ctx.fmt.duration(ctx.now.getTime() - parse(str(p.since)).getTime(), 'day') : '',
  });
}

/** "+7.5" or "−30", kept left to right inside Arabic text. */
export function signedPoints(ctx: DescribeCtx, points: number): string {
  return ltr(`${points > 0 ? '+' : points < 0 ? '−' : ''}${ctx.fmt.number(Math.abs(points), 1)}`);
}

function nextDate(weekday: number, hour: number, now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0);
  const diff = (weekday - now.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + diff);
  return d;
}

export function nextActionText(ctx: DescribeCtx, action: NextAction): string {
  const p = action.params ?? {};
  const visitAt = p.at ? parse(str(p.at)) : p.weekday !== undefined ? nextDate(num(p.weekday), num(p.hour), ctx.now) : null;
  return ctx.t(`nextAction.${action.kind}`, {
    day: visitAt ? ctx.fmt.weekday(visitAt, 'long') : '',
    time: visitAt ? ctx.fmt.time(visitAt) : '',
    project: projectName(ctx, p.projectId),
    source: p.source ? ctx.t(`source.short.${str(p.source)}`) : '',
    wait: p.since ? waitFor(ctx, str(p.since)) : '',
    days: p.since ? ctx.fmt.duration(ctx.now.getTime() - parse(str(p.since)).getTime(), 'day') : '',
    count: p.count ? ctx.fmt.number(num(p.count)) : '',
  });
}

export function nextActionDay(ctx: DescribeCtx, action: NextAction): string {
  const p = action.params ?? {};
  if (p.weekday === undefined) return '';
  return ctx.fmt.weekday(nextDate(num(p.weekday), num(p.hour), ctx.now), 'long');
}

export const nextVisitDate = nextDate;

export function stageLabel(ctx: DescribeCtx, stage: Lead['stage']): string {
  return ctx.t(`stage.${stageKey(stage)}`);
}

export function slotValueText(ctx: DescribeCtx, value: SlotValue): string {
  switch (value.kind) {
    case 'budget':
      return isolate(ctx.fmt.priceRange(value.min, value.max));
    case 'area':
      return ctx.t(`area.${value.area}`);
    case 'unit': {
      const type = ctx.t(`propertyKind.${value.unitType}`);
      return value.bedrooms === undefined ? type : ctx.t('slot.unitValue', { type, beds: ctx.fmt.number(value.bedrooms) });
    }
    case 'payment':
      return ctx.t(`slot.${value.plan}`);
    case 'delivery':
      return ctx.fmt.year(value.year);
  }
}

export function intentLabel(ctx: DescribeCtx, intent: Pick<Intent, 'code' | 'slot'>): string {
  let value = '';
  if (intent.slot?.kind === 'unit' && intent.slot.bedrooms !== undefined)
    value = ctx.t('intent.unitValue', { beds: ctx.fmt.number(intent.slot.bedrooms), type: ctx.t(`propertyKind.${intent.slot.unitType}`).toLowerCase() });
  else if (intent.slot?.kind === 'budget') value = isolate(ctx.fmt.priceRange(intent.slot.min, intent.slot.max));
  else if (intent.slot?.kind === 'delivery') value = ctx.fmt.year(intent.slot.year);
  return ctx.t(`intent.${intent.code}`, { value });
}

export const SLOT_ORDER: SlotKey[] = ['budget', 'area', 'unit', 'payment', 'delivery'];

/** The chat detail that says the same thing as a slot of the profile. */
export const SLOT_DETAIL: Record<SlotKey, ChatDetailName> = {
  budget: 'total_price',
  area: 'location',
  unit: 'property_type',
  payment: 'payment_type',
  delivery: 'delivery_date',
};

/** The details that have no slot of their own, in the order the broker sees them. */
export const MORE_DETAILS = [
  'project',
  'purpose',
  'bedrooms',
  'bathrooms',
  'area_m2',
  'outdoor_area_m2',
  'levels',
  'floor',
  'features',
  'finishing',
  'excluded',
  'price_per_m2',
  'resale_over',
  'down_payment',
  'monthly_installment',
  'plan_years',
  'currency',
  'meeting_datetime',
] as const satisfies ChatDetailName[];

const CODED_DETAILS: ReadonlySet<ChatDetailName> = new Set<ChatDetailName>(['finishing', 'payment_type', 'features', 'floor', 'purpose']);
const PLAIN_COUNTS: ReadonlySet<ChatDetailName> = new Set<ChatDetailName>(['bedrooms', 'bathrooms', 'levels', 'floor', 'plan_years']);

function money(ctx: DescribeCtx, amount: number, currency: string | null): string {
  // The short form rounds, so it is only for amounts it shows exactly
  const isExact = amount % (amount >= 1_000_000 ? 100_000 : 1_000) === 0;
  if ((currency ?? 'EGP') === 'EGP' && isExact) return ctx.fmt.price(amount);
  return `${ctx.fmt.number(amount)} ${currency ?? 'EGP'}`;
}

function dateText(ctx: DescribeCtx, value: string): string {
  if (/^\d{4}$/.test(value)) return ctx.fmt.year(Number(value));
  if (/^\d{4}-\d{2}$/.test(value)) return ctx.fmt.monthYear(parse(`${value}-01T00:00`));
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return ctx.fmt.longDate(parse(`${value}T00:00`));
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
    const date = parse(value);
    return `${ctx.fmt.weekdayDayMonth(date)} · ${ctx.fmt.time(date)}`;
  }
  return value;
}

export function chatDetailText(ctx: DescribeCtx, detail: ChatDetail): string {
  const { value, unit, period } = detail;
  // What the client refuses reads like the detail itself, under its own label
  const name = detail.kind ?? detail.name;
  if (typeof value === 'string') {
    const area = name === 'location' ? toAreaKey(value) : null;
    if (area) return ctx.t(`area.${area}`);
    if (name === 'property_type' && value === 'other') return detail.words;
    if (name === 'property_type') return ctx.t(`propertyKind.${value}`);
    if (CODED_DETAILS.has(name)) return ctx.t(`chatDetail.${name}.${value}`);
    if (name === 'delivery_date' && (value === 'immediate' || value === 'near')) return ctx.t(`chatDetail.${value}`);
    return name === 'delivery_date' || name === 'meeting_datetime' ? dateText(ctx, value) : value;
  }
  const one = (n: number) => {
    if (unit === '%') return ctx.fmt.percent(n / 100);
    if (name === 'area_m2' || name === 'outdoor_area_m2') return ctx.fmt.area(n);
    return PLAIN_COUNTS.has(name) ? ctx.fmt.number(n) : money(ctx, n, unit);
  };
  const text = typeof value === 'number' ? one(value) : value.max === null ? ctx.t('chatDetail.orMore', { n: one(value.min) }) : `${one(value.min)} – ${one(value.max)}`;
  if (name === 'plan_years') return ctx.t('chatDetail.years', { count: typeof value === 'number' ? value : (value.max ?? value.min), n: isolate(text) });
  return period ? ctx.t(`chatDetail.period.${period}`, { amount: isolate(text) }) : isolate(text);
}

export function failedText(ctx: DescribeCtx, f: FailedFilter): string {
  if (f.code === 'over_budget') return ctx.t('failed.over_budget', { amount: ctx.fmt.price(f.amount) });
  if (f.code === 'bedrooms') return ctx.t('failed.bedrooms', { have: ctx.fmt.number(f.have), want: ctx.fmt.number(f.want) });
  if (f.code === 'area') return ctx.t('failed.area', { have: ctx.t(`area.${f.have}`), want: ctx.t(`area.${f.want}`) });
  return ctx.t('failed.type', { have: ctx.t(`propertyKind.${f.have}`), want: ctx.t(`propertyKind.${f.want}`) });
}

export function agendaTitle(ctx: DescribeCtx, item: AgendaItem, leadName: string | undefined): string {
  if (item.kind === 'task') return item.title ?? '';
  return ctx.t(`agenda.kind.${item.kind}`, { name: leadName ?? '' });
}
