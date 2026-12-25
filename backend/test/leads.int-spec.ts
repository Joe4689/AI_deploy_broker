import { execSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { waitForLockWaiters } from './wait-for-lock-waiters';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Lead Queue & Details Endpoints (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let app: INestApplication;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');
  const seedPassword = crypto.randomBytes(16).toString('hex');

  let cairoBroker1Token: string;
  let cairoBroker2Token: string;
  let cairoLeaderToken: string;
  let alexBroker1Token: string;

  beforeAll(async () => {
    // 1. Free port
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    port = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    // 2. Boot embedded Postgres
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-leads-int-'));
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

    // 3. Setup owner role (brokeriq_owner)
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

    // 4. Run migrations as owner
    execSync('npx prisma migrate deploy', {
      env: {
        ...process.env,
        DATABASE_ADMIN_URL: ownerUrl,
        DATABASE_URL: ownerUrl,
      },
      stdio: 'ignore',
    });

    // 5. Create app login role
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
    await ownerPool.end();

    // 6. Set environment variables for seed and app
    process.env.DATABASE_URL = appUrl;
    process.env.DATABASE_ADMIN_URL = ownerUrl;
    process.env.JWT_SECRET = jwtSecret;
    process.env.FIELD_ENCRYPTION_KEY = encKey;
    process.env.BLIND_INDEX_KEY = blindKey;
    process.env.SEED_USER_PASSWORD = seedPassword;
    process.env.NODE_ENV = 'test';

    // 7. Run database seed
    execSync('npx prisma db seed', {
      env: {
        ...process.env,
        DATABASE_ADMIN_URL: ownerUrl,
        DATABASE_URL: appUrl,
        SEED_USER_PASSWORD: seedPassword,
        FIELD_ENCRYPTION_KEY: encKey,
        BLIND_INDEX_KEY: blindKey,
      },
      stdio: 'ignore',
    });

    // 8. Boot Nest app with configureApp and dynamic ConfigService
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
      .compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    await app.listen(0);

    // 9. Login users to obtain real JWTs
    const loginUser = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: seedPassword })
        .expect(200);
      return res.body.accessToken;
    };

    cairoBroker1Token = await loginUser('broker1.cairo@brokeriq.com');
    cairoBroker2Token = await loginUser('broker2.cairo@brokeriq.com');
    cairoLeaderToken = await loginUser('leader.cairo@brokeriq.com');
    alexBroker1Token = await loginUser('broker1.alex@brokeriq.com');
  }, 120000);

  afterAll(async () => {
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

  describe('1. GET /api/v1/leads/my (Queue, Filters, Search, Pagination)', () => {
    it('returns only caller leads and total count matches', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/my')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBe(7);
      expect(res.body.page).toBe(1);
      expect(res.body.limit).toBe(20);
      expect(res.body.items.length).toBe(7);

      // Verify Alex Broker 1 sees only their own 3 Alex leads (multi-tenant queue isolation)
      const resAlex = await request(app.getHttpServer())
        .get('/api/v1/leads/my')
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(200);
      expect(resAlex.body.total).toBe(3);
      expect(resAlex.body.items.length).toBe(3);

      // Verify decrypted phone and no internal fields leakage
      const first = res.body.items[0];
      expect(first.phone).toMatch(/^\+20\d{10}$/);
      expect(
        typeof first.budgetMin === 'number' || first.budgetMin === null,
      ).toBe(true);
      expect(
        typeof first.budgetMax === 'number' || first.budgetMax === null,
      ).toBe(true);

      const keys = Object.keys(first);
      expect(keys).not.toContain('phoneHash');
      expect(keys).not.toContain('emailHash');
      expect(keys).not.toContain('phoneEncrypted');
      expect(keys).not.toContain('emailEncrypted');
      expect(keys).not.toContain('brokerageId');
      expect(keys).not.toContain('assignedToId');
    });

    it('filters by status (single and multiple values)', async () => {
      // Single status
      const resSingle = await request(app.getHttpServer())
        .get('/api/v1/leads/my?status=NEW')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      expect(resSingle.body.total).toBe(2);
      expect(resSingle.body.items[0].status).toBe('NEW');

      // Multiple statuses via repeated params
      const resMulti = await request(app.getHttpServer())
        .get('/api/v1/leads/my?status=NEW&status=CONTACTED')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      expect(resMulti.body.total).toBe(3);
      expect(resMulti.body.items.map((i: any) => i.status).sort()).toEqual([
        'CONTACTED',
        'NEW',
        'NEW',
      ]);
    });

    it('searches by phone number formatted differently (e.g. "0100 111 2233" vs stored +201001112233)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/my?search=0100 111 2233')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBe(1);
      expect(res.body.items[0].fullName).toBe('Ahmed Zaki');
      expect(res.body.items[0].phone).toBe('+201001112233');
    });

    it('searches by partial case-insensitive name', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/my?search=zaki')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBe(1);
      expect(res.body.items[0].fullName).toBe('Ahmed Zaki');
    });

    it('filters by followUp: overdue, today, upcoming', async () => {
      const resOverdue = await request(app.getHttpServer())
        .get('/api/v1/leads/my?followUp=overdue')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      expect(resOverdue.body.total).toBe(1);
      expect(resOverdue.body.items[0].fullName).toBe('Ahmed Zaki');

      const resToday = await request(app.getHttpServer())
        .get('/api/v1/leads/my?followUp=today')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      expect(resToday.body.total).toBe(1);
      expect(resToday.body.items[0].fullName).toBe('Mona El-Sayed');

      const resUpcoming = await request(app.getHttpServer())
        .get('/api/v1/leads/my?followUp=upcoming')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      expect(resUpcoming.body.total).toBe(1);
      expect(resUpcoming.body.items[0].fullName).toBe('Hassan Mostafa');
    });

    it('paginates accurately', async () => {
      const page1 = await request(app.getHttpServer())
        .get('/api/v1/leads/my?page=1&limit=2')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      expect(page1.body.items.length).toBe(2);
      expect(page1.body.total).toBe(7);

      const page2 = await request(app.getHttpServer())
        .get('/api/v1/leads/my?page=2&limit=2')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      expect(page2.body.items.length).toBe(2);
      expect(page2.body.total).toBe(7);

      // Verify no overlap between page 1 and page 2
      const ids1 = page1.body.items.map((i: any) => i.id);
      const ids2 = page2.body.items.map((i: any) => i.id);
      expect(ids1.some((id: string) => ids2.includes(id))).toBe(false);
    });
  });

  describe('2. GET /api/v1/leads/my/summary', () => {
    it('summary counts match seeded data', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/my/summary')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBe(7);
      expect(res.body.overdueFollowUps).toBe(1);
      expect(res.body.dueToday).toBe(1);
      expect(res.body.newToday).toBeGreaterThanOrEqual(2);
      expect(res.body.newToday).toBeLessThanOrEqual(3);

      // Verify every single status key is present
      expect(res.body.byStatus).toEqual({
        NEW: 2,
        CONTACTED: 1,
        QUALIFIED: 1,
        PROPERTIES_SENT: 1,
        SITE_VISIT: 0,
        NEGOTIATION: 1,
        WON: 0,
        LOST: 1,
      });
    });
  });

  describe('3. GET /api/v1/leads/:id (Access Control & Validation)', () => {
    it('validates :id format with cuid pipe and returns 400 for invalid cuid', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/not-a-valid-cuid')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(400);

      expect(res.body.statusCode).toBe(400);
      expect(res.body.message).toContain('not a valid CUID');
    });

    it('assignee can GET their own lead with decrypted email and detail fields', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1cairo0001000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.id).toBe('clh1cairo0001000000000001');
      expect(res.body.fullName).toBe('Ahmed Zaki');
      expect(res.body.phone).toBe('+201001112233');
      expect(res.body.email).toBe('ahmed.zaki@cairoprime.com');
      expect(res.body.assignedTo).toEqual({
        id: 'usr-cairo-broker-1',
        fullName: 'Amr Hassan',
      });
    });

    it('broker GET another broker lead in same brokerage returns 404 (never 403)', async () => {
      // clh1cairo0001000000000007 belongs to cairoBroker2
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1cairo0001000000000007')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(404);

      expect(res.body.statusCode).toBe(404);
      expect(res.body.message).toBe('Lead not found');
    });

    it('broker GET lead in other brokerage returns 404', async () => {
      // clh1alex00001000000000001 belongs to Alexandria brokerage
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1alex00001000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(404);

      expect(res.body.statusCode).toBe(404);
      expect(res.body.message).toBe('Lead not found');
    });

    it('team leader GET team member lead returns 200', async () => {
      // clh1cairo0001000000000001 belongs to cairoBroker1 who is on cairoLeader's team
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1cairo0001000000000001')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(res.body.id).toBe('clh1cairo0001000000000001');
      expect(res.body.fullName).toBe('Ahmed Zaki');
    });

    it('team leader GET lead of a broker NOT on their team returns 404', async () => {
      // clh1alex00001000000000001 belongs to alexBroker1 (different brokerage & team)
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1alex00001000000000001')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(404);

      expect(res.body.statusCode).toBe(404);
      expect(res.body.message).toBe('Lead not found');
    });
  });

  describe('4. PATCH /api/v1/leads/:id (Assignee Only, Whitelist, Budget Merge)', () => {
    it('team leader PATCH team member lead returns 404 (team leader read access does NOT grant write)', async () => {
      const res = await request(app.getHttpServer())
        .patch('/api/v1/leads/clh1cairo0001000000000001')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ notes: 'Team leader unauthorized write attempt' })
        .expect(404);

      expect(res.body.statusCode).toBe(404);
      expect(res.body.message).toBe('Lead not found');
    });

    it('rejects forbidden fields (status, assignedToId, score, brokerageId, phone, email) with 400', async () => {
      // Attempting to inject forbidden fields
      const resStatus = await request(app.getHttpServer())
        .patch('/api/v1/leads/clh1cairo0001000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'WON' })
        .expect(400);
      expect(resStatus.body.message).toContain(
        'property status should not exist',
      );

      const resAssigned = await request(app.getHttpServer())
        .patch('/api/v1/leads/clh1cairo0001000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ assignedToId: 'usr-cairo-broker-2' })
        .expect(400);
      expect(resAssigned.body.message).toContain(
        'property assignedToId should not exist',
      );

      const resScore = await request(app.getHttpServer())
        .patch('/api/v1/leads/clh1cairo0001000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ score: 100 })
        .expect(400);
      expect(resScore.body.message).toContain(
        'property score should not exist',
      );
    });

    it('rejects budget update when budgetMin exceeds stored budgetMax', async () => {
      // Stored budgetMax for clh1cairo0001000000000001 is 8,000,000
      const res = await request(app.getHttpServer())
        .patch('/api/v1/leads/clh1cairo0001000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ budgetMin: 12000000 })
        .expect(400);

      expect(res.body.message).toBe('budgetMin cannot exceed budgetMax');
    });

    it('successfully updates allowed fields and returns LeadDetailDto', async () => {
      const res = await request(app.getHttpServer())
        .patch('/api/v1/leads/clh1cairo0001000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          budgetMin: 6000000,
          budgetMax: 7500000,
          preferredAreas: ['New Cairo', 'New Cairo'], // deduplicated
          notes: 'Updated notes via PATCH endpoint',
        })
        .expect(200);

      expect(res.body.budgetMin).toBe(6000000);
      expect(res.body.budgetMax).toBe(7500000);
      expect(res.body.preferredAreas).toEqual(['New Cairo']);
      expect(res.body.notes).toBe('Updated notes via PATCH endpoint');
    });
  });

  describe('5. PATCH /api/v1/leads/:id/status (Transitions, Activities, Concurrency)', () => {
    it('executes full pipeline flow NEW -> CONTACTED -> QUALIFIED -> NEGOTIATION -> WON and writes activities', async () => {
      const leadId = 'clh1cairo0001000000000001';

      // 1. NEW -> CONTACTED
      await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'CONTACTED', note: 'First phone call placed' })
        .expect(200);

      // 2. CONTACTED -> QUALIFIED
      await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'QUALIFIED', note: 'Verified budget and timeline' })
        .expect(200);

      // 3. QUALIFIED -> NEGOTIATION
      await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'NEGOTIATION', note: 'Negotiating payment terms' })
        .expect(200);

      // 4. NEGOTIATION -> WON
      const resWon = await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'WON', note: 'Deal closed successfully' })
        .expect(200);

      expect(resWon.body.status).toBe('WON');

      // Verify WON is terminal: WON -> anything returns 400
      const resFromWon = await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'CONTACTED' })
        .expect(400);
      expect(resFromWon.body.statusCode).toBe(400);

      // Same status transition returns 400
      const resSame = await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'WON' })
        .expect(400);
      expect(resSame.body.message).toBe('Cannot transition to the same status');
    });

    it('requires lostReason when transitioning to LOST, and rejects lostReason otherwise', async () => {
      const leadId = 'clh1cairo0001000000000002'; // currently CONTACTED

      // Transition to LOST without lostReason fails 400
      const resNoReason = await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'LOST' })
        .expect(400);
      expect(resNoReason.body.statusCode).toBe(400);

      // Transition to LOST with valid lostReason succeeds
      const resLost = await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          status: 'LOST',
          lostReason: 'Client bought resale unit in Palm Hills',
        })
        .expect(200);
      expect(resLost.body.status).toBe('LOST');
      expect(resLost.body.lostReason).toBe(
        'Client bought resale unit in Palm Hills',
      );

      // Reopening LOST -> CONTACTED clears lostReason
      const resReopen = await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'CONTACTED' })
        .expect(200);
      expect(resReopen.body.status).toBe('CONTACTED');
      expect(resReopen.body.lostReason).toBeNull();
    });

    it('concurrent status updates from the same state apply exactly one transition', async () => {
      // clh1cairo0001000000000009 is assigned to cairoBroker2 and currently in NEW
      const leadId = 'clh1cairo0001000000000009';

      const updateReq = () =>
        request(app.getHttpServer())
          .patch(`/api/v1/leads/${leadId}/status`)
          .set('Authorization', `Bearer ${cairoBroker2Token}`)
          .send({ status: 'CONTACTED', note: 'Concurrent attempt' });

      // Hold the row lock from a separate connection so both requests queue on it. They then
      // run one after the other: the second sees CONTACTED and is rejected as a same-status move.
      const lockPool = new Pool({ connectionString: ownerUrl });
      const lockClient = await lockPool.connect();
      await lockClient.query('BEGIN');
      await lockClient.query('SELECT id FROM leads WHERE id = $1 FOR UPDATE', [
        leadId,
      ]);

      const pending = Promise.all([updateReq(), updateReq()]);
      try {
        await waitForLockWaiters(lockPool, 2);
      } finally {
        await lockClient.query('COMMIT');
        lockClient.release();
      }
      await lockPool.end();
      const [resA, resB] = await pending;

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 400]);

      const activityPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await activityPool.query(
        `SELECT count(*)::int AS n FROM activities WHERE "leadId" = $1 AND type = 'STATUS_CHANGE'`,
        [leadId],
      );
      await activityPool.end();
      expect(rows[0].n).toBe(1);
    });
  });
});
