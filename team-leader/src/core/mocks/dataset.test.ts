import { describe, expect, it } from 'vitest';
import { api, resetDb, setMockMode, SplitMismatchError } from '../api';
import { quickCounts } from '../logic/leads';
import { targetStatus } from '../logic/team';

/** The Team Leader dataset must agree with every Team Leader Figma frame. */
describe('team leader dataset', () => {
  it('shows only Tarek’s 9 leads in My work', async () => {
    resetDb();
    const mine = await api.leads.list();
    expect(mine).toHaveLength(9);
    expect(mine.every((l) => l.assignedTo === 'user-tarek')).toBe(true);
    const queue = await api.leads.queue();
    expect(queue.map((l) => l.name.en)).toEqual(['Hazem Fouad', 'Mai Tawfik', 'Sherif Kamel', 'Ingy Samir']);
    expect(quickCounts(mine).hot).toBe(1);
  });

  it('has 114 active team leads split per broker as in Figma', async () => {
    resetDb();
    const rows = await api.team.brokers();
    const active = Object.fromEntries(rows.map((r) => [r.broker.name.en, r.stats.active]));
    expect(active).toEqual({ 'Mariam Samir': 24, 'Hossam Fathy': 27, 'Yasmin Khaled': 21, 'Ali Mostafa': 18, 'Nada Hesham': 15, 'Tarek Nabil': 9 });
    const stale = Object.fromEntries(rows.map((r) => [r.broker.name.en, r.stats.stale]));
    expect(stale).toEqual({ 'Mariam Samir': 3, 'Hossam Fathy': 2, 'Yasmin Khaled': 4, 'Ali Mostafa': 7, 'Nada Hesham': 9, 'Tarek Nabil': 1 });
    const status = Object.fromEntries(rows.map((r) => [r.broker.name.en, r.stats.status]));
    expect(status).toEqual({ 'Mariam Samir': 'on_track', 'Hossam Fathy': 'at_capacity', 'Yasmin Khaled': 'on_track', 'Ali Mostafa': 'needs_coaching', 'Nada Hesham': 'behind', 'Tarek Nabil': 'on_track' });
    const ali = rows.find((r) => r.broker.id === 'user-ali');
    expect(ali?.stats.pipeline).toEqual({ new: 3, contacted: 6, qualified: 4, visit_booked: 3, negotiating: 2 });
    expect(ali?.stats.potential).toBe(132_000_000);
  });

  it('computes the Team today numbers', async () => {
    resetDb();
    const s = await api.team.summary();
    expect(s.activeLeads).toBe(114);
    expect(s.hotWaiting).toMatchObject({ count: 2, longestMin: 42, brokerId: 'user-nada' });
    expect(s.q4).toMatchObject({ done: 31, total: 48, workingDaysLeft: 23, weeklyNeeded: 4 });
    expect(s.stale).toMatchObject({ count: 26, topBrokerIds: ['user-nada', 'user-ali'], topCount: 16 });
    const { counts } = await api.team.leads({ tab: 'all' });
    expect(counts).toEqual({ all: 114, unreplied: 5, stale: 26, pool: 3, won: 9 });
  });

  it('flags the 4 attention items', async () => {
    resetDb();
    const items = await api.team.attention();
    expect(items.map((i) => i.kind)).toEqual(['hot_unreplied', 'at_capacity', 'stale_pattern', 'visit_unconfirmed']);
    expect(items[0]).toMatchObject({ leadId: 'lead-sherine-l', brokerId: 'user-nada', params: { minutes: 42 } });
  });

  it('ranks brokers for Sherine and reassigns with an audit trail', async () => {
    resetDb();
    const s = await api.team.suggest('lead-sherine-l');
    expect(s.map((x) => [x.brokerId, x.fit])).toEqual([
      ['user-mariam', 0.86],
      ['user-yasmin', 0.79],
      ['user-hossam', 0.71],
    ]);
    expect(s[2]?.overCapacity).toBe(true);
    await api.team.reassign({ leadIds: ['lead-sherine-l'], toBrokerId: 'user-mariam', reason: 'no_first_reply', sendHistory: true, tellPrevious: true, sendIntro: false });
    const after = await api.team.summary();
    expect(after.hotWaiting.count).toBe(2);
    expect(after.distribution.manual).toBe(2);
    expect((await api.team.attention()).some((i) => i.kind === 'hot_unreplied')).toBe(false);
  });

  it('keeps the target split adding up to 48', async () => {
    resetDb();
    const split = await api.team.targets();
    expect(split.rows.reduce((s, r) => s + r.target, 0)).toBe(48);
    expect(split.rows.map((r) => targetStatus(r))).toEqual(['on_track', 'ahead', 'on_track', 'at_risk', 'behind', 'on_track']);
    const bad = split.rows.map((r) => ({ brokerId: r.brokerId, target: r.brokerId === 'user-mariam' ? 10 : r.target }));
    await expect(api.team.saveTargets(bad)).rejects.toBeInstanceOf(SplitMismatchError);
  });

  it('has 2 chats to review and sends feedback into the 1:1 agenda', async () => {
    resetDb();
    const reviews = await api.team.reviews();
    expect(reviews.filter((r) => r.status === 'to_review')).toHaveLength(2);
    const karim = reviews.find((r) => r.id === 'rev-ali-karim');
    expect(karim?.messages).toHaveLength(4);
    await api.team.saveFeedback('rev-ali-karim', { rating: 'work_on', message: 'Ask for a visit day first. Practise Thursday.', addToOneOnOne: true }, true);
    const ali = await api.team.broker('user-ali');
    expect(ali.oneOnOne?.agenda).toHaveLength(4);
    expect(ali.notes).toHaveLength(5);
  });

  it('keeps working when AI is off', async () => {
    resetDb();
    setMockMode('ai-off');
    const s = await api.team.summary();
    expect(s.activeLeads).toBe(114);
    expect((await api.team.broker('user-ali')).pattern).toBeNull();
    setMockMode('normal');
  });
});
