import * as crypto from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { User } from '@prisma/client';
import bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { UserResponseDto } from '../users/dto/user-response.dto';
import { LoginDto } from './dto/login.dto';
import { LoginResponseDto, RefreshResponseDto } from './dto/auth-response.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { LogoutDto } from './dto/logout.dto';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { RefreshTokensRepository } from './repositories/refresh-tokens.repository';

export interface RequestContext {
  ip?: string;
  userAgent?: string;
}

// Constant dummy hash (cost factor 12) for timing attack prevention
export const DUMMY_PASSWORD_HASH =
  '$2b$12$e80y6mBv4t5UaXf7Qz6/Me9yZ3pY1.N0b3aQ.kR2fN3L5rS1b0zCW';

export function parseDurationToSeconds(duration: string | number): number {
  if (typeof duration === 'number') return duration;
  const match = duration.match(/^(\d+)([smhd])?$/);
  if (!match) return 900;
  const val = parseInt(match[1], 10);
  const unit = match[2];
  switch (unit) {
    case 's':
      return val;
    case 'm':
      return val * 60;
    case 'h':
      return val * 3600;
    case 'd':
      return val * 86400;
    default:
      return val;
  }
}

function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateRefreshToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  return { rawToken, tokenHash: hashRefreshToken(rawToken) };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly refreshTokensRepo: RefreshTokensRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private getAccessTokenExpiresInSeconds(): number {
    const raw = this.configService.get<string | number>(
      'JWT_EXPIRES_IN',
      '15m',
    );
    return parseDurationToSeconds(raw);
  }

  private getRefreshTokenExpiresAt(): Date {
    const ttlDays = this.configService.get<number>(
      'REFRESH_TOKEN_TTL_DAYS',
      30,
    );
    return new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  }

  private signAccessToken(
    user: Pick<User, 'id' | 'brokerageId' | 'role'>,
  ): string {
    const payload: JwtPayload = {
      sub: user.id,
      brokerageId: user.brokerageId,
      role: user.role,
    };
    return this.jwtService.sign(payload);
  }

  /** Issues a fresh access token and a new refresh-token family (login, password change). */
  async issueTokens(
    user: Pick<User, 'id' | 'brokerageId' | 'role'>,
    context?: RequestContext,
  ): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
    const accessToken = this.signAccessToken(user);
    const { rawToken, tokenHash } = generateRefreshToken();

    await this.refreshTokensRepo.create({
      userId: user.id,
      brokerageId: user.brokerageId,
      tokenHash,
      familyId: crypto.randomUUID(),
      expiresAt: this.getRefreshTokenExpiresAt(),
      ip: context?.ip,
      userAgent: context?.userAgent,
    });

    return {
      accessToken,
      refreshToken: rawToken,
      expiresIn: this.getAccessTokenExpiresInSeconds(),
    };
  }

  async login(
    loginDto: LoginDto,
    context?: RequestContext,
  ): Promise<LoginResponseDto> {
    const user = await this.usersService.findByEmail(loginDto.email);

    if (!user) {
      await bcrypt.compare(loginDto.password, DUMMY_PASSWORD_HASH);
      throw new UnauthorizedException('Invalid credentials');
    }

    const now = new Date();
    const isLocked = Boolean(user.lockedUntil && user.lockedUntil > now);

    if (isLocked || !user.isActive) {
      await bcrypt.compare(loginDto.password, user.passwordHash);
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user.passwordHash,
    );

    const maxAttempts = this.configService.get<number>('LOGIN_MAX_ATTEMPTS', 5);
    const lockMinutes = this.configService.get<number>(
      'LOGIN_LOCK_MINUTES',
      15,
    );

    if (!isPasswordValid) {
      const hasExpiredLock = Boolean(
        user.lockedUntil && user.lockedUntil <= now,
      );
      await this.usersService.recordFailedLogin(
        user.id,
        maxAttempts,
        lockMinutes,
        hasExpiredLock,
      );
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.failedLoginCount > 0 || user.lockedUntil !== null) {
      await this.usersService.resetFailedLogin(user.id);
    }

    return {
      ...(await this.issueTokens(user, context)),
      user: UserResponseDto.fromUser(user),
    };
  }

  async refresh(
    refreshTokenDto: RefreshTokenDto,
    context?: RequestContext,
  ): Promise<RefreshResponseDto> {
    const token = await this.refreshTokensRepo.findByTokenHash(
      hashRefreshToken(refreshTokenDto.refreshToken),
    );

    if (!token) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (token.revokedAt !== null) {
      // Reuse detection: revoke the entire token family
      await this.refreshTokensRepo.revokeFamily(token.familyId);
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (token.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.usersService.findById(token.userId);

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // A refresh token issued before the last password change is dead, even if it was created
    // in the gap between the password update and the revoke-all in MeService.changePassword
    if (user.passwordChangedAt && token.createdAt < user.passwordChangedAt) {
      await this.refreshTokensRepo.revokeFamily(token.familyId);
      throw new UnauthorizedException('Invalid refresh token');
    }

    const { rawToken, tokenHash } = generateRefreshToken();

    // Atomically revoke old token and create new token in the same family
    await this.refreshTokensRepo.rotateToken(token.id, {
      userId: user.id,
      brokerageId: user.brokerageId,
      tokenHash,
      familyId: token.familyId,
      expiresAt: this.getRefreshTokenExpiresAt(),
      ip: context?.ip,
      userAgent: context?.userAgent,
    });

    return {
      accessToken: this.signAccessToken(user),
      refreshToken: rawToken,
      expiresIn: this.getAccessTokenExpiresInSeconds(),
    };
  }

  async logout(userId: string, logoutDto: LogoutDto): Promise<void> {
    const token = await this.refreshTokensRepo.findByTokenHash(
      hashRefreshToken(logoutDto.refreshToken),
    );
    if (token && token.userId === userId) {
      await this.refreshTokensRepo.revokeFamily(token.familyId);
    }
  }

  async logoutAll(userId: string): Promise<void> {
    await this.refreshTokensRepo.revokeAllForUser(userId);
  }

  async getMe(userId: string): Promise<UserResponseDto> {
    const user = await this.usersService.findById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found or inactive');
    }
    return UserResponseDto.fromUser(user);
  }
}
