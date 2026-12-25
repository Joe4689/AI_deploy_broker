import { execSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { getCairoPeriodBounds } from '../src/dashboard/utils/period-bounds.util';
import { StorageService } from '../src/storage/storage.service';
import { getCairoTomorrowBounds } from '../src/team/metrics/team-read-metrics.util';
import { activeMinutesBetween } from '../src/team/rotation/active-minutes.util';
import { cairoQuarterStartDate } from '../src/team/targets/quarter.util';
import { FakeStorageService } from './fakes/fake-storage.service';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

/**
 * Finds a Date `d < now` such that `activeMinutesBetween(d, now) === targetMinutes`.
 */
function subtractActiveCairoMinutes(now: Date, targetMinutes: number): Date {
  let cursor = new Date(now.getTime());
  for (let steps = 0; steps < 60 * 24 * 5; steps++) {
    if (activeMinutesBetween(cursor, now) >= targetMinutes) {
      return cursor;
    }
    cursor = new Date(cursor.getTime() - 60_000);
  }
  throw new Error(`Could not find date ${targetMinutes} active minutes before ${now.toISOString()}`);
}

describe('Team Read Screens, POST /leads & AI Suggestions activityId (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let app: INestApplication;
  let ownerPool: Pool;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');
  const seedPassword = crypto.randomBytes(16).toString('hex');

  let cairoBroker1Token: string;
  let cairoLeaderToken: string;
  let alexLeaderToken: string;
  let noTeamLeaderToken: string;

  // Crafted team in Cairo brokerage (isolated from seeded Cairo Prime team)
  const craftedTeamId = 'team-cairo-crafted';
  const craftedLeaderId = 'usr-cairo-crafted-tl';
  const craftedBroker1Id = 'usr-cairo-crafted-b1';
  const craftedBroker2Id = 'usr-cairo-crafted-b2';
  let craftedLeaderToken: string;
  let craftedBroker1Token: string;

  const loginUser = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: seedPassword })
      .expect(200);
    return res.body.accessToken as string;
  };

  const insertCustomLead = async (opts: {
    id: string;
    fullName?: string;
    brokerageId?: string;
    assignedToId: string;
    assignedAt: Date;
    status?: string;
    assignedManually?: boolean;
  }) => {
    await ownerPool.query(
      `INSERT INTO leads (
         id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
         "preferredAreas", "brokerageId", "assignedToId", "assignedAt",
         "assignedManually", "createdAt", "updatedAt"
       )
       SELECT
         $1, $2, "phoneEncrypted", "phoneHash", $3::"LeadStatus", 'MEDIUM',
         ARRAY['New Cairo']::text[], $4, $5, $6, $7, NOW(), NOW()
       FROM leads WHERE id = 'clh1cairo0001000000000001'`,
      [
        opts.id,
        opts.fullName ?? 'Crafted Lead',
        opts.status ?? 'NEW',
        opts.brokerageId ?? 'brk-cairo-prime-1',
        opts.assignedToId,
        opts.assignedAt.toISOString(),
        opts.assignedManually ?? false,
      ],
    );
  };

  beforeAll(async () => {
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    port = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-team-reads-int-'));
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

    execSync('npx prisma migrate deploy', {
      env: {
        ...process.env,
        DATABASE_ADMIN_URL: ownerUrl,
        DATABASE_URL: ownerUrl,
      },
      stdio: 'ignore',
    });

    ownerPool = new Pool({ connectionString: ownerUrl });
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

    process.env.DATABASE_URL = appUrl;
    process.env.DATABASE_ADMIN_URL = ownerUrl;
    process.env.JWT_SECRET = jwtSecret;
    process.env.FIELD_ENCRYPTION_KEY = encKey;
    process.env.BLIND_INDEX_KEY = blindKey;
    process.env.SEED_USER_PASSWORD = seedPassword;
    process.env.NOTIFICATIONS_SCHEDULER_ENABLED = 'false';
    process.env.NODE_ENV = 'test';

    execSync('npx prisma db seed', {
      env: {
        ...process.env,
        DATABASE_ADMIN_URL: ownerUrl,
        DATABASE_URL: appUrl,
        SEED_USER_PASSWORD: seedPassword,
        FIELD_ENCRYPTION_KEY: encKey,
        BLIND_INDEX_KEY: blindKey,
        NOTIFICATIONS_SCHEDULER_ENABLED: 'false',
      },
      stdio: 'ignore',
    });

    const passwordHash = await bcrypt.hash(seedPassword, 10);
    await ownerPool.query(
      `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "brokerageId", "createdAt", "updatedAt")
       VALUES
         ('usr-cairo-no-team-tl', 'noteam.leader.cairo@brokeriq.com', $1, 'No Team Leader', 'TEAM_LEADER', 'SENIOR', true, 'brk-cairo-prime-1', NOW(), NOW()),
         ($2, 'crafted.leader@brokeriq.com', $1, 'Crafted Leader', 'TEAM_LEADER', 'SENIOR', true, 'brk-cairo-prime-1', '2026-01-01T00:00:00Z', NOW()),
         ($3, 'crafted.broker1@brokeriq.com', $1, 'Crafted Broker One', 'BROKER', 'MID', true, 'brk-cairo-prime-1', '2026-01-02T00:00:00Z', NOW()),
         ($4, 'crafted.broker2@brokeriq.com', $1, 'Crafted Broker Two', 'BROKER', 'JUNIOR', true, 'brk-cairo-prime-1', '2026-01-03T00:00:00Z', NOW())`,
      [passwordHash, craftedLeaderId, craftedBroker1Id, craftedBroker2Id],
    );
    await ownerPool.query(
      `INSERT INTO teams (id, name, "brokerageId", "leaderId", "createdAt", "updatedAt")
       VALUES ($1, 'Crafted Team', 'brk-cairo-prime-1', $2, NOW(), NOW())`,
      [craftedTeamId, craftedLeaderId],
    );
    await ownerPool.query(
      `UPDATE users SET "teamId" = $1 WHERE id IN ($2, $3, $4)`,
      [craftedTeamId, craftedLeaderId, craftedBroker1Id, craftedBroker2Id],
    );

    const testConfigService = {
      get: (key: string, defaultValue?: unknown) => {
        const configMap: Record<string, any> = {
          DATABASE_URL: appUrl,
          DATABASE_ADMIN_URL: ownerUrl,
          JWT_SECRET: jwtSecret,
          FIELD_ENCRYPTION_KEY: encKey,
          BLIND_INDEX_KEY: blindKey,
          SEED_USER_PASSWORD: seedPassword,
          NOTIFICATIONS_SCHEDULER_ENABLED: false,
          NODE_ENV: 'test',
          JWT_EXPIRES_IN: '15m',
          JWT_ISSUER: 'brokeriq-api',
          JWT_AUDIENCE: 'brokeriq-mobile',
          REFRESH_TOKEN_TTL_DAYS: 30,
          LOGIN_MAX_ATTEMPTS: 5,
          LOGIN_LOCK_MINUTES: 15,
          TRUST_PROXY: 0,
          PORT: port,
        };
        return configMap[key] ?? defaultValue;
      },
    };

    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ConfigService)
      .useValue(testConfigService)
      .overrideProvider(StorageService)
      .useClass(FakeStorageService)
      .compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    await app.listen(0);

    cairoBroker1Token = await loginUser('broker1.cairo@brokeriq.com');
    cairoLeaderToken = await loginUser('leader.cairo@brokeriq.com');
    alexLeaderToken = await loginUser('leader.alex@brokeriq.com');
    noTeamLeaderToken = await loginUser('noteam.leader.cairo@brokeriq.com');
    craftedLeaderToken = await loginUser('crafted.leader@brokeriq.com');
    craftedBroker1Token = await loginUser('crafted.broker1@brokeriq.com');
  }, 120000);

  afterAll(async () => {
    if (ownerPool) {
      await ownerPool.query(
        `UPDATE users SET "teamId" = NULL WHERE id IN ($1, $2, $3)`,
        [craftedLeaderId, craftedBroker1Id, craftedBroker2Id],
      );
      await ownerPool.query(`DELETE FROM teams WHERE id = $1`, [craftedTeamId]);
      await ownerPool.query(
        `DELETE FROM users WHERE id IN ('usr-cairo-no-team-tl', $1, $2, $3)`,
        [craftedLeaderId, craftedBroker1Id, craftedBroker2Id],
      );
    }
    if (app) {
      await app.close();
    }
    if (ownerPool) {
      await ownerPool.end();
    }
    if (pg) {
      await pg.stop();
    }
    if (dbDir && fs.existsSync(dbDir)) {
      fs.rmSync(dbDir, { recursive: true, force: true });
    }
  });

  describe('RBAC for /team/* read endpoints', () => {
    it('returns 403 when a BROKER calls any /team read route', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/team/overview')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);

      await request(app.getHttpServer())
        .get('/api/v1/team/attention')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);

      await request(app.getHttpServer())
        .get('/api/v1/team/brokers')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);

      await request(app.getHttpServer())
        .get('/api/v1/team/brokers/usr-cairo-broker-1')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);

      await request(app.getHttpServer())
        .get('/api/v1/team/leads')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);
    });

    it('handles TL with no team gracefully (404 on overview/broker detail, [] on attention/brokers)', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/team/overview')
        .set('Authorization', `Bearer ${noTeamLeaderToken}`)
        .expect(404);

      const attRes = await request(app.getHttpServer())
        .get('/api/v1/team/attention')
        .set('Authorization', `Bearer ${noTeamLeaderToken}`)
        .expect(200);
      expect(attRes.body).toEqual([]);

      const brokersRes = await request(app.getHttpServer())
        .get('/api/v1/team/brokers')
        .set('Authorization', `Bearer ${noTeamLeaderToken}`)
        .expect(200);
      expect(brokersRes.body).toEqual([]);

      await request(app.getHttpServer())
        .get(`/api/v1/team/brokers/${craftedBroker1Id}`)
        .set('Authorization', `Bearer ${noTeamLeaderToken}`)
        .expect(404);
    });
  });

  describe('Crafted team: overview, attention, brokers, broker detail, and /team/leads tabs', () => {
    const unrepliedLeadId = 'clh1craftlead0000000000001';
    const staleLeadId = 'clh1craftlead0000000000002';
    const freshLeadId = 'clh1craftlead0000000000003';
    const wonThisMonthLeadId = 'clh1craftlead0000000000004';
    const wonLastMonthLeadId = 'clh1craftlead0000000000005';
    const extraStaleLeadIds = [
      'clh1craftlead0000000000006',
      'clh1craftlead0000000000007',
      'clh1craftlead0000000000008',
      'clh1craftlead0000000000009',
    ];
    const leaderCapacityLeadIds = Array.from(
      { length: 13 },
      (_, i) => `clh1craftcap00000000000${String(i + 1).padStart(2, '0')}`,
    );

    const teamTargetId = 'clh1crafttarget0000000001';
    const brokerTarget1Id = 'clh1craftbt00000000000001';
    const brokerTarget2Id = 'clh1craftbt00000000000002';
    const oneOnOneId = 'clh1craft1on1000000000001';
    const agendaId = 'clh1craftagenda0000000001';
    const reviewId = 'clh1craftrev0000000000001';
    const coachingSessionId = 'clh1craftcs00000000000001';
    const coachingActionItemId = 'clh1craftcai0000000000001';
    const tomorrowVisitId = 'clh1craftsv00000000000001';
    const weekVisitId = 'clh1craftsv00000000000002';
    const wonOffer1Id = 'clh1craftoff0000000000001';
    const wonOffer2Id = 'clh1craftoff0000000000002';
    const wonDeal1Id = 'clh1craftdeal000000000001';
    const wonDeal2Id = 'clh1craftdeal000000000002';

    const cleanupCraftedData = async () => {
      await ownerPool.query(
        `DELETE FROM notifications WHERE "userId" IN ($1, $2, $3)`,
        [craftedLeaderId, craftedBroker1Id, craftedBroker2Id],
      );
      await ownerPool.query(
        `DELETE FROM coaching_reviews WHERE id = $1`,
        [reviewId],
      );
      await ownerPool.query(
        `DELETE FROM coaching_sessions WHERE id = $1`,
        [coachingSessionId],
      );
      await ownerPool.query(
        `DELETE FROM one_on_ones WHERE id = $1`,
        [oneOnOneId],
      );
      await ownerPool.query(
        `DELETE FROM deals WHERE id IN ($1, $2)`,
        [wonDeal1Id, wonDeal2Id],
      );
      await ownerPool.query(
        `DELETE FROM offers WHERE id IN ($1, $2)`,
        [wonOffer1Id, wonOffer2Id],
      );
      await ownerPool.query(
        `DELETE FROM site_visits WHERE id IN ($1, $2)`,
        [tomorrowVisitId, weekVisitId],
      );
      await ownerPool.query(
        `DELETE FROM team_targets WHERE id = $1`,
        [teamTargetId],
      );
      await ownerPool.query(
        `DELETE FROM leads WHERE "assignedToId" IN ($1, $2, $3)`,
        [craftedLeaderId, craftedBroker1Id, craftedBroker2Id],
      );
    };

    afterEach(async () => {
      await cleanupCraftedData();
    });

    it('GET /team/overview returns exact crafted team numbers, distributionToday, target, and coachingQueue', async () => {
      const now = new Date();
      const fiftyActiveMinAgo = subtractActiveCairoMinutes(now, 50);
      const tenActiveMinAgo = subtractActiveCairoMinutes(now, 10);
      const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
      const quarterStart = cairoQuarterStartDate(now);
      const future1on1At = new Date(now.getTime() + 48 * 60 * 60 * 1000);

      // 1) One unreplied lead 50 active min old (broker1)
      await insertCustomLead({
        id: unrepliedLeadId,
        fullName: 'Unreplied 50m Lead',
        assignedToId: craftedBroker1Id,
        assignedAt: fiftyActiveMinAgo,
        status: 'NEW',
      });
      // Ownership activity after assignedAt must NOT mark it replied
      await ownerPool.query(
        `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, "fromUserId", "toUserId", "occurredAt", "createdAt")
         VALUES ('clh1craftact0000000000001', 'brk-cairo-prime-1', $1, $2, 'LEAD_WITHDRAWN', 'OUTBOUND', $3, $4, $5, NOW())`,
        [unrepliedLeadId, craftedBroker2Id, craftedBroker2Id, craftedBroker1Id, now.toISOString()],
      );

      // 2) One stale lead 5 days old (replied 5 days ago, broker2)
      await insertCustomLead({
        id: staleLeadId,
        fullName: 'Stale 5d Lead',
        assignedToId: craftedBroker2Id,
        assignedAt: fiveDaysAgo,
        status: 'CONTACTED',
      });
      await ownerPool.query(
        `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt")
         VALUES ('clh1craftact0000000000002', 'brk-cairo-prime-1', $1, $2, 'CALL', 'OUTBOUND', 'Called 5 days ago', $3, NOW())`,
        [staleLeadId, craftedBroker2Id, fiveDaysAgo.toISOString()],
      );

      // 3) One fresh replied lead (replied right away, broker1) + manual reassign today by leader
      await insertCustomLead({
        id: freshLeadId,
        fullName: 'Fresh Replied Lead',
        assignedToId: craftedBroker1Id,
        assignedAt: tenActiveMinAgo,
        status: 'CONTACTED',
      });
      await ownerPool.query(
        `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt")
         VALUES
           ('clh1craftact0000000000003', 'brk-cairo-prime-1', $1, $2, 'WHATSAPP', 'OUTBOUND', 'Replied fast', $3, NOW()),
           ('clh1craftact0000000000004', 'brk-cairo-prime-1', $1, $4, 'LEAD_REASSIGNED', 'OUTBOUND', 'Manual assign', $3, NOW())`,
        [freshLeadId, craftedBroker1Id, now.toISOString(), craftedLeaderId],
      );

      // Team target for current quarter + 1 closed deal in current quarter
      await ownerPool.query(
        `INSERT INTO team_targets (id, "brokerageId", "teamId", "quarterStart", "dealsTarget", "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, 20, NOW(), NOW())`,
        [teamTargetId, craftedTeamId, quarterStart.toISOString()],
      );
      await insertCustomLead({
        id: wonThisMonthLeadId,
        fullName: 'Won Lead',
        assignedToId: craftedBroker1Id,
        assignedAt: fiveDaysAgo,
        status: 'WON',
      });
      await ownerPool.query(
        `INSERT INTO offers (id, "brokerageId", "leadId", "propertyId", "createdById", version, "areaSqm", "totalPrice", "downPaymentAmount", "installmentYears", status, "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, 'clh1cairoprop000000000001', $3, 1, 150, 8000000, 1600000, 6, 'ACCEPTED', NOW())`,
        [wonOffer1Id, wonThisMonthLeadId, craftedBroker1Id],
      );
      await ownerPool.query(
        `INSERT INTO deals (id, "brokerageId", "leadId", "offerId", "propertyId", "closedById", "signedAt", "finalPrice", "downPaymentAmount", "installmentYears", "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, 'clh1cairoprop000000000001', $4, $5, 8000000, 1600000, 6, NOW(), NOW())`,
        [wonDeal1Id, wonThisMonthLeadId, wonOffer1Id, craftedBroker1Id, now.toISOString()],
      );

      // Coaching review TO_REVIEW + future 1:1 for broker1
      await ownerPool.query(
        `INSERT INTO one_on_ones (id, "brokerageId", "teamLeaderId", "brokerId", "scheduledAt", "durationMin", "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, $4, 30, NOW(), NOW())`,
        [oneOnOneId, craftedLeaderId, craftedBroker1Id, future1on1At.toISOString()],
      );
      await ownerPool.query(
        `INSERT INTO coaching_reviews (id, "brokerageId", "teamLeaderId", "brokerId", "leadId", reason, status, "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, $4, 'SLOW_FIRST_REPLY', 'TO_REVIEW', NOW(), NOW())`,
        [reviewId, craftedLeaderId, craftedBroker1Id, freshLeadId],
      );

      const res = await request(app.getHttpServer())
        .get('/api/v1/team/overview')
        .set('Authorization', `Bearer ${craftedLeaderToken}`)
        .expect(200);

      expect(res.body).toMatchObject({
        team: { id: craftedTeamId, name: 'Crafted Team' },
        brokerCount: 3,
        activeLeads: 3,
        unreplied: {
          count: 1,
          brokerId: craftedBroker1Id,
        },
        firstReply: {
          targetMin: 15,
        },
        target: {
          done: 1,
          total: 20,
        },
        stale: {
          count: 1,
          days: 4,
          topBrokerIds: [craftedBroker2Id],
          topCount: 1,
        },
        distributionToday: {
          auto: 1,
          manual: 1,
        },
        coachingQueue: [
          {
            brokerId: craftedBroker1Id,
            reason: 'SLOW_FIRST_REPLY',
            reviewId,
            oneOnOneAt: future1on1At.toISOString(),
          },
        ],
      });
      expect(res.body.unreplied.longestMin).toBeGreaterThanOrEqual(49);
      expect(res.body.unreplied.longestMin).toBeLessThanOrEqual(52);
      expect(typeof res.body.firstReply.teamMin).toBe('number');
      expect(res.body.target.daysLeft).toBeGreaterThanOrEqual(0);
    });

    it('GET /team/attention returns unreplied, at_capacity, stale_pattern, visit_tomorrow and nudgedAt after nudge', async () => {
      const now = new Date();
      const fiftyActiveMinAgo = subtractActiveCairoMinutes(now, 50);
      const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
      const tomorrow = getCairoTomorrowBounds(now);
      const tomorrowVisitAt = new Date(tomorrow.start.getTime() + 10 * 3600 * 1000);

      // Unreplied lead >= 40 active min (broker1)
      await insertCustomLead({
        id: unrepliedLeadId,
        assignedToId: craftedBroker1Id,
        assignedAt: fiftyActiveMinAgo,
        status: 'NEW',
      });

      // 5 stale leads for broker2 -> stale_pattern
      for (const id of [staleLeadId, ...extraStaleLeadIds]) {
        await insertCustomLead({
          id,
          assignedToId: craftedBroker2Id,
          assignedAt: fiveDaysAgo,
          status: 'CONTACTED',
        });
        await ownerPool.query(
          `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt")
           VALUES ($1, 'brk-cairo-prime-1', $2, $3, 'CALL', 'OUTBOUND', 'Old call', $4, NOW())`,
          [`clh1craftacts${id.slice(-12)}`, id, craftedBroker2Id, fiveDaysAgo.toISOString()],
        );
      }

      // 13 open leads for leader (> 12 capacity) -> at_capacity
      for (const id of leaderCapacityLeadIds) {
        await insertCustomLead({
          id,
          assignedToId: craftedLeaderId,
          assignedAt: now,
          status: 'CONTACTED',
        });
        await ownerPool.query(
          `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt")
           VALUES ($1, 'brk-cairo-prime-1', $2, $3, 'CALL', 'OUTBOUND', 'Replied', $4, NOW())`,
          [`clh1craftactc${id.slice(-12)}`, id, craftedLeaderId, now.toISOString()],
        );
      }

      // Tomorrow site visit for broker1
      await ownerPool.query(
        `INSERT INTO site_visits (id, "brokerageId", "leadId", "projectId", "userId", "scheduledAt", status, "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, 'clh1cairoproj000000000001', $3, $4, 'SCHEDULED', NOW(), NOW())`,
        [tomorrowVisitId, unrepliedLeadId, craftedBroker1Id, tomorrowVisitAt.toISOString()],
      );

      const beforeNudge = await request(app.getHttpServer())
        .get('/api/v1/team/attention')
        .set('Authorization', `Bearer ${craftedLeaderToken}`)
        .expect(200);

      const byKind = new Map<string, any>(
        beforeNudge.body.map((item: any) => [item.kind, item]),
      );

      expect(byKind.get('unreplied')).toMatchObject({
        kind: 'unreplied',
        brokerId: craftedBroker1Id,
        leadId: unrepliedLeadId,
      });
      expect(byKind.get('unreplied').params.minutes).toBeGreaterThanOrEqual(49);
      expect(byKind.get('unreplied').nudgedAt).toBeUndefined();

      expect(byKind.get('at_capacity')).toMatchObject({
        kind: 'at_capacity',
        brokerId: craftedLeaderId,
        params: { active: 13, capacity: 12 },
      });

      expect(byKind.get('stale_pattern')).toMatchObject({
        kind: 'stale_pattern',
        brokerId: craftedBroker2Id,
        params: { count: 5 },
      });

      expect(byKind.get('visit_tomorrow')).toMatchObject({
        kind: 'visit_tomorrow',
        brokerId: craftedBroker1Id,
        leadId: unrepliedLeadId,
        params: {
          projectId: 'clh1cairoproj000000000001',
          projectName: 'Palm Hills New Cairo',
        },
      });

      // Nudge broker1 specifically about unrepliedLeadId, and broker2 generally
      await request(app.getHttpServer())
        .post(`/api/v1/team/members/${craftedBroker1Id}/nudge`)
        .set('Authorization', `Bearer ${craftedLeaderToken}`)
        .send({ leadIds: [unrepliedLeadId], note: 'Please call ASAP' })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/team/members/${craftedBroker2Id}/nudge`)
        .set('Authorization', `Bearer ${craftedLeaderToken}`)
        .send({ note: 'Clear stale leads' })
        .expect(201);

      const afterNudge = await request(app.getHttpServer())
        .get('/api/v1/team/attention')
        .set('Authorization', `Bearer ${craftedLeaderToken}`)
        .expect(200);

      const afterByKind = new Map<string, any>(
        afterNudge.body.map((item: any) => [item.kind, item]),
      );
      expect(afterByKind.get('unreplied').nudgedAt).toEqual(expect.any(String));
      expect(afterByKind.get('stale_pattern').nudgedAt).toEqual(expect.any(String));
    });

    it('GET /team/brokers and GET /team/brokers/:userId return full stats, status, week counts, pipeline, team averages, 1:1 and coaching notes', async () => {
      const now = new Date();
      const week = getCairoPeriodBounds('week', now);
      const quarterStart = cairoQuarterStartDate(now);
      const tenMinAgo = subtractActiveCairoMinutes(now, 10);
      const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
      const future1on1At = new Date(now.getTime() + 48 * 60 * 60 * 1000);

      await insertCustomLead({
        id: freshLeadId,
        assignedToId: craftedBroker1Id,
        assignedAt: tenMinAgo,
        status: 'QUALIFIED',
      });
      await insertCustomLead({
        id: unrepliedLeadId,
        assignedToId: craftedBroker1Id,
        assignedAt: tenMinAgo,
        status: 'NEW',
      });
      await insertCustomLead({
        id: staleLeadId,
        assignedToId: craftedBroker2Id,
        assignedAt: fiveDaysAgo,
        status: 'NEGOTIATION',
      });

      // Week activities for broker1: 1 call, 2 whatsapp replies, 1 note, 1 completed visit
      await ownerPool.query(
        `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt")
         VALUES
           ('clh1craftact0000000000011', 'brk-cairo-prime-1', $1, $2, 'CALL', 'OUTBOUND', 'Week call', $3, NOW()),
           ('clh1craftact0000000000012', 'brk-cairo-prime-1', $1, $2, 'WHATSAPP', 'OUTBOUND', 'Week reply 1', $3, NOW()),
           ('clh1craftact0000000000013', 'brk-cairo-prime-1', $1, $2, 'WHATSAPP', 'OUTBOUND', 'Week reply 2', $3, NOW()),
           ('clh1craftact0000000000014', 'brk-cairo-prime-1', $1, $2, 'NOTE', 'OUTBOUND', 'Week note', $3, NOW())`,
        [freshLeadId, craftedBroker1Id, now.toISOString()],
      );
      await ownerPool.query(
        `INSERT INTO site_visits (id, "brokerageId", "leadId", "projectId", "userId", "scheduledAt", status, "completedAt", "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, 'clh1cairoproj000000000001', $3, $4, 'COMPLETED', $4, NOW(), NOW())`,
        [weekVisitId, freshLeadId, craftedBroker1Id, week.from.toISOString()],
      );

      // Overdue coaching action item for broker1 -> needs_coaching
      await ownerPool.query(
        `INSERT INTO coaching_sessions (id, "brokerageId", "teamLeaderId", "brokerId", topic, notes, "createdAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, 'FOLLOW_UP_DISCIPLINE', 'Follow up on fresh leads within 15 min', NOW())`,
        [coachingSessionId, craftedLeaderId, craftedBroker1Id],
      );
      await ownerPool.query(
        `INSERT INTO coaching_action_items (id, "brokerageId", "sessionId", "brokerId", title, "dueAt", status, "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, 'Audit queue', $4, 'OPEN', NOW(), NOW())`,
        [coachingActionItemId, coachingSessionId, craftedBroker1Id, new Date(now.getTime() - 3600_000).toISOString()],
      );

      // Targets: broker2 has target 10 and 0 closed -> behind
      await ownerPool.query(
        `INSERT INTO team_targets (id, "brokerageId", "teamId", "quarterStart", "dealsTarget", "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, 15, NOW(), NOW())`,
        [teamTargetId, craftedTeamId, quarterStart.toISOString()],
      );
      await ownerPool.query(
        `INSERT INTO broker_targets (id, "brokerageId", "teamTargetId", "userId", "dealsTarget", "createdAt", "updatedAt")
         VALUES
           ($1, 'brk-cairo-prime-1', $2, $3, 5, NOW(), NOW()),
           ($4, 'brk-cairo-prime-1', $2, $5, 10, NOW(), NOW())`,
        [brokerTarget1Id, teamTargetId, craftedBroker1Id, brokerTarget2Id, craftedBroker2Id],
      );

      // 1:1 with agenda for broker1
      await ownerPool.query(
        `INSERT INTO one_on_ones (id, "brokerageId", "teamLeaderId", "brokerId", "scheduledAt", "durationMin", "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, $4, 45, NOW(), NOW())`,
        [oneOnOneId, craftedLeaderId, craftedBroker1Id, future1on1At.toISOString()],
      );
      await ownerPool.query(
        `INSERT INTO one_on_one_agenda_items (id, "brokerageId", "oneOnOneId", text, done, "createdAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, 'Review reply times', false, NOW())`,
        [agendaId, oneOnOneId],
      );

      const listRes = await request(app.getHttpServer())
        .get('/api/v1/team/brokers')
        .set('Authorization', `Bearer ${craftedLeaderToken}`)
        .expect(200);

      expect(listRes.body).toHaveLength(3);
      const byId = new Map<string, any>(
        listRes.body.map((r: any) => [r.userId, r]),
      );

      // Leader row included with isYou: true and capacity 12
      expect(byId.get(craftedLeaderId)).toMatchObject({
        userId: craftedLeaderId,
        role: 'TEAM_LEADER',
        isYou: true,
        capacity: 12,
        stats: {
          status: 'on_track',
        },
      });

      expect(byId.get(craftedBroker1Id)).toMatchObject({
        userId: craftedBroker1Id,
        role: 'BROKER',
        isYou: false,
        capacity: 25,
        stats: {
          active: 2,
          stale: 0,
          unreplied: 1,
          target: 5,
          closed: 0,
          status: 'needs_coaching',
          visitsToDeals: { deals: 0, visits: 1 },
          week: { calls: 1, replies: 2, visits: 1, notes: 1 },
          pipeline: {
            NEW: 1,
            CONTACTED: 0,
            QUALIFIED: 1,
            PROPERTIES_SENT: 0,
            SITE_VISIT: 0,
            NEGOTIATION: 0,
          },
        },
      });

      expect(byId.get(craftedBroker2Id)).toMatchObject({
        userId: craftedBroker2Id,
        stats: {
          active: 1,
          stale: 1,
          target: 10,
          status: 'behind',
        },
      });

      // Broker detail
      const detailRes = await request(app.getHttpServer())
        .get(`/api/v1/team/brokers/${craftedBroker1Id}`)
        .set('Authorization', `Bearer ${craftedLeaderToken}`)
        .expect(200);

      expect(detailRes.body).toMatchObject({
        userId: craftedBroker1Id,
        team: {
          activeAvg: 1,
          visitsToDeals: { deals: 0, visits: 1 },
        },
        oneOnOne: {
          id: oneOnOneId,
          durationMin: 45,
          agenda: [{ id: agendaId, text: 'Review reply times', done: false }],
        },
        notes: [
          {
            id: coachingSessionId,
            topic: 'FOLLOW_UP_DISCIPLINE',
            notes: 'Follow up on fresh leads within 15 min',
          },
        ],
      });
      expect(detailRes.body.team.staleAvg).toBeCloseTo(0.3, 1);

      // Member of another team -> 404
      await request(app.getHttpServer())
        .get('/api/v1/team/brokers/usr-cairo-broker-1')
        .set('Authorization', `Bearer ${craftedLeaderToken}`)
        .expect(404);

      await request(app.getHttpServer())
        .get('/api/v1/team/brokers/usr-alex-broker-1')
        .set('Authorization', `Bearer ${craftedLeaderToken}`)
        .expect(404);
    });

    it('GET /team/leads supports tab=all|unreplied|stale|won and returns counts', async () => {
      const now = new Date();
      const monthBounds = getCairoPeriodBounds('month', now);
      const lastMonthSignedAt = new Date(monthBounds.from.getTime() - 24 * 60 * 60 * 1000);
      const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
      const tenMinAgo = subtractActiveCairoMinutes(now, 10);

      // 1) Unreplied lead
      await insertCustomLead({
        id: unrepliedLeadId,
        fullName: 'Tab Unreplied',
        assignedToId: craftedBroker1Id,
        assignedAt: tenMinAgo,
        status: 'NEW',
      });

      // 2) Stale lead (replied 5 days ago -> stale, not unreplied)
      await insertCustomLead({
        id: staleLeadId,
        fullName: 'Tab Stale',
        assignedToId: craftedBroker2Id,
        assignedAt: fiveDaysAgo,
        status: 'CONTACTED',
      });
      await ownerPool.query(
        `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt")
         VALUES ('clh1craftact0000000000021', 'brk-cairo-prime-1', $1, $2, 'CALL', 'OUTBOUND', 'Old call', $3, NOW())`,
        [staleLeadId, craftedBroker2Id, fiveDaysAgo.toISOString()],
      );

      // 3) Won this Cairo month
      await insertCustomLead({
        id: wonThisMonthLeadId,
        fullName: 'Tab Won This Month',
        assignedToId: craftedBroker1Id,
        assignedAt: fiveDaysAgo,
        status: 'WON',
      });
      await ownerPool.query(
        `INSERT INTO offers (id, "brokerageId", "leadId", "propertyId", "createdById", version, "areaSqm", "totalPrice", "downPaymentAmount", "installmentYears", status, "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, 'clh1cairoprop000000000001', $3, 1, 150, 8000000, 1600000, 6, 'ACCEPTED', NOW())`,
        [wonOffer1Id, wonThisMonthLeadId, craftedBroker1Id],
      );
      await ownerPool.query(
        `INSERT INTO deals (id, "brokerageId", "leadId", "offerId", "propertyId", "closedById", "signedAt", "finalPrice", "downPaymentAmount", "installmentYears", "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, 'clh1cairoprop000000000001', $4, $5, 8000000, 1600000, 6, NOW(), NOW())`,
        [wonDeal1Id, wonThisMonthLeadId, wonOffer1Id, craftedBroker1Id, now.toISOString()],
      );

      // 4) Won last month (excluded from won tab/count)
      await insertCustomLead({
        id: wonLastMonthLeadId,
        fullName: 'Tab Won Last Month',
        assignedToId: craftedBroker2Id,
        assignedAt: lastMonthSignedAt,
        status: 'WON',
      });
      await ownerPool.query(
        `INSERT INTO offers (id, "brokerageId", "leadId", "propertyId", "createdById", version, "areaSqm", "totalPrice", "downPaymentAmount", "installmentYears", status, "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, 'clh1cairoprop000000000002', $3, 1, 150, 8000000, 1600000, 6, 'ACCEPTED', NOW())`,
        [wonOffer2Id, wonLastMonthLeadId, craftedBroker2Id],
      );
      await ownerPool.query(
        `INSERT INTO deals (id, "brokerageId", "leadId", "offerId", "propertyId", "closedById", "signedAt", "finalPrice", "downPaymentAmount", "installmentYears", "createdAt", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, 'clh1cairoprop000000000002', $4, $5, 8000000, 1600000, 6, NOW(), NOW())`,
        [wonDeal2Id, wonLastMonthLeadId, wonOffer2Id, craftedBroker2Id, lastMonthSignedAt.toISOString()],
      );

      const expectedCounts = { all: 4, unreplied: 1, stale: 1, won: 1 };

      const [allRes, unrepliedRes, staleRes, wonRes] = await Promise.all([
        request(app.getHttpServer())
          .get('/api/v1/team/leads')
          .set('Authorization', `Bearer ${craftedLeaderToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/team/leads?tab=unreplied')
          .set('Authorization', `Bearer ${craftedLeaderToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/team/leads?tab=stale')
          .set('Authorization', `Bearer ${craftedLeaderToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/team/leads?tab=won')
          .set('Authorization', `Bearer ${craftedLeaderToken}`)
          .expect(200),
      ]);

      expect(allRes.body.total).toBe(4);
      expect(allRes.body.counts).toEqual(expectedCounts);

      expect(unrepliedRes.body.total).toBe(1);
      expect(unrepliedRes.body.items.map((i: any) => i.id)).toEqual([unrepliedLeadId]);
      expect(unrepliedRes.body.counts).toEqual(expectedCounts);

      expect(staleRes.body.total).toBe(1);
      expect(staleRes.body.items.map((i: any) => i.id)).toEqual([staleLeadId]);
      expect(staleRes.body.counts).toEqual(expectedCounts);

      expect(wonRes.body.total).toBe(1);
      expect(wonRes.body.items.map((i: any) => i.id)).toEqual([wonThisMonthLeadId]);
      expect(wonRes.body.counts).toEqual(expectedCounts);
    });
  });

  describe('POST /api/v1/leads', () => {
    const createdLeadIds: string[] = [];

    afterEach(async () => {
      if (createdLeadIds.length > 0) {
        await ownerPool.query(`DELETE FROM leads WHERE id = ANY($1::text[])`, [
          createdLeadIds,
        ]);
        createdLeadIds.length = 0;
      }
    });

    it('creates a NEW lead assigned to caller with assignedManually=true and encrypted phone, rejects duplicate with 409 DUPLICATE_PHONE, rejects invalid phone with 400, and allows same phone in other tenant', async () => {
      const uniquePhoneLocal = '01099887766';
      const uniquePhoneIntl = '+201099887766';

      // 1) Broker creates lead
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/leads')
        .set('Authorization', `Bearer ${craftedBroker1Token}`)
        .send({
          fullName: '  Nadia El-Masry  ',
          phone: uniquePhoneLocal,
          email: 'Nadia@Example.com',
          budgetMin: 5000000,
          budgetMax: 9000000,
          preferredAreas: ['New Cairo', 'Sheikh Zayed'],
          propertyType: 'APARTMENT',
          notes: 'Own referral lead',
        })
        .expect(201);

      createdLeadIds.push(createRes.body.id);

      expect(createRes.body).toMatchObject({
        fullName: 'Nadia El-Masry',
        phone: uniquePhoneIntl,
        email: 'nadia@example.com',
        status: 'NEW',
        budgetMin: 5000000,
        budgetMax: 9000000,
        preferredAreas: ['New Cairo', 'Sheikh Zayed'],
        propertyType: 'APARTMENT',
        notes: 'Own referral lead',
        assignedTo: { id: craftedBroker1Id, fullName: 'Crafted Broker One' },
      });

      // Verify DB persistence: assignedManually = true and phoneEncrypted is encrypted v1:...
      const dbRow = await ownerPool.query(
        `SELECT "assignedToId", "assignedManually", "phoneEncrypted", "phoneHash" FROM leads WHERE id = $1`,
        [createRes.body.id],
      );
      expect(dbRow.rows[0].assignedToId).toBe(craftedBroker1Id);
      expect(dbRow.rows[0].assignedManually).toBe(true);
      expect(dbRow.rows[0].phoneEncrypted).toMatch(/^v1:/);
      expect(dbRow.rows[0].phoneEncrypted).not.toContain('01099887766');

      // 2) Same phone (with +20 format) in same brokerage -> 409 DUPLICATE_PHONE
      const dupRes = await request(app.getHttpServer())
        .post('/api/v1/leads')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          fullName: 'Duplicate Person',
          phone: uniquePhoneIntl,
        })
        .expect(409);
      expect(dupRes.body.code).toBe('DUPLICATE_PHONE');

      // 3) Invalid phone -> 400
      await request(app.getHttpServer())
        .post('/api/v1/leads')
        .set('Authorization', `Bearer ${craftedBroker1Token}`)
        .send({
          fullName: 'Invalid Phone Lead',
          phone: 'not-a-phone',
        })
        .expect(400);

      // 4) Other tenant (Alex) can create with the exact same phone -> 201
      const alexRes = await request(app.getHttpServer())
        .post('/api/v1/leads')
        .set('Authorization', `Bearer ${alexLeaderToken}`)
        .send({
          fullName: 'Alex Same Phone',
          phone: uniquePhoneLocal,
        })
        .expect(201);
      createdLeadIds.push(alexRes.body.id);
      expect(alexRes.body.phone).toBe(uniquePhoneIntl);
    });
  });

  describe('GET /api/v1/leads/:id/ai-suggestions activityId', () => {
    it('includes activityId on each suggestion item', async () => {
      const leadId = 'clh1cairo0001000000000001';
      const activityId = 'clh1craftact0000000000099';
      const analysisId = 'clh1craftma00000000000099';

      try {
        await ownerPool.query(
          `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt")
           VALUES ($1, 'brk-cairo-prime-1', $2, 'usr-cairo-broker-1', 'WHATSAPP', 'INBOUND', 'Looking for 3br apartment in New Cairo', NOW(), NOW())`,
          [activityId, leadId],
        );
        await ownerPool.query(
          `INSERT INTO message_analyses (
             id, "brokerageId", "leadId", "activityId", status, intents, slots, abstained, "createdAt", "updatedAt"
           )
           VALUES (
             $1, 'brk-cairo-prime-1', $2, $3, 'DONE', ARRAY['property_search']::text[], '[]'::jsonb, false, NOW(), NOW()
           )`,
          [analysisId, leadId, activityId],
        );

        const res = await request(app.getHttpServer())
          .get(`/api/v1/leads/${leadId}/ai-suggestions`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .expect(200);

        const found = res.body.find((item: any) => item.analysisId === analysisId);
        expect(found).toBeDefined();
        expect(found.activityId).toBe(activityId);
        expect(found.resolvedAt).toBeNull();

        // Once resolved it leaves the default list but stays visible with includeResolved
        await ownerPool.query(
          `UPDATE message_analyses SET "suggestionsResolvedAt" = NOW() WHERE id = $1`,
          [analysisId],
        );
        const pending = await request(app.getHttpServer())
          .get(`/api/v1/leads/${leadId}/ai-suggestions`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .expect(200);
        expect(pending.body.some((i: any) => i.analysisId === analysisId)).toBe(false);

        const all = await request(app.getHttpServer())
          .get(`/api/v1/leads/${leadId}/ai-suggestions?includeResolved=true`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .expect(200);
        const resolved = all.body.find((i: any) => i.analysisId === analysisId);
        expect(resolved.intents).toEqual(['property_search']);
        expect(resolved.suggestions).toEqual([]);
        expect(resolved.resolvedAt).not.toBeNull();

        await request(app.getHttpServer())
          .get(`/api/v1/leads/${leadId}/ai-suggestions?includeResolved=yes`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .expect(400);
      } finally {
        await ownerPool.query(`DELETE FROM message_analyses WHERE id = $1`, [analysisId]);
        await ownerPool.query(`DELETE FROM activities WHERE id = $1`, [activityId]);
      }
    });
  });
});
