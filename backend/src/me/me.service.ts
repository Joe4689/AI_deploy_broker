import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, User } from '@prisma/client';
import bcrypt from 'bcrypt';
import { AuthService } from '../auth/auth.service';
import { RefreshResponseDto } from '../auth/dto/auth-response.dto';
import { RefreshTokensRepository } from '../auth/repositories/refresh-tokens.repository';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ProfileResponseDto } from './dto/profile-response.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { validateNewPassword } from './utils/password-policy.util';

/** Team relations ProfileResponseDto.fromUserWithTeam reads (member team or led team). */
const PROFILE_INCLUDE = {
  team: { select: { id: true, name: true } },
  ledTeam: { select: { id: true, name: true } },
} satisfies Prisma.UserInclude;

@Injectable()
export class MeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
    private readonly refreshTokensRepo: RefreshTokensRepository,
    private readonly configService: ConfigService,
  ) {}

  async getProfile(userId: string): Promise<ProfileResponseDto> {
    const user = await this.prisma.tenant.user.findUnique({
      where: { id: userId },
      include: PROFILE_INCLUDE,
    });

    if (!user) {
      throw new NotFoundException('User profile not found');
    }

    return ProfileResponseDto.fromUserWithTeam(user);
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<ProfileResponseDto> {
    const updated = await this.prisma.tenant.user.update({
      where: { id: userId },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      },
      include: PROFILE_INCLUDE,
    });

    return ProfileResponseDto.fromUserWithTeam(updated);
  }

  async changePassword(
    currentUser: User,
    dto: ChangePasswordDto,
    context?: { ip?: string; userAgent?: string },
  ): Promise<RefreshResponseDto> {
    const user = await this.usersService.findById(currentUser.id);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found or inactive');
    }

    const now = new Date();
    const isLocked = Boolean(user.lockedUntil && user.lockedUntil > now);

    if (isLocked) {
      await bcrypt.compare(dto.currentPassword, user.passwordHash);
      throw new BadRequestException('Current password is incorrect');
    }

    const isPasswordValid = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );

    const maxAttempts = this.configService.get<number>(
      'LOGIN_MAX_ATTEMPTS',
      5,
    );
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
      throw new BadRequestException('Current password is incorrect');
    }

    const policy = validateNewPassword(
      dto.newPassword,
      dto.currentPassword,
      user.email,
    );
    if (!policy.valid) {
      throw new BadRequestException(policy.reason);
    }

    if (user.failedLoginCount > 0 || user.lockedUntil !== null) {
      await this.usersService.resetFailedLogin(user.id);
    }

    const newPasswordHash = await bcrypt.hash(dto.newPassword, 12);
    const passwordChangedAt = new Date();

    await this.prisma.tenant.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newPasswordHash,
        passwordChangedAt,
      },
    });

    await this.refreshTokensRepo.revokeAllForUser(user.id);

    return this.authService.issueTokens(user, context);
  }
}
