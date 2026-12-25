import type { AiCosts } from '../../types';
import { liveHttp } from './session';

export const costs = {
  get: (from: string, to: string): Promise<AiCosts> => liveHttp.get<AiCosts>(`/ai-costs?${new URLSearchParams({ from, to })}`),
};
