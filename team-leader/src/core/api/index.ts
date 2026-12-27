/**
 * The API boundary. UI code only talks to `api.*`; every function returns a Promise of typed data.
 * Picks live HTTP implementations unless VITE_API_MODE === 'mock'.
 */
import { agenda } from './agenda';
import { calls } from './calls';
import { copilot } from './copilot';
import { corrections } from './corrections';
import { leads } from './leads';
import { liveApi } from './live';
import { matches } from './matches';
import { messages } from './messages';
import { metrics } from './metrics';
import { noteTags } from './noteTags';
import { scoring } from './scoring';
import { settings } from './settings';
import { team } from './team';
import { units } from './units';
import { visits } from './visits';
import { whatsapp } from './whatsapp';

const mockApi = { leads, messages, calls, visits, matches, corrections, copilot, metrics, settings, scoring, noteTags, agenda, units, team, whatsapp };

export type Api = typeof mockApi;

export const isMockApi = import.meta.env.VITE_API_MODE === 'mock';
export const api: Api = isMockApi ? mockApi : liveApi;

export { ApiError } from './live/http';
export { toAreaKey } from './live/mappers';
export { configureLivePreferences } from './live/preferences';
export { session } from './live/session';
export { DuplicatePhoneError, NotFoundError, ReplyWindowClosedError, SplitMismatchError } from './shared';
export { RulesChangedError } from './scoring';
export { TagExistsError } from './noteTags';
export type { NewLeadInput } from './leads';
export type { AiSuggestionField, AiSuggestionItem, OutgoingMessage } from './messages';
export type { DraftReply } from './copilot';
export { configureStorage, resetDb } from '../mocks/db';
export type { KeyValueStorage } from '../mocks/db';
export { setMockMode, getMockMode, setLatency, MOCK_MODES, MockApiError, setViewRole, getViewRole } from '../mocks/flags';
export type { MockMode, ViewRole } from '../mocks/flags';
