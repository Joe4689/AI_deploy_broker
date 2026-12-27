import { Prisma } from '@prisma/client';
import { M1_SLOT_NAMES, M1Reason, M1Slot, M1SlotName } from '../../m1/m1.types';
import { parseStoredSlots } from '../../m1/stored-slots';
import { toAreaName } from '../../m1/suggestions.mapper';
import { ChatDetailDto } from '../dto/chat-detail.dto';

export interface ReadMessage {
  activityId: string;
  abstained: boolean | null;
  slots: Prisma.JsonValue;
  activity: { occurredAt: Date };
}

// "And a pool too" adds to the garden asked for earlier. In any other slot the newest message replaces the old ones
const ADDS_UP: ReadonlySet<M1SlotName> = new Set<M1SlotName>([
  'features',
  'excluded',
]);
// Read between the lines, so what the client said outright stays, even when it is older
const WEAK_REASONS: ReadonlySet<M1Reason | undefined> = new Set<
  M1Reason | undefined
>(['implied_wish', 'location_of_project']);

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
      if (!isTakenBack(detail, details)) {
        const values = fromMessage.get(slot.name) ?? [];
        fromMessage.set(slot.name, [...values, detail]);
      }
    }
    for (const [name, values] of fromMessage) {
      const newer = details.get(name);
      if (!newer || (newer.every(isWeak) && !values.every(isWeak))) {
        details.set(name, values);
      } else if (ADDS_UP.has(name)) {
        const known = new Set(newer.map(keyOf));
        details.set(name, [
          ...newer,
          ...values.filter((value) => !known.has(keyOf(value))),
        ]);
      }
    }
  }
  return M1_SLOT_NAMES.flatMap((name) => details.get(name) ?? []);
}

const isWeak = ({ reason }: ChatDetailDto) => WEAK_REASONS.has(reason);

const keyOf = ({ kind, value }: ChatDetailDto) =>
  `${kind ?? ''}:${JSON.stringify(value)}`;

/** "Not October" ends an older wish for October, and "October is fine" ends an older refusal. */
function isTakenBack(
  { name, kind, value }: ChatDetailDto,
  newer: ReadonlyMap<M1SlotName, ChatDetailDto[]>,
): boolean {
  if (kind) {
    return (newer.get(kind) ?? []).some((detail) => detail.value === value);
  }
  return (newer.get('excluded') ?? []).some(
    (detail) => detail.kind === name && detail.value === value,
  );
}

function toChatDetail(slot: M1Slot, message: ReadMessage): ChatDetailDto {
  const value = slot.clean ?? slot.raw;
  return {
    name: slot.name,
    value:
      (slot.kind ?? slot.name) === 'location' && typeof value === 'string'
        ? (toAreaName(value) ?? value)
        : value,
    unit: slot.unit ?? null,
    ...(slot.period ? { period: slot.period } : {}),
    ...(slot.kind ? { kind: slot.kind } : {}),
    extractionKind: slot.extraction_kind ?? 'explicit',
    ...(slot.reason ? { reason: slot.reason } : {}),
    raw: slot.raw,
    confidence: slot.confidence,
    needsReview: message.abstained ?? false,
    at: message.activity.occurredAt,
    activityId: message.activityId,
  };
}
