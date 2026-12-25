import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, configureStorage, resetDb, setViewRole } from '@/core/api';
import { createFormatter, defaultPrefs } from '@/core/format';
import { setNow } from '@/core/logic/clock';
import type { AiCosts } from '@/core/types';
import { App } from '../app/App';
import { webStorage } from '../app/bootstrap';
import { clearCache } from '../hooks/useResource';
import { initI18n } from '../i18n/i18n';

const cost = (costUsd: number, calls: number, callsWithoutCost = 0) => ({ costUsd, calls, callsWithoutCost });
const COSTS: AiCosts = {
  total: cost(0.0123, 60, 2),
  models: [
    { model: 'openai/gpt-6-luna', ...cost(0.01, 30, 2) },
    { model: 'typesafe/jev-1.16', ...cost(0.0023, 30) },
  ],
  days: [
    { date: '2026-10-30', ...cost(0.002, 10) },
    { date: '2026-11-28', ...cost(0.004, 20) },
    { date: '2026-11-29', ...cost(0.0063, 30, 2) },
  ],
};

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
  setNow(new Date(2026, 10, 29, 11, 0));
  setViewRole('team_leader');
  initI18n('en');
  clearCache();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('AI costs', () => {
  it('shows the cost of a period, in total, per day and per model', async () => {
    const get = vi.spyOn(api.costs, 'get').mockResolvedValue(COSTS);
    open('/team/costs');
    expect(await screen.findByText('$0.0123')).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith('2026-10-31', '2026-11-29');
    expect(screen.getByText('Calls to the models: 60')).toBeInTheDocument();
    expect(screen.getByText(/did not report a cost.*: 2\./)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'By model: GPT (details) $0.01 · Jev (intents) $0.0023' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /^By day: 30 Oct \$0.002 · 28 Nov/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Today' }));
    await waitFor(() => expect(get).toHaveBeenLastCalledWith('2026-11-29', '2026-11-29'));
    fireEvent.click(screen.getByRole('radio', { name: 'Last 7 days' }));
    await waitFor(() => expect(get).toHaveBeenLastCalledWith('2026-11-23', '2026-11-29'));
  });

  it('takes any dates in the right order, and adds up months in a long period', async () => {
    const get = vi.spyOn(api.costs, 'get').mockResolvedValue(COSTS);
    open('/team/costs');
    fireEvent.click(await screen.findByRole('radio', { name: 'Choose dates' }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-10-01' } });
    await waitFor(() => expect(get).toHaveBeenLastCalledWith('2026-10-01', '2026-11-29'));
    const chart = await screen.findByRole('region', { name: 'By month' });
    fireEvent.click(within(chart).getByRole('button', { name: 'View as table' }));
    expect(within(chart).getByRole('row', { name: 'November 2026 $0.0103 50' })).toBeInTheDocument();

    get.mockClear();
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-09-01' } });
    expect(await screen.findByText('The first day must come before the last day')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('says so when nothing was paid', async () => {
    vi.spyOn(api.costs, 'get').mockResolvedValue({ total: cost(0, 0), models: [], days: [] });
    open('/team/costs');
    expect(await screen.findByText('No paid calls in this period')).toBeInTheDocument();
  });

  it('is closed to brokers', async () => {
    setViewRole('broker');
    const get = vi.spyOn(api.costs, 'get');
    open('/team/costs');
    expect(await screen.findByText('This page is for team leaders')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    [0, '$0.00', '٠٫٠٠ دولار'],
    [0.00018, '$0.0002', '٠٫٠٠٠٢ دولار'],
    [0.00001, 'under $0.0001', 'أقل من ٠٫٠٠٠١ دولار'],
    [12.345, '$12.35', '١٢٫٣٥ دولار'],
  ])('writes %s dollars', (amount, en, ar) => {
    expect(createFormatter(defaultPrefs('en')).usd(amount)).toBe(en);
    expect(createFormatter(defaultPrefs('ar')).usd(amount)).toBe(ar);
  });
});
