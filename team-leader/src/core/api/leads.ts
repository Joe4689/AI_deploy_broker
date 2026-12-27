import { nowIso, now } from '../logic/clock';
import { addMinutes, toIso } from '../logic/dates';
import { rankQueue } from '../logic/leads';
import { normalizeEgyptPhone } from '../logic/phone';
import { updateDb, getDb } from '../mocks/db';
import { aiOff, read, write } from '../mocks/flags';
import { MODEL_VERSION, user } from '../mocks/seed';
import type { Lead, LeadNote, LeadSource, LeadStage, NoteTagRef, Notification, SlotKey, SlotValue } from '../types';
import { DuplicatePhoneError, activeLeads, copy, findLead, leadView } from './shared';

export { DuplicatePhoneError };

export interface NewLeadInput {
  name: string;
  phone: string;
  projectId: string;
  source: LeadSource;
}

export const leads = {
  /** All active leads assigned to the current broker. */
  list: (): Promise<Lead[]> => read(() => activeLeads().map(leadView), () => []),

  get: (id: string): Promise<Lead> => read(() => leadView(findLead(id))),

  /** Today's "Next up" queue, ranked by score, or by latest activity while scoring is down. */
  queue: (): Promise<Lead[]> => read(() => rankQueue(activeLeads(), now(), !aiOff()).map(leadView), () => []),

  snooze: (id: string, minutes: number): Promise<Lead> =>
    write(() =>
      updateDb((db) => {
        const lead = findLead(id);
        lead.snoozedUntil = toIso(addMinutes(now(), minutes));
        db.corrections.push({ target: 'suggestion', leadId: id, action: 'snooze', reason: `${minutes}m`, at: nowIso() });
        return leadView(lead);
      }),
    ),

  /** "Done" or "Skip" on a Next up card. Skips carry an optional reason (training signal). */
  resolve: (id: string, action: 'done' | 'skip', reason?: string): Promise<Lead> =>
    write(() =>
      updateDb((db) => {
        const lead = findLead(id);
        lead.needsYouToday = false;
        db.corrections.push({ target: 'suggestion', leadId: id, action, reason, at: nowIso() });
        return leadView(lead);
      }),
    ),

  /** Brings a resolved or snoozed lead back (Undo). */
  restore: (id: string): Promise<Lead> =>
    write(() =>
      updateDb(() => {
        const lead = findLead(id);
        lead.needsYouToday = true;
        lead.snoozedUntil = null;
        return leadView(lead);
      }),
    ),

  create: (input: NewLeadInput): Promise<Lead> =>
    write(() =>
      updateDb((db) => {
        const phone = normalizeEgyptPhone(input.phone);
        if (!phone) throw new Error('Invalid phone');
        const existing = db.leads.find((l) => l.phone === phone);
        if (existing) throw new DuplicatePhoneError(copy(existing));
        const at = nowIso();
        const lead: Lead = {
          id: `lead-${Date.now().toString(36)}`,
          name: { en: input.name.trim(), ar: input.name.trim() },
          gender: 'male',
          phone,
          source: input.source,
          projectId: input.projectId,
          budget: { min: 0, max: 0 },
          stage: 1,
          outcome: 'open',
          score: { status: 'pending', value: null, modelVersion: MODEL_VERSION },
          slots: {},
          createdAt: at,
          lastInboundAt: null,
          lastActivityAt: at,
          waitingOn: 'broker',
          waiting: { kind: 'no_first_reply', since: at },
          needsYouToday: true,
          snoozedUntil: null,
          assignedTo: 'user-mariam',
          availability: null,
          notes: [],
        };
        db.leads.unshift(lead);
        return leadView(lead);
      }),
    ),

  setStage: (id: string, stage: LeadStage): Promise<Lead> =>
    write(() =>
      updateDb(() => {
        const lead = findLead(id);
        lead.stage = stage;
        lead.lastActivityAt = nowIso();
        return leadView(lead);
      }),
    ),

  /** Broker correction of an extracted slot. Saved as training data. */
  updateSlot: (id: string, key: SlotKey, value: SlotValue | null): Promise<Lead> =>
    write(() =>
      updateDb((db) => {
        const lead = findLead(id);
        const previous = lead.slots[key]?.value ?? null;
        if (value === null) lead.slots = Object.fromEntries(Object.entries(lead.slots).filter(([k]) => k !== key));
        else lead.slots[key] = { status: 'ready', value, confidence: 1, modelVersion: 'broker' };
        db.corrections.push({ target: 'slot', leadId: id, slot: key, value, previous, at: nowIso() });
        return leadView(lead);
      }),
    ),

  /** A tagged note moves the score from the next press of Score leads. It can have a tag, a text, or both. */
  addNote: (id: string, text: string, ref?: NoteTagRef): Promise<Lead> =>
    write(() =>
      updateDb((db) => {
        const lead = findLead(id);
        const custom = ref && 'noteTagId' in ref ? db.noteTags.find((tag) => tag.id === ref.noteTagId) : undefined;
        const tag: LeadNote['tag'] = custom
          ? { code: null, id: custom.id, name: custom.name, status: custom.status }
          : ref && 'readyTag' in ref
            ? { code: ref.readyTag, id: null, name: null, status: 'active' }
            : undefined;
        lead.notes.unshift({ id: `note-${Date.now().toString(36)}`, text, createdAt: nowIso(), by: user.name, ...(tag ? { tag } : {}) });
        return leadView(lead);
      }),
    ),

  /** The note stays on the lead, and no longer moves the score. */
  undoNote: (id: string, noteId: string): Promise<Lead> =>
    write(() =>
      updateDb(() => {
        const lead = findLead(id);
        lead.notes = lead.notes.map((note) => (note.id === noteId ? { ...note, undone: true } : note));
        return leadView(lead);
      }),
    ),

  notifications: (): Promise<Notification[]> => read(() => copy(getDb().notifications), () => []),

  markNotificationsRead: (): Promise<void> =>
    write(() =>
      updateDb((db) => {
        db.notifications.forEach((n) => {
          n.read = true;
        });
      }),
    ),
};
