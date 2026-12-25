/**
 * Picks the next eligible agent in round-robin order after cursorId, wrapping around
 * and skipping excludeId. Falls back to index 0 when cursorId is null or unknown.
 * Returns null if no eligible agent exists.
 */
export function pickNextAgent(
  agents: readonly { id: string }[],
  cursorId: string | null,
  excludeId: string,
): string | null {
  if (agents.length === 0) {
    return null;
  }

  const cursorIndex = cursorId
    ? agents.findIndex((agent) => agent.id === cursorId)
    : -1;
  const startIndex = cursorIndex >= 0 ? (cursorIndex + 1) % agents.length : 0;

  for (let offset = 0; offset < agents.length; offset++) {
    const candidate = agents[(startIndex + offset) % agents.length];
    if (candidate.id !== excludeId) {
      return candidate.id;
    }
  }

  return null;
}
