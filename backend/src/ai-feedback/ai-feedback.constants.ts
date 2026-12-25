export const SNAKE_CASE_IDENTIFIER_REGEX = /^[a-z_]{1,40}$/;

export const MAX_SLOT_JSON_BYTES = 1024;
export const MAX_SUGGESTION_REASON_LENGTH = 200;

export const PROFILE_UPDATE_ACTIONS = ['wrong', 'undo'] as const;
export type ProfileUpdateAction = (typeof PROFILE_UPDATE_ACTIONS)[number];

export const SCORE_REASONS = [
  'too_high',
  'too_low',
  'wrong_next_step',
] as const;
export type ScoreReason = (typeof SCORE_REASONS)[number];

export const SUGGESTION_ACTIONS = ['done', 'snooze', 'skip'] as const;
export type SuggestionAction = (typeof SUGGESTION_ACTIONS)[number];

export const REACTION_TYPES = [
  'liked',
  'wrong_area',
  'wants_visit',
  'too_expensive',
] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];
