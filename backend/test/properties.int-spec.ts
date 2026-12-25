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

describe('Properties & Property Options Endpoints (Integration)', () => {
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
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-properties-int-'));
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

  describe('1. Catalog Search & Property Detail (GET /properties, GET /properties/:id)', () => {
    it('returns available properties for caller brokerage by default with pagination', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/properties')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBe(13); // 15 total seeded - 2 unavailable
      expect(res.body.items.length).toBe(13);
      expect(res.body.page).toBe(1);
      expect(res.body.limit).toBe(20);

      // Verify no internal or brokerageId leakage
      for (const item of res.body.items) {
        expect(item.brokerageId).toBeUndefined();
        expect(item.project.brokerageId).toBeUndefined();
        expect(typeof item.priceMin).toBe('number');
        expect(typeof item.priceMax).toBe('number');
        expect(item.isAvailable).toBe(true);
      }
    });

    it('filters by area and propertyType', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/properties?area=New%20Cairo&propertyType=APARTMENT')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBeGreaterThanOrEqual(1);
      for (const item of res.body.items) {
        expect(item.project.area).toBe('New Cairo');
        expect(item.propertyType).toBe('APARTMENT');
      }
    });

    it('filters by price overlap (EGP range overlapping property [priceMin, priceMax])', async () => {
      // Search range: 6M to 7M
      const res = await request(app.getHttpServer())
        .get('/api/v1/properties?priceMin=6000000&priceMax=7000000')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBeGreaterThanOrEqual(1);
      for (const item of res.body.items) {
        expect(item.priceMin).toBeLessThanOrEqual(7000000);
        expect(item.priceMax).toBeGreaterThanOrEqual(6000000);
      }
    });

    it('returns all properties including unavailable when availableOnly=false', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/properties?availableOnly=false')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.total).toBe(15);
      expect(res.body.items.some((i: any) => !i.isAvailable)).toBe(true);
    });

    it('paginates results accurately with page and limit parameters', async () => {
      const page1 = await request(app.getHttpServer())
        .get('/api/v1/properties?page=1&limit=5')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      const page2 = await request(app.getHttpServer())
        .get('/api/v1/properties?page=2&limit=5')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(page1.body.items.length).toBe(5);
      expect(page2.body.items.length).toBe(5);
      expect(page1.body.items[0].id).not.toBe(page2.body.items[0].id);
    });

    it('GET /properties/:id returns property details with project info', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/properties/clh1cairoprop000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.id).toBe('clh1cairoprop000000000001');
      expect(res.body.title).toBe('Palm Hills 3-Bed Apartment');
      expect(res.body.project).toBeDefined();
      expect(res.body.project.name).toBe('Palm Hills New Cairo');
      expect(res.body.project.area).toBe('New Cairo');
      expect(res.body.brokerageId).toBeUndefined();
    });

    it('GET /properties/:id returns 404 for another brokerage property (tenant isolation)', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/properties/clh1alexprop0000000000001')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(404);
    });
  });

  describe('2. Rule-based Matches (GET /leads/:id/property-matches)', () => {
    it('orders budget + area + type match above partial matches and excludes already shared by default', async () => {
      // Ahmed Zaki: budget 5M-8M, preferredAreas: ['New Cairo', 'Mostakbal City'], propertyType: APARTMENT
      const leadId = 'clh1cairo0001000000000001';

      const res = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/property-matches`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThanOrEqual(1);

      const topMatch = res.body[0];
      expect(topMatch.score).toBe(100);
      expect([
        'Palm Hills 3-Bed Apartment',
        'Palm Hills Garden Apartment',
      ]).toContain(topMatch.property.title);
      expect(topMatch.property.project.area).toBe('New Cairo');
      expect(topMatch.property.propertyType).toBe('APARTMENT');
      expect(topMatch.alreadyShared).toBe(false);

      // Verify strict descending score order
      for (let i = 1; i < res.body.length; i++) {
        expect(res.body[i - 1].score).toBeGreaterThanOrEqual(res.body[i].score);
      }
    });

    it('excludes properties already shared unless includeShared=true', async () => {
      // Yasmine Farouk has prop-cairo-01, prop-cairo-07, prop-cairo-08 already shared in seed
      const leadId = 'clh1cairo0001000000000004';

      const defaultRes = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/property-matches`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      const defaultIds = defaultRes.body.map((m: any) => m.property.id);
      expect(defaultIds).not.toContain('clh1cairoprop000000000001');
      expect(defaultIds).not.toContain('clh1cairoprop000000000007');
      expect(defaultIds).not.toContain('clh1cairoprop000000000008');

      const sharedRes = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/property-matches?includeShared=true`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      const sharedMatch = sharedRes.body.find(
        (m: any) => m.property.id === 'clh1cairoprop000000000001',
      );
      expect(sharedMatch).toBeDefined();
      expect(sharedMatch.alreadyShared).toBe(true);
    });
  });

  describe('3. Sharing Property Options (POST /leads/:id/property-options)', () => {
    it('creates options, writes PROPERTIES_SHARED activity, transitions CONTACTED lead to PROPERTIES_SENT, and returns WhatsApp payload', async () => {
      // Mona El-Sayed is CONTACTED and assigned to cairoBroker1
      const leadId = 'clh1cairo0001000000000002';

      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyIds: [
            'clh1cairoprop000000000003',
            'clh1cairoprop000000000004',
          ],
          channel: 'WHATSAPP',
          message: 'Please review these two handpicked options.',
        })
        .expect(201);

      expect(res.body.options.length).toBe(2);
      expect(res.body.options[0].property.id).toBe('clh1cairoprop000000000003');
      expect(res.body.options[0].sendCount).toBe(1);
      expect(res.body.options[0].feedback).toBe('PENDING');

      // Lead transition
      expect(res.body.lead.status).toBe('PROPERTIES_SENT');
      expect(res.body.lead.lastContactedAt).not.toBeNull();

      // WhatsApp prefilled URL
      expect(res.body.whatsapp).toBeDefined();
      expect(res.body.whatsapp.text).toContain('أهلاً Mona،');
      expect(res.body.whatsapp.text).toContain('ZED Towers/Sheikh Zayed');
      expect(res.body.whatsapp.text).toContain('9.0M - 11.0M EGP');
      expect(res.body.whatsapp.text).toContain('Badya/6th of October');
      expect(res.body.whatsapp.text).toContain(
        'Please review these two handpicked options.',
      );
      expect(res.body.whatsapp.url.startsWith('https://wa.me/')).toBe(true);

      // Verify activities in DB: one PROPERTIES_SHARED and one STATUS_CHANGE
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows: actRows } = await dbPool.query(
        `SELECT type, content FROM activities WHERE "leadId" = $1 ORDER BY "occurredAt" DESC`,
        [leadId],
      );
      await dbPool.end();

      const sharedAct = actRows.find(
        (a: any) => a.type === 'PROPERTIES_SHARED',
      );
      expect(sharedAct).toBeDefined();
      expect(sharedAct.content).toContain(
        'Shared 2 properties via WHATSAPP: ZED Towers Sky Duplex, Badya Family Townhouse',
      );

      const statusAct = actRows.find((a: any) => a.type === 'STATUS_CHANGE');
      expect(statusAct).toBeDefined();
    });

    it('resending increments sendCount, updates lastSentAt and channel, but preserves feedback', async () => {
      const leadId = 'clh1cairo0001000000000002';

      // Set feedback on prop-cairo-03 first
      const dbPool = new Pool({ connectionString: ownerUrl });
      await dbPool.query(
        `UPDATE property_options SET feedback = 'INTERESTED', "feedbackNote" = 'Liked park view'
         WHERE "leadId" = $1 AND "propertyId" = 'clh1cairoprop000000000003'`,
        [leadId],
      );
      await dbPool.end();

      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyIds: ['clh1cairoprop000000000003'],
          channel: 'WHATSAPP',
        })
        .expect(201);

      expect(res.body.options[0].sendCount).toBe(2);
      expect(res.body.options[0].feedback).toBe('INTERESTED');
      expect(res.body.options[0].feedbackNote).toBe('Liked park view');
    });

    it('returns 400 and writes nothing when any propertyId is unavailable or from another tenant', async () => {
      const leadId = 'clh1cairo0001000000000001';

      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows: beforeOptions } = await dbPool.query(
        `SELECT count(*)::int as n FROM property_options WHERE "leadId" = $1`,
        [leadId],
      );
      const { rows: beforeActs } = await dbPool.query(
        `SELECT count(*)::int as n FROM activities WHERE "leadId" = $1`,
        [leadId],
      );

      // 1. Unavailable property (prop-cairo-14)
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyIds: [
            'clh1cairoprop000000000001',
            'clh1cairoprop000000000014',
          ],
          channel: 'WHATSAPP',
        })
        .expect(400);

      // 2. Foreign-tenant property (prop-alex-01)
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyIds: [
            'clh1cairoprop000000000001',
            'clh1alexprop0000000000001',
          ],
          channel: 'WHATSAPP',
        })
        .expect(400);

      const { rows: afterOptions } = await dbPool.query(
        `SELECT count(*)::int as n FROM property_options WHERE "leadId" = $1`,
        [leadId],
      );
      const { rows: afterActs } = await dbPool.query(
        `SELECT count(*)::int as n FROM activities WHERE "leadId" = $1`,
        [leadId],
      );
      await dbPool.end();

      expect(afterOptions[0].n).toBe(beforeOptions[0].n);
      expect(afterActs[0].n).toBe(beforeActs[0].n);
    });

    it('returns 404 when non-assignee broker or team leader attempts to share options', async () => {
      const leadId = 'clh1cairo0001000000000001'; // assigned to cairoBroker1

      // Cairo Broker 2 -> 404
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          propertyIds: ['clh1cairoprop000000000001'],
          channel: 'WHATSAPP',
        })
        .expect(404);

      // Team Leader -> 404 (assignee only!)
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          propertyIds: ['clh1cairoprop000000000001'],
          channel: 'WHATSAPP',
        })
        .expect(404);
    });
  });

  describe('4. Read Property Options (GET /leads/:id/property-options)', () => {
    it('team leader can view options of their team members lead (readable access)', async () => {
      // lead 4 is assigned to cairoBroker1 who is in cairoLeader team
      const leadId = 'clh1cairo0001000000000004';

      const res = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(3);
      expect(res.body[0].property.title).toBeDefined();
      expect(res.body[0].sentBy.fullName).toBe('Amr Hassan');
    });

    it('filters options by feedback status', async () => {
      const leadId = 'clh1cairo0001000000000004';

      const res = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/property-options?feedback=INTERESTED`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.length).toBe(1);
      expect(res.body[0].feedback).toBe('INTERESTED');
    });

    it('returns 404 for lead from another brokerage', async () => {
      const alexLeadId = 'clh1alex00001000000000001';

      await request(app.getHttpServer())
        .get(`/api/v1/leads/${alexLeadId}/property-options`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(404);

      // Cross-brokerage check: Alex broker trying to access Cairo lead options -> 404
      const cairoLeadId = 'clh1cairo0001000000000001';
      await request(app.getHttpServer())
        .get(`/api/v1/leads/${cairoLeadId}/property-options`)
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(404);
    });
  });

  describe('5. Lead Feedback & Row-lock Concurrency (PATCH /property-options/:id/feedback)', () => {
    it('sets feedback, note, feedbackAt and writes a NOTE activity in same transaction', async () => {
      const optionId = 'clh1cairoopt0000000000003';

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/property-options/${optionId}/feedback`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          feedback: 'VISIT_REQUESTED',
          note: 'Customer wants to see the unit next Tuesday',
        })
        .expect(200);

      expect(res.body.id).toBe(optionId);
      expect(res.body.feedback).toBe('VISIT_REQUESTED');
      expect(res.body.feedbackNote).toBe(
        'Customer wants to see the unit next Tuesday',
      );
      expect(res.body.feedbackAt).not.toBeNull();

      // Verify NOTE activity written
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT type, content FROM activities WHERE "leadId" = 'clh1cairo0001000000000004' AND type = 'NOTE'
         AND content LIKE '%Feedback on ZED West Parkside Flat: VISIT_REQUESTED%'`,
      );
      await dbPool.end();

      expect(rows.length).toBe(1);
      expect(rows[0].content).toBe(
        'Feedback on ZED West Parkside Flat: VISIT_REQUESTED - Customer wants to see the unit next Tuesday',
      );
    });

    it('returns 404 if caller is not the leads current assignee', async () => {
      const optionId = 'clh1cairoopt0000000000003';

      await request(app.getHttpServer())
        .patch(`/api/v1/property-options/${optionId}/feedback`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          feedback: 'INTERESTED',
        })
        .expect(404);
    });

    it('concurrent feedback updates using row-lock technique -> one 200, one 409', async () => {
      // 1. Create a fresh option to test concurrency
      const leadId = 'clh1cairo0001000000000003'; // assigned to cairoBroker1
      const shareRes = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyIds: ['clh1cairoprop000000000002'],
          channel: 'WHATSAPP',
        })
        .expect(201);

      const optionId = shareRes.body.options[0].id;

      // 2. Lock the row to simulate racing updates
      const lockPool = new Pool({ connectionString: ownerUrl });
      const lockClient = await lockPool.connect();
      await lockClient.query('BEGIN');
      await lockClient.query(
        'SELECT id FROM property_options WHERE id = $1 FOR UPDATE',
        [optionId],
      );

      const pending = Promise.all([
        request(app.getHttpServer())
          .patch(`/api/v1/property-options/${optionId}/feedback`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            feedback: 'INTERESTED',
            note: 'First writer feedback',
          }),
        request(app.getHttpServer())
          .patch(`/api/v1/property-options/${optionId}/feedback`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            feedback: 'NOT_INTERESTED',
            note: 'Second writer feedback',
          }),
      ]);

      await new Promise((resolve) => setTimeout(resolve, 300));
      await lockClient.query('COMMIT');
      lockClient.release();
      await lockPool.end();

      const [resA, resB] = await pending;

      expect([resA.status, resB.status].sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);

      // Exactly one NOTE activity written for this race
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT count(*)::int as n FROM activities WHERE "leadId" = $1 AND content LIKE 'Feedback on Palm Hills Standalone Villa:%'`,
        [leadId],
      );
      await dbPool.end();

      expect(rows[0].n).toBe(1);
    });
  });

  describe('6. Field Tampering Protection (Reject unexpected fields with 400)', () => {
    it('rejects field tampering on POST /leads/:id/property-options', async () => {
      const leadId = 'clh1cairo0001000000000001';

      // Tampering with brokerageId
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyIds: ['clh1cairoprop000000000001'],
          channel: 'WHATSAPP',
          brokerageId: 'hacked-brokerage-id',
        })
        .expect(400);

      // Tampering with sentById
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyIds: ['clh1cairoprop000000000001'],
          channel: 'WHATSAPP',
          sentById: 'usr-cairo-leader',
        })
        .expect(400);

      // Tampering with feedback
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/property-options`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyIds: ['clh1cairoprop000000000001'],
          channel: 'WHATSAPP',
          feedback: 'INTERESTED',
        })
        .expect(400);
    });

    it('rejects PENDING feedback or extra fields on PATCH /property-options/:id/feedback', async () => {
      const optionId = 'clh1cairoopt0000000000001';

      // PENDING feedback is forbidden
      await request(app.getHttpServer())
        .patch(`/api/v1/property-options/${optionId}/feedback`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          feedback: 'PENDING',
        })
        .expect(400);

      // Tampering with brokerageId or updatedAt
      await request(app.getHttpServer())
        .patch(`/api/v1/property-options/${optionId}/feedback`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          feedback: 'INTERESTED',
          brokerageId: 'hacked-brokerage',
        })
        .expect(400);
    });
  });
  describe('7. Concurrent sharing (double tap)', () => {
    it('two simultaneous shares of the same property -> both 201, one option with sendCount 2', async () => {
      // The team leader's own lead; pick an available Cairo property never shared with it
      const leadId = 'clh1cairo0001000000000010';
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT p.id FROM properties p
         WHERE p."brokerageId" = (SELECT "brokerageId" FROM leads WHERE id = $1)
           AND p."isAvailable" = true
           AND NOT EXISTS (SELECT 1 FROM property_options o WHERE o."leadId" = $1 AND o."propertyId" = p.id)
         ORDER BY p.id LIMIT 1`,
        [leadId],
      );
      const propertyId: string = rows[0].id;

      const share = () =>
        request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/property-options`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ propertyIds: [propertyId], channel: 'WHATSAPP' });

      const [a, b] = await Promise.all([share(), share()]);
      expect([a.status, b.status]).toEqual([201, 201]);

      const after = await dbPool.query(
        `SELECT "sendCount" FROM property_options WHERE "leadId" = $1 AND "propertyId" = $2`,
        [leadId, propertyId],
      );
      await dbPool.end();
      expect(after.rows).toHaveLength(1);
      expect(after.rows[0].sendCount).toBe(2);
    });
  });

  describe('8. Closed leads', () => {
    it('sharing options with a LOST lead -> 400', async () => {
      // clh1cairo0001000000000006 is LOST (cairoBroker1)
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000006/property-options')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyIds: ['clh1cairoprop000000000001'],
          channel: 'WHATSAPP',
        })
        .expect(400);
    });
  });
});
