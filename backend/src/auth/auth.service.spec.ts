import { jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { RefreshToken, Role, Seniority, User } from '@prisma/client';
import bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { AuthService, DUMMY_PASSWORD_HASH } from './auth.service';
import { RefreshTokensRepository } from './repositories/refresh-tokens.repository';

describe('AuthService', () => {
  let authService: AuthService;
  let usersService: {
    findByEmail: jest.Mock;
    findById: jest.Mock;
    recordFailedLogin: jest.Mock;
    resetFailedLogin: jest.Mock;
  };
  let refreshTokensRepo: {
    create: jest.Mock;
    findByTokenHash: jest.Mock;
    revokeFamily: jest.Mock;
    rotateToken: jest.Mock;
    revokeAllForUser: jest.Mock;
  };
  let jwtService: { sign: jest.Mock };
  let configService: { get: jest.Mock };
  let testPasswordHash: string;

  beforeAll(async () => {
    testPasswordHash = await bcrypt.hash('Password123!', 4);
  });

  const getMockUser = (overrides?: Partial<User>): User => ({
    id: 'user-cuid-1',
    brokerageId: 'brokerage-cuid-1',
    email: 'broker1@brokeriq.com',
    passwordHash: testPasswordHash,
    fullName: 'Amr Hassan',
    phone: '+201011110002',
    role: Role.BROKER,
    seniority: Seniority.MID,
    isActive: true,
    teamId: 'team-cuid-1',
    failedLoginCount: 0,
    lockedUntil: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });

  const getMockRefreshToken = (
    overrides?: Partial<RefreshToken>,
  ): RefreshToken => ({
    id: 'token-cuid-1',
    userId: 'user-cuid-1',
    brokerageId: 'brokerage-cuid-1',
    tokenHash: 'dummy-token-hash',
    familyId: 'family-cuid-1',
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    revokedAt: null,
    replacedById: null,
    createdAt: new Date(),
    userAgent: 'test-agent',
    ip: '127.0.0.1',
    ...overrides,
  });

  beforeEach(async () => {
    usersService = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      recordFailedLogin: jest.fn().mockResolvedValue(undefined as never),
      resetFailedLogin: jest.fn().mockResolvedValue(undefined as never),
    };

    refreshTokensRepo = {
      create: jest.fn().mockResolvedValue(getMockRefreshToken() as never),
      findByTokenHash: jest.fn(),
      revokeFamily: jest.fn().mockResolvedValue(1 as never),
      rotateToken: jest.fn().mockResolvedValue(getMockRefreshToken() as never),
      revokeAllForUser: jest.fn().mockResolvedValue(1 as never),
    };

    jwtService = {
      sign: jest.fn().mockReturnValue('mocked-jwt-token'),
    };

    configService = {
      get: jest.fn((key: string, defaultVal?: unknown) => {
        if (key === 'JWT_EXPIRES_IN') return '15m';
        if (key === 'REFRESH_TOKEN_TTL_DAYS') return 30;
        if (key === 'LOGIN_MAX_ATTEMPTS') return 5;
        if (key === 'LOGIN_LOCK_MINUTES') return 15;
        return defaultVal;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UsersService,
          useValue: usersService,
        },
        {
          provide: RefreshTokensRepository,
          useValue: refreshTokensRepo,
        },
        {
          provide: JwtService,
          useValue: jwtService,
        },
        {
          provide: ConfigService,
          useValue: configService,
        },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe('login', () => {
    it('login success: should return access token, refresh token, expiresIn, and trimmed user', async () => {
      const mockUser = getMockUser();
      usersService.findByEmail.mockResolvedValue(mockUser);

      const result = await authService.login({
        email: 'broker1@brokeriq.com',
        password: 'Password123!',
      });

      expect(result).toBeDefined();
      expect(result.accessToken).toBe('mocked-jwt-token');
      expect(result.refreshToken).toBeDefined();
      expect(typeof result.refreshToken).toBe('string');
      expect(result.expiresIn).toBe(900); // 15m in seconds
      expect(result.user).toEqual({
        id: mockUser.id,
        brokerageId: mockUser.brokerageId,
        email: mockUser.email,
        fullName: mockUser.fullName,
        phone: mockUser.phone,
        role: mockUser.role,
        seniority: mockUser.seniority,
        teamId: mockUser.teamId,
      });

      const userRecord = result.user as unknown as Record<string, unknown>;
      expect(userRecord.passwordHash).toBeUndefined();
      expect(userRecord.failedLoginCount).toBeUndefined();
      expect(userRecord.lockedUntil).toBeUndefined();
      expect(userRecord.isActive).toBeUndefined();
      expect(userRecord.createdAt).toBeUndefined();

      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: mockUser.id,
        brokerageId: mockUser.brokerageId,
        role: mockUser.role,
      });

      expect(refreshTokensRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUser.id,
          brokerageId: mockUser.brokerageId,
        }),
      );
    });

    it('login failure: should record failed login and throw generic 401', async () => {
      const mockUser = getMockUser({ failedLoginCount: 1 });
      usersService.findByEmail.mockResolvedValue(mockUser);

      await expect(
        authService.login({
          email: 'broker1@brokeriq.com',
          password: 'WrongPassword!',
        }),
      ).rejects.toThrow(new UnauthorizedException('Invalid credentials'));

      expect(usersService.recordFailedLogin).toHaveBeenCalledWith(
        mockUser.id,
        5,
        15,
        false,
      );
      expect(jwtService.sign).not.toHaveBeenCalled();
      expect(refreshTokensRepo.create).not.toHaveBeenCalled();
    });

    it('unknown email: asserts bcrypt.compare is still called with dummy hash', async () => {
      usersService.findByEmail.mockResolvedValue(null);
      const compareSpy = jest.spyOn(bcrypt, 'compare');

      await expect(
        authService.login({
          email: 'unknown@brokeriq.com',
          password: 'Password123!',
        }),
      ).rejects.toThrow(new UnauthorizedException('Invalid credentials'));

      expect(compareSpy).toHaveBeenCalledWith(
        'Password123!',
        DUMMY_PASSWORD_HASH,
      );
      expect(jwtService.sign).not.toHaveBeenCalled();
      expect(usersService.recordFailedLogin).not.toHaveBeenCalled();
    });

    it('inactive user: asserts bcrypt.compare called and returns generic 401', async () => {
      const mockUser = getMockUser({ isActive: false });
      usersService.findByEmail.mockResolvedValue(mockUser);
      const compareSpy = jest.spyOn(bcrypt, 'compare');

      await expect(
        authService.login({
          email: 'broker1@brokeriq.com',
          password: 'Password123!',
        }),
      ).rejects.toThrow(new UnauthorizedException('Invalid credentials'));

      expect(compareSpy).toHaveBeenCalledWith(
        'Password123!',
        mockUser.passwordHash,
      );
      expect(jwtService.sign).not.toHaveBeenCalled();
    });

    it('locked user: returns generic 401 without updating counter', async () => {
      const futureDate = new Date(Date.now() + 10 * 60 * 1000);
      const mockUser = getMockUser({
        failedLoginCount: 5,
        lockedUntil: futureDate,
      });
      usersService.findByEmail.mockResolvedValue(mockUser);
      const compareSpy = jest.spyOn(bcrypt, 'compare');

      await expect(
        authService.login({
          email: 'broker1@brokeriq.com',
          password: 'Password123!',
        }),
      ).rejects.toThrow(new UnauthorizedException('Invalid credentials'));

      expect(compareSpy).toHaveBeenCalledWith(
        'Password123!',
        mockUser.passwordHash,
      );
      expect(usersService.recordFailedLogin).not.toHaveBeenCalled();
      expect(jwtService.sign).not.toHaveBeenCalled();
    });

    it('lock after N failures: records failure with lock parameters', async () => {
      const mockUser = getMockUser({ failedLoginCount: 4 });
      usersService.findByEmail.mockResolvedValue(mockUser);

      await expect(
        authService.login({
          email: 'broker1@brokeriq.com',
          password: 'WrongPassword!',
        }),
      ).rejects.toThrow(new UnauthorizedException('Invalid credentials'));

      expect(usersService.recordFailedLogin).toHaveBeenCalledWith(
        mockUser.id,
        5,
        15,
        false,
      );
    });

    it('reset on success: resets counter if user previously had failed attempts', async () => {
      const mockUser = getMockUser({ failedLoginCount: 2 });
      usersService.findByEmail.mockResolvedValue(mockUser);

      const result = await authService.login({
        email: 'broker1@brokeriq.com',
        password: 'Password123!',
      });

      expect(result).toBeDefined();
      expect(usersService.resetFailedLogin).toHaveBeenCalledWith(mockUser.id);
    });
  });

  describe('refresh', () => {
    it('refresh rotation: rotates token in ONE transaction and returns new pair', async () => {
      const mockToken = getMockRefreshToken();
      const mockUser = getMockUser();

      refreshTokensRepo.findByTokenHash.mockResolvedValue(mockToken);
      usersService.findById.mockResolvedValue(mockUser);

      const result = await authService.refresh({
        refreshToken: 'valid-raw-refresh-token',
      });

      expect(result).toBeDefined();
      expect(result.accessToken).toBe('mocked-jwt-token');
      expect(result.refreshToken).toBeDefined();
      expect(result.expiresIn).toBe(900);

      expect(refreshTokensRepo.rotateToken).toHaveBeenCalledWith(
        mockToken.id,
        expect.objectContaining({
          userId: mockUser.id,
          brokerageId: mockUser.brokerageId,
          familyId: mockToken.familyId,
        }),
      );
    });

    it('reuse detection: presenting an already revoked token revokes whole family and throws 401', async () => {
      const revokedToken = getMockRefreshToken({
        revokedAt: new Date(Date.now() - 60000),
        replacedById: 'newer-token-id',
      });

      refreshTokensRepo.findByTokenHash.mockResolvedValue(revokedToken);

      await expect(
        authService.refresh({ refreshToken: 'reused-raw-refresh-token' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid refresh token'));

      expect(refreshTokensRepo.revokeFamily).toHaveBeenCalledWith(
        revokedToken.familyId,
      );
      expect(refreshTokensRepo.rotateToken).not.toHaveBeenCalled();
    });

    it('refresh token created before the last password change: revokes family and throws 401', async () => {
      const changedAt = new Date(Date.now() - 1000);
      const staleToken = getMockRefreshToken({
        createdAt: new Date(changedAt.getTime() - 1),
      });

      refreshTokensRepo.findByTokenHash.mockResolvedValue(staleToken);
      usersService.findById.mockResolvedValue(
        getMockUser({ passwordChangedAt: changedAt }),
      );

      await expect(
        authService.refresh({ refreshToken: 'stale-raw-refresh-token' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid refresh token'));

      expect(refreshTokensRepo.revokeFamily).toHaveBeenCalledWith(
        staleToken.familyId,
      );
      expect(refreshTokensRepo.rotateToken).not.toHaveBeenCalled();
    });

    it('expired token: throws 401', async () => {
      const expiredToken = getMockRefreshToken({
        expiresAt: new Date(Date.now() - 1000),
      });

      refreshTokensRepo.findByTokenHash.mockResolvedValue(expiredToken);

      await expect(
        authService.refresh({ refreshToken: 'expired-raw-token' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid refresh token'));

      expect(refreshTokensRepo.rotateToken).not.toHaveBeenCalled();
    });

    it('unknown token: throws 401', async () => {
      refreshTokensRepo.findByTokenHash.mockResolvedValue(null);

      await expect(
        authService.refresh({ refreshToken: 'unknown-raw-token' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid refresh token'));
    });

    it('inactive user on refresh: throws 401', async () => {
      const mockToken = getMockRefreshToken();
      const inactiveUser = getMockUser({ isActive: false });

      refreshTokensRepo.findByTokenHash.mockResolvedValue(mockToken);
      usersService.findById.mockResolvedValue(inactiveUser);

      await expect(
        authService.refresh({ refreshToken: 'valid-token' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid refresh token'));
    });

    it('locked user on refresh: throws 401', async () => {
      const mockToken = getMockRefreshToken();
      const lockedUser = getMockUser({
        lockedUntil: new Date(Date.now() + 5 * 60 * 1000),
      });

      refreshTokensRepo.findByTokenHash.mockResolvedValue(mockToken);
      usersService.findById.mockResolvedValue(lockedUser);

      await expect(
        authService.refresh({ refreshToken: 'valid-token' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid refresh token'));
    });
  });

  describe('logout', () => {
    it('should revoke token family if token belongs to caller', async () => {
      const mockToken = getMockRefreshToken({ userId: 'user-cuid-1' });
      refreshTokensRepo.findByTokenHash.mockResolvedValue(mockToken);

      await authService.logout('user-cuid-1', {
        refreshToken: 'valid-raw-token',
      });

      expect(refreshTokensRepo.revokeFamily).toHaveBeenCalledWith(
        mockToken.familyId,
      );
    });

    it('should not revoke family if token belongs to another user', async () => {
      const mockToken = getMockRefreshToken({ userId: 'other-user-cuid' });
      refreshTokensRepo.findByTokenHash.mockResolvedValue(mockToken);

      await authService.logout('user-cuid-1', {
        refreshToken: 'other-raw-token',
      });

      expect(refreshTokensRepo.revokeFamily).not.toHaveBeenCalled();
    });

    it('logoutAll should revoke all tokens for caller', async () => {
      await authService.logoutAll('user-cuid-1');

      expect(refreshTokensRepo.revokeAllForUser).toHaveBeenCalledWith(
        'user-cuid-1',
      );
    });
  });

  describe('getMe', () => {
    it('should return trimmed UserResponseDto when user exists and is active', async () => {
      const mockUser = getMockUser();
      usersService.findById.mockResolvedValue(mockUser);

      const result = await authService.getMe(mockUser.id);

      expect(result).toEqual({
        id: mockUser.id,
        brokerageId: mockUser.brokerageId,
        email: mockUser.email,
        fullName: mockUser.fullName,
        phone: mockUser.phone,
        role: mockUser.role,
        seniority: mockUser.seniority,
        teamId: mockUser.teamId,
      });
      const record = result as unknown as Record<string, unknown>;
      expect(record.passwordHash).toBeUndefined();
    });

    it('should throw UnauthorizedException when user does not exist', async () => {
      usersService.findById.mockResolvedValue(null);

      await expect(authService.getMe('nonexistent-id')).rejects.toThrow(
        new UnauthorizedException('User not found or inactive'),
      );
    });

    it('should throw UnauthorizedException when user is inactive', async () => {
      const mockUser = getMockUser({ isActive: false });
      usersService.findById.mockResolvedValue(mockUser);

      await expect(authService.getMe(mockUser.id)).rejects.toThrow(
        new UnauthorizedException('User not found or inactive'),
      );
    });
  });
});
