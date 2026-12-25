import { jest } from '@jest/globals';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClsService } from 'nestjs-cls';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let reflector: { getAllAndOverride: jest.Mock };
  let cls: { set: jest.Mock; get: jest.Mock };

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    };
    cls = {
      set: jest.fn(),
      get: jest.fn(),
    };
    guard = new JwtAuthGuard(
      reflector as unknown as Reflector,
      cls as unknown as ClsService,
    );
  });

  const mockContext: ExecutionContext = {
    getHandler: jest.fn(),
    getClass: jest.fn(),
    switchToHttp: jest.fn(),
  } as unknown as ExecutionContext;

  it('should return true if route is marked as @Public()', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);

    const result = await guard.canActivate(mockContext);

    expect(result).toBe(true);
    expect(cls.set).not.toHaveBeenCalled();
  });
});
