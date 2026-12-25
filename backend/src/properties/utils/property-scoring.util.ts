import { PropertyType } from '@prisma/client';

export interface LeadForScoring {
  budgetMin?: number | { toString(): string } | null;
  budgetMax?: number | { toString(): string } | null;
  preferredAreas?: string[];
  propertyType?: PropertyType | null;
}

export interface PropertyForScoring {
  priceMin: number | { toString(): string };
  priceMax: number | { toString(): string };
  propertyType: PropertyType;
  isAvailable: boolean;
  project: {
    area: string;
  };
}

export interface PropertyScoreResult {
  score: number;
  reasons: string[];
}

/**
 * Pure function scoring a property for a given lead on a 0..100 scale.
 * Weights:
 * - Budget overlap (strongest): up to 50 points
 * - Area in lead.preferredAreas (case-insensitive): 30 points
 * - PropertyType match: 20 points
 * Availability is strictly required (0 if unavailable).
 */
export function scorePropertyForLead(
  lead: LeadForScoring,
  property: PropertyForScoring,
): PropertyScoreResult {
  // 1. Availability is required
  if (!property.isAvailable) {
    return {
      score: 0,
      reasons: ['Property is not available'],
    };
  }

  const reasons: string[] = [];
  let budgetScore = 0;
  let areaScore = 0;
  let typeScore = 0;

  // 2. Budget Overlap (strongest: max 50 points)
  const pMin = Number(property.priceMin);
  const pMax = Number(property.priceMax);
  const lMin = lead.budgetMin != null ? Number(lead.budgetMin) : null;
  const lMax = lead.budgetMax != null ? Number(lead.budgetMax) : null;

  if (lMin !== null || lMax !== null) {
    const minOverlap = lMax === null || pMin <= lMax;
    const maxOverlap = lMin === null || pMax >= lMin;
    const hasOverlap = minOverlap && maxOverlap;

    if (hasOverlap) {
      const fullyWithin =
        (lMin === null || pMin >= lMin) && (lMax === null || pMax <= lMax);
      if (fullyWithin) {
        budgetScore = 50;
        reasons.push('Price within budget');
      } else {
        budgetScore = 35;
        reasons.push('Budget partially overlaps');
      }
    } else if (lMax !== null && pMin > lMax) {
      reasons.push('Price exceeds budget');
    } else if (lMin !== null && pMax < lMin) {
      reasons.push('Price below budget');
    }
  } else {
    // If no budget specified by the lead, award neutral partial score
    budgetScore = 25;
    reasons.push('No lead budget specified');
  }

  // 3. Area match (30 points)
  if (lead.preferredAreas && lead.preferredAreas.length > 0) {
    const propArea = property.project.area.trim().toLowerCase();
    const matchesArea = lead.preferredAreas.some(
      (a) => a.trim().toLowerCase() === propArea,
    );

    if (matchesArea) {
      areaScore = 30;
      reasons.push(`Location matches preferred area (${property.project.area})`);
    }
  }

  // 4. Property type match (20 points)
  if (lead.propertyType === property.propertyType) {
    typeScore = 20;
    reasons.push(`Property type matches (${property.propertyType})`);
  }

  const totalScore = Math.min(100, Math.max(0, budgetScore + areaScore + typeScore));

  return {
    score: totalScore,
    reasons,
  };
}
