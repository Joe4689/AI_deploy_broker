import type { FailedFilter, Lead, MatchReason, Project, SlotValue, Unit } from '../types';

/** What M4 filters on, taken from the lead's slots (falls back to the ad-form budget). */
export interface Criteria {
  budgetMin: number;
  budgetMax: number;
  area: Project['area'] | null;
  unitType: Unit['type'] | null;
  bedrooms: number | null;
  years: number | null;
}

function slotValue<K extends SlotValue['kind']>(lead: Lead, key: keyof Lead['slots'], kind: K): Extract<SlotValue, { kind: K }> | null {
  const result = lead.slots[key];
  if (!result || !result.value || result.value.kind !== kind) return null;
  return result.value as Extract<SlotValue, { kind: K }>;
}

export function criteriaFor(lead: Lead): Criteria {
  const budget = slotValue(lead, 'budget', 'budget');
  const area = slotValue(lead, 'area', 'area');
  const unit = slotValue(lead, 'unit', 'unit');
  const payment = slotValue(lead, 'payment', 'payment');
  return {
    budgetMin: budget?.min ?? lead.budget.min,
    budgetMax: budget?.max ?? lead.budget.max,
    area: area?.area ?? null,
    unitType: unit?.unitType ?? null,
    bedrooms: unit?.bedrooms ?? null,
    years: payment?.years ?? null,
  };
}

export interface Evaluation {
  hardFilterPass: boolean;
  failedFilters: FailedFilter[];
  reasons: MatchReason[];
  fit: number;
}

/** Hard filters first (budget, area, type, bedrooms). Failing units never become matches. */
export function evaluate(criteria: Criteria, unit: Unit, project: Project, override?: number): Evaluation {
  const failedFilters: FailedFilter[] = [];
  if (unit.price > criteria.budgetMax) failedFilters.push({ code: 'over_budget', amount: unit.price - criteria.budgetMax });
  if (criteria.bedrooms !== null && unit.bedrooms !== criteria.bedrooms) failedFilters.push({ code: 'bedrooms', have: unit.bedrooms, want: criteria.bedrooms });
  if (criteria.area !== null && project.area !== criteria.area) failedFilters.push({ code: 'area', have: project.area, want: criteria.area });
  if (criteria.unitType !== null && unit.type !== criteria.unitType) failedFilters.push({ code: 'type', have: unit.type, want: criteria.unitType });

  const reasons: MatchReason[] = [];
  if (failedFilters.length === 0) {
    reasons.push({ code: 'within_budget', ok: true });
    if (criteria.area) reasons.push({ code: 'area', area: criteria.area, ok: true });
    if (criteria.bedrooms) reasons.push({ code: 'bedrooms', count: unit.bedrooms, ok: true });
    if (criteria.years) reasons.push({ code: 'plan', years: unit.plan.years, want: criteria.years, ok: unit.plan.years >= criteria.years });
  }

  const planPenalty = criteria.years && unit.plan.years < criteria.years ? 0.05 : 0;
  const pricePenalty = criteria.budgetMax > 0 ? Math.max(0, (unit.price - criteria.budgetMin) / criteria.budgetMax) * 0.05 : 0;
  const fit = override ?? Math.max(0.5, Math.min(0.99, 0.97 - planPenalty - pricePenalty));

  return { hardFilterPass: failedFilters.length === 0, failedFilters, reasons, fit };
}

/** Project-level fit shown on Properties cards when choosing for a lead. */
export function projectFit(criteria: Criteria, project: Project): number {
  let fit = 0.95;
  if (criteria.area && project.area !== criteria.area) fit -= 0.3;
  if (project.fromPrice > criteria.budgetMax) fit -= 0.25;
  if (criteria.unitType && !project.unitTypes.includes(criteria.unitType)) fit -= 0.2;
  if (criteria.years && project.plan.years < criteria.years) fit -= 0.03 * (criteria.years - project.plan.years);
  if (project.delivery && project.delivery > 2028) fit -= 0.04;
  if (project.location.en !== 'New Cairo' && criteria.area === 'new_cairo') fit -= 0.04;
  if (criteria.budgetMax > 0) fit -= Math.abs(criteria.budgetMax - project.fromPrice) / criteria.budgetMax / 4;
  return Math.max(0.3, Math.min(0.99, fit));
}
