import type { AgendaItem, AgendaSuggestion, CallLog, CoachingNote, CopilotPattern, CorrectionPayload, Lang, Lead, Message, NoteTag, Notification, OneOnOne, TargetSplit, UserSettings, Visit } from '../types';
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
  noteTags: NoteTag[];
  corrections: (CorrectionPayload & { at: string })[];
  settings: UserSettings;
  /* Team leader */
  reviews: seed.CoachingReviewSeed[];
  patterns: CopilotPattern[];
  oneOnOnes: OneOnOne[];
  coachingNotes: CoachingNote[];
  targets: TargetSplit;
  distribution: { auto: number; manual: number; skippedBrokerIds: string[] };
  nudges: { brokerId: string; leadIds: string[]; at: string }[];
  audit: { at: string; action: string; leadIds: string[]; from: string | null; to: string | null; reason: string }[];
}

/** Key-value storage the host provides (localStorage on web, AsyncStorage on native). */
export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

const STORAGE_KEY = 'brokeriq.teamleader.v1';
const VERSION = 6;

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
    noteTags: clone(seed.noteTags),
    corrections: [],
    settings: seed.defaultSettings(initialLanguage),
    reviews: clone(seed.coachingReviews),
    patterns: clone(seed.copilotPatterns),
    oneOnOnes: clone(seed.oneOnOnes),
    coachingNotes: clone(seed.coachingNotes),
    targets: clone(seed.targetSplit),
    distribution: clone(seed.distributionToday),
    nudges: [],
    audit: [],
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
