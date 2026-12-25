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
import { ClsService } from 'nestjs-cls';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DashboardService } from '../src/dashboard/dashboard.service';
import { DashboardPeriod } from '../src/dashboard/dto/dashboard-query.dto';
import { getCairoPeriodBounds } from '../src/dashboard/utils/period-bounds.util';
import { StorageService } from '../src/storage/storage.service';
import { FakeStorageService } from './fakes/fake-storage.service';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Team Dashboard (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let app: INestApplication;
  let ownerPool: Pool;
  let dashboardService: DashboardService;
  let clsService: ClsService;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');
  const seedPassword = crypto.randomBytes(16).toString('hex');

  let cairoBroker1Token: string;
  let cairoLeaderToken: string;
  let noTeamLeaderToken: string;

  // Fixed referenceDate: Monday 2025-05-12 12:00:00Z (Egypt week: Sat May 10 .. Fri May 16, 2025)
  const referenceDate = new Date('2025-05-12T12:00:00.000Z');
  const inPeriod1 = new Date('2025-05-11T10:00:00.000Z');
  const inPeriod2 = new Date('2025-05-11T11:00:00.000Z');
  const inPeriod3 = new Date('2025-05-11T12:00:00.000Z');
  const inPeriod4 = new Date('2025-05-11T13:00:00.000Z');
  const inPeriod5 = new Date('2025-05-11T14:00:00.000Z');
  const inPeriod6 = new Date('2025-05-11T15:00:00.000Z');
  const beforePeriod = new Date('2025-05-01T10:00:00.000Z');
  const overdueDueAt = new Date('2025-05-12T08:00:00.000Z');
  const futureDueAt = new Date('2025-05-14T08:00:00.000Z');

  // Dedicated fixture IDs for clean teardown
  const fixtureTeamId = 'team-cairo-dash-fix';
  const fixtureTlId = 'usr-cairo-dash-tl';
  const fixtureB1Id = 'usr-cairo-dash-b1';
  const fixtureB2Id = 'usr-cairo-dash-b2';
  const fixtureInactiveId = 'usr-cairo-dash-b3';
  const noTeamTlId = 'usr-cairo-no-team-dash-tl';
  const fixtureLeadIds = [
    'clh1dashlead0000000000001',
    'clh1dashlead0000000000002',
    'clh1dashlead0000000000003',
    'clh1dashlead0000000000004',
    'clh1dashlead0000000000005',
    'clh1dashlead0000000000006',
    'clh1dashlead0000000000007',
    'clh1dashlead0000000000008',
    'clh1dashlead0000000000009',
    'clh1alexdashlead000000001',
  ];
  const fixtureOfferIds = [
    'clh1dashoffer000000000001',
    'clh1dashoffer000000000002',
  ];
  const fixtureDealIds = [
    'clh1dashdeal0000000000001',
    'clh1dashdeal0000000000002',
  ];
  const fixtureVisitIds = [
    'clh1dashvisit000000000001',
    'clh1dashvisit000000000002',
    'clh1dashvisit000000000003',
    'clh1dashvisit000000000004',
    'clh1dashvisit000000000005',
  ];
  const fixtureFollowUpIds = [
    'clh1dashfu000000000000001',
    'clh1dashfu000000000000002',
    'clh1dashfu000000000000003',
    'clh1dashfu000000000000004',
    'clh1dashfu000000000000005',
    'clh1dashfu000000000000006',
  ];
  const fixtureActivityIds = [
    'clh1dashact00000000000001',
    'clh1dashact00000000000002',
  ];
  const fixtureSessionIds = [
    'clh1dashcs000000000000001',
    'clh1dashcs000000000000002',
  ];
  const fixtureCoachingItemIds = [
    'clh1dashci000000000000001',
    'clh1dashci000000000000002',
    'clh1dashci000000000000003',
    'clh1dashci000000000000004',
  ];

  const loginUser = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: seedPassword })
      .expect(200);
    return res.body.accessToken as string;
  };

  beforeAll(async () => {
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    port = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-team-dash-int-'));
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

    // Seed no-team TL and dedicated fixture team + members in Cairo Prime
    await ownerPool.query(
      `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "brokerageId", "createdAt", "updatedAt")
       VALUES
         ($1, 'noteam.dash.cairo@brokeriq.com', $2, 'No Team Dash TL', 'TEAM_LEADER', 'SENIOR', true, 'brk-cairo-prime-1', NOW(), NOW()),
         ($3, 'tl.dash.cairo@brokeriq.com', $2, 'Zaid Leader', 'TEAM_LEADER', 'SENIOR', true, 'brk-cairo-prime-1', NOW(), NOW()),
         ($4, 'b1.dash.cairo@brokeriq.com', $2, 'Amira Broker1', 'BROKER', 'MID', true, 'brk-cairo-prime-1', NOW(), NOW()),
         ($5, 'b2.dash.cairo@brokeriq.com', $2, 'Bassem Broker2', 'BROKER', 'JUNIOR', true, 'brk-cairo-prime-1', NOW(), NOW()),
         ($6, 'b3.dash.cairo@brokeriq.com', $2, 'Dina Inactive', 'BROKER', 'JUNIOR', false, 'brk-cairo-prime-1', NOW(), NOW())`,
      [
        noTeamTlId,
        passwordHash,
        fixtureTlId,
        fixtureB1Id,
        fixtureB2Id,
        fixtureInactiveId,
      ],
    );

    await ownerPool.query(
      `INSERT INTO teams (id, name, "brokerageId", "leaderId", "createdAt", "updatedAt")
       VALUES ($1, 'Cairo Dashboard Fixture Team', 'brk-cairo-prime-1', $2, NOW(), NOW())`,
      [fixtureTeamId, fixtureTlId],
    );

    await ownerPool.query(
      `UPDATE users SET "teamId" = $1 WHERE id IN ($2, $3, $4, $5)`,
      [fixtureTeamId, fixtureTlId, fixtureB1Id, fixtureB2Id, fixtureInactiveId],
    );

    // Insert fixture leads
    const insertLead = async (
      id: string,
      fullName: string,
      brokerageId: string,
      assignedToId: string,
      assignedAt: Date,
      status: string,
    ) => {
      await ownerPool.query(
        `INSERT INTO leads (
           id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
           "preferredAreas", "brokerageId", "assignedToId", "assignedAt", "createdAt", "updatedAt"
         ) VALUES (
           $1, $2, 'enc', $3, $4::"LeadStatus", 'MEDIUM',
           ARRAY['New Cairo']::text[], $5, $6, $7, NOW(), NOW()
         )`,
        [id, fullName, `hash-${id}`, status, brokerageId, assignedToId, assignedAt],
      );
    };

    // Broker 1 leads:
    // 1: CONTACTED, assigned in period -> active, new, contacted
    await insertLead(fixtureLeadIds[0], 'Dash Lead 1', 'brk-cairo-prime-1', fixtureB1Id, inPeriod1, 'CONTACTED');
    // 2: WON, assigned in period -> NOT active, new, contacted
    await insertLead(fixtureLeadIds[1], 'Dash Lead 2', 'brk-cairo-prime-1', fixtureB1Id, inPeriod2, 'WON');
    // 3: NEW, assigned in period -> active, new, NOT contacted
    await insertLead(fixtureLeadIds[2], 'Dash Lead 3', 'brk-cairo-prime-1', fixtureB1Id, inPeriod3, 'NEW');
    // 4: Withdrawn from b1 -> b2 in period (LEAD_WITHDRAWN), currently b2 CONTACTED
    await insertLead(fixtureLeadIds[3], 'Dash Lead 4', 'brk-cairo-prime-1', fixtureB2Id, inPeriod4, 'CONTACTED');
    // 5: Old open lead assigned before period to b1 -> active, NOT new
    await insertLead(fixtureLeadIds[4], 'Dash Lead 5', 'brk-cairo-prime-1', fixtureB1Id, beforePeriod, 'QUALIFIED');

    // Broker 2 additional leads:
    // 6: NEW, assigned in period -> active, new, NOT contacted
    await insertLead(fixtureLeadIds[5], 'Dash Lead 6', 'brk-cairo-prime-1', fixtureB2Id, inPeriod5, 'NEW');
    // 7: Old WON lead assigned before period -> NOT active, NOT new
    await insertLead(fixtureLeadIds[6], 'Dash Lead 7', 'brk-cairo-prime-1', fixtureB2Id, beforePeriod, 'WON');
    // 8: Reassigned from b1 -> b2 in period (LEAD_REASSIGNED), currently b2 NEW
    await insertLead(fixtureLeadIds[7], 'Dash Lead 8', 'brk-cairo-prime-1', fixtureB2Id, inPeriod6, 'NEW');
    // 9: Old lead for Inactive member -> active = 1 for Dina Inactive
    await insertLead(fixtureLeadIds[8], 'Dash Lead 9', 'brk-cairo-prime-1', fixtureInactiveId, beforePeriod, 'NEW');

    // Alex lead in same period (must never leak into Cairo TL dashboard)
    await insertLead(fixtureLeadIds[9], 'Alex Dash Lead', 'brk-alex-estates-1', 'usr-alex-broker-1', inPeriod1, 'CONTACTED');

    // Ownership transfer activities for Lead 4 (LEAD_WITHDRAWN b1->b2) and Lead 8 (LEAD_REASSIGNED b1->b2)
    await ownerPool.query(
      `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, content, "fromUserId", "toUserId", "occurredAt", "createdAt")
       VALUES
         ($1, 'brk-cairo-prime-1', $2, $3, 'LEAD_WITHDRAWN', 'Fresh lead lifetime expired', $3, $4, $5, NOW()),
         ($6, 'brk-cairo-prime-1', $7, $8, 'LEAD_REASSIGNED', 'Reassigned to broker2', $3, $4, $9, NOW())`,
      [
        fixtureActivityIds[0],
        fixtureLeadIds[3],
        fixtureB1Id,
        fixtureB2Id,
        inPeriod4,
        fixtureActivityIds[1],
        fixtureLeadIds[7],
        fixtureTlId,
        inPeriod6,
      ],
    );

    // Follow-ups:
    // b1: 1 PENDING overdue on open Lead 1 (counts), 1 PENDING overdue on WON Lead 2 (excluded),
    //     1 PENDING future on open Lead 3 (excluded), 1 DONE overdue on open Lead 1 (excluded)
    // b2: 2 PENDING overdue on open Lead 4 & Lead 6 (both count)
    await ownerPool.query(
      `INSERT INTO follow_ups (id, "brokerageId", "leadId", "userId", type, "dueAt", status, "createdAt", "updatedAt")
       VALUES
         ($1, 'brk-cairo-prime-1', $7,  $12, 'CALL', $14, 'PENDING', NOW(), NOW()),
         ($2, 'brk-cairo-prime-1', $8,  $12, 'CALL', $14, 'PENDING', NOW(), NOW()),
         ($3, 'brk-cairo-prime-1', $9,  $12, 'CALL', $15, 'PENDING', NOW(), NOW()),
         ($4, 'brk-cairo-prime-1', $7,  $12, 'CALL', $14, 'DONE',    NOW(), NOW()),
         ($5, 'brk-cairo-prime-1', $10, $13, 'CALL', $14, 'PENDING', NOW(), NOW()),
         ($6, 'brk-cairo-prime-1', $11, $13, 'CALL', $14, 'PENDING', NOW(), NOW())`,
      [
        fixtureFollowUpIds[0],
        fixtureFollowUpIds[1],
        fixtureFollowUpIds[2],
        fixtureFollowUpIds[3],
        fixtureFollowUpIds[4],
        fixtureFollowUpIds[5],
        fixtureLeadIds[0],
        fixtureLeadIds[1],
        fixtureLeadIds[2],
        fixtureLeadIds[3],
        fixtureLeadIds[5],
        fixtureB1Id,
        fixtureB2Id,
        overdueDueAt,
        futureDueAt,
      ],
    );

    // Site visits:
    // b1: 2 COMPLETED scheduledAt in period (count=2), 1 SCHEDULED in period (excluded), 1 COMPLETED before period (excluded)
    // b2: 1 COMPLETED scheduledAt in period (count=1)
    await ownerPool.query(
      `INSERT INTO site_visits (id, "brokerageId", "leadId", "projectId", "propertyId", "userId", "scheduledAt", "durationMinutes", status, "completedAt", "createdAt", "updatedAt")
       VALUES
         ($1, 'brk-cairo-prime-1', $6, 'clh1cairoproj000000000001', 'clh1cairoprop000000000001', $8, $10, 60, 'COMPLETED', $10, NOW(), NOW()),
         ($2, 'brk-cairo-prime-1', $6, 'clh1cairoproj000000000001', 'clh1cairoprop000000000001', $8, $11, 60, 'COMPLETED', $11, NOW(), NOW()),
         ($3, 'brk-cairo-prime-1', $6, 'clh1cairoproj000000000001', 'clh1cairoprop000000000001', $8, $12, 60, 'SCHEDULED', NULL, NOW(), NOW()),
         ($4, 'brk-cairo-prime-1', $6, 'clh1cairoproj000000000001', 'clh1cairoprop000000000001', $8, $13, 60, 'COMPLETED', $13, NOW(), NOW()),
         ($5, 'brk-cairo-prime-1', $7, 'clh1cairoproj000000000001', 'clh1cairoprop000000000001', $9, $10, 60, 'COMPLETED', $10, NOW(), NOW())`,
      [
        fixtureVisitIds[0],
        fixtureVisitIds[1],
        fixtureVisitIds[2],
        fixtureVisitIds[3],
        fixtureVisitIds[4],
        fixtureLeadIds[0],
        fixtureLeadIds[3],
        fixtureB1Id,
        fixtureB2Id,
        inPeriod1,
        inPeriod2,
        inPeriod3,
        beforePeriod,
      ],
    );

    // Offers & Deals:
    // b1: Lead 2 -> 10000.10 commission
    // b2: Lead 7 -> 20000.20 commission
    await ownerPool.query(
      `INSERT INTO offers (id, "brokerageId", "leadId", "propertyId", "createdById", version, "areaSqm", "totalPrice", "downPaymentAmount", "installmentYears", status, "respondedAt", "createdAt", "updatedAt")
       VALUES
         ($1, 'brk-cairo-prime-1', $3, 'clh1cairoprop000000000001', $5, 1, 150, 5000000, 500000, 5, 'ACCEPTED', $7, NOW(), NOW()),
         ($2, 'brk-cairo-prime-1', $4, 'clh1cairoprop000000000001', $6, 1, 180, 8000000, 800000, 5, 'ACCEPTED', $7, NOW(), NOW())`,
      [
        fixtureOfferIds[0],
        fixtureOfferIds[1],
        fixtureLeadIds[1],
        fixtureLeadIds[6],
        fixtureB1Id,
        fixtureB2Id,
        inPeriod2,
      ],
    );

    await ownerPool.query(
      `INSERT INTO deals (id, "brokerageId", "leadId", "offerId", "propertyId", "closedById", "signedAt", "finalPrice", "downPaymentAmount", "installmentYears", "commissionPercent", "commissionAmount", "createdAt", "updatedAt")
       VALUES
         ($1, 'brk-cairo-prime-1', $3, $5, 'clh1cairoprop000000000001', $7, $9, 5000000, 500000, 5, 2.00, 10000.10, NOW(), NOW()),
         ($2, 'brk-cairo-prime-1', $4, $6, 'clh1cairoprop000000000001', $8, $10, 8000000, 800000, 5, 2.50, 20000.20, NOW(), NOW())`,
      [
        fixtureDealIds[0],
        fixtureDealIds[1],
        fixtureLeadIds[1],
        fixtureLeadIds[6],
        fixtureOfferIds[0],
        fixtureOfferIds[1],
        fixtureB1Id,
        fixtureB2Id,
        inPeriod5,
        inPeriod6,
      ],
    );

    // Coaching sessions & items:
    // b1: 2 OPEN (1 overdue, 1 future) + 1 DONE (excluded) -> open=2, overdue=1
    // b2: 1 OPEN (overdue) -> open=1, overdue=1
    await ownerPool.query(
      `INSERT INTO coaching_sessions (id, "brokerageId", "teamLeaderId", "brokerId", topic, notes, "createdAt")
       VALUES
         ($1, 'brk-cairo-prime-1', $3, $4, 'CALL_HANDLING', 'Fixture session 1', NOW()),
         ($2, 'brk-cairo-prime-1', $3, $5, 'CLOSING', 'Fixture session 2', NOW())`,
      [
        fixtureSessionIds[0],
        fixtureSessionIds[1],
        fixtureTlId,
        fixtureB1Id,
        fixtureB2Id,
      ],
    );

    await ownerPool.query(
      `INSERT INTO coaching_action_items (id, "brokerageId", "sessionId", "brokerId", title, "dueAt", status, "createdAt", "updatedAt")
       VALUES
         ($1, 'brk-cairo-prime-1', $5, $7, 'Overdue item b1', $9,  'OPEN', NOW(), NOW()),
         ($2, 'brk-cairo-prime-1', $5, $7, 'Future item b1',  $10, 'OPEN', NOW(), NOW()),
         ($3, 'brk-cairo-prime-1', $5, $7, 'Done item b1',    $9,  'DONE', NOW(), NOW()),
         ($4, 'brk-cairo-prime-1', $6, $8, 'Overdue item b2', $9,  'OPEN', NOW(), NOW())`,
      [
        fixtureCoachingItemIds[0],
        fixtureCoachingItemIds[1],
        fixtureCoachingItemIds[2],
        fixtureCoachingItemIds[3],
        fixtureSessionIds[0],
        fixtureSessionIds[1],
        fixtureB1Id,
        fixtureB2Id,
        overdueDueAt,
        futureDueAt,
      ],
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

    dashboardService = moduleFixture.get(DashboardService);
    clsService = moduleFixture.get(ClsService);

    cairoBroker1Token = await loginUser('broker1.cairo@brokeriq.com');
    cairoLeaderToken = await loginUser('leader.cairo@brokeriq.com');
    noTeamLeaderToken = await loginUser('noteam.dash.cairo@brokeriq.com');
  }, 120000);

  afterAll(async () => {
    if (ownerPool) {
      await ownerPool.query(
        `DELETE FROM coaching_action_items WHERE id = ANY($1::text[])`,
        [fixtureCoachingItemIds],
      );
      await ownerPool.query(
        `DELETE FROM coaching_sessions WHERE id = ANY($1::text[])`,
        [fixtureSessionIds],
      );
      await ownerPool.query(
        `DELETE FROM deals WHERE id = ANY($1::text[])`,
        [fixtureDealIds],
      );
      await ownerPool.query(
        `DELETE FROM offers WHERE id = ANY($1::text[])`,
        [fixtureOfferIds],
      );
      await ownerPool.query(
        `DELETE FROM site_visits WHERE id = ANY($1::text[])`,
        [fixtureVisitIds],
      );
      await ownerPool.query(
        `DELETE FROM follow_ups WHERE id = ANY($1::text[])`,
        [fixtureFollowUpIds],
      );
      await ownerPool.query(
        `DELETE FROM activities WHERE id = ANY($1::text[])`,
        [fixtureActivityIds],
      );
      await ownerPool.query(
        `DELETE FROM leads WHERE id = ANY($1::text[])`,
        [fixtureLeadIds],
      );
      await ownerPool.query(
        `UPDATE users SET "teamId" = NULL WHERE id = ANY($1::text[])`,
        [[fixtureTlId, fixtureB1Id, fixtureB2Id, fixtureInactiveId]],
      );
      await ownerPool.query(`DELETE FROM teams WHERE id = $1`, [fixtureTeamId]);
      await ownerPool.query(
        `DELETE FROM users WHERE id = ANY($1::text[])`,
        [[noTeamTlId, fixtureTlId, fixtureB1Id, fixtureB2Id, fixtureInactiveId]],
      );
      await ownerPool.end();
    }
    if (app) {
      await app.close();
    }
    if (pg) {
      await pg.stop();
    }
    if (dbDir && fs.existsSync(dbDir)) {
      fs.rmSync(dbDir, { recursive: true, force: true });
    }
  });

  it('computes exact per-member metrics, withdrawals, contactedRate, decimal commission, and recomputed totals', async () => {
    const expectedBounds = getCairoPeriodBounds('week', referenceDate);

    const result = await clsService.run(async () => {
      clsService.set('brokerageId', 'brk-cairo-prime-1');
      return dashboardService.getTeamDashboard(
        fixtureTlId,
        DashboardPeriod.WEEK,
        referenceDate,
      );
    });

    expect(result.period).toBe(DashboardPeriod.WEEK);
    expect(result.from).toBe(expectedBounds.from.toISOString());
    expect(result.to).toBe(expectedBounds.to.toISOString());

    // Members ordered alphabetically by fullName:
    // Amira Broker1, Bassem Broker2, Dina Inactive, Zaid Leader
    expect(result.members).toEqual([
      {
        member: {
          id: fixtureB1Id,
          fullName: 'Amira Broker1',
          seniority: 'MID',
          isActive: true,
        },
        activeLeads: 3, // Leads 1, 3, 5
        newLeadsInPeriod: 5, // Leads 1, 2, 3 + withdrawn Lead 4 + reassigned Lead 8
        contactedRate: 0.4, // 2 / 5 (Lead 1 CONTACTED, Lead 2 WON; withdrawn Lead 4 & Lead 8 count as not contacted)
        overdueFollowUps: 1, // only PENDING overdue on open Lead 1
        siteVisitsCompleted: 2,
        dealsWon: 1,
        commission: '10000.10',
        leadsWithdrawnFrom: 2, // 1 LEAD_WITHDRAWN + 1 LEAD_REASSIGNED
        leadsReceived: 0,
        coachingOpenItems: 2,
        coachingOverdueItems: 1,
      },
      {
        member: {
          id: fixtureB2Id,
          fullName: 'Bassem Broker2',
          seniority: 'JUNIOR',
          isActive: true,
        },
        activeLeads: 3, // Leads 4, 6, 8
        newLeadsInPeriod: 3, // Leads 4, 6, 8
        contactedRate: 0.33, // 1 / 3 (Lead 4 CONTACTED)
        overdueFollowUps: 2, // Leads 4, 6
        siteVisitsCompleted: 1,
        dealsWon: 1,
        commission: '20000.20',
        leadsWithdrawnFrom: 0,
        leadsReceived: 2, // Lead 4 LEAD_WITHDRAWN + Lead 8 LEAD_REASSIGNED
        coachingOpenItems: 1,
        coachingOverdueItems: 1,
      },
      {
        member: {
          id: fixtureInactiveId,
          fullName: 'Dina Inactive',
          seniority: 'JUNIOR',
          isActive: false,
        },
        activeLeads: 1, // Lead 9
        newLeadsInPeriod: 0,
        contactedRate: 0,
        overdueFollowUps: 0,
        siteVisitsCompleted: 0,
        dealsWon: 0,
        commission: '0.00',
        leadsWithdrawnFrom: 0,
        leadsReceived: 0,
        coachingOpenItems: 0,
        coachingOverdueItems: 0,
      },
      {
        member: {
          id: fixtureTlId,
          fullName: 'Zaid Leader',
          seniority: 'SENIOR',
          isActive: true,
        },
        activeLeads: 0,
        newLeadsInPeriod: 0,
        contactedRate: 0,
        overdueFollowUps: 0,
        siteVisitsCompleted: 0,
        dealsWon: 0,
        commission: '0.00',
        leadsWithdrawnFrom: 0,
        leadsReceived: 0,
        coachingOpenItems: 0,
        coachingOverdueItems: 0,
      },
    ]);

    // Totals: sums of counts, except new leads are counted once per lead (Leads 4 and 8 moved
    // b1 -> b2 in the period): {1, 2, 3, 4, 6, 8} = 6. contactedRate is recomputed from those
    // (Leads 1, 2, 4 = 3 / 6 = 0.5), not averaged from the member rows.
    expect(result.totals).toEqual({
      activeLeads: 7,
      newLeadsInPeriod: 6,
      contactedRate: 0.5,
      overdueFollowUps: 3,
      siteVisitsCompleted: 3,
      dealsWon: 2,
      commission: '30000.30',
      leadsWithdrawnFrom: 2,
      leadsReceived: 2,
      coachingOpenItems: 3,
      coachingOverdueItems: 2,
    });
  });

  it('GET /api/v1/dashboard/team returns Cairo team dashboard shape for TEAM_LEADER and isolates Alex data', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/dashboard/team')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .expect(200);

    expect(res.body.period).toBe('week');
    expect(res.body).toHaveProperty('from');
    expect(res.body).toHaveProperty('to');
    expect(res.body).toHaveProperty('totals');
    expect(Array.isArray(res.body.members)).toBe(true);

    // Cairo Prime Team has Amr Hassan, Salma Mahmoud, Tarek Nabil (no Alex users, no fixture team users)
    const memberIds = res.body.members.map((m: any) => m.member.id);
    expect(memberIds).toEqual([
      'usr-cairo-broker-1',
      'usr-cairo-broker-2',
      'usr-cairo-leader',
    ]);
    for (const row of res.body.members) {
      expect(row.member).toEqual({
        id: expect.any(String),
        fullName: expect.any(String),
        seniority: expect.any(String),
        isActive: expect.any(Boolean),
      });
      expect(typeof row.commission).toBe('string');
      expect(row.member.id).not.toMatch(/alex/);
    }
  });

  it('TL with no team receives zero totals and empty members list', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/dashboard/team?period=month')
      .set('Authorization', `Bearer ${noTeamLeaderToken}`)
      .expect(200);

    expect(res.body.period).toBe('month');
    expect(res.body.members).toEqual([]);
    expect(res.body.totals).toEqual({
      activeLeads: 0,
      newLeadsInPeriod: 0,
      contactedRate: 0,
      overdueFollowUps: 0,
      siteVisitsCompleted: 0,
      dealsWon: 0,
      commission: '0.00',
      leadsWithdrawnFrom: 0,
      leadsReceived: 0,
      coachingOpenItems: 0,
      coachingOverdueItems: 0,
    });
  });

  it('BROKER calling GET /api/v1/dashboard/team receives 403 and unauthenticated receives 401', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/dashboard/team')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/dashboard/team')
      .expect(401);
  });
});
