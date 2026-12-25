import { AsyncLocalStorage } from 'node:async_hooks';
import { execSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { ConfigService } from '@nestjs/config';
import { LeadScoreState, ScoringTrigger } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { Pool } from 'pg';
import { PrismaService } from '../src/prisma/prisma.service';
import { SystemPrismaService } from '../src/prisma/system-prisma.service';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Multi-Tenant Row-Level Security Isolation (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let prismaService: PrismaService;
  let systemPrismaService: SystemPrismaService;
  let clsService: ClsService;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');

  beforeAll(async () => {
    // 1. Find a free port
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    port = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    // 2. Boot embedded Postgres on the free port
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-int-test-'));
    pg = new EmbeddedPostgres({
      databaseDir: dbDir,
      port,
      persistent: false,
      onLog: () => {},
      onError: () => {},
    });
    await pg.initialise();
    await pg.start();

    superuserUrl = `postgresql://postgres:password@127.0.0.1:${port}/postgres?schema=public`;
    ownerUrl = `postgresql://brokeriq_owner:${ownerPassword}@127.0.0.1:${port}/postgres?schema=public`;
    appUrl = `postgresql://brokeriq_app_login:${appPassword}@127.0.0.1:${port}/postgres?schema=public`;

    // 3. Setup non-superuser owner role (brokeriq_owner: NOSUPERUSER NOBYPASSRLS CREATEROLE)
    const superuserPool = new Pool({ connectionString: superuserUrl });
    await superuserPool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'brokeriq_owner') THEN
          CREATE ROLE brokeriq_owner WITH LOGIN PASSWORD '${ownerPassword}' NOSUPERUSER NOBYPASSRLS CREATEROLE;
        END IF;
      END $$;

      GRANT ALL ON DATABASE postgres TO brokeriq_owner;
      GRANT ALL ON SCHEMA public TO brokeriq_owner;
      ALTER SCHEMA public OWNER TO brokeriq_owner;
    `);
    await superuserPool.end();

    // 4. Run migrations AS NON-SUPERUSER OWNER (DATABASE_ADMIN_URL = ownerUrl)
    execSync('npx prisma migrate deploy', {
      env: {
        ...process.env,
        DATABASE_ADMIN_URL: ownerUrl,
        DATABASE_URL: ownerUrl,
      },
      stdio: 'ignore',
    });

    // 5. Run create-app-login-role.sql equivalent as the non-superuser owner
    const ownerPool = new Pool({ connectionString: ownerUrl });
    await ownerPool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'brokeriq_app_login') THEN
          CREATE ROLE brokeriq_app_login WITH LOGIN;
        END IF;
      END $$;
      ALTER ROLE brokeriq_app_login WITH LOGIN PASSWORD '${appPassword}';
      GRANT brokeriq_app TO brokeriq_app_login;
    `);

    // 6. Seed two brokerages and sample data minimally AS NON-SUPERUSER OWNER
    await ownerPool.query(`
      INSERT INTO brokerages (id, name, slug, "updatedAt") VALUES
        ('brk-tenant-a', 'Brokerage Alpha', 'brk-alpha', NOW()),
        ('brk-tenant-b', 'Brokerage Beta', 'brk-beta', NOW());

      INSERT INTO users (id, email, "passwordHash", "fullName", role, "brokerageId", "updatedAt") VALUES
        ('usr-broker-a', 'broker.a@alpha.com', 'hashA', 'Broker A', 'BROKER', 'brk-tenant-a', NOW()),
        ('usr-broker-b', 'broker.b@beta.com', 'hashB', 'Broker B', 'BROKER', 'brk-tenant-b', NOW());

      INSERT INTO leads (id, "fullName", "phoneEncrypted", "phoneHash", "brokerageId", "assignedToId", "updatedAt") VALUES
        ('lead-tenant-a-1', 'Lead Alpha One', 'v1:encA1', 'hashA1', 'brk-tenant-a', 'usr-broker-a', NOW()),
        ('lead-tenant-a-2', 'Lead Alpha Two', 'v1:encA2', 'hashA2', 'brk-tenant-a', 'usr-broker-a', NOW()),
        ('lead-tenant-b-1', 'Lead Beta One', 'v1:encB1', 'hashB1', 'brk-tenant-b', 'usr-broker-b', NOW()),
        ('lead-tenant-b-2', 'Lead Beta Two', 'v1:encB2', 'hashB2', 'brk-tenant-b', 'usr-broker-b', NOW());
    `);
    await ownerPool.end();

    // 7. Instantiate PrismaService connecting as brokeriq_app_login (RLS enforced)
    clsService = new ClsService(new AsyncLocalStorage());
    const appConfigService = {
      get: (key: string) => {
        if (key === 'DATABASE_URL') return appUrl;
        return undefined;
      },
    } as unknown as ConfigService;

    prismaService = new PrismaService(appConfigService, clsService);
    await prismaService.$connect();

    // 8. Instantiate SystemPrismaService connecting as brokeriq_owner (pre-tenant lookups)
    const ownerConfigService = {
      get: (key: string) => {
        if (key === 'DATABASE_ADMIN_URL') return ownerUrl;
        return undefined;
      },
    } as unknown as ConfigService;

    systemPrismaService = new SystemPrismaService(ownerConfigService);
    await systemPrismaService.$connect();
  }, 60000);

  afterAll(async () => {
    if (prismaService) {
      await prismaService.onModuleDestroy();
    }
    if (systemPrismaService) {
      await systemPrismaService.onModuleDestroy();
    }
    if (pg) {
      await pg.stop();
    }
    if (dbDir && fs.existsSync(dbDir)) {
      fs.rmSync(dbDir, { recursive: true, force: true });
    }
  });

  it('(1) leads.findMany via PrismaService.tenant with CLS set to brokerage A returns only A leads', async () => {
    await clsService.run(async () => {
      clsService.set('brokerageId', 'brk-tenant-a');
      clsService.set('userId', 'usr-broker-a');

      const leads = await prismaService.tenant.lead.findMany();

      expect(leads.length).toBe(2);
      expect(leads.map((l) => l.id).sort()).toEqual([
        'lead-tenant-a-1',
        'lead-tenant-a-2',
      ]);
      expect(leads.every((l) => l.brokerageId === 'brk-tenant-a')).toBe(true);
      expect(leads.some((l) => l.brokerageId === 'brk-tenant-b')).toBe(false);
    });
  });

  it('(2) findUnique of a B lead id via PrismaService.tenant with CLS set to brokerage A returns null', async () => {
    await clsService.run(async () => {
      clsService.set('brokerageId', 'brk-tenant-a');

      const leadB = await prismaService.tenant.lead.findUnique({
        where: { id: 'lead-tenant-b-1' },
      });

      expect(leadB).toBeNull();
    });
  });

  it('(3) creating a lead with brokerageId of B while tenant is A is rejected by RLS', async () => {
    await clsService.run(async () => {
      clsService.set('brokerageId', 'brk-tenant-a');

      await expect(
        prismaService.tenant.lead.create({
          data: {
            id: 'lead-tenant-b-injected',
            fullName: 'Cross-Tenant Malicious Lead',
            phoneEncrypted: 'v1:phone',
            phoneHash: 'hash',
            brokerageId: 'brk-tenant-b',
          },
        }),
      ).rejects.toThrow();
    });
  });

  it('(4) using the app connection WITHOUT the tenant setting returns zero rows and missing CLS throws', async () => {
    // A. Direct model query on the app connection with no set_config executes under RLS where
    // current_setting('app.brokerage_id', true) is NULL, returning 0 rows
    const unscopedLeads = await prismaService.lead.findMany();
    expect(unscopedLeads).toEqual([]);

    // B. Accessing prismaService.tenant without brokerageId in CLS throws ForbiddenException
    expect(() => prismaService.tenant).toThrow();
  });

  it('(5) non-superuser owner (SystemPrismaService) finds user by email with no tenant setting, while app role sees zero rows', async () => {
    // A. SystemPrismaService connects as non-superuser table owner (brokeriq_owner).
    // Because FORCE RLS was removed, the table owner naturally bypasses RLS for pre-tenant authentication.
    const user = await systemPrismaService.user.findUnique({
      where: { email: 'broker.a@alpha.com' },
    });
    expect(user).not.toBeNull();
    expect(user?.id).toBe('usr-broker-a');
    expect(user?.brokerageId).toBe('brk-tenant-a');

    // B. The app connection (brokeriq_app_login) with no tenant setting set still sees 0 users under RLS
    const appUsers = await prismaService.user.findMany();
    expect(appUsers).toEqual([]);
  });

  it('(6) tenantTransaction creates multiple rows atomically, rolls back on error, and scopes reads to tenant', async () => {
    await clsService.run(async () => {
      clsService.set('brokerageId', 'brk-tenant-a');

      // A. Atomic rollback: create two leads and throw -> neither persists
      await expect(
        prismaService.tenantTransaction(async (tx) => {
          await tx.lead.create({
            data: {
              id: 'lead-atomic-1',
              fullName: 'Atomic Lead 1',
              phoneEncrypted: 'v1:phone1',
              phoneHash: 'hash1',
              brokerageId: 'brk-tenant-a',
            },
          });
          await tx.lead.create({
            data: {
              id: 'lead-atomic-2',
              fullName: 'Atomic Lead 2',
              phoneEncrypted: 'v1:phone2',
              phoneHash: 'hash2',
              brokerageId: 'brk-tenant-a',
            },
          });
          throw new Error('Transaction deliberate rollback');
        }),
      ).rejects.toThrow('Transaction deliberate rollback');

      // Verify neither row persisted
      const check1 = await prismaService.tenant.lead.findUnique({
        where: { id: 'lead-atomic-1' },
      });
      const check2 = await prismaService.tenant.lead.findUnique({
        where: { id: 'lead-atomic-2' },
      });
      expect(check1).toBeNull();
      expect(check2).toBeNull();

      // B. Scoped reads inside tenantTransaction see only tenant A rows
      await prismaService.tenantTransaction(async (tx) => {
        const txLeads = await tx.lead.findMany();
        expect(txLeads.length).toBe(2);
        expect(txLeads.every((l) => l.brokerageId === 'brk-tenant-a')).toBe(true);
        expect(txLeads.some((l) => l.brokerageId === 'brk-tenant-b')).toBe(false);

        const txLeadB = await tx.lead.findUnique({
          where: { id: 'lead-tenant-b-1' },
        });
        expect(txLeadB).toBeNull();
      });
    });
  });

  it('(7) scoring runs and lead scores are isolated, consistent and removed with their lead', async () => {
    const leadId = 'lead-scored-a';
    const scoreOf = (runId: string, state: LeadScoreState, score: number | null) => ({
      brokerageId: 'brk-tenant-a',
      leadId,
      runId,
      state,
      score,
      contributions: [],
      features: {},
      rulesVersion: 'test',
    });

    const scoreId = await clsService.run(async () => {
      clsService.set('brokerageId', 'brk-tenant-a');
      const db = prismaService.tenant;
      await db.lead.create({
        data: {
          id: leadId,
          fullName: 'Scored Lead',
          phoneEncrypted: 'v1:phone',
          phoneHash: 'hash',
          brokerageId: 'brk-tenant-a',
        },
      });
      const newRun = () =>
        db.scoringRun.create({
          data: {
            brokerageId: 'brk-tenant-a',
            trigger: ScoringTrigger.MANUAL,
            startedById: 'usr-broker-a',
            assigneeIds: ['usr-broker-a'],
          },
        });
      const first = await newRun();
      const second = await newRun();

      // The number must agree with the state
      for (const [state, score] of [
        [LeadScoreState.SCORED, null],
        [LeadScoreState.SCORED, 101],
        [LeadScoreState.DO_NOT_CONTACT, 5],
        [LeadScoreState.NO_MESSAGES, 50],
      ] as const) {
        await expect(
          db.leadScore.create({ data: scoreOf(first.id, state, score) }),
        ).rejects.toThrow('lead_scores_score_matches_state');
      }

      const score = await db.leadScore.create({
        data: scoreOf(first.id, LeadScoreState.SCORED, 68),
      });
      await db.leadScore.create({
        data: scoreOf(second.id, LeadScoreState.NO_MESSAGES, null),
      });
      // One score per lead in a run
      await expect(
        db.leadScore.create({
          data: scoreOf(first.id, LeadScoreState.SCORED, 70),
        }),
      ).rejects.toMatchObject({ code: 'P2002' });

      await db.lead.update({
        where: { id: leadId },
        data: { currentScoreId: score.id, score: 68 },
      });
      return score.id;
    });

    await clsService.run(async () => {
      clsService.set('brokerageId', 'brk-tenant-b');
      const db = prismaService.tenant;
      expect(await db.scoringRun.findMany()).toEqual([]);
      expect(
        await db.leadScore.findUnique({ where: { id: scoreId } }),
      ).toBeNull();
      await expect(
        db.scoringRun.create({
          data: { brokerageId: 'brk-tenant-a', trigger: ScoringTrigger.MANUAL },
        }),
      ).rejects.toThrow('row-level security');
    });

    await clsService.run(async () => {
      clsService.set('brokerageId', 'brk-tenant-a');
      const db = prismaService.tenant;
      // The lead points at a score that is deleted with it
      await db.lead.delete({ where: { id: leadId } });
      expect(await db.leadScore.count()).toBe(0);
      expect(await db.scoringRun.count()).toBe(2);
    });
  });
});
