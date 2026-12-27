import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, configureStorage, resetDb, setViewRole } from '@/core/api';
import type { LiveListeners, Message, WhatsAppStatus } from '@/core/types';
import { App } from '../app/App';
import { webStorage } from '../app/bootstrap';
import { addMessage, addToInbox } from '../data/useLiveUpdates';
import { clearCache } from '../hooks/useResource';
import { initI18n } from '../i18n/i18n';

const status = (patch: Partial<WhatsAppStatus>): WhatsAppStatus => ({ state: 'off', phone: '', templates: [], ...patch });
const message = (patch: Partial<Message> = {}): Message => ({
  id: 'new-1',
  leadId: 'l-1',
  direction: 'in',
  kind: 'text',
  body: 'hello',
  sentAt: '2026-12-27T10:00:00.000Z',
  status: 'sent',
  read: true,
  ...patch,
});

function open(path: string) {
  render(<App />);
  act(() => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
}

let live: LiveListeners;

beforeEach(() => {
  window.localStorage.clear();
  configureStorage(webStorage, 'en');
  resetDb();
  setViewRole('broker');
  initI18n('en');
  clearCache();
  vi.spyOn(api.whatsapp, 'listen').mockImplementation((listeners) => {
    live = listeners;
    return () => undefined;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('WhatsApp in Settings', () => {
  const card = () => screen.findByRole('region', { name: 'WhatsApp' });

  it('shows the QR code, and the number once the phone has scanned it', async () => {
    vi.spyOn(api.whatsapp, 'status').mockResolvedValue(status({}));
    vi.spyOn(api.whatsapp, 'connect').mockResolvedValue(status({ state: 'connecting' }));
    open('/settings');
    const box = within(await card());
    expect(await box.findByText(/WhatsApp can ban the number/)).toBeInTheDocument();
    fireEvent.click(box.getByRole('button', { name: 'Connect WhatsApp' }));
    expect(await box.findByText('Connecting to WhatsApp…')).toBeInTheDocument();
    act(() => live.onWhatsApp(status({ state: 'scan_qr', qr: 'code-1' })));
    expect(await box.findByTitle('WhatsApp QR code')).toBeInTheDocument();
    act(() => live.onWhatsApp(status({ state: 'connected', phone: '+201001234567' })));
    expect(await box.findByText(/^Connected · /)).toBeInTheDocument();
    expect(box.queryByTitle('WhatsApp QR code')).not.toBeInTheDocument();
  });

  it('says why it went off', async () => {
    vi.spyOn(api.whatsapp, 'status').mockResolvedValue(status({ reason: 'refused_by_whatsapp' }));
    open('/settings');
    expect(await within(await card()).findByText(/WhatsApp refused this number/)).toBeInTheDocument();
  });

  it('asks which lead a hidden number is', async () => {
    vi.spyOn(api.whatsapp, 'senders').mockResolvedValue([{ id: 's-1', name: 'Mona', lastMessageAt: new Date().toISOString() }]);
    const link = vi.spyOn(api.whatsapp, 'linkSender').mockResolvedValue();
    open('/settings');
    const box = within(await card());
    expect(await box.findByText('Mona')).toBeInTheDocument();
    const pick = box.getByRole<HTMLSelectElement>('combobox', { name: 'Pick a lead' });
    await waitFor(() => expect(pick.options.length).toBeGreaterThan(1));
    const leadId = pick.options[1]?.value ?? '';
    fireEvent.change(pick, { target: { value: leadId } });
    fireEvent.click(box.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(link).toHaveBeenCalledWith('s-1', leadId));
  });
});

describe('live messages', () => {
  it('shows a new message, and a voice note that waits for its transcript, in the open chat', async () => {
    const leadId = (await api.messages.inbox())[0]?.leadId ?? '';
    open(`/chats/${leadId}`);
    await screen.findByRole('textbox', { name: /Write a message/ });
    const sentAt = new Date(Date.now() + 1000).toISOString();
    await waitFor(() => {
      act(() => live.onMessage(message({ leadId, body: 'A brand new message', sentAt })));
      expect(screen.getAllByText('A brand new message').length).toBeGreaterThan(0);
    });
    act(() => live.onMessage(message({ id: 'new-2', leadId, kind: 'voice', body: '', sentAt, voice: { durationSec: 7, waveform: [], audio: 'saving', notTranscribed: true } })));
    expect(await screen.findByText('Not transcribed yet')).toBeInTheDocument();
    expect(screen.getByText('Getting the sound…')).toBeInTheDocument();
  });

  it('adds a message once, in its place, and keeps a reading that is already here', () => {
    const intents = { status: 'ready' as const, value: [], confidence: 1, modelVersion: 'm' };
    const first = message({ id: 'a', sentAt: '2026-12-27T09:00:00.000Z', intents });
    const last = message({ id: 'c', sentAt: '2026-12-27T11:00:00.000Z' });
    const list = addMessage([first, last], message({ id: 'b' }));
    expect(list.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    const again = addMessage(list, { ...first, intents: undefined });
    expect(again.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(again[0]?.intents).toBe(intents);
  });

  it('moves the chat to the top, and ignores news that is older than its last message', () => {
    const rows = [message({ id: 'x', leadId: 'l-2', sentAt: '2026-12-27T09:30:00.000Z' }), message({ id: 'a', sentAt: '2026-12-27T09:00:00.000Z' })].map((last) => ({ leadId: last.leadId, last, unread: 0, transcribing: false }));
    const next = addToInbox(rows, message({ id: 'b' }));
    expect(next.map(({ last }) => last.id)).toEqual(['b', 'x']);
    expect(addToInbox(next, message({ id: 'old', sentAt: '2026-12-27T08:00:00.000Z' }))).toBe(next);
  });
});
