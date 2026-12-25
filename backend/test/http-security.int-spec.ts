import { ChildProcess, execSync, spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { Pool } from 'pg';

import EmbeddedPostgresPkg from 'embedded-postgres';
const EmbeddedPostgres =
  (EmbeddedPostgresPkg as any).default ?? EmbeddedPostgresPkg;

async function getFreePort(): Promise<number> {
  const srv = net.createServer();
  await new Promise((resolve) => srv.listen(0, resolve));
  const port = (srv.address() as net.AddressInfo).port;
  await new Promise((resolve) => srv.close(resolve));
  return port;
}

async function waitForHealth(baseUrl: string, maxWaitMs = 20000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) return;
    } catch {
      // Server not ready yet, wait and retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server at ${baseUrl} failed to respond to health check within ${maxWaitMs}ms`);
}

describe('HTTP Security & Rate Limiting Process-Level (Integration)', () => {
  let pg: any;
  let dbDir: string;
  let pgPort: number;
  let superuserUrl: string;
  let ownerUrl: string;
  let appUrl: string;

  let testChild: ChildProcess | undefined;
  let prodChild: ChildProcess | undefined;
  let testPort: number;
  let prodPort: number;

  const ownerPassword = crypto.randomBytes(16).toString('hex');
  const appPassword = crypto.randomBytes(16).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const encKey = crypto.randomBytes(32).toString('base64');
  const blindKey = crypto.randomBytes(32).toString('base64');

  beforeAll(async () => {
    // 1. Boot embedded Postgres with SSL certificate enabled
    pgPort = await getFreePort();
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brokeriq-sec-int-'));

    pg = new EmbeddedPostgres({
      databaseDir: dbDir,
      port: pgPort,
      persistent: false,
      onLog: () => {},
      onError: () => {},
    });
    await pg.initialise();

    // Enable SSL on embedded Postgres
    execSync(
      `openssl req -new -x509 -days 365 -nodes -text -out "${dbDir}/server.crt" -keyout "${dbDir}/server.key" -subj '/CN=127.0.0.1'`,
      { stdio: 'ignore' },
    );
    fs.chmodSync(`${dbDir}/server.key`, 0o600);
    fs.appendFileSync(`${dbDir}/postgresql.conf`, '\nssl = on\n');

    await pg.start();

    superuserUrl = `postgresql://postgres:password@127.0.0.1:${pgPort}/postgres?schema=public`;
    ownerUrl = `postgresql://brokeriq_owner:${ownerPassword}@127.0.0.1:${pgPort}/postgres?schema=public`;
    appUrl = `postgresql://brokeriq_app_login:${appPassword}@127.0.0.1:${pgPort}/postgres?schema=public`;

    // 2. Setup owner role & database permissions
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

    // 3. Run migrations as owner
    execSync('npx prisma migrate deploy', {
      env: {
        ...process.env,
        DATABASE_ADMIN_URL: ownerUrl,
        DATABASE_URL: ownerUrl,
      },
      stdio: 'ignore',
    });

    // 4. Create app login role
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

    // 5. Spawn test child process (NODE_ENV=test, TRUST_PROXY=1)
    testPort = await getFreePort();
    const backendRoot = process.cwd();
    const mainJsPath = path.join(backendRoot, 'dist', 'main.js');

    testChild = spawn('node', [mainJsPath], {
      cwd: backendRoot,
      env: {
        ...process.env,
        PORT: String(testPort),
        DATABASE_URL: appUrl,
        DATABASE_ADMIN_URL: ownerUrl,
        NODE_ENV: 'test',
        TRUST_PROXY: '1',
        JWT_SECRET: jwtSecret,
        FIELD_ENCRYPTION_KEY: encKey,
        BLIND_INDEX_KEY: blindKey,
        JWT_EXPIRES_IN: '15m',
        JWT_ISSUER: 'brokeriq-api',
        JWT_AUDIENCE: 'brokeriq-mobile',
        REFRESH_TOKEN_TTL_DAYS: '30',
        LOGIN_MAX_ATTEMPTS: '5',
        LOGIN_LOCK_MINUTES: '15',
        CORS_ORIGINS: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    await waitForHealth(`http://127.0.0.1:${testPort}`);

    // 6. Spawn production child process (NODE_ENV=production, TRUST_PROXY=1)
    prodPort = await getFreePort();
    prodChild = spawn('node', [mainJsPath], {
      cwd: backendRoot,
      env: {
        ...process.env,
        PORT: String(prodPort),
        DATABASE_URL: `${appUrl}&sslmode=require`,
        DATABASE_ADMIN_URL: `${ownerUrl}&sslmode=require`,
        NODE_ENV: 'production',
        TRUST_PROXY: '1',
        NODE_TLS_REJECT_UNAUTHORIZED: '0',
        JWT_SECRET: jwtSecret,
        FIELD_ENCRYPTION_KEY: encKey,
        BLIND_INDEX_KEY: blindKey,
        JWT_EXPIRES_IN: '15m',
        JWT_ISSUER: 'brokeriq-api',
        JWT_AUDIENCE: 'brokeriq-mobile',
        REFRESH_TOKEN_TTL_DAYS: '30',
        LOGIN_MAX_ATTEMPTS: '5',
        LOGIN_LOCK_MINUTES: '15',
        CORS_ORIGINS: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    await waitForHealth(`http://127.0.0.1:${prodPort}`);
  }, 90000);

  afterAll(async () => {
    if (testChild) {
      testChild.kill('SIGKILL');
    }
    if (prodChild) {
      prodChild.kill('SIGKILL');
    }
    if (pg) {
      await pg.stop();
    }
    if (dbDir && fs.existsSync(dbDir)) {
      fs.rmSync(dbDir, { recursive: true, force: true });
    }
  });

  describe('Process with NODE_ENV=test', () => {
    it('(a) 6th POST /api/v1/auth/login within a minute returns 429 via @nestjs/throttler', async () => {
      const loginPayload = JSON.stringify({
        email: 'nobody@brokeriq.com',
        password: 'wrong-password',
      });

      // 5 requests allowed
      for (let i = 0; i < 5; i++) {
        const res = await fetch(`http://127.0.0.1:${testPort}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: loginPayload,
        });
        expect(res.status).toBe(401);
      }

      // 6th request within the minute window is rate-limited
      const throttledRes = await fetch(
        `http://127.0.0.1:${testPort}/api/v1/auth/login`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: loginPayload,
        },
      );
      expect(throttledRes.status).toBe(429);
      const body = await throttledRes.json();
      expect(body.statusCode).toBe(429);
      expect(body.message).toContain('ThrottlerException');
    });

    it('(b) helmet headers are present on HTTP responses', async () => {
      const res = await fetch(`http://127.0.0.1:${testPort}/api/v1/health`);
      expect(res.status).toBe(200);

      const hsts = res.headers.get('strict-transport-security');
      expect(hsts).toBeDefined();
      expect(hsts).toContain('max-age=31536000');
      expect(hsts).toContain('includeSubDomains');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    });

    it('(c) a 200kb JSON body returns 413 Payload Too Large', async () => {
      const largePayload = JSON.stringify({
        email: 'oversize@brokeriq.com',
        password: 'a'.repeat(200 * 1024),
      });

      const res = await fetch(`http://127.0.0.1:${testPort}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: largePayload,
      });

      expect(res.status).toBe(413);
      const body = await res.json();
      expect(body.statusCode).toBe(413);
      expect(body.message).toBe('Payload too large');
    });
  });

  describe('Process with NODE_ENV=production & TRUST_PROXY=1', () => {
    it('(d) request with no X-Forwarded-Proto: https gets 403, with X-Forwarded-Proto: https gets non-403, and /health always allowed', async () => {
      // 1. Health check is exempted and always returns 200
      const healthRes = await fetch(
        `http://127.0.0.1:${prodPort}/api/v1/health`,
      );
      expect(healthRes.status).toBe(200);
      const healthBody = await healthRes.json();
      expect(healthBody).toEqual({ status: 'ok' });

      // 2. Request without X-Forwarded-Proto: https receives 403 Forbidden
      const unencryptedRes = await fetch(
        `http://127.0.0.1:${prodPort}/api/v1/auth/login`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            email: 'test@brokeriq.com',
            password: 'Password123!',
          }),
        },
      );
      expect(unencryptedRes.status).toBe(403);
      const unencryptedBody = await unencryptedRes.json();
      expect(unencryptedBody).toEqual({
        statusCode: 403,
        message: 'HTTPS is required',
        error: 'Forbidden',
      });

      // 3. Request WITH X-Forwarded-Proto: https passes HTTPS check (returns 401 for bad login, NOT 403)
      const httpsRes = await fetch(
        `http://127.0.0.1:${prodPort}/api/v1/auth/login`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-proto': 'https',
          },
          body: JSON.stringify({
            email: 'test@brokeriq.com',
            password: 'Password123!',
          }),
        },
      );
      expect(httpsRes.status).toBe(401);
    });
  });
});
