import { PropertyType } from '@prisma/client';
import {
  LeadForScoring,
  PropertyForScoring,
  scorePropertyForLead,
} from './property-scoring.util';

describe('scorePropertyForLead (Unit)', () => {
  const baseLead: LeadForScoring = {
    budgetMin: 5000000,
    budgetMax: 10000000,
    preferredAreas: ['New Cairo', 'Mostakbal City'],
    propertyType: PropertyType.APARTMENT,
  };

  const perfectProperty: PropertyForScoring = {
    priceMin: 6000000,
    priceMax: 9000000,
    propertyType: PropertyType.APARTMENT,
    isAvailable: true,
    project: {
      area: 'New Cairo',
    },
  };

  it('awards 100 score for a complete budget + area + type match', () => {
    const result = scorePropertyForLead(baseLead, perfectProperty);
    expect(result.score).toBe(100);
    expect(result.reasons).toContain('Price within budget');
    expect(result.reasons).toContain(
      'Location matches preferred area (New Cairo)',
    );
    expect(result.reasons).toContain(
      'Property type matches (APARTMENT)',
    );
  });

  it('strictly orders budget+area+type above all partial matches', () => {
    const fullMatch = scorePropertyForLead(baseLead, perfectProperty);

    // Budget + Area only (wrong type)
    const budgetAndArea = scorePropertyForLead(baseLead, {
      ...perfectProperty,
      propertyType: PropertyType.VILLA,
    });

    // Budget + Type only (wrong area)
    const budgetAndType = scorePropertyForLead(baseLead, {
      ...perfectProperty,
      project: { area: 'Sheikh Zayed' },
    });

    // Area + Type only (exceeds budget: no budget overlap)
    const areaAndType = scorePropertyForLead(baseLead, {
      ...perfectProperty,
      priceMin: 12000000,
      priceMax: 15000000,
    });

    // None match
    const noMatch = scorePropertyForLead(baseLead, {
      ...perfectProperty,
      priceMin: 15000000,
      priceMax: 20000000,
      propertyType: PropertyType.CHALET,
      project: { area: 'North Coast' },
    });

    expect(fullMatch.score).toBe(100);
    expect(budgetAndArea.score).toBe(80);
    expect(budgetAndType.score).toBe(70);
    expect(areaAndType.score).toBe(50);
    expect(noMatch.score).toBe(0);

    expect(fullMatch.score).toBeGreaterThan(budgetAndArea.score);
    expect(budgetAndArea.score).toBeGreaterThan(budgetAndType.score);
    expect(budgetAndType.score).toBeGreaterThan(areaAndType.score);
    expect(areaAndType.score).toBeGreaterThan(noMatch.score);
  });

  it('awards 0 score immediately when property is unavailable', () => {
    const unavailableProperty: PropertyForScoring = {
      ...perfectProperty,
      isAvailable: false,
    };

    const result = scorePropertyForLead(baseLead, unavailableProperty);
    expect(result.score).toBe(0);
    expect(result.reasons).toEqual(['Property is not available']);
  });

  it('matches preferred area case-insensitively', () => {
    const result = scorePropertyForLead(baseLead, {
      ...perfectProperty,
      project: { area: 'new cairo' },
    });
    expect(result.score).toBe(100);
    expect(result.reasons).toContain(
      'Location matches preferred area (new cairo)',
    );
  });

  it('handles partial budget overlap with 35 points', () => {
    // Lead is 5M - 10M, property is 8M - 12M (overlaps, but exceeds max)
    const result = scorePropertyForLead(baseLead, {
      ...perfectProperty,
      priceMin: 8000000,
      priceMax: 12000000,
    });
    expect(result.score).toBe(85); // 35 + 30 + 20
    expect(result.reasons).toContain('Budget partially overlaps');
  });

  it('awards 0 budget score when property price is completely below or above lead budget', () => {
    const above = scorePropertyForLead(baseLead, {
      ...perfectProperty,
      priceMin: 12000000,
      priceMax: 15000000,
    });
    expect(above.reasons).toContain('Price exceeds budget');

    const below = scorePropertyForLead(baseLead, {
      ...perfectProperty,
      priceMin: 1000000,
      priceMax: 3000000,
    });
    expect(below.reasons).toContain('Price below budget');
  });

  it('handles lead with no budget specified gracefully', () => {
    const leadNoBudget: LeadForScoring = {
      preferredAreas: ['New Cairo'],
      propertyType: PropertyType.APARTMENT,
    };
    const result = scorePropertyForLead(leadNoBudget, perfectProperty);
    expect(result.score).toBe(75); // 25 + 30 + 20
    expect(result.reasons).toContain('No lead budget specified');
  });
});
