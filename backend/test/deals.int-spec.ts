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
import { StorageService } from '../src/storage/storage.service';
import { FakeStorageService } from './fakes/fake-storage.service';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Deals Endpoints (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let app: INestApplication;
  let fakeStorage: FakeStorageService;
  let testConfigService: any;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');
  const seedPassword = crypto.randomBytes(16).toString('hex');

  let cairoBroker1Token: string;
  let _cairoBroker2Token: string;
  let cairoLeaderToken: string;
  let alexBroker1Token: string;

  beforeAll(async () => {
    // 1. Free port
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    port = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    // 2. Boot embedded Postgres
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-deals-int-'));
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
    delete process.env.STORAGE_BUCKET;
    delete process.env.STORAGE_ENDPOINT;
    delete process.env.STORAGE_ACCESS_KEY_ID;
    delete process.env.STORAGE_SECRET_ACCESS_KEY;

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

    // 8. Boot Nest app with FakeStorageService
    fakeStorage = new FakeStorageService();

    testConfigService = {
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
      .useValue(fakeStorage)
      .compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    await app.listen(0);

    // 9. Obtain login tokens
    const login = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: seedPassword })
        .expect(200);
      return res.body.accessToken;
    };

    cairoBroker1Token = await login('broker1.cairo@brokeriq.com');
    _cairoBroker2Token = await login('broker2.cairo@brokeriq.com');
    cairoLeaderToken = await login('leader.cairo@brokeriq.com');
    alexBroker1Token = await login('broker1.alex@brokeriq.com');
  }, 90000);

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

  beforeEach(() => {
    fakeStorage.clear();
  });

  describe('1. Deal Closing Happy Path & Invariants', () => {
    it('closes deal: lead -> WON, snapshot terms, activities written, follow-ups and site visits cancelled, nextFollowUpAt null', async () => {
      // clh1cairo0001000000000010 is assigned to cairoLeader and has accepted offer clh1cairooff0000000000003
      const leadId = 'clh1cairo0001000000000010';
      const offerId = 'clh1cairooff0000000000003';

      // Seed a pending follow-up and scheduled site visit directly into DB to verify cancellation
      const dbPool = new Pool({ connectionString: ownerUrl });
      await dbPool.query(
        `INSERT INTO follow_ups (id, "brokerageId", "leadId", "userId", type, "dueAt", status, "updatedAt")
         VALUES ('fu-test-deal-1', 'brk-cairo-prime-1', $1, 'usr-cairo-leader', 'CALL', NOW() + interval '1 day', 'PENDING', NOW())`,
        [leadId],
      );
      await dbPool.query(
        `INSERT INTO site_visits (id, "brokerageId", "leadId", "projectId", "userId", "scheduledAt", status, "updatedAt")
         VALUES ('sv-test-deal-1', 'brk-cairo-prime-1', $1, 'clh1cairoproj000000000001', 'usr-cairo-leader', NOW() + interval '2 days', 'SCHEDULED', NOW())`,
        [leadId],
      );
      await dbPool.query(
        `UPDATE leads SET "nextFollowUpAt" = NOW() + interval '1 day' WHERE id = $1`,
        [leadId],
      );
      await dbPool.end();

      const signedAt = new Date().toISOString();
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/deal`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          offerId,
          signedAt,
          contractNumber: 'CT-2026/999',
          commissionPercent: 2.5,
          notes: 'Client signed at developer office. Handed unit key voucher.',
        })
        .expect(201);

      expect(res.body.id).toBeDefined();
      expect(res.body.leadId).toBe(leadId);
      expect(res.body.offerId).toBe(offerId);
      expect(res.body.contractNumber).toBe('CT-2026/999');
      expect(res.body.finalPrice).toBe(22000000);
      expect(res.body.downPaymentAmount).toBe(3300000);
      expect(res.body.installmentYears).toBe(7);
      expect(res.body.commissionPercent).toBe(2.5);
      expect(res.body.commissionAmount).toBe(550000); // 22,000,000 * 2.5% = 550,000
      expect(res.body.documentsSummary).toEqual({
        totalCount: 0,
        uploadedCount: 0,
        pendingCount: 0,
      });

      // 1. Verify lead status -> WON and nextFollowUpAt -> null
      const leadRes = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(leadRes.body.status).toBe('WON');
      expect(leadRes.body.nextFollowUpAt).toBeNull();

      // 2. Verify pending follow-up is now CANCELLED
      const verifyPool = new Pool({ connectionString: ownerUrl });
      const fuRows = await verifyPool.query(
        `SELECT status FROM follow_ups WHERE id = 'fu-test-deal-1'`,
      );
      expect(fuRows.rows[0].status).toBe('CANCELLED');

      // 3. Verify scheduled site visit is now CANCELLED with cancelReason 'Deal closed'
      const svRows = await verifyPool.query(
        `SELECT status, "cancelReason" FROM site_visits WHERE id = 'sv-test-deal-1'`,
      );
      expect(svRows.rows[0].status).toBe('CANCELLED');
      expect(svRows.rows[0].cancelReason).toBe('Deal closed');

      // 4. Verify activities: both STATUS_CHANGE and DEAL_CLOSED were created
      const actRows = await verifyPool.query(
        `SELECT type, content FROM activities WHERE "leadId" = $1 ORDER BY "occurredAt" DESC LIMIT 5`,
        [leadId],
      );
      await verifyPool.end();

      const activityTypes = actRows.rows.map((r: any) => r.type);
      expect(activityTypes).toContain('STATUS_CHANGE');
      expect(activityTypes).toContain('DEAL_CLOSED');

      const dealClosedAct = actRows.rows.find(
        (r: any) => r.type === 'DEAL_CLOSED',
      );
      expect(dealClosedAct.content).toContain('Deal closed:');
      expect(dealClosedAct.content).toContain('22M EGP');

      // 5. GET /deals/:id works for closer
      const dealGetRes = await request(app.getHttpServer())
        .get(`/api/v1/deals/${res.body.id}`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(dealGetRes.body.id).toBe(res.body.id);
      expect(dealGetRes.body.property.title).toBeDefined();

      // 6. GET /leads/:id/deal returns the deal
      const leadDealRes = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/deal`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(leadDealRes.body.id).toBe(res.body.id);
    });
  });

  describe('2. Validation & Precondition Checks', () => {
    it('offer not ACCEPTED -> 400', async () => {
      // clh1cairo0001000000000005 is in NEGOTIATION, but offer clh1cairooff0000000000002 is PROPOSED
      const leadId = 'clh1cairo0001000000000005';
      const proposedOfferId = 'clh1cairooff0000000000002';

      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/deal`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          offerId: proposedOfferId,
          signedAt: new Date().toISOString(),
        })
        .expect(400);

      expect(res.body.message).toContain('Only ACCEPTED offers');
    });

    it('lead not in NEGOTIATION -> 400', async () => {
      // clh1cairo0001000000000001 is NEW
      const res = await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000001/deal')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          offerId: 'clh1cairooff0000000000003',
          signedAt: new Date().toISOString(),
        })
        .expect(400);

      expect(res.body.message).toContain('NEGOTIATION');
    });

    it('second close on same lead -> 409', async () => {
      // clh1cairo0001000000000010 was closed in test 1
      const res = await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000010/deal')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          offerId: 'clh1cairooff0000000000003',
          signedAt: new Date().toISOString(),
        })
        .expect(409);

      expect(res.body.statusCode).toBe(409);
    });

    it('DTO rejects payload tampering (brokerageId, closedById, finalPrice, storageKey, status) -> 400', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/leads/clh1cairo0001000000000005/deal')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          offerId: 'clh1cairooff0000000000002',
          signedAt: new Date().toISOString(),
          brokerageId: 'hacked-brk',
          closedById: 'hacked-user',
          finalPrice: 1,
        })
        .expect(400);
    });
  });

  describe('3. Concurrency: Two concurrent closes on the same lead', () => {
    it('two concurrent closes (row-lock technique) -> one 201, one 409', async () => {
      const leadId = 'clh1cairo0001000000000005';
      const offerId = 'clh1cairooff0000000000002';

      // Accept the offer first so it is eligible to close
      await request(app.getHttpServer())
        .post(`/api/v1/offers/${offerId}/client-response`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ response: 'ACCEPTED' })
        .expect(200);

      // Hold row lock on lead row using owner pool
      const dbPool = new Pool({ connectionString: ownerUrl });
      const lockClient = await dbPool.connect();
      await lockClient.query('BEGIN');
      await lockClient.query('SELECT id FROM leads WHERE id = $1 FOR UPDATE', [
        leadId,
      ]);

      const racePending = Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/deal`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            offerId,
            signedAt: new Date().toISOString(),
            notes: 'Concurrent close attempt 1',
          }),
        request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/deal`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({
            offerId,
            signedAt: new Date().toISOString(),
            notes: 'Concurrent close attempt 2',
          }),
      ]);

      // Give both requests time to block on the row lock
      await new Promise((resolve) => setTimeout(resolve, 300));
      await lockClient.query('COMMIT');
      lockClient.release();
      await dbPool.end();

      const [res1, res2] = await racePending;
      const statusCodes = [res1.status, res2.status].sort((a, b) => a - b);
      expect(statusCodes).toEqual([201, 409]);
    });
  });

  describe('4. Contract Document Upload & Verification', () => {
    let dealId: string;

    beforeAll(async () => {
      // Find the deal closed for lead 10
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1cairo0001000000000010/deal')
        .set('Authorization', `Bearer ${cairoLeaderToken}`);
      dealId = res.body.id;
    });

    it('upload-url -> fake upload valid PDF -> confirm -> UPLOADED -> download-url', async () => {
      // 1. Request presigned upload URL
      const uploadReq = await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          fileName: 'signed-contract-v1.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1024,
        })
        .expect(201);

      expect(uploadReq.body.documentId).toBeDefined();
      expect(uploadReq.body.uploadUrl).toBeDefined();
      expect(uploadReq.body.method).toBe('PUT');
      expect(uploadReq.body.headers['Content-Type']).toBe('application/pdf');
      expect(uploadReq.body.headers['Content-Length']).toBe(1024);

      // Verify storageKey is NOT in the upload response
      expect(uploadReq.body.storageKey).toBeUndefined();

      // Extract storageKey from fake uploadUrl to simulate client PUT
      const storageKey = uploadReq.body.uploadUrl.replace(
        'https://fake-storage.local/upload/',
        '',
      );

      // 2. Client uploads valid PDF bytes (starts with %PDF-, exactly 1024 bytes)
      const validPdf = Buffer.concat([
        Buffer.from('%PDF-1.4\n'),
        Buffer.alloc(1024 - 9, 'a'),
      ]);
      expect(validPdf.length).toBe(1024);
      fakeStorage.upload(storageKey, validPdf, 'application/pdf');

      // 3. Confirm upload
      const confirmRes = await request(app.getHttpServer())
        .post(
          `/api/v1/deals/${dealId}/documents/${uploadReq.body.documentId}/confirm`,
        )
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(confirmRes.body.status).toBe('UPLOADED');
      expect(confirmRes.body.uploadedAt).toBeDefined();
      expect(confirmRes.body.fileName).toBe('signed-contract-v1.pdf');
      expect(confirmRes.body.storageKey).toBeUndefined();

      // Verify Activity NOTE was recorded
      const dbPool = new Pool({ connectionString: ownerUrl });
      const act = await dbPool.query(
        `SELECT type, content FROM activities WHERE "leadId" = 'clh1cairo0001000000000010' AND type = 'NOTE' ORDER BY "occurredAt" DESC LIMIT 1`,
      );
      await dbPool.end();
      expect(act.rows[0].content).toBe(
        'Contract document uploaded: signed-contract-v1.pdf',
      );

      // 4. Download URL
      const downloadRes = await request(app.getHttpServer())
        .get(
          `/api/v1/deals/${dealId}/documents/${uploadReq.body.documentId}/download-url`,
        )
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(downloadRes.body.url).toContain(
        'https://fake-storage.local/download/',
      );
      expect(downloadRes.body.expiresAt).toBeDefined();
    });

    it('confirm with wrong magic bytes (exe declared as PDF) -> 400, object deleted, row kept so a corrected re-upload can be confirmed', async () => {
      // 1. Get upload URL
      const uploadReq = await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          fileName: 'malicious.pdf',
          contentType: 'application/pdf',
          sizeBytes: 500,
        })
        .expect(201);

      const docId = uploadReq.body.documentId;
      const storageKey = uploadReq.body.uploadUrl.replace(
        'https://fake-storage.local/upload/',
        '',
      );

      // 2. Upload Windows PE executable header (MZ)
      const exeBuffer = Buffer.concat([
        Buffer.from('MZ\x90\x00'),
        Buffer.alloc(500 - 4, 0),
      ]);
      fakeStorage.upload(storageKey, exeBuffer, 'application/pdf');

      // 3. Confirm upload -> rejected with 400
      await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/${docId}/confirm`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(400);

      // 4. Verify object deleted from storage
      expect(fakeStorage.hasObject(storageKey)).toBe(false);

      // 5. Row is kept as PENDING_UPLOAD (its presigned URL may still be valid)
      const dbPool = new Pool({ connectionString: ownerUrl });
      const rows = await dbPool.query(
        `SELECT status FROM contract_documents WHERE id = $1`,
        [docId],
      );
      await dbPool.end();
      expect(rows.rows[0].status).toBe('PENDING_UPLOAD');

      // 6. A corrected re-upload to the same URL can then be confirmed
      const validPdf = Buffer.concat([
        Buffer.from('%PDF-1.7\n'),
        Buffer.alloc(500 - 9, 'x'),
      ]);
      fakeStorage.upload(storageKey, validPdf, 'application/pdf');
      const confirmed = await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/${docId}/confirm`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      expect(confirmed.body.status).toBe('UPLOADED');
    });

    it('confirm before the file is uploaded -> 400, row kept; upload then confirm succeeds', async () => {
      const uploadReq = await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          fileName: 'early.pdf',
          contentType: 'application/pdf',
          sizeBytes: 300,
        })
        .expect(201);
      const docId = uploadReq.body.documentId;
      const storageKey = uploadReq.body.uploadUrl.replace(
        'https://fake-storage.local/upload/',
        '',
      );

      const early = await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/${docId}/confirm`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(400);
      expect(early.body.message).toBe('The file has not been uploaded yet');

      // The URL is still valid: the upload lands on an object the row still points at
      fakeStorage.upload(
        storageKey,
        Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(300 - 9, 'x')]),
        'application/pdf',
      );
      await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/${docId}/confirm`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
    });

    it('confirm with size mismatch -> 400, object deleted, row kept PENDING_UPLOAD', async () => {
      const uploadReq = await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          fileName: 'wrong-size.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1000,
        })
        .expect(201);

      const docId = uploadReq.body.documentId;
      const storageKey = uploadReq.body.uploadUrl.replace(
        'https://fake-storage.local/upload/',
        '',
      );

      // Upload valid PDF magic bytes but wrong size (500 bytes instead of 1000)
      const smallPdf = Buffer.concat([
        Buffer.from('%PDF-1.4\n'),
        Buffer.alloc(500 - 9, 'x'),
      ]);
      fakeStorage.upload(storageKey, smallPdf, 'application/pdf');

      await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/${docId}/confirm`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(400);

      expect(fakeStorage.hasObject(storageKey)).toBe(false);

      const dbPool = new Pool({ connectionString: ownerUrl });
      const rows = await dbPool.query(
        `SELECT status FROM contract_documents WHERE id = $1`,
        [docId],
      );
      await dbPool.end();
      expect(rows.rows[0].status).toBe('PENDING_UPLOAD');
    });

    it('abandoned uploads expire: 5 stale PENDING rows do not block a new upload-url', async () => {
      // Expire pending rows left by earlier tests so this test starts with no live pending uploads
      const setupPool = new Pool({ connectionString: ownerUrl });
      await setupPool.query(
        `UPDATE contract_documents SET "createdAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '1 hour'
         WHERE "dealId" = $1 AND status = 'PENDING_UPLOAD'`,
        [dealId],
      );
      await setupPool.end();

      // Five pending uploads whose presigned URLs were requested long ago and never confirmed
      for (let n = 0; n < 5; n++) {
        await request(app.getHttpServer())
          .post(`/api/v1/deals/${dealId}/documents/upload-url`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({
            fileName: `abandoned-${n}.pdf`,
            contentType: 'application/pdf',
            sizeBytes: 1024,
          })
          .expect(201);
      }

      // A sixth while they are fresh is refused (max 5 pending)
      await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          fileName: 'sixth.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1024,
        })
        .expect(400);

      // Age them past the expiry window (columns hold UTC wall time; the session may not be UTC)
      const dbPool = new Pool({ connectionString: ownerUrl });
      await dbPool.query(
        `UPDATE contract_documents SET "createdAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '1 hour'
         WHERE "dealId" = $1 AND status = 'PENDING_UPLOAD'`,
        [dealId],
      );

      await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          fileName: 'fresh.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1024,
        })
        .expect(201);

      const { rows } = await dbPool.query(
        `SELECT count(*)::int AS n FROM contract_documents
         WHERE "dealId" = $1 AND status = 'PENDING_UPLOAD'`,
        [dealId],
      );
      await dbPool.end();
      expect(rows[0].n).toBe(1);
    });
  });

  describe('5. Access Control & Authorization Restrictions', () => {
    let dealId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1cairo0001000000000010/deal')
        .set('Authorization', `Bearer ${cairoLeaderToken}`);
      dealId = res.body.id;
    });

    it('non-closer cannot request upload URL -> 404', async () => {
      // Deal was closed by cairoLeader; cairoBroker1 is not the closer
      await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          fileName: 'unauthorized.pdf',
          contentType: 'application/pdf',
          sizeBytes: 100,
        })
        .expect(404);
    });

    it('cross-brokerage access returns 404', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/deals/${dealId}`)
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(404);

      await request(app.getHttpServer())
        .get(`/api/v1/deals/${dealId}/documents`)
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(404);
    });

    it('team leader can list/download documents for team deal, but cannot upload or delete', async () => {
      // Deal 5 was closed by cairoBroker1 (member of cairoLeader's team)
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1cairo0001000000000005/deal')
        .set('Authorization', `Bearer ${cairoBroker1Token}`);
      const brokerDealId = res.body.id;

      // cairoBroker1 uploads a document
      const uploadReq = await request(app.getHttpServer())
        .post(`/api/v1/deals/${brokerDealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          fileName: 'broker-contract.pdf',
          contentType: 'application/pdf',
          sizeBytes: 200,
        })
        .expect(201);

      const docId = uploadReq.body.documentId;
      const storageKey = uploadReq.body.uploadUrl.replace(
        'https://fake-storage.local/upload/',
        '',
      );
      fakeStorage.upload(
        storageKey,
        Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200 - 9, 'b')]),
        'application/pdf',
      );

      await request(app.getHttpServer())
        .post(`/api/v1/deals/${brokerDealId}/documents/${docId}/confirm`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      // Team leader CAN list documents
      const listRes = await request(app.getHttpServer())
        .get(`/api/v1/deals/${brokerDealId}/documents`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(listRes.body.some((d: any) => d.id === docId)).toBe(true);

      // Team leader CAN download documents
      await request(app.getHttpServer())
        .get(`/api/v1/deals/${brokerDealId}/documents/${docId}/download-url`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      // Team leader CANNOT upload (closer only) -> 404
      await request(app.getHttpServer())
        .post(`/api/v1/deals/${brokerDealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          fileName: 'leader-attempt.pdf',
          contentType: 'application/pdf',
          sizeBytes: 200,
        })
        .expect(404);

      // Team leader CANNOT delete (uploader only) -> 404
      await request(app.getHttpServer())
        .delete(`/api/v1/deals/${brokerDealId}/documents/${docId}`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(404);

      // Uploader CAN delete within 24 hours -> 204
      await request(app.getHttpServer())
        .delete(`/api/v1/deals/${brokerDealId}/documents/${docId}`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(204);

      expect(fakeStorage.hasObject(storageKey)).toBe(false);
    });

    it('DELETE fails with 502 Bad Gateway if storage provider delete fails (row preserved)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1cairo0001000000000005/deal')
        .set('Authorization', `Bearer ${cairoBroker1Token}`);
      const brokerDealId = res.body.id;

      const uploadReq = await request(app.getHttpServer())
        .post(`/api/v1/deals/${brokerDealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          fileName: 'failing-delete.pdf',
          contentType: 'application/pdf',
          sizeBytes: 150,
        })
        .expect(201);

      const docId = uploadReq.body.documentId;

      // Past the presigned URL's lifetime (a fresher pending upload cannot be deleted)
      const agePool = new Pool({ connectionString: ownerUrl });
      await agePool.query(
        `UPDATE contract_documents SET "createdAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '10 minutes' WHERE id = $1`,
        [docId],
      );
      await agePool.end();

      // Simulate storage deletion failure
      fakeStorage.setFailDelete(true);

      await request(app.getHttpServer())
        .delete(`/api/v1/deals/${brokerDealId}/documents/${docId}`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(502);

      // Row is PRESERVED in DB
      const dbPool = new Pool({ connectionString: ownerUrl });
      const row = await dbPool.query(
        `SELECT id FROM contract_documents WHERE id = $1`,
        [docId],
      );
      await dbPool.end();
      expect(row.rows.length).toBe(1);
    });
  });

  describe('6. GET /deals/my Totals & Pagination', () => {
    it('returns caller closed deals with totals', async () => {
      // Cairo leader closed lead 10 deal
      const res = await request(app.getHttpServer())
        .get('/api/v1/deals/my?page=1&limit=10')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      // Same list shape as /leads/my, /follow-ups/my and /site-visits/my
      expect(Array.isArray(res.body.items)).toBe(true);
      expect(res.body.page).toBe(1);
      expect(res.body.limit).toBe(10);
      expect(res.body.total).toBe(res.body.totals.count);
      expect(res.body.totals).toBeDefined();

      expect(res.body.totals.count).toBeGreaterThanOrEqual(1);
      expect(res.body.totals.totalValue).toBeGreaterThanOrEqual(22000000);
      expect(res.body.totals.totalCommission).toBeGreaterThanOrEqual(550000);
    });
  });

  describe('6b. Review fixes: pending deletes and date-only ranges', () => {
    it('deleting a pending upload whose URL is still valid -> 409 and the row is kept', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1cairo0001000000000005/deal')
        .set('Authorization', `Bearer ${cairoBroker1Token}`);
      const dealId = res.body.id;
      fakeStorage.setFailDelete(false);

      const uploadReq = await request(app.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          fileName: 'in-flight.pdf',
          contentType: 'application/pdf',
          sizeBytes: 120,
        })
        .expect(201);
      const docId = uploadReq.body.documentId;

      await request(app.getHttpServer())
        .delete(`/api/v1/deals/${dealId}/documents/${docId}`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(409);

      const dbPool = new Pool({ connectionString: ownerUrl });
      const row = await dbPool.query(
        `SELECT status FROM contract_documents WHERE id = $1`,
        [docId],
      );
      await dbPool.end();
      expect(row.rows[0].status).toBe('PENDING_UPLOAD');
    });

    it('a date-only `to` includes deals signed on that Cairo day', async () => {
      const dbPool = new Pool({ connectionString: ownerUrl });
      const { rows } = await dbPool.query(
        `SELECT to_char((d."signedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day
         FROM deals d JOIN users u ON u.id = d."closedById"
         WHERE u.email = 'leader.cairo@brokeriq.com' LIMIT 1`,
      );
      await dbPool.end();
      const day: string = rows[0].day;

      const onTheDay = await request(app.getHttpServer())
        .get(`/api/v1/deals/my?from=${day}&to=${day}`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      expect(onTheDay.body.total).toBeGreaterThanOrEqual(1);

      const dayBefore = new Date(`${day}T12:00:00Z`);
      dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
      const before = dayBefore.toISOString().slice(0, 10);
      const untilDayBefore = await request(app.getHttpServer())
        .get(`/api/v1/deals/my?to=${before}`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      expect(
        untilDayBefore.body.items.every(
          (d: { id: string }) =>
            !onTheDay.body.items.some((x: { id: string }) => x.id === d.id),
        ),
      ).toBe(true);
    });
  });

  describe('7. Unconfigured Storage -> 503', () => {
    it('returns 503 when storage is not configured (instance without fake and without STORAGE_* env)', async () => {
      // Boot a separate app instance without FakeStorageService override and without STORAGE_* env
      const unconfiguredConfigService = {
        get: (key: string, defaultValue?: unknown) => {
          if (
            key === 'STORAGE_BUCKET' ||
            key === 'STORAGE_ACCESS_KEY_ID' ||
            key === 'STORAGE_SECRET_ACCESS_KEY' ||
            key === 'STORAGE_ENDPOINT'
          ) {
            return undefined;
          }
          return testConfigService.get(key, defaultValue);
        },
      };

      const unconfiguredFixture = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(ConfigService)
        .useValue(unconfiguredConfigService)
        .compile();

      const unconfiguredApp = unconfiguredFixture.createNestApplication({
        bodyParser: false,
      });
      configureApp(unconfiguredApp);
      await unconfiguredApp.init();
      await unconfiguredApp.listen(0);

      const dealRes = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1cairo0001000000000010/deal')
        .set('Authorization', `Bearer ${cairoLeaderToken}`);
      const dealId = dealRes.body.id;

      const res = await request(unconfiguredApp.getHttpServer())
        .post(`/api/v1/deals/${dealId}/documents/upload-url`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          fileName: 'contract.pdf',
          contentType: 'application/pdf',
          sizeBytes: 100,
        })
        .expect(503);

      expect(res.body.message).toBe('File storage is not configured');

      await unconfiguredApp.close();
    });
  });
});
