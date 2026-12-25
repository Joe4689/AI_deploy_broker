import { execSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { Pool } from 'pg';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { StorageService } from '../src/storage/storage.service';
import { LeadRotationService } from '../src/team/rotation/lead-rotation.service';
import { ROTATION_CRON_NAME } from '../src/team/rotation/rotation.scheduler';
import { FakeStorageService } from './fakes/fake-storage.service';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Fresh-Lead Rotation (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let app: INestApplication;
  let ownerPool: Pool;
  let leadRotationService: LeadRotationService;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');
  const seedPassword = crypto.randomBytes(16).toString('hex');

  const cleanupTestData = async () => {
    await ownerPool.query(
      `DELETE FROM notifications WHERE "leadId" LIKE 'clh1rot%'`,
    );
    await ownerPool.query(`DELETE FROM leads WHERE id LIKE 'clh1rot%'`);
    await ownerPool.query(`DELETE FROM users WHERE id LIKE 'usr-rot-%'`);
    await ownerPool.query(
      `UPDATE brokerages SET "rotationCursorUserId" = NULL, "freshLeadLifetimeMinutes" = 60`,
    );
  };

  const insertTestLead = async (opts: {
    id: string;
    brokerageId?: string;
    assignedToId: string;
    assignedAt: Date;
    assignedManually?: boolean;
    status?: string;
  }) => {
    await ownerPool.query(
      `INSERT INTO leads (
         id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
         "preferredAreas", "brokerageId", "assignedToId", "assignedAt",
         "assignedManually", "createdAt", "updatedAt"
       )
       SELECT
         $1, 'Rotation Test Lead', "phoneEncrypted", "phoneHash", $2::"LeadStatus", 'MEDIUM',
         ARRAY['New Cairo']::text[], $3, $4, $5, $6, NOW(), NOW()
       FROM leads WHERE id = 'clh1cairo0001000000000001'`,
      [
        opts.id,
        opts.status ?? 'NEW',
        opts.brokerageId ?? 'brk-cairo-prime-1',
        opts.assignedToId,
        opts.assignedAt.toISOString(),
        opts.assignedManually ?? false,
      ],
    );
  };

  beforeAll(async () => {
    const srv = net.createServer();
    await new Promise((resolve) => srv.listen(0, resolve));
    port = (srv.address() as net.AddressInfo).port;
    await new Promise((resolve) => srv.close(resolve));

    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-rotation-int-'));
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

    // Mark pre-seeded NEW leads as manually assigned so only dedicated test leads participate
    await ownerPool.query(
      `UPDATE leads SET "assignedManually" = true WHERE id LIKE 'clh1%'`,
    );

    // Give seeded Cairo/Alex agents deterministic distinct createdAt timestamps
    await ownerPool.query(`
      UPDATE users SET "createdAt" = '2026-01-01T00:00:00Z' WHERE id = 'usr-cairo-leader';
      UPDATE users SET "createdAt" = '2026-01-02T00:00:00Z' WHERE id = 'usr-cairo-broker-1';
      UPDATE users SET "createdAt" = '2026-01-03T00:00:00Z' WHERE id = 'usr-cairo-broker-2';
      UPDATE users SET "createdAt" = '2026-01-01T00:00:00Z' WHERE id = 'usr-alex-leader';
      UPDATE users SET "createdAt" = '2026-01-02T00:00:00Z' WHERE id = 'usr-alex-broker-1';
      UPDATE users SET "createdAt" = '2026-01-03T00:00:00Z' WHERE id = 'usr-alex-broker-2';
    `);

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

    leadRotationService = app.get(LeadRotationService);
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

  it('disables the rotation cron in tests when NOTIFICATIONS_SCHEDULER_ENABLED is false', () => {
    const schedulerRegistry = app.get(SchedulerRegistry);
    expect(schedulerRegistry.doesExist('cron', ROTATION_CRON_NAME)).toBe(false);
  });

  it('moves an expired lead to the next agent, advances cursor, transfers obligations, and records activity & notifications', async () => {
    const leadId = 'clh1rot000000000000000001';
    const assignedAt = new Date('2026-11-27T10:00:00+02:00');
    const fixedNow = new Date('2026-11-27T11:05:00+02:00');

    await insertTestLead({
      id: leadId,
      assignedToId: 'usr-cairo-broker-1',
      assignedAt,
    });

    await ownerPool.query(
      `INSERT INTO follow_ups (id, "brokerageId", "leadId", "userId", type, "dueAt", status, "createdAt", "updatedAt")
       VALUES ('clh1rotfu0000000000000001', 'brk-cairo-prime-1', $1, 'usr-cairo-broker-1', 'CALL', $2, 'PENDING', NOW(), NOW())`,
      [leadId, new Date('2026-11-28T10:00:00+02:00').toISOString()],
    );

    await leadRotationService.rotateExpiredLeads(fixedNow);

    // Cursor started null -> agents order: [leader, broker-1, broker-2] -> leader picked first
    const leadRes = await ownerPool.query(
      `SELECT "assignedToId", "assignedManually", "assignedAt" AT TIME ZONE 'UTC' AS "assignedAt" FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(leadRes.rows[0].assignedToId).toBe('usr-cairo-leader');
    expect(leadRes.rows[0].assignedManually).toBe(false);
    expect(new Date(leadRes.rows[0].assignedAt).toISOString()).toBe(
      fixedNow.toISOString(),
    );

    const brkRes = await ownerPool.query(
      `SELECT "rotationCursorUserId" FROM brokerages WHERE id = 'brk-cairo-prime-1'`,
    );
    expect(brkRes.rows[0].rotationCursorUserId).toBe('usr-cairo-leader');

    const fuRes = await ownerPool.query(
      `SELECT "userId" FROM follow_ups WHERE id = 'clh1rotfu0000000000000001'`,
    );
    expect(fuRes.rows[0].userId).toBe('usr-cairo-leader');

    const actRes = await ownerPool.query(
      `SELECT id, type, "userId", "fromUserId", "toUserId", content, "occurredAt"
       FROM activities WHERE "leadId" = $1`,
      [leadId],
    );
    expect(actRes.rows).toHaveLength(1);
    expect(actRes.rows[0]).toMatchObject({
      type: 'LEAD_WITHDRAWN',
      userId: 'usr-cairo-broker-1',
      fromUserId: 'usr-cairo-broker-1',
      toUserId: 'usr-cairo-leader',
      content: 'Fresh lead lifetime expired',
    });

    const notifRes = await ownerPool.query(
      `SELECT "userId", type, "dedupeKey" FROM notifications WHERE "leadId" = $1 ORDER BY "userId" ASC`,
      [leadId],
    );
    expect(notifRes.rows).toEqual([
      {
        userId: 'usr-cairo-broker-1',
        type: 'LEAD_WITHDRAWN',
        dedupeKey: `ownership:${actRes.rows[0].id}`,
      },
      {
        userId: 'usr-cairo-leader',
        type: 'LEAD_ASSIGNED',
        dedupeKey: `ownership:${actRes.rows[0].id}`,
      },
    ]);
  });

  it('distributes 3 expired leads of one agent across 3 different agents round-robin', async () => {
    const passwordHash = await bcrypt.hash(seedPassword, 10);
    await ownerPool.query(
      `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "brokerageId", "createdAt", "updatedAt")
       VALUES ('usr-rot-cairo-b3', 'rot.b3@brokeriq.com', $1, 'Extra Cairo Broker', 'BROKER', 'JUNIOR', true, 'brk-cairo-prime-1', '2026-01-04T00:00:00Z', NOW())`,
      [passwordHash],
    );

    const fixedNow = new Date('2026-11-27T12:00:00+02:00');
    const leadIds = [
      'clh1rot000000000000000011',
      'clh1rot000000000000000012',
      'clh1rot000000000000000013',
    ];

    for (let i = 0; i < leadIds.length; i++) {
      await insertTestLead({
        id: leadIds[i],
        assignedToId: 'usr-cairo-broker-1',
        assignedAt: new Date(
          new Date('2026-11-27T10:00:00+02:00').getTime() + i * 60_000,
        ),
      });
    }

    await leadRotationService.rotateExpiredLeads(fixedNow);

    const res = await ownerPool.query(
      `SELECT id, "assignedToId" FROM leads WHERE id = ANY($1::text[]) ORDER BY id ASC`,
      [leadIds],
    );

    expect(res.rows.map((r: any) => r.assignedToId)).toEqual([
      'usr-cairo-leader',
      'usr-cairo-broker-2',
      'usr-rot-cairo-b3',
    ]);

    const brkRes = await ownerPool.query(
      `SELECT "rotationCursorUserId" FROM brokerages WHERE id = 'brk-cairo-prime-1'`,
    );
    expect(brkRes.rows[0].rotationCursorUserId).toBe('usr-rot-cairo-b3');
  });

  it('keeps a lead that has a NOTE activity by the assignee at or after assignedAt', async () => {
    const leadId = 'clh1rot000000000000000002';
    const assignedAt = new Date('2026-11-27T10:00:00+02:00');
    const fixedNow = new Date('2026-11-27T11:30:00+02:00');

    await insertTestLead({
      id: leadId,
      assignedToId: 'usr-cairo-broker-1',
      assignedAt,
    });

    await ownerPool.query(
      `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, content, "occurredAt", "createdAt")
       VALUES ('clh1rotact000000000000001', 'brk-cairo-prime-1', $1, 'usr-cairo-broker-1', 'NOTE', 'Reviewed client profile', $2, NOW())`,
      [leadId, new Date('2026-11-27T10:15:00+02:00').toISOString()],
    );

    await leadRotationService.rotateExpiredLeads(fixedNow);

    const leadRes = await ownerPool.query(
      `SELECT "assignedToId" FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(leadRes.rows[0].assignedToId).toBe('usr-cairo-broker-1');
  });

  it('does not starve: 201 older worked leads still in NEW do not block a newer untouched one', async () => {
    const fixedNow = new Date('2026-11-27T14:00:00+02:00');
    const workedAssignedAt = new Date('2026-11-27T09:00:00+02:00');
    const untouchedId = 'clh1rot0000000000000stv999';

    // More worked leads than the per-run cap (200), all older than the untouched one
    await ownerPool.query(
      `INSERT INTO leads (
         id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
         "preferredAreas", "brokerageId", "assignedToId", "assignedAt",
         "assignedManually", "createdAt", "updatedAt"
       )
       SELECT
         'clh1rot0000000000stv' || lpad(g::text, 6, '0'), 'Worked Lead', l."phoneEncrypted", l."phoneHash",
         'NEW', 'MEDIUM', ARRAY['New Cairo']::text[], 'brk-cairo-prime-1', 'usr-cairo-broker-1',
         $1::timestamptz AT TIME ZONE 'UTC', false, NOW(), NOW()
       FROM generate_series(1, 201) g, leads l WHERE l.id = 'clh1cairo0001000000000001'`,
      [workedAssignedAt.toISOString()],
    );
    await ownerPool.query(
      `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, content, "occurredAt", "createdAt")
       SELECT 'clh1rotactstv' || lpad(g::text, 6, '0'), 'brk-cairo-prime-1',
              'clh1rot0000000000stv' || lpad(g::text, 6, '0'), 'usr-cairo-broker-1', 'NOTE', 'Worked',
              ($1::timestamptz AT TIME ZONE 'UTC') + interval '5 minutes', NOW()
       FROM generate_series(1, 201) g`,
      [workedAssignedAt.toISOString()],
    );
    await insertTestLead({
      id: untouchedId,
      assignedToId: 'usr-cairo-broker-1',
      assignedAt: new Date('2026-11-27T11:00:00+02:00'),
    });

    await leadRotationService.rotateExpiredLeads(fixedNow);

    const untouched = await ownerPool.query(
      `SELECT "assignedToId" FROM leads WHERE id = $1`,
      [untouchedId],
    );
    expect(untouched.rows[0].assignedToId).not.toBe('usr-cairo-broker-1');

    const stillWorked = await ownerPool.query(
      `SELECT count(*)::int AS n FROM leads WHERE id LIKE 'clh1rot0000000000stv%' AND "assignedToId" = 'usr-cairo-broker-1'`,
    );
    expect(stillWorked.rows[0].n).toBe(201);
  });

  it('keeps an assignedManually lead even after fresh-lead lifetime expires', async () => {
    const leadId = 'clh1rot000000000000000003';
    await insertTestLead({
      id: leadId,
      assignedToId: 'usr-cairo-broker-1',
      assignedAt: new Date('2026-11-27T09:00:00+02:00'),
      assignedManually: true,
    });

    await leadRotationService.rotateExpiredLeads(
      new Date('2026-11-27T12:00:00+02:00'),
    );

    const leadRes = await ownerPool.query(
      `SELECT "assignedToId" FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(leadRes.rows[0].assignedToId).toBe('usr-cairo-broker-1');
  });

  it('pauses the clock 00:00–08:00 Cairo: lead assigned 23:30 stays at 00:45 and rotates at 08:31', async () => {
    const leadId = 'clh1rot000000000000000004';
    await insertTestLead({
      id: leadId,
      assignedToId: 'usr-cairo-broker-1',
      assignedAt: new Date('2026-11-27T23:30:00+02:00'),
    });

    // At 00:45 Cairo: 30 active minutes (23:30..00:00) -> NOT expired
    await leadRotationService.rotateExpiredLeads(
      new Date('2026-11-28T00:45:00+02:00'),
    );
    let leadRes = await ownerPool.query(
      `SELECT "assignedToId" FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(leadRes.rows[0].assignedToId).toBe('usr-cairo-broker-1');

    // At 08:31 Cairo: 30 + 31 = 61 active minutes -> expired & rotated
    await leadRotationService.rotateExpiredLeads(
      new Date('2026-11-28T08:31:00+02:00'),
    );
    leadRes = await ownerPool.query(
      `SELECT "assignedToId" FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(leadRes.rows[0].assignedToId).toBe('usr-cairo-leader');
  });

  it('keeps other brokerage leads isolated and never assigns across brokerages', async () => {
    const cairoLeadId = 'clh1rot000000000000000005';
    const alexLeadId = 'clh1rot000000000000000006';

    await insertTestLead({
      id: cairoLeadId,
      brokerageId: 'brk-cairo-prime-1',
      assignedToId: 'usr-cairo-broker-1',
      assignedAt: new Date('2026-11-27T09:00:00+02:00'),
    });

    // Alex lead only 20 active minutes old -> must stay untouched
    await insertTestLead({
      id: alexLeadId,
      brokerageId: 'brk-alex-estates-1',
      assignedToId: 'usr-alex-broker-1',
      assignedAt: new Date('2026-11-27T11:40:00+02:00'),
    });

    await leadRotationService.rotateExpiredLeads(
      new Date('2026-11-27T12:00:00+02:00'),
    );

    const res = await ownerPool.query(
      `SELECT id, "brokerageId", "assignedToId" FROM leads WHERE id = ANY($1::text[]) ORDER BY id ASC`,
      [[cairoLeadId, alexLeadId]],
    );

    expect(res.rows[0]).toEqual({
      id: cairoLeadId,
      brokerageId: 'brk-cairo-prime-1',
      assignedToId: 'usr-cairo-leader',
    });
    expect(res.rows[1]).toEqual({
      id: alexLeadId,
      brokerageId: 'brk-alex-estates-1',
      assignedToId: 'usr-alex-broker-1',
    });

    // Also verify Alex cursor remains untouched
    const alexBrk = await ownerPool.query(
      `SELECT "rotationCursorUserId" FROM brokerages WHERE id = 'brk-alex-estates-1'`,
    );
    expect(alexBrk.rows[0].rotationCursorUserId).toBeNull();
  });

  it('skips deactivated agents and handles a stale/deactivated cursor safely', async () => {
    const passwordHash = await bcrypt.hash(seedPassword, 10);
    await ownerPool.query(
      `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "brokerageId", "createdAt", "updatedAt")
       VALUES ('usr-rot-inactive', 'rot.inactive@brokeriq.com', $1, 'Inactive Agent', 'BROKER', 'JUNIOR', false, 'brk-cairo-prime-1', '2026-01-02T12:00:00Z', NOW())`,
      [passwordHash],
    );
    // Point cursor at the deactivated user
    await ownerPool.query(
      `UPDATE brokerages SET "rotationCursorUserId" = 'usr-rot-inactive' WHERE id = 'brk-cairo-prime-1'`,
    );

    const leadId = 'clh1rot000000000000000007';
    await insertTestLead({
      id: leadId,
      assignedToId: 'usr-cairo-leader',
      assignedAt: new Date('2026-11-27T09:00:00+02:00'),
    });

    await leadRotationService.rotateExpiredLeads(
      new Date('2026-11-27T11:00:00+02:00'),
    );

    // Unknown/inactive cursor starts from index 0 (leader, excluded) -> picks broker-1, never inactive
    const leadRes = await ownerPool.query(
      `SELECT "assignedToId" FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(leadRes.rows[0].assignedToId).toBe('usr-cairo-broker-1');
  });

  it('race: a CALL logged while the lead row lock is held wins and rotation leaves the lead with the original assignee', async () => {
    const leadId = 'clh1rot000000000000000008';
    const assignedAt = new Date('2026-11-27T09:00:00+02:00');
    const fixedNow = new Date('2026-11-27T11:00:00+02:00');

    await insertTestLead({
      id: leadId,
      assignedToId: 'usr-cairo-broker-1',
      assignedAt,
    });

    const lockClient = await ownerPool.connect();
    try {
      await lockClient.query('BEGIN');
      await lockClient.query('SELECT id FROM leads WHERE id = $1 FOR UPDATE', [
        leadId,
      ]);

      // Start rotation while the lead row is locked
      const rotationPromise = leadRotationService.rotateExpiredLeads(fixedNow);
      await new Promise((resolve) => setTimeout(resolve, 250));

      // Log a CALL activity by the current assignee inside the locking transaction, then commit
      await lockClient.query(
        `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, "callOutcome", content, "occurredAt", "createdAt")
         VALUES ('clh1rotact000000000000002', 'brk-cairo-prime-1', $1, 'usr-cairo-broker-1', 'CALL', 'ANSWERED', 'Concurrent call logged', $2, NOW())`,
        [leadId, new Date('2026-11-27T10:59:00+02:00').toISOString()],
      );
      await lockClient.query('COMMIT');

      await rotationPromise;
    } finally {
      lockClient.release();
    }

    const leadRes = await ownerPool.query(
      `SELECT "assignedToId" FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(leadRes.rows[0].assignedToId).toBe('usr-cairo-broker-1');

    const withdrawnRes = await ownerPool.query(
      `SELECT id FROM activities WHERE "leadId" = $1 AND type = 'LEAD_WITHDRAWN'`,
      [leadId],
    );
    expect(withdrawnRes.rows).toHaveLength(0);
  });

  it('keeps rotating a lead on subsequent runs if the new assignee also ignores it', async () => {
    const leadId = 'clh1rot000000000000000009';
    await insertTestLead({
      id: leadId,
      assignedToId: 'usr-cairo-broker-1',
      assignedAt: new Date('2026-11-27T09:00:00+02:00'),
    });

    // Run 1 at 10:05 Cairo: moves broker-1 -> leader (cursor = leader)
    const run1Now = new Date('2026-11-27T10:05:00+02:00');
    await leadRotationService.rotateExpiredLeads(run1Now);

    let leadRes = await ownerPool.query(
      `SELECT "assignedToId", "assignedAt" FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(leadRes.rows[0].assignedToId).toBe('usr-cairo-leader');

    // Run 2 at 11:10 Cairo (65 active min after run1Now): moves leader -> broker-1 (next after cursor leader)
    const run2Now = new Date('2026-11-27T11:10:00+02:00');
    await leadRotationService.rotateExpiredLeads(run2Now);

    leadRes = await ownerPool.query(
      `SELECT "assignedToId", "assignedAt" AT TIME ZONE 'UTC' AS "assignedAt" FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(leadRes.rows[0].assignedToId).toBe('usr-cairo-broker-1');
    expect(new Date(leadRes.rows[0].assignedAt).toISOString()).toBe(
      run2Now.toISOString(),
    );

    const actRes = await ownerPool.query(
      `SELECT "fromUserId", "toUserId" FROM activities WHERE "leadId" = $1 AND type = 'LEAD_WITHDRAWN' ORDER BY "occurredAt" ASC`,
      [leadId],
    );
    expect(actRes.rows).toEqual([
      { fromUserId: 'usr-cairo-broker-1', toUserId: 'usr-cairo-leader' },
      { fromUserId: 'usr-cairo-leader', toUserId: 'usr-cairo-broker-1' },
    ]);
  });
});
