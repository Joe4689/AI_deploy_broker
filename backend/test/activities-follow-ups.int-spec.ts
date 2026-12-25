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

describe('Activities & Follow-ups Endpoints (Integration)', () => {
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
    dbDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'brokeriq-activities-followups-int-'),
    );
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

  describe('1. Activities: Auto first contact & lastContactedAt', () => {
    it('CALL NO_ANSWER keeps lead in NEW, does not write STATUS_CHANGE, but updates lastContactedAt', async () => {
      // clh1cairo0001000000000001 is NEW and assigned to cairoBroker1
      const leadId = 'clh1cairo0001000000000001';
      const callTime = new Date(Date.now() - 60 * 1000).toISOString();

      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'CALL',
          callOutcome: 'NO_ANSWER',
          durationSeconds: 0,
          occurredAt: callTime,
        })
        .expect(201);

      expect(res.body.type).toBe('CALL');
      expect(res.body.callOutcome).toBe('NO_ANSWER');
      expect(res.body.lead.status).toBe('NEW');
      expect(new Date(res.body.lead.lastContactedAt).getTime()).toBe(
        new Date(callTime).getTime(),
      );

      // Verify no STATUS_CHANGE activity was created in DB
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT count(*)::int as n FROM activities WHERE "leadId" = $1 AND type = 'STATUS_CHANGE'`,
        [leadId],
      );
      await dbPool.end();
      expect(rows[0].n).toBe(0);
    });

    it('CALL ANSWERED on a NEW lead transitions lead to CONTACTED, writes STATUS_CHANGE, and sets lastContactedAt', async () => {
      const leadId = 'clh1cairo0001000000000001';
      const callTime = new Date().toISOString();

      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'CALL',
          callOutcome: 'ANSWERED',
          durationSeconds: 180,
          content: 'Client answered and discussed unit preferences',
          occurredAt: callTime,
        })
        .expect(201);

      expect(res.body.type).toBe('CALL');
      expect(res.body.callOutcome).toBe('ANSWERED');
      expect(res.body.lead.status).toBe('CONTACTED');
      expect(new Date(res.body.lead.lastContactedAt).getTime()).toBe(
        new Date(callTime).getTime(),
      );

      // Verify STATUS_CHANGE activity was written in DB
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT type, "fromStatus", "toStatus" FROM activities WHERE "leadId" = $1 AND type = 'STATUS_CHANGE'`,
        [leadId],
      );
      await dbPool.end();
      expect(rows.length).toBe(1);
      expect(rows[0].fromStatus).toBe('NEW');
      expect(rows[0].toStatus).toBe('CONTACTED');
    });
  });

  describe('2. Validation & Tampering: HTTP 400 enforcement', () => {
    const leadId = 'clh1cairo0001000000000001';

    it('NOTE without content -> 400', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'NOTE',
        })
        .expect(400);

      expect(res.body.message).toBeDefined();
    });

    it('CALL without outcome -> 400', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'CALL',
        })
        .expect(400);

      expect(res.body.message).toBeDefined();
    });

    it('STATUS_CHANGE type -> 400', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'STATUS_CHANGE',
        })
        .expect(400);

      expect(res.body.message).toBeDefined();
    });

    it('future occurredAt (> 2 min) -> 400', async () => {
      const futureDate = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'NOTE',
          content: 'Future activity note',
          occurredAt: futureDate,
        })
        .expect(400);

      expect(res.body.message).toBeDefined();
    });

    it('body with userId / brokerageId / completedAt -> 400 (tampering)', async () => {
      // Activity POST tampering
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'NOTE',
          content: 'Valid note',
          userId: 'usr-tampered-id',
        })
        .expect(400);

      // Follow-up POST tampering
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/follow-ups`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'CALL',
          dueAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          brokerageId: 'brk-tampered-id',
        })
        .expect(400);

      // Follow-up PATCH tampering
      await request(app.getHttpServer())
        .patch('/api/v1/follow-ups/fu-cairo-1-1')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          completedAt: new Date().toISOString(),
        })
        .expect(400);
    });
  });

  describe('3. Authorization, Ownership & Multi-tenancy Isolation', () => {
    const cairo1LeadId = 'clh1cairo0001000000000001';

    it('non-assignee broker POST activity -> 404', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${cairo1LeadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          type: 'NOTE',
          content: 'Unauthorized attempt by broker 2',
        })
        .expect(404);
    });

    it('team leader POST activity on team member lead -> 404', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${cairo1LeadId}/activities`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          type: 'NOTE',
          content: 'Team leader attempt to write activity',
        })
        .expect(404);
    });

    it('team leader GET timeline of team member lead -> 200', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/leads/${cairo1LeadId}/timeline`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(Array.isArray(res.body.items)).toBe(true);
      expect(res.body.items.length).toBeGreaterThan(0);
    });

    it('other brokerage -> 404 (multi-tenant boundary)', async () => {
      // Alex broker attempting to read timeline of Cairo lead
      await request(app.getHttpServer())
        .get(`/api/v1/leads/${cairo1LeadId}/timeline`)
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(404);

      // Alex broker attempting to write activity on Cairo lead
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${cairo1LeadId}/activities`)
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .send({
          type: 'NOTE',
          content: 'Cross tenant attempt',
        })
        .expect(404);
    });
  });

  describe('4. Timeline cursor pagination', () => {
    const leadId = 'clh1cairo0001000000000003';

    it('walks cursor pages without duplicates or gaps, newest first', async () => {
      // Create 5 activities with distinct timestamps
      const baseTime = Date.now() - 100000;
      for (let i = 1; i <= 5; i++) {
        await request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/activities`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            type: 'NOTE',
            content: `Pagination test note ${i}`,
            occurredAt: new Date(baseTime + i * 10000).toISOString(),
          })
          .expect(201);
      }

      // Page 1 with limit=2
      const page1 = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/timeline?limit=2`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(page1.body.items.length).toBe(2);
      expect(page1.body.nextCursor).toBeDefined();

      // Page 2 with limit=2
      const page2 = await request(app.getHttpServer())
        .get(
          `/api/v1/leads/${leadId}/timeline?limit=2&cursor=${page1.body.nextCursor}`,
        )
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(page2.body.items.length).toBe(2);
      expect(page2.body.nextCursor).toBeDefined();

      // Page 3 with limit=2
      const page3 = await request(app.getHttpServer())
        .get(
          `/api/v1/leads/${leadId}/timeline?limit=2&cursor=${page2.body.nextCursor}`,
        )
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      // Ensure no duplicates between pages
      const ids1 = page1.body.items.map((i: any) => i.id);
      const ids2 = page2.body.items.map((i: any) => i.id);
      const ids3 = page3.body.items.map((i: any) => i.id);

      const allIds = [...ids1, ...ids2, ...ids3];
      const uniqueIds = new Set(allIds);
      expect(uniqueIds.size).toBe(allIds.length);

      // Verify newest first ordering
      const allOccurred = [
        ...page1.body.items,
        ...page2.body.items,
        ...page3.body.items,
      ].map((i) => new Date(i.occurredAt).getTime());

      for (let i = 0; i < allOccurred.length - 1; i++) {
        expect(allOccurred[i]).toBeGreaterThanOrEqual(allOccurred[i + 1]);
      }
    });

    it('returns 400 for invalid cursor string', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/timeline?cursor=invalid_base64_json!`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(400);
    });
  });

  describe('5. Follow-ups: Lead.nextFollowUpAt invariant on create/update/complete/cancel', () => {
    // clh1cairo0001000000000005 has no pending follow-ups initially
    const leadId = 'clh1cairo0001000000000005';
    let followUp1Id: string;
    let followUp2Id: string;
    let followUp1DueAt: string;
    let followUp2DueAt: string;

    const dueDay5 = new Date(Date.now() + 5 * 24 * 3600 * 1000);
    const dueDay2 = new Date(Date.now() + 2 * 24 * 3600 * 1000);
    const dueDay8 = new Date(Date.now() + 8 * 24 * 3600 * 1000);

    const getLeadNextFollowUpFromDb = async () => {
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT ("nextFollowUpAt" AT TIME ZONE 'UTC') as "nextFollowUpAt" FROM leads WHERE id = $1`,
        [leadId],
      );
      await dbPool.end();
      return rows[0].nextFollowUpAt ? new Date(rows[0].nextFollowUpAt) : null;
    };

    it('create follow-up 1 sets lead.nextFollowUpAt to dueDay5', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/follow-ups`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'CALL',
          dueAt: dueDay5.toISOString(),
          note: 'Follow up in 5 days',
        })
        .expect(201);

      followUp1Id = res.body.id;
      followUp1DueAt = res.body.dueAt;
      const dbNext = await getLeadNextFollowUpFromDb();
      expect(dbNext?.toISOString()).toBe(
        new Date(followUp1DueAt).toISOString(),
      );
    });

    it('create follow-up 2 (earlier dueDay2) updates lead.nextFollowUpAt to dueDay2', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/follow-ups`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'MEETING',
          dueAt: dueDay2.toISOString(),
          note: 'Earlier meeting in 2 days',
        })
        .expect(201);

      followUp2Id = res.body.id;
      followUp2DueAt = res.body.dueAt;
      const dbNext = await getLeadNextFollowUpFromDb();
      expect(dbNext?.toISOString()).toBe(
        new Date(followUp2DueAt).toISOString(),
      );
    });

    it('patch follow-up 2 to dueDay8 updates lead.nextFollowUpAt back to follow-up 1 (dueDay5)', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/follow-ups/${followUp2Id}`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          dueAt: dueDay8.toISOString(),
        })
        .expect(200);

      followUp2DueAt = res.body.dueAt;
      const dbNext = await getLeadNextFollowUpFromDb();
      expect(dbNext?.toISOString()).toBe(
        new Date(followUp1DueAt).toISOString(),
      );
    });

    it('complete follow-up 1 leaves follow-up 2 as next, updating lead.nextFollowUpAt to dueDay8', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/follow-ups/${followUp1Id}/complete`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          note: 'Done call with client',
        })
        .expect(200);

      const dbNext = await getLeadNextFollowUpFromDb();
      expect(dbNext?.toISOString()).toBe(
        new Date(followUp2DueAt).toISOString(),
      );
    });

    it('cancel follow-up 2 leaves no pending follow-ups, setting lead.nextFollowUpAt to null', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/follow-ups/${followUp2Id}/cancel`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      const dbNext = await getLeadNextFollowUpFromDb();
      expect(dbNext).toBeNull();
    });
  });

  describe('6. completeFollowUpId atomic activity completion', () => {
    const leadId = 'clh1cairo0001000000000004';
    let targetFollowUpId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/follow-ups`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'CALL',
          dueAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          note: 'Pending call to complete atomically',
        })
        .expect(201);
      targetFollowUpId = res.body.id;
    });

    it('completeFollowUpId marks follow-up DONE and recomputes nextFollowUpAt atomically', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'CALL',
          callOutcome: 'ANSWERED',
          durationSeconds: 90,
          content: 'Spoke with client and resolved follow-up',
          completeFollowUpId: targetFollowUpId,
        })
        .expect(201);

      expect(res.body.type).toBe('CALL');

      // Verify follow-up status in DB
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT status, "completedAt" FROM follow_ups WHERE id = $1`,
        [targetFollowUpId],
      );
      await dbPool.end();
      expect(rows[0].status).toBe('DONE');
      expect(rows[0].completedAt).not.toBeNull();
    });

    it('invalid or foreign completeFollowUpId returns 400 and creates NO activity', async () => {
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows: beforeRows } = await dbPool.query(
        `SELECT count(*)::int as n FROM activities WHERE "leadId" = $1`,
        [leadId],
      );
      const beforeCount = beforeRows[0].n;

      // Foreign follow-up from Cairo Broker 2
      const foreignFollowUpId = 'clh1cairofu00000000000201';

      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'NOTE',
          content: 'This should fail and roll back',
          completeFollowUpId: foreignFollowUpId,
        })
        .expect(400);

      const { rows: afterRows } = await dbPool.query(
        `SELECT count(*)::int as n FROM activities WHERE "leadId" = $1`,
        [leadId],
      );
      await dbPool.end();

      // Count of activities MUST remain unchanged
      expect(afterRows[0].n).toBe(beforeCount);
    });
  });

  describe('7. Agenda ranges and broker isolation (GET /follow-ups/my)', () => {
    it('returns overdue pending follow-ups for caller', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/follow-ups/my?range=overdue')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBeGreaterThanOrEqual(1);
      for (const item of res.body.items) {
        expect(item.status).toBe('PENDING');
        expect(item.user.id).toBeDefined();
        // Lead details decrypted and present
        expect(item.lead.id).toBeDefined();
        expect(item.lead.phone).toMatch(/^\+20\d{10}$/);
        expect(item.lead.status).toBeDefined();
      }
    });

    it('returns today pending follow-ups for caller', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/follow-ups/my?range=today')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBeGreaterThanOrEqual(1);
      for (const item of res.body.items) {
        expect(item.status).toBe('PENDING');
      }
    });

    it('returns upcoming pending follow-ups for caller', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/follow-ups/my?range=upcoming')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBeGreaterThanOrEqual(1);
      for (const item of res.body.items) {
        expect(item.status).toBe('PENDING');
      }
    });

    it('excludes other brokers follow-ups in agenda', async () => {
      const resBroker1 = await request(app.getHttpServer())
        .get('/api/v1/follow-ups/my?range=all')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      const resBroker2 = await request(app.getHttpServer())
        .get('/api/v1/follow-ups/my?range=all')
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .expect(200);

      const b1Ids = resBroker1.body.items.map((i: any) => i.id);
      const b2Ids = resBroker2.body.items.map((i: any) => i.id);

      // No overlap in follow-up IDs between two brokers
      expect(b1Ids.some((id: string) => b2Ids.includes(id))).toBe(false);
    });
  });

  describe('8. Follow-up limit enforcement (Max 20 pending per lead)', () => {
    it('returns 400 when attempting to create 21st pending follow-up on a lead', async () => {
      const leadId = 'clh1cairo0001000000000006';

      // Seed 20 pending follow-ups
      const baseTime = Date.now() + 24 * 3600 * 1000;
      for (let i = 1; i <= 20; i++) {
        await request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/follow-ups`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            type: 'CALL',
            dueAt: new Date(baseTime + i * 3600 * 1000).toISOString(),
            note: `Pending follow-up ${i}`,
          })
          .expect(201);
      }

      // 21st follow-up must fail with 400
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/follow-ups`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'CALL',
          dueAt: new Date(baseTime + 25 * 3600 * 1000).toISOString(),
          note: '21st follow-up',
        })
        .expect(400);

      expect(res.body.message).toBe(
        'Lead cannot have more than 20 pending follow-ups',
      );
    });
  });
  describe('6. Follow-ups: concurrent mutations', () => {
    it('complete and cancel racing on the same follow-up -> one 200, one 409, one NOTE activity', async () => {
      const leadId = 'clh1cairo0001000000000005';
      const created = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/follow-ups`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'CALL',
          dueAt: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
        })
        .expect(201);
      const followUpId: string = created.body.id;

      // Hold the row lock so both requests pass the PENDING read and queue on the conditional update.
      const lockPool = new Pool({ connectionString: ownerUrl });
      const lockClient = await lockPool.connect();
      await lockClient.query('BEGIN');
      await lockClient.query(
        'SELECT id FROM follow_ups WHERE id = $1 FOR UPDATE',
        [followUpId],
      );

      const pending = Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/follow-ups/${followUpId}/complete`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({ note: 'Race complete note' }),
        request(app.getHttpServer())
          .post(`/api/v1/follow-ups/${followUpId}/cancel`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({}),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 300));
      await lockClient.query('COMMIT');
      lockClient.release();
      await lockPool.end();
      const [completeRes, cancelRes] = await pending;

      expect(
        [completeRes.status, cancelRes.status].sort((a, b) => a - b),
      ).toEqual([200, 409]);

      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT count(*)::int AS n FROM activities WHERE "leadId" = $1 AND content = 'Race complete note'`,
        [leadId],
      );
      await dbPool.end();
      expect(rows[0].n).toBe(completeRes.status === 200 ? 1 : 0);
    });
  });

  describe('8. Review fixes: concurrency and LOST cleanup', () => {
    it('two answered calls on a NEW lead at once are both logged; exactly one STATUS_CHANGE', async () => {
      // clh1cairo0001000000000009 is NEW and assigned to cairoBroker2 (unused elsewhere in this file)
      const leadId = 'clh1cairo0001000000000009';
      const logCall = () =>
        request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/activities`)
          .set('Authorization', `Bearer ${cairoBroker2Token}`)
          .send({
            type: 'CALL',
            callOutcome: 'ANSWERED',
            content: 'Concurrent call',
          });

      const [a, b] = await Promise.all([logCall(), logCall()]);
      expect([a.status, b.status]).toEqual([201, 201]);

      const dbPool = new Pool({ connectionString: ownerUrl });
      const calls = await dbPool.query(
        `SELECT count(*)::int AS n FROM activities WHERE "leadId" = $1 AND type = 'CALL' AND content = 'Concurrent call'`,
        [leadId],
      );
      const changes = await dbPool.query(
        `SELECT count(*)::int AS n FROM activities WHERE "leadId" = $1 AND type = 'STATUS_CHANGE'`,
        [leadId],
      );
      const lead = await dbPool.query(
        `SELECT status FROM leads WHERE id = $1`,
        [leadId],
      );
      await dbPool.end();
      expect(calls.rows[0].n).toBe(2);
      expect(changes.rows[0].n).toBe(1);
      expect(lead.rows[0].status).toBe('CONTACTED');
    });

    it('marking a lead LOST cancels its pending follow-ups and clears nextFollowUpAt', async () => {
      // clh1cairo0001000000000003 (cairoBroker1, QUALIFIED) has a seeded PENDING follow-up
      const leadId = 'clh1cairo0001000000000003';
      const dbPool = new Pool({ connectionString: ownerUrl });
      const before = await dbPool.query(
        `SELECT count(*)::int AS n FROM follow_ups WHERE "leadId" = $1 AND status = 'PENDING'`,
        [leadId],
      );
      expect(before.rows[0].n).toBeGreaterThan(0);

      await request(app.getHttpServer())
        .patch(`/api/v1/leads/${leadId}/status`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ status: 'LOST', lostReason: 'Bought elsewhere' })
        .expect(200);

      const pending = await dbPool.query(
        `SELECT count(*)::int AS n FROM follow_ups WHERE "leadId" = $1 AND status = 'PENDING'`,
        [leadId],
      );
      const lead = await dbPool.query(
        `SELECT "nextFollowUpAt" FROM leads WHERE id = $1`,
        [leadId],
      );
      await dbPool.end();
      expect(pending.rows[0].n).toBe(0);
      expect(lead.rows[0].nextFollowUpAt).toBeNull();
    });
  });
});
