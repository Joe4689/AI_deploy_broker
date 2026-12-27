# BrokerIQ Backend API

BrokerIQ is an AI-powered CRM for Egyptian real estate brokerages (B2B SaaS). This backend service provides the REST/JSON API for the mobile application (React Native) and broker workflows.

## Prerequisites

- Node.js >= 22.12 (see `.nvmrc`)
- npm >= 10
- PostgreSQL (for running migration deployment and server against a live database)

## Setup & Environment

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Configure required environment variables in `.env`:
   - `DATABASE_URL`: PostgreSQL connection string for the application runtime (`brokeriq_app_login` role; member of `brokeriq_app`; RLS enforced).
   - `DATABASE_ADMIN_URL`: PostgreSQL connection string for owner/admin role (used ONLY by `prisma.config.ts` for migrations, `prisma/seed.ts`, and `SystemPrismaService` for pre-tenant authentication lookups).
   - `JWT_SECRET`: Secret key used for signing JWT access tokens (generate with `openssl rand -base64 32`).
   - `JWT_EXPIRES_IN`: JWT expiration time (default: `15m`; must include a unit: `s`, `m`, `h` or `d`).
   - `PORT`: Server port (default: `3000`).
   - `FIELD_ENCRYPTION_KEY`: Base64-encoded 32-byte AES-256-GCM encryption key for lead PII (generate with `openssl rand -base64 32`).
   - `BLIND_INDEX_KEY`: Base64-encoded 32-byte HMAC-SHA256 key for blind search indexing (generate with `openssl rand -base64 32`; must be different from `FIELD_ENCRYPTION_KEY`).
   - `SEED_USER_PASSWORD`: Default password applied to seeded users (generate with `openssl rand -base64 32`).
   - `STORAGE_BUCKET`: (Optional) S3-compatible bucket name for contract document storage (AWS S3 or Cloudflare R2).
   - `STORAGE_REGION`: (Optional) S3-compatible storage region (default: `auto`).
   - `STORAGE_ENDPOINT`: (Optional) Custom endpoint URL (e.g. `https://<account>.r2.cloudflarestorage.com` for Cloudflare R2).
   - `STORAGE_ACCESS_KEY_ID`: (Optional) Storage access key ID.
   - `STORAGE_SECRET_ACCESS_KEY`: (Optional) Storage secret access key.
   - `STORAGE_FORCE_PATH_STYLE`: (Optional) Set to `true` for MinIO or local path-style S3 emulators (default: `false`).
   - `NOTIFICATIONS_SCHEDULER_ENABLED`: (Optional) Enable or disable in-app notification and reminder scheduler cron jobs (default: `true`; set to `false` in tests/worker environments).
   - `M1_URL`: (Optional) Base HTTP/HTTPS URL for the M1 message-understanding service (e.g. `http://localhost:8000`). If unset, inbound client messages are logged without AI analysis.
   - `M1_API_TOKEN`: (Optional) Shared secret sent as `X-Internal-Token` to M1 when set.
   - `M1_TIMEOUT_MS`: (Optional) Timeout in milliseconds for M1 `/v1/analyze` requests (`500`–`30000`, default: `5000`). Use `20000` when M1 uses a hosted model.
   > Note: Storage environment variables are optional. If bucket or credentials are not configured, the application still boots normally; document endpoints return 503 (`File storage is not configured`). Credentials are never logged.

You can generate the required 32-byte base64 secrets using:
```bash
openssl rand -base64 32
```

## Database Roles & Row-Level Security (RLS)

BrokerIQ enforces multi-tenant isolation through PostgreSQL Row-Level Security (RLS):

1. **Owner/Admin Role (`brokeriq_owner`)**: Owns the database schema and tables (`NOSUPERUSER NOBYPASSRLS CREATEROLE`). Used by migrations, `prisma db seed`, and `SystemPrismaService` (pre-tenant login / JWT lookup). Because `FORCE ROW LEVEL SECURITY` is omitted on tenant tables, the table owner can query users for pre-tenant authentication lookups without tenant session settings, matching managed database behavior (e.g. AWS RDS).
2. **Application Role (`brokeriq_app`)**: `NOLOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`. All tenant tables (`brokerages`, `users`, `teams`, `campaigns`, `leads`, `activities`, `follow_ups`, `projects`, `properties`, `property_options`, `site_visits`, `offers`, `deals`, `contract_documents`) have RLS enabled with policies checking `current_setting('app.brokerage_id', true)`.
3. **Application Login Role (`brokeriq_app_login`)**: `LOGIN` role granted `brokeriq_app` membership. The backend connects via `DATABASE_URL` using this role, ensuring strict RLS enforcement across all application queries.

To provision the application login role in PostgreSQL:
```bash
psql -d "<DATABASE_ADMIN_URL>" -v app_password="<your_secure_app_password>" -f prisma/sql/create-app-login-role.sql
```

## Prisma & Database

1. Generate Prisma Client:
   ```bash
   npm run prisma:generate
   ```
