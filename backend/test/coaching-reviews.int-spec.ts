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
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { StorageService } from '../src/storage/storage.service';
import { FakeStorageService } from './fakes/fake-storage.service';
import { waitForLockWaiters } from './wait-for-lock-waiters';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('One-on-Ones & Coaching Chat Reviews (Integration)', () => {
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

  let cairoLeaderToken: string;
  let cairoBroker1Token: string;
  let alexLeaderToken: string;
  let noTeamLeaderToken: string;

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

    dbDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'brokeriq-coaching-reviews-int-'),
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

    // Seed a TEAM_LEADER in Cairo who leads no team
    const passwordHash = await bcrypt.hash(seedPassword, 10);
    await ownerPool.query(
      `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "brokerageId", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'TEAM_LEADER', 'SENIOR', true, 'brk-cairo-prime-1', NOW(), NOW())`,
      [
        'usr-cairo-no-team-tl',
        'noteam.reviews.cairo@brokeriq.com',
        passwordHash,
        'No Team Leader',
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

    cairoLeaderToken = await loginUser('leader.cairo@brokeriq.com');
    cairoBroker1Token = await loginUser('broker1.cairo@brokeriq.com');
    alexLeaderToken = await loginUser('leader.alex@brokeriq.com');
    noTeamLeaderToken = await loginUser('noteam.reviews.cairo@brokeriq.com');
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

  const insertTestLead = async (opts: {
    id: string;
    fullName?: string;
    brokerageId?: string;
    assignedToId: string;
    assignedAt?: Date;
    status?: string;
  }) => {
    await ownerPool.query(
      `INSERT INTO leads (
         id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
         "preferredAreas", "brokerageId", "assignedToId", "assignedAt",
         "assignedManually", "createdAt", "updatedAt"
       )
       SELECT
         $1, $2, "phoneEncrypted", "phoneHash", $3::"LeadStatus", 'MEDIUM',
         ARRAY['New Cairo'], $4, $5, $6, true, NOW(), NOW()
       FROM leads WHERE id = 'clh1cairo0001000000000001'`,
      [
        opts.id,
        opts.fullName ?? 'Test Review Lead',
        opts.status ?? 'NEW',
        opts.brokerageId ?? 'brk-cairo-prime-1',
        opts.assignedToId,
        (opts.assignedAt ?? new Date()).toISOString(),
      ],
    );
  };

  const insertTestActivity = async (opts: {
    id: string;
    leadId: string;
    userId: string;
    type?: string;
    direction?: string;
    content?: string;
    occurredAt?: Date;
    brokerageId?: string;
  }) => {
    await ownerPool.query(
      `INSERT INTO activities (
         id, "brokerageId", "leadId", "userId", type, direction, content, "occurredAt", "createdAt"
       )
       VALUES ($1, $2, $3, $4, $5::"ActivityType", $6::"ActivityDirection", $7, $8, NOW())`,
      [
        opts.id,
        opts.brokerageId ?? 'brk-cairo-prime-1',
        opts.leadId,
        opts.userId,
        opts.type ?? 'WHATSAPP',
        opts.direction ?? 'INBOUND',
        opts.content ?? 'Hello',
        (opts.occurredAt ?? new Date()).toISOString(),
      ],
    );
  };

  describe('1:1 Planning (/api/v1/team/members/:userId/one-on-one & agenda)', () => {
    afterEach(async () => {
      await ownerPool.query(
        `DELETE FROM notifications WHERE type = 'ONE_ON_ONE_PLANNED'`,
      );
      await ownerPool.query(`DELETE FROM one_on_one_agenda_items`);
      await ownerPool.query(`DELETE FROM one_on_ones`);
    });

    it('GET returns null initially; PUT creates, reschedules while future, and creates a new 1:1 copying undone items after past', async () => {
      const initialGet = await request(app.getHttpServer())
        .get('/api/v1/team/members/usr-cairo-broker-1/one-on-one')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      expect(initialGet.body).toBeNull();

      const future1 = new Date(Date.now() + 3 * 24 * 3600_000).toISOString();
      const createRes = await request(app.getHttpServer())
        .put('/api/v1/team/members/usr-cairo-broker-1/one-on-one')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ scheduledAt: future1, durationMin: 45 })
        .expect(200);

      const firstId = createRes.body.id as string;
      expect(createRes.body).toMatchObject({
        id: firstId,
        scheduledAt: future1,
        durationMin: 45,
        agenda: [],
      });
      expect(Object.keys(createRes.body)).not.toContain('brokerageId');

      // Broker received ONE_ON_ONE_PLANNED notification
      const notif1 = await ownerPool.query(
        `SELECT type, "entityId", "dedupeKey" FROM notifications WHERE "userId" = 'usr-cairo-broker-1' AND type = 'ONE_ON_ONE_PLANNED'`,
      );
      expect(notif1.rows).toEqual([
        {
          type: 'ONE_ON_ONE_PLANNED',
          entityId: firstId,
          dedupeKey: `one-on-one:${firstId}:${future1}`,
        },
      ]);

      // Add 2 agenda items and mark the first done
      const item1 = await request(app.getHttpServer())
        .post('/api/v1/team/members/usr-cairo-broker-1/one-on-one/agenda')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ text: 'Done topic' })
        .expect(201);
      expect(item1.body.done).toBe(false);

      const item2 = await request(app.getHttpServer())
        .post('/api/v1/team/members/usr-cairo-broker-1/one-on-one/agenda')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ text: 'Carry over topic' })
        .expect(201);

      await request(app.getHttpServer())
        .patch(`/api/v1/team/one-on-one/agenda/${item1.body.id}`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ done: true })
        .expect(200);

      // PUT again while still in the future -> reschedules same id
      const future2 = new Date(Date.now() + 5 * 24 * 3600_000).toISOString();
      const rescheduleRes = await request(app.getHttpServer())
        .put('/api/v1/team/members/usr-cairo-broker-1/one-on-one')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ scheduledAt: future2 })
        .expect(200);
      expect(rescheduleRes.body.id).toBe(firstId);
      expect(rescheduleRes.body.scheduledAt).toBe(future2);
      expect(rescheduleRes.body.durationMin).toBe(45);
      expect(rescheduleRes.body.agenda).toHaveLength(2);

      // Simulate the 1:1 passing into the past
      await ownerPool.query(
        `UPDATE one_on_ones SET "scheduledAt" = $2 WHERE id = $1`,
        [firstId, new Date(Date.now() - 24 * 3600_000).toISOString()],
      );

      // PUT after it passed -> creates new 1:1 id, copying only undone items
      const future3 = new Date(Date.now() + 10 * 24 * 3600_000).toISOString();
      const nextRes = await request(app.getHttpServer())
        .put('/api/v1/team/members/usr-cairo-broker-1/one-on-one')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ scheduledAt: future3 })
        .expect(200);

      expect(nextRes.body.id).not.toBe(firstId);
      expect(nextRes.body.durationMin).toBe(30);
      expect(nextRes.body.agenda).toHaveLength(1);
      expect(nextRes.body.agenda[0]).toMatchObject({
        text: 'Carry over topic',
        done: false,
      });
      expect(nextRes.body.agenda[0].id).not.toBe(item2.body.id);

      const getLatest = await request(app.getHttpServer())
        .get('/api/v1/team/members/usr-cairo-broker-1/one-on-one')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      expect(getLatest.body.id).toBe(nextRes.body.id);
    });

    it('rejects 31st agenda item with 400, missing 1:1 with 404, cross-leader toggle with 404, and broker with 403', async () => {
      // No 1:1 yet -> POST agenda 404
      await request(app.getHttpServer())
        .post('/api/v1/team/members/usr-cairo-broker-2/one-on-one/agenda')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ text: 'No meeting yet' })
        .expect(404);

      const future = new Date(Date.now() + 3 * 24 * 3600_000).toISOString();
      await request(app.getHttpServer())
        .put('/api/v1/team/members/usr-cairo-broker-1/one-on-one')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ scheduledAt: future })
        .expect(200);

      let firstItemId = '';
      for (let i = 1; i <= 30; i += 1) {
        const res = await request(app.getHttpServer())
          .post('/api/v1/team/members/usr-cairo-broker-1/one-on-one/agenda')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ text: `Item ${i}` })
          .expect(201);
        if (i === 1) firstItemId = res.body.id as string;
      }

      // 31st item -> 400
      await request(app.getHttpServer())
        .post('/api/v1/team/members/usr-cairo-broker-1/one-on-one/agenda')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ text: 'Item 31' })
        .expect(400);

      // Toggling another leader's item -> 404 (both another brokerage and same-brokerage no-team TL)
      await request(app.getHttpServer())
        .patch(`/api/v1/team/one-on-one/agenda/${firstItemId}`)
        .set('Authorization', `Bearer ${alexLeaderToken}`)
        .send({ done: true })
        .expect(404);

      await request(app.getHttpServer())
        .patch(`/api/v1/team/one-on-one/agenda/${firstItemId}`)
        .set('Authorization', `Bearer ${noTeamLeaderToken}`)
        .send({ done: true })
        .expect(404);

      // Other leader / self / broker scope checks
      await request(app.getHttpServer())
        .get('/api/v1/team/members/usr-cairo-broker-1/one-on-one')
        .set('Authorization', `Bearer ${alexLeaderToken}`)
        .expect(404);

      await request(app.getHttpServer())
        .put('/api/v1/team/members/usr-cairo-leader/one-on-one')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ scheduledAt: future })
        .expect(404);

      await request(app.getHttpServer())
        .get('/api/v1/team/members/usr-cairo-broker-1/one-on-one')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);
    });
  });

  describe('Coaching Review Candidates (GET /api/v1/team/coaching/candidates)', () => {
    const slowLeadId = 'clh1rev0cand0000000000001';
    const reviewedLeadId = 'clh1rev0cand0000000000002';
    const leaderLeadId = 'clh1rev0cand0000000000003';
    const wonLeadId = 'clh1rev0cand0000000000004';
    const wonOfferId = 'clh1rev0coff0000000000004';
    const wonDealId = 'clh1rev0cdel0000000000004';
    const fastLeadId = 'clh1rev0cand0000000000005';
    const fastActId = 'clh1rev0cact0000000000005';
    const noChatLeadId = 'clh1rev0cand0000000000006';
    const slowChatActId = 'clh1rev0cact0000000000001';
    const wonChatActId = 'clh1rev0cact0000000000004';

    afterEach(async () => {
      await ownerPool.query(`DELETE FROM coaching_review_comments`);
      await ownerPool.query(`DELETE FROM coaching_reviews`);
      await ownerPool.query(`DELETE FROM deals WHERE id = $1`, [wonDealId]);
      await ownerPool.query(`DELETE FROM offers WHERE id = $1`, [wonOfferId]);
      await ownerPool.query(`DELETE FROM activities WHERE id = ANY($1::text[])`, [
        [fastActId, slowChatActId, wonChatActId],
      ]);
      await ownerPool.query(`DELETE FROM leads WHERE id = ANY($1::text[])`, [
        [
          slowLeadId,
          reviewedLeadId,
          leaderLeadId,
          wonLeadId,
          fastLeadId,
          noChatLeadId,
        ],
      ]);
    });

    it('returns slow-reply and recently-won member leads with a chat, excludes reviewed, leader and chat-less leads', async () => {
      const twoDaysAgo = new Date(Date.now() - 2 * 24 * 3600_000);
      const oneDayAgo = new Date(Date.now() - 24 * 3600_000);
      const tenMinAfter = new Date(twoDaysAgo.getTime() + 10 * 60_000);

      await insertTestLead({
        id: slowLeadId,
        fullName: 'Slow Reply Lead',
        assignedToId: 'usr-cairo-broker-1',
        assignedAt: twoDaysAgo,
      });
      await insertTestActivity({
        id: slowChatActId,
        leadId: slowLeadId,
        userId: 'usr-cairo-broker-1',
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'Is the villa still available?',
        occurredAt: twoDaysAgo,
      });
      // Slow too, but no WhatsApp message: a review would have nothing to read
      await insertTestLead({
        id: noChatLeadId,
        fullName: 'No Chat Lead',
        assignedToId: 'usr-cairo-broker-1',
        assignedAt: twoDaysAgo,
      });
      await insertTestLead({
        id: reviewedLeadId,
        fullName: 'Already Reviewed Lead',
        assignedToId: 'usr-cairo-broker-1',
        assignedAt: twoDaysAgo,
      });
      await insertTestLead({
        id: leaderLeadId,
        fullName: 'Leader Own Lead',
        assignedToId: 'usr-cairo-leader',
        assignedAt: twoDaysAgo,
      });
      await insertTestLead({
        id: fastLeadId,
        fullName: 'Fast Reply Lead',
        assignedToId: 'usr-cairo-broker-1',
        assignedAt: twoDaysAgo,
      });
      await insertTestActivity({
        id: fastActId,
        leadId: fastLeadId,
        userId: 'usr-cairo-broker-1',
        type: 'CALL',
        direction: 'OUTBOUND',
        occurredAt: tenMinAfter,
      });

      // Reviewed lead gets an existing review
      await ownerPool.query(
        `INSERT INTO coaching_reviews (id, "brokerageId", "teamLeaderId", "brokerId", "leadId", reason, status, "updatedAt")
         VALUES ('clh1rev0exist000000000001', 'brk-cairo-prime-1', 'usr-cairo-leader', 'usr-cairo-broker-1', $1, 'SLOW_FIRST_REPLY', 'TO_REVIEW', NOW())`,
        [reviewedLeadId],
      );

      // Recently won deal for broker2
      await insertTestLead({
        id: wonLeadId,
        fullName: 'Won Deal Lead',
        assignedToId: 'usr-cairo-broker-2',
        assignedAt: new Date(Date.now() - 20 * 24 * 3600_000),
        status: 'WON',
      });
      await insertTestActivity({
        id: wonChatActId,
        leadId: wonLeadId,
        userId: 'usr-cairo-broker-2',
        type: 'WHATSAPP',
        direction: 'OUTBOUND',
        content: 'Contract is ready',
        occurredAt: oneDayAgo,
      });
      await ownerPool.query(
        `INSERT INTO offers (id, "brokerageId", "leadId", "propertyId", "createdById", version, "areaSqm", "totalPrice", "downPaymentAmount", "installmentYears", status, "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, 'clh1cairoprop000000000001', 'usr-cairo-broker-2', 1, 150, 8000000, 1600000, 6, 'ACCEPTED', NOW())`,
        [wonOfferId, wonLeadId],
      );
      await ownerPool.query(
        `INSERT INTO deals (id, "brokerageId", "leadId", "offerId", "propertyId", "closedById", "signedAt", "finalPrice", "downPaymentAmount", "installmentYears", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', $2, $3, 'clh1cairoprop000000000001', 'usr-cairo-broker-2', $4, 8000000, 1600000, 6, NOW())`,
        [wonDealId, wonLeadId, wonOfferId, oneDayAgo.toISOString()],
      );

      const res = await request(app.getHttpServer())
        .get('/api/v1/team/coaching/candidates')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      const byLeadId = new Map<string, any>(
        res.body.map((c: any) => [c.leadId, c]),
      );

      expect(byLeadId.get(slowLeadId)).toMatchObject({
        leadId: slowLeadId,
        leadName: 'Slow Reply Lead',
        brokerId: 'usr-cairo-broker-1',
        reason: 'SLOW_FIRST_REPLY',
      });
      expect(byLeadId.get(wonLeadId)).toMatchObject({
        leadId: wonLeadId,
        leadName: 'Won Deal Lead',
        brokerId: 'usr-cairo-broker-2',
        reason: 'WON_EXAMPLE',
      });
      expect(byLeadId.has(reviewedLeadId)).toBe(false);
      expect(byLeadId.has(leaderLeadId)).toBe(false);
      expect(byLeadId.has(fastLeadId)).toBe(false);
      expect(byLeadId.has(noChatLeadId)).toBe(false);

      // A win closed by broker2 but now owned by broker1 is not suggested (the review would target broker1)
      await ownerPool.query(
        `UPDATE leads SET "assignedToId" = 'usr-cairo-broker-1' WHERE id = $1`,
        [wonLeadId],
      );
      const afterMove = await request(app.getHttpServer())
        .get('/api/v1/team/coaching/candidates')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      expect(
        afterMove.body.some((c: { leadId: string }) => c.leadId === wonLeadId),
      ).toBe(false);

      // Broker calling -> 403
      await request(app.getHttpServer())
        .get('/api/v1/team/coaching/candidates')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);
    });
  });

  describe('Coaching Reviews, Comments & Feedback (/api/v1/team/coaching/reviews)', () => {
    const waLeadId = 'clh1rev0lead0000000000001';
    const noWaLeadId = 'clh1rev0lead0000000000002';
    const otherLeadId = 'clh1rev0lead0000000000003';
    const waAct1 = 'clh1rev0act00000000000001';
    const waAct2 = 'clh1rev0act00000000000002';
    const callAct = 'clh1rev0act00000000000003';
    const otherWaAct = 'clh1rev0act00000000000004';

    const createdSessionIds: string[] = [];

    beforeEach(async () => {
      await insertTestLead({
        id: waLeadId,
        fullName: 'WhatsApp Review Lead',
        assignedToId: 'usr-cairo-broker-1',
      });
      await insertTestLead({
        id: noWaLeadId,
        fullName: 'No WhatsApp Lead',
        assignedToId: 'usr-cairo-broker-1',
      });
      await insertTestLead({
        id: otherLeadId,
        fullName: 'Other Lead',
        assignedToId: 'usr-cairo-broker-2',
      });

      const t1 = new Date('2026-11-30T10:00:00Z');
      const t2 = new Date('2026-11-30T10:05:00Z');
      const t3 = new Date('2026-11-30T10:02:00Z');

      await insertTestActivity({
        id: waAct1,
        leadId: waLeadId,
        userId: 'usr-cairo-broker-1',
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'Client: Need 3BR in New Cairo',
        occurredAt: t1,
      });
      await insertTestActivity({
        id: callAct,
        leadId: waLeadId,
        userId: 'usr-cairo-broker-1',
        type: 'CALL',
        direction: 'OUTBOUND',
        content: 'Called client',
        occurredAt: t3,
      });
      await insertTestActivity({
        id: waAct2,
        leadId: waLeadId,
        userId: 'usr-cairo-broker-1',
        type: 'WHATSAPP',
        direction: 'OUTBOUND',
        content: 'Broker: Here are 3 options',
        occurredAt: t2,
      });
      await insertTestActivity({
        id: otherWaAct,
        leadId: otherLeadId,
        userId: 'usr-cairo-broker-2',
        type: 'WHATSAPP',
        direction: 'INBOUND',
        content: 'Other lead msg',
        occurredAt: t1,
      });
    });

    afterEach(async () => {
      await ownerPool.query(
        `UPDATE users SET "isActive" = true WHERE id = 'usr-cairo-broker-1'`,
      );
      await ownerPool.query(
        `DELETE FROM notifications WHERE type IN ('COACHING_SESSION', 'ONE_ON_ONE_PLANNED')`,
      );
      await ownerPool.query(`DELETE FROM coaching_review_comments`);
      await ownerPool.query(`DELETE FROM coaching_reviews`);
      if (createdSessionIds.length > 0) {
        await ownerPool.query(
          `DELETE FROM coaching_sessions WHERE id = ANY($1::text[])`,
          [createdSessionIds.splice(0, createdSessionIds.length)],
        );
      }
      await ownerPool.query(
        `DELETE FROM coaching_sessions WHERE "teamLeaderId" = 'usr-cairo-leader' AND id != 'clh1cairocoach00000000001'`,
      );
      await ownerPool.query(`DELETE FROM one_on_one_agenda_items`);
      await ownerPool.query(`DELETE FROM one_on_ones`);
      await ownerPool.query(`DELETE FROM activities WHERE id = ANY($1::text[])`, [
        [waAct1, waAct2, callAct, otherWaAct],
      ]);
      await ownerPool.query(`DELETE FROM leads WHERE id = ANY($1::text[])`, [
        [waLeadId, noWaLeadId, otherLeadId],
      ]);
    });

    it('hides chat messages written after the review opened once the lead has left the team', async () => {
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/team/coaching/reviews')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ leadId: waLeadId, reason: 'OTHER' })
        .expect(201);
      const reviewId = createRes.body.id as string;

      const laterAct = 'clh1rev0act00000000000009';
      try {
        await insertTestActivity({
          id: laterAct,
          leadId: waLeadId,
          userId: 'usr-cairo-broker-1',
          type: 'WHATSAPP',
          direction: 'INBOUND',
          content: 'Written after the review opened',
          occurredAt: new Date(Date.now() + 60_000),
        });

        const inTeam = await request(app.getHttpServer())
          .get(`/api/v1/team/coaching/reviews/${reviewId}`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(200);
        expect(inTeam.body.messages.map((m: { id: string }) => m.id)).toContain(
          laterAct,
        );

        // Lead moves outside the team (the sales manager is not a team member)
        await ownerPool.query(
          `UPDATE leads SET "assignedToId" = 'usr-cairo-sales-mgr' WHERE id = $1`,
          [waLeadId],
        );
        const leftTeam = await request(app.getHttpServer())
          .get(`/api/v1/team/coaching/reviews/${reviewId}`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(200);
        const ids = leftTeam.body.messages.map((m: { id: string }) => m.id);
        expect(ids).not.toContain(laterAct);
        expect(ids).toEqual([waAct1, waAct2]);
      } finally {
        await ownerPool.query(`DELETE FROM activities WHERE id = $1`, [
          laterAct,
        ]);
      }
    });

    it('creates review (201), rejects duplicate TO_REVIEW (409) & no-WhatsApp lead (400), returns detail with WHATSAPP oldest first + comments, and rejects wrong-lead / post-REVIEWED comments', async () => {
      // Lead without WhatsApp activity -> 400
      await request(app.getHttpServer())
        .post('/api/v1/team/coaching/reviews')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ leadId: noWaLeadId, reason: 'SLOW_FIRST_REPLY' })
        .expect(400);

      // Create review -> 201
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/team/coaching/reviews')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ leadId: waLeadId, reason: 'SLOW_FIRST_REPLY' })
        .expect(201);

      const reviewId = createRes.body.id as string;
      expect(createRes.body.status).toBe('TO_REVIEW');
      expect(createRes.body.reason).toBe('SLOW_FIRST_REPLY');
      expect(createRes.body.feedback).toBeNull();
      expect(Object.keys(createRes.body)).not.toContain('brokerageId');

      // Second TO_REVIEW for same lead -> 409
      await request(app.getHttpServer())
        .post('/api/v1/team/coaching/reviews')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ leadId: waLeadId, reason: 'OTHER' })
        .expect(409);

      // Comment on activity of another lead -> 404
      await request(app.getHttpServer())
        .post(`/api/v1/team/coaching/reviews/${reviewId}/comments`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ afterActivityId: otherWaAct, text: 'Wrong lead' })
        .expect(404);

      // Comment on non-WhatsApp activity -> 400
      await request(app.getHttpServer())
        .post(`/api/v1/team/coaching/reviews/${reviewId}/comments`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ afterActivityId: callAct, text: 'Not WhatsApp' })
        .expect(400);

      // Valid comment
      const commentRes = await request(app.getHttpServer())
        .post(`/api/v1/team/coaching/reviews/${reviewId}/comments`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          afterActivityId: waAct1,
          text: 'Acknowledge budget earlier\nin the reply.',
        })
        .expect(201);
      expect(commentRes.body.afterActivityId).toBe(waAct1);

      // List reviews ?status=TO_REVIEW
      const listRes = await request(app.getHttpServer())
        .get('/api/v1/team/coaching/reviews?status=TO_REVIEW')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      expect(listRes.body).toHaveLength(1);
      expect(listRes.body[0].id).toBe(reviewId);
      expect(listRes.body[0].commentCount).toBe(1);

      // Detail lists WHATSAPP activities oldest first (waAct1 then waAct2), excludes CALL
      const detailRes = await request(app.getHttpServer())
        .get(`/api/v1/team/coaching/reviews/${reviewId}`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      expect(detailRes.body.messages.map((m: any) => m.id)).toEqual([
        waAct1,
        waAct2,
      ]);
      expect(detailRes.body.comments).toHaveLength(1);

      // Draft feedback keeps TO_REVIEW
      const draftRes = await request(app.getHttpServer())
        .put(`/api/v1/team/coaching/reviews/${reviewId}/feedback`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          rating: 'WORK_ON',
          message: 'Draft note',
          addToOneOnOne: false,
          send: false,
        })
        .expect(200);
      expect(draftRes.body.status).toBe('TO_REVIEW');
      expect(draftRes.body.feedback).toMatchObject({
        rating: 'WORK_ON',
        message: 'Draft note',
        addToOneOnOne: false,
      });

      // Other leader / cross-tenant -> 404; broker -> 403
      await request(app.getHttpServer())
        .get(`/api/v1/team/coaching/reviews/${reviewId}`)
        .set('Authorization', `Bearer ${alexLeaderToken}`)
        .expect(404);
      await request(app.getHttpServer())
        .get(`/api/v1/team/coaching/reviews/${reviewId}`)
        .set('Authorization', `Bearer ${noTeamLeaderToken}`)
        .expect(404);
      await request(app.getHttpServer())
        .get(`/api/v1/team/coaching/reviews/${reviewId}`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);

      // Send feedback -> REVIEWED
      const sendRes = await request(app.getHttpServer())
        .put(`/api/v1/team/coaching/reviews/${reviewId}/feedback`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          rating: 'WORK_ON',
          message: 'Reply within 15 minutes. Ask about payment plan.',
          addToOneOnOne: false,
          send: true,
        })
        .expect(200);
      expect(sendRes.body.status).toBe('REVIEWED');
      expect(sendRes.body.coachingSessionId).toEqual(expect.any(String));

      // Comment after REVIEWED -> 409
      await request(app.getHttpServer())
        .post(`/api/v1/team/coaching/reviews/${reviewId}/comments`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ afterActivityId: waAct2, text: 'Too late' })
        .expect(409);
    });

    it('send creates CoachingSession with mapped topic, notifies broker, appends first sentence to future 1:1, and serializes concurrent sends (one 200, one 409)', async () => {
      // Plan a future 1:1 for broker1
      const futureOneOnOne = new Date(
        Date.now() + 3 * 24 * 3600_000,
      ).toISOString();
      const oneOnOneRes = await request(app.getHttpServer())
        .put('/api/v1/team/members/usr-cairo-broker-1/one-on-one')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ scheduledAt: futureOneOnOne })
        .expect(200);

      const createRes = await request(app.getHttpServer())
        .post('/api/v1/team/coaching/reviews')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ leadId: waLeadId, reason: 'WON_EXAMPLE' })
        .expect(201);
      const reviewId = createRes.body.id as string;

      // Hold a row lock on the review while issuing two concurrent sends
      const lockClient = await ownerPool.connect();
      await lockClient.query('BEGIN');
      await lockClient.query(
        `SELECT id FROM coaching_reviews WHERE id = $1 FOR UPDATE`,
        [reviewId],
      );

      const payload = {
        rating: 'KEEP',
        message:
          'Great closing framing on payment terms.\nKeep anchoring value before price.',
        addToOneOnOne: true,
        send: true,
      };

      const racePending = Promise.all([
        request(app.getHttpServer())
          .put(`/api/v1/team/coaching/reviews/${reviewId}/feedback`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send(payload),
        request(app.getHttpServer())
          .put(`/api/v1/team/coaching/reviews/${reviewId}/feedback`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send(payload),
      ]);

      try {
        await waitForLockWaiters(ownerPool, 2);
      } finally {
        await lockClient.query('COMMIT');
        lockClient.release();
      }

      const [r1, r2] = await racePending;
      const sorted = [r1, r2].sort((a, b) => a.status - b.status);
      expect(sorted[0].status).toBe(200);
      expect(sorted[1].status).toBe(409);

      const sessionId = sorted[0].body.coachingSessionId as string;
      createdSessionIds.push(sessionId);

      // Verify exactly one CoachingSession with topic CLOSING and notes = message
      const sessionRows = await ownerPool.query(
        `SELECT id, topic, notes, "leadId", "brokerId" FROM coaching_sessions WHERE id = $1`,
        [sessionId],
      );
      expect(sessionRows.rows).toEqual([
        {
          id: sessionId,
          topic: 'CLOSING',
          notes: payload.message,
          leadId: waLeadId,
          brokerId: 'usr-cairo-broker-1',
        },
      ]);

      // Verify COACHING_SESSION notification sent to broker1
      const notifRows = await ownerPool.query(
        `SELECT type, "entityId" FROM notifications WHERE "userId" = 'usr-cairo-broker-1' AND type = 'COACHING_SESSION' AND "entityId" = $1`,
        [sessionId],
      );
      expect(notifRows.rows).toHaveLength(1);

      // Verify first sentence appended to the future 1:1 agenda
      const agendaRows = await ownerPool.query(
        `SELECT text FROM one_on_one_agenda_items WHERE "oneOnOneId" = $1`,
        [oneOnOneRes.body.id],
      );
      expect(agendaRows.rows).toEqual([
        { text: 'Great closing framing on payment terms' },
      ]);
    });

    it('sends feedback even when the future 1:1 agenda is full, without adding the line', async () => {
      const oneOnOneRes = await request(app.getHttpServer())
        .put('/api/v1/team/members/usr-cairo-broker-1/one-on-one')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          scheduledAt: new Date(Date.now() + 3 * 24 * 3600_000).toISOString(),
        })
        .expect(200);
      const oneOnOneId = oneOnOneRes.body.id as string;
      for (let i = 1; i <= 30; i += 1) {
        await request(app.getHttpServer())
          .post('/api/v1/team/members/usr-cairo-broker-1/one-on-one/agenda')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ text: `Item ${i}` })
          .expect(201);
      }

      const createRes = await request(app.getHttpServer())
        .post('/api/v1/team/coaching/reviews')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ leadId: waLeadId, reason: 'OTHER' })
        .expect(201);

      const sendRes = await request(app.getHttpServer())
        .put(`/api/v1/team/coaching/reviews/${createRes.body.id}/feedback`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          rating: 'WORK_ON',
          message: 'Reply faster. Aim for 15 minutes.',
          addToOneOnOne: true,
          send: true,
        })
        .expect(200);
      createdSessionIds.push(sendRes.body.coachingSessionId as string);
      expect(sendRes.body.status).toBe('REVIEWED');

      const agendaCount = await ownerPool.query(
        `SELECT count(*)::int AS n FROM one_on_one_agenda_items WHERE "oneOnOneId" = $1`,
        [oneOnOneId],
      );
      expect(agendaCount.rows[0].n).toBe(30);
    });

    it('creates session with leadId null if lead was reassigned before send; rejects deactivated broker with 409 and saves nothing', async () => {
      // 1. Deactivated broker before send -> 409 and nothing saved
      const rev1 = await request(app.getHttpServer())
        .post('/api/v1/team/coaching/reviews')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ leadId: waLeadId, reason: 'OTHER' })
        .expect(201);

      await ownerPool.query(
        `UPDATE users SET "isActive" = false WHERE id = 'usr-cairo-broker-1'`,
      );

      await request(app.getHttpServer())
        .put(`/api/v1/team/coaching/reviews/${rev1.body.id}/feedback`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          rating: 'WORK_ON',
          message: 'Should roll back',
          addToOneOnOne: false,
          send: true,
        })
        .expect(409);

      const unchangedRow = await ownerPool.query(
        `SELECT status, "feedbackSavedAt", "coachingSessionId" FROM coaching_reviews WHERE id = $1`,
        [rev1.body.id],
      );
      expect(unchangedRow.rows[0]).toEqual({
        status: 'TO_REVIEW',
        feedbackSavedAt: null,
        coachingSessionId: null,
      });

      // Re-activate broker1, reassign waLeadId to broker2, then send -> session has leadId = null
      await ownerPool.query(
        `UPDATE users SET "isActive" = true WHERE id = 'usr-cairo-broker-1'`,
      );
      await ownerPool.query(
        `UPDATE leads SET "assignedToId" = 'usr-cairo-broker-2' WHERE id = $1`,
        [waLeadId],
      );

      const sendRes = await request(app.getHttpServer())
        .put(`/api/v1/team/coaching/reviews/${rev1.body.id}/feedback`)
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          rating: 'KEEP',
          message: 'Good rapport even after reassign',
          addToOneOnOne: false,
          send: true,
        })
        .expect(200);

      expect(sendRes.body.status).toBe('REVIEWED');
      const sessionRows = await ownerPool.query(
        `SELECT topic, "leadId", "brokerId" FROM coaching_sessions WHERE id = $1`,
        [sendRes.body.coachingSessionId],
      );
      expect(sessionRows.rows[0]).toEqual({
        topic: 'OTHER',
        leadId: null,
        brokerId: 'usr-cairo-broker-1',
      });
    });
  });
});
