import { useMemo } from 'react';
import { api } from '@/core/api';
import { addDays, startOfDay, toIso } from '@/core/logic/dates';
import type { Project } from '@/core/types';
import { useResource } from '../hooks/useResource';

/** Cache keys. Writes invalidate by prefix, e.g. invalidate('lead', 'leads'). */
export const keys = {
  leads: 'leads',
  lead: (id: string) => `lead:${id}`,
  queue: 'leads:queue',
  inbox: 'messages:inbox',
  messages: (id: string) => `messages:${id}`,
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
  whatsapp: 'settings:whatsapp',
  notifications: 'leads:notifications',
  draft: (id: string) => `copilot:draft:${id}`,
};

export const useLeads = () => useResource(keys.leads, api.leads.list);
export const useLead = (id: string | undefined) => useResource(id ? keys.lead(id) : null, () => api.leads.get(id ?? ''));
export const useQueue = () => useResource(keys.queue, api.leads.queue);
export const useInbox = () => useResource(keys.inbox, api.messages.inbox);
export const useMessages = (id: string | undefined) => useResource(id ? keys.messages(id) : null, () => api.messages.list(id ?? ''));
export const useMatches = (id: string | undefined) => useResource(id ? keys.matches(id) : null, () => api.matches.forLead(id ?? ''));
export const useCalls = (id: string | undefined) => useResource(id ? keys.calls(id) : null, () => api.calls.list(id ?? ''));
export const useToday = () => useResource(keys.today, api.metrics.today);
export const usePerformance = () => useResource(keys.performance, api.metrics.performance);
export const useTemplates = () => useResource(keys.templates, api.messages.templates);
export const useWhatsApp = () => useResource(keys.whatsapp, api.settings.whatsapp);
export const useNotifications = () => useResource(keys.notifications, api.leads.notifications);
export const useSuggestions = () => useResource(keys.suggestions, api.agenda.suggestions);
export const useUnits = () => useResource(keys.units, api.units.all);
export const useDraftReply = (id: string | undefined) => useResource(id ? keys.draft(id) : null, () => api.copilot.draftReply(id ?? ''));
export const useLeadVisits = (id: string | undefined) => useResource(id ? keys.leadVisits(id) : null, () => api.visits.forLead(id ?? ''));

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
