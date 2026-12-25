import { now, nowIso } from '../logic/clock';
import { ms } from '../logic/dates';
import { replyWindow } from '../logic/replyWindow';
import { getDb, updateDb } from '../mocks/db';
import { read, write } from '../mocks/flags';
import * as seed from '../mocks/seed';
import type { ConversationSummary, Message, Template } from '../types';
import { NotFoundError, ReplyWindowClosedError, activeLeads, copy, findLead, messageView } from './shared';

export type OutgoingMessage = { kind: 'text'; body: string } | { kind: 'template'; templateId: string; body: string };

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
          rows.push({
            leadId,
            last: messageView(last),
            unread: list.filter((m) => m.direction === 'in' && !m.read).length,
            transcribing: last.kind === 'voice' && last.transcript?.status === 'pending',
          });
        }
        return rows.sort((a, b) => ms(b.last.sentAt) - ms(a.last.sentAt));
      },
      () => [],
    ),

  list: (leadId: string): Promise<Message[]> =>
    read(
      () =>
        getDb()
          .messages.filter((m) => m.leadId === leadId)
          .sort(byTime)
          .map(messageView),
      () => [],
    ),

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

  templates: (): Promise<Template[]> => read(() => copy(seed.templates)),
};
