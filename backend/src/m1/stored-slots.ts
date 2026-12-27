import { Prisma } from '@prisma/client';
import { M1Slot } from './m1.types';

/** The slots of a stored reading. Skips anything that is not one. */
export function parseStoredSlots(rawSlots: Prisma.JsonValue | null): M1Slot[] {
  if (!Array.isArray(rawSlots)) {
    return [];
  }
  const slots: M1Slot[] = [];
  for (const item of rawSlots) {
    if (
      typeof item === 'object' &&
      item !== null &&
      !Array.isArray(item) &&
      typeof (item as Record<string, unknown>).name === 'string' &&
      typeof (item as Record<string, unknown>).confidence === 'number'
    ) {
      slots.push(item as unknown as M1Slot);
    }
  }
  return slots;
}
