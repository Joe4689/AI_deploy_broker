import { Prisma } from '@prisma/client';
import { M1_SLOT_NAMES, M1Slot, M1SlotName } from '../../m1/m1.types';
import { parseStoredSlots } from '../../m1/stored-slots';
import { toAreaName } from '../../m1/suggestions.mapper';
import { ChatDetailDto } from '../dto/chat-detail.dto';

export interface ReadMessage {
  activityId: string;
  abstained: boolean | null;
  slots: Prisma.JsonValue;
  activity: { occurredAt: Date };
}

/**
 * What the client is looking for now: for each slot, the values of the newest message that mentions it.
 * A message can hold several, as in "Zayed or October".
 */
export function toChatDetails(messages: ReadMessage[]): ChatDetailDto[] {
  const newestFirst = [...messages].sort(
    (a, b) => b.activity.occurredAt.getTime() - a.activity.occurredAt.getTime(),
  );
  const details = new Map<M1SlotName, ChatDetailDto[]>();
  for (const message of newestFirst) {
    const fromMessage = new Map<M1SlotName, ChatDetailDto[]>();
    for (const slot of parseStoredSlots(message.slots)) {
      const detail = toChatDetail(slot, message);
      const values = fromMessage.get(slot.name) ?? [];
      fromMessage.set(slot.name, [...values, detail]);
    }
    for (const [name, values] of fromMessage) {
      if (!details.has(name)) {
        details.set(name, values);
      }
    }
  }
  return M1_SLOT_NAMES.flatMap((name) => details.get(name) ?? []);
}

function toChatDetail(slot: M1Slot, message: ReadMessage): ChatDetailDto {
  const value = slot.clean ?? slot.raw;
  return {
    name: slot.name,
    value:
      slot.name === 'location' && typeof value === 'string'
        ? (toAreaName(value) ?? value)
        : value,
    unit: slot.unit ?? null,
    ...(slot.period ? { period: slot.period } : {}),
    raw: slot.raw,
    confidence: slot.confidence,
    needsReview: message.abstained ?? false,
    at: message.activity.occurredAt,
    activityId: message.activityId,
  };
}
