import type { KeyValueStorage } from '../../mocks/db';
import { setViewRole } from '../../mocks/flags';
import type { CurrentUser } from '../../types';
import { createHttpClient, type HttpClient } from './http';
import { mapUser, type BackendProfileResponse, type BackendUserResponse } from './mappers';

const REFRESH_TOKEN_KEY = 'brokeriq.refreshToken';

interface LoginResponseDto {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: BackendUserResponse;
}

interface RefreshResponseDto {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    get: (k) => map.get(k) ?? null,
    set: (k, v) => {
      map.set(k, v);
    },
    remove: (k) => {
      map.delete(k);
    },
  };
}

export interface SessionDependencies {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
}

export function createSession(deps: SessionDependencies = {}) {
  let storage: KeyValueStorage = memoryStorage();
  let accessToken: string | null = null;
  let currentUser: CurrentUser | null = null;
  let refreshPromise: Promise<boolean> | null = null;
  const listeners = new Set<() => void>();

  const notify = () => {
    listeners.forEach((fn) => fn());
  };

  const clear = (emit = true) => {
    accessToken = null;
    currentUser = null;
    try {
      storage.remove(REFRESH_TOKEN_KEY);
    } catch {
      // ignore
    }
    if (emit) notify();
  };

  const client: HttpClient = createHttpClient({
    baseUrl: deps.baseUrl,
    fetchImpl: deps.fetchImpl,
    getAccessToken: () => accessToken,
    onUnauthorized: () => refresh(),
    onSessionExpired: () => clear(true),
  });

  async function refresh(): Promise<boolean> {
    if (refreshPromise) return refreshPromise;
    const token = storage.get(REFRESH_TOKEN_KEY);
    if (!token) {
      clear(false);
      return false;
    }
    refreshPromise = (async () => {
      try {
        const res = await client.post<RefreshResponseDto>('/auth/refresh', { refreshToken: token }, { skipAuth: true, retryOn401: false });
        accessToken = res.accessToken;
        storage.set(REFRESH_TOKEN_KEY, res.refreshToken);
        return true;
      } catch {
        clear(true);
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  }

  async function loadMe(): Promise<CurrentUser> {
    const me = await client.get<BackendUserResponse>('/auth/me');
    let profile: BackendProfileResponse | null = null;
    try {
      profile = await client.get<BackendProfileResponse>('/me/profile');
    } catch {
      profile = null;
    }
    const mapped = mapUser(me, profile?.team?.name ?? null);
    currentUser = mapped;
    setViewRole(mapped.role);
    return mapped;
  }

  async function login(email: string, password: string): Promise<CurrentUser> {
    const res = await client.post<LoginResponseDto>('/auth/login', { email, password }, { skipAuth: true, retryOn401: false });
    accessToken = res.accessToken;
    storage.set(REFRESH_TOKEN_KEY, res.refreshToken);
    try {
      const user = await loadMe();
      notify();
      return user;
    } catch (error) {
      clear(false);
      throw error;
    }
  }

  async function restore(): Promise<CurrentUser | null> {
    const token = storage.get(REFRESH_TOKEN_KEY);
    if (!token) return null;
    const ok = await refresh();
    if (!ok) return null;
    try {
      const user = await loadMe();
      notify();
      return user;
    } catch {
      clear(true);
      return null;
    }
  }

  async function logout(): Promise<void> {
    const token = storage.get(REFRESH_TOKEN_KEY);
    if (accessToken) {
      await client.post<unknown>('/auth/logout', token ? { refreshToken: token } : {}, { retryOn401: false }).catch(() => undefined);
    }
    clear(true);
  }

  function configureStorage(adapter: KeyValueStorage): void {
    storage = adapter;
  }

  return {
    http: client,
    configureStorage,
    login,
    restore,
    refresh,
    logout,
    loadMe,
    getAccessToken: () => accessToken,
    getUser: (): CurrentUser | null => (currentUser ? structuredClone(currentUser) : null),
    isAuthenticated: () => Boolean(accessToken && currentUser),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const session = createSession();
export const liveHttp = session.http;
