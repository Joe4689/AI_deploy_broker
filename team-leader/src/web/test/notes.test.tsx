import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, configureStorage, resetDb, setViewRole } from '@/core/api';
import { App } from '../app/App';
import { webStorage } from '../app/bootstrap';
import { clearCache } from '../hooks/useResource';
import { initI18n } from '../i18n/i18n';

function open(path: string) {
  render(<App />);
  act(() => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
}

const NOTES = '/leads/lead-ahmed?tab=notes';

async function writeTag(name: string, description: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'New tag' }));
  fireEvent.change(screen.getByLabelText('Tag name'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('What it means'), { target: { value: description } });
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
}

beforeEach(() => {
  window.localStorage.clear();
  configureStorage(webStorage, 'en');
  resetDb();
  setViewRole('broker');
  initI18n('en');
  clearCache();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Notes on a lead', () => {
  it('saves a tag without a text, shows who wrote it, and can undo it', async () => {
    open(NOTES);
    const save = await screen.findByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    fireEvent.click(await screen.findByRole('button', { name: /^Postponed.*15/ }));
    fireEvent.click(save);

    expect((await screen.findByText('Postponed')).closest('li')).toHaveTextContent('Tarek Nabil');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Undone, 0 points')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('shows what a new tag counts as, and picks it for the note', async () => {
    const create = vi.spyOn(api.noteTags, 'create');
    open(NOTES);
    await writeTag('Waits for the school year', 'Buys after June');
    expect(await screen.findByText(/The AI found what this tag counts as/)).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: /Buying later.*15/ })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Counts as' })).toHaveValue('timeline_postponement');
    // A ready-made tag says the same
    expect(screen.getByRole('button', { name: 'Postponed' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save tag' }));
    const chip = await screen.findByRole('button', { name: /^Waits for the school year.*15/ });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(create).toHaveBeenCalledWith({ name: 'Waits for the school year', description: 'Buys after June', intent: 'timeline_postponement', suggestedIntent: 'timeline_postponement' });
  });

  it('leaves a tag at 0 points when the AI is not sure, and sends own points for approval', async () => {
    const create = vi.spyOn(api.noteTags, 'create');
    open(NOTES);
    await writeTag('Rich uncle', 'A relative pays');
    expect(await screen.findByText(/The AI is not sure/)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Counts as' })).toHaveValue('');

    fireEvent.click(screen.getByRole('button', { name: /Set your own points/ }));
    const send = screen.getByRole('button', { name: 'Send for approval' });
    fireEvent.change(screen.getByLabelText('Points'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('Why these points?'), { target: { value: 'They pay in cash' } });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Points'), { target: { value: '15' } });
    fireEvent.click(send);
    expect(await screen.findByRole('button', { name: /^Rich uncle.*Waiting for approval/ })).toHaveAttribute('aria-pressed', 'true');
    expect(create).toHaveBeenCalledWith({ name: 'Rich uncle', description: 'A relative pays', points: 15, reason: 'They pay in cash' });
  });

  it('says that a name is taken', async () => {
    open(NOTES);
    await writeTag('waiting for bonus', 'A relative pays');
    // The same tag is offered first
    expect(await screen.findByRole('button', { name: 'Waiting for bonus' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save tag' }));
    expect(await screen.findByText(/already has a tag with this name/)).toBeInTheDocument();
  });
});

describe("The team's note tags", () => {
  const row = async (name: string) => within(await screen.findByRole('listitem', { name }));

  it('lets the team leader approve, change and remove', async () => {
    setViewRole('team_leader');
    const review = vi.spyOn(api.noteTags, 'review');
    open('/points');
    const waiting = await row('Buying a second unit');
    expect(waiting.getByText(/Omar Khaled asks for .*15.*Past clients decide fast.*Property search.*10/)).toBeInTheDocument();
    fireEvent.click(waiting.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(review).toHaveBeenCalledWith('tag-second-unit', { status: 'active' }));
    expect(await (await row('Buying a second unit')).findByRole('button', { name: 'Remove' })).toBeInTheDocument();

    fireEvent.click((await row('Waiting for bonus')).getByRole('button', { name: 'Change points' }));
    fireEvent.change(await screen.findByRole('combobox', { name: 'Counts as' }), { target: { value: 'price_objection' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(review).toHaveBeenLastCalledWith('tag-bonus', { status: 'active', intent: 'price_objection' }));
    expect(await (await row('Waiting for bonus')).findByText(/Price objection/)).toBeInTheDocument();

    fireEvent.click((await row('Waiting for bonus')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByRole('listitem', { name: 'Waiting for bonus' })).toBeNull());
  });

  it('shows a broker the tags without the buttons', async () => {
    open('/points');
    expect((await row('Buying a second unit')).getByText('Waiting for approval')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});

describe('Search in chats', () => {
  it('finds an older message, not only the last one', async () => {
    // Hazem's first message, not the one that the list shows
    const [first] = await api.messages.list('lead-t-hazem');
    const words = first?.body.slice(0, 12) ?? '';
    expect(words).toHaveLength(12);
    open('/chats');
    const box = await screen.findByPlaceholderText('Search chats');
    fireEvent.change(box, { target: { value: words } });
    await waitFor(() => expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toContain('/chats/lead-t-hazem'), { timeout: 4000 });
    fireEvent.change(box, { target: { value: 'nothing like this' } });
    expect(await screen.findByText(/No chats|no results|match/i)).toBeInTheDocument();
  });
});