2. Apply database migrations (as admin / owner):
   ```bash
   npm run prisma:migrate
   ```
3. Seed database with multi-tenant data (two brokerages, teams, users, campaigns, and encrypted leads):
   ```bash
   npm run db:seed
   ```

## Running the Application

- **Development mode:**
   ```bash
   npm run start:dev
   ```
- **Production mode:**
   ```bash
   npm run build
   npm run start:prod
   ```
- **Local demo (no PostgreSQL or `.env` needed):**
   ```bash
   npm run demo
   ```
   Starts a temporary PostgreSQL, applies the migrations, seeds two demo brokerages and runs the API on port 3000 (`PORT` to change). It prints the seeded users' password (`DEMO_PASSWORD` to choose one) and the logins to use; Ctrl+C stops everything and deletes the database. Contract uploads answer 503 unless `STORAGE_*` is set.

## AI suggestions (M1)

BrokerIQ optionally connects to the M1 FastAPI service (`ml/m1-fastapi/`) to extract property preferences from inbound client WhatsApp messages without modifying lead fields automatically.

- **Environment variables:** `M1_URL` (optional base HTTP/HTTPS URL; when unset, AI analysis is disabled and `GET /leads/:id/ai-suggestions` returns `[]`), `M1_API_TOKEN` (optional shared secret sent as `X-Internal-Token`), and `M1_TIMEOUT_MS` (request timeout in ms, `500`–`30000`, default `5000`).
- **Flow:**
  1. Log an inbound client message via `POST /api/v1/leads/:id/activities` (`type: "WHATSAPP"`, `direction: "INBOUND"`, `content`). The backend stores it with a `PENDING` `MessageAnalysis` row. The next scoring run sends it to M1.
  2. Start a run with `POST /api/v1/scoring-runs` and follow it with `GET /api/v1/scoring-runs/:id`.
  3. Review unresolved suggestions via `GET /api/v1/leads/:id/ai-suggestions` (assignee or their team leader). Abstained and failed analyses return `suggestions: []` with `needsReview: true`.
  4. Confirm selected fields via `POST /api/v1/leads/:id/ai-suggestions/:analysisId/apply` (assignee only) or mark reviewed/ignored via `POST /api/v1/leads/:id/ai-suggestions/:analysisId/dismiss`.
- **Lead scores:** a run reads the caller's unread messages, then scores their open leads (a team leader's run covers the whole team). Scores appear as `scoring` on the lead endpoints. Each team leader can change their team's points with `PUT /api/v1/scoring-rules`. Rules, errors and data model: [docs/scoring/plan.md](../docs/scoring/plan.md).
- **Demo:** `npm run demo` automatically starts M1 when `ml/m1-fastapi/.venv` exists (wiring `M1_URL` and a per-run `M1_API_TOKEN`); otherwise it runs the API with AI suggestions off.

## WhatsApp

With `WHATSAPP_PROVIDER=baileys`, a broker links their WhatsApp number in the web app (**Settings**). Messages from their leads are then saved, pushed to the open pages, read by M1 and scored as they arrive. Why, and the limits: [ADR 13](../docs/adr/0013-live-whatsapp-with-baileys.md). How to show it: [docs/DEMO.md](../docs/DEMO.md#whatsapp).

- **Environment variables:** `WHATSAPP_PROVIDER` (empty = off, `baileys`, or `simulated` for tests, which production refuses) and `WHATSAPP_SESSION_DIR` (the logins, default `.whatsapp`). Whoever has a login file can use that WhatsApp number.
- **Endpoints:** `GET /live-events` (server-sent events), `/whatsapp/connection`, `/whatsapp/senders`, `GET /conversations`, `GET /leads/:id/voice-notes/:activityId`.
- **To add the transcription module:** write a class that extends `Transcriber` (`src/whatsapp/voice/transcriber.ts`) and use it in `whatsapp.module.ts` in place of `NoTranscriber`. The transcript is then shown, read and scored like a typed message.
- **To change to the official API:** write a class that extends `WhatsappProvider` (`src/whatsapp/providers/whatsapp-provider.ts`) and add it to the same module.
- **Speed:** the log has one line for each message, with `whatsappMs` (from the client's phone to this server, up to 1 second too high because WhatsApp gives whole seconds) and `serverMs` (from this server to the push), and one more when it is scored.

## API & Documentation

- Base API prefix: `http://localhost:3000/api/v1`
- Health check: `GET http://localhost:3000/api/v1/health`
- Swagger UI documentation: `http://localhost:3000/api/docs`

## Testing & Verification

- **Unit tests:**
   ```bash
   npm test
   ```
- **Integration tests (proves RLS multi-tenant isolation against real embedded PostgreSQL):**
   ```bash
   npm run test:int
   ```
- **E2E tests:**
   ```bash
   npm run test:e2e
   ```
- **Type-aware linting:**
   ```bash
   npm run lint
   ```
- **Build check:**
   ```bash
   npm run build
   ```
