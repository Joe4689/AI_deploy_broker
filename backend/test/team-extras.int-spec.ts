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
import { ClsService } from 'nestjs-cls';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { StorageService } from '../src/storage/storage.service';
import { LeadRotationService } from '../src/team/rotation/lead-rotation.service';
import { TeamTargetsService } from '../src/team/targets/team-targets.service';
import { FakeStorageService } from './fakes/fake-storage.service';
import { waitForLockWaiters } from './wait-for-lock-waiters';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

describe('Team Extras Endpoints (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let port: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;
  let app: INestApplication;
  let ownerPool: Pool;
  let clsService: ClsService;
  let leadRotationService: LeadRotationService;
  let teamTargetsService: TeamTargetsService;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');
  const seedPassword = crypto.randomBytes(16).toString('hex');

  let cairoBroker1Token: string;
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

    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-team-extras-int-'));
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

    // Give seeded agents deterministic createdAt timestamps for round-robin tests
    await ownerPool.query(`
      UPDATE users SET "createdAt" = '2026-01-01T00:00:00Z' WHERE id = 'usr-cairo-leader';
      UPDATE users SET "createdAt" = '2026-01-02T00:00:00Z' WHERE id = 'usr-cairo-broker-1';
      UPDATE users SET "createdAt" = '2026-01-03T00:00:00Z' WHERE id = 'usr-cairo-broker-2';
      UPDATE users SET "createdAt" = '2026-01-01T00:00:00Z' WHERE id = 'usr-alex-leader';
      UPDATE users SET "createdAt" = '2026-01-02T00:00:00Z' WHERE id = 'usr-alex-broker-1';
      UPDATE users SET "createdAt" = '2026-01-03T00:00:00Z' WHERE id = 'usr-alex-broker-2';
    `);

    // Seed a TEAM_LEADER who leads no team
    const passwordHash = await bcrypt.hash(seedPassword, 10);
    await ownerPool.query(
      `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "brokerageId", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'TEAM_LEADER', 'SENIOR', true, 'brk-cairo-prime-1', '2026-01-04T00:00:00Z', NOW())`,
      [
        'usr-cairo-no-team-tl',
        'noteam.leader.cairo@brokeriq.com',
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

    clsService = app.get(ClsService);
    leadRotationService = app.get(LeadRotationService);
    teamTargetsService = app.get(TeamTargetsService);

    cairoBroker1Token = await loginUser('broker1.cairo@brokeriq.com');
    cairoLeaderToken = await loginUser('leader.cairo@brokeriq.com');
    alexLeaderToken = await loginUser('leader.alex@brokeriq.com');
    noTeamLeaderToken = await loginUser('noteam.leader.cairo@brokeriq.com');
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
    brokerageId?: string;
    assignedToId: string;
    assignedAt?: Date;
    assignedManually?: boolean;
    status?: string;
    preferredAreas?: string[];
  }) => {
    await ownerPool.query(
      `INSERT INTO leads (
         id, "fullName", "phoneEncrypted", "phoneHash", status, priority,
         "preferredAreas", "brokerageId", "assignedToId", "assignedAt",
         "assignedManually", "createdAt", "updatedAt"
       )
       SELECT
         $1, 'Test Extras Lead', "phoneEncrypted", "phoneHash", $2::"LeadStatus", 'MEDIUM',
         $3::text[], $4, $5, $6, $7, NOW(), NOW()
       FROM leads WHERE id = 'clh1cairo0001000000000001'`,
      [
        opts.id,
        opts.status ?? 'NEW',
        opts.preferredAreas ?? ['New Cairo'],
        opts.brokerageId ?? 'brk-cairo-prime-1',
        opts.assignedToId,
        (opts.assignedAt ?? new Date()).toISOString(),
        opts.assignedManually ?? false,
      ],
    );
  };

  describe('Targets (GET & PUT /api/v1/team/targets)', () => {
    it('GET returns leader + active members with closed deals from seeded deals', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/team/targets')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);

      expect(res.body.teamTarget).toBe(48);
      expect(res.body.salesValue).toBe(360000000);
      expect(res.body.setBy).toBe('Sales manager');
      expect(res.body.savedAt).toEqual(expect.any(String));
      expect(res.body.quarter).toEqual({
        label: expect.stringMatching(/^Q[1-4] \d{4}$/),
        start: expect.any(String),
        end: expect.any(String),
      });
      expect(res.body.rows).toHaveLength(3);
      expect(res.body.totals.target).toBe(48);
      expect(res.body.totals.closed).toBe(1);

      const byId = new Map<string, any>(
        res.body.rows.map((r: any) => [r.userId, r]),
      );
      expect(byId.get('usr-cairo-leader')?.isYou).toBe(true);
      expect(byId.get('usr-cairo-broker-1')?.isYou).toBe(false);
      expect(byId.get('usr-cairo-broker-2')?.closed).toBe(1);
    });

    it('counts deal signed 2026-12-31 23:30 Cairo in Q4 2026 and excludes 2027-01-01 00:10 Cairo', async () => {
      const leadIn = 'clh1extq00000000000000001';
      const leadOut = 'clh1extq00000000000000002';
      const offIn = 'clh1extqoff00000000000001';
      const offOut = 'clh1extqoff00000000000002';
      const dealIn = 'clh1extqdeal0000000000001';
      const dealOut = 'clh1extqdeal0000000000002';

      // Ensure Q4 2026 TeamTarget exists regardless of the test runner's current clock
      const insertedTeamTarget = await ownerPool.query(
        `INSERT INTO team_targets (id, "brokerageId", "teamId", "quarterStart", "dealsTarget", "salesValueEgp", "setByLabel", "createdAt", "updatedAt")
         VALUES ('clh1extq4tt00000000000001', 'brk-cairo-prime-1', 'team-cairo-prime', '2026-10-01', 48, 360000000, 'Sales manager', NOW(), NOW())
         ON CONFLICT ("teamId", "quarterStart") DO NOTHING
         RETURNING id`,
      );

      try {
        await insertTestLead({
          id: leadIn,
          assignedToId: 'usr-cairo-broker-1',
          status: 'WON',
        });
        await insertTestLead({
          id: leadOut,
          assignedToId: 'usr-cairo-broker-1',
          status: 'WON',
        });

        await ownerPool.query(
          `INSERT INTO offers (id, "brokerageId", "leadId", "propertyId", "createdById", version, "areaSqm", "totalPrice", "downPaymentAmount", "installmentYears", status, "updatedAt")
           VALUES
             ($1, 'brk-cairo-prime-1', $3, 'clh1cairoprop000000000001', 'usr-cairo-broker-1', 1, 150, 8000000, 1600000, 6, 'ACCEPTED', NOW()),
             ($2, 'brk-cairo-prime-1', $4, 'clh1cairoprop000000000001', 'usr-cairo-broker-1', 1, 150, 8000000, 1600000, 6, 'ACCEPTED', NOW())`,
          [offIn, offOut, leadIn, leadOut],
        );

        await ownerPool.query(
          `INSERT INTO deals (id, "brokerageId", "leadId", "offerId", "propertyId", "closedById", "signedAt", "finalPrice", "downPaymentAmount", "installmentYears", "updatedAt")
           VALUES
             ($1, 'brk-cairo-prime-1', $3, $5, 'clh1cairoprop000000000001', 'usr-cairo-broker-1', '2026-12-31T21:30:00Z', 8000000, 1600000, 6, NOW()),
             ($2, 'brk-cairo-prime-1', $4, $6, 'clh1cairoprop000000000001', 'usr-cairo-broker-1', '2026-12-31T22:10:00Z', 8000000, 1600000, 6, NOW())`,
          [dealIn, dealOut, leadIn, leadOut, offIn, offOut],
        );

        const q4View = await clsService.run(() => {
          clsService.set('brokerageId', 'brk-cairo-prime-1');
          return teamTargetsService.getTargets(
            { id: 'usr-cairo-leader', brokerageId: 'brk-cairo-prime-1' },
            new Date('2026-12-15T12:00:00+02:00'),
          );
        });

        const broker1Row = q4View.rows.find(
          (r) => r.userId === 'usr-cairo-broker-1',
        );
        expect(broker1Row?.closed).toBe(1);
      } finally {
        await ownerPool.query(`DELETE FROM deals WHERE id IN ($1, $2)`, [
          dealIn,
          dealOut,
        ]);
        await ownerPool.query(`DELETE FROM offers WHERE id IN ($1, $2)`, [
          offIn,
          offOut,
        ]);
        await ownerPool.query(`DELETE FROM leads WHERE id IN ($1, $2)`, [
          leadIn,
          leadOut,
        ]);
        if (insertedTeamTarget.rows.length > 0) {
          await ownerPool.query(`DELETE FROM team_targets WHERE id = $1`, [
            insertedTeamTarget.rows[0].id,
          ]);
        }
      }
    });

    it('PUT valid split updates rows and savedAt; rejects SPLIT_MISMATCH, missing member, foreign id, and deactivated member', async () => {
      const beforeRes = await request(app.getHttpServer())
        .get('/api/v1/team/targets')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(200);
      const originalRows = beforeRes.body.rows.map((r: any) => ({
        userId: r.userId,
        target: r.target,
      }));

      try {
        // Valid PUT
        const saveRes = await request(app.getHttpServer())
          .put('/api/v1/team/targets')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({
            rows: [
              { userId: 'usr-cairo-leader', target: 8 },
              { userId: 'usr-cairo-broker-1', target: 20 },
              { userId: 'usr-cairo-broker-2', target: 20 },
            ],
          })
          .expect(200);

        expect(saveRes.body.savedAt).toEqual(expect.any(String));
        const savedMap = new Map(
          saveRes.body.rows.map((r: any) => [r.userId, r.target]),
        );
        expect(savedMap.get('usr-cairo-leader')).toBe(8);
        expect(savedMap.get('usr-cairo-broker-1')).toBe(20);
        expect(savedMap.get('usr-cairo-broker-2')).toBe(20);

        // Sum != 48 -> 400 SPLIT_MISMATCH with total
        const mismatchRes = await request(app.getHttpServer())
          .put('/api/v1/team/targets')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({
            rows: [
              { userId: 'usr-cairo-leader', target: 10 },
              { userId: 'usr-cairo-broker-1', target: 10 },
              { userId: 'usr-cairo-broker-2', target: 10 },
            ],
          })
          .expect(400);
        expect(mismatchRes.body.code).toBe('SPLIT_MISMATCH');
        expect(mismatchRes.body.total).toBe(30);
        expect(mismatchRes.body.teamTarget).toBe(48);

        // Missing member -> 400
        await request(app.getHttpServer())
          .put('/api/v1/team/targets')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({
            rows: [
              { userId: 'usr-cairo-leader', target: 24 },
              { userId: 'usr-cairo-broker-1', target: 24 },
            ],
          })
          .expect(400);

        // Foreign user id -> 404
        await request(app.getHttpServer())
          .put('/api/v1/team/targets')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({
            rows: [
              { userId: 'usr-cairo-leader', target: 16 },
              { userId: 'usr-cairo-broker-1', target: 16 },
              { userId: 'usr-alex-broker-1', target: 16 },
            ],
          })
          .expect(404);

        // Member deactivated between GET and PUT -> 400, nothing written
        await ownerPool.query(
          `UPDATE users SET "isActive" = false WHERE id = 'usr-cairo-broker-2'`,
        );
        try {
          await request(app.getHttpServer())
            .put('/api/v1/team/targets')
            .set('Authorization', `Bearer ${cairoLeaderToken}`)
            .send({
              rows: [
                { userId: 'usr-cairo-leader', target: 10 },
                { userId: 'usr-cairo-broker-1', target: 19 },
                { userId: 'usr-cairo-broker-2', target: 19 },
              ],
            })
            .expect(400);
        } finally {
          await ownerPool.query(
            `UPDATE users SET "isActive" = true WHERE id = 'usr-cairo-broker-2'`,
          );
        }

        // Confirm previous saved split (8, 20, 20) was not overwritten
        const afterRejectRes = await request(app.getHttpServer())
          .get('/api/v1/team/targets')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(200);
        const afterRejectMap = new Map(
          afterRejectRes.body.rows.map((r: any) => [r.userId, r.target]),
        );
        expect(afterRejectMap.get('usr-cairo-broker-1')).toBe(20);
      } finally {
        await request(app.getHttpServer())
          .put('/api/v1/team/targets')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({ rows: originalRows })
          .expect(200);
      }
    });

    it('returns 404 NO_TEAM_TARGET when no target exists, 403 for broker, and isolates Alex TL from Cairo', async () => {
      const noTargetRes = await request(app.getHttpServer())
        .get('/api/v1/team/targets')
        .set('Authorization', `Bearer ${noTeamLeaderToken}`)
        .expect(404);
      expect(noTargetRes.body.code).toBe('NO_TEAM_TARGET');

      await request(app.getHttpServer())
        .get('/api/v1/team/targets')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);

      await request(app.getHttpServer())
        .put('/api/v1/team/targets')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ rows: [{ userId: 'usr-cairo-broker-1', target: 48 }] })
        .expect(403);

      // Alex TL sees only Alex rows, never Cairo
      const alexRes = await request(app.getHttpServer())
        .get('/api/v1/team/targets')
        .set('Authorization', `Bearer ${alexLeaderToken}`)
        .expect(200);
      expect(alexRes.body.rows.every((r: any) => r.userId.includes('alex'))).toBe(
        true,
      );

      // Alex TL trying to submit Cairo user IDs -> 404
      await request(app.getHttpServer())
        .put('/api/v1/team/targets')
        .set('Authorization', `Bearer ${alexLeaderToken}`)
        .send({
          rows: [
            { userId: 'usr-cairo-leader', target: 16 },
            { userId: 'usr-cairo-broker-1', target: 16 },
            { userId: 'usr-cairo-broker-2', target: 16 },
          ],
        })
        .expect(404);
    });
  });

  describe('Auto-Assign (POST /api/v1/team/leads/:id/auto-assign)', () => {
    const cleanupLead = async (leadId: string) => {
      await ownerPool.query(`DELETE FROM notifications WHERE "leadId" = $1`, [
        leadId,
      ]);
      await ownerPool.query(`DELETE FROM leads WHERE id = $1`, [leadId]);
      await ownerPool.query(
        `UPDATE brokerages SET "rotationCursorUserId" = NULL`,
      );
    };

    it('moves lead to next agent != previous owner, sets assignedManually=false, updates cursor, records activity & notifications', async () => {
      const leadId = 'clh1extauto00000000000001';
      try {
        await insertTestLead({
          id: leadId,
          assignedToId: 'usr-cairo-broker-1',
          assignedManually: true,
        });
        await ownerPool.query(
          `UPDATE brokerages SET "rotationCursorUserId" = 'usr-cairo-broker-1' WHERE id = 'brk-cairo-prime-1'`,
        );

        const res = await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${leadId}/auto-assign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(200);

        expect(res.body).toEqual({
          leadId,
          assignedTo: { id: 'usr-cairo-broker-2', fullName: 'Salma Mahmoud' },
          leftTeam: false,
        });

        const leadRow = await ownerPool.query(
          `SELECT "assignedToId", "assignedManually" FROM leads WHERE id = $1`,
          [leadId],
        );
        expect(leadRow.rows[0]).toEqual({
          assignedToId: 'usr-cairo-broker-2',
          assignedManually: false,
        });

        const brkRow = await ownerPool.query(
          `SELECT "rotationCursorUserId" FROM brokerages WHERE id = 'brk-cairo-prime-1'`,
        );
        expect(brkRow.rows[0].rotationCursorUserId).toBe('usr-cairo-broker-2');

        const actRows = await ownerPool.query(
          `SELECT type, "userId", "fromUserId", "toUserId" FROM activities WHERE "leadId" = $1`,
          [leadId],
        );
        expect(actRows.rows).toEqual([
          {
            type: 'LEAD_REASSIGNED',
            userId: 'usr-cairo-leader',
            fromUserId: 'usr-cairo-broker-1',
            toUserId: 'usr-cairo-broker-2',
          },
        ]);

        const notifRows = await ownerPool.query(
          `SELECT "userId", type, body FROM notifications WHERE "leadId" = $1 ORDER BY "userId" ASC`,
          [leadId],
        );
        expect(notifRows.rows).toEqual([
          {
            userId: 'usr-cairo-broker-1',
            type: 'LEAD_REASSIGNED_AWAY',
            body: 'Lead Test Extras Lead was reassigned to another team member',
          },
          {
            userId: 'usr-cairo-broker-2',
            type: 'LEAD_ASSIGNED',
            body: 'Lead Test Extras Lead was reassigned to you',
          },
        ]);
      } finally {
        await cleanupLead(leadId);
      }
    });

    it('sets leftTeam=true and uses leftTeam wording when picked agent is outside caller team', async () => {
      const leadId = 'clh1extauto00000000000002';
      const externalBrokerId = 'usr-cairo-ext-broker-1';
      const passwordHash = await bcrypt.hash(seedPassword, 10);

      try {
        await ownerPool.query(
          `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "brokerageId", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, 'BROKER', 'MID', true, 'brk-cairo-prime-1', '2026-01-05T00:00:00Z', NOW())`,
          [
            externalBrokerId,
            'ext.broker.cairo@brokeriq.com',
            passwordHash,
            'External Broker',
          ],
        );

        await insertTestLead({
          id: leadId,
          assignedToId: 'usr-cairo-broker-2',
        });
        // Cursor at usr-cairo-broker-2 -> next active after no-team-tl (2026-01-04) or cursor at usr-cairo-no-team-tl -> externalBrokerId
        await ownerPool.query(
          `UPDATE brokerages SET "rotationCursorUserId" = 'usr-cairo-no-team-tl' WHERE id = 'brk-cairo-prime-1'`,
        );

        const res = await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${leadId}/auto-assign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(200);

        expect(res.body).toEqual({
          leadId,
          assignedTo: { id: externalBrokerId, fullName: 'External Broker' },
          leftTeam: true,
        });

        const awayNotif = await ownerPool.query(
          `SELECT body FROM notifications WHERE "leadId" = $1 AND "userId" = 'usr-cairo-broker-2'`,
          [leadId],
        );
        expect(awayNotif.rows[0].body).toBe(
          'Lead Test Extras Lead was reassigned by your team leader',
        );
      } finally {
        await cleanupLead(leadId);
        await ownerPool.query(`DELETE FROM users WHERE id = $1`, [
          externalBrokerId,
        ]);
      }
    });

    it('returns 404 for WON lead, another team/brokerage lead, and 403 for broker', async () => {
      const wonLeadId = 'clh1extauto00000000000003';
      try {
        await insertTestLead({
          id: wonLeadId,
          assignedToId: 'usr-cairo-broker-1',
          status: 'WON',
        });

        await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${wonLeadId}/auto-assign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(404);

        // Another brokerage's lead
        await request(app.getHttpServer())
          .post('/api/v1/team/leads/clh1alex00001000000000001/auto-assign')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(404);

        // Another team (no-team TL)
        await request(app.getHttpServer())
          .post('/api/v1/team/leads/clh1cairo0001000000000001/auto-assign')
          .set('Authorization', `Bearer ${noTeamLeaderToken}`)
          .expect(404);

        // Broker role
        await request(app.getHttpServer())
          .post('/api/v1/team/leads/clh1cairo0001000000000001/auto-assign')
          .set('Authorization', `Bearer ${cairoBroker1Token}`)
          .expect(403);
      } finally {
        await cleanupLead(wonLeadId);
      }
    });

    it('returns 409 and leaves lead unchanged when only the owner is active in the brokerage', async () => {
      const leadId = 'clh1extauto00000000000004';
      try {
        await insertTestLead({
          id: leadId,
          assignedToId: 'usr-cairo-leader',
          assignedManually: true,
        });
        await ownerPool.query(
          `UPDATE users SET "isActive" = false WHERE "brokerageId" = 'brk-cairo-prime-1' AND id != 'usr-cairo-leader'`,
        );

        await request(app.getHttpServer())
          .post(`/api/v1/team/leads/${leadId}/auto-assign`)
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(409);

        const leadRow = await ownerPool.query(
          `SELECT "assignedToId", "assignedManually" FROM leads WHERE id = $1`,
          [leadId],
        );
        expect(leadRow.rows[0]).toEqual({
          assignedToId: 'usr-cairo-leader',
          assignedManually: true,
        });
      } finally {
        await ownerPool.query(
          `UPDATE users SET "isActive" = true WHERE "brokerageId" = 'brk-cairo-prime-1'`,
        );
        await cleanupLead(leadId);
      }
    });

    it('serializes concurrent auto-assign and rotateExpiredLeads on an expired fresh lead: exactly one LEAD_* activity and an owner', async () => {
      const leadId = 'clh1extauto00000000000005';
      const fixedNow = new Date();
      const twelveHoursAgo = new Date(fixedNow.getTime() - 12 * 3600_000);

      try {
        // Prevent pre-seeded fresh leads from participating in this rotation run
        await ownerPool.query(
          `UPDATE leads SET "assignedManually" = true WHERE id LIKE 'clh1cairo%' OR id LIKE 'clh1alex%'`,
        );
        await insertTestLead({
          id: leadId,
          assignedToId: 'usr-cairo-broker-1',
          assignedAt: twelveHoursAgo,
          assignedManually: false,
          status: 'NEW',
        });

        const lockClient = await ownerPool.connect();
        await lockClient.query('BEGIN');
        await lockClient.query(
          'SELECT id FROM leads WHERE id = $1 FOR UPDATE',
          [leadId],
        );

        let autoAssignPromise: Promise<request.Response>;
        let rotationPromise: Promise<void>;
        try {
          autoAssignPromise = request(app.getHttpServer())
            .post(`/api/v1/team/leads/${leadId}/auto-assign`)
            .set('Authorization', `Bearer ${cairoLeaderToken}`)
            .then((res) => res);
          rotationPromise = leadRotationService.rotateExpiredLeads(fixedNow);
          await waitForLockWaiters(ownerPool, 2);
        } finally {
          await lockClient.query('COMMIT');
          lockClient.release();
        }

        const [autoRes] = await Promise.all([
          autoAssignPromise!,
          rotationPromise!,
        ]);
        expect([200, 409]).toContain(autoRes.status);

        const leadRow = await ownerPool.query(
          `SELECT "assignedToId" FROM leads WHERE id = $1`,
          [leadId],
        );
        expect(leadRow.rows[0].assignedToId).toBeTruthy();
        expect(leadRow.rows[0].assignedToId).not.toBe('usr-cairo-broker-1');

        const actRows = await ownerPool.query(
          `SELECT type FROM activities WHERE "leadId" = $1 AND type IN ('LEAD_REASSIGNED', 'LEAD_WITHDRAWN')`,
          [leadId],
        );
        expect(actRows.rows).toHaveLength(1);
      } finally {
        await ownerPool.query(
          `UPDATE leads SET "assignedManually" = false WHERE id LIKE 'clh1cairo%' OR id LIKE 'clh1alex%'`,
        );
        await cleanupLead(leadId);
      }
    });
  });

  describe('Nudge (POST /api/v1/team/members/:userId/nudge)', () => {
    const cleanupNudges = async () => {
      await ownerPool.query(
        `DELETE FROM notifications WHERE type = 'NUDGE'`,
      );
    };

    afterEach(async () => {
      await cleanupNudges();
    });

    it('creates one NUDGE notification, returns 201, and rate-limits repeat within 10 minutes with 429', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/team/members/usr-cairo-broker-1/nudge')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({
          leadIds: ['clh1cairo0001000000000001'],
          note: 'Please call Ahmed today',
        })
        .expect(201);

      expect(res.body.sentAt).toEqual(expect.any(String));

      const notifRows = await ownerPool.query(
        `SELECT "userId", type, title, body, "leadId", "entityId" FROM notifications WHERE type = 'NUDGE'`,
      );
      expect(notifRows.rows).toEqual([
        {
          userId: 'usr-cairo-broker-1',
          type: 'NUDGE',
          title: 'Your team leader nudged you',
          body: 'Please call Ahmed today',
          leadId: 'clh1cairo0001000000000001',
          entityId: 'usr-cairo-leader',
        },
      ]);

      // Repeat within 10 minutes -> 429
      await request(app.getHttpServer())
        .post('/api/v1/team/members/usr-cairo-broker-1/nudge')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ note: 'Second nudge' })
        .expect(429);
    });

    it('serializes two concurrent nudges: exactly one 201 and one 429', async () => {
      const lockClient = await ownerPool.connect();
      await lockClient.query('BEGIN');
      await lockClient.query(
        `SELECT id FROM users WHERE id = 'usr-cairo-broker-1' FOR NO KEY UPDATE`,
      );

      const racePending = Promise.all([
        request(app.getHttpServer())
          .post('/api/v1/team/members/usr-cairo-broker-1/nudge')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({
            leadIds: [
              'clh1cairo0001000000000001',
              'clh1cairo0001000000000002',
            ],
          }),
        request(app.getHttpServer())
          .post('/api/v1/team/members/usr-cairo-broker-1/nudge')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .send({
            leadIds: [
              'clh1cairo0001000000000001',
              'clh1cairo0001000000000002',
            ],
          }),
      ]);

      try {
        await waitForLockWaiters(ownerPool, 2);
      } finally {
        await lockClient.query('COMMIT');
        lockClient.release();
      }

      const [r1, r2] = await racePending;
      expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([201, 429]);

      const notifRows = await ownerPool.query(
        `SELECT "leadId", body FROM notifications WHERE type = 'NUDGE'`,
      );
      expect(notifRows.rows).toEqual([
        { leadId: null, body: 'About 2 leads' },
      ]);
    });

    it('returns 404 when lead is not assigned to member or user is not an active team member, and 403 for broker', async () => {
      // Lead belongs to broker2, not broker1
      await request(app.getHttpServer())
        .post('/api/v1/team/members/usr-cairo-broker-1/nudge')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ leadIds: ['clh1cairo0001000000000007'] })
        .expect(404);

      // Non-member (another brokerage)
      await request(app.getHttpServer())
        .post('/api/v1/team/members/usr-alex-broker-1/nudge')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ note: 'Hi' })
        .expect(404);

      // Non-member (outside team in same brokerage)
      await request(app.getHttpServer())
        .post('/api/v1/team/members/usr-cairo-no-team-tl/nudge')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .send({ note: 'Hi' })
        .expect(404);

      // Broker role
      await request(app.getHttpServer())
        .post('/api/v1/team/members/usr-cairo-broker-1/nudge')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .send({ note: 'Hi' })
        .expect(403);
    });
  });

  describe('Suggested Brokers (GET /api/v1/team/leads/:id/suggested-brokers)', () => {
    it('excludes owner and leader, caps at 3, sorts by fit desc, and flags overCapacity at >= 25 open leads', async () => {
      const passwordHash = await bcrypt.hash(seedPassword, 10);
      const extraBrokers = [
        'usr-cairo-sug-b3',
        'usr-cairo-sug-b4',
        'usr-cairo-sug-b5',
      ];
      const insertedLeadIds: string[] = [];

      try {
        for (let i = 0; i < extraBrokers.length; i++) {
          await ownerPool.query(
            `INSERT INTO users (id, email, "passwordHash", "fullName", role, seniority, "isActive", "teamId", "brokerageId", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, 'BROKER', 'MID', true, 'team-cairo-prime', 'brk-cairo-prime-1', NOW(), NOW())`,
            [
              extraBrokers[i],
              `sug.b${i + 3}.cairo@brokeriq.com`,
              passwordHash,
              `Suggested Broker ${i + 3}`,
            ],
          );
        }

        // Give usr-cairo-sug-b3 25 open leads -> overCapacity = true
        for (let i = 0; i < 25; i++) {
          const leadId = `clh1extsug0000000000000${String(i).padStart(2, '0')}`;
          insertedLeadIds.push(leadId);
          await insertTestLead({
            id: leadId,
            assignedToId: 'usr-cairo-sug-b3',
            status: 'CONTACTED',
          });
        }

        // Lead clh1cairo0001000000000001 is owned by usr-cairo-broker-1
        const res = await request(app.getHttpServer())
          .get('/api/v1/team/leads/clh1cairo0001000000000001/suggested-brokers')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(200);

        expect(res.body.length).toBeLessThanOrEqual(3);
        expect(res.body.length).toBe(3);

        const returnedIds = res.body.map((b: any) => b.userId);
        expect(returnedIds).not.toContain('usr-cairo-broker-1'); // owner excluded
        expect(returnedIds).not.toContain('usr-cairo-leader'); // leader excluded

        for (let i = 1; i < res.body.length; i++) {
          expect(res.body[i - 1].fit).toBeGreaterThanOrEqual(res.body[i].fit);
        }

        // Also check overCapacity=true when querying a lead owned by broker-2 so sug-b3 appears in top 3 or check directly
        const resAll = await request(app.getHttpServer())
          .get('/api/v1/team/leads/clh1cairo0001000000000007/suggested-brokers')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(200);
        expect(resAll.body).toHaveLength(3);

        // Temporarily deactivate b4 & b5 so sug-b3 is guaranteed in the top 3 and verify overCapacity=true
        await ownerPool.query(
          `UPDATE users SET "isActive" = false WHERE id IN ('usr-cairo-sug-b4', 'usr-cairo-sug-b5')`,
        );
        const resWithOverCap = await request(app.getHttpServer())
          .get('/api/v1/team/leads/clh1cairo0001000000000001/suggested-brokers')
          .set('Authorization', `Bearer ${cairoLeaderToken}`)
          .expect(200);

        const overCapEntry = resWithOverCap.body.find(
          (b: any) => b.userId === 'usr-cairo-sug-b3',
        );
        expect(overCapEntry).toBeDefined();
        expect(overCapEntry.active).toBe(25);
        expect(overCapEntry.capacity).toBe(25);
        expect(overCapEntry.overCapacity).toBe(true);
      } finally {
        if (insertedLeadIds.length > 0) {
          await ownerPool.query(`DELETE FROM leads WHERE id = ANY($1::text[])`, [
            insertedLeadIds,
          ]);
        }
        await ownerPool.query(`DELETE FROM users WHERE id = ANY($1::text[])`, [
          extraBrokers,
        ]);
      }
    });

    it('returns 404 for another team/brokerage lead and 403 for broker', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/team/leads/clh1alex00001000000000001/suggested-brokers')
        .set('Authorization', `Bearer ${cairoLeaderToken}`)
        .expect(404);

      await request(app.getHttpServer())
        .get('/api/v1/team/leads/clh1cairo0001000000000001/suggested-brokers')
        .set('Authorization', `Bearer ${noTeamLeaderToken}`)
        .expect(404);

      await request(app.getHttpServer())
        .get('/api/v1/team/leads/clh1cairo0001000000000001/suggested-brokers')
        .set('Authorization', `Bearer ${cairoBroker1Token}`)
        .expect(403);
    });
  });
});
