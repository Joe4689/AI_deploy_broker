import { createFormatter, defaultPrefs, isolate } from '../format';
import { translate } from '../i18n';
import { now } from '../logic/clock';
import { DAY, calendarDaysBetween, parse } from '../logic/dates';
import { priceObjectionDraft, fillTemplate } from '../logic/drafts';
import { criteriaFor, evaluate } from '../logic/matching';
import { rankQueue, scoreOf } from '../logic/leads';
import { replyWindow } from '../logic/replyWindow';
import { getDb } from '../mocks/db';
import { aiOff, read } from '../mocks/flags';
import { projects, templates, units } from '../mocks/seed';
import type { CopilotAnswer, CopilotBlock, CopilotRequest, Lang, Lead } from '../types';
import { activeLeads, findLead } from './shared';
import { teamBrief } from './team';

/**
 * Mock Copilot over the existing API. Answers are action cards, never paragraphs only.
 * Copilot never sends messages: drafts go to the composer and the broker sends them.
 */

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const latin = (text: string) => text.replace(/[٠-٩]/g, (c) => String(AR_DIGITS.indexOf(c)));

function findLeadInText(text: string): Lead | null {
  const lower = text.toLowerCase();
  return (
    activeLeads().find((l) => {
      const [enFirst] = l.name.en.toLowerCase().split(' ');
      const [arFirst] = l.name.ar.split(' ');
      return (enFirst && lower.includes(enFirst)) || (arFirst && text.includes(arFirst.replace(/^ال/, '')));
    }) ?? null
  );
}

export interface DraftReply {
  body: string;
  mode: 'free' | 'template';
  templateId?: string;
  templateName?: { en: string; ar: string };
}

function draftFor(lead: Lead): DraftReply {
  const db = getDb();
  const broker = db.settings.addressAs;
  const window = replyWindow(lead.lastInboundAt, now());
  const project = projects.find((p) => p.id === lead.projectId) ?? projects[0];
  if (!project) throw new Error('No projects');
  if (!window.open) {
    const template = templates.find((t) => t.id === 'tpl-follow-prices') ?? templates[0];
    if (!template) throw new Error('No templates');
    return { body: fillTemplate(template, lead, project, broker), mode: 'template', templateId: template.id, templateName: template.name };
  }
  const lastIn = db.messages.filter((m) => m.leadId === lead.id && m.direction === 'in').at(-1);
  const objection = lastIn?.intents?.value?.some((i) => i.code === 'price_objection');
  const criteria = criteriaFor(lead);
  // Only offer units that pass the lead's hard filters (M4): never a unit outside his criteria.
  const cheaper = units
    .filter((u) => {
      const p = projects.find((x) => x.id === u.projectId);
      return u.projectId !== lead.projectId && p !== undefined && evaluate(criteria, u, p).hardFilterPass;
    })
    .sort((a, b) => a.price - b.price)[0];
  const cheaperProject = cheaper && projects.find((p) => p.id === cheaper.projectId);
  if (objection && cheaper && cheaperProject) {
    return { body: priceObjectionDraft(lead, cheaper, cheaperProject, lead.availability?.weekday ?? 4, lead.availability?.afterHour ?? 16), mode: 'free' };
  }
  const first = lead.name.ar.split(' ')[0];
  const want = broker === 'female' ? 'حابة' : 'حابب';
  return { body: `أهلاً يا ${first}، ${want} أكمل معاك بخصوص ${project.name.ar}. تحب نحدد معاد معاينة الأسبوع ده؟`, mode: 'free' };
}

