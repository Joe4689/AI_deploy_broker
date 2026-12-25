import { describe, expect, it } from 'vitest';
import { api, resetDb, setMockMode } from '../api';
import { detectAvailability } from '../logic/drafts';
import { quickCounts, pipelineCounts } from '../logic/leads';
import { normalizeEgyptPhone } from '../logic/phone';
import { replyWindow } from '../logic/replyWindow';
import { performance as perf } from './seed';

/** The canonical dataset (spec §7.1) must agree everywhere: any contradiction is a bug. */
describe('canonical dataset', () => {
  it('has 24 active leads with the right stage and bucket counts', async () => {
    resetDb();
    const leads = await api.leads.list();
    expect(leads).toHaveLength(24);
    expect(pipelineCounts(leads)).toEqual({ new: 6, contacted: 7, qualified: 5, visit_booked: 3, negotiating: 3 });
    expect(quickCounts(leads)).toMatchObject({ hot: 6, warm: 9, cold: 9, waiting: 5 });
  });

  it('shows 8 leads in Today’s queue, 3 hot, ranked by score', async () => {
    resetDb();
    const queue = await api.leads.queue();
    expect(queue).toHaveLength(8);
    expect(queue.map((l) => l.name.en).slice(0, 3)).toEqual(['Ahmed Hassan', 'Mona Adel', 'Youssef Ramy']);
    const today = await api.metrics.today();
    expect(today.callsWaiting).toMatchObject({ count: 8, hot: 3 });
    expect(today.goingCold.count).toBe(3);
    expect(today.visitsThisWeek.count).toBe(2);
    expect(today.target).toMatchObject({ done: 7, total: 12, teamDone: 31, teamTotal: 48, workingDaysLeft: 23 });
  });

  it('keeps closed Q4 deals out of the active list', async () => {
    resetDb();
    const leads = await api.leads.list();
    const active = new Set(leads.map((l) => l.name.en));
    for (const deal of perf.deals.recent) expect(active.has(deal.name.en)).toBe(false);
  });

  it('matches units for Ahmed: hard filters first, excluded units never match', async () => {
    resetDb();
    const m = await api.matches.forLead('lead-ahmed');
    expect(m.matches.map((x) => [x.project.name.en, x.fit.value])).toEqual([
      ['Mountain View iCity', 0.94],
      ['SODIC East', 0.89],
    ]);
    const zed = m.excluded.find((x) => x.project.id === 'zed-east');
    expect(zed?.failedFilters).toEqual([
      { code: 'over_budget', amount: 2_800_000 },
      { code: 'bedrooms', have: 4, want: 3 },
    ]);
    expect(m.matches.some((x) => !x.hardFilterPass)).toBe(false);
  });

  it('enforces the 24 h reply window', async () => {
    resetDb();
    const now = new Date(2026, 10, 29, 11, 19);
    expect(replyWindow('2026-11-29T11:07:00', now).open).toBe(true);
    expect(replyWindow('2026-11-25T10:00:00', now).open).toBe(false);
    await expect(api.messages.send('lead-salma', { kind: 'text', body: 'hi' })).rejects.toThrow(/reply window/i);
    await expect(api.messages.send('lead-salma', { kind: 'template', templateId: 'tpl-follow-prices', body: 'x' })).resolves.toMatchObject({ kind: 'template' });
  });

  it('drafts from a template when the window is closed and never sends', async () => {
    resetDb();
    const draft = await api.copilot.draftReply('lead-salma');
    expect(draft?.mode).toBe('template');
    expect(draft?.body).toBe('أهلاً يا سلمى، حبيت أطمن عليكي بخصوص زد إيست. لو حابة نتكلم في خطة سداد أنسب أو نحدد معاد معاينة، أنا متاحة النهارده.');
    const ahmed = await api.copilot.draftReply('lead-ahmed');
    expect(ahmed?.mode).toBe('free');
    expect(ahmed?.body).toContain('سوديك إيست');
  });

  it('turns every AI field unavailable when the ML service is down', async () => {
    resetDb();
    setMockMode('ai-off');
    const lead = await api.leads.get('lead-ahmed');
    expect(lead.score).toMatchObject({ status: 'unavailable', value: null });
    const queue = await api.leads.queue();
    expect(queue).toHaveLength(8);
    setMockMode('normal');
  });

  it('picks up availability from call notes in English and Arabic', () => {
    expect(detectAvailability('Free Thursday after 4.')).toEqual({ weekday: 4, afterHour: 16 });
    expect(detectAvailability('فاضي الخميس بعد ٤')).toEqual({ weekday: 4, afterHour: 16 });
    expect(detectAvailability('call me later')).toBeNull();
  });

  it('normalizes Egyptian mobile numbers', () => {
    expect(normalizeEgyptPhone('0100 123 4567')).toBe('+201001234567');
    expect(normalizeEgyptPhone('+20 100 123 4567')).toBe('+201001234567');
    expect(normalizeEgyptPhone('12345')).toBeNull();
  });
});
