import {
  ForbiddenException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { ClsService } from 'nestjs-cls';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly pool?: Pool;
  private readonly tenantClients = new Map<
    string,
    ReturnType<PrismaService['buildTenantClient']>
  >();

  constructor(
    configService: ConfigService,
    private readonly cls: ClsService,
  ) {
    const connectionString = configService.get<string>('DATABASE_URL');
    const pool = new Pool({ connectionString });
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
    // An idle connection killed by the server (restart, failover) must not crash the process:
    // pg drops it from the pool, we log it, and the next query opens a new one.
    pool.on('error', (error) => {
      new Logger(PrismaService.name).warn(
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

  private getClsBrokerageId(): string {
    const brokerageId = this.cls.get<string>('brokerageId');
    if (!brokerageId) {
      throw new ForbiddenException(
        'Tenant context missing: brokerageId not found in CLS context',
      );
    }
    return brokerageId;
  }

  /**
   * Returns a tenant-scoped Prisma client extension enforcing PostgreSQL Row-Level Security.
   * Throws ForbiddenException if no brokerageId is found in CLS context.
   * Note: Each model operation is executed in its own batch transaction.
   * For multi-statement writes, use tenantTransaction.
   */
  get tenant() {
    const brokerageId = this.getClsBrokerageId();
    return this.withTenant(brokerageId);
  }

  /**
   * Creates a Prisma client extension scoped to the provided brokerageId.
   * Uses the explicit brokerageId argument only.
   * Parameterized via Prisma tagged template `SELECT set_config(...)` inside a batch transaction.
   */
  withTenant(brokerageId: string) {
    if (!brokerageId) {
      throw new ForbiddenException(
        'Tenant context missing: brokerageId is required',
      );
    }

    // One extended client per brokerage, built on first use (the tenant getter runs per query)
    let client = this.tenantClients.get(brokerageId);
    if (!client) {
      client = this.buildTenantClient(brokerageId);
      this.tenantClients.set(brokerageId, client);
    }
    return client;
  }

  private buildTenantClient(brokerageId: string) {
    return this.$extends({
      query: {
        $allModels: {
          $allOperations: async ({ args, query }) => {
            const [, result] = await this.$transaction([
              this
                .$executeRaw`SELECT set_config('app.brokerage_id', ${brokerageId}, true)`,
              query(args),
            ]);
            return result;
          },
        },
      },
    });
  }

  /**
   * Opens one interactive transaction on the base client, sets 'app.brokerage_id' first via tagged template,
   * then calls fn(tx) using the brokerageId from CLS context.
   * Throws ForbiddenException if no brokerageId is found in CLS context.
   */
  async tenantTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: {
      maxWait?: number;
      timeout?: number;
      isolationLevel?: Prisma.TransactionIsolationLevel;
    },
  ): Promise<T> {
    const brokerageId = this.getClsBrokerageId();
    return this.tenantTransactionFor(brokerageId, fn, options);
  }

  /**
   * Opens one interactive transaction on the base client, sets 'app.brokerage_id' first via tagged template,
   * then calls fn(tx) using an explicit brokerageId (for background jobs without CLS context).
   */
  async tenantTransactionFor<T>(
    brokerageId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: {
      maxWait?: number;
      timeout?: number;
      isolationLevel?: Prisma.TransactionIsolationLevel;
    },
  ): Promise<T> {
    if (!brokerageId) {
      throw new ForbiddenException(
        'Tenant context missing: brokerageId is required',
      );
    }

    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.brokerage_id', ${brokerageId}, true)`;
      return fn(tx);
    }, options);
  }
}
