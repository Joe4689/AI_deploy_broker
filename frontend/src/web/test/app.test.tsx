import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, configureStorage, resetDb } from '@/core/api';
import { App } from '../app/App';
import { webStorage } from '../app/bootstrap';
import { initI18n } from '../i18n/i18n';

describe('app', () => {
  beforeEach(() => {
    window.localStorage.clear();
    configureStorage(webStorage, 'en');
    resetDb();
  });

  it('renders Today with the canonical data', async () => {
    initI18n('en');
    render(<App />);
    expect(await screen.findByRole('heading', { name: /Good morning, Mariam/ })).toBeInTheDocument();
    expect(await screen.findByText('calls waiting for you today')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('Ahmed Hassan').length).toBeGreaterThan(0));
  });

  it('switches the whole document to right-to-left in Arabic', async () => {
    api.settings.updateSync({ language: 'ar' });
    initI18n('ar');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'صباح الخير يا مريم' })).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.dir).toBe('rtl'));
    expect(document.documentElement.lang).toBe('ar-EG');
  });
});
