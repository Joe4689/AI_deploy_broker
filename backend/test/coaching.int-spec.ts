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
import { NotificationsService } from '../src/notifications/notifications.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/storage/storage.service';
import { FakeStorageService } from './fakes/fake-storage.service';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Coaching Sessions & Action Items (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let app: INestApplication;
  let ownerPool: Pool;
  let notificationsService: NotificationsService;
  let prismaService: PrismaService;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');
  const seedPassword = crypto.randomBytes(16).toString('hex');

  let cairoLeaderToken: string;
  let cairoBroker1Token: string;
  let cairoBroker2Token: string;
  let alexLeaderToken: string;

  const createdSessionIds: string[] = [];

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

    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-coaching-int-'));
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

    notificationsService = app.get(NotificationsService);
    prismaService = app.get(PrismaService);

    cairoLeaderToken = await loginUser('leader.cairo@brokeriq.com');
    cairoBroker1Token = await loginUser('broker1.cairo@brokeriq.com');
    cairoBroker2Token = await loginUser('broker2.cairo@brokeriq.com');
    alexLeaderToken = await loginUser('leader.alex@brokeriq.com');
  }, 120000);

  afterEach(async () => {
    if (createdSessionIds.length > 0) {
      const ids = createdSessionIds.splice(0, createdSessionIds.length);
      const itemRes = await ownerPool.query<{ id: string }>(
        `SELECT id FROM coaching_action_items WHERE "sessionId" = ANY($1::text[])`,
        [ids],
      );
      const itemIds = itemRes.rows.map((r) => r.id);
      const allEntityIds = [...ids, ...itemIds];
      if (allEntityIds.length > 0) {
        await ownerPool.query(
          `DELETE FROM notifications WHERE "entityId" = ANY($1::text[])`,
          [allEntityIds],
        );
      }
      await ownerPool.query(
        `DELETE FROM coaching_sessions WHERE id = ANY($1::text[])`,
        [ids],
      );
    }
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

  it('includes seeded Cairo coaching session with 2 OPEN items ordered by dueAt asc', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/me/coaching')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(200);

    expect(res.body.total).toBe(1);
    expect(res.body.items).toHaveLength(1);
    const seeded = res.body.items[0];
    expect(seeded.id).toBe('clh1cairocoach00000000001');
    expect(seeded.topic).toBe('FOLLOW_UP_DISCIPLINE');
    expect(seeded.actionItems).toHaveLength(2);
    expect(seeded.actionItems.every((i: any) => i.status === 'OPEN')).toBe(
      true,
    );
    expect(new Date(seeded.actionItems[0].dueAt).getTime()).toBeLessThan(
      new Date(seeded.actionItems[1].dueAt).getTime(),
    );
  });

  it('TL creates session with items -> broker1 receives notification and sees it in /me/coaching; broker2 cannot access it', async () => {
    const dueLater = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
    const dueSooner = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/team/members/usr-cairo-broker-1/coaching')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({
        topic: 'CALL_HANDLING',
        notes: 'Great rapport; qualify budget earlier.',
        leadId: 'clh1cairo0001000000000001',
        actionItems: [
          { title: 'Shadow senior call', dueAt: dueLater },
          { title: 'Review budget script', dueAt: dueSooner },
        ],
      })
      .expect(201);

    const sessionId = createRes.body.id as string;
    createdSessionIds.push(sessionId);

    expect(createRes.body.topic).toBe('CALL_HANDLING');
    expect(createRes.body.lead).toEqual({
      id: 'clh1cairo0001000000000001',
      fullName: 'Ahmed Zaki',
    });
    expect(createRes.body.teamLeader).toEqual({
      id: 'usr-cairo-leader',
      fullName: 'Tarek Nabil',
    });
    expect(createRes.body.broker).toEqual({
      id: 'usr-cairo-broker-1',
      fullName: 'Amr Hassan',
    });
    expect(createRes.body.acknowledgedAt).toBeNull();
    expect(Object.keys(createRes.body)).not.toContain('brokerageId');
    expect(createRes.body.actionItems).toHaveLength(2);
    // Ordered dueAt asc
    expect(createRes.body.actionItems[0].title).toBe('Review budget script');
    expect(createRes.body.actionItems[1].title).toBe('Shadow senior call');

    // Notification created for broker1
    const notifRes = await ownerPool.query(
      `SELECT * FROM notifications WHERE "userId" = 'usr-cairo-broker-1' AND "entityId" = $1 AND type = 'COACHING_SESSION'`,
      [sessionId],
    );
    expect(notifRes.rows).toHaveLength(1);
    expect(notifRes.rows[0].dedupeKey).toBe(`coaching:${sessionId}`);

    // Broker1 sees it newest first in GET /me/coaching
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/me/coaching')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(200);
    expect(meRes.body.items[0].id).toBe(sessionId);

    // Broker2 cannot see it (empty list, acknowledge -> 404, done -> 404)
    const broker2List = await request(app.getHttpServer())
      .get('/api/v1/me/coaching')
      .set('Authorization', `Bearer ${cairoBroker2Token}`)
      .expect(200);
    expect(broker2List.body.items).toEqual([]);
    expect(broker2List.body.total).toBe(0);

    await request(app.getHttpServer())
      .post(`/api/v1/me/coaching/${sessionId}/acknowledge`)
      .set('Authorization', `Bearer ${cairoBroker2Token}`)
      .expect(404);

    const itemId = createRes.body.actionItems[0].id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/me/coaching/action-items/${itemId}/done`)
      .set('Authorization', `Bearer ${cairoBroker2Token}`)
      .expect(404);
  });

  it('rejects TL coaching self (404), other team/tenant broker (404), unreadable leadId (404), past dueAt (400), and BROKER role (403)', async () => {
    const futureDue = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const pastDue = new Date(Date.now() - 60 * 1000).toISOString();

    // TL coaching self -> 404
    await request(app.getHttpServer())
      .post('/api/v1/team/members/usr-cairo-leader/coaching')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({ topic: 'OTHER', notes: 'Self coaching' })
      .expect(404);

    // Broker of another brokerage/team -> 404
    await request(app.getHttpServer())
      .post('/api/v1/team/members/usr-alex-broker-1/coaching')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({ topic: 'OTHER', notes: 'Cross tenant' })
      .expect(404);

    // Non-team Cairo user (Sales Manager has no teamId in Cairo team) -> 404
    await request(app.getHttpServer())
      .post('/api/v1/team/members/usr-cairo-sales-mgr/coaching')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({ topic: 'OTHER', notes: 'Not in team' })
      .expect(404);

    // Unreadable leadId (Alex lead) -> 404
    await request(app.getHttpServer())
      .post('/api/v1/team/members/usr-cairo-broker-1/coaching')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({
        topic: 'OTHER',
        notes: 'Unreadable lead',
        leadId: 'clh1alex00001000000000001',
      })
      .expect(404);

    // Teammate's lead (readable by the TL, owned by broker2) -> 404 for broker1's session
    await request(app.getHttpServer())
      .post('/api/v1/team/members/usr-cairo-broker-1/coaching')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({
        topic: 'OTHER',
        notes: 'Teammate lead',
        leadId: 'clh1cairo0001000000000007',
      })
      .expect(404);

    // Past dueAt -> 400
    await request(app.getHttpServer())
      .post('/api/v1/team/members/usr-cairo-broker-1/coaching')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({
        topic: 'CLOSING',
        notes: 'Past due item',
        actionItems: [{ title: 'Do yesterday', dueAt: pastDue }],
      })
      .expect(400);

    // Broker calling TL route -> 403
    await request(app.getHttpServer())
      .post('/api/v1/team/members/usr-cairo-broker-2/coaching')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .send({
        topic: 'OTHER',
        notes: 'Forbidden for broker',
        actionItems: [{ title: 'Item', dueAt: futureDue }],
      })
      .expect(403);
  });

  it('handles acknowledge idempotency, done + TL notification + 409 on repeat, cancel + 409 after done, cancel by another TL -> 404, and openItemsOnly filter', async () => {
    const due1 = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const due2 = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/team/members/usr-cairo-broker-1/coaching')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({
        topic: 'NEGOTIATION',
        notes: 'Handle price objections calmly',
        actionItems: [
          { title: 'Item one', dueAt: due1 },
          { title: 'Item two', dueAt: due2 },
        ],
      })
      .expect(201);

    const sessionId = createRes.body.id as string;
    createdSessionIds.push(sessionId);
    const [item1, item2] = createRes.body.actionItems;

    // Acknowledge twice -> returns exact same acknowledgedAt
    const ack1 = await request(app.getHttpServer())
      .post(`/api/v1/me/coaching/${sessionId}/acknowledge`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(200);
    expect(ack1.body.acknowledgedAt).not.toBeNull();

    const ack2 = await request(app.getHttpServer())
      .post(`/api/v1/me/coaching/${sessionId}/acknowledge`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(200);
    expect(ack2.body.acknowledgedAt).toBe(ack1.body.acknowledgedAt);

    // Broker marks item1 DONE -> 200 and notifies authoring TL
    const doneRes = await request(app.getHttpServer())
      .post(`/api/v1/me/coaching/action-items/${item1.id}/done`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(200);
    expect(doneRes.body.status).toBe('DONE');
    expect(doneRes.body.completedAt).not.toBeNull();

    const doneNotif = await ownerPool.query(
      `SELECT * FROM notifications WHERE "userId" = 'usr-cairo-leader' AND "entityId" = $1 AND type = 'COACHING_ITEM_DONE'`,
      [item1.id],
    );
    expect(doneNotif.rows).toHaveLength(1);
    expect(doneNotif.rows[0].dedupeKey).toBe(`coaching-done:${item1.id}`);

    // Second done on item1 -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/me/coaching/action-items/${item1.id}/done`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(409);

    // Cancel after done -> 409
    await request(app.getHttpServer())
      .patch(`/api/v1/team/coaching/action-items/${item1.id}/cancel`)
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .expect(409);

    // Cancel by another TL -> 404
    await request(app.getHttpServer())
      .patch(`/api/v1/team/coaching/action-items/${item2.id}/cancel`)
      .set('Authorization', `Bearer ${alexLeaderToken}`)
      .expect(404);

    // Cancel item2 by authoring TL -> 200
    const cancelRes = await request(app.getHttpServer())
      .patch(`/api/v1/team/coaching/action-items/${item2.id}/cancel`)
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .expect(200);
    expect(cancelRes.body.status).toBe('CANCELLED');

    // Done after cancel -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/me/coaching/action-items/${item2.id}/done`)
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(409);

    // openItemsOnly=true excludes this session (no OPEN items left) while keeping seeded session
    const openOnlyRes = await request(app.getHttpServer())
      .get('/api/v1/me/coaching?openItemsOnly=true')
      .set('Authorization', `Bearer ${cairoBroker1Token}`)
      .expect(200);
    const openSessionIds = openOnlyRes.body.items.map((s: any) => s.id);
    expect(openSessionIds).not.toContain(sessionId);
    expect(openSessionIds).toContain('clh1cairocoach00000000001');
  });

  it('preserves authoring TL read access after broker moves to another Cairo team; new TL list is empty', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/team/members/usr-cairo-broker-1/coaching')
      .set('Authorization', `Bearer ${cairoLeaderToken}`)
      .send({
        topic: 'CRM_USAGE',
        notes: 'Keep CRM fields updated before moving teams',
      })
      .expect(201);

    const sessionId = createRes.body.id as string;
    createdSessionIds.push(sessionId);

    const secondLeaderId = 'usr-cairo-leader-2-test';
    const secondTeamId = 'team-cairo-second-test';
    const secondLeaderEmail = 'leader2.cairo.test@brokeriq.com';
    const passwordHash = await bcrypt.hash(seedPassword, 10);

    await ownerPool.query(
      `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "brokerageId", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, 'Second Cairo TL', 'TEAM_LEADER', 'SENIOR', true, 'brk-cairo-prime-1', NOW(), NOW())`,
      [secondLeaderId, secondLeaderEmail, passwordHash],
    );
    await ownerPool.query(
      `INSERT INTO teams (id, name, "brokerageId", "leaderId", "createdAt", "updatedAt")
       VALUES ($1, 'Cairo Second Team', 'brk-cairo-prime-1', $2, NOW(), NOW())`,
      [secondTeamId, secondLeaderId],
    );

    try {
      // Move broker1 to the second Cairo team
      await ownerPool.query(
        `UPDATE users SET "teamId" = $1 WHERE id = 'usr-cairo-broker-1'`,
        [secondTeamId],
      );

      const secondLeaderToken = await loginUser(secondLeaderEmail);

      // Old TL still sees the session they authored
      const oldTlList = await request(app.getHttpServer())
        .get('/api/v1/team/members/usr-cairo-broker-1/coaching')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      expect(oldTlList.body.items.map((s: any) => s.id)).toContain(sessionId);

      // New TL's list for broker1 is empty
      const newTlList = await request(app.getHttpServer())
        .get('/api/v1/team/members/usr-cairo-broker-1/coaching')
        .set('Authorization', `Bearer ${secondLeaderToken}`)
        .expect(200);
      expect(newTlList.body.items).toEqual([]);
      expect(newTlList.body.total).toBe(0);
    } finally {
      await ownerPool.query(
        `UPDATE users SET "teamId" = 'team-cairo-prime' WHERE id = 'usr-cairo-broker-1'`,
      );
      await ownerPool.query(`DELETE FROM teams WHERE id = $1`, [secondTeamId]);
      await ownerPool.query(`DELETE FROM users WHERE id = $1`, [
        secondLeaderId,
      ]);
    }
  });

  it('reminder job creates exactly one COACHING_ITEM_DUE per due OPEN item in [now - 24h, now + 24h] across two runs', async () => {
    const fixedNow = new Date('2026-10-24T12:00:00.000Z');
    const dueSoon = new Date(fixedNow.getTime() + 12 * 3600 * 1000);
    const overdueWithin24h = new Date(fixedNow.getTime() - 12 * 3600 * 1000);
    const dueTooFar = new Date(fixedNow.getTime() + 48 * 3600 * 1000);
    const doneInWindow = new Date(fixedNow.getTime() + 2 * 3600 * 1000);

    const sessionId = 'clh1cairocoachremtest0001';
    const itemDueSoonId = 'clh1cairocoachitemrem0001';
    const itemOverdueId = 'clh1cairocoachitemrem0002';
    const itemFarId = 'clh1cairocoachitemrem0003';
    const itemDoneId = 'clh1cairocoachitemrem0004';
    createdSessionIds.push(sessionId);

    await ownerPool.query(
      `INSERT INTO coaching_sessions (id, "brokerageId", "teamLeaderId", "brokerId", topic, notes)
       VALUES ($1, 'brk-cairo-prime-1', 'usr-cairo-leader', 'usr-cairo-broker-1', 'PROPERTY_KNOWLEDGE', 'Reminder window test')`,
      [sessionId],
    );

    await ownerPool.query(
      `INSERT INTO coaching_action_items (id, "brokerageId", "sessionId", "brokerId", title, "dueAt", status, "updatedAt")
       VALUES
         ($1, 'brk-cairo-prime-1', $5, 'usr-cairo-broker-1', 'Due soon', $6, 'OPEN', NOW()),
         ($2, 'brk-cairo-prime-1', $5, 'usr-cairo-broker-1', 'Overdue in window', $7, 'OPEN', NOW()),
         ($3, 'brk-cairo-prime-1', $5, 'usr-cairo-broker-1', 'Due too far', $8, 'OPEN', NOW()),
         ($4, 'brk-cairo-prime-1', $5, 'usr-cairo-broker-1', 'Already done', $9, 'DONE', NOW())`,
      [
        itemDueSoonId,
        itemOverdueId,
        itemFarId,
        itemDoneId,
        sessionId,
        dueSoon.toISOString(),
        overdueWithin24h.toISOString(),
        dueTooFar.toISOString(),
        doneInWindow.toISOString(),
      ],
    );

    // Run twice to assert idempotency
    await notificationsService.generateDueReminders(fixedNow);
    await notificationsService.generateDueReminders(fixedNow);

    const dueSoonNotifs = await ownerPool.query(
      `SELECT * FROM notifications WHERE "entityId" = $1 AND type = 'COACHING_ITEM_DUE'`,
      [itemDueSoonId],
    );
    expect(dueSoonNotifs.rows).toHaveLength(1);
    expect(dueSoonNotifs.rows[0].userId).toBe('usr-cairo-broker-1');
    expect(dueSoonNotifs.rows[0].dedupeKey).toBe(
      `coaching-due:${itemDueSoonId}`,
    );

    const overdueNotifs = await ownerPool.query(
      `SELECT * FROM notifications WHERE "entityId" = $1 AND type = 'COACHING_ITEM_DUE'`,
      [itemOverdueId],
    );
    expect(overdueNotifs.rows).toHaveLength(1);
    expect(overdueNotifs.rows[0].dedupeKey).toBe(
      `coaching-due:${itemOverdueId}`,
    );

    const excludedNotifs = await ownerPool.query(
      `SELECT * FROM notifications WHERE "entityId" = ANY($1::text[]) AND type = 'COACHING_ITEM_DUE'`,
      [[itemFarId, itemDoneId]],
    );
    expect(excludedNotifs.rows).toHaveLength(0);
  });

  it('reminder job reaches every due item even past 1000 eligible ones', async () => {
    const fixedNow = new Date('2026-10-25T12:00:00.000Z');
    const sessionId = 'clh1cairocoachremtest0002';
    const lastDueId = 'clh1cairocoachitempage9999';
    createdSessionIds.push(sessionId);

    await ownerPool.query(
      `INSERT INTO coaching_sessions (id, "brokerageId", "teamLeaderId", "brokerId", topic, notes)
       VALUES ($1, 'brk-cairo-prime-1', 'usr-cairo-leader', 'usr-cairo-broker-1', 'CRM_USAGE', 'Paging test')`,
      [sessionId],
    );
    // 1000 items due earlier in the window, then the one that a single 1000-row page would miss
    await ownerPool.query(
      `INSERT INTO coaching_action_items (id, "brokerageId", "sessionId", "brokerId", title, "dueAt", status, "updatedAt")
       SELECT 'clh1cairocoachitempage' || lpad(g::text, 4, '0'), 'brk-cairo-prime-1', $1, 'usr-cairo-broker-1',
              'Bulk item', ($2::timestamptz AT TIME ZONE 'UTC') - interval '20 hours', 'OPEN', NOW()
       FROM generate_series(1, 1000) g`,
      [sessionId, fixedNow.toISOString()],
    );
    await ownerPool.query(
      `INSERT INTO coaching_action_items (id, "brokerageId", "sessionId", "brokerId", title, "dueAt", status, "updatedAt")
       VALUES ($1, 'brk-cairo-prime-1', $2, 'usr-cairo-broker-1', 'Last due', ($3::timestamptz AT TIME ZONE 'UTC') + interval '23 hours', 'OPEN', NOW())`,
      [lastDueId, sessionId, fixedNow.toISOString()],
    );

    await notificationsService.generateDueReminders(fixedNow);

    const { rows } = await ownerPool.query(
      `SELECT count(*)::int AS n FROM notifications WHERE type = 'COACHING_ITEM_DUE' AND "entityId" LIKE 'clh1cairocoachitempage%'`,
    );
    expect(rows[0].n).toBe(1001);
  });

  it('enforces RLS: Alex tenant client and Alex TL read 0 Cairo coaching rows', async () => {
    const alexClient = prismaService.withTenant('brk-alex-estates-1');
    const alexSessions = await alexClient.coachingSession.findMany();
    const alexItems = await alexClient.coachingActionItem.findMany();
    expect(alexSessions).toHaveLength(0);
    expect(alexItems).toHaveLength(0);

    // Alex TL querying Cairo broker -> empty list
    const alexTlList = await request(app.getHttpServer())
      .get('/api/v1/team/members/usr-cairo-broker-1/coaching')
      .set('Authorization', `Bearer ${alexLeaderToken}`)
      .expect(200);
    expect(alexTlList.body).toEqual({
      items: [],
      page: 1,
      limit: 20,
      total: 0,
    });

    // Alex TL cancelling seeded Cairo item -> 404
    await request(app.getHttpServer())
      .patch(
        '/api/v1/team/coaching/action-items/clh1cairocoachitem0000001/cancel',
      )
      .set('Authorization', `Bearer ${alexLeaderToken}`)
      .expect(404);
  });
});
