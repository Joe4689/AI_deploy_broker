import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma, RefreshToken } from '@prisma/client';
import { SystemPrismaService } from '../../prisma/system-prisma.service';

export interface CreateRefreshTokenData {
  userId: string;
  brokerageId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  userAgent?: string | null;
  ip?: string | null;
}

function toCreateInput(
  data: CreateRefreshTokenData,
): Prisma.RefreshTokenUncheckedCreateInput {
  return {
    userId: data.userId,
    brokerageId: data.brokerageId,
    tokenHash: data.tokenHash,
    familyId: data.familyId,
    expiresAt: data.expiresAt,
    userAgent: data.userAgent ?? null,
    ip: data.ip ?? null,
  };
}

@Injectable()
export class RefreshTokensRepository {
  constructor(private readonly prisma: SystemPrismaService) {}

  async create(data: CreateRefreshTokenData): Promise<RefreshToken> {
    return this.prisma.refreshToken.create({ data: toCreateInput(data) });
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshToken | null> {
    return this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
  }

  async revokeFamily(familyId: string): Promise<number> {
    const result = await this.prisma.refreshToken.updateMany({
      where: {
        familyId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
    return result.count;
  }

  async rotateToken(
    oldTokenId: string,
    newTokenData: CreateRefreshTokenData,
  ): Promise<RefreshToken> {
    const now = new Date();
    let isReused = false;

    try {
      return await this.prisma.$transaction(async (tx) => {
        // 1. Atomically revoke old token; if count === 0, it was already revoked
        const updateResult = await tx.refreshToken.updateMany({
          where: {
            id: oldTokenId,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
          },
        });

        if (updateResult.count === 0) {
          isReused = true;
          throw new UnauthorizedException('Invalid refresh token');
        }

        // 2. Create the replacement token
        const newToken = await tx.refreshToken.create({
          data: toCreateInput(newTokenData),
        });

        // 3. Set replacedById on the revoked old token
        await tx.refreshToken.update({
          where: { id: oldTokenId },
          data: {
            replacedById: newToken.id,
          },
        });

        return newToken;
      });
    } catch (err) {
      if (isReused) {
        // Outside the rolled back transaction: revoke the entire family (reuse detection)
        await this.revokeFamily(newTokenData.familyId);
      }
      throw err;
    }
  }

  async revokeAllForUser(userId: string): Promise<number> {
    const result = await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
    return result.count;
  }
}
