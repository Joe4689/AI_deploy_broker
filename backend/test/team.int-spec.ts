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
import { waitForLockWaiters } from './wait-for-lock-waiters';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Team Endpoints (Integration)', () => {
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

    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-team-int-'));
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

    process.env.DATABASE_URL = appUrl;
    process.env.DATABASE_ADMIN_URL = ownerUrl;
    process.env.JWT_SECRET = jwtSecret;
    process.env.FIELD_ENCRYPTION_KEY = encKey;
    process.env.BLIND_INDEX_KEY = blindKey;
    process.env.SEED_USER_PASSWORD = seedPassword;
    process.env.NODE_ENV = 'test';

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

    // Seed a TEAM_LEADER who leads no team
    const passwordHash = await bcrypt.hash(seedPassword, 10);
    await ownerPool.query(
      `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "brokerageId", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'TEAM_LEADER', 'SENIOR', true, 'brk-cairo-prime-1', NOW(), NOW())`,
      [
        'usr-cairo-no-team-tl',
        'noteam.leader.cairo@brokeriq.com',
        passwordHash,
        'No Team Leader',
      ],
    );
    await ownerPool.end();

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
      .compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    await app.listen(0);

    cairoBroker1Token = await loginUser('broker1.cairo@brokeriq.com');
    cairoBroker2Token = await loginUser('broker2.cairo@brokeriq.com');
    cairoLeaderToken = await loginUser('leader.cairo@brokeriq.com');
    alexLeaderToken = await loginUser('leader.alex@brokeriq.com');
    noTeamLeaderToken = await loginUser('noteam.leader.cairo@brokeriq.com');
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

  describe('GET /api/v1/team/leads', () => {
    it('Cairo TL sees broker1 + broker2 + own leads with assignee and stuckReasons', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/team/leads')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(res.body.total).toBe(11);
      expect(res.body.page).toBe(1);
      expect(res.body.limit).toBe(20);
      expect(res.body.items).toHaveLength(11);

      const assigneeIds = new Set(
        res.body.items.map((item: any) => item.assignee.id),
      );
      expect(assigneeIds).toEqual(
        new Set([
          'usr-cairo-broker-1',
          'usr-cairo-broker-2',
          'usr-cairo-leader',
        ]),
      );

      for (const item of res.body.items) {
        expect(item.phone).toMatch(/^\+20\d{10}$/);
        expect(item.assignee).toEqual({
          id: expect.any(String),
          fullName: expect.any(String),
        });
        expect(Array.isArray(item.stuckReasons)).toBe(true);
        expect(Object.keys(item)).not.toContain('phoneEncrypted');
        expect(Object.keys(item)).not.toContain('phoneHash');
        expect(Object.keys(item)).not.toContain('brokerageId');
      }
    });

    it('assigneeId of an Alex broker returns empty list', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/team/leads?assigneeId=usr-alex-broker-1')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(res.body).toEqual({
        items: [],
        page: 1,
        limit: 20,
        total: 0,
        counts: { all: 0, unreplied: 0, stale: 0, won: 0 },
      });
    });

    it('stuck=true returns only stuck open leads', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/team/leads?stuck=true')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(res.body.items.length).toBeGreaterThanOrEqual(3);
      const byId = new Map<string, any>(
        res.body.items.map((i: any) => [i.id, i]),
      );

      // Known stuck leads: overdue NEW leads and 5-day-old lead with no CALL/WHATSAPP
      expect(byId.get('clh1cairo0001000000000001')?.stuckReasons).toEqual([
        'OVERDUE_FOLLOW_UP',
      ]);
      expect(byId.get('clh1cairo0001000000000004')?.stuckReasons).toEqual([
        'NO_RECENT_ACTIVITY',
      ]);
      expect(byId.get('clh1cairo0001000000000009')?.stuckReasons).toEqual([
        'OVERDUE_FOLLOW_UP',
      ]);

      // Non-stuck leads and terminal WON/LOST leads are excluded
      expect(byId.has('clh1cairo0001000000000003')).toBe(false);
      expect(byId.has('clh1cairo0001000000000005')).toBe(false);
      expect(byId.has('clh1cairo0001000000000006')).toBe(false);
      expect(byId.has('clh1cairo0001000000000008')).toBe(false);
      expect(byId.has('clh1cairo0001000000000010')).toBe(false);

      for (const item of res.body.items) {
        expect(item.status).not.toBe('WON');
        expect(item.status).not.toBe('LOST');
        expect(item.stuckReasons.length).toBeGreaterThan(0);
      }
    });

    it('BROKER calling /team/leads receives 403', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/team/leads')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);
    });

    it('Alex TL never sees Cairo leads', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/team/leads')
        .set('Authorization', `Bearer ${alexLeaderToken}`)
        .expect(200);

      expect(res.body.total).toBe(6);
      for (const item of res.body.items) {
        expect(item.id).toMatch(/^clh1alex/);
      }
    });

    it('TL with no team gets empty results for both /team/leads and /team/members', async () => {
      const [membersRes, leadsRes] = await Promise.all([
        request(app.getHttpServer())
          .get('/api/v1/team/members')
          .set('Authorization', `Bearer ${noTeamLeaderToken}`)
          .expect(200),
        request(app.getHttpServer())
          .get('/api/v1/team/leads')
          .set('Authorization', `Bearer ${noTeamLeaderToken}`)
          .expect(200),
      ]);

      expect(membersRes.body).toEqual([]);
      expect(leadsRes.body).toEqual({
        items: [],
        page: 1,
        limit: 20,
        total: 0,
        counts: { all: 0, unreplied: 0, stale: 0, won: 0 },
      });
    });
  });

  describe('GET /api/v1/team/members', () => {
    it('returns team members including TL with accurate activeLeads and overdueFollowUps counts', async () => {
      // Add an unambiguous overdue PENDING follow-up and a future PENDING follow-up on leader's open lead
      const ownerPool = new Pool({ connectionString: ownerUrl });
      const pastDue = new Date(Date.now() - 2 * 60 * 60 * 1000);
      const futureDue = new Date(Date.now() + 48 * 60 * 60 * 1000);
      await ownerPool.query(
        `INSERT INTO follow_ups (id, "brokerageId", "leadId", "userId", type, "dueAt", status, "createdAt", "updatedAt")
         VALUES
           ('clh1cairofu00000000000901', 'brk-cairo-prime-1', 'clh1cairo0001000000000010', 'usr-cairo-leader', 'CALL', $1, 'PENDING', NOW(), NOW()),
           ('clh1cairofu00000000000902', 'brk-cairo-prime-1', 'clh1cairo0001000000000010', 'usr-cairo-leader', 'CALL', $2, 'PENDING', NOW(), NOW())`,
        [pastDue, futureDue],
      );

      const res = await request(app.getHttpServer())
        .get('/api/v1/team/members')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      // Clean up inserted follow-ups
      await ownerPool.query(
        `DELETE FROM follow_ups WHERE id IN ('clh1cairofu00000000000901', 'clh1cairofu00000000000902')`,
      );
      await ownerPool.end();

      expect(res.body).toHaveLength(3);
      const byId = new Map<string, any>(res.body.map((m: any) => [m.id, m]));

      // Broker 1: 6 open leads (1 LOST excluded), at least 1 overdue follow-up
      expect(byId.get('usr-cairo-broker-1')).toMatchObject({
        id: 'usr-cairo-broker-1',
        fullName: 'Amr Hassan',
        isActive: true,
        activeLeads: 6,
      });
      expect(
        byId.get('usr-cairo-broker-1').overdueFollowUps,
      ).toBeGreaterThanOrEqual(1);

      // Broker 2: 2 open leads (1 WON excluded), at least 1 overdue follow-up
      expect(byId.get('usr-cairo-broker-2')).toMatchObject({
        id: 'usr-cairo-broker-2',
        fullName: 'Salma Mahmoud',
        isActive: true,
        activeLeads: 2,
      });
      expect(
        byId.get('usr-cairo-broker-2').overdueFollowUps,
      ).toBeGreaterThanOrEqual(1);

      // TL: 1 open lead, exactly 1 overdue follow-up (the future one excluded)
      expect(byId.get('usr-cairo-leader')).toMatchObject({
        id: 'usr-cairo-leader',
        fullName: 'Tarek Nabil',
        isActive: true,
        activeLeads: 1,
        overdueFollowUps: 1,
      });
    });

    it('BROKER calling /team/members receives 403', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/team/members')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);
    });
  });

  describe('Timeline mapping for LEAD_REASSIGNED and LEAD_WITHDRAWN', () => {
    it('renders ownership activities with fromUser and toUser on GET /leads/:id/timeline', async () => {
      const ownerPool = new Pool({ connectionString: ownerUrl });
      await ownerPool.query(
        `INSERT INTO activities (id, "brokerageId", "leadId", "userId", type, content, "fromUserId", "toUserId", "occurredAt", "createdAt")
         VALUES
           ('clh1cairoact0000000000901', 'brk-cairo-prime-1', 'clh1cairo0001000000000001', 'usr-cairo-leader', 'LEAD_REASSIGNED', 'Reassigned for faster response', 'usr-cairo-broker-2', 'usr-cairo-broker-1', NOW(), NOW()),
           ('clh1cairoact0000000000902', 'brk-cairo-prime-1', 'clh1cairo0001000000000001', 'usr-cairo-broker-2', 'LEAD_WITHDRAWN', 'Fresh lead lifetime expired', 'usr-cairo-broker-2', 'usr-cairo-broker-1', NOW() - INTERVAL '1 minute', NOW())`,
      );

      const res = await request(app.getHttpServer())
        .get('/api/v1/leads/clh1cairo0001000000000001/timeline')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      await ownerPool.query(
        `DELETE FROM activities WHERE id IN ('clh1cairoact0000000000901', 'clh1cairoact0000000000902')`,
      );
      await ownerPool.end();

      const reassigned = res.body.items.find(
        (a: any) => a.id === 'clh1cairoact0000000000901',
      );
      const withdrawn = res.body.items.find(
        (a: any) => a.id === 'clh1cairoact0000000000902',
      );

      expect(reassigned).toMatchObject({
        type: 'LEAD_REASSIGNED',
        content: 'Reassigned for faster response',
        user: { id: 'usr-cairo-leader', fullName: 'Tarek Nabil' },
        fromUser: { id: 'usr-cairo-broker-2', fullName: 'Salma Mahmoud' },
        toUser: { id: 'usr-cairo-broker-1', fullName: 'Amr Hassan' },
      });
      expect(withdrawn).toMatchObject({
        type: 'LEAD_WITHDRAWN',
        content: 'Fresh lead lifetime expired',
        fromUser: { id: 'usr-cairo-broker-2', fullName: 'Salma Mahmoud' },
        toUser: { id: 'usr-cairo-broker-1', fullName: 'Amr Hassan' },
      });
    });
  });

  describe('POST /api/v1/team/leads/:id/reassign', () => {
    const createDedicatedLead = async (
      pool: Pool,
      opts: {
        id: string;
        assignedToId?: string;
        status?: string;
        assignedAt?: Date;
      },
    ) => {
      const assignedAt =
        opts.assignedAt ?? new Date(Date.now() - 48 * 60 * 60 * 1000);
      await pool.query(
        `INSERT INTO leads (
           id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
           "preferredAreas", "brokerageId", "assignedToId", "assignedAt",
           "assignedManually", "createdAt", "updatedAt"
         )
         SELECT
           $1, 'Reassign Test Lead', "phoneEncrypted", "phoneHash", $2::"LeadStatus", 'MEDIUM',
           ARRAY['New Cairo']::text[], 'brk-cairo-prime-1', $3, $4,
           false, NOW(), NOW()
         FROM leads WHERE id = 'clh1cairo0001000000000001'`,
        [
          opts.id,
          opts.status ?? 'NEGOTIATION',
          opts.assignedToId ?? 'usr-cairo-broker-1',
          assignedAt,
        ],
      );
    };

    const cleanupDedicatedLead = async (pool: Pool, leadId: string) => {
      await pool.query(`DELETE FROM notifications WHERE "leadId" = $1`, [
        leadId,
      ]);
      await pool.query(`DELETE FROM leads WHERE id = $1`, [leadId]);
    };

    it('reassigns broker1 -> broker2, transfers open obligations, writes activity & notifications, and updates PATCH permissions', async () => {
      const ownerPool = new Pool({ connectionString: ownerUrl });
      const leadId = 'clh1cairo0001000000000901';
      const oldAssignedAt = new Date(Date.now() - 48 * 60 * 60 * 1000);

      try {
        await createDedicatedLead(ownerPool, {
          id: leadId,
          assignedToId: 'usr-cairo-broker-1',
          assignedAt: oldAssignedAt,
        });

        await ownerPool.query(
          `INSERT INTO follow_ups (id, "brokerageId", "leadId", "userId", type, "dueAt", status, "createdAt", "updatedAt")
           VALUES
             ('clh1cairofu00000000000911', 'brk-cairo-prime-1', $1, 'usr-cairo-broker-1', 'CALL', NOW() + INTERVAL '4 hours', 'PENDING', NOW(), NOW()),
             ('clh1cairofu00000000000912', 'brk-cairo-prime-1', $1, 'usr-cairo-broker-1', 'CALL', NOW() - INTERVAL '4 hours', 'DONE', NOW(), NOW())`,
          [leadId],
        );

        await ownerPool.query(
          `INSERT INTO site_visits (id, "brokerageId", "leadId", "projectId", "userId", "scheduledAt", status, "createdAt", "updatedAt")
           VALUES
             ('clh1cairosv00000000000911', 'brk-cairo-prime-1', $1, 'clh1cairoproj000000000001', 'usr-cairo-broker-1', NOW() + INTERVAL '2 days', 'SCHEDULED', NOW(), NOW()),
             ('clh1cairosv00000000000912', 'brk-cairo-prime-1', $1, 'clh1cairoproj000000000001', 'usr-cairo-broker-1', NOW() - INTERVAL '1 day', 'COMPLETED', NOW(), NOW())`,
          [leadId],
        );

        await ownerPool.query(
          `INSERT INTO offers (id, "brokerageId", "leadId", "propertyId", "createdById", version, "areaSqm", "totalPrice", "downPaymentAmount", "installmentYears", status, "updatedAt")
           VALUES ('clh1cairooff0000000000911', 'brk-cairo-prime-1', $1, 'clh1cairoprop000000000001', 'usr-cairo-broker-1', 1, 150, 8000000, 1600000, 6, 'PROPOSED', NOW())`,
          [leadId],
        );

        const res = await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${leadId}/reassign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({
            toUserId: 'usr-cairo-broker-2',
            reason: 'Balancing team workload\nPriority follow-up needed',
          })
          .expect(200);

        expect(res.body).toEqual({
          leadId,
          fromUser: { id: 'usr-cairo-broker-1', fullName: 'Amr Hassan' },
          toUser: { id: 'usr-cairo-broker-2', fullName: 'Salma Mahmoud' },
          assignedAt: expect.any(String),
        });
        expect(new Date(res.body.assignedAt).getTime()).toBeGreaterThan(
          oldAssignedAt.getTime(),
        );

        // Lead updated
        const leadRow = await ownerPool.query(
          `SELECT "assignedToId", "assignedManually", "assignedAt" FROM leads WHERE id = $1`,
          [leadId],
        );
        expect(leadRow.rows[0].assignedToId).toBe('usr-cairo-broker-2');
        expect(leadRow.rows[0].assignedManually).toBe(true);
        expect(new Date(leadRow.rows[0].assignedAt).getTime()).toBeGreaterThan(
          oldAssignedAt.getTime(),
        );

        // Follow-ups: PENDING moved, DONE unchanged
        const fuRows = await ownerPool.query(
          `SELECT id, "userId", status FROM follow_ups WHERE "leadId" = $1 ORDER BY id ASC`,
          [leadId],
        );
        expect(fuRows.rows).toEqual([
          {
            id: 'clh1cairofu00000000000911',
            userId: 'usr-cairo-broker-2',
            status: 'PENDING',
          },
          {
            id: 'clh1cairofu00000000000912',
            userId: 'usr-cairo-broker-1',
            status: 'DONE',
          },
        ]);

        // Site visits: SCHEDULED moved, COMPLETED unchanged
        const svRows = await ownerPool.query(
          `SELECT id, "userId", status FROM site_visits WHERE "leadId" = $1 ORDER BY id ASC`,
          [leadId],
        );
        expect(svRows.rows).toEqual([
          {
            id: 'clh1cairosv00000000000911',
            userId: 'usr-cairo-broker-2',
            status: 'SCHEDULED',
          },
          {
            id: 'clh1cairosv00000000000912',
            userId: 'usr-cairo-broker-1',
            status: 'COMPLETED',
          },
        ]);

        // Offer untouched
        const offerRows = await ownerPool.query(
          `SELECT "createdById", status FROM offers WHERE "leadId" = $1`,
          [leadId],
        );
        expect(offerRows.rows).toEqual([
          { createdById: 'usr-cairo-broker-1', status: 'PROPOSED' },
        ]);

        // Activity recorded
        const actRows = await ownerPool.query(
          `SELECT id, type, "userId", "fromUserId", "toUserId", content
           FROM activities WHERE "leadId" = $1`,
          [leadId],
        );
        expect(actRows.rows).toHaveLength(1);
        const activity = actRows.rows[0];
        expect(activity).toMatchObject({
          type: 'LEAD_REASSIGNED',
          userId: 'usr-cairo-leader',
          fromUserId: 'usr-cairo-broker-1',
          toUserId: 'usr-cairo-broker-2',
          content: 'Balancing team workload\nPriority follow-up needed',
        });

        // Notifications created for both broker2 and broker1
        const notifRows = await ownerPool.query(
          `SELECT "userId", type, title, body, "leadId", "dedupeKey"
           FROM notifications WHERE "leadId" = $1 ORDER BY "userId" ASC`,
          [leadId],
        );
        expect(notifRows.rows).toHaveLength(2);
        const notifByUser = new Map<string, any>(
          notifRows.rows.map((n: any) => [n.userId, n]),
        );

        expect(notifByUser.get('usr-cairo-broker-2')).toMatchObject({
          userId: 'usr-cairo-broker-2',
          type: 'LEAD_ASSIGNED',
          leadId,
          dedupeKey: `ownership:${activity.id}`,
        });
        expect(notifByUser.get('usr-cairo-broker-2').body).toContain(
          'Reassign Test Lead',
        );

        expect(notifByUser.get('usr-cairo-broker-1')).toMatchObject({
          userId: 'usr-cairo-broker-1',
          type: 'LEAD_REASSIGNED_AWAY',
          leadId,
          dedupeKey: `ownership:${activity.id}`,
        });
        expect(notifByUser.get('usr-cairo-broker-1').body).toContain(
          'Reassign Test Lead',
        );

        // Write permissions switched: broker1 gets 404, broker2 succeeds
        await request(app.getHttpServer())
          .patch(`/api/v1/leads/${leadId}`)
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .send({ notes: 'Should not succeed' })
          .expect(404);

        await request(app.getHttpServer())
          .patch(`/api/v1/leads/${leadId}`)
          .set('Authorization', `Bearer ${cairoBroker2Token}`)
          .send({ notes: 'Updated by new owner' })
          .expect(200);
      } finally {
        await cleanupDedicatedLead(ownerPool, leadId);
        await ownerPool.end();
      }
    });

    it('allows reassigning a team lead to the team leader themselves', async () => {
      const ownerPool = new Pool({ connectionString: ownerUrl });
      const leadId = 'clh1cairo0001000000000902';

      try {
        await createDedicatedLead(ownerPool, {
          id: leadId,
          assignedToId: 'usr-cairo-broker-1',
        });

        const res = await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${leadId}/reassign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ toUserId: 'usr-cairo-leader' })
          .expect(200);

        expect(res.body).toMatchObject({
          leadId,
          fromUser: { id: 'usr-cairo-broker-1', fullName: 'Amr Hassan' },
          toUser: { id: 'usr-cairo-leader', fullName: 'Tarek Nabil' },
        });

        const leadRow = await ownerPool.query(
          `SELECT "assignedToId", "assignedManually" FROM leads WHERE id = $1`,
          [leadId],
        );
        expect(leadRow.rows[0]).toEqual({
          assignedToId: 'usr-cairo-leader',
          assignedManually: true,
        });
      } finally {
        await cleanupDedicatedLead(ownerPool, leadId);
        await ownerPool.end();
      }
    });

    it('returns 404 when target user is in another team or inactive, or lead belongs to another team', async () => {
      const ownerPool = new Pool({ connectionString: ownerUrl });
      const leadId = 'clh1cairo0001000000000903';
      const otherTeamLeadId = 'clh1cairo0001000000000904';
      const passwordHash = await bcrypt.hash(seedPassword, 10);

      try {
        await createDedicatedLead(ownerPool, {
          id: leadId,
          assignedToId: 'usr-cairo-broker-1',
        });

        // Create an inactive user in Cairo Prime Team, plus a second Cairo team + active broker
        await ownerPool.query(
          `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "brokerageId", "teamId", "createdAt", "updatedAt")
           VALUES
             ('usr-cairo-inactive', 'inactive.cairo@brokeriq.com', $1, 'Inactive Broker', 'BROKER', 'JUNIOR', false, 'brk-cairo-prime-1', 'team-cairo-prime', NOW(), NOW()),
             ('usr-cairo-other-tl', 'other.leader.cairo@brokeriq.com', $1, 'Other Cairo TL', 'TEAM_LEADER', 'SENIOR', true, 'brk-cairo-prime-1', NULL, NOW(), NOW()),
             ('usr-cairo-other-broker', 'other.broker.cairo@brokeriq.com', $1, 'Other Cairo Broker', 'BROKER', 'MID', true, 'brk-cairo-prime-1', NULL, NOW(), NOW())`,
          [passwordHash],
        );

        await ownerPool.query(
          `INSERT INTO teams (id, name, "brokerageId", "leaderId", "createdAt", "updatedAt")
           VALUES ('team-cairo-other', 'Cairo Second Team', 'brk-cairo-prime-1', 'usr-cairo-other-tl', NOW(), NOW())`,
        );

        await ownerPool.query(
          `UPDATE users SET "teamId" = 'team-cairo-other' WHERE id IN ('usr-cairo-other-tl', 'usr-cairo-other-broker')`,
        );

        await createDedicatedLead(ownerPool, {
          id: otherTeamLeadId,
          assignedToId: 'usr-cairo-other-broker',
        });

        // Target in another brokerage / team -> 404
        await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${leadId}/reassign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ toUserId: 'usr-alex-broker-1' })
          .expect(404);

        // Target in another team of same brokerage -> 404
        await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${leadId}/reassign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ toUserId: 'usr-cairo-other-broker' })
          .expect(404);

        // Inactive target in same team -> 404
        await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${leadId}/reassign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ toUserId: 'usr-cairo-inactive' })
          .expect(404);

        // Lead of another team in same brokerage -> 404
        await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${otherTeamLeadId}/reassign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ toUserId: 'usr-cairo-broker-2' })
          .expect(404);

        // Lead of another brokerage -> 404
        await request(app.getHttpServer())
          .post('/api/v1/team/leads/clh1alex0001000000000001/reassign')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ toUserId: 'usr-cairo-broker-2' })
          .expect(404);

        // TL with no team -> 404
        await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${leadId}/reassign`)
          .set('Authorization', `Bearer ${noTeamLeaderToken}`)
          .send({ toUserId: 'usr-cairo-broker-2' })
          .expect(404);
      } finally {
        await cleanupDedicatedLead(ownerPool, leadId);
        await cleanupDedicatedLead(ownerPool, otherTeamLeadId);
        await ownerPool.query(
          `UPDATE users SET "teamId" = NULL WHERE id IN ('usr-cairo-other-tl', 'usr-cairo-other-broker')`,
        );
        await ownerPool.query(
          `DELETE FROM teams WHERE id = 'team-cairo-other'`,
        );
        await ownerPool.query(
          `DELETE FROM users WHERE id IN ('usr-cairo-inactive', 'usr-cairo-other-tl', 'usr-cairo-other-broker')`,
        );
        await ownerPool.end();
      }
    });

    it('returns 409 for WON or LOST leads and when reassigning to the current assignee', async () => {
      // Seeded WON lead (clh1cairo0001000000000008, broker2) -> 409
      await request(app.getHttpServer())
        .post('/api/v1/team/leads/clh1cairo0001000000000008/reassign')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ toUserId: 'usr-cairo-broker-1' })
        .expect(409);

      // Seeded LOST lead (clh1cairo0001000000000006, broker1) -> 409
      await request(app.getHttpServer())
        .post('/api/v1/team/leads/clh1cairo0001000000000006/reassign')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ toUserId: 'usr-cairo-broker-2' })
        .expect(409);

      // Same assignee -> 409
      const ownerPool = new Pool({ connectionString: ownerUrl });
      const leadId = 'clh1cairo0001000000000905';
      try {
        await createDedicatedLead(ownerPool, {
          id: leadId,
          assignedToId: 'usr-cairo-broker-1',
        });

        await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${leadId}/reassign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ toUserId: 'usr-cairo-broker-1' })
          .expect(409);
      } finally {
        await cleanupDedicatedLead(ownerPool, leadId);
        await ownerPool.end();
      }
    });

    it('returns 403 for BROKER role and 400 for invalid lead CUID', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/team/leads/clh1cairo0001000000000001/reassign')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ toUserId: 'usr-cairo-broker-2' })
        .expect(403);

      await request(app.getHttpServer())
        .post('/api/v1/team/leads/not-a-cuid/reassign')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ toUserId: 'usr-cairo-broker-2' })
        .expect(400);
    });

    it('serializes concurrent reassigns to two different targets: exactly one 200 and one 409', async () => {
      const ownerPool = new Pool({ connectionString: ownerUrl });
      const leadId = 'clh1cairo0001000000000906';

      try {
        await createDedicatedLead(ownerPool, {
          id: leadId,
          assignedToId: 'usr-cairo-broker-1',
        });

        const lockClient = await ownerPool.connect();
        await lockClient.query('BEGIN');
        await lockClient.query(
          'SELECT id FROM leads WHERE id = $1 FOR UPDATE',
          [leadId],
        );

        const racePending = Promise.all([
          request(app.getHttpServer())
            .post(`/api/v1/team/leads/${leadId}/reassign`)
            .set('Authorization', `Bearer ${cairoLeaderToken}`)
            .send({ toUserId: 'usr-cairo-broker-2', reason: 'Move to Salma' }),
          request(app.getHttpServer())
            .post(`/api/v1/team/leads/${leadId}/reassign`)
            .set('Authorization', `Bearer ${cairoLeaderToken}`)
            .send({ toUserId: 'usr-cairo-leader', reason: 'Take over lead' }),
        ]);

        try {
          await waitForLockWaiters(ownerPool, 2);
        } finally {
          await lockClient.query('COMMIT');
          lockClient.release();
        }

        const [resToBroker2, resToLeader] = await racePending;
        const statuses = [resToBroker2.status, resToLeader.status].sort(
          (a, b) => a - b,
        );
        expect(statuses).toEqual([200, 409]);

        const expectedWinnerId =
          resToBroker2.status === 200
            ? 'usr-cairo-broker-2'
            : 'usr-cairo-leader';

        const leadRow = await ownerPool.query(
          `SELECT "assignedToId" FROM leads WHERE id = $1`,
          [leadId],
        );
        expect(leadRow.rows[0].assignedToId).toBe(expectedWinnerId);

        const actRows = await ownerPool.query(
          `SELECT "toUserId" FROM activities WHERE "leadId" = $1 AND type = 'LEAD_REASSIGNED'`,
          [leadId],
        );
        expect(actRows.rows).toHaveLength(1);
        expect(actRows.rows[0].toUserId).toBe(expectedWinnerId);
      } finally {
        await cleanupDedicatedLead(ownerPool, leadId);
        await ownerPool.end();
      }
    });

    it('a write by the old owner queued behind a reassign is rejected once ownership moves', async () => {
      const ownerPool = new Pool({ connectionString: ownerUrl });
      const leadId = 'clh1cairo0001000000000907';

      try {
        await createDedicatedLead(ownerPool, {
          id: leadId,
          assignedToId: 'usr-cairo-broker-1',
          status: 'CONTACTED',
        });

        const lockClient = await ownerPool.connect();
        await lockClient.query('BEGIN');
        await lockClient.query(
          'SELECT id FROM leads WHERE id = $1 FOR UPDATE',
          [leadId],
        );

        let reassignPending: Promise<request.Response>;
        let staleWritePending: Promise<request.Response>;
        try {
          // Reassign queues first, then the old owner's activity queues behind it
          reassignPending = request(app.getHttpServer())
            .post(`/api/v1/team/leads/${leadId}/reassign`)
            .set('Authorization', `Bearer ${cairoLeaderToken}`)
            .send({ toUserId: 'usr-cairo-broker-2' })
            .then((res) => res);
          await waitForLockWaiters(ownerPool, 1);
          staleWritePending = request(app.getHttpServer())
            .post(`/api/v1/leads/${leadId}/activities`)
            .set('Authorization', `Bearer ${cairoBroker1Token}`)
            .send({ type: 'NOTE', content: 'Late note from old owner' })
            .then((res) => res);
          await waitForLockWaiters(ownerPool, 2);
        } finally {
          await lockClient.query('COMMIT');
          lockClient.release();
        }

        const reassignRes = await reassignPending!;
        const staleRes = await staleWritePending!;
        expect(reassignRes.status).toBe(200);
        expect(staleRes.status).toBe(404);

        const notes = await ownerPool.query(
          `SELECT id FROM activities WHERE "leadId" = $1 AND type = 'NOTE'`,
          [leadId],
        );
        expect(notes.rows).toHaveLength(0);
      } finally {
        await cleanupDedicatedLead(ownerPool, leadId);
        await ownerPool.end();
      }
    });
  });
});
