import { HOUR, ms } from './dates';

/** WhatsApp lets businesses send free text for 24 hours after the customer's last message. */
export const REPLY_WINDOW_MS = 24 * HOUR;

export type ReplyWindow =
  | { open: true; remainingMs: number; closesAt: number }
  | { open: false; closedAgoMs: number | null };

export function replyWindow(lastInboundAt: string | null, now: Date): ReplyWindow {
  if (!lastInboundAt) return { open: false, closedAgoMs: null };
  const closesAt = ms(lastInboundAt) + REPLY_WINDOW_MS;
  const diff = closesAt - now.getTime();
  return diff > 0 ? { open: true, remainingMs: diff, closesAt } : { open: false, closedAgoMs: -diff };
}
