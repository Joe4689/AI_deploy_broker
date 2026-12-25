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
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/storage/storage.service';
import { FakeStorageService } from './fakes/fake-storage.service';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('AI Feedback (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let app: INestApplication;
  let ownerPool: Pool;
  let prismaService: PrismaService;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');
  const seedPassword = crypto.randomBytes(16).toString('hex');

  let cairoBroker1Token: string;
  let cairoBroker2Token: string;
  let cairoLeaderToken: string;
  let cairoMktgMgrToken: string;
  let alexBroker1Token: string;
  let alexLeaderToken: string;

  const loginUser = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: seedPassword })
      .expect(200);
    return res.body.accessToken as string;
  };

  const insertTestLead = async (opts: {
    id: string;
    brokerageId?: string;
    assignedToId?: string;
  }) => {
    await ownerPool.query(
      `INSERT INTO leads (
         id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
         "preferredAreas", "propertyType", "budgetMin", "budgetMax", score,
         "brokerageId", "assignedToId", "assignedAt", "assignedManually",
         "createdAt", "updatedAt"
       )
       SELECT
         $1, 'AI Feedback Lead', "phoneEncrypted", "phoneHash", 'QUALIFIED'::"LeadStatus", 'HIGH'::"LeadPriority",
         ARRAY['New Cairo'], 'APARTMENT'::"PropertyType", 4000000, 6000000, 78.5,
         $2, $3, NOW(), true, NOW(), NOW()
       FROM leads WHERE id = 'clh1cairo0001000000000001'`,
      [
        opts.id,
        opts.brokerageId ?? 'brk-cairo-prime-1',
        opts.assignedToId ?? 'usr-cairo-broker-1',
      ],
    );
  };

  const insertTestActivity = async (opts: {
    id: string;
    leadId: string;
    brokerageId?: string;
    userId?: string;
    type?: 'WHATSAPP' | 'CALL' | 'NOTE';
    direction?: 'INBOUND' | 'OUTBOUND';
    content?: string;
  }) => {
    await ownerPool.query(
      `INSERT INTO activities (
         id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt"
       )
       VALUES ($1, $2, $3, $4, $5::"ActivityType", $6::"ActivityDirection", $7, NOW(), NOW())`,
      [
        opts.id,
        opts.brokerageId ?? 'brk-cairo-prime-1',
        opts.leadId,
        opts.userId ?? 'usr-cairo-broker-1',
        opts.type ?? 'WHATSAPP',
        opts.direction ?? 'INBOUND',
        opts.content ?? 'محتاج شقة في التجمع',
      ],
    );
  };

  const insertTestAnalysis = async (opts: {
    id: string;
    leadId: string;
    activityId: string;
    brokerageId?: string;
  }) => {
    await ownerPool.query(
      `INSERT INTO message_analyses (
         id, "brokerageId", "leadId", "activityId", status, attempts,
         intents, "intentScores", slots, abstained, "createdAt", "updatedAt"
       )
       VALUES (
         $1, $2, $3, $4, 'DONE'::"MessageAnalysisStatus", 1,
         ARRAY['price_inquiry'], '{"price_inquiry": 0.9}'::jsonb,
         '[{"name":"location","clean":"loc_new_cairo"}]'::jsonb, false, NOW(), NOW()
       )`,
      [
        opts.id,
        opts.brokerageId ?? 'brk-cairo-prime-1',
        opts.leadId,
        opts.activityId,
      ],
    );
  };

  const cleanupTestData = async () => {
    await ownerPool.query(
      `DELETE FROM ai_feedback WHERE "leadId" LIKE 'clh1aifb%'`,
    );
    await ownerPool.query(
      `DELETE FROM message_analyses WHERE "leadId" LIKE 'clh1aifb%'`,
    );
    await ownerPool.query(
      `DELETE FROM activities WHERE "leadId" LIKE 'clh1aifb%'`,
    );
    await ownerPool.query(`DELETE FROM leads WHERE id LIKE 'clh1aifb%'`);
  };

  beforeAll(async () => {
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    port = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-ai-feedback-int-'));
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

    const testConfigService = {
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

    prismaService = app.get(PrismaService);

    cairoBroker1Token = await loginUser('broker1.cairo@brokeriq.com');
    cairoBroker2Token = await loginUser('broker2.cairo@brokeriq.com');
    cairoLeaderToken = await loginUser('leader.cairo@brokeriq.com');
    cairoMktgMgrToken = await loginUser('mktg.mgr.cairo@brokeriq.com');
    alexBroker1Token = await loginUser('broker1.alex@brokeriq.com');
    alexLeaderToken = await loginUser('leader.alex@brokeriq.com');
  }, 120000);

  afterEach(async () => {
    await cleanupTestData();
  });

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

  it('stores one row with expected payload for each of the 6 targets without mutating lead or message_analyses', async () => {
    const leadId = 'clh1aifblead0000000000001';
    const activityId = 'clh1aifbact00000000000001';
    const analysisId = 'clh1aifbana00000000000001';
    const propertyId = 'clh1cairoprop000000000001';

    await insertTestLead({ id: leadId });
    await insertTestActivity({ id: activityId, leadId });
    await insertTestAnalysis({ id: analysisId, leadId, activityId });

    const leadBefore = await ownerPool.query(
      `SELECT * FROM leads WHERE id = $1`,
      [leadId],
    );
    const analysisBefore = await ownerPool.query(
      `SELECT * FROM message_analyses WHERE id = $1`,
      [analysisId],
    );

    const cases: Array<{
      body: Record<string, unknown>;
      expectedTarget: string;
      expectedActivityId: string | null;
      expectedPayload: Record<string, unknown>;
    }> = [
      {
        body: {
          target: 'INTENT',
          activityId,
          intent: 'price_inquiry',
          correctTo: 'financing',
        },
        expectedTarget: 'INTENT',
        expectedActivityId: activityId,
        expectedPayload: { intent: 'price_inquiry', correctTo: 'financing' },
      },
      {
        body: {
          target: 'PROFILE_UPDATE',
          activityId,
          action: 'wrong',
        },
        expectedTarget: 'PROFILE_UPDATE',
        expectedActivityId: activityId,
        expectedPayload: { action: 'wrong' },
      },
      {
        body: {
          target: 'SLOT',
          leadId,
          slot: 'budget_max',
          value: 7500000,
          previous: 6000000,
        },
        expectedTarget: 'SLOT',
        expectedActivityId: null,
        expectedPayload: {
          slot: 'budget_max',
          value: 7500000,
          previous: 6000000,
        },
      },
      {
        body: {
          target: 'SCORE',
          leadId,
          reason: 'wrong_next_step',
        },
        expectedTarget: 'SCORE',
        expectedActivityId: null,
        expectedPayload: { reason: 'wrong_next_step' },
      },
      {
        body: {
          target: 'SUGGESTION',
          leadId,
          action: 'snooze',
          reason: 'Client travelling until Sunday',
        },
        expectedTarget: 'SUGGESTION',
        expectedActivityId: null,
        expectedPayload: {
          action: 'snooze',
          reason: 'Client travelling until Sunday',
        },
      },
      {
        body: {
          target: 'REACTION',
          leadId,
          propertyId,
          reaction: 'liked',
          accepted: true,
        },
        expectedTarget: 'REACTION',
        expectedActivityId: null,
        expectedPayload: {
          propertyId,
          reaction: 'liked',
          accepted: true,
        },
      },
    ];

    for (const c of cases) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/ai-feedback')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send(c.body)
        .expect(201);

      expect(res.body).toEqual({ id: expect.any(String) });

      const { rows } = await ownerPool.query(
        `SELECT id, "brokerageId", "userId", target, "leadId", "activityId", payload
         FROM ai_feedback WHERE id = $1`,
        [res.body.id],
      );
      expect(rows).toEqual([
        {
          id: res.body.id,
          brokerageId: 'brk-cairo-prime-1',
          userId: 'usr-cairo-broker-1',
          target: c.expectedTarget,
          leadId,
          activityId: c.expectedActivityId,
          payload: c.expectedPayload,
        },
      ]);
    }

    const total = await ownerPool.query(
      `SELECT COUNT(*)::int AS cnt FROM ai_feedback WHERE "leadId" = $1`,
      [leadId],
    );
    expect(total.rows[0].cnt).toBe(6);

    // Lead and MessageAnalysis rows must remain completely unchanged
    const leadAfter = await ownerPool.query(
      `SELECT * FROM leads WHERE id = $1`,
      [leadId],
    );
    const analysisAfter = await ownerPool.query(
      `SELECT * FROM message_analyses WHERE id = $1`,
      [analysisId],
    );
    expect(leadAfter.rows).toEqual(leadBefore.rows);
    expect(analysisAfter.rows).toEqual(analysisBefore.rows);

    // RLS isolation: Alex brokerage sees 0 rows
    const alexFeedback = await prismaService
      .withTenant('brk-alex-estates-1')
      .aiFeedback.findMany();
    expect(alexFeedback).toEqual([]);
  });

  it('rejects OUTBOUND WHATSAPP or non-WHATSAPP activities with 400', async () => {
    const leadId = 'clh1aifblead0000000000002';
    const outboundWaId = 'clh1aifbact00000000000002';
    const inboundCallId = 'clh1aifbact00000000000003';

    await insertTestLead({ id: leadId });
    await insertTestActivity({
      id: outboundWaId,
      leadId,
      type: 'WHATSAPP',
      direction: 'OUTBOUND',
    });
    await insertTestActivity({
      id: inboundCallId,
      leadId,
      type: 'CALL',
      direction: 'INBOUND',
    });

    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        target: 'INTENT',
        activityId: outboundWaId,
        intent: 'price_inquiry',
        correctTo: null,
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        target: 'PROFILE_UPDATE',
        activityId: inboundCallId,
        action: 'undo',
      })
      .expect(400);
  });

  it('allows the lead assignee team leader (201) and returns 404 for another broker or another tenant', async () => {
    const leadId = 'clh1aifblead0000000000003';
    const activityId = 'clh1aifbact00000000000004';
    await insertTestLead({
      id: leadId,
      assignedToId: 'usr-cairo-broker-1',
    });
    await insertTestActivity({ id: activityId, leadId });

    // Team leader of the lead's team -> 201
    const tlScoreRes = await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({
        target: 'SCORE',
        leadId,
        reason: 'too_low',
      })
      .expect(201);
    expect(tlScoreRes.body).toEqual({ id: expect.any(String) });

    const tlIntentRes = await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({
        target: 'INTENT',
        activityId,
        intent: 'budget',
        correctTo: null,
      })
      .expect(201);
    expect(tlIntentRes.body).toEqual({ id: expect.any(String) });

    // Another broker in the same brokerage -> 404
    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoBroker2Token}`)
      .send({
        target: 'SCORE',
        leadId,
        reason: 'too_high',
      })
      .expect(404);

    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoBroker2Token}`)
      .send({
        target: 'INTENT',
        activityId,
        intent: 'budget',
        correctTo: null,
      })
      .expect(404);

    // Other tenant (broker and team leader) -> 404
    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${alexBroker1Token}`)
      .send({
        target: 'SLOT',
        leadId,
        slot: 'property_type',
        value: 'villa',
        previous: null,
      })
      .expect(404);

    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${alexLeaderToken}`)
      .send({
        target: 'PROFILE_UPDATE',
        activityId,
        action: 'wrong',
      })
      .expect(404);
  });

  it('returns 404 when REACTION propertyId belongs to another tenant or does not exist, and 403 for non-broker/TL roles', async () => {
    const leadId = 'clh1aifblead0000000000004';
    await insertTestLead({ id: leadId });

    // Property from Alex tenant -> 404
    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        target: 'REACTION',
        leadId,
        propertyId: 'clh1alexprop0000000000006',
        reaction: 'wrong_area',
        accepted: false,
      })
      .expect(404);

    // Non-existent property CUID -> 404
    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        target: 'REACTION',
        leadId,
        propertyId: 'clh1missingprop0000000001',
        reaction: 'too_expensive',
        accepted: false,
      })
      .expect(404);

    // Marketing manager -> 403
    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoMktgMgrToken}`)
      .send({
        target: 'SCORE',
        leadId,
        reason: 'too_high',
      })
      .expect(403);

    // Validation failures through HTTP -> 400
    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        target: 'UNKNOWN',
        leadId,
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/ai-feedback')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        target: 'SUGGESTION',
        leadId,
        action: 'done',
        extra: 'not-allowed',
      })
      .expect(400);
  });
});
