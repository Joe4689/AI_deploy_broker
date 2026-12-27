import type { ScoringPoints, ScoringRules, ScoringRun } from '../../types';
import { RulesChangedError } from '../scoring';
import { ApiError } from './http';
import { normalizeIso, toLocalized } from './mappers';
import { liveHttp } from './session';

interface BackendScoringRunDto {
  id: string;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  providers: { intents: string; slots: string } | null;
  messages: { total: number; read: number; failed: number; left: number };
  leads: ScoringRun['leads'];
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

interface BackendScoringRulesDto extends Omit<ScoringRules, 'savedBy'> {
  savedBy: { id: string; fullName: string } | null;
}

export function mapScoringRun(dto: BackendScoringRunDto): ScoringRun {
  const { id, leads, error } = dto;
  const { left: waiting, ...messages } = dto.messages;
  return {
    id,
    status: dto.status.toLowerCase() as ScoringRun['status'],
    usedWordList: dto.providers?.intents.startsWith('keywords') ?? false,
    messages: { ...messages, waiting },
    leads,
    error,
    startedAt: normalizeIso(dto.startedAt),
    finishedAt: dto.finishedAt && normalizeIso(dto.finishedAt),
  };
}

function mapScoringRules(dto: BackendScoringRulesDto): ScoringRules {
  return {
    ...dto,
    savedAt: dto.savedAt && normalizeIso(dto.savedAt),
    savedBy: dto.savedBy && toLocalized(dto.savedBy.fullName),
  };
}

export const scoring = {
  start: async (): Promise<{ run: ScoringRun; alreadyRunning: boolean }> => {
    try {
      const dto = await liveHttp.post<BackendScoringRunDto>('/scoring-runs');
      return { run: mapScoringRun(dto), alreadyRunning: false };
    } catch (error) {
      const runId = error instanceof ApiError && error.code === 'RUN_IN_PROGRESS' ? error.details?.runId : undefined;
      if (typeof runId !== 'string') throw error;
      return { run: await scoring.get(runId), alreadyRunning: true };
    }
  },

  get: async (id: string): Promise<ScoringRun> => mapScoringRun(await liveHttp.get<BackendScoringRunDto>(`/scoring-runs/${id}`)),

  /** null before the first run. */
  latest: async (): Promise<ScoringRun | null> => {
    const dto = await liveHttp.get<BackendScoringRunDto | undefined>('/scoring-runs/latest');
    return dto ? mapScoringRun(dto) : null;
  },

  rules: async (): Promise<ScoringRules> => mapScoringRules(await liveHttp.get<BackendScoringRulesDto>('/scoring-rules')),

  saveRules: async (basedOnVersion: number, points: ScoringPoints): Promise<ScoringRules> => {
    try {
      return mapScoringRules(await liveHttp.put<BackendScoringRulesDto>('/scoring-rules', { basedOnVersion, points }));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'RULES_CHANGED') throw new RulesChangedError();
      throw error;
    }
  },
};
