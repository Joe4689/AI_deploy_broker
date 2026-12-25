import { randomBytes } from 'node:crypto';

// Importing AppModule runs env validation at import time, before a suite's beforeAll can set
// its real values (integration suites then point at their embedded Postgres). CI has no .env
// file: provide throwaway values for anything not already set. Nothing here is contacted.
const defaults: Record<string, string> = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://e2e:e2e@127.0.0.1:5432/e2e',
  DATABASE_ADMIN_URL: 'postgresql://e2e:e2e@127.0.0.1:5432/e2e',
  JWT_SECRET: randomBytes(32).toString('hex'),
  FIELD_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
  NOTIFICATIONS_SCHEDULER_ENABLED: 'false',
};

for (const [key, value] of Object.entries(defaults)) {
  process.env[key] ??= value;
}
