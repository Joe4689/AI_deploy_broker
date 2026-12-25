import { nowIso } from '../logic/clock';
import { ms } from '../logic/dates';
import { detectAvailability } from '../logic/drafts';
import { getDb, updateDb } from '../mocks/db';
import { read, write } from '../mocks/flags';
import type { CallLog, CallLogInput } from '../types';
import { copy, findLead } from './shared';

export const calls = {
  list: (leadId: string): Promise<CallLog[]> =>
    read(
      () =>
        copy(
          getDb()
            .calls.filter((c) => c.leadId === leadId)
            .sort((a, b) => ms(b.startedAt) - ms(a.startedAt)),
        ),
      () => [],
    ),

  /** Saves a manual call log (M3-lite). Feeds lead scoring (M2) and coaching metrics (M5). */
  log: (input: CallLogInput): Promise<CallLog> =>
    write(() =>
      updateDb((db) => {
        const lead = findLead(input.leadId);
        const call: CallLog = { ...input, id: `call-${Date.now().toString(36)}` };
        db.calls.push(call);
        const at = nowIso();
        lead.lastActivityAt = at;
        lead.needsYouToday = false;
        if (input.stageTo) lead.stage = input.stageTo;
        if (input.outcome !== 'no_answer' && input.outcome !== 'busy' && lead.waitingOn === 'broker') {
          lead.waitingOn = 'lead';
          lead.waiting = { kind: 'no_reply', since: at };
        }
        const free = detectAvailability(input.notes);
        if (free) lead.availability = { ...free, fromCallAt: input.startedAt };
        if (input.nextFollowUp) {
          db.agenda.push({
            id: `a-${Date.now().toString(36)}`,
            kind: input.nextFollowUp.kind === 'visit' ? 'confirm_visit' : 'call',
            channel: input.nextFollowUp.kind === 'visit' ? 'whatsapp' : 'phone',
            leadId: lead.id,
            dueAt: input.nextFollowUp.at,
            context: { en: input.notes.slice(0, 80) || 'Follow-up from call', ar: input.notes.slice(0, 80) || 'متابعة بعد المكالمة' },
            done: false,
            doneAt: null,
          });
        }
        return copy(call);
      }),
    ),
};
