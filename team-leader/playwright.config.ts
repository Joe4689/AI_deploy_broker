import { defineConfig } from '@playwright/test';

// Browser tests on the real demo: a temporary database, the API, M1 with the free word list, and this app.
// They start everything themselves, so stop a running demo first. Needs the setup in docs/DEMO.md.
export const DEMO_PASSWORD = 'Demo-e2e-password-1';

export default defineConfig({
  testDir: './e2e',
  // The tests share one database, and each press changes it
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: 'http://localhost:5173',
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm run demo',
      cwd: '../backend',
      url: 'http://localhost:3000/api/docs',
      timeout: 120_000,
      gracefulShutdown: { signal: 'SIGINT', timeout: 10_000 },
      // Set here so that a key in ml/m1-fastapi/.env, or a real WhatsApp number, is never used by a test
      env: { DEMO_PASSWORD, M1_INTENT_PROVIDER: 'keywords', M1_SLOT_PROVIDER: 'rules', WHATSAPP_PROVIDER: 'simulated' },
    },
    { command: 'npm run dev', url: 'http://localhost:5173' },
  ],
});
