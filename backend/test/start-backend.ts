import { execSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import EmbeddedPostgresPkg from 'embedded-postgres';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { StorageService } from '../src/storage/storage.service';
import { FakeStorageService } from './fakes/fake-storage.service';

const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

export interface TestBackend {
  app: INestApplication;
  /** Owns the tables, so row-level security does not apply to it. */
  ownerPool: Pool;
  /** Another server on the same database. */
  startApp: (settings?: Record<string, unknown>) => Promise<INestApplication>;
  login: (email: string) => Promise<string>;
  stop: () => Promise<void>;
}

/** A migrated and seeded PostgreSQL with the backend in front of it. */
export async function startBackend(
  settings: Record<string, unknown>,
): Promise<TestBackend> {
  const secret = () => crypto.randomBytes(16).toString('hex');
  const [ownerPassword, appPassword, seedPassword] = [
    secret(),
    secret(),
    secret(),
  ];
  const port = await findFreePort();
  const url = (user: string, password: string) =>
    `postgresql://${user}:${password}@127.0.0.1:${port}/postgres?schema=public`;
  const ownerUrl = url('brokeriq_owner', ownerPassword);
  const appUrl = url('brokeriq_app_login', appPassword);

  const databaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-int-'));
  const pg = new EmbeddedPostgres({
    databaseDir,
    port,
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();

  const superuserPool = new Pool({
    connectionString: url('postgres', 'password'),
  });
  await superuserPool.query(`
    CREATE ROLE brokeriq_owner WITH LOGIN PASSWORD '${ownerPassword}' NOSUPERUSER NOBYPASSRLS CREATEROLE;
    GRANT ALL ON DATABASE postgres TO brokeriq_owner;
    ALTER SCHEMA public OWNER TO brokeriq_owner;
  `);
  await superuserPool.end();

  const env = {
    DATABASE_URL: appUrl,
    DATABASE_ADMIN_URL: ownerUrl,
    JWT_SECRET: crypto.randomBytes(32).toString('hex'),
    FIELD_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64'),
    BLIND_INDEX_KEY: crypto.randomBytes(32).toString('base64'),
    SEED_USER_PASSWORD: seedPassword,
    NOTIFICATIONS_SCHEDULER_ENABLED: 'false',
    NODE_ENV: 'test',
  };
  Object.assign(process.env, env);
  // Jest gives process.env to this file only, so child processes get it by hand
  const runPrisma = (command: string) =>
    execSync(`npx prisma ${command}`, {
      env: { ...process.env },
      stdio: 'pipe',
    });
  runPrisma('migrate deploy');
  const ownerPool = new Pool({ connectionString: ownerUrl });
  // Without a listener, an idle connection cut by pg.stop() fails the whole test file
  ownerPool.on('error', () => undefined);
  await ownerPool.query(`
    CREATE ROLE brokeriq_app_login WITH LOGIN PASSWORD '${appPassword}';
    GRANT brokeriq_app TO brokeriq_app_login;
  `);
  runPrisma('db seed');

  const apps: INestApplication[] = [];
  const startApp = async (extra: Record<string, unknown> = {}) => {
    const config: Record<string, unknown> = {
      ...env,
      NOTIFICATIONS_SCHEDULER_ENABLED: false,
      JWT_EXPIRES_IN: '15m',
      JWT_ISSUER: 'brokeriq-api',
      JWT_AUDIENCE: 'brokeriq-mobile',
      REFRESH_TOKEN_TTL_DAYS: 30,
      LOGIN_MAX_ATTEMPTS: 5,
      LOGIN_LOCK_MINUTES: 15,
      TRUST_PROXY: 0,
      ...settings,
      ...extra,
    };
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue({
        get: (key: string, fallback?: unknown) => config[key] ?? fallback,
      })
      .overrideProvider(StorageService)
      .useClass(FakeStorageService)
      .compile();
    const app = fixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.listen(0);
    apps.push(app);
    return app;
  };
  const app = await startApp();

  return {
    app,
    ownerPool,
    startApp,
    login: async (email) => {
      const { body } = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: seedPassword })
        .expect(200);
      return body.accessToken as string;
    },
    stop: async () => {
      await Promise.all(apps.map((one) => one.close()));
      await ownerPool.end();
      await pg.stop();
      fs.rmSync(databaseDir, { recursive: true, force: true });
    },
  };
}

async function findFreePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
