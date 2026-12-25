import { execSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { M1_RETRY_CRON_NAME } from '../src/m1/m1-retry.scheduler';
import { MessageAnalysisService } from '../src/m1/message-analysis.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/storage/storage.service';
import { LeadRotationService } from '../src/team/rotation/lead-rotation.service';
import { FakeStorageService } from './fakes/fake-storage.service';
import { waitForLockWaiters } from './wait-for-lock-waiters';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

interface RecordedM1Request {
  method: string | undefined;
  url: string | undefined;
  headers: http.IncomingHttpHeaders;
  body: Record<string, unknown>;
}

type FakeM1Handler = (
  req: http.IncomingMessage,
  body: Record<string, unknown>,
  res: http.ServerResponse,
) => void;

const validM1Payload = (overrides: Record<string, unknown> = {}) => ({
  intents: ['price_inquiry', 'financing'],
  intent_scores: { price_inquiry: 0.78, financing: 0.66, other: 0.03 },
  slots: [
    {
      name: 'property_type',
      raw: 'فيلا',
      clean: 'villa',
      unit: null,
      confidence: 0.91,
      source: 'rule',
    },
    {
      name: 'location',
      raw: 'التجمع',
      clean: 'loc_new_cairo',
      unit: null,
      confidence: 0.89,
      source: 'rule',
    },
    {
      name: 'total_price',
      raw: '2 مليون',
      clean: 2000000,
      unit: 'EGP',
      confidence: 0.84,
      source: 'model+rule',
    },
  ],
  abstained: false,
  abstain_reason: null,
  warnings: ['currency_assumed_EGP'],
  intent_provider: 'marbert',
  intent_provider_version: 'marbert-baseline-heuristic-1.0.0',
  calibration_version: 'calibration-default-1.0.0',
  model_version: 'marbert-baseline-heuristic-1.0.0',
  normalizer_version: 'normalizer-1.0.0',
  trace_id: 'tr_int_001',
  ...overrides,
});

describe('M1 Message Understanding Integration (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let pgPort: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let ownerPool: Pool;

  let fakeM1Server: http.Server;
  let fakeM1Url: string;
  let recordedRequests: RecordedM1Request[] = [];
  let scriptedHandlers: FakeM1Handler[] = [];
  const openResponses = new Set<http.ServerResponse>();

  let app: INestApplication;
  let unconfiguredApp: INestApplication;
  let messageAnalysisService: MessageAnalysisService;
  let leadRotationService: LeadRotationService;
  let prismaService: PrismaService;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');
  const seedPassword = crypto.randomBytes(16).toString('hex');
  const m1Token = 'test-m1-internal-token';

  let cairoBroker1Token: string;
  let cairoBroker2Token: string;
  let cairoLeaderToken: string;
  let alexBroker1Token: string;

  const enqueueJson = (
    statusCode: number,
    payload: Record<string, unknown>,
  ) => {
    scriptedHandlers.push((_req, _body, res) => {
      res.statusCode = statusCode;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(payload));
    });
  };

  const enqueueRaw = (statusCode: number, rawBody: string) => {
    scriptedHandlers.push((_req, _body, res) => {
      res.statusCode = statusCode;
      res.setHeader('content-type', 'application/json');
      res.end(rawBody);
    });
  };

  const enqueueHang = () => {
    scriptedHandlers.push((_req, _body, res) => {
      openResponses.add(res);
      res.on('close', () => openResponses.delete(res));
      // Intentionally never call res.end() to trigger M1_TIMEOUT_MS
    });
  };

  const insertTestLead = async (opts: {
    id: string;
    brokerageId?: string;
    assignedToId?: string;
    assignedAt?: Date;
    assignedManually?: boolean;
    status?: string;
    preferredAreas?: string[];
    propertyType?: string | null;
    budgetMin?: number | null;
    budgetMax?: number | null;
  }) => {
    await ownerPool.query(
      `INSERT INTO leads (
         id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
         "preferredAreas", "propertyType", "budgetMin", "budgetMax",
         "brokerageId", "assignedToId", "assignedAt",
         "assignedManually", "createdAt", "updatedAt"
       )
       SELECT
         $1, 'M1 Test Lead', "phoneEncrypted", "phoneHash", $2::"LeadStatus", 'MEDIUM',
         $3::text[], $4::"PropertyType", $5::numeric, $6::numeric,
         $7, $8, $9, $10, NOW(), NOW()
       FROM leads WHERE id = 'clh1cairo0001000000000001'`,
      [
        opts.id,
        opts.status ?? 'NEW',
        opts.preferredAreas ?? ['New Cairo'],
        opts.propertyType ?? null,
        opts.budgetMin ?? null,
        opts.budgetMax ?? null,
        opts.brokerageId ?? 'brk-cairo-prime-1',
        opts.assignedToId ?? 'usr-cairo-broker-1',
        (opts.assignedAt ?? new Date()).toISOString(),
        opts.assignedManually ?? true,
      ],
    );
  };

  const cleanupTestData = async () => {
    for (const res of openResponses) {
      res.destroy();
    }
    openResponses.clear();
    recordedRequests = [];
    scriptedHandlers = [];

    await ownerPool.query(
      `DELETE FROM message_analyses WHERE "leadId" LIKE 'clh1m1%'`,
    );
    await ownerPool.query(
      `DELETE FROM notifications WHERE "leadId" LIKE 'clh1m1%'`,
    );
    await ownerPool.query(
      `DELETE FROM activities WHERE "leadId" LIKE 'clh1m1%'`,
    );
    await ownerPool.query(`DELETE FROM leads WHERE id LIKE 'clh1m1%'`);
    await ownerPool.query(
      `UPDATE brokerages SET "rotationCursorUserId" = NULL`,
    );
  };

  beforeAll(async () => {
    // 1. Start scripted fake M1 HTTP server on port 0
    fakeM1Server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed: Record<string, unknown> = {};
        try {
          parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        } catch {
          parsed = {};
        }
        recordedRequests.push({
          method: req.method,
          url: req.url,
          headers: req.headers,
          body: parsed,
        });

        const handler = scriptedHandlers.shift();
        if (!handler) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: 'no scripted handler' }));
          return;
        }
        handler(req, parsed, res);
      });
    });
    await new Promise<void>((resolve) =>
      fakeM1Server.listen(0, '127.0.0.1', resolve),
    );
    const fakeAddr = fakeM1Server.address() as net.AddressInfo;
    fakeM1Url = `http://127.0.0.1:${fakeAddr.port}`;

    // 2. Find free port and start embedded Postgres
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    pgPort = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-m1-int-'));
    pg = new EmbeddedPostgres({
      databaseDir: dbDir,
      port: pgPort,
      persistent: false,
      onLog: () => {},
      onError: () => {},
    });
    await pg.initialise();
    await pg.start();

    superuserUrl = `postgresql://postgres:password@127.0.0.1:${pgPort}/postgres?schema=public`;
    ownerUrl = `postgresql://brokeriq_owner:${ownerPassword}@127.0.0.1:${pgPort}/postgres?schema=public`;
    appUrl = `postgresql://brokeriq_app_login:${appPassword}@127.0.0.1:${pgPort}/postgres?schema=public`;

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

    // Ensure seeded NEW leads don't interfere with rotation test
    await ownerPool.query(
      `UPDATE leads SET "assignedManually" = true WHERE id LIKE 'clh1%'`,
    );

    const makeTestConfigService = (withM1: boolean) => ({
      get: (key: string, defaultValue?: unknown) => {
        const configMap: Record<string, unknown> = {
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
          PORT: pgPort,
          ...(withM1
            ? {
                M1_URL: fakeM1Url,
                M1_API_TOKEN: m1Token,
                M1_TIMEOUT_MS: 500,
              }
            : {}),
        };
        return configMap[key] ?? defaultValue;
      },
    });

    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ConfigService)
      .useValue(makeTestConfigService(true))
      .overrideProvider(StorageService)
      .useClass(FakeStorageService)
      .compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    await app.listen(0);

    messageAnalysisService = app.get(MessageAnalysisService);
    leadRotationService = app.get(LeadRotationService);
    prismaService = app.get(PrismaService);

    const unconfiguredFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ConfigService)
      .useValue(makeTestConfigService(false))
      .overrideProvider(StorageService)
      .useClass(FakeStorageService)
      .compile();

    unconfiguredApp = unconfiguredFixture.createNestApplication({
      bodyParser: false,
    });
    configureApp(unconfiguredApp);
    await unconfiguredApp.init();
    await unconfiguredApp.listen(0);

    const loginAs = async (email: string) => {
      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: seedPassword })
        .expect(200);
      return loginRes.body.accessToken as string;
    };

    cairoBroker1Token = await loginAs('broker1.cairo@brokeriq.com');
    cairoBroker2Token = await loginAs('broker2.cairo@brokeriq.com');
    cairoLeaderToken = await loginAs('leader.cairo@brokeriq.com');
    alexBroker1Token = await loginAs('broker1.alex@brokeriq.com');
  }, 120000);

  afterEach(async () => {
    await cleanupTestData();
  });

  afterAll(async () => {
    for (const res of openResponses) {
      res.destroy();
    }
    openResponses.clear();
    if (unconfiguredApp) {
      await unconfiguredApp.close();
    }
    if (app) {
      await app.close();
    }
    if (fakeM1Server) {
      fakeM1Server.closeAllConnections();
      await new Promise<void>((resolve) => fakeM1Server.close(() => resolve()));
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

  it('disables the M1 retry cron when NOTIFICATIONS_SCHEDULER_ENABLED is false', () => {
    const schedulerRegistry = app.get(SchedulerRegistry);
    expect(schedulerRegistry.doesExist('cron', M1_RETRY_CRON_NAME)).toBe(false);
  });

  it('analyzes inbound WHATSAPP inline (DONE), sends X-Internal-Token and 8-message oldest-first context, and leaves lead NEW without lastContactedAt', async () => {
    const leadId = 'clh1m1lead000000000000001';
    await insertTestLead({ id: leadId, status: 'NEW' });

    const baseTime = Date.now() - 20 * 60_000;
    // Insert 9 non-empty WHATSAPP messages + 1 CALL + 1 empty WHATSAPP
    for (let i = 1; i <= 9; i++) {
      await ownerPool.query(
        `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, 'usr-cairo-broker-1', 'WHATSAPP', $3::"ActivityDirection", $4, $5, $5)`,
        [
          `clh1m1actctx00000000000${i}`,
          leadId,
          i % 2 === 1 ? 'OUTBOUND' : 'INBOUND',
          `wa-msg-${i}`,
          new Date(baseTime + i * 60_000).toISOString(),
        ],
      );
    }
    await ownerPool.query(
      `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, "callOutcome", content, "occurredAt", "createdAt")
       VALUES ('clh1m1actcall00000000001', 'brk-cairo-prime-1', $1, 'usr-cairo-broker-1', 'CALL', 'OUTBOUND', 'ANSWERED', 'call-note', $2, $2)`,
      [leadId, new Date(baseTime + 9.5 * 60_000).toISOString()],
    );
    await ownerPool.query(
      `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt")
       VALUES ('clh1m1actempty0000000001', 'brk-cairo-prime-1', $1, 'usr-cairo-broker-1', 'WHATSAPP', 'OUTBOUND', NULL, $2, $2)`,
      [leadId, new Date(baseTime + 9.8 * 60_000).toISOString()],
    );

    enqueueJson(200, validM1Payload());

    const res = await request(app.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'طب ممكن 2 مليون تقسيط؟',
      })
      .expect(201);

    expect(res.body.direction).toBe('INBOUND');
    expect(res.body.lead.status).toBe('NEW');
    expect(res.body.lead.lastContactedAt).toBeNull();
    expect(res.body.aiAnalysis).toEqual({
      id: expect.any(String),
      status: 'DONE',
      needsReview: false,
    });

    // Verify M1 HTTP request headers, body, and oldest-first 8-message context
    expect(recordedRequests).toHaveLength(1);
    const m1Req = recordedRequests[0];
    expect(m1Req.method).toBe('POST');
    expect(m1Req.url).toBe('/v1/analyze');
    expect(m1Req.headers['x-internal-token']).toBe(m1Token);
    expect(m1Req.headers['x-request-id']).toBe(res.body.aiAnalysis.id);
    expect(m1Req.headers['content-type']).toBe('application/json');
    expect(m1Req.body).toMatchObject({
      conversation_id: leadId,
      message_id: res.body.id,
      sender: 'client',
      text: 'طب ممكن 2 مليون تقسيط؟',
    });
    expect(m1Req.body.redact_terms).toEqual([
      'M1 Test Lead',
      'M1',
      'Amr Hassan',
      'Amr',
    ]);
    expect(m1Req.body.context).toEqual([
      { role: 'client', text: 'wa-msg-2' },
      { role: 'broker', text: 'wa-msg-3' },
      { role: 'client', text: 'wa-msg-4' },
      { role: 'broker', text: 'wa-msg-5' },
      { role: 'client', text: 'wa-msg-6' },
      { role: 'broker', text: 'wa-msg-7' },
      { role: 'client', text: 'wa-msg-8' },
      { role: 'broker', text: 'wa-msg-9' },
    ]);

    // Verify DB persistence and RLS isolation (Alex reads 0)
    const { rows } = await ownerPool.query(
      `SELECT * FROM message_analyses WHERE id = $1`,
      [res.body.aiAnalysis.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('DONE');
    expect(rows[0].attempts).toBe(1);
    expect(rows[0].traceId).toBe('tr_int_001');
    expect(rows[0].intents).toEqual(['price_inquiry', 'financing']);
    expect(rows[0].modelVersion).toBe('marbert-baseline-heuristic-1.0.0');
    expect(rows[0].normalizerVersion).toBe('normalizer-1.0.0');
    expect(rows[0].calibrationVersion).toBe('calibration-default-1.0.0');
    expect(rows[0].intentProvider).toBe('marbert');
    expect(rows[0].intentProviderVersion).toBe(
      'marbert-baseline-heuristic-1.0.0',
    );

    const alexRows = await prismaService
      .withTenant('brk-alex-coast-1')
      .messageAnalysis.findMany();
    expect(alexRows).toEqual([]);
  });

  it('sets aiAnalysis.needsReview=true when M1 returns abstained=true', async () => {
    const leadId = 'clh1m1lead000000000000002';
    await insertTestLead({ id: leadId });
    enqueueJson(
      200,
      validM1Payload({ abstained: true, abstain_reason: 'low_margin' }),
    );

    const res = await request(app.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'تمام',
      })
      .expect(201);

    expect(res.body.aiAnalysis).toEqual({
      id: expect.any(String),
      status: 'DONE',
      needsReview: true,
    });
  });

  it('returns 201 PENDING on M1 503 and retryPending transitions it to DONE (claiming once under concurrency)', async () => {
    const leadId = 'clh1m1lead000000000000003';
    await insertTestLead({ id: leadId });

    enqueueJson(503, { detail: 'temporarily unavailable' });

    const res = await request(app.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'ممكن تفاصيل الفيلا؟',
      })
      .expect(201);

    expect(res.body.aiAnalysis).toEqual({
      id: expect.any(String),
      status: 'PENDING',
      needsReview: false,
    });

    const beforeRetry = await ownerPool.query(
      `SELECT status, attempts, "lastError" FROM message_analyses WHERE id = $1`,
      [res.body.aiAnalysis.id],
    );
    expect(beforeRetry.rows[0]).toEqual({
      status: 'PENDING',
      attempts: 1,
      lastError: 'http_5xx',
    });

    // Too recent (< 1 minute): retryPending(now) does nothing
    await messageAnalysisService.retryPending(new Date());
    expect(recordedRequests).toHaveLength(1);

    // > 1 minute later: concurrent retryPending calls only call M1 once and transition to DONE
    enqueueJson(200, validM1Payload({ trace_id: 'tr_retry_done' }));
    const twoMinutesLater = new Date(Date.now() + 2 * 60_000);
    await Promise.all([
      messageAnalysisService.retryPending(twoMinutesLater),
      messageAnalysisService.retryPending(twoMinutesLater),
    ]);

    expect(recordedRequests).toHaveLength(2);
    const afterRetry = await ownerPool.query(
      `SELECT status, attempts, "lastError", "traceId" FROM message_analyses WHERE id = $1`,
      [res.body.aiAnalysis.id],
    );
    expect(afterRetry.rows[0]).toEqual({
      status: 'DONE',
      attempts: 2,
      lastError: null,
      traceId: 'tr_retry_done',
    });
  });

  it('keeps a 429 from M1 PENDING for retry instead of failing it', async () => {
    const leadId = 'clh1m1lead000000000000015';
    await insertTestLead({ id: leadId });
    enqueueJson(429, { detail: 'slow down' });

    const res = await request(app.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({ type: 'WHATSAPP', direction: 'INBOUND', content: 'عايز شقة' })
      .expect(201);

    expect(res.body.aiAnalysis.status).toBe('PENDING');
  });

  it('fails an abandoned last attempt without calling M1 again', async () => {
    const leadId = 'clh1m1lead000000000000014';
    await insertTestLead({ id: leadId });
    enqueueJson(503, { detail: 'down' });

    const res = await request(app.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({ type: 'WHATSAPP', direction: 'INBOUND', content: 'عايز شقة' })
      .expect(201);
    // Simulate a worker that claimed attempt 3 and died before writing a result
    await ownerPool.query(
      `UPDATE message_analyses SET attempts = 3 WHERE id = $1`,
      [res.body.aiAnalysis.id],
    );
    const callsBefore = recordedRequests.length;

    await messageAnalysisService.retryPending(
      new Date(Date.now() + 10 * 60_000),
    );

    const row = await ownerPool.query(
      `SELECT status, "lastError" FROM message_analyses WHERE id = $1`,
      [res.body.aiAnalysis.id],
    );
    expect(row.rows[0]).toEqual({ status: 'FAILED', lastError: 'abandoned' });
    expect(recordedRequests.length).toBe(callsBefore);
  });

  it('marks PENDING analysis as FAILED when retryPending reaches 3 attempts', async () => {
    const leadId = 'clh1m1lead000000000000004';
    await insertTestLead({ id: leadId });

    enqueueJson(503, { detail: 'down 1' });
    enqueueJson(503, { detail: 'down 2' });
    enqueueJson(503, { detail: 'down 3' });

    const res = await request(app.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'عايز شقة',
      })
      .expect(201);

    await messageAnalysisService.retryPending(
      new Date(Date.now() + 2 * 60_000),
    );
    const mid = await ownerPool.query(
      `SELECT status, attempts FROM message_analyses WHERE id = $1`,
      [res.body.aiAnalysis.id],
    );
    expect(mid.rows[0]).toEqual({ status: 'PENDING', attempts: 2 });

    await messageAnalysisService.retryPending(
      new Date(Date.now() + 4 * 60_000),
    );
    const end = await ownerPool.query(
      `SELECT status, attempts, "lastError" FROM message_analyses WHERE id = $1`,
      [res.body.aiAnalysis.id],
    );
    expect(end.rows[0]).toEqual({
      status: 'FAILED',
      attempts: 3,
      lastError: 'http_5xx',
    });

    // No further M1 calls after FAILED
    await messageAnalysisService.retryPending(
      new Date(Date.now() + 10 * 60_000),
    );
    expect(recordedRequests).toHaveLength(3);
  });

  it('returns 201 FAILED on M1 400 or invalid JSON', async () => {
    const leadId = 'clh1m1lead000000000000005';
    await insertTestLead({ id: leadId });

    enqueueJson(400, { detail: 'bad payload' });
    const res400 = await request(app.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'رسالة ١',
      })
      .expect(201);
    expect(res400.body.aiAnalysis.status).toBe('FAILED');

    enqueueRaw(200, '{invalid-json');
    const resInvalidJson = await request(app.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'رسالة ٢',
      })
      .expect(201);
    expect(resInvalidJson.body.aiAnalysis.status).toBe('FAILED');

    const { rows } = await ownerPool.query(
      `SELECT id, status, "lastError" FROM message_analyses WHERE "leadId" = $1 ORDER BY "createdAt" ASC`,
      [leadId],
    );
    expect(rows).toEqual([
      {
        id: res400.body.aiAnalysis.id,
        status: 'FAILED',
        lastError: 'http_4xx',
      },
      {
        id: resInvalidJson.body.aiAnalysis.id,
        status: 'FAILED',
        lastError: 'invalid_response',
      },
    ]);
  });

  it('returns 201 PENDING with lastError=timeout when M1 hangs past timeout', async () => {
    const leadId = 'clh1m1lead000000000000006';
    await insertTestLead({ id: leadId });
    enqueueHang();

    const res = await request(app.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'في حد موجود؟',
      })
      .expect(201);

    expect(res.body.aiAnalysis).toEqual({
      id: expect.any(String),
      status: 'PENDING',
      needsReview: false,
    });

    const { rows } = await ownerPool.query(
      `SELECT status, attempts, "lastError" FROM message_analyses WHERE id = $1`,
      [res.body.aiAnalysis.id],
    );
    expect(rows[0]).toEqual({
      status: 'PENDING',
      attempts: 1,
      lastError: 'timeout',
    });
  });

  it('returns aiAnalysis=null and creates no row when M1_URL is not configured', async () => {
    const leadId = 'clh1m1lead000000000000007';
    await insertTestLead({ id: leadId });

    const res = await request(unconfiguredApp.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'السلام عليكم',
      })
      .expect(201);

    expect(res.body.direction).toBe('INBOUND');
    expect(res.body.aiAnalysis).toBeNull();
    expect(recordedRequests).toHaveLength(0);

    const { rows } = await ownerPool.query(
      `SELECT count(*)::int AS n FROM message_analyses WHERE "activityId" = $1`,
      [res.body.id],
    );
    expect(rows[0].n).toBe(0);
  });

  it('inbound message does not stop fresh-lead rotation and does not change dashboard counts', async () => {
    const leadId = 'clh1m1lead000000000000008';
    // 25 hours ago spans an entire [08:00, 24:00) Cairo window (>= 60 active min at any time of day)
    const fixedNow = new Date();
    const assignedAt = new Date(fixedNow.getTime() - 25 * 3600_000);
    await insertTestLead({
      id: leadId,
      assignedToId: 'usr-cairo-broker-1',
      assignedAt,
      assignedManually: false,
      status: 'NEW',
    });

    const beforeDash = await request(app.getHttpServer())
      .get('/api/v1/dashboard/me?period=week')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(200);

    enqueueJson(200, validM1Payload());
    await request(app.getHttpServer())
      .post(`/api/v1/leads/${leadId}/activities`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'ابعتلي التفاصيل',
      })
      .expect(201);

    const afterDash = await request(app.getHttpServer())
      .get('/api/v1/dashboard/me?period=week')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(200);

    expect(typeof beforeDash.body.activity.whatsappMessages).toBe('number');
    expect(typeof beforeDash.body.activity.uniqueLeadsContacted).toBe('number');
    expect(afterDash.body.activity.whatsappMessages).toBe(
      beforeDash.body.activity.whatsappMessages,
    );
    expect(afterDash.body.activity.uniqueLeadsContacted).toBe(
      beforeDash.body.activity.uniqueLeadsContacted,
    );

    await leadRotationService.rotateExpiredLeads(fixedNow);

    const rotatedLead = await ownerPool.query(
      `SELECT "assignedToId", status FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(rotatedLead.rows[0].assignedToId).not.toBe('usr-cairo-broker-1');
    expect(rotatedLead.rows[0].status).toBe('NEW');
  });

  describe('AI Suggestions endpoints', () => {
    const logInbound = async (
      leadId: string,
      content: string,
      payload: Record<string, unknown>,
    ) => {
      enqueueJson(200, payload);
      const res = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'WHATSAPP',
          direction: 'INBOUND',
          content,
        })
        .expect(201);
      return res.body.aiAnalysis.id as string;
    };

    it('GET lists unresolved DONE analyses newest-first with excerpt <= 120 chars, abstained with needsReview=true and [] suggestions, and enforces team/tenant access', async () => {
      const leadId = 'clh1m1lead000000000000009';
      await insertTestLead({ id: leadId, preferredAreas: [] });

      const longContent = 'أ'.repeat(150);
      const olderAnalysisId = await logInbound(
        leadId,
        longContent,
        validM1Payload({
          trace_id: 'tr_older',
          slots: [
            {
              name: 'property_type',
              raw: 'فيلا',
              clean: 'villa',
              unit: null,
              confidence: 0.91,
              source: 'rule',
            },
            {
              name: 'bedrooms',
              raw: '4 غرف',
              clean: 4,
              unit: null,
              confidence: 0.9,
              source: 'rule',
            },
          ],
        }),
      );

      // Make sure createdAt differs cleanly for newest-first check (subtract from stored column to avoid TZ skew)
      await ownerPool.query(
        `UPDATE message_analyses SET "createdAt" = "createdAt" - INTERVAL '5 minutes' WHERE id = $1`,
        [olderAnalysisId],
      );

      const abstainedAnalysisId = await logInbound(
        leadId,
        'تمام',
        validM1Payload({
          trace_id: 'tr_abstained',
          abstained: true,
          abstain_reason: 'low_margin',
        }),
      );

      // Also insert a PENDING analysis (must not appear in GET)
      enqueueJson(503, { detail: 'down' });
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/activities`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({
          type: 'WHATSAPP',
          direction: 'INBOUND',
          content: 'pending message',
        })
        .expect(201);

      // Assignee GET
      const brokerRes = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/ai-suggestions`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(brokerRes.body).toHaveLength(2);
      expect(brokerRes.body[0]).toMatchObject({
        analysisId: abstainedAnalysisId,
        messageExcerpt: 'تمام',
        suggestions: [],
        abstained: true,
        abstainReason: 'low_margin',
        needsReview: true,
        traceId: 'tr_abstained',
        modelVersion: 'marbert-baseline-heuristic-1.0.0',
        intentProvider: 'marbert',
      });
      expect(brokerRes.body[1]).toMatchObject({
        analysisId: olderAnalysisId,
        messageExcerpt: 'أ'.repeat(120),
        intents: ['price_inquiry', 'financing'],
        suggestions: [
          {
            field: 'propertyType',
            value: 'VILLA',
            label: 'property type',
          },
        ],
        details: [{ name: 'bedrooms', value: 4, unit: null }],
        abstained: false,
        abstainReason: null,
        needsReview: false,
        traceId: 'tr_older',
      });
      expect(brokerRes.body[1].messageExcerpt.length).toBe(120);

      // Team leader of the assignee's team can GET
      const tlRes = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/ai-suggestions`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      expect(tlRes.body).toHaveLength(2);

      // Team leader cannot apply or dismiss (404)
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${olderAnalysisId}/apply`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ fields: ['propertyType'] })
        .expect(404);
      await request(app.getHttpServer())
        .post(
          `/api/v1/leads/${leadId}/ai-suggestions/${olderAnalysisId}/dismiss`,
        )
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(404);

      // Other broker in same brokerage -> 404 on GET, apply, dismiss
      await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/ai-suggestions`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .expect(404);
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${olderAnalysisId}/apply`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .send({ fields: ['propertyType'] })
        .expect(404);
      await request(app.getHttpServer())
        .post(
          `/api/v1/leads/${leadId}/ai-suggestions/${olderAnalysisId}/dismiss`,
        )
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .expect(404);

      // Other tenant -> 404 on GET, apply, dismiss
      await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/ai-suggestions`)
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(404);
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${olderAnalysisId}/apply`)
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .send({ fields: ['propertyType'] })
        .expect(404);
      await request(app.getHttpServer())
        .post(
          `/api/v1/leads/${leadId}/ai-suggestions/${olderAnalysisId}/dismiss`,
        )
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(404);

      // Unconfigured M1 creates no rows and GET returns an empty list
      const unconfiguredLeadId = 'clh1m1lead000000000000014';
      await insertTestLead({ id: unconfiguredLeadId });
      const unconfiguredRes = await request(unconfiguredApp.getHttpServer())
        .get(`/api/v1/leads/${unconfiguredLeadId}/ai-suggestions`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      expect(unconfiguredRes.body).toEqual([]);
    });

    it('returns 409 when a requested field has no suggestion and 400 when preferredAreas would exceed 10', async () => {
      const leadId = 'clh1m1lead000000000000015';
      await insertTestLead({
        id: leadId,
        propertyType: 'VILLA',
        preferredAreas: [
          'Area 1',
          'Area 2',
          'Area 3',
          'Area 4',
          'Area 5',
          'Area 6',
          'Area 7',
          'Area 8',
          'Area 9',
          'Area 10',
        ],
      });

      const analysisId = await logInbound(
        leadId,
        'فيلا في التجمع ب 2 مليون',
        validM1Payload(),
      );

      // propertyType is already VILLA -> omitted from suggestions -> 409
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${analysisId}/apply`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ fields: ['propertyType'] })
        .expect(409);

      // Adding New Cairo would bring preferredAreas to 11 -> 400 and nothing resolved
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${analysisId}/apply`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ fields: ['preferredAreas'] })
        .expect(400);

      const { rows } = await ownerPool.query(
        `SELECT "suggestionsResolvedAt" FROM message_analyses WHERE id = $1`,
        [analysisId],
      );
      expect(rows[0].suggestionsResolvedAt).toBeNull();
    });

    it('apply updates only selected fields, writes no activity, resolves analysis, and rejects second apply with 409', async () => {
      const leadId = 'clh1m1lead000000000000010';
      await insertTestLead({ id: leadId, preferredAreas: ['Maadi'] });

      const analysisId = await logInbound(
        leadId,
        'عايز فيلا في التجمع ب 2 مليون',
        validM1Payload(),
      );

      const { rows: beforeActivities } = await ownerPool.query(
        `SELECT count(*)::int AS n FROM activities WHERE "leadId" = $1`,
        [leadId],
      );

      const applyRes = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${analysisId}/apply`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ fields: ['propertyType', 'preferredAreas'] })
        .expect(200);

      expect(applyRes.body.id).toBe(leadId);
      expect(applyRes.body.propertyType).toBe('VILLA');
      expect(applyRes.body.preferredAreas).toEqual(['Maadi', 'New Cairo']);
      expect(applyRes.body.budgetMax).toBeNull();

      // No extra activity written
      const { rows: afterActivities } = await ownerPool.query(
        `SELECT count(*)::int AS n FROM activities WHERE "leadId" = $1`,
        [leadId],
      );
      expect(afterActivities[0].n).toBe(beforeActivities[0].n);

      // Analysis is now resolved (no longer returned by GET)
      const getAfter = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/ai-suggestions`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      expect(getAfter.body).toEqual([]);

      // Second apply -> 409
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${analysisId}/apply`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ fields: ['propertyType'] })
        .expect(409);
    });

    it('concurrent applies on the same analysis yield one 200 and one 409', async () => {
      const leadId = 'clh1m1lead000000000000011';
      await insertTestLead({ id: leadId, preferredAreas: [] });

      const analysisId = await logInbound(
        leadId,
        'فيلا في التجمع ب 2 مليون',
        validM1Payload(),
      );

      const applyReq = () =>
        request(app.getHttpServer())
          .post(`/api/v1/leads/${leadId}/ai-suggestions/${analysisId}/apply`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({ fields: ['propertyType', 'budgetMax'] });

      const lockPool = new Pool({ connectionString: ownerUrl });
      const lockClient = await lockPool.connect();
      await lockClient.query('BEGIN');
      await lockClient.query('SELECT id FROM leads WHERE id = $1 FOR UPDATE', [
        leadId,
      ]);

      const pending = Promise.all([applyReq(), applyReq()]);
      try {
        await waitForLockWaiters(lockPool, 2);
      } finally {
        await lockClient.query('COMMIT');
        lockClient.release();
      }
      await lockPool.end();

      const [resA, resB] = await pending;
      expect([resA.status, resB.status].sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);

      const { rows } = await ownerPool.query(
        `SELECT "propertyType", "budgetMax"::int AS "budgetMax" FROM leads WHERE id = $1`,
        [leadId],
      );
      expect(rows[0]).toEqual({ propertyType: 'VILLA', budgetMax: 2_000_000 });
    });

    it('rejects apply on abstained analysis with 409 and dismiss resolves it', async () => {
      const leadId = 'clh1m1lead000000000000012';
      await insertTestLead({ id: leadId, preferredAreas: [] });

      const abstainedId = await logInbound(
        leadId,
        'ممكن نتكلم؟',
        validM1Payload({ abstained: true, abstain_reason: 'low_margin' }),
      );

      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${abstainedId}/apply`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ fields: ['propertyType'] })
        .expect(409);

      const dismissRes = await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${abstainedId}/dismiss`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(dismissRes.body).toEqual({
        analysisId: abstainedId,
        resolvedAt: expect.any(String),
      });

      // Second dismiss -> 409
      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${abstainedId}/dismiss`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(409);

      const getAfter = await request(app.getHttpServer())
        .get(`/api/v1/leads/${leadId}/ai-suggestions`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);
      expect(getAfter.body).toEqual([]);
    });

    it('returns 400 and leaves analysis unresolved when budgetMax conflicts with budgetMin', async () => {
      const leadId = 'clh1m1lead000000000000013';
      await insertTestLead({
        id: leadId,
        preferredAreas: [],
        budgetMin: 5_000_000,
      });

      const analysisId = await logInbound(
        leadId,
        'ميزانيتي 2 مليون',
        validM1Payload(),
      );

      await request(app.getHttpServer())
        .post(`/api/v1/leads/${leadId}/ai-suggestions/${analysisId}/apply`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ fields: ['propertyType', 'budgetMax'] })
        .expect(400);

      // Nothing written to lead and analysis remains unresolved
      const { rows: leadRows } = await ownerPool.query(
        `SELECT "propertyType", "budgetMax" FROM leads WHERE id = $1`,
        [leadId],
      );
      expect(leadRows[0]).toEqual({ propertyType: null, budgetMax: null });

      const { rows: analysisRows } = await ownerPool.query(
        `SELECT "suggestionsResolvedAt" FROM message_analyses WHERE id = $1`,
        [analysisId],
      );
      expect(analysisRows[0].suggestionsResolvedAt).toBeNull();
    });
  });
});
