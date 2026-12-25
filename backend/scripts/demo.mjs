// Local demo: boots a throwaway PostgreSQL (embedded-postgres, already a dev dependency),
// applies the migrations, seeds the demo brokerages, and runs the built API with Swagger.
// Nothing is installed system-wide, and every run starts from a fresh seed. Only the cost of AI calls
// is kept, in backend/.demo/ai-calls.json, since that money was really spent.
//
//   npm run demo                      -> http://localhost:3000/api/docs
//   PORT=4000 npm run demo            -> another API port
//   DEMO_PASSWORD=... npm run demo    -> choose the seeded users' password (else a random one)
//
// Contract uploads answer 503 unless STORAGE_* variables are set (see .env.example).

import { execSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgresPkg from 'embedded-postgres';
import pg from 'pg';

const EmbeddedPostgres = EmbeddedPostgresPkg.default ?? EmbeddedPostgresPkg;
const backendDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = join(backendDir, '..');
const m1Dir = join(repoDir, 'ml', 'm1-fastapi');
const m1Python =
  process.platform === 'win32'
    ? join(m1Dir, '.venv', 'Scripts', 'python.exe')
    : join(m1Dir, '.venv', 'bin', 'python');
const m1EnvFile = join(m1Dir, '.env');
const aiCallsFile = join(backendDir, '.demo', 'ai-calls.json');
const AI_CALLS_SAVE_MS = 1_000;
const apiPort = Number(process.env.PORT ?? 3000);

const freePort = () =>
  new Promise((resolve, reject) => {
    const srv = createServer();
    srv.on('error', reject);
    srv.listen(0, () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });

const waitForHealthz = async (url, proc, timeoutMs = 30_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) return false;
    try {
      const res = await fetch(`${url}/healthz`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) return true;
    } catch {
      // M1 still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
};

// Generated per run; hex keeps them safe inside SQL and URLs
const secret = (bytes = 16) => randomBytes(bytes).toString('hex');
const ownerPassword = secret();
const appPassword = secret();
const userPassword = process.env.DEMO_PASSWORD ?? `Demo-${secret(6)}`;

const mainJs = join(backendDir, 'dist', 'main.js');
if (!existsSync(mainJs)) {
  console.error(`Build output not found at ${mainJs}. Run "npm run build" first.`);
  process.exit(1);
}

const dbDir = mkdtempSync(join(tmpdir(), 'brokeriq-demo-'));
const dbPort = await freePort();
const db = new EmbeddedPostgres({
  databaseDir: dbDir,
  port: dbPort,
  persistent: false,
  onLog: () => {},
  onError: () => {},
});

let savedAiCalls = 0;
const restoreAiCalls = async (pool) => {
  if (!existsSync(aiCallsFile)) return;
  const { rowCount } = await pool.query(
    `INSERT INTO ai_calls SELECT * FROM json_populate_recordset(NULL::ai_calls, $1)`,
    [await readFile(aiCallsFile, 'utf8')],
  );
  savedAiCalls = rowCount;
};
const saveAiCalls = async (pool) => {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS count, json_agg(c ORDER BY "calledAt")::text AS calls FROM ai_calls c`,
  );
  const [{ count, calls }] = rows;
  if (count <= savedAiCalls) return;
  await mkdir(dirname(aiCallsFile), { recursive: true });
  // Written beside it first, so stopping halfway cannot damage the history
  await writeFile(`${aiCallsFile}.tmp`, calls);
  await rename(`${aiCallsFile}.tmp`, aiCallsFile);
  savedAiCalls = count;
};

let api;
let m1Proc;
let ownerPool;
let saveTimer;
// Saved all the time and not at the end: Ctrl+C stops the database at once
const keepSavingAiCalls = () => {
  saveTimer = setTimeout(async () => {
    try {
      await saveAiCalls(ownerPool);
    } catch (err) {
      if (!shuttingDown) console.error('The AI costs could not be saved:', err.message);
    }
    if (!shuttingDown) keepSavingAiCalls();
  }, AI_CALLS_SAVE_MS);
};
let shuttingDown = false;
const shutdown = async (code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (api && api.exitCode === null) api.kill('SIGTERM');
  if (m1Proc && m1Proc.exitCode === null) m1Proc.kill('SIGTERM');
  clearTimeout(saveTimer);
  try {
    await db.stop();
  } catch {
    // already stopped
  }
  rmSync(dbDir, { recursive: true, force: true });
  process.exit(code);
};
process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));

try {
  console.log('Starting a temporary PostgreSQL...');
  await db.initialise();
  await db.start();

  const host = `127.0.0.1:${dbPort}/postgres?schema=public`;
  const superuserUrl = `postgresql://postgres:password@${host}`;
  const ownerUrl = `postgresql://brokeriq_owner:${ownerPassword}@${host}`;
  const appUrl = `postgresql://brokeriq_app_login:${appPassword}@${host}`;

  // Same roles as production: a non-superuser owner runs migrations, the API connects as a
  // separate login role so row-level security applies to it
  const superuser = new pg.Pool({ connectionString: superuserUrl });
  await superuser.query(`
    CREATE ROLE brokeriq_owner WITH LOGIN PASSWORD '${ownerPassword}' NOSUPERUSER NOBYPASSRLS CREATEROLE;
    GRANT ALL ON DATABASE postgres TO brokeriq_owner;
    ALTER SCHEMA public OWNER TO brokeriq_owner;
  `);
  await superuser.end();

  const env = {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(apiPort),
    DATABASE_URL: appUrl,
    DATABASE_ADMIN_URL: ownerUrl,
    JWT_SECRET: secret(32),
    FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
    SEED_USER_PASSWORD: userPassword,
  };

  console.log('Applying migrations...');
  execSync('npx prisma migrate deploy', { cwd: backendDir, env, stdio: 'ignore' });

  ownerPool = new pg.Pool({ connectionString: ownerUrl });
  // The database stops while this pool is still open
  ownerPool.on('error', () => {});
  await ownerPool.query(`
    CREATE ROLE brokeriq_app_login WITH LOGIN PASSWORD '${appPassword}';
    GRANT brokeriq_app TO brokeriq_app_login;
  `);

  console.log('Seeding demo data...');
  execSync('npx prisma db seed', { cwd: backendDir, env, stdio: 'ignore' });
  execSync('npx ts-node prisma/demo-chats.ts', { cwd: backendDir, env, stdio: 'ignore' });

  await restoreAiCalls(ownerPool);
  keepSavingAiCalls();

  let m1StatusLine =
    'AI suggestions: off (create ml/m1-fastapi/.venv to enable; see ml/m1-fastapi/README.md)';
  // Off unless the local M1 started: ignore any M1_URL/M1_API_TOKEN exported in the shell
  let apiEnv = { ...env, M1_URL: '', M1_API_TOKEN: '' };

  if (existsSync(m1Python)) {
    const m1Port = await freePort();
    const m1Token = secret(24);
    const candidateUrl = `http://127.0.0.1:${m1Port}`;
    m1Proc = spawn(
      m1Python,
      [
        '-m',
        'uvicorn',
        'app.main:app',
        '--host',
        '127.0.0.1',
        '--port',
        String(m1Port),
        // Optional: the model settings and the OpenRouter key (see ml/m1-fastapi/.env.example)
        ...(existsSync(m1EnvFile) ? ['--env-file', m1EnvFile] : []),
      ],
      {
        cwd: m1Dir,
        env: { ...process.env, M1_API_TOKEN: m1Token },
        stdio: ['ignore', 'ignore', 'pipe'],
      },
    );
    m1Proc.on('error', () => {});
    // M1 logs no message text. Its last line says why it did not start, for example a missing key
    let m1LastLine = '';
    m1Proc.stderr.on('data', (chunk) => {
      const lines = String(chunk).trim().split('\n');
      m1LastLine = lines[lines.length - 1] || m1LastLine;
    });

    const ready = await waitForHealthz(candidateUrl, m1Proc);
    if (ready) {
      apiEnv = {
        ...env,
        M1_URL: candidateUrl,
        M1_API_TOKEN: m1Token,
        M1_TIMEOUT_MS: '20000',
      };
      const m1 = await (await fetch(`${candidateUrl}/healthz`)).json();
      const reader = `${m1.intent_provider} and ${m1.slot_provider}`;
      m1StatusLine = `AI suggestions: on (M1 at ${candidateUrl}, read by ${reader})`;
    } else {
      if (m1Proc.exitCode === null) m1Proc.kill('SIGTERM');
      m1Proc = undefined;
      m1StatusLine = `AI suggestions: off, M1 did not start (${m1LastLine || 'no answer'})`;
    }
  }

  api = spawn(process.execPath, [mainJs], {
    cwd: backendDir,
    env: apiEnv,
    stdio: 'inherit',
  });
  api.on('exit', (code) => void shutdown(code ?? 0));

  console.log(`
BrokerIQ demo is starting on http://localhost:${apiPort}
  Swagger UI : http://localhost:${apiPort}/api/docs
  Password   : ${userPassword}   (all seeded users)
  Brokers    : broker1.cairo@brokeriq.com, broker2.cairo@brokeriq.com
  Team leader: leader.cairo@brokeriq.com
  Other brokerage (for the isolation check): broker1.alex@brokeriq.com
  ${m1StatusLine}

In Swagger: POST /api/v1/auth/login, copy accessToken, click "Authorize".
Press Ctrl+C to stop; the temporary database is deleted. The AI costs are kept.
`);
} catch (err) {
  console.error('Demo failed to start:', err instanceof Error ? err.message : err);
  await shutdown(1);
}
