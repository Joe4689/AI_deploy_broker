import type { CorrectionPayload } from '../../types';
import { liveHttp } from './session';

export const corrections = {
  submit: async (payload: CorrectionPayload): Promise<{ ok: true }> => {
    switch (payload.target) {
      case 'intent':
        await liveHttp.post('/ai-feedback', {
          target: 'INTENT',
          activityId: payload.messageId,
          intent: payload.intent,
          correctTo: payload.correctTo,
        });
        break;
      case 'slot':
        await liveHttp.post('/ai-feedback', {
          target: 'SLOT',
          leadId: payload.leadId,
          slot: payload.slot,
          value: payload.value,
          previous: payload.previous,
        });
        break;
      case 'profile_update':
        await liveHttp.post('/ai-feedback', {
          target: 'PROFILE_UPDATE',
          activityId: payload.messageId,
          action: payload.action,
        });
        break;
      case 'score':
        await liveHttp.post('/ai-feedback', {
          target: 'SCORE',
          leadId: payload.leadId,
          reason: payload.reason,
        });
        break;
      case 'suggestion':
        await liveHttp.post('/ai-feedback', {
          target: 'SUGGESTION',
          leadId: payload.leadId,
          action: payload.action,
          ...(payload.reason ? { reason: payload.reason } : {}),
        });
        break;
      case 'reaction':
        await liveHttp.post('/ai-feedback', {
          target: 'REACTION',
          leadId: payload.leadId,
          propertyId: payload.unitId,
          reaction: payload.reaction,
          accepted: payload.accepted,
        });
        break;
    }
    return { ok: true };
  },
};
