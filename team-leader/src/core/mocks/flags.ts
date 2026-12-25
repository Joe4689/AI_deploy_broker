/**
 * Forced mock states so every UI state can be demonstrated (`?mock=error` and friends).
 * - error: reads fail (writes still work, so retry flows can be tested)
 * - empty: lists come back empty
 * - ai-off: every AI field is `unavailable`; the app must keep working
 * - slow: 2–3 s latency to see loading skeletons
 * - offline: pretend the device lost its connection (team numbers go stale, reassign is off)
 */

/** Who is looking: team leader (default) or a broker opening a team page (permission state). */
export type ViewRole = 'team_leader' | 'broker';
let viewRole: ViewRole = 'team_leader';
export const setViewRole = (role: ViewRole) => {
  viewRole = role;
};
export const getViewRole = () => viewRole;
export type MockMode = 'normal' | 'error' | 'empty' | 'ai-off' | 'slow' | 'offline';
export const MOCK_MODES: MockMode[] = ['normal', 'error', 'empty', 'ai-off', 'slow', 'offline'];

let mode: MockMode = 'normal';
let latencyEnabled = true;

export function setMockMode(next: MockMode): void {
  mode = next;
}

export function getMockMode(): MockMode {
  return mode;
}

/** Tests turn latency off. */
export function setLatency(enabled: boolean): void {
  latencyEnabled = enabled;
}

export class MockApiError extends Error {
  constructor(message = 'Network error (forced by ?mock=error)') {
    super(message);
    this.name = 'MockApiError';
  }
}

const wait = (msValue: number) => new Promise<void>((resolve) => setTimeout(resolve, msValue));

function latency(): number {
  if (!latencyEnabled) return 0;
  if (mode === 'slow') return 2000 + Math.random() * 1000;
  return 200 + Math.random() * 400;
}

/** Wraps a read: adds latency, fails in error mode, returns `empty` in empty mode. */
export async function read<T>(produce: () => T, empty?: () => T): Promise<T> {
  await wait(latency());
  if (mode === 'error') throw new MockApiError();
  if (mode === 'empty' && empty) return empty();
  return produce();
}

/** Wraps a write: adds latency. Writes succeed in every mode. */
export async function write<T>(produce: () => T): Promise<T> {
  await wait(latency());
  return produce();
}

export const aiOff = () => mode === 'ai-off';
