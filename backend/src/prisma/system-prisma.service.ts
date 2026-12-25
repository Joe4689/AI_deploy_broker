import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

/**
 * SystemPrismaService connects using DATABASE_ADMIN_URL (database owner / admin role).
 *
 * RESTRICTION: This provider is strictly reserved for pre-tenant auth lookups:
 * 1. UsersService.findByEmail (during login)
 * 2. UsersService.findById (during JWT strategy validation and refresh token verification)
 * 3. RefreshTokensRepository (refresh token lookup, creation, rotation, and revocation)
 * 4. BrokeragesDirectory.listActiveIds / listAllIds (pre-tenant brokerage id listing for reminder
 *    generation and the notification retention purge; ids only)
 * Nothing else may use it. All tenant-scoped operations must use PrismaService.tenant.
 */
@Injectable()
export class SystemPrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly pool?: Pool;

  constructor(configService: ConfigService) {
    const connectionString = configService.get<string>('DATABASE_ADMIN_URL');
    if (!connectionString) {
      throw new Error(
        'DATABASE_ADMIN_URL is not configured for SystemPrismaService',
      );
    }
    const pool = new Pool({ connectionString });
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
    // An idle connection killed by the server (restart, failover) must not crash the process:
    // pg drops it from the pool, we log it, and the next query opens a new one.
    pool.on('error', (error) => {
      new Logger(SystemPrismaService.name).warn(
        `Idle database connection error: ${error.message}`,
      );
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
    if (this.pool) {
      await this.pool.end();
    }
  }
}
