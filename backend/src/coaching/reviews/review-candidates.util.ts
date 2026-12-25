import { activeMinutesBetween } from '../../team/rotation/active-minutes.util';

export const SLOW_FIRST_REPLY_ACTIVE_MIN = 60;
export const REVIEW_CANDIDATE_REPLY_DAYS = 14;
export const REVIEW_CANDIDATE_WON_DAYS = 30;
export const MAX_REVIEW_CANDIDATES = 20;

export interface ReviewCandidateReplyInput {
  assignedAt: Date;
  firstOutboundAt: Date | null;
  now: Date;
}

/**
 * Returns 'SLOW_FIRST_REPLY' when more than 60 active Cairo minutes elapsed between
 * lead assignment and the broker's first outbound activity (or now if none yet).
 */
export function reviewCandidateReason(
  input: ReviewCandidateReplyInput,
): 'SLOW_FIRST_REPLY' | null {
  const end = input.firstOutboundAt ?? input.now;
  if (end.getTime() < input.assignedAt.getTime()) {
    return null;
  }
  const activeMinutes = activeMinutesBetween(input.assignedAt, end);
  return activeMinutes > SLOW_FIRST_REPLY_ACTIVE_MIN
    ? 'SLOW_FIRST_REPLY'
    : null;
}

/**
 * Extracts a single-line first sentence (split on '. ', max 200 chars) for 1:1 agenda carry-over.
 */
export function extractFirstSentence(
  message: string,
  maxLength = 200,
): string {
  const normalized = message.replace(/\s+/g, ' ').trim();
  const firstSentence = normalized.split('. ')[0].trim();
  const candidate = firstSentence.length > 0 ? firstSentence : normalized;
  return candidate.slice(0, maxLength).trim();
}
