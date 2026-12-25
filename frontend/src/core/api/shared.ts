import { aiOff } from '../mocks/flags';
import { getDb } from '../mocks/db';
import type { AIResult, Lead, Message } from '../types';

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = 'NotFoundError';
  }
}

export class ReplyWindowClosedError extends Error {
  constructor() {
    super('The WhatsApp reply window is closed. Send an approved template instead.');
    this.name = 'ReplyWindowClosedError';
  }
}

export const copy = <T>(value: T): T => structuredClone(value);

export function unavailable<T>(result: AIResult<T>): AIResult<T> {
  return { status: 'unavailable', value: null, modelVersion: result.modelVersion };
}

/** What the client sees of a lead: AI fields go `unavailable` when the ML service is down. */
export function leadView(lead: Lead): Lead {
  const view = copy(lead);
  if (aiOff()) view.score = unavailable(view.score);
  return view;
}

export function messageView(message: Message): Message {
  const view = copy(message);
  if (aiOff()) {
    if (view.intents && view.intents.status === 'pending') view.intents = unavailable(view.intents);
    if (view.transcript && view.transcript.status === 'pending') view.transcript = unavailable(view.transcript);
  }
  return view;
}

export function findLead(id: string): Lead {
  const lead = getDb().leads.find((l) => l.id === id);
  if (!lead) throw new NotFoundError(`Lead ${id}`);
  return lead;
}

export const activeLeads = () => getDb().leads.filter((l) => l.outcome === 'open');
