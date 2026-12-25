import { configureStorage, resetDb, setMockMode, MOCK_MODES, type KeyValueStorage, type MockMode } from '@/core/api';
import type { Lang } from '@/core/types';

/** localStorage, wrapped so private mode or a full disk never breaks the app. */
export const webStorage: KeyValueStorage = {
  get: (key) => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key, value) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignore
    }
  },
  remove: (key) => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
  },
};

const MOCK_KEY = 'brokeriq.mock';

function readSession(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function persistMockMode(mode: MockMode): void {
  setMockMode(mode);
  try {
    window.sessionStorage.setItem(MOCK_KEY, mode);
  } catch {
    // ignore
  }
}

/** Runs once before React renders: storage, `?reset=1`, `?mock=…`. */
export function bootstrap(): void {
  const params = new URLSearchParams(window.location.search);
  const guess: Lang = navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  configureStorage(webStorage, guess);
  if (params.get('reset') === '1') resetDb();
  const fromUrl = params.get('mock');
  const mode = (fromUrl ?? readSession(MOCK_KEY) ?? 'normal') as MockMode;
  persistMockMode(MOCK_MODES.includes(mode) ? mode : 'normal');
}
