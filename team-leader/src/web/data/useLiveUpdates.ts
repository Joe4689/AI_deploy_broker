import { useEffect } from 'react';
import { api } from '@/core/api';
import { toSummary } from '@/core/api/messages';
import { ms } from '@/core/logic/dates';
import type { ConversationSummary, Message, WhatsAppStatus } from '@/core/types';
import { invalidate, patchCache } from '../hooks/useResource';
import { keys } from './hooks';

/** Many messages at once, for example after a lost connection, refresh the lists once and not each time. */
const REFRESH_EVERY_MS = 2_000;

export function addMessage(list: Message[], message: Message): Message[] {
  if (list.some(({ id }) => id === message.id)) {
    // The event has no reading, so a reading that is already here stays
    return list.map((old) => (old.id === message.id ? { ...message, intents: old.intents } : old));
  }
  return [...list, message].sort((a, b) => ms(a.sentAt) - ms(b.sentAt));
}

export function addToInbox(rows: ConversationSummary[], message: Message): ConversationSummary[] {
  const old = rows.find(({ leadId }) => leadId === message.leadId);
  if (old && ms(old.last.sentAt) > ms(message.sentAt)) return rows;
  return [...rows.filter((row) => row !== old), toSummary(message)].sort((a, b) => ms(b.last.sentAt) - ms(a.last.sentAt));
}

function createRefresher() {
  const waiting = new Set<string>();
  let timer: number | null = null;
  const flush = () => {
    timer = null;
    if (waiting.size === 0) return;
    invalidate(...waiting);
    waiting.clear();
    timer = window.setTimeout(flush, REFRESH_EVERY_MS);
  };
  return {
    refresh: (...prefixes: string[]) => {
      prefixes.forEach((prefix) => waiting.add(prefix));
      // The first news shows at once
      if (timer === null) flush();
    },
    stop: () => {
      if (timer !== null) window.clearTimeout(timer);
    },
  };
}

/** Shows new WhatsApp messages, readings and scores on every page the moment the server has them. */
export function useLiveUpdates(): void {
  useEffect(() => {
    const { refresh, stop } = createRefresher();
    const lists = [keys.leads, 'metrics', 'team'];
    const stopListening = api.whatsapp.listen({
      onOpen: () => refresh('messages', 'whatsapp'),
      onMessage: (message) => {
        patchCache<Message[]>(keys.messages(message.leadId), (list) => addMessage(list, message));
        patchCache<ConversationSummary[]>(keys.inbox, (rows) => addToInbox(rows, message));
        refresh(keys.lead(message.leadId), ...lists);
      },
      onLead: (leadId) => refresh(keys.lead(leadId), keys.messages(leadId), keys.aiSuggestions(leadId), ...lists),
      onWhatsApp: (status) => patchCache<WhatsAppStatus>(keys.whatsapp, () => status),
      onSenders: () => refresh(keys.whatsappSenders),
    });
    return () => {
      stopListening();
      stop();
    };
  }, []);
}
