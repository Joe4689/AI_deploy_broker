import type { KeyValueStorage } from '../../mocks/db';
import type { Lang, UserSettings } from '../../types';

const PREFS_KEY = 'brokeriq.preferences.v1';

let storage: KeyValueStorage | null = null;
let fallbackLang: Lang = 'en';
let cache: UserSettings | null = null;

function defaults(language: Lang): UserSettings {
  return {
    language,
    numerals: { en: 'latn', ar: 'arab' },
    priceStyle: { en: 'short', ar: 'words' },
    theme: 'light',
    addressAs: 'male',
    notifications: { hotLead: true, newLead: true, visitReminders: true, quietHours: false },
  };
}

export function configureLivePreferences(adapter: KeyValueStorage, language: Lang): void {
  storage = adapter;
  fallbackLang = language;
  cache = null;
}

export function readPreferences(): UserSettings {
  if (cache) return structuredClone(cache);
  try {
    const raw = storage?.get(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserSettings>;
      const base = defaults(parsed.language ?? fallbackLang);
      cache = {
        ...base,
        ...parsed,
        numerals: { ...base.numerals, ...parsed.numerals },
        priceStyle: { ...base.priceStyle, ...parsed.priceStyle },
        notifications: { ...base.notifications, ...parsed.notifications },
      };
      return structuredClone(cache);
    }
  } catch {
    // ignore corrupt storage
  }
  cache = defaults(fallbackLang);
  return structuredClone(cache);
}

export type PreferencesPatch = Partial<Omit<UserSettings, 'notifications' | 'numerals' | 'priceStyle'>> & {
  notifications?: Partial<UserSettings['notifications']>;
  numerals?: Partial<UserSettings['numerals']>;
  priceStyle?: Partial<UserSettings['priceStyle']>;
};

export function writePreferences(patch: PreferencesPatch): UserSettings {
  const current = readPreferences();
  const next: UserSettings = {
    ...current,
    ...patch,
    notifications: { ...current.notifications, ...patch.notifications },
    numerals: { ...current.numerals, ...patch.numerals },
    priceStyle: { ...current.priceStyle, ...patch.priceStyle },
  };
  cache = next;
  try {
    storage?.set(PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage failures
  }
  return structuredClone(next);
}
