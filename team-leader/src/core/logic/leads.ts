import type { Bucket, Lead, LeadSource, LeadStage, StageKey } from '../types';
import { STAGES } from '../types';
import { ms } from './dates';

export type QuickFilter = 'all' | Bucket | 'waiting';
export type LeadSort = 'score' | 'activity' | 'name';

export interface LeadQuery {
  q?: string;
  quick?: QuickFilter;
  projectId?: string;
  source?: LeadSource;
  stage?: LeadStage;
  sort?: LeadSort;
}

export const stageKey = (stage: LeadStage): StageKey => STAGES[stage - 1] ?? 'new';

export const bucketOf = (lead: Lead): Bucket | null => (lead.score.status === 'ready' || lead.score.status === 'low_confidence' ? (lead.score.value?.bucket ?? null) : null);

export const scoreOf = (lead: Lead): number | null => (lead.score.status === 'ready' || lead.score.status === 'low_confidence' ? (lead.score.value?.score ?? null) : null);

export function quickCounts(leads: Lead[]): Record<QuickFilter, number> {
  return {
    all: leads.length,
    hot: leads.filter((l) => bucketOf(l) === 'hot').length,
    warm: leads.filter((l) => bucketOf(l) === 'warm').length,
    cold: leads.filter((l) => bucketOf(l) === 'cold').length,
    waiting: leads.filter((l) => l.waitingOn === 'broker').length,
  };
}

/** Lowercases and strips spaces and Arabic diacritics for search. */
const norm = (value: string) => value.toLowerCase().replace(/[\sً-ْ+]/g, '');

export function sortLeads(leads: Lead[], sort: LeadSort, aiAvailable: boolean): Lead[] {
  const list = [...leads];
  if (sort === 'name') return list.sort((a, b) => a.name.en.localeCompare(b.name.en));
  const byActivity = (a: Lead, b: Lead) => ms(b.lastActivityAt) - ms(a.lastActivityAt);
  if (sort === 'score' && aiAvailable) return list.sort((a, b) => (scoreOf(b) ?? -1) - (scoreOf(a) ?? -1) || byActivity(a, b));
  return list.sort(byActivity);
}

export function filterLeads(leads: Lead[], query: LeadQuery, projectNames: Record<string, string[]>): Lead[] {
  const q = query.q ? norm(query.q) : '';
  return leads.filter((lead) => {
    if (query.quick === 'waiting' && lead.waitingOn !== 'broker') return false;
    if (query.quick && query.quick !== 'all' && query.quick !== 'waiting' && bucketOf(lead) !== query.quick) return false;
    if (query.projectId && lead.projectId !== query.projectId) return false;
    if (query.source && lead.source !== query.source) return false;
    if (query.stage && lead.stage !== query.stage) return false;
    if (q) {
      const haystack = [lead.name.en, lead.name.ar, lead.phone, `0${lead.phone.slice(3)}`, ...(projectNames[lead.projectId] ?? [])].map(norm).join('|');
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function pipelineCounts(leads: Lead[]): Record<StageKey, number> {
  const counts = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<StageKey, number>;
  for (const lead of leads) counts[stageKey(lead.stage)] += 1;
  return counts;
}

/** Today's queue: leads that need the broker today, not snoozed, ranked by score (or activity when AI is down). */
export function rankQueue(leads: Lead[], now: Date, aiAvailable: boolean): Lead[] {
  const open = leads.filter((l) => l.needsYouToday && (!l.snoozedUntil || ms(l.snoozedUntil) <= now.getTime()));
  return sortLeads(open, 'score', aiAvailable);
}
