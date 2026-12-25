import { nowIso } from '../logic/clock';
import { ms } from '../logic/dates';
import { getDb, updateDb } from '../mocks/db';
import { read, write } from '../mocks/flags';
import type { AgendaItem, AgendaSuggestion } from '../types';
import { NotFoundError, copy } from './shared';

const byDue = (a: AgendaItem, b: AgendaItem) => ms(a.dueAt) - ms(b.dueAt);

export const agenda = {
  /** Items due between two local ISO dates. */
  list: (from: string, to: string): Promise<AgendaItem[]> =>
    read(() => copy(getDb().agenda.filter((i) => ms(i.dueAt) >= ms(from) && ms(i.dueAt) < ms(to)).sort(byDue)), () => []),

  /** Open items due before a date. */
  overdue: (before: string): Promise<AgendaItem[]> => read(() => copy(getDb().agenda.filter((i) => !i.done && ms(i.dueAt) < ms(before)).sort(byDue)), () => []),

  toggle: (id: string, done: boolean): Promise<AgendaItem> =>
    write(() =>
      updateDb((db) => {
        const item = db.agenda.find((i) => i.id === id);
        if (!item) throw new NotFoundError(`Agenda item ${id}`);
        item.done = done;
        item.doneAt = done ? nowIso() : null;
        return copy(item);
      }),
    ),

  create: (input: { title: string; dueAt: string; leadId: string | null }): Promise<AgendaItem> =>
    write(() =>
      updateDb((db) => {
        const item: AgendaItem = {
          id: `a-${Date.now().toString(36)}`,
          kind: 'task',
          channel: 'task',
          leadId: input.leadId,
          title: input.title,
          context: { en: '', ar: '' },
          dueAt: input.dueAt,
          done: false,
          doneAt: null,
        };
        db.agenda.push(item);
        return copy(item);
      }),
    ),

  /** Moves an item to a new time ("Move to now"). */
  reschedule: (id: string, dueAt: string): Promise<AgendaItem> =>
    write(() =>
      updateDb((db) => {
        const item = db.agenda.find((i) => i.id === id);
        if (!item) throw new NotFoundError(`Agenda item ${id}`);
        item.dueAt = dueAt;
        return copy(item);
      }),
    ),

  suggestions: (): Promise<AgendaSuggestion[]> => read(() => copy(getDb().suggestions), () => []),

  dismissSuggestion: (id: string): Promise<void> =>
    write(() =>
      updateDb((db) => {
        db.suggestions = db.suggestions.filter((s) => s.id !== id);
      }),
    ),
};
