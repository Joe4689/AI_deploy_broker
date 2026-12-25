import { now, nowIso } from '../logic/clock';
import { ms } from '../logic/dates';
import { replyWindow } from '../logic/replyWindow';
import { getDb, updateDb } from '../mocks/db';
import { read, write } from '../mocks/flags';
import type { LeadStage, Visit, VisitInput } from '../types';
import { copy, findLead } from './shared';

export const visits = {
  /** Visits between two local ISO dates (inclusive start, exclusive end). */
  list: (from: string, to: string): Promise<Visit[]> =>
    read(
      () =>
        copy(
          getDb()
            .visits.filter((v) => ms(v.startsAt) >= ms(from) && ms(v.startsAt) < ms(to))
            .sort((a, b) => ms(a.startsAt) - ms(b.startsAt)),
        ),
      () => [],
    ),

  forLead: (leadId: string): Promise<Visit[]> => read(() => copy(getDb().visits.filter((v) => v.leadId === leadId))),

  book: (input: VisitInput): Promise<Visit> =>
    write(() =>
      updateDb((db) => {
        const lead = findLead(input.leadId);
        db.visits = db.visits.filter((v) => !(v.leadId === input.leadId && v.status === 'suggested'));
        db.suggestions = db.suggestions.filter((s) => !(s.leadId === input.leadId && s.kind === 'book_free_slot'));
        const visit: Visit = { id: `visit-${Date.now().toString(36)}`, leadId: lead.id, unitId: input.unitId, startsAt: input.startsAt, meetingPoint: input.meetingPoint, status: 'booked' };
        db.visits.push(visit);
        lead.stage = Math.max(lead.stage, 4) as LeadStage;
        lead.waitingOn = 'scheduled';
        lead.waiting = { kind: 'visit', since: input.startsAt };
        lead.lastActivityAt = nowIso();
        lead.needsYouToday = false;
        if (input.addToAgenda) {
          db.agenda.push({
            id: `a-${Date.now().toString(36)}`,
            kind: 'visit',
            channel: 'visit',
            leadId: lead.id,
            dueAt: input.startsAt,
            context: { en: 'Reminder 1 hour before', ar: 'تذكير قبلها بساعة' },
            done: false,
            doneAt: null,
          });
        }
        if (input.sendConfirmation && input.confirmationBody.trim()) {
          const open = replyWindow(lead.lastInboundAt, now()).open;
          db.messages.push({
            id: `m-${Date.now().toString(36)}`,
            leadId: lead.id,
            direction: 'out',
            kind: open ? 'text' : 'template',
            body: input.confirmationBody,
            sentAt: nowIso(),
            status: 'delivered',
            read: true,
            template: open ? undefined : { templateId: 'tpl-visit' },
          });
        }
        return copy(visit);
      }),
    ),
};
