import { useCallback, useEffect, useSyncExternalStore } from 'react';

/**
 * Tiny data hook over the Promise-based API (no library). Each key is cached; mounting with a
 * cached key shows the cached data at once and refreshes it in the background.
 * Writes call `invalidate(prefix)` so every screen showing that data updates.
 */

interface Entry<T> {
  data: T | undefined;
  error: Error | null;
  loading: boolean;
  promise: Promise<void> | null;
  fetcher: () => Promise<T>;
  listeners: Set<() => void>;
  version: number;
}

const cache = new Map<string, Entry<unknown>>();

function emit(entry: Entry<unknown>) {
  entry.version += 1;
  entry.listeners.forEach((l) => l());
}

function load(key: string): Promise<void> {
  const entry = cache.get(key);
  if (!entry) return Promise.resolve();
  entry.loading = true;
  entry.error = null;
  emit(entry);
  const promise = entry
    .fetcher()
    .then((data) => {
      entry.data = data;
      entry.error = null;
    })
    .catch((error: unknown) => {
      entry.error = error instanceof Error ? error : new Error(String(error));
    })
    .finally(() => {
      entry.loading = false;
      entry.promise = null;
      emit(entry);
    });
  entry.promise = promise;
  return promise;
}

/** Refetches every mounted resource whose key starts with one of the prefixes. */
export function invalidate(...prefixes: string[]): void {
  for (const [key, entry] of cache) {
    if (prefixes.length === 0 || prefixes.some((p) => key === p || key.startsWith(`${p}:`) || key.startsWith(p))) {
      if (entry.listeners.size > 0) void load(key);
      else cache.delete(key);
    }
  }
}

/** Clears all cached resources (used when signing out or switching users). */
export function clearCache(): void {
  cache.clear();
}

/** Optimistically replaces cached data (e.g. to animate a card away before the server answers). */
export function mutateCache<T>(key: string, update: (current: T | undefined) => T): void {
  const entry = cache.get(key) as Entry<T> | undefined;
  if (!entry) return;
  entry.data = update(entry.data);
  emit(entry as Entry<unknown>);
}

/** Puts news from the server into cached data. `update` can run twice, so the second time must change nothing. */
export function patchCache<T>(key: string, update: (current: T) => T): void {
  const entry = cache.get(key) as Entry<T> | undefined;
  if (!entry) return;
  const apply = () => {
    if (entry.data === undefined) return;
    entry.data = update(entry.data);
    emit(entry as Entry<unknown>);
  };
  apply();
  // An answer that is on its way can be older than the news
  void entry.promise?.then(apply);
}

export interface Resource<T> {
  data: T | undefined;
  error: Error | null;
  /** True only while there is no data yet (first load). */
  loading: boolean;
  refreshing: boolean;
  reload: () => void;
}

export function useResource<T>(key: string | null, fetcher: () => Promise<T>): Resource<T> {
  if (key && !cache.has(key)) {
    cache.set(key, { data: undefined, error: null, loading: true, promise: null, fetcher, listeners: new Set(), version: 0 });
  }

  const subscribe = useCallback(
    (listener: () => void) => {
      if (!key) return () => undefined;
      const entry = cache.get(key);
      if (!entry) return () => undefined;
      entry.listeners.add(listener);
      return () => {
        entry.listeners.delete(listener);
      };
    },
    [key],
  );
  const getVersion = useCallback(() => (key ? (cache.get(key)?.version ?? 0) : 0), [key]);
  useSyncExternalStore(subscribe, getVersion, getVersion);

  // Keep the latest fetcher (it may close over new arguments) without re-subscribing.
  useEffect(() => {
    const entry = key ? cache.get(key) : undefined;
    if (entry) entry.fetcher = fetcher;
  });

  useEffect(() => {
    if (!key) return;
    const entry = cache.get(key);
    if (entry && !entry.promise) void load(key);
  }, [key]);

  const entry = key ? (cache.get(key) as Entry<T> | undefined) : undefined;
  const reload = useCallback(() => {
    if (key) void load(key);
  }, [key]);

  return {
    data: entry?.data,
    error: entry?.data === undefined ? (entry?.error ?? null) : null,
    loading: Boolean(key) && entry?.data === undefined && !entry?.error,
    refreshing: Boolean(entry?.loading && entry.data !== undefined),
    reload,
  };
}
