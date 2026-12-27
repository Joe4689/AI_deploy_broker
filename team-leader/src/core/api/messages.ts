import { now, nowIso } from '../logic/clock';
import { ms } from '../logic/dates';
import { replyWindow } from '../logic/replyWindow';
import { getDb, updateDb } from '../mocks/db';
import { read, write } from '../mocks/flags';
import * as seed from '../mocks/seed';
import type { ConversationSummary, ExtractionKind, Lead, Message, Template } from '../types';
import { NotFoundError, ReplyWindowClosedError, activeLeads, copy, findLead, leadView, messageView } from './shared';

export type OutgoingMessage = { kind: 'text'; body: string } | { kind: 'template'; templateId: string; body: string };
export type AiSuggestionField = 'propertyType' | 'preferredAreas' | 'budgetMax';

export interface AiSuggestionItem {
  analysisId: string;
  activityId?: string;
  createdAt: string;
  messageExcerpt: string;
  intents: string[];
  suggestions: { field: AiSuggestionField; value: string | number; label: string; extractionKind: ExtractionKind; raw: string }[];
  details: { name: string; value: string | number | boolean; unit: string | null }[];
  abstained: boolean;
  abstainReason: string | null;
  needsReview: boolean;
}

/** The row of the Chats page for a conversation whose messages were all read. */
export const toSummary = (last: Message): ConversationSummary => ({
  leadId: last.leadId,
  last,
  unread: 0,
  transcribing: last.kind === 'voice' && last.transcript?.status === 'pending',
});

const byTime = (a: Message, b: Message) => ms(a.sentAt) - ms(b.sentAt);

export const messages = {
  /** One row per lead with a WhatsApp conversation, newest first. */
  inbox: (): Promise<ConversationSummary[]> =>
    read(
      () => {
        const db = getDb();
        const active = new Set(activeLeads().map((l) => l.id));
        const rows: ConversationSummary[] = [];
        for (const leadId of active) {
          const list = db.messages.filter((m) => m.leadId === leadId && m.kind !== 'system').sort(byTime);
          const last = list[list.length - 1];
          if (!last) continue;
          rows.push({ ...toSummary(messageView(last)), unread: list.filter((m) => m.direction === 'in' && !m.read).length });
        }
        return rows.sort((a, b) => ms(b.last.sentAt) - ms(a.last.sentAt));
      },
      () => [],
    ),

  /** The conversations of clients whose name, phone or messages match, older messages included. */
  search: async (text: string): Promise<ConversationSummary[]> => {
    const query = text.trim().toLowerCase();
    const has = (value: string) => value.toLowerCase().includes(query);
    const found = new Set([
      ...getDb()
        .messages.filter((m) => has(m.body))
        .map((m) => m.leadId),
      ...activeLeads()
        .filter((l) => has(`${l.name.en} ${l.name.ar} ${l.phone}`))
        .map((l) => l.id),
    ]);
    return (await messages.inbox()).filter(({ leadId }) => found.has(leadId));
  },

  list: (leadId: string): Promise<Message[]> =>
    read(
      () =>
        getDb()
          .messages.filter((m) => m.leadId === leadId)
          .sort(byTime)
          .map(messageView),
      () => [],
    ),

  /** The mock has no sound: its voice notes only look as if they play. */
  voice: ((): Promise<Blob> => read(() => new Blob())) as (leadId: string, messageId: string) => Promise<Blob>,

  markRead: (leadId: string): Promise<void> =>
    write(() =>
      updateDb((db) => {
        db.messages.forEach((m) => {
          if (m.leadId === leadId && m.direction === 'in') m.read = true;
        });
      }),
    ),

  /** Free text only inside the 24 h window; templates any time. */
  send: (leadId: string, outgoing: OutgoingMessage): Promise<Message> =>
    write(() =>
      updateDb((db) => {
        const lead = findLead(leadId);
        const window = replyWindow(lead.lastInboundAt, now());
        if (outgoing.kind === 'text' && !window.open) throw new ReplyWindowClosedError();
        const message: Message = {
          id: `m-${Date.now().toString(36)}`,
          leadId,
          direction: 'out',
          kind: outgoing.kind === 'template' ? 'template' : 'text',
          body: outgoing.body,
          sentAt: nowIso(),
          status: 'delivered',
          read: true,
          template: outgoing.kind === 'template' ? { templateId: outgoing.templateId } : undefined,
        };
        db.messages.push(message);
        lead.lastActivityAt = message.sentAt;
        if (lead.waitingOn === 'broker') {
          lead.waitingOn = 'lead';
          lead.waiting = { kind: 'no_reply', since: message.sentAt };
        }
        return copy(message);
      }),
    ),

  retry: (messageId: string): Promise<Message> =>
    write(() =>
      updateDb((db) => {
        const message = db.messages.find((m) => m.id === messageId);
        if (!message) throw new NotFoundError(`Message ${messageId}`);
        message.status = 'delivered';
        return copy(message);
      }),
    ),

  /** "Undo" on an AI profile update line: reverts the slots it filled. */
  revertProfileUpdate: (messageId: string): Promise<Message> =>
    write(() =>
      updateDb((db) => {
        const message = db.messages.find((m) => m.id === messageId);
        if (!message?.profileUpdate) throw new NotFoundError(`Message ${messageId}`);
        const lead = findLead(message.leadId);
        const drop = new Set<string>(message.profileUpdate.slots);
        lead.slots = Object.fromEntries(Object.entries(lead.slots).filter(([k]) => !drop.has(k)));
        message.profileUpdate.reverted = true;
        db.corrections.push({ target: 'profile_update', messageId, action: 'undo', at: nowIso() });
        return copy(message);
      }),
    ),

  logInbound: (leadId: string, body: string): Promise<Message> =>
    write(() =>
      updateDb((db) => {
        const lead = findLead(leadId);
        const at = nowIso();
        const message: Message = {
          id: `m-${Date.now().toString(36)}`,
          leadId,
          direction: 'in',
          kind: 'text',
          body,
          sentAt: at,
          status: 'delivered',
          read: true,
        };
        db.messages.push(message);
        lead.lastInboundAt = at;
        lead.lastActivityAt = at;
        lead.waitingOn = 'broker';
        return copy(message);
      }),
    ),

  aiSuggestions: ((leadId: string): Promise<AiSuggestionItem[]> => {
    void leadId;
    return read(() => []);
  }) as (leadId: string) => Promise<AiSuggestionItem[]>,

  applyAiSuggestion: (leadId: string, analysisId: string, fields: AiSuggestionField[]): Promise<Lead> => {
    void analysisId;
    void fields;
    return read(() => leadView(findLead(leadId)));
  },

  dismissAiSuggestion: (leadId: string, analysisId: string): Promise<void> => {
    void leadId;
    void analysisId;
    return write(() => undefined);
  },

  templates: (): Promise<Template[]> => read(() => copy(seed.templates)),
};
