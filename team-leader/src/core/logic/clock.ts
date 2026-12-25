import { toIso } from './dates';

/**
 * The demo runs on a fixed day: Sunday 29 November 2026, starting 11:19 AM, then moving forward
 * in real time. With the real backend, call `useRealClock()` once at startup.
 */
const DEMO_START = new Date(2026, 10, 29, 11, 19, 0).getTime();
const loadedAt = Date.now();

let offset = DEMO_START - loadedAt;

export function now(): Date {
  return new Date(Date.now() + offset);
}

export function nowIso(): string {
  return toIso(now());
}

export function useRealClock(): void {
  offset = 0;
}

export const enableRealClock = useRealClock;

/** For tests: pin the clock to an exact moment. */
export function setNow(date: Date): void {
  offset = date.getTime() - Date.now();
}
