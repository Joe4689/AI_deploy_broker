import type { IntentCode } from '@/core/types';

/** What a tag counts as: an intent of the points table, nothing (null), or points of its own, as typed. */
export type Meaning = { intent: IntentCode | null } | { points: string };

export const isOwnPoints = (meaning: Meaning): meaning is { points: string } => 'points' in meaning;

export const isValidPoints = (text: string, limit: number) => /^[-+]?\d+$/.test(text.trim()) && Math.abs(Number(text)) <= limit;
