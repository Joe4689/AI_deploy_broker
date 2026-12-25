import { nowIso } from '../logic/clock';
import { updateDb } from '../mocks/db';
import { write } from '../mocks/flags';
import type { CorrectionPayload } from '../types';

/** Every broker correction of an AI output is saved as training data. */
export const corrections = {
  submit: (payload: CorrectionPayload): Promise<{ ok: true }> =>
    write(() =>
      updateDb((db) => {
        db.corrections.push({ ...payload, at: nowIso() });
        if (payload.target === 'intent') {
          const message = db.messages.find((m) => m.id === payload.messageId);
          const list = message?.intents?.value;
          if (message?.intents && list) {
            const next = list.filter((i) => i.code !== payload.intent);
            if (payload.correctTo) next.push({ code: payload.correctTo, confidence: 1 });
            message.intents = { ...message.intents, status: 'ready', value: next };
          }
        }
        return { ok: true as const };
      }),
    ),
};