function answer(req: CopilotRequest): CopilotAnswer {
  const db = getDb();
  const lang: Lang = req.lang;
  const broker = db.settings.addressAs;
  const fmt = createFormatter({ ...defaultPrefs(lang), numerals: db.settings.numerals[lang], priceStyle: db.settings.priceStyle[lang] });
  const t = (key: string, opts: Record<string, string | number> = {}) => translate(lang, key, { broker, ...opts });
  const name = (l: Lead) => l.name[lang];
  const pronoun = (l: Lead) => (l.gender === 'female' ? 'her' : 'him');
  const asOf = fmt.time(now());
  const text = latin(req.text);
  const lower = text.toLowerCase();
  const blocks: CopilotBlock[] = [];
  let sources: string | null = null;
  const mentioned = findLeadInText(req.text) ?? (req.context.leadId ? findLead(req.context.leadId) : null);

  if (/team|help|fari2|فريق|مساعد/.test(lower)) {
    const brief = teamBrief();
    const [a, b] = brief.stale.topBrokerIds.map((id) => brief.brokerName(id)[lang].split(' ')[0] ?? '');
    blocks.push({
      type: 'text',
      text: brief.hot
        ? t('team.copilot.answer', { count: fmt.number(brief.items.length), name: name(brief.hot.lead), wait: fmt.minutes(brief.hot.minutes), broker: brief.hot.broker.name[lang].split(' ')[0] ?? '' })
        : t('team.copilot.answerClear', { count: fmt.number(brief.stale.count), a: a ?? '', b: b ?? '' }),
    });
    if (brief.leads.length) {
      blocks.push({
        type: 'leads',
        rows: brief.leads.map((l) => ({ leadId: l.id, line: `${brief.brokerName(l.assignedTo)[lang]} · ${projects.find((p) => p.id === l.projectId)?.name[lang] ?? ''}`, action: 'open_chat' as const })),
      });
    }
    sources = t('copilot.sources', { what: t('team.copilot.src'), time: asOf });
  } else if (/cold|bebrad|byebrad|بيبرد|برد|quiet|ساكت/.test(lower)) {
    const cold = activeLeads()
      .filter((l) => l.lastInboundAt && calendarDaysBetween(parse(l.lastInboundAt), now()) >= 4)
      .sort((a, b) => (scoreOf(b) ?? 0) - (scoreOf(a) ?? 0));
    const best = cold[0];
    blocks.push({ type: 'text', text: best ? t('copilot.answer.cold', { count: fmt.number(cold.length), days: fmt.number(4), name: name(best) }) : t('copilot.answer.fallback', { q: req.text }) });
    blocks.push({
      type: 'leads',
      rows: cold.map((l) => {
        const days = calendarDaysBetween(parse(l.lastInboundAt ?? l.lastActivityAt), now());
        const project = projects.find((p) => p.id === l.projectId);
        const line = l.waiting.kind === 'quiet_after_prices' ? t('reason.quiet_after_prices', { days: fmt.count(days, 'day') }) : `${t('reason.no_reply_days', { days: fmt.count(days, 'day') })}${days < 7 && project ? ` · ${project.name[lang]}، ${isolate(fmt.price(l.budget.max))}` : ''}`;
        return { leadId: l.id, line, action: days >= 10 ? ('open_chat' as const) : ('draft' as const) };
      }),
    });
    sources = t('copilot.sources', { what: t('copilot.src.scoresChats'), time: asOf });
  } else if (/draft|write|message|resala|ekteb|اكتب|رسالة|رساله/.test(lower) && mentioned) {
    const draft = draftFor(mentioned);
    const window = replyWindow(mentioned.lastInboundAt, now());
    const key = draft.mode === 'template' ? `copilot.answer.draftClosed.${pronoun(mentioned)}` : `copilot.answer.draftOpen.${pronoun(mentioned)}`;
    blocks.push({
      type: 'text',
      text: t(key, {
        ago: window.open ? '' : fmt.relative(new Date(now().getTime() - (window.closedAgoMs ?? 0)), now()),
        left: window.open ? fmt.duration(window.remainingMs, 'hour') : '',
        template: draft.templateName?.[lang] ?? '',
      }),
    });
    blocks.push({ type: 'draft', leadId: mentioned.id, body: draft.body, mode: draft.mode, templateId: draft.templateId });
    sources = t('copilot.sources', { what: t('copilot.src.chat'), time: asOf });
  } else if (/summar|lakhas|lakhes|5alles|لخص|لخّص/.test(lower) && mentioned) {
    const c = criteriaFor(mentioned);
    const project = projects.find((p) => p.id === mentioned.projectId);
    const unit = units.find((u) => u.projectId === mentioned.projectId && (c.bedrooms === null || u.bedrooms === c.bedrooms));
    const typeLabel = c.unitType ? translate(lang, `propertyKind.${c.unitType}`) : '';
    blocks.push({
      type: 'text',
      text: t('copilot.answer.summary', {
        name: name(mentioned),
        unit: c.bedrooms ? translate(lang, 'intent.unitValue', { beds: fmt.number(c.bedrooms), type: typeLabel.toLowerCase() }) : typeLabel,
        area: c.area ? translate(lang, `area.${c.area}`) : '',
        budget: isolate(fmt.priceRange(c.budgetMin, c.budgetMax)),
        ago: mentioned.lastInboundAt ? fmt.relative(parse(mentioned.lastInboundAt), now()) : '',
        project: project?.name[lang] ?? '',
        price: isolate(fmt.price(unit?.price ?? project?.fromPrice ?? 0)),
        day: fmt.weekday(new Date(2026, 11, 3), 'long'),
      }),
    });
    blocks.push({ type: 'leads', rows: [{ leadId: mentioned.id, line: t(`nextAction.button.${mentioned.score.value?.nextAction?.kind ?? 'call'}`), action: 'call' }] });
    sources = t('copilot.sources', { what: t('copilot.src.chat'), time: asOf });
  } else if (/\d\s*-?\s*(bed|bd|ood|اوض|أوض|غرف)/.test(lower)) {
    const beds = Number(/(\d)\s*-?\s*(bed|bd|ood|اوض|أوض|غرف)/.exec(lower)?.[1] ?? 3);
    const maxM = Number(/(\d+(?:\.\d)?)\s*(m\b|million|مليون|milion)/.exec(lower)?.[1] ?? 7);
    const max = maxM * 1_000_000;
    const area = 'new_cairo' as const;
    const found = units.filter((u) => u.bedrooms === beds && u.price <= max && projects.find((p) => p.id === u.projectId)?.area === area);
    blocks.push({ type: 'text', text: t('copilot.answer.search', { count: fmt.number(found.length), beds: fmt.number(beds), area: translate(lang, `area.${area}`), price: isolate(fmt.price(max)) }) });
    blocks.push({
      type: 'units',
      rows: found.map((u) => {
        const p = projects.find((x) => x.id === u.projectId);
        return { projectId: u.projectId, unitId: u.id, line: t('copilot.rowUnit', { project: p?.name[lang] ?? '', price: isolate(fmt.price(u.price)), beds: fmt.number(u.bedrooms), delivery: u.delivery ? fmt.year(u.delivery) : translate(lang, 'properties.ready') }) };
      }),
    });
    sources = t('copilot.sources', { what: t('copilot.src.inventory'), time: asOf });
  } else if (/first|abda2|ابدأ|ابدا|what should|a3mel eh|اعمل ايه|أعمل إيه/.test(lower)) {
    const queue = rankQueue(activeLeads(), now(), !aiOff());
    const top = queue[0];
    if (top) {
      const reason = top.score.reasons?.[0];
      blocks.push({
        type: 'text',
        text: aiOff()
          ? t('copilot.answer.unavailable')
          : t('copilot.answer.first', {
              name: name(top),
              score: fmt.number(scoreOf(top) ?? 0),
              reason: reason
                ? translate(lang, `reason.${reason.code}`, {
                    broker,
                    ago: typeof reason.params?.at === 'string' ? fmt.relative(parse(reason.params.at), now()) : '',
                    minutes: typeof reason.params?.minutes === 'number' ? fmt.minutes(reason.params.minutes) : '',
                    times: typeof reason.params?.times === 'number' ? fmt.number(reason.params.times) : '',
                    count: typeof reason.params?.count === 'number' ? fmt.number(reason.params.count) : '',
                  })
                : '',
            }),
      });
      blocks.push({ type: 'leads', rows: queue.slice(0, 3).map((l) => ({ leadId: l.id, line: t(`nextAction.button.${l.score.value?.nextAction?.kind ?? 'call'}`), action: 'call' as const })) });
    }
    sources = t('copilot.sources', { what: t('copilot.src.queue'), time: asOf });
  } else {
    blocks.push({ type: 'text', text: t('copilot.answer.fallback', { q: req.text }) });
  }
  return { id: `ans-${Date.now().toString(36)}`, blocks, sources };
}

export const copilot = {
  /** Answers with a short delay. The UI streams the text in for a "typing" feel. */
  ask: (req: CopilotRequest): Promise<CopilotAnswer> => read(() => answer(req)),

  /** Suggested reply for the composer. Respects the 24 h window (template when closed). */
  draftReply: (leadId: string): Promise<DraftReply | null> => read(() => (aiOff() ? null : draftFor(findLead(leadId))), () => null),

  /** For tests and the Today card: days since a timestamp. */
  daysSince: (iso: string): number => Math.floor((now().getTime() - parse(iso).getTime()) / DAY),
};
