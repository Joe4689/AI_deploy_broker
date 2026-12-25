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
import { NotificationsService } from '../src/notifications/notifications.service';
import { StorageService } from '../src/storage/storage.service';
import { FakeStorageService } from './fakes/fake-storage.service';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Notifications & Reminder Scheduler (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let app: INestApplication;
  let ownerPool: Pool;
  let notificationsService: NotificationsService;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');
  const seedPassword = crypto.randomBytes(16).toString('hex');

  let cairoBroker1Token: string;
  let cairoBroker2Token: string;
  let alexBroker1Token: string;

  const fixedNow = new Date('2026-10-24T12:00:00.000Z');

  beforeAll(async () => {
    // 1. Free port
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    port = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    // 2. Boot embedded Postgres
    dbDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'brokeriq-notifications-int-'),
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
    process.env.NOTIFICATIONS_SCHEDULER_ENABLED = 'false';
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
        NOTIFICATIONS_SCHEDULER_ENABLED: 'false',
      },
      stdio: 'ignore',
    });

    // 8. Boot Nest app with overridden test config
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

  describe('Reminder Generation & Idempotency', () => {
    const testFollowUpId = 'clh1cairofu_test_due_000001';
    const testVisitId = 'clh1cairosv_test_due_000001';

    beforeAll(async () => {
      // Create a PENDING follow-up for Cairo Broker 1 due at now + 10 min
      const dueAt = new Date(fixedNow.getTime() + 10 * 60 * 1000);
      await ownerPool.query(
        `INSERT INTO follow_ups ("id", "brokerageId", "leadId", "userId", "type", "dueAt", "status", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', 'clh1cairo0001000000000001', 'usr-cairo-broker-1', 'CALL', $2, 'PENDING', NOW())
         ON CONFLICT ("id") DO NOTHING`,
        [testFollowUpId, dueAt.toISOString()],
      );

      // Create a SCHEDULED site visit for Cairo Broker 1 scheduled at now + 30 min
      const scheduledAt = new Date(fixedNow.getTime() + 30 * 60 * 1000);
      await ownerPool.query(
        `INSERT INTO site_visits ("id", "brokerageId", "leadId", "projectId", "userId", "scheduledAt", "status", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', 'clh1cairo0001000000000001', 'clh1cairoproj000000000001', 'usr-cairo-broker-1', $2, 'SCHEDULED', NOW())
         ON CONFLICT ("id") DO NOTHING`,
        [testVisitId, scheduledAt.toISOString()],
      );
    });

    it('creates exactly the expected FOLLOW_UP_DUE and SITE_VISIT_UPCOMING rows with fixed now', async () => {
      await notificationsService.generateDueReminders(fixedNow);

      const fuRes = await ownerPool.query(
        `SELECT * FROM notifications WHERE "entityId" = $1 AND "type" = 'FOLLOW_UP_DUE'`,
        [testFollowUpId],
      );
      expect(fuRes.rows).toHaveLength(1);
      const fuNotif = fuRes.rows[0];
      expect(fuNotif.userId).toBe('usr-cairo-broker-1');
      expect(fuNotif.title).toBe('Follow-up due');
      expect(fuNotif.body).toContain('CALL with Ahmed Zaki at');
      expect(fuNotif.dedupeKey).toBe(
        `FOLLOW_UP_DUE:${testFollowUpId}:${new Date(fixedNow.getTime() + 10 * 60 * 1000).toISOString()}`,
      );

      const svRes = await ownerPool.query(
        `SELECT * FROM notifications WHERE "entityId" = $1 AND "type" = 'SITE_VISIT_UPCOMING'`,
        [testVisitId],
      );
      expect(svRes.rows).toHaveLength(1);
      const svNotif = svRes.rows[0];
      expect(svNotif.userId).toBe('usr-cairo-broker-1');
      expect(svNotif.title).toBe('Upcoming site visit');
      expect(svNotif.body).toContain('Palm Hills New Cairo at');
      expect(svNotif.dedupeKey).toBe(
        `SITE_VISIT_UPCOMING:${testVisitId}:${new Date(fixedNow.getTime() + 30 * 60 * 1000).toISOString()}`,
      );
    });

    it('running generateDueReminders twice produces no duplicate notifications', async () => {
      await notificationsService.generateDueReminders(fixedNow);

      const fuRes = await ownerPool.query(
        `SELECT * FROM notifications WHERE "entityId" = $1 AND "type" = 'FOLLOW_UP_DUE'`,
        [testFollowUpId],
      );
      expect(fuRes.rows).toHaveLength(1);

      const svRes = await ownerPool.query(
        `SELECT * FROM notifications WHERE "entityId" = $1 AND "type" = 'SITE_VISIT_UPCOMING'`,
        [testVisitId],
      );
      expect(svRes.rows).toHaveLength(1);
    });

    it('running generateDueReminders concurrently (Promise.all) produces no duplicates and no errors', async () => {
      await expect(
        Promise.all([
          notificationsService.generateDueReminders(fixedNow),
          notificationsService.generateDueReminders(fixedNow),
          notificationsService.generateDueReminders(fixedNow),
        ]),
      ).resolves.not.toThrow();

      const fuRes = await ownerPool.query(
        `SELECT * FROM notifications WHERE "entityId" = $1 AND "type" = 'FOLLOW_UP_DUE'`,
        [testFollowUpId],
      );
      expect(fuRes.rows).toHaveLength(1);
    });

    it('generates a new reminder when a follow-up is rescheduled', async () => {
      // Reschedule follow-up to now + 5 min
      const newDueAt = new Date(fixedNow.getTime() + 5 * 60 * 1000);
      await ownerPool.query(
        `UPDATE follow_ups SET "dueAt" = $1, "updatedAt" = NOW() WHERE "id" = $2`,
        [newDueAt.toISOString(), testFollowUpId],
      );

      await notificationsService.generateDueReminders(fixedNow);

      const fuRes = await ownerPool.query(
        `SELECT * FROM notifications WHERE "entityId" = $1 AND "type" = 'FOLLOW_UP_DUE' ORDER BY "createdAt" ASC`,
        [testFollowUpId],
      );
      // Both the original reminder and the rescheduled reminder exist
      expect(fuRes.rows).toHaveLength(2);
      expect(fuRes.rows[1].dedupeKey).toBe(
        `FOLLOW_UP_DUE:${testFollowUpId}:${newDueAt.toISOString()}`,
      );
    });

    it('does NOT generate a reminder if the lead has been reassigned to someone else', async () => {
      // Follow-up owned by Broker 1 on Lead 7 (assigned to Broker 2)
      const reassignedFollowUpId = 'clh1cairofu_test_reassigned_001';
      const dueAt = new Date(fixedNow.getTime() + 12 * 60 * 1000);
      await ownerPool.query(
        `INSERT INTO follow_ups ("id", "brokerageId", "leadId", "userId", "type", "dueAt", "status", "updatedAt")
         VALUES ($1, 'brk-cairo-prime-1', 'clh1cairo0001000000000007', 'usr-cairo-broker-1', 'CALL', $2, 'PENDING', NOW())
         ON CONFLICT ("id") DO NOTHING`,
        [reassignedFollowUpId, dueAt.toISOString()],
      );

      await notificationsService.generateDueReminders(fixedNow);

      const fuRes = await ownerPool.query(
        `SELECT * FROM notifications WHERE "entityId" = $1`,
        [reassignedFollowUpId],
      );
      expect(fuRes.rows).toHaveLength(0);
    });
  });

  describe('Tenant Isolation & Endpoints', () => {
    it('isolates notifications by brokerage: Alex broker cannot see Cairo notifications', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/notifications/my')
        .set('Authorization', `Bearer ${alexBroker1Token}`)
        .expect(200);

      expect(Array.isArray(res.body.items)).toBe(true);
      // Cairo notifications must never appear
      for (const item of res.body.items) {
        expect(item.id).not.toContain('cnotifcairo');
      }
    });

    it('paginates feed via cursor with no gaps and no duplicates', async () => {
      // Fetch page 1 (limit: 2)
      const page1Res = await request(app.getHttpServer())
        .get('/api/v1/notifications/my?limit=2')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(page1Res.body.items).toHaveLength(2);
      expect(page1Res.body.nextCursor).toBeDefined();
      expect(typeof page1Res.body.nextCursor).toBe('string');

      const page1Ids = page1Res.body.items.map((i: any) => i.id);

      // Fetch page 2 using nextCursor
      const page2Res = await request(app.getHttpServer())
        .get(
          `/api/v1/notifications/my?limit=2&cursor=${encodeURIComponent(page1Res.body.nextCursor)}`,
        )
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(page2Res.body.items.length).toBeGreaterThan(0);
      const page2Ids = page2Res.body.items.map((i: any) => i.id);

      // No intersection between page 1 and page 2
      for (const id of page2Ids) {
        expect(page1Ids).not.toContain(id);
      }
    });

    it('supports unreadOnly filter', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/notifications/my?unreadOnly=true')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(res.body.items.length).toBeGreaterThan(0);
      for (const item of res.body.items) {
        expect(item.readAt).toBeNull();
      }
    });

    it('returns caller unread count accurately via GET /notifications/my/unread-count', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/notifications/my/unread-count')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(typeof res.body.count).toBe('number');
      expect(res.body.count).toBeGreaterThan(0);
    });

    it('marks a single notification as read and is idempotent', async () => {
      // Get an unread notification for Broker 1
      const listRes = await request(app.getHttpServer())
        .get('/api/v1/notifications/my?unreadOnly=true&limit=1')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      const targetId = listRes.body.items[0].id;

      // Mark as read first time
      const read1 = await request(app.getHttpServer())
        .post(`/api/v1/notifications/${targetId}/read`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(read1.body.id).toBe(targetId);
      expect(read1.body.readAt).not.toBeNull();
      const firstReadAt = read1.body.readAt;

      // Mark as read second time (idempotency: readAt must not change)
      const read2 = await request(app.getHttpServer())
        .post(`/api/v1/notifications/${targetId}/read`)
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(read2.body.readAt).toBe(firstReadAt);
    });

    it('returns 404 when attempting to mark another broker notification as read', async () => {
      // Find a notification owned by Broker 1
      const listRes = await request(app.getHttpServer())
        .get('/api/v1/notifications/my?limit=1')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      const broker1NotifId = listRes.body.items[0].id;

      // Broker 2 tries to read Broker 1's notification
      await request(app.getHttpServer())
        .post(`/api/v1/notifications/${broker1NotifId}/read`)
        .set('Authorization', `Bearer ${cairoBroker2Token}`)
        .expect(404);
    });

    it('marks all caller unread notifications as read via POST /notifications/read-all', async () => {
      const readAllRes = await request(app.getHttpServer())
        .post('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(readAllRes.body.updated).toBeGreaterThanOrEqual(1);

      // Verify unread count is now 0 for Broker 1
      const countRes = await request(app.getHttpServer())
        .get('/api/v1/notifications/my/unread-count')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(200);

      expect(countRes.body.count).toBe(0);
    });
  });

  describe('purgeOld (> 90 days retention)', () => {
    it('deletes only notifications older than 90 days', async () => {
      const oldDate = new Date(fixedNow.getTime() - 95 * 24 * 3600 * 1000);
      const recentDate = new Date(fixedNow.getTime() - 85 * 24 * 3600 * 1000);

      const oldId = 'cnotif_purge_test_old_00000001';
      const recentId = 'cnotif_purge_test_rec_00000001';

      await ownerPool.query(
        `INSERT INTO notifications ("id", "brokerageId", "userId", "type", "title", "body", "dedupeKey", "createdAt")
         VALUES ($1, 'brk-cairo-prime-1', 'usr-cairo-broker-1', 'FOLLOW_UP_DUE', 'Old', 'Old body', $2, $3),
                ($4, 'brk-cairo-prime-1', 'usr-cairo-broker-1', 'FOLLOW_UP_DUE', 'Recent', 'Recent body', $5, $6)
         ON CONFLICT ("id") DO NOTHING`,
        [
          oldId,
          `PURGE_TEST:${oldId}`,
          oldDate.toISOString(),
          recentId,
          `PURGE_TEST:${recentId}`,
          recentDate.toISOString(),
        ],
      );

      // Purge relative to fixedNow
      await notificationsService.purgeOld(fixedNow);

      const checkOld = await ownerPool.query(
        `SELECT id FROM notifications WHERE id = $1`,
        [oldId],
      );
      expect(checkOld.rows).toHaveLength(0);

      const checkRecent = await ownerPool.query(
        `SELECT id FROM notifications WHERE id = $1`,
        [recentId],
      );
      expect(checkRecent.rows).toHaveLength(1);
    });

    it('also purges an INACTIVE brokerage (retention applies to every tenant)', async () => {
      const oldDate = new Date(fixedNow.getTime() - 95 * 24 * 3600 * 1000);
      const oldId = 'cnotif_purge_test_inactive_001';

      await ownerPool.query(
        `INSERT INTO notifications ("id", "brokerageId", "userId", "type", "title", "body", "dedupeKey", "createdAt")
         VALUES ($1, 'brk-alex-estates-1', 'usr-alex-broker-1', 'FOLLOW_UP_DUE', 'Old', 'Old body', $2, $3)`,
        [oldId, `PURGE_TEST:${oldId}`, oldDate.toISOString()],
      );
      await ownerPool.query(
        `UPDATE brokerages SET "isActive" = false WHERE id = 'brk-alex-estates-1'`,
      );

      try {
        await notificationsService.purgeOld(fixedNow);
      } finally {
        await ownerPool.query(
          `UPDATE brokerages SET "isActive" = true WHERE id = 'brk-alex-estates-1'`,
        );
      }

      const check = await ownerPool.query(
        `SELECT id FROM notifications WHERE id = $1`,
        [oldId],
      );
      expect(check.rows).toHaveLength(0);
    });
  });
});
