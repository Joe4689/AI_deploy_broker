import {
  configureLivePreferences,
  configureStorage,
  isMockApi,
  MOCK_MODES,
  resetDb,
  session,
  setMockMode,
  setViewRole,
  type KeyValueStorage,
  type MockMode,
  type ViewRole,
} from '@/core/api';
import { enableRealClock } from '@/core/logic/clock';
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

/** sessionStorage adapter for tab-scoped auth refresh token. */
export const webSessionStorage: KeyValueStorage = {
  get: (key) => {
    try {
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key, value) => {
    try {
      window.sessionStorage.setItem(key, value);
    } catch {
      // ignore
    }
  },
  remove: (key) => {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // ignore
    }
  },
};

const MOCK_KEY = 'brokeriq.mock';
const ROLE_KEY = 'brokeriq.viewRole';

function readSession(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Dev switch: see a team page the way a broker would (permission state). */
export function persistViewRole(role: ViewRole): void {
  setViewRole(role);
  try {
    window.sessionStorage.setItem(ROLE_KEY, role);
  } catch {
    // ignore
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

/** Runs once before React renders: storage, live clock/session, or mock switches. */
export function bootstrap(): void {
  const params = new URLSearchParams(window.location.search);
  const guess: Lang = navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  configureStorage(webStorage, guess);
  configureLivePreferences(webStorage, guess);
  session.configureStorage(webSessionStorage);

  if (!isMockApi) {
    enableRealClock();
    return;
  }

  if (params.get('reset') === '1') resetDb();
  const fromUrl = params.get('mock');
  const mode = (fromUrl ?? readSession(MOCK_KEY) ?? 'normal') as MockMode;
  persistMockMode(MOCK_MODES.includes(mode) ? mode : 'normal');
  const role = params.get('role') ?? readSession(ROLE_KEY);
  persistViewRole(role === 'broker' ? 'broker' : 'team_leader');
}
