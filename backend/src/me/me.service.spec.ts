import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role, Seniority, User } from '@prisma/client';
import bcrypt from 'bcrypt';
import { AuthService } from '../auth/auth.service';
import { RefreshTokensRepository } from '../auth/repositories/refresh-tokens.repository';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { MeService } from './me.service';

describe('MeService', () => {
  let service: MeService;
  let mockPrisma: any;
  let mockUsersService: any;
  let mockAuthService: any;
  let mockRefreshTokensRepo: any;
  let mockConfigService: any;

  const userPassword = 'CorrectOldPassword123!';
  let passwordHash: string;

  let testUser: User;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash(userPassword, 12);
  });

  beforeEach(() => {
    testUser = {
      id: 'user-broker-1',
      email: 'broker.test@brokeriq.com',
      fullName: 'Test Broker',
      phone: '+201012345678',
      role: Role.BROKER,
      seniority: Seniority.MID,
      isActive: true,
      brokerageId: 'brokerage-1',
      teamId: 'team-1',
      failedLoginCount: 0,
      lockedUntil: null,
      passwordHash,
      passwordChangedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    mockPrisma = {
      tenant: {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            ...testUser,
            team: { id: 'team-1', name: 'Cairo Prime Team' },
          }),
          update: jest.fn().mockImplementation((args) =>
            Promise.resolve({
              ...testUser,
              ...args.data,
              team: { id: 'team-1', name: 'Cairo Prime Team' },
            }),
          ),
        },
      },
    };

    mockUsersService = {
      findById: jest.fn().mockImplementation((id) =>
        Promise.resolve(id === testUser.id ? testUser : null),
      ),
      recordFailedLogin: jest.fn().mockResolvedValue(undefined),
      resetFailedLogin: jest.fn().mockResolvedValue(undefined),
    };

    mockAuthService = {
      issueTokens: jest.fn().mockResolvedValue({
        accessToken: 'fresh-access-token',
        refreshToken: 'fresh-refresh-token',
        expiresIn: 900,
      }),
    };

    mockRefreshTokensRepo = {
      revokeAllForUser: jest.fn().mockResolvedValue(2),
    };

    mockConfigService = {
      get: jest.fn().mockImplementation((key, defaultVal) => {
        if (key === 'LOGIN_MAX_ATTEMPTS') return 5;
        if (key === 'LOGIN_LOCK_MINUTES') return 15;
        return defaultVal;
      }),
    };

    service = new MeService(
      mockPrisma as unknown as PrismaService,
      mockUsersService as unknown as UsersService,
      mockAuthService as unknown as AuthService,
      mockRefreshTokensRepo as unknown as RefreshTokensRepository,
      mockConfigService as unknown as ConfigService,
    );
  });

  describe('getProfile', () => {
    it('returns caller profile including team information', async () => {
      const profile = await service.getProfile(testUser.id);
      expect(profile.id).toBe(testUser.id);
      expect(profile.email).toBe(testUser.email);
      expect(profile.team).toEqual({
        id: 'team-1',
        name: 'Cairo Prime Team',
      });
    });
  });

  describe('updateProfile', () => {
    it('updates profile via PrismaService.tenant', async () => {
      const result = await service.updateProfile(testUser.id, {
        fullName: 'Updated Name',
        phone: '+201112345678',
      });

      expect(mockPrisma.tenant.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: testUser.id },
          data: {
            fullName: 'Updated Name',
            phone: '+201112345678',
          },
        }),
      );
      expect(result.fullName).toBe('Updated Name');
      expect(result.phone).toBe('+201112345678');
    });
  });

  describe('changePassword', () => {
    it('throws BadRequestException and records failed login when current password is wrong', async () => {
      await expect(
        service.changePassword(testUser, {
          currentPassword: 'WrongPassword999!',
          newPassword: 'BrandNewPassword123!',
        }),
      ).rejects.toThrow(new BadRequestException('Current password is incorrect'));

      expect(mockUsersService.recordFailedLogin).toHaveBeenCalledWith(
        testUser.id,
        5,
        15,
        false,
      );
    });

    it('throws BadRequestException when account is locked', async () => {
      testUser.lockedUntil = new Date(Date.now() + 10 * 60 * 1000); // locked for 10 min

      await expect(
        service.changePassword(testUser, {
          currentPassword: userPassword,
          newPassword: 'BrandNewPassword123!',
        }),
      ).rejects.toThrow(new BadRequestException('Current password is incorrect'));
    });

    it('throws BadRequestException when new password violates policy', async () => {
      await expect(
        service.changePassword(testUser, {
          currentPassword: userPassword,
          newPassword: 'short',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('successfully changes password, sets passwordChangedAt, revokes refresh tokens, and issues new tokens', async () => {
      const newPassword = 'BrandNewPassword123!';
      const res = await service.changePassword(testUser, {
        currentPassword: userPassword,
        newPassword,
      });

      // 1. Prisma user update called with new passwordHash and passwordChangedAt
      expect(mockPrisma.tenant.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: testUser.id },
          data: expect.objectContaining({
            passwordHash: expect.any(String),
            passwordChangedAt: expect.any(Date),
          }),
        }),
      );

      // Verify the new hash was bcrypt hashed
      const updateCall = mockPrisma.tenant.user.update.mock.calls[0][0];
      const matches = await bcrypt.compare(
        newPassword,
        updateCall.data.passwordHash,
      );
      expect(matches).toBe(true);

      // 2. Revoked all existing refresh tokens
      expect(mockRefreshTokensRepo.revokeAllForUser).toHaveBeenCalledWith(
        testUser.id,
      );

      // 3. Reused token issuing logic
      expect(mockAuthService.issueTokens).toHaveBeenCalledWith(
        testUser,
        undefined,
      );
      expect(res).toEqual({
        accessToken: 'fresh-access-token',
        refreshToken: 'fresh-refresh-token',
        expiresIn: 900,
      });
    });
  });
});
