import { translate } from '../../i18n';
import { now } from '../../logic/clock';
import { DAY, parse } from '../../logic/dates';
import type { CopilotAnswer, CopilotRequest } from '../../types';
import type { DraftReply } from '../copilot';

export const copilot = {
  ask: async (req: CopilotRequest): Promise<CopilotAnswer> => {
    const text = translate(req.lang, 'copilot.notConnected');
    return {
      id: `ans-${Date.now().toString(36)}`,
      blocks: [{ type: 'text', text }],
      sources: null,
    };
  },

  draftReply: async (): Promise<DraftReply | null> => Promise.resolve(null),

  daysSince: (iso: string): number => Math.floor((now().getTime() - parse(iso).getTime()) / DAY),
};
