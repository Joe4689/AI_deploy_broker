import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, configureStorage, resetDb, RulesChangedError, setViewRole } from '@/core/api';
import { nowIso } from '@/core/logic/clock';
import type { ScoringRun } from '@/core/types';
import { App } from '../app/App';
import { webStorage } from '../app/bootstrap';
import { clearCache } from '../hooks/useResource';
import { initI18n } from '../i18n/i18n';

const run = (patch: Partial<ScoringRun> = {}): ScoringRun => ({
  id: 'run-1',
  status: 'completed',
  usedWordList: false,
  messages: { total: 0, read: 0, failed: 0, waiting: 0 },
  leads: { total: 6, scored: 6, notUpdated: 0 },
  error: null,
  startedAt: nowIso(),
  finishedAt: nowIso(),
  ...patch,
});

const running = (patch: Partial<ScoringRun> = {}) => run({ status: 'running', finishedAt: null, leads: { total: 6, scored: 0, notUpdated: 0 }, ...patch });

function open(path: string) {
  render(<App />);
  act(() => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
}

beforeEach(() => {
  window.localStorage.clear();
  configureStorage(webStorage, 'en');
  resetDb();
  setViewRole('team_leader');
  initI18n('en');
  clearCache();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Score leads', () => {
  it('shows the progress of a run, then its result', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 100 });
    vi.spyOn(api.scoring, 'latest').mockResolvedValue(null);
    vi.spyOn(api.scoring, 'start').mockResolvedValue({ run: running({ messages: { total: 18, read: 3, failed: 0, waiting: 0 } }), alreadyRunning: false });
    const get = vi
      .spyOn(api.scoring, 'get')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(running({ messages: { total: 18, read: 18, failed: 0, waiting: 0 }, leads: { total: 6, scored: 4, notUpdated: 0 } }))
      .mockResolvedValue(run({ messages: { total: 18, read: 18, failed: 0, waiting: 0 } }));
    open('/leads');
    expect(await screen.findByText(/Leads are not scored yet/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Score leads' }));
    expect(await screen.findByText('Reading new messages: 3 of 18')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scoring leads' })).toBeDisabled();
    // The first poll fails, and the next one still comes
    await vi.advanceTimersByTimeAsync(4100);
    expect(await screen.findByText('Scoring leads: 4 of 6')).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(2100);
    expect(await screen.findByText('Last scored just now · leads: 6 · new messages read: 18')).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(3);
  });

  it.each<[string, Partial<ScoringRun>, RegExp]>([
    ['stopped', { status: 'failed', error: 'interrupted' }, /stopped before the end/],
    ['no credit', { error: 'provider_out_of_credit' }, /out of credit/],
    ['a rejected key', { error: 'provider_key_rejected' }, /needs attention.*provider_key_rejected/],
    ['a model that is down', { error: 'provider_down', messages: { total: 5, read: 3, failed: 2, waiting: 0 } }, /Messages not read: 2/],
    ['unreadable messages', { messages: { total: 5, read: 4, failed: 1, waiting: 0 } }, /could not read: 1/],
    ['more messages than one run reads', { messages: { total: 200, read: 200, failed: 0, waiting: 30 } }, /still waiting: 30/],
    ['the word list', { usedWordList: true }, /simple word list/],
  ])('explains a run with %s', async (_name, patch, text) => {
    vi.spyOn(api.scoring, 'latest').mockResolvedValue(run(patch));
    open('/team/leads');
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it.each([
    ['AI_NOT_CONFIGURED', 503, 'The AI service is not set up, so leads cannot be scored'],
    ['TOO_MANY_REQUESTS', 429, 'Too many presses. Wait a minute and try again.'],
    ['INTERNAL', 500, 'Scoring could not start. Try again.'],
  ])('says why a run did not start: %s', async (code, status, message) => {
    vi.spyOn(api.scoring, 'latest').mockResolvedValue(null);
    vi.spyOn(api.scoring, 'start').mockRejectedValue(new ApiError(status, 'failed', code));
    open('/leads');
    fireEvent.click(await screen.findByRole('button', { name: 'Score leads' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe('Score points', () => {
  it('lets a team leader change the points and go back to the thesis points', async () => {
    const save = vi.spyOn(api.scoring, 'saveRules');
    open('/points');
    const input = await screen.findByRole('spinbutton', { name: 'Not interested' });
    const button = screen.getByRole('button', { name: 'Save points' });
    expect(input).toHaveValue(-30);
    expect(button).toBeDisabled();

    fireEvent.change(input, { target: { value: '-80' } });
    expect(screen.getByText(/-50.* to 50/)).toBeInTheDocument();
    expect(button).toBeDisabled();

    fireEvent.change(input, { target: { value: '-50' } });
    expect(screen.getByText(/Thesis: .*30/)).toBeInTheDocument();
    fireEvent.click(button);
    expect(await screen.findByText('Points saved')).toBeInTheDocument();
    const [basedOnVersion, points] = save.mock.calls[0] ?? [];
    expect(basedOnVersion).toBe(0);
    expect(points).toMatchObject({ intents: { not_interested: -50, viewing_request: 30 }, details: { budget: 10 }, detailsMax: 20, fastReply: 10 });
    expect(await screen.findByText(/version 1$/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Use the thesis points' }));
    expect(screen.getByRole('spinbutton', { name: 'Not interested' })).toHaveValue(-30);
  });

  it('reloads when someone else changed the points', async () => {
    vi.spyOn(api.scoring, 'saveRules').mockRejectedValue(new RulesChangedError());
    const rules = vi.spyOn(api.scoring, 'rules');
    open('/points');
    fireEvent.change(await screen.findByRole('spinbutton', { name: 'Not interested' }), { target: { value: '-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save points' }));
    expect(await screen.findByText(/Someone else changed the points/)).toBeInTheDocument();
    await waitFor(() => expect(rules).toHaveBeenCalledTimes(2));
  });

  it('shows a broker the points without editing', async () => {
    setViewRole('broker');
    open('/points');
    expect(await screen.findByText('Not interested')).toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save points' })).not.toBeInTheDocument();
  });
});
