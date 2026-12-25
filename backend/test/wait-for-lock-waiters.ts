import { Pool } from 'pg';

/**
 * Waits until at least `count` backends are blocked on a lock, so a race test releases its
 * held lock only after every competing request is really queued behind it.
 */
export async function waitForLockWaiters(
  pool: Pool,
  count: number,
  timeoutMs = 10_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(DISTINCT pid)::int AS n FROM pg_locks WHERE NOT granted`,
    );
    if (rows[0].n >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${count} lock waiter(s)`);
}
