import { Role } from '@prisma/client';
import {
  BROKER_CAPACITY,
  TEAM_LEADER_CAPACITY,
  capacityFor,
  medianNumber,
} from './broker-metrics.util';

describe('broker-metrics pure helpers', () => {
  it('returns role-based display capacities', () => {
    expect(capacityFor(Role.BROKER)).toBe(BROKER_CAPACITY);
    expect(capacityFor(Role.TEAM_LEADER)).toBe(TEAM_LEADER_CAPACITY);
  });

  it('computes median for empty, odd, and even arrays', () => {
    expect(medianNumber([])).toBeNull();
    expect(medianNumber([30, 10, 20])).toBe(20);
    expect(medianNumber([40, 10, 20, 30])).toBe(25);
  });
});
