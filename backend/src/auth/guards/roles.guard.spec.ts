import { jest } from '@jest/globals';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  let rolesGuard: RolesGuard;
  let reflector: { getAllAndOverride: jest.Mock };

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    };
    rolesGuard = new RolesGuard(reflector as unknown as Reflector);
  });

  const createMockContext = (user?: { role: Role }): ExecutionContext => {
    return {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: jest.fn().mockReturnValue({
        getRequest: jest.fn().mockReturnValue({ user }),
      }),
    } as unknown as ExecutionContext;
  };

  it('should allow access when no roles are declared (no-op)', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    const context = createMockContext({ role: Role.BROKER });

    const result = rolesGuard.canActivate(context);

    expect(result).toBe(true);
  });

  it('should allow access when roles array is empty', () => {
    reflector.getAllAndOverride.mockReturnValue([]);
    const context = createMockContext({ role: Role.BROKER });

    const result = rolesGuard.canActivate(context);

    expect(result).toBe(true);
  });

  it('should allow access when user role matches one of the declared roles', () => {
    reflector.getAllAndOverride.mockReturnValue([
      Role.SALES_MANAGER,
      Role.TEAM_LEADER,
    ]);
    const context = createMockContext({ role: Role.TEAM_LEADER });

    const result = rolesGuard.canActivate(context);

    expect(result).toBe(true);
  });

  it('should deny access when user role does not match declared roles', () => {
    reflector.getAllAndOverride.mockReturnValue([Role.SALES_MANAGER]);
    const context = createMockContext({ role: Role.BROKER });

    const result = rolesGuard.canActivate(context);

    expect(result).toBe(false);
  });

  it('should deny access when user is not present on the request', () => {
    reflector.getAllAndOverride.mockReturnValue([Role.BROKER]);
    const context = createMockContext(undefined);

    const result = rolesGuard.canActivate(context);

    expect(result).toBe(false);
  });
});
