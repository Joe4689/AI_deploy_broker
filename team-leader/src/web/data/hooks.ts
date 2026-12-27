import { useMemo } from 'react';
import { api } from '@/core/api';
import { addDays, startOfDay, toIso } from '@/core/logic/dates';
import type { Project, TeamLeadQuery } from '@/core/types';
import { useResource } from '../hooks/useResource';

/** Cache keys. Writes invalidate by prefix, e.g. invalidate('lead', 'leads'). */
export const keys = {
  leads: 'leads',
  lead: (id: string) => `lead:${id}`,
  queue: 'leads:queue',
  inbox: 'messages:inbox',
  inboxSearch: (text: string) => `messages:inbox:${text}`,
  messages: (id: string) => `messages:${id}`,
  aiSuggestions: (id: string) => `ai-suggestions:${id}`,
  matches: (id: string) => `matches:${id}`,
  calls: (id: string) => `calls:${id}`,
  today: 'metrics:today',
  performance: 'metrics:performance',
  agenda: (from: string, to: string) => `agenda:${from}:${to}`,
  overdue: (before: string) => `agenda:overdue:${before}`,
  suggestions: 'agenda:suggestions',
  visits: (from: string, to: string) => `visits:${from}:${to}`,
  leadVisits: (id: string) => `visits:lead:${id}`,
  projects: 'units:projects',
  units: 'units:all',
  search: (q: string) => `units:search:${q}`,
  templates: 'messages:templates',
  whatsapp: 'whatsapp:status',
  whatsappSenders: 'whatsapp:senders',
  notifications: 'leads:notifications',
  scoringLatest: 'scoring:latest',
  scoringRules: 'scoring:rules',
  noteTags: 'note-tags',
  draft: (id: string) => `copilot:draft:${id}`,
  // Team leader screens. Every team write invalidates the 'team' prefix.
  teamSummary: 'team:summary',
  teamBrokers: 'team:brokers',
  teamAttention: 'team:attention',
  teamLeads: (q: TeamLeadQuery) => `team:leads:${JSON.stringify(q)}`,
  teamAllLeads: 'team:all-leads',
  teamBroker: (id: string) => `team:broker:${id}`,
  teamSuggest: (leadId: string) => `team:suggest:${leadId}`,
  teamReviews: 'team:reviews',
  teamTargets: 'team:targets',
};

/** Prefixes to refresh after a team write (lead ownership also changes "My work"). */
export const TEAM_WRITE_PREFIXES = ['team', 'leads', 'lead', 'messages', 'metrics', 'agenda'];

/** Prefixes to refresh when a scoring run ends: new scores, and new readings of messages. */
export const SCORING_PREFIXES = ['team', 'leads', 'lead', 'messages', 'metrics', 'ai-suggestions'];

export const useLeads = () => useResource(keys.leads, api.leads.list);
export const useLead = (id: string | undefined) => useResource(id ? keys.lead(id) : null, () => api.leads.get(id ?? ''));
export const useQueue = () => useResource(keys.queue, api.leads.queue);
export const useInbox = () => useResource(keys.inbox, api.messages.inbox);
/** Conversations found on the server. Nothing is asked for a text under 2 letters. */
export const useInboxSearch = (text: string) => useResource(text.length >= 2 ? keys.inboxSearch(text) : null, () => api.messages.search(text));
export const useMessages = (id: string | undefined) => useResource(id ? keys.messages(id) : null, () => api.messages.list(id ?? ''));
export const useLeadAiSuggestions = (id: string | undefined) => useResource(id ? keys.aiSuggestions(id) : null, () => api.messages.aiSuggestions(id ?? ''));
export const useMatches = (id: string | undefined) => useResource(id ? keys.matches(id) : null, () => api.matches.forLead(id ?? ''));
export const useCalls = (id: string | undefined) => useResource(id ? keys.calls(id) : null, () => api.calls.list(id ?? ''));
export const useToday = () => useResource(keys.today, api.metrics.today);
export const usePerformance = () => useResource(keys.performance, api.metrics.performance);
export const useLatestScoringRun = () => useResource(keys.scoringLatest, api.scoring.latest);
export const useScoringRules = () => useResource(keys.scoringRules, api.scoring.rules);
export const useNoteTags = () => useResource(keys.noteTags, api.noteTags.list);
export const useTemplates = () => useResource(keys.templates, api.messages.templates);
export const useWhatsApp = () => useResource(keys.whatsapp, api.whatsapp.status);
export const useWhatsAppSenders = () => useResource(keys.whatsappSenders, api.whatsapp.senders);
export const useNotifications = () => useResource(keys.notifications, api.leads.notifications);
export const useSuggestions = () => useResource(keys.suggestions, api.agenda.suggestions);
export const useUnits = () => useResource(keys.units, api.units.all);
export const useDraftReply = (id: string | undefined) => useResource(id ? keys.draft(id) : null, () => api.copilot.draftReply(id ?? ''));
export const useLeadVisits = (id: string | undefined) => useResource(id ? keys.leadVisits(id) : null, () => api.visits.forLead(id ?? ''));

export const useTeamSummary = (enabled = true) => useResource(enabled ? keys.teamSummary : null, api.team.summary);
export const useTeamBrokers = () => useResource(keys.teamBrokers, api.team.brokers);
export const useTeamAttention = () => useResource(keys.teamAttention, api.team.attention);
export const useTeamLeads = (q: TeamLeadQuery) => useResource(keys.teamLeads(q), () => api.team.leads(q));
export const useTeamAllLeads = (enabled = true) => useResource(enabled ? keys.teamAllLeads : null, api.team.allLeads);
export const useTeamBroker = (id: string | undefined) => useResource(id ? keys.teamBroker(id) : null, () => api.team.broker(id ?? ''));
export const useTeamSuggest = (leadId: string | undefined) => useResource(leadId ? keys.teamSuggest(leadId) : null, () => api.team.suggest(leadId ?? ''));
export const useTeamReviews = (enabled = true) => useResource(enabled ? keys.teamReviews : null, api.team.reviews);
export const useTeamTargets = () => useResource(keys.teamTargets, api.team.targets);

export function useAgendaDay(day: Date) {
  const from = toIso(startOfDay(day));
  const to = toIso(addDays(startOfDay(day), 1));
  return useResource(keys.agenda(from, to), () => api.agenda.list(from, to));
}

export function useAgendaRange(start: Date, days: number) {
  const from = toIso(startOfDay(start));
  const to = toIso(addDays(startOfDay(start), days));
  return useResource(keys.agenda(from, to), () => api.agenda.list(from, to));
}

export function useOverdue(before: Date) {
  const iso = toIso(startOfDay(before));
  return useResource(keys.overdue(iso), () => api.agenda.overdue(iso));
}

export function useVisitsRange(start: Date, days: number) {
  const from = toIso(startOfDay(start));
  const to = toIso(addDays(startOfDay(start), days));
  return useResource(keys.visits(from, to), () => api.visits.list(from, to));
}

/** Projects by id (names are needed almost everywhere). */
export function useProjects(): Record<string, Project> {
  const { data } = useResource(keys.projects, api.units.projects);
  return useMemo(() => Object.fromEntries((data ?? []).map((p) => [p.id, p])), [data]);
}
