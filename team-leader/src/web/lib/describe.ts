import type { Formatter } from '@/core/format';
import { isolate, ltr } from '@/core/format';
import { parse } from '@/core/logic/dates';
import { stageKey } from '@/core/logic/leads';
import type { AgendaItem, FailedFilter, Intent, Lang, Lead, NextAction, Project, Reason, SlotKey, SlotValue } from '@/core/types';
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
    case 'unit':
      return ctx.t('slot.unitValue', { type: ctx.t(`unitType.${value.unitType}`), beds: ctx.fmt.number(value.bedrooms) });
    case 'payment':
      return ctx.t(`slot.${value.plan}`);
    case 'delivery':
      return ctx.fmt.year(value.year);
  }
}

export function intentLabel(ctx: DescribeCtx, intent: Pick<Intent, 'code' | 'slot'>): string {
  let value = '';
  if (intent.slot?.kind === 'unit') value = ctx.t('intent.unitValue', { beds: ctx.fmt.number(intent.slot.bedrooms), type: ctx.t(`unitType.${intent.slot.unitType}`).toLowerCase() });
  else if (intent.slot?.kind === 'budget') value = isolate(ctx.fmt.priceRange(intent.slot.min, intent.slot.max));
  else if (intent.slot?.kind === 'delivery') value = ctx.fmt.year(intent.slot.year);
  return ctx.t(`intent.${intent.code}`, { value });
}

export const SLOT_ORDER: SlotKey[] = ['budget', 'area', 'unit', 'payment', 'delivery'];

export function failedText(ctx: DescribeCtx, f: FailedFilter): string {
  if (f.code === 'over_budget') return ctx.t('failed.over_budget', { amount: ctx.fmt.price(f.amount) });
  if (f.code === 'bedrooms') return ctx.t('failed.bedrooms', { have: ctx.fmt.number(f.have), want: ctx.fmt.number(f.want) });
  if (f.code === 'area') return ctx.t('failed.area', { have: ctx.t(`area.${f.have}`), want: ctx.t(`area.${f.want}`) });
  return ctx.t('failed.type', { have: ctx.t(`unitType.${f.have}`), want: ctx.t(`unitType.${f.want}`) });
}

export function agendaTitle(ctx: DescribeCtx, item: AgendaItem, leadName: string | undefined): string {
  if (item.kind === 'task') return item.title ?? '';
  return ctx.t(`agenda.kind.${item.kind}`, { name: leadName ?? '' });
}
