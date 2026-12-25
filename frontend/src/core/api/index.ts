/**
 * The API boundary. UI code only talks to `api.*`; every function returns a Promise of typed data.
 * Today each module reads the mock database; swapping in the Node backend changes only this folder.
 */
import { agenda } from './agenda';
import { calls } from './calls';
import { copilot } from './copilot';
import { corrections } from './corrections';
import { leads } from './leads';
import { matches } from './matches';
import { messages } from './messages';
import { metrics } from './metrics';
import { settings } from './settings';
import { units } from './units';
import { visits } from './visits';

export const api = { leads, messages, calls, visits, matches, corrections, copilot, metrics, settings, agenda, units };
export type Api = typeof api;

export { DuplicatePhoneError } from './leads';
export type { NewLeadInput } from './leads';
export type { OutgoingMessage } from './messages';
export type { DraftReply } from './copilot';
export { NotFoundError, ReplyWindowClosedError } from './shared';
export { configureStorage, resetDb } from '../mocks/db';
export type { KeyValueStorage } from '../mocks/db';
export { setMockMode, getMockMode, setLatency, MOCK_MODES, MockApiError } from '../mocks/flags';
export type { MockMode } from '../mocks/flags';
