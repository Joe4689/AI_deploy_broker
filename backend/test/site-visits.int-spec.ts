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

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Site Visits Endpoints (Integration)', () => {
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
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-site-visits-int-'));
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

    // 8. Boot Nest app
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

  describe('1. Schedule site visit & auto-transition lead status', () => {
    it('schedule moves PROPERTIES_SENT lead to SITE_VISIT and writes activities', async () => {
      // clh1cairo0001000000000004 is currently in PROPERTIES_SENT, assigned to cairoBroker1
      const leadId = 'clh1cairo0001000000000004';
      const visitTime = new Date(Date.now() + 5 * 24 * 3600 * 1000);
      visitTime.setMinutes(0, 0, 0);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          propertyId: 'clh1cairoprop000000000001',
          scheduledAt: visitTime.toISOString(),
          durationMinutes: 60,
          meetingPoint: 'Sales Center Gate 1',
          note: 'Customer wants morning unit tour',
        })
        .expect(201);

      expect(res.body.id).toBeDefined();
      expect(res.body.status).toBe('SCHEDULED');
      expect(res.body.durationMinutes).toBe(60);
      expect(res.body.endsAt).toBeDefined();
      expect(res.body.project.name).toBe('Palm Hills New Cairo');
      expect(res.body.property.title).toBe('Palm Hills 3-Bed Apartment');

      // Verify DB lead status moved to SITE_VISIT
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows: leadRows } = await dbPool.query(
        `SELECT status FROM leads WHERE id = $1`,
        [leadId],
      );
      expect(leadRows[0].status).toBe('SITE_VISIT');

      // Verify activities: one SITE_VISIT activity and one STATUS_CHANGE activity
      const { rows: actRows } = await dbPool.query(
        `SELECT type, content FROM activities WHERE "leadId" = $1 ORDER BY "occurredAt" DESC`,
        [leadId],
      );
      await dbPool.end();

      const siteVisitAct = actRows.find((a: any) => a.type === 'SITE_VISIT');
      const statusChangeAct = actRows.find(
        (a: any) => a.type === 'STATUS_CHANGE',
      );

      expect(siteVisitAct).toBeDefined();
      expect(siteVisitAct.content).toContain(
        'Site visit scheduled at Palm Hills New Cairo on',
      );
      expect(statusChangeAct).toBeDefined();
    });
  });

  describe('2. Overlap validation & advisory lock serialization', () => {
    it('overlapping schedule for same broker -> 409', async () => {
      const leadId = 'clh1cairo0001000000000004';
      const visitTime = new Date(Date.now() + 6 * 24 * 3600 * 1000);
      visitTime.setMinutes(0, 0, 0);

      // 1. Create first visit (10:00 - 11:00)
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          scheduledAt: visitTime.toISOString(),
          durationMinutes: 60,
        })
        .expect(201);

      // 2. Overlapping visit (10:30 - 11:30) for same broker
      const overlapTime = new Date(visitTime.getTime() + 30 * 60 * 1000);
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          scheduledAt: overlapTime.toISOString(),
          durationMinutes: 60,
        })
        .expect(409);

      expect(res.body.message).toBe(
        'Broker has an overlapping scheduled site visit',
      );
    });

    it('two concurrent overlapping POSTs for the same broker -> exactly one 201 (advisory lock proves serialization)', async () => {
      const leadId = 'clh1cairo0001000000000004';
      const baseTime = new Date(Date.now() + 8 * 24 * 3600 * 1000);
      baseTime.setMinutes(0, 0, 0);

      const overlapTime = new Date(baseTime.getTime() + 30 * 60 * 1000);

      const [res1, res2] = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/site-visits`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            projectId: 'clh1cairoproj000000000001',
            scheduledAt: baseTime.toISOString(),
            durationMinutes: 60,
          }),
        request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/site-visits`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            projectId: 'clh1cairoproj000000000001',
            scheduledAt: overlapTime.toISOString(),
            durationMinutes: 60,
          }),
      ]);

      const statuses = [res1.status, res2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);
    });

    it('different brokers same time -> both fine', async () => {
      const sameTime = new Date(Date.now() + 9 * 24 * 3600 * 1000);
      sameTime.setMinutes(0, 0, 0);

      // Cairo Broker 1 on lead 4
      const p1 = request(app.getHttpServer())
        .post(`/api/v1/leads/clh1cairo0001000000000004/site-visits`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          scheduledAt: sameTime.toISOString(),
          durationMinutes: 60,
        });

      // Cairo Broker 2 on lead 7 (assigned to cairoBroker2)
      const p2 = request(app.getHttpServer())
        .post(`/api/v1/leads/clh1cairo0001000000000007/site-visits`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          scheduledAt: sameTime.toISOString(),
          durationMinutes: 60,
        });

      const [res1, res2] = await Promise.all([p1, p2]);
      expect(res1.status).toBe(201);
      expect(res2.status).toBe(201);
    });
  });

  describe('3. Property & Tenant cross-validation', () => {
    it('propertyId from another project -> 400', async () => {
      const leadId = 'clh1cairo0001000000000004';
      const visitTime = new Date(Date.now() + 11 * 24 * 3600 * 1000);

      // clh1cairoprop000000000005 belongs to Il Bosco (clh1cairoproj000000000004), not Palm Hills (01)
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          propertyId: 'clh1cairoprop000000000005',
          scheduledAt: visitTime.toISOString(),
        })
        .expect(400);

      expect(res.body.message).toBe(
        'Property does not belong to the specified project',
      );
    });

    it('foreign tenant project -> 400/404', async () => {
      const leadId = 'clh1cairo0001000000000004';
      const visitTime = new Date(Date.now() + 12 * 24 * 3600 * 1000);

      // Foreign project in Alex Luxury Estates
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1alexproj0000000000001',
          scheduledAt: visitTime.toISOString(),
        });

      expect([400, 404]).toContain(res.status);
    });
  });

  describe('4. Reschedule / Edit Site Visit', () => {
    it('reschedule increments count and creates activity', async () => {
      const visitId = 'clh1cairosv0000000000002'; // upcoming visit for cairoBroker1
      const newTime = new Date(Date.now() + 14 * 24 * 3600 * 1000);
      newTime.setMinutes(0, 0, 0);

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/site-visits/${visitId}`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          scheduledAt: newTime.toISOString(),
          durationMinutes: 90,
          meetingPoint: 'Updated Gate 4',
        })
        .expect(200);

      expect(res.body.rescheduleCount).toBe(1);
      expect(res.body.durationMinutes).toBe(90);
      expect(res.body.meetingPoint).toBe('Updated Gate 4');

      // Verify activity created
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT type, content FROM activities WHERE "leadId" = 'clh1cairo0001000000000005' AND type = 'SITE_VISIT'
         AND content LIKE 'Site visit rescheduled from%'`,
      );
      await dbPool.end();

      expect(rows.length).toBeGreaterThan(0);
    });
  });

  describe('5. Time Window Enforcement', () => {
    it('complete before time window -> 400', async () => {
      const visitId = 'clh1cairosv0000000000002'; // scheduled 14 days in future

      const res = await request(app.getHttpServer())
        .post(`/api/v1/site-visits/${visitId}/complete`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          outcome: 'VERY_INTERESTED',
          note: 'Premature completion',
        })
        .expect(400);

      expect(res.body.message).toBe(
        'Site visit cannot be marked completed before the allowed time window',
      );
    });

    it('no-show before time window -> 400', async () => {
      const visitId = 'clh1cairosv0000000000002';

      const res = await request(app.getHttpServer())
        .post(`/api/v1/site-visits/${visitId}/no-show`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          note: 'Premature no-show',
        })
        .expect(400);

      expect(res.body.message).toBe(
        'Site visit cannot be marked no-show before the allowed time window',
      );
    });
  });

  describe('6. Complete & Cancel Concurrency Race', () => {
    it('complete+cancel race (row-lock technique) -> one 200 one 409', async () => {
      // The team leader's own lead: the leader has no seeded visits, so this booking cannot
      // collide with a fixed daily seed slot whatever the time of day
      const leadId = 'clh1cairo0001000000000010';
      const visitTime = new Date(Date.now() + 10 * 60 * 1000); // 10 min future (within 30 min completion window)

      const created = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          scheduledAt: visitTime.toISOString(),
          durationMinutes: 60,
        })
        .expect(201);

      const visitId = created.body.id;

      // Hold row lock so both requests queue on conditional update
      const dbPool = new Pool({ connectionString: ownerUrl });
      const lockClient = await dbPool.connect();
      await lockClient.query('BEGIN');
      await lockClient.query(
        'SELECT id FROM site_visits WHERE id = $1 FOR UPDATE',
        [visitId],
      );

      const pending = Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/site-visits/${visitId}/complete`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ outcome: 'INTERESTED', note: 'Race complete note' }),
        request(app.getHttpServer())
          .post(`/api/v1/site-visits/${visitId}/cancel`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ reason: 'Race cancellation reason' }),
      ]);

      await new Promise((resolve) => setTimeout(resolve, 300));
      await lockClient.query('COMMIT');
      lockClient.release();
      await dbPool.end();

      const [res1, res2] = await pending;
      expect([res1.status, res2.status].sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
    });
  });

  describe('7. Access Control (Permissions)', () => {
    it('non-assignee / team leader writes -> 404, team leader read -> 200', async () => {
      const leadId = 'clh1cairo0001000000000004'; // assigned to cairoBroker1
      const visitTime = new Date(Date.now() + 15 * 24 * 3600 * 1000);

      // Team leader write attempt -> 404
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          scheduledAt: visitTime.toISOString(),
        })
        .expect(404);

      // Team leader read -> 200 OK (assignee is in their team)
      const readRes = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(Array.isArray(readRes.body)).toBe(true);

      // Other broker write attempt on site visit -> 404
      await request(app.getHttpServer())
        .patch('/api/v1/site-visits/clh1cairosv0000000000001')
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({ meetingPoint: 'Unauthorized update' })
        .expect(404);

      // Cross-tenant access attempt by Alex broker -> 404
      await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(404);
    });
  });

  describe('8. Agenda ranges & decryption', () => {
    it('agenda ranges correct and decrypts phone', async () => {
      // 1. today
      const todayRes = await request(app.getHttpServer())
        .get('/api/v1/site-visits/my?range=today')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(todayRes.body.items).toBeDefined();
      expect(todayRes.body.items.length).toBeGreaterThanOrEqual(1);
      for (const item of todayRes.body.items) {
        expect(item.lead.phone.startsWith('+20')).toBe(true);
      }

      // 2. upcoming
      const upcomingRes = await request(app.getHttpServer())
        .get('/api/v1/site-visits/my?range=upcoming')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(upcomingRes.body.items.length).toBeGreaterThanOrEqual(1);

      // 3. past
      const pastRes = await request(app.getHttpServer())
        .get('/api/v1/site-visits/my?range=past')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(pastRes.body.items.length).toBeGreaterThanOrEqual(1);

      // 4. all
      const allRes = await request(app.getHttpServer())
        .get('/api/v1/site-visits/my?range=all')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(allRes.body.total).toBeGreaterThanOrEqual(
        todayRes.body.items.length +
          upcomingRes.body.items.length +
          pastRes.body.items.length,
      );
    });
  });

  describe('9. Parameter Tampering', () => {
    it('tampering -> 400', async () => {
      const leadId = 'clh1cairo0001000000000004';
      const visitTime = new Date(Date.now() + 18 * 24 * 3600 * 1000);

      // Attempt to tamper with userId, brokerageId, status, rescheduleCount, completedAt
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          scheduledAt: visitTime.toISOString(),
          userId: 'usr-attacker',
        })
        .expect(400);

      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          scheduledAt: visitTime.toISOString(),
          status: 'COMPLETED',
        })
        .expect(400);

      await request(app.getHttpServer())
        .patch('/api/v1/site-visits/clh1cairosv0000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          rescheduleCount: 99,
        })
        .expect(400);

      await request(app.getHttpServer())
        .patch('/api/v1/site-visits/clh1cairosv0000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          completedAt: new Date().toISOString(),
        })
        .expect(400);
    });
  });

  describe('10. Closed leads', () => {
    it('booking a visit for a LOST lead -> 400', async () => {
      // clh1cairo0001000000000006 is LOST (cairoBroker1)
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000006/site-visits')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          scheduledAt: new Date(
            Date.now() + 25 * 24 * 3600 * 1000,
          ).toISOString(),
        })
        .expect(400);
    });

    it('marking a lead LOST cancels its scheduled visits', async () => {
      // clh1cairo0001000000000002 is CONTACTED (cairoBroker1); book a visit far from seeded slots
      const leadId = 'clh1cairo0001000000000002';
      const visitTime = new Date(Date.now() + 20 * 24 * 3600 * 1000);
      visitTime.setUTCHours(6, 0, 0, 0);
      const created = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/site-visits`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          projectId: 'clh1cairoproj000000000001',
          scheduledAt: visitTime.toISOString(),
        })
        .expect(201);

      await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'LOST', lostReason: 'Changed plans' })
        .expect(200);

      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT status, "cancelReason" FROM site_visits WHERE id = $1`,
        [created.body.id],
      );
      await dbPool.end();
      expect(rows[0].status).toBe('CANCELLED');
      expect(rows[0].cancelReason).toBe('Lead lost');
    });
  });
});
