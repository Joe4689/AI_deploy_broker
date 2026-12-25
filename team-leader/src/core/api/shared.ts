import { aiOff } from '../mocks/flags';
import { getDb } from '../mocks/db';
import { user } from '../mocks/seed';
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

export class DuplicatePhoneError extends Error {
  readonly existing: Lead;
  constructor(existing: Lead) {
    super('Phone already exists');
    this.name = 'DuplicatePhoneError';
    this.existing = existing;
  }
}

export class SplitMismatchError extends Error {
  readonly total: number;
  readonly target: number;
  constructor(total: number, target: number) {
    super(`Target split is ${total} of ${target}`);
    this.name = 'SplitMismatchError';
    this.total = total;
    this.target = target;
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

/** "My work": open leads assigned to the signed-in user. */
export const activeLeads = () => getDb().leads.filter((l) => l.outcome === 'open' && l.assignedTo === user.id);

/** Every open lead on the team, including the unassigned pool (assignedTo === ''). */
export const teamOpenLeads = () => getDb().leads.filter((l) => l.outcome === 'open');
