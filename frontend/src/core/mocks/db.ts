import type { AgendaItem, AgendaSuggestion, CallLog, CorrectionPayload, Lang, Lead, Message, Notification, UserSettings, Visit } from '../types';
import * as seed from './seed';

/** Everything the demo "server" stores. */
export interface MockDb {
  version: number;
  leads: Lead[];
  messages: Message[];
  reactions: seed.StoredReaction[];
  sentUnits: { leadId: string; unitId: string; at: string }[];
  calls: CallLog[];
  visits: Visit[];
  agenda: AgendaItem[];
  suggestions: AgendaSuggestion[];
  notifications: Notification[];
  corrections: (CorrectionPayload & { at: string })[];
  settings: UserSettings;
}

/** Key-value storage the host provides (localStorage on web, AsyncStorage on native). */
export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

const STORAGE_KEY = 'brokeriq.demo.v3';
const VERSION = 3;

let storage: KeyValueStorage | null = null;
let cache: MockDb | null = null;
let initialLanguage: Lang = 'en';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function fresh(): MockDb {
  const sentUnits = seed.messages
    .filter((m) => m.kind === 'property' && m.property)
    .map((m) => ({ leadId: m.leadId, unitId: m.property?.unitId ?? '', at: m.sentAt }));
  return {
    version: VERSION,
    leads: clone(seed.leads),
    messages: clone(seed.messages),
    reactions: clone(seed.reactions),
    sentUnits,
    calls: clone(seed.calls),
    visits: clone(seed.visits),
    agenda: clone(seed.agenda),
    suggestions: clone(seed.agendaSuggestions),
    notifications: clone(seed.notifications),
    corrections: [],
    settings: seed.defaultSettings(initialLanguage),
  };
}

function save(db: MockDb): void {
  try {
    storage?.set(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Storage can be full or blocked. The demo keeps working in memory.
  }
}

export function configureStorage(adapter: KeyValueStorage, language: Lang): void {
  storage = adapter;
  initialLanguage = language;
  cache = null;
}

export function getDb(): MockDb {
  if (cache) return cache;
  let stored: MockDb | null = null;
  try {
    const raw = storage?.get(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as MockDb) : null;
    stored = parsed && parsed.version === VERSION ? parsed : null;
  } catch {
    stored = null;
  }
  cache = stored ?? fresh();
  save(cache);
  return cache;
}

export function updateDb<T>(change: (db: MockDb) => T): T {
  const db = getDb();
  const result = change(db);
  save(db);
  return result;
}

export function resetDb(): void {
  try {
    storage?.remove(STORAGE_KEY);
  } catch {
    // ignore
  }
  cache = null;
}
