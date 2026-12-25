import { PropertyType } from '@prisma/client';
import { toNullableNumber } from '../leads/mappers/lead.mapper';
import { isM1Range } from './m1-result.validator';
import {
  AiSuggestionField,
  M1Period,
  M1Slot,
  MIN_BUDGET_SUGGESTION_EGP,
  SUGGESTION_CONFIDENCE_FLOOR,
} from './m1.types';

export interface SuggestionLeadSnapshot {
  propertyType: PropertyType | null;
  preferredAreas: string[];
  budgetMax: { toString(): string } | number | null;
}

export interface MappedSuggestion {
  field: AiSuggestionField;
  value: string | number;
  label: string;
}

export interface MappedDetail {
  name: string;
  value: string | number | boolean;
  unit: string | null;
  period?: M1Period;
}

export interface MapSuggestionsResult {
  suggestions: MappedSuggestion[];
  details: MappedDetail[];
}

// Maps, not object literals: an M1 value like "constructor" must not hit Object.prototype
const PROPERTY_TYPE_MAP = new Map<string, PropertyType>([
  ['villa', PropertyType.VILLA],
  ['standalone_villa', PropertyType.VILLA],
  ['twin_house', PropertyType.TWIN_HOUSE],
  ['apartment', PropertyType.APARTMENT],
  ['duplex', PropertyType.DUPLEX],
  ['townhouse', PropertyType.TOWNHOUSE],
  ['penthouse', PropertyType.PENTHOUSE],
  ['chalet', PropertyType.CHALET],
  ['office', PropertyType.OFFICE],
  ['retail', PropertyType.RETAIL],
]);

const LOCATION_MAP = new Map<string, string>([
  ['loc_tagamoa', 'New Cairo'],
  ['loc_new_cairo', 'New Cairo'],
  ['loc_sheikh_zayed', 'Sheikh Zayed'],
]);

/** The area name used on leads for a place M1 knows, or null. */
export function toAreaName(place: string): string | null {
  return LOCATION_MAP.get(place.trim().toLowerCase()) ?? null;
}

const SUGGESTION_SLOT_NAMES = new Set<string>([
  'property_type',
  'location',
  'total_price',
]);

/**
 * Pure mapper converting M1 slots into actionable lead field suggestions and informational details,
 * filtering by confidence floor, mapping rules, and current lead values.
 */
export function mapSuggestions(
  slots: readonly M1Slot[],
  lead: SuggestionLeadSnapshot,
): MapSuggestionsResult {
  const suggestions: MappedSuggestion[] = [];
  const details: MappedDetail[] = [];

  const propertyTypeSuggestion = mapPropertyTypeSuggestion(slots, lead);
  if (propertyTypeSuggestion) {
    suggestions.push(propertyTypeSuggestion);
  }

  suggestions.push(...mapPreferredAreaSuggestions(slots, lead));

  const budgetMaxSuggestion = mapBudgetMaxSuggestion(slots, lead);
  if (budgetMaxSuggestion) {
    suggestions.push(budgetMaxSuggestion);
  }

  for (const slot of slots) {
    if (!SUGGESTION_SLOT_NAMES.has(slot.name)) {
      details.push({
        name: slot.name,
        value: isM1Range(slot.clean)
          ? `${slot.clean.min}-${slot.clean.max}`
          : (slot.clean ?? slot.raw),
        unit: slot.unit,
        ...(slot.period ? { period: slot.period } : {}),
      });
    }
  }

  return { suggestions, details };
}

function mapPropertyTypeSuggestion(
  slots: readonly M1Slot[],
  lead: SuggestionLeadSnapshot,
): MappedSuggestion | null {
  let bestSlot: { type: PropertyType; confidence: number } | null = null;

  for (const slot of slots) {
    if (
      slot.name !== 'property_type' ||
      slot.confidence < SUGGESTION_CONFIDENCE_FLOOR ||
      typeof slot.clean !== 'string'
    ) {
      continue;
    }

    const mapped = PROPERTY_TYPE_MAP.get(slot.clean.trim().toLowerCase());
    if (!mapped) {
      continue;
    }

    if (!bestSlot || slot.confidence > bestSlot.confidence) {
      bestSlot = { type: mapped, confidence: slot.confidence };
    }
  }

  if (!bestSlot || bestSlot.type === lead.propertyType) {
    return null;
  }

  return {
    field: 'propertyType',
    value: bestSlot.type,
    label: 'property type',
  };
}

function mapPreferredAreaSuggestions(
  slots: readonly M1Slot[],
  lead: SuggestionLeadSnapshot,
): MappedSuggestion[] {
  const existingAreas = new Set(
    (lead.preferredAreas ?? []).map((area) => area.trim().toLowerCase()),
  );
  const seenAreas = new Set<string>();
  const suggestions: MappedSuggestion[] = [];

  for (const slot of slots) {
    if (
      slot.name !== 'location' ||
      slot.confidence < SUGGESTION_CONFIDENCE_FLOOR ||
      typeof slot.clean !== 'string'
    ) {
      continue;
    }

    const mappedArea = toAreaName(slot.clean);
    if (!mappedArea) {
      continue;
    }

    const normalized = mappedArea.toLowerCase();
    if (existingAreas.has(normalized) || seenAreas.has(normalized)) {
      continue;
    }

    seenAreas.add(normalized);
    suggestions.push({
      field: 'preferredAreas',
      value: mappedArea,
      label: 'preferred area',
    });
  }

  return suggestions;
}

function mapBudgetMaxSuggestion(
  slots: readonly M1Slot[],
  lead: SuggestionLeadSnapshot,
): MappedSuggestion | null {
  const distinctPrices = new Set<number>();

  for (const slot of slots) {
    if (
      slot.name !== 'total_price' ||
      slot.confidence < SUGGESTION_CONFIDENCE_FLOOR ||
      // budgetMax is in EGP: a price in another currency is not converted
      (slot.unit !== null && slot.unit !== undefined && slot.unit !== 'EGP')
    ) {
      continue;
    }
    // "3 to 5 million" sets the most the client would pay
    const price = isM1Range(slot.clean) ? slot.clean.max : slot.clean;
    if (typeof price === 'number' && Number.isFinite(price)) {
      distinctPrices.add(price);
    }
  }

  if (distinctPrices.size !== 1) {
    return null;
  }

  const [price] = distinctPrices;
  if (price < MIN_BUDGET_SUGGESTION_EGP) {
    return null;
  }

  const currentBudgetMax = toNullableNumber(lead.budgetMax);
  if (currentBudgetMax !== null && currentBudgetMax === price) {
    return null;
  }

  return {
    field: 'budgetMax',
    value: price,
    label: 'budget (price mentioned)',
  };
}
