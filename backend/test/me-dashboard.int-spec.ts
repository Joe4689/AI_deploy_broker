import { execSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Pool, types } from 'pg';
import request from 'supertest';

types.setTypeParser(types.builtins.TIMESTAMP, (str: string) =>
  new Date(str.endsWith('Z') ? str : str.replace(' ', 'T') + 'Z'),
);
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { StorageService } from '../src/storage/storage.service';
import { FakeStorageService } from './fakes/fake-storage.service';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Me & Dashboard Endpoints (Integration)', () => {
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
  let cairoBroker2Token: string;
  let alexBroker1Token: string;

  beforeAll(async () => {
    // 1. Find free port
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    port = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    // 2. Boot embedded Postgres
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-me-dash-int-'));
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

    // 6. Set environment variables
    process.env.DATABASE_URL = appUrl;
    process.env.DATABASE_ADMIN_URL = ownerUrl;
    process.env.JWT_SECRET = jwtSecret;
    process.env.FIELD_ENCRYPTION_KEY = encKey;
    process.env.BLIND_INDEX_KEY = blindKey;
    process.env.SEED_USER_PASSWORD = seedPassword;
    process.env.NODE_ENV = 'test';

    // 7. Seed database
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

    // 8. Boot Nest app with overridden configuration
    const testConfigService = {
      get: (key: string, defaultValue?: unknown) => {
        const configMap: Record<string, any> = {
          DATABASE_URL: appUrl,
          DATABASE_ADMIN_URL: ownerUrl,
          JWT_SECRET: jwtSecret,
          FIELD_ENCRYPTION_KEY: encKey,
          BLIND_INDEX_KEY: blindKey,
          SEED_USER_PASSWORD: seedPassword,
          NODE_ENV: 'test',
          NOTIFICATIONS_SCHEDULER_ENABLED: false,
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

    // 9. Login users
    const loginUser = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: seedPassword })
        .expect(200);
      return res.body.accessToken;
    };

    cairoBroker1Token = await loginUser('broker1.cairo@brokeriq.com');
    cairoBroker2Token = await loginUser('broker2.cairo@brokeriq.com');
    alexBroker1Token = await loginUser('broker1.alex@brokeriq.com');
  }, 120000);

  afterAll(async () => {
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

  describe('Part A: Profile & Password (src/me/)', () => {
    it('GET /api/v1/me/profile returns UserResponseDto plus team { id, name } and stats-free fields only', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/me/profile')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body).toMatchObject({
        id: 'usr-cairo-broker-1',
        email: 'broker1.cairo@brokeriq.com',
        fullName: 'Amr Hassan',
        role: 'BROKER',
        seniority: 'MID',
        brokerageId: 'brk-cairo-prime-1',
        teamId: 'team-cairo-prime',
        team: {
          id: 'team-cairo-prime',
          name: 'Cairo Prime Team',
        },
      });

      // Stats-free: no stats fields present on profile
      expect(res.body).not.toHaveProperty('activities');
      expect(res.body).not.toHaveProperty('leadsCount');
      expect(res.body).not.toHaveProperty('dealsCount');
    });

    it('PATCH /api/v1/me/profile updates fullName (trimmed) and phone (normalized to Egyptian mobile)', async () => {
      const res = await request(app.getHttpServer())
        .patch('/api/v1/me/profile')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          fullName: '  Omar Tarek Updated  ',
          phone: '01012345678',
        })
        .expect(200);

      expect(res.body.fullName).toBe('Omar Tarek Updated');
      expect(res.body.phone).toBe('+201012345678');
      expect(res.body.team).toEqual({
        id: 'team-cairo-prime',
        name: 'Cairo Prime Team',
      });

      // Verify persistence via subsequent GET
      const getRes = await request(app.getHttpServer())
        .get('/api/v1/me/profile')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(getRes.body.fullName).toBe('Omar Tarek Updated');
      expect(getRes.body.phone).toBe('+201012345678');
    });

    it('PATCH /api/v1/me/profile rejects tampering with unpermitted fields -> 400', async () => {
      const forbiddenPayloads = [
        { email: 'hacked@brokeriq.com' },
        { role: 'SALES_MANAGER' },
        { seniority: 'SENIOR' },
        { teamId: 'team-alex-coastal' },
        { isActive: false },
        { brokerageId: 'brk-alex-coastal' },
        { passwordHash: 'hacked_hash' },
      ];

      for (const payload of forbiddenPayloads) {
        await request(app.getHttpServer())
          .patch('/api/v1/me/profile')
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send(payload)
          .expect(400);
      }
    });

    it('PATCH /api/v1/me/profile rejects invalid phone numbers or blank names -> 400', async () => {
      // Landline (02...) -> 400
      await request(app.getHttpServer())
        .patch('/api/v1/me/profile')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ phone: '0223456789' })
        .expect(400);

      // Invalid prefix (013...) -> 400
      await request(app.getHttpServer())
        .patch('/api/v1/me/profile')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ phone: '01312345678' })
        .expect(400);

      // Name too short / whitespace only -> 400
      await request(app.getHttpServer())
        .patch('/api/v1/me/profile')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ fullName: '   ' })
        .expect(400);
    });

    it('POST /api/v1/me/change-password with wrong current password returns 400 and increments failedLoginCount', async () => {
      const wrongPass = 'WrongPassword999!';
      const newPass = 'A1' + crypto.randomBytes(12).toString('hex');

      const res = await request(app.getHttpServer())
        .post('/api/v1/me/change-password')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          currentPassword: wrongPass,
          newPassword: newPass,
        })
        .expect(400);

      expect(res.body.message).toBe('Current password is incorrect');

      // Verify failedLoginCount incremented in database
      const dbRes = await ownerPool.query(
        `SELECT "failedLoginCount", "lockedUntil" FROM users WHERE id = 'usr-cairo-broker-1'`,
      );
      expect(dbRes.rows[0].failedLoginCount).toBe(1);
    });

    it('POST /api/v1/me/change-password locks account after 5 failed attempts, refusing subsequent attempts and login', async () => {
      const wrongPass = 'WrongPassword999!';
      const newPass = 'A1' + crypto.randomBytes(12).toString('hex');

      // Make 4 more wrong attempts (already had 1, total reaches 5)
      for (let i = 2; i <= 5; i++) {
        const res = await request(app.getHttpServer())
          .post('/api/v1/me/change-password')
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            currentPassword: wrongPass,
            newPassword: newPass,
          })
          .expect(400);
        expect(res.body.message).toBe('Current password is incorrect');
      }

      // Check account is locked in database
      const dbRes = await ownerPool.query(
        `SELECT "failedLoginCount", "lockedUntil" FROM users WHERE id = 'usr-cairo-broker-1'`,
      );
      expect(dbRes.rows[0].failedLoginCount).toBe(5);
      expect(dbRes.rows[0].lockedUntil).not.toBeNull();
      expect(new Date(dbRes.rows[0].lockedUntil).getTime()).toBeGreaterThan(
        Date.now(),
      );

      // Attempting change-password while locked returns same 400 message
      const lockedRes = await request(app.getHttpServer())
        .post('/api/v1/me/change-password')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          currentPassword: wrongPass,
          newPassword: newPass,
        })
        .expect(400);
      expect(lockedRes.body.message).toBe('Current password is incorrect');

      // Login attempt on /api/v1/auth/login is also refused with 401
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'broker1.cairo@brokeriq.com',
          password: seedPassword,
        })
        .expect(401);
    });

    it('successful password change invalidates old tokens, revokes refresh tokens, and accepts fresh tokens', async () => {
      // Use broker2.cairo@brokeriq.com (fresh account not locked)
      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'broker2.cairo@brokeriq.com',
          password: seedPassword,
        })
        .expect(200);

      const oldAccessToken = loginRes.body.accessToken;
      const oldRefreshToken = loginRes.body.refreshToken;

      // Ensure iat of oldAccessToken is at least 1 second earlier than passwordChangedAt
      await new Promise((resolve) => setTimeout(resolve, 1100));

      // Old access token works right now
      await request(app.getHttpServer())
        .get('/api/v1/me/profile')
        .set('Authorization', `Bearer ${oldAccessToken}`)
        .expect(200);

      const newPassword = 'A1' + crypto.randomBytes(12).toString('hex');

      // Change password
      const changeRes = await request(app.getHttpServer())
        .post('/api/v1/me/change-password')
        .set('Authorization', `Bearer ${oldAccessToken}`)
        .send({
          currentPassword: seedPassword,
          newPassword,
        })
        .expect(200);

      expect(changeRes.body).toHaveProperty('accessToken');
      expect(changeRes.body).toHaveProperty('refreshToken');
      expect(changeRes.body).toHaveProperty('expiresIn');

      const newAccessToken = changeRes.body.accessToken;

      // 1. Old refresh token is rejected on /auth/refresh -> 401
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: oldRefreshToken })
        .expect(401);

      // 2. OLD access token is now rejected on GET /me/profile -> 401 (iat < passwordChangedAt)
      await request(app.getHttpServer())
        .get('/api/v1/me/profile')
        .set('Authorization', `Bearer ${oldAccessToken}`)
        .expect(401);

      // 3. NEW access token works immediately on GET /me/profile -> 200
      await request(app.getHttpServer())
        .get('/api/v1/me/profile')
        .set('Authorization', `Bearer ${newAccessToken}`)
        .expect(200);

      // 4. Login with NEW password works -> 200
      const newLoginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'broker2.cairo@brokeriq.com',
          password: newPassword,
        })
        .expect(200);

      // 5. Login with OLD password fails -> 401
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'broker2.cairo@brokeriq.com',
          password: seedPassword,
        })
        .expect(401);

      // Update broker2 token for subsequent tests
      cairoBroker2Token = newLoginRes.body.accessToken;
    });
  });

  describe('Part B: Dashboard (src/dashboard/)', () => {
    it('GET /api/v1/dashboard/me returns exact counts matching seeded/created data and isolates other brokers/tenants', async () => {
      // Unlock broker 1 for dashboard testing
      await ownerPool.query(
        `UPDATE users SET "failedLoginCount" = 0, "lockedUntil" = null WHERE id = 'usr-cairo-broker-1'`,
      );

      // Re-login broker 1 to get a fresh token
      const broker1Login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'broker1.cairo@brokeriq.com',
          password: seedPassword,
        })
        .expect(200);
      cairoBroker1Token = broker1Login.body.accessToken;

      // 1. Get baseline dashboard for Cairo Broker 1
      const baselineRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/me?period=week')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      const baseline = baselineRes.body;
      expect(baseline.period).toBe('week');
      expect(baseline).toHaveProperty('from');
      expect(baseline).toHaveProperty('to');
      expect(baseline).toHaveProperty('pipeline');
      expect(baseline).toHaveProperty('movement');
      expect(baseline).toHaveProperty('visits');
      expect(baseline).toHaveProperty('offers');
      expect(baseline).toHaveProperty('deals');
      expect(baseline).toHaveProperty('followUps');

      // 2. Create activities:
      // Lead 1 assigned to Cairo Broker 1: 'clh1cairo0001000000000001'
      // Create 1 CALL activity (ANSWERED) for Cairo Broker 1
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000001/activities')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'CALL',
          callOutcome: 'ANSWERED',
          durationSeconds: 180,
          content: 'Discussed compound pricing with buyer',
        })
        .expect(201);

      // Create 1 WHATSAPP activity for Cairo Broker 1
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000001/activities')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'WHATSAPP',
          content: 'Shared unit brochure on WhatsApp',
        })
        .expect(201);

      // Create 1 CALL activity for Cairo Broker 2 (clh1cairo0001000000000007) - MUST NOT count for Broker 1!
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000007/activities')
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          type: 'CALL',
          callOutcome: 'ANSWERED',
          durationSeconds: 60,
          content: 'Broker 2 private call',
        })
        .expect(201);

      // Create 1 CALL activity for Alex Broker 1 (clh1alex00001000000000001) - MUST NOT count for Cairo Broker 1!
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1alex00001000000000001/activities')
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .send({
          type: 'CALL',
          callOutcome: 'ANSWERED',
          durationSeconds: 90,
          content: 'Alex broker call',
        })
        .expect(201);

      // 3. Create site visit for Cairo Broker 1
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000001/site-visits')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          propertyId: 'clh1cairoprop000000000001',
          scheduledAt: new Date(Date.now() + 3600000).toISOString(),
          durationMinutes: 60,
        })
        .expect(201);

      // Create site visit for Cairo Broker 2 - MUST NOT count for Broker 1!
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000007/site-visits')
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          propertyId: 'clh1cairoprop000000000001',
          scheduledAt: new Date(Date.now() + 7200000).toISOString(),
          durationMinutes: 60,
        })
        .expect(201);

      // 4. Create offer for Cairo Broker 1
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000001/offers')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyId: 'clh1cairoprop000000000002',
          areaSqm: 180,
          totalPrice: 8500000,
          downPaymentAmount: 850000,
          installmentYears: 7,
        })
        .expect(201);

      // Create offer for Cairo Broker 2 - MUST NOT count for Broker 1!
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000007/offers')
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          propertyId: 'clh1cairoprop000000000002',
          areaSqm: 180,
          totalPrice: 9000000,
          downPaymentAmount: 900000,
          installmentYears: 5,
        })
        .expect(201);

      // 5. Query updated dashboard for Cairo Broker 1
      const updatedRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/me?period=week')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      const updated = updatedRes.body;

      // Exact increments: Broker 1's stats only
      expect(updated.activity.calls).toBe(baseline.activity.calls + 1);
      expect(updated.activity.answeredCalls).toBe(
        baseline.activity.answeredCalls + 1,
      );
      expect(updated.activity.whatsappMessages).toBe(
        baseline.activity.whatsappMessages + 1,
      );
      expect(updated.visits.scheduled).toBe(baseline.visits.scheduled + 1);
      expect(updated.offers.proposed).toBe(baseline.offers.proposed + 1);

      // Pipeline queue reflects only caller's queue
      expect(updated.pipeline.total).toBe(baseline.pipeline.total);

      // Money fields are numbers
      expect(typeof updated.deals.totalValue).toBe('number');
      expect(typeof updated.deals.totalCommission).toBe('number');
    });

    it('GET /api/v1/dashboard/me accepts period=today and period=month queries', async () => {
      const todayRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/me?period=today')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(todayRes.body.period).toBe('today');
      expect(todayRes.body).toHaveProperty('from');
      expect(todayRes.body).toHaveProperty('to');
      expect(todayRes.body.activity).toBeDefined();

      const monthRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/me?period=month')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(monthRes.body.period).toBe('month');
      expect(monthRes.body.activity).toBeDefined();
    });

    it('GET /api/v1/dashboard/me rejects unauthorized requests without token -> 401', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/dashboard/me')
        .expect(401);
    });
  });
});
