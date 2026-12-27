import { nowIso } from '../logic/clock';
import { aiOff, getViewRole, read, write } from '../mocks/flags';
import { thesisPoints, user } from '../mocks/seed';
import type { ScoringPoints, ScoringRules, ScoringRun } from '../types';
import { activeLeads, copy, teamOpenLeads } from './shared';

/** Someone saved other points after this page was loaded. */
export class RulesChangedError extends Error {
  constructor() {
    super('The points were changed by someone else');
    this.name = 'RulesChangedError';
  }
}

// The mock leads keep their written scores: a run only shows the steps
let run: ScoringRun | null = null;

const newRun = (status: ScoringRun['status'], total: number): ScoringRun => ({
  id: `run-${Date.now()}`,
  status,
  usedWordList: false,
  messages: { total: 0, read: 0, failed: 0, waiting: 0 },
  leads: { total, scored: status === 'completed' ? total : 0, notUpdated: 0 },
  error: null,
  startedAt: nowIso(),
  finishedAt: status === 'completed' ? nowIso() : null,
});

const leadCount = () => (getViewRole() === 'team_leader' ? teamOpenLeads() : activeLeads()).length;

let rules: ScoringRules | null = null;

const currentRules = (): ScoringRules => ({
  ...(rules ?? { version: 0, points: thesisPoints, thesisPoints, savedAt: null, savedBy: null }),
  canEdit: getViewRole() === 'team_leader',
});

export const scoring = {
  start: (): Promise<{ run: ScoringRun; alreadyRunning: boolean }> =>
    write(() => {
      const alreadyRunning = run?.status === 'running';
      if (!run || !alreadyRunning) run = newRun('running', leadCount());
      return { run: copy(run), alreadyRunning };
    }),

  get: (id: string): Promise<ScoringRun> =>
    write(() => {
      if (run?.id !== id) throw new Error('No run');
      const scored = aiOff() ? 0 : run.leads.total;
      run = { ...run, status: aiOff() ? 'failed' : 'completed', error: aiOff() ? 'interrupted' : null, leads: { ...run.leads, scored }, finishedAt: nowIso() };
      return copy(run);
    }),

  latest: (): Promise<ScoringRun | null> => read(() => copy(run ?? newRun('completed', leadCount())), () => null),

  rules: (): Promise<ScoringRules> => read(() => copy(currentRules())),

  saveRules: (basedOnVersion: number, points: ScoringPoints): Promise<ScoringRules> =>
    write(() => {
      const current = currentRules();
      if (current.version !== basedOnVersion) throw new RulesChangedError();
      rules = { ...current, version: current.version + 1, points: copy(points), savedAt: nowIso(), savedBy: user.name };
      return copy(currentRules());
    }),
};
