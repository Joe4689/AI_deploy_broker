import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { SystemPrismaService } from '../prisma/system-prisma.service';

/**
 * UsersService is used exclusively for pre-tenant authentication lookups
 * (auth login via findByEmail, JWT strategy verification via findById,
 * and failed login counter / lockout state updates).
 * It connects through SystemPrismaService (DATABASE_ADMIN_URL).
 * Nothing else may use SystemPrismaService.
 */
function withEffectiveIsActive(
  row: (User & { brokerage: { isActive: boolean } }) | null,
): User | null {
  if (!row) return null;
  const { brokerage, ...user } = row;
  return { ...user, isActive: user.isActive && brokerage.isActive };
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: SystemPrismaService) {}

  /**
   * The returned user's `isActive` is the EFFECTIVE status: false when either the user or their
   * brokerage is deactivated. Every auth path (login, refresh, JWT validation) gates on it, so
   * deactivating a brokerage cuts off all its users without touching their rows.
   */
  async findByEmail(email: string): Promise<User | null> {
    return withEffectiveIsActive(
      await this.prisma.user.findUnique({
        where: { email },
        include: { brokerage: { select: { isActive: true } } },
      }),
    );
  }

  async findById(id: string): Promise<User | null> {
    return withEffectiveIsActive(
      await this.prisma.user.findUnique({
        where: { id },
        include: { brokerage: { select: { isActive: true } } },
      }),
    );
  }

  async recordFailedLogin(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
    hasExpiredLock = false,
  ): Promise<void> {
    if (hasExpiredLock) {
      await this.resetFailedLogin(userId);
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginCount: { increment: 1 },
      },
      select: {
        failedLoginCount: true,
      },
    });

    if (updated.failedLoginCount >= maxAttempts) {
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          lockedUntil: new Date(Date.now() + lockMinutes * 60 * 1000),
        },
      });
    }
  }

  async resetFailedLogin(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
  }
}
