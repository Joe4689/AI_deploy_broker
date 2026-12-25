import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, configureStorage, resetDb, setViewRole } from '@/core/api';
import { App } from '../app/App';
import { webStorage } from '../app/bootstrap';
import { initI18n } from '../i18n/i18n';

describe('app', () => {
  afterEach(cleanup);
  beforeEach(() => {
    window.localStorage.clear();
    configureStorage(webStorage, 'en');
    resetDb();
    setViewRole('team_leader');
  });

  it('renders Today with the canonical data', async () => {
    initI18n('en');
    render(<App />);
    expect(await screen.findByRole('heading', { name: /Good morning, Tarek/ })).toBeInTheDocument();
    expect(await screen.findByText('calls waiting for you today')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('Hazem Fouad').length).toBeGreaterThan(0));
  });

  it('switches the whole document to right-to-left in Arabic', async () => {
    api.settings.updateSync({ language: 'ar' });
    initI18n('ar');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'صباح الخير يا طارق' })).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.dir).toBe('rtl'));
    expect(document.documentElement.lang).toBe('ar-EG');
  });

  it('shows Team today with the team numbers and attention list', async () => {
    initI18n('en');
    render(<App />);
    fireEvent.click((await screen.findAllByRole('link', { name: 'Team today' }))[0] as HTMLElement);
    expect(await screen.findByText('hot leads waiting on your team')).toBeInTheDocument();
    expect(await screen.findByText(/Sherine Lotfy is hot and has had no reply/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Nudge Nada' })).toBeInTheDocument();
  });

  it('tells a broker that team pages are for team leaders', async () => {
    initI18n('en');
    setViewRole('broker');
    render(<App />);
    fireEvent.click((await screen.findAllByRole('link', { name: 'Targets' }))[0] as HTMLElement);
    expect(await screen.findByRole('heading', { name: 'This page is for team leaders' })).toBeInTheDocument();
  });
});
