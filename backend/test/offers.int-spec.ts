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

describe('Offers Endpoints (Integration)', () => {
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
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-offers-int-'));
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

  describe('1. First offer creation & status transition', () => {
    it('first offer moves SITE_VISIT lead to NEGOTIATION and creates OFFER activity', async () => {
      // clh1cairo0001000000000007 is assigned to cairoBroker2, currently in SITE_VISIT
      const leadId = 'clh1cairo0001000000000007';
      const propertyId = 'clh1cairoprop000000000001';

      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          propertyId,
          unitCode: 'B12-304',
          floor: 3,
          areaSqm: 180,
          totalPrice: 10500000,
          downPaymentAmount: 1575000,
          installmentYears: 8,
          discountPercent: 5,
          maintenanceDeposit: 800000,
          paymentPlanNotes: 'Quarterly payment plan',
        })
        .expect(201);

      expect(res.body.id).toBeDefined();
      expect(res.body.version).toBe(1);
      expect(res.body.status).toBe('PROPOSED');
      expect(res.body.unitCode).toBe('B12-304');
      expect(res.body.downPaymentPercent).toBe(15);
      expect(res.body.monthlyInstallment).toBe(92968.75);
      expect(res.body.property.title).toBeDefined();
      expect(res.body.property.project.developerName).toBeDefined();

      // Lead status updated to NEGOTIATION
      const leadRes = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .expect(200);

      expect(leadRes.body.status).toBe('NEGOTIATION');

      // Check OFFER activity created
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT type, content FROM activities WHERE "leadId" = $1 AND type = 'OFFER' ORDER BY "occurredAt" DESC LIMIT 1`,
        [leadId],
      );
      await dbPool.end();

      expect(rows.length).toBe(1);
      expect(rows[0].content).toContain('Offer v1 for');
      expect(rows[0].content).toContain('10.5M EGP');
      expect(rows[0].content).toContain('15% down, 8 years');
    });

    it('second offer for same property -> version 2 and v1 SUPERSEDED', async () => {
      const leadId = 'clh1cairo0001000000000007';
      const propertyId = 'clh1cairoprop000000000001';

      // Get current offers to know v1 ID
      const initialOffers = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/offers?propertyId=${propertyId}`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .expect(200);

      const v1Offer = initialOffers.body.find((o: any) => o.version === 1);
      expect(v1Offer.status).toBe('PROPOSED');

      // Create v2
      const res2 = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          propertyId,
          unitCode: 'B12-304',
          floor: 3,
          areaSqm: 180,
          totalPrice: 10000000,
          downPaymentAmount: 1500000,
          installmentYears: 8,
        })
        .expect(201);

      expect(res2.body.version).toBe(2);
      expect(res2.body.status).toBe('PROPOSED');

      // Check v1 is now SUPERSEDED
      const v1Refetch = await request(app.getHttpServer())
        .get(`/api/v1/offers/${v1Offer.id}`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .expect(200);

      expect(v1Refetch.body.status).toBe('SUPERSEDED');
    });
  });

  describe('2. Concurrency: Two concurrent offers for same lead+property', () => {
    it('two concurrent offers for same lead+property -> versions 1 and 2 (no unique violation 500s)', async () => {
      // clh1cairo0001000000000004 is assigned to cairoBroker1
      const leadId = 'clh1cairo0001000000000004';
      const propertyId = 'clh1cairoprop000000000003';

      // Hold row lock on lead row using owner pool
      const dbPool = new Pool({ connectionString: ownerUrl });
      const lockClient = await dbPool.connect();
      await lockClient.query('BEGIN');
      await lockClient.query('SELECT id FROM leads WHERE id = $1 FOR UPDATE', [
        leadId,
      ]);

      const pending = Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/offers`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            propertyId,
            unitCode: 'U-101',
            areaSqm: 140,
            totalPrice: 8000000,
            downPaymentAmount: 1600000,
            installmentYears: 6,
          }),
        request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/offers`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            propertyId,
            unitCode: 'U-102',
            areaSqm: 140,
            totalPrice: 8200000,
            downPaymentAmount: 1640000,
            installmentYears: 6,
          }),
      ]);

      await new Promise((resolve) => setTimeout(resolve, 300));
      await lockClient.query('COMMIT');
      lockClient.release();
      await dbPool.end();

      const [res1, res2] = await pending;
      expect(res1.status).toBe(201);
      expect(res2.status).toBe(201);

      const versions = [res1.body.version, res2.body.version].sort(
        (a, b) => a - b,
      );
      expect(versions).toEqual([1, 2]);

      // Refetch both offers: exactly one PROPOSED, the other SUPERSEDED
      const v1Id = res1.body.version === 1 ? res1.body.id : res2.body.id;
      const v2Id = res1.body.version === 2 ? res1.body.id : res2.body.id;

      const v1Res = await request(app.getHttpServer())
        .get(`/api/v1/offers/${v1Id}`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      const v2Res = await request(app.getHttpServer())
        .get(`/api/v1/offers/${v2Id}`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(v1Res.body.status).toBe('SUPERSEDED');
      expect(v2Res.body.status).toBe('PROPOSED');
    });
  });

  describe('3. Offer Acceptance & Superseding across properties', () => {
    it('accept -> other PROPOSED offers SUPERSEDED', async () => {
      // clh1cairo0001000000000004: create offer on a second property
      const leadId = 'clh1cairo0001000000000004';
      const secondPropertyId = 'clh1cairoprop000000000007';

      const offerOnProp2 = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyId: secondPropertyId,
          areaSqm: 150,
          totalPrice: 7000000,
          downPaymentAmount: 1400000,
          installmentYears: 5,
        })
        .expect(201);

      // Verify we have at least 2 proposed offers across properties
      const allOffers = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/offers?status=PROPOSED`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(allOffers.body.length).toBeGreaterThanOrEqual(2);

      // Accept offerOnProp2
      const acceptRes = await request(app.getHttpServer())
        .post(`/api/v1/offers/${offerOnProp2.body.id}/client-response`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ response: 'ACCEPTED', note: 'Client confirmed unit' })
        .expect(200);

      expect(acceptRes.body.status).toBe('ACCEPTED');
      expect(acceptRes.body.clientResponseNote).toBe('Client confirmed unit');

      // Verify all other PROPOSED offers of this lead are now SUPERSEDED
      const remainingProposed = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/offers?status=PROPOSED`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(remainingProposed.body.length).toBe(0);
    });

    it('new offer while one is ACCEPTED -> 409', async () => {
      const leadId = 'clh1cairo0001000000000004'; // now has an ACCEPTED offer

      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyId: 'clh1cairoprop000000000001',
          areaSqm: 160,
          totalPrice: 9000000,
          downPaymentAmount: 1800000,
          installmentYears: 6,
        })
        .expect(409);
    });

    it('accepting another offer while one is ACCEPTED -> 409', async () => {
      // Seeded lead clh1cairo0001000000000010 already has an accepted offer
      // Let's create an offer via direct DB update to PROPOSED to test client-response 409
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `INSERT INTO offers (id, "brokerageId", "leadId", "propertyId", "createdById", version, "areaSqm", "totalPrice", "downPaymentAmount", "installmentYears", status, "updatedAt")
         VALUES ('clh1cairooff999900000000001', 'brk-cairo-prime-1', 'clh1cairo0001000000000010', 'clh1cairoprop000000000001', 'usr-cairo-leader', 99, 100, 5000000, 5000000, 0, 'PROPOSED', NOW())
         RETURNING id`,
      );
      await dbPool.end();

      const tempId = rows[0].id;

      // Attempt to accept this new offer when one is already ACCEPTED
      await request(app.getHttpServer())
        .post(`/api/v1/offers/${tempId}/client-response`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ response: 'ACCEPTED' })
        .expect(409);
    });
  });

  describe('4. Concurrency: Accept vs Withdraw Race', () => {
    it('accept+withdraw race serializes on the lead lock and ends WITHDRAWN', async () => {
      // clh1cairo0001000000000005 has a PROPOSED offer (clh1cairooff0000000000002).
      // Mutations take the lead row lock first, so the two requests run one after the other:
      // accept-then-withdraw -> 200/200, withdraw-then-accept -> 200/400. Both end WITHDRAWN.
      const targetOfferId = 'clh1cairooff0000000000002';

      // Hold the offer row lock so both requests are in flight before either can finish
      const dbPool = new Pool({ connectionString: ownerUrl });
      const lockClient = await dbPool.connect();
      await lockClient.query('BEGIN');
      await lockClient.query('SELECT id FROM offers WHERE id = $1 FOR UPDATE', [
        targetOfferId,
      ]);

      const racePending = Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/offers/${targetOfferId}/client-response`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({ response: 'ACCEPTED', note: 'Race accepted' }),
        request(app.getHttpServer())
          .post(`/api/v1/offers/${targetOfferId}/withdraw`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({ reason: 'Race withdrawal reason' }),
      ]);

      await new Promise((resolve) => setTimeout(resolve, 300));
      await lockClient.query('COMMIT');
      lockClient.release();

      const [acceptRes, withdrawRes] = await racePending;
      expect(withdrawRes.status).toBe(200);
      expect([200, 400]).toContain(acceptRes.status);

      const { rows } = await dbPool.query(
        'SELECT status FROM offers WHERE id = $1',
        [targetOfferId],
      );
      await dbPool.end();
      expect(rows[0].status).toBe('WITHDRAWN');
    });
  });

  describe('5. Withdraw Accepted Offer & Allow New Offers', () => {
    it('withdraw accepted -> new offers allowed', async () => {
      // clh1cairo0001000000000010 has seeded ACCEPTED offer clh1cairooff0000000000003
      const acceptedOfferId = 'clh1cairooff0000000000003';
      const leadId = 'clh1cairo0001000000000010';

      // Withdraw the accepted offer
      const withdrawRes = await request(app.getHttpServer())
        .post(`/api/v1/offers/${acceptedOfferId}/withdraw`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ reason: 'Client withdrew due to personal circumstances' })
        .expect(200);

      expect(withdrawRes.body.status).toBe('WITHDRAWN');

      // Now create a new offer on this lead -> allowed!
      const newOfferRes = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          propertyId: 'clh1cairoprop000000000002',
          areaSqm: 350,
          totalPrice: 21000000,
          downPaymentAmount: 3150000,
          installmentYears: 6,
        })
        .expect(201);

      expect(newOfferRes.body.version).toBe(2);
      expect(newOfferRes.body.status).toBe('PROPOSED');
    });
  });

  describe('6. Edge Cases & Lead Status Restrictions', () => {
    it('offers on WON/LOST lead -> 400', async () => {
      // clh1cairo0001000000000008 is WON (assigned to cairoBroker2)
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000008/offers')
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          propertyId: 'clh1cairoprop000000000001',
          areaSqm: 120,
          totalPrice: 5000000,
          downPaymentAmount: 5000000,
          installmentYears: 0,
        })
        .expect(400);

      // clh1cairo0001000000000006 is LOST (assigned to cairoBroker1)
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000006/offers')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyId: 'clh1cairoprop000000000001',
          areaSqm: 120,
          totalPrice: 5000000,
          downPaymentAmount: 5000000,
          installmentYears: 0,
        })
        .expect(400);
    });

    it('accepting a pre-existing offer of a LOST lead -> 400 and the offer stays PROPOSED', async () => {
      // clh1cairo0001000000000006 is LOST (assigned to cairoBroker1); plant an old PROPOSED offer
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `INSERT INTO offers (id, "brokerageId", "leadId", "propertyId", "createdById", version, "areaSqm", "totalPrice", "downPaymentAmount", "installmentYears", status, "updatedAt")
         SELECT 'clh1cairooff999900000000002', l."brokerageId", l.id, 'clh1cairoprop000000000001', l."assignedToId", 1, 100, 5000000, 5000000, 0, 'PROPOSED', NOW()
         FROM leads l WHERE l.id = 'clh1cairo0001000000000006'
         RETURNING id`,
      );
      const offerId = rows[0].id;

      await request(app.getHttpServer())
        .post(`/api/v1/offers/${offerId}/client-response`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ response: 'ACCEPTED' })
        .expect(400);

      const after = await dbPool.query(
        'SELECT status FROM offers WHERE id = $1',
        [offerId],
      );
      await dbPool.end();
      expect(after.rows[0].status).toBe('PROPOSED');
    });

    it('foreign tenant property -> 400/404', async () => {
      const leadId = 'clh1cairo0001000000000005';
      const alexPropertyId = 'clh1alexprop0000000000001';

      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyId: alexPropertyId,
          areaSqm: 120,
          totalPrice: 5000000,
          downPaymentAmount: 5000000,
          installmentYears: 0,
        })
        .expect(404);
    });
  });

  describe('7. Access Control & Multi-Tenant Isolation', () => {
    it('non-assignee / team leader writes -> 404, team leader read -> 200', async () => {
      // clh1cairo0001000000000005 is assigned to cairoBroker1
      const leadId = 'clh1cairo0001000000000005';
      const propertyId = 'clh1cairoprop000000000005';

      // 1. Other broker write attempt -> 404
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          propertyId,
          areaSqm: 280,
          totalPrice: 15000000,
          downPaymentAmount: 3000000,
          installmentYears: 6,
        })
        .expect(404);

      // 2. Team leader write attempt -> 404 (assignee only)
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          propertyId,
          areaSqm: 280,
          totalPrice: 15000000,
          downPaymentAmount: 3000000,
          installmentYears: 6,
        })
        .expect(404);

      // 3. Team leader read lead offers -> 200 (assignee belongs to leader's team)
      const leadOffersRes = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(Array.isArray(leadOffersRes.body)).toBe(true);
      expect(leadOffersRes.body.length).toBeGreaterThanOrEqual(1);

      // 4. Team leader read single offer -> 200
      const offerId = leadOffersRes.body[0].id;
      await request(app.getHttpServer())
        .get(`/api/v1/offers/${offerId}`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      // 5. Cross-tenant access attempt by Alex broker -> 404
      await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(404);

      await request(app.getHttpServer())
        .get(`/api/v1/offers/${offerId}`)
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(404);
    });
  });

  describe('8. Parameter Tampering Protection', () => {
    it('rejects version, status, createdById, brokerageId, leadId, respondedAt on create -> 400', async () => {
      const leadId = 'clh1cairo0001000000000005';
      const propertyId = 'clh1cairoprop000000000005';

      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          propertyId,
          areaSqm: 280,
          totalPrice: 15000000,
          downPaymentAmount: 3000000,
          installmentYears: 6,
          version: 999,
          status: 'ACCEPTED',
          createdById: 'usr-hacker',
          brokerageId: 'brk-hacker',
          leadId: 'lead-hacker',
          respondedAt: new Date().toISOString(),
        })
        .expect(400);
    });

    it('rejects invalid CUID parameter formats -> 400', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/leads/not-a-cuid/offers')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(400);

      await request(app.getHttpServer())
        .get('/api/v1/offers/not-a-cuid')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(400);
    });
  });
  describe('7. Concurrency: two offers of one lead accepted at once', () => {
    it('exactly one offer ends ACCEPTED; the database also refuses a second one', async () => {
      // clh1cairo0001000000000007 (cairoBroker2) has a PROPOSED offer on property 1; add one on property 3
      const leadId = 'clh1cairo0001000000000007';
      const second = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/offers`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({
          propertyId: 'clh1cairoprop000000000003',
          areaSqm: 140,
          totalPrice: 6000000,
          downPaymentAmount: 1200000,
          installmentYears: 6,
        })
        .expect(201);

      const proposed = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/offers?status=PROPOSED`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .expect(200);
      const ids: string[] = proposed.body.map((o: { id: string }) => o.id);
      expect(ids).toContain(second.body.id);
      expect(ids.length).toBeGreaterThanOrEqual(2);

      const results = await Promise.all(
        ids
          .slice(0, 2)
          .map((offerId) =>
            request(app.getHttpServer())
              .post(`/api/v1/offers/${offerId}/client-response`)
              .set('Authorization', `Bearer ${cairoBroker2Token}`)
              .send({ response: 'ACCEPTED' }),
          ),
      );
      // The loser finds its offer already SUPERSEDED by the winner -> 400
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 400,
      ]);

      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT count(*)::int AS n FROM offers WHERE "leadId" = $1 AND status = 'ACCEPTED'`,
        [leadId],
      );
      expect(rows[0].n).toBe(1);

      // Backstop: the partial unique index rejects a second ACCEPTED row even outside the service
      const loserId = results[0].status === 200 ? ids[1] : ids[0];
      await expect(
        dbPool.query(`UPDATE offers SET status = 'ACCEPTED' WHERE id = $1`, [
          loserId,
        ]),
      ).rejects.toMatchObject({ code: '23505' });
      await dbPool.end();
    });
  });
});
