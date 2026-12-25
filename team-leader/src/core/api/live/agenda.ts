import { ms } from '../../logic/dates';
import type { AgendaItem, AgendaSuggestion } from '../../types';
import { mapAgendaItem, toLocalized, type BackendFollowUpDto } from './mappers';
import { liveHttp } from './session';

interface AgendaResponseDto {
  items: BackendFollowUpDto[];
  page: number;
  limit: number;
  total: number;
}

const byDue = (a: AgendaItem, b: AgendaItem) => ms(a.dueAt) - ms(b.dueAt);
const localTasks: AgendaItem[] = [];

export const agenda = {
  list: async (from: string, to: string): Promise<AgendaItem[]> => {
    const res = await liveHttp.get<AgendaResponseDto>('/follow-ups/my', { range: 'all', limit: 50 });
    const startMs = ms(from);
    const endMs = ms(to);
    const remote = res.items.map(mapAgendaItem);
    return [...remote, ...localTasks]
      .filter((item) => ms(item.dueAt) >= startMs && ms(item.dueAt) < endMs)
      .sort(byDue);
  },

  overdue: async (before: string): Promise<AgendaItem[]> => {
    const res = await liveHttp.get<AgendaResponseDto>('/follow-ups/my', { range: 'overdue', limit: 50 });
    const beforeMs = ms(before);
    const remote = res.items.map(mapAgendaItem);
    const localOverdue = localTasks.filter((i) => !i.done && ms(i.dueAt) < beforeMs);
    return [...remote, ...localOverdue].sort(byDue);
  },

  toggle: async (id: string, done: boolean): Promise<AgendaItem> => {
    const local = localTasks.find((t) => t.id === id);
    if (local) {
      local.done = done;
      local.doneAt = done ? new Date().toISOString() : null;
      return structuredClone(local);
    }
    if (done) {
      const updated = await liveHttp.post<BackendFollowUpDto>(`/follow-ups/${id}/complete`, {});
      return mapAgendaItem(updated);
    }
    throw new Error('Completed follow-ups cannot be reopened');
  },

  create: async (input: { title: string; dueAt: string; leadId: string | null }): Promise<AgendaItem> => {
    if (!input.leadId) {
      const item: AgendaItem = {
        id: `local-task-${Date.now().toString(36)}`,
        kind: 'task',
        channel: 'task',
        leadId: null,
        title: input.title,
        context: toLocalized(''),
        dueAt: input.dueAt,
        done: false,
        doneAt: null,
      };
      localTasks.push(item);
      return structuredClone(item);
    }

    const created = await liveHttp.post<BackendFollowUpDto>(`/leads/${input.leadId}/follow-ups`, {
      type: 'CALL',
      dueAt: new Date(input.dueAt).toISOString(),
      note: input.title,
    });
    return mapAgendaItem(created);
  },

  reschedule: async (id: string, dueAt: string): Promise<AgendaItem> => {
    const local = localTasks.find((t) => t.id === id);
    if (local) {
      local.dueAt = dueAt;
      return structuredClone(local);
    }
    const updated = await liveHttp.patch<BackendFollowUpDto>(`/follow-ups/${id}`, {
      dueAt: new Date(dueAt).toISOString(),
    });
    return mapAgendaItem(updated);
  },

  suggestions: async (): Promise<AgendaSuggestion[]> => Promise.resolve([]),

  dismissSuggestion: async (): Promise<void> => Promise.resolve(),
};
