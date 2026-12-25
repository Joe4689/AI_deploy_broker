# M1 Integration Implementation Plan

> **For agentic workers:** each task is delegated to agy as one brief, reviewed, then
> CodeRabbit → simplify → code-review. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Send client messages logged on a lead to the M1 FastAPI service and turn its analysis into
suggestions the broker applies or dismisses.

**Architecture:** Inbound WhatsApp activities (new `Activity.direction`) trigger an `M1Client` call
after commit; results persist in `MessageAnalysis` (RLS). A retry runs in the existing 5-minute
scheduler. `src/m1/` holds client, analysis service, slot→suggestion mapping and the suggestions
controller. Inbound activities never count as the broker acting.

**Tech Stack:** NestJS 12, Prisma 7, PostgreSQL RLS, global `fetch` + `AbortSignal.timeout`, Jest.

**Spec:** `docs/superpowers/specs/2026-11-30-m1-integration-design.md`

## Global Constraints

- New table `message_analyses`: `brokerageId`, RLS ENABLE + tenant policy + GRANT exactly like
  `prisma/migrations/20261024090000_notifications/migration.sql`.
- Tenant client / `tenantTransaction` / `tenantTransactionFor` only; raw SQL only via tagged
  templates inside a tenant transaction with `utcWallTime` bounds; never read timestamps from raw SQL.
- 404-not-403; DTO validation with the control-char validators; explicit response DTOs.
- M1 is optional: `M1_URL`, `M1_API_TOKEN`, `M1_TIMEOUT_MS` (default 5000) validated in
  `src/config/env.validation.ts` (URL must be http/https; token optional; use the raw-value pattern
  the boolean flags use if any transform is needed). App boots and all current behavior is unchanged
  without them.
- Never log message text; log analysis id / trace id only.
- Constants: `SUGGESTION_CONFIDENCE_FLOOR = 0.8`, `MIN_BUDGET_SUGGESTION_EGP = 100_000`,
  `M1_CONTEXT_LIMIT = 8`, `M1_MAX_ATTEMPTS = 3`, retry age 1 minute.
- Tests pass with no `.env`: `npm run lint`, `npm run build`, `npm test`, `npm run test:e2e`,
  `npm run test:int`.

## Review Focus

1. M1 down / slow / returning 500 / returning garbage → the activity is still created (201), the
   analysis stays PENDING (transport/5xx) or FAILED (4xx/invalid), nothing is written to the lead.
2. An inbound message on a fresh lead → the lead still rotates after the lifetime, still shows as NEW,
   and the broker's dashboard WhatsApp / contacted counts don't move.
3. Abstained analysis → no suggestions, `needsReview: true`, apply → 409.
4. Two apply calls racing on the same analysis → one 200, one 409; lead fields applied once.
5. A different broker or another brokerage calling suggestion routes → 404.

---

### Task 1: Inbound messages, analysis persistence, M1 client and retry

**Files:** migration `prisma/migrations/20261130010000_m1_message_analysis/migration.sql`,
`prisma/schema.prisma`, `src/activities/*` (DTO, service, mapper, timeline), `src/m1/{m1.module.ts,
m1.client.ts, message-analysis.service.ts, m1-result.validator.ts}`,
`src/team/rotation/lead-rotation.service.ts`, `src/dashboard/dashboard.service.ts`,
`src/notifications/reminder.scheduler.ts` (or a new `src/m1/m1-retry.scheduler.ts` copying it),
`src/config/env.validation.ts`, `.env.example`, tests.

**Interfaces (produces):**
- `enum ActivityDirection { OUTBOUND INBOUND }`, `Activity.direction @default(OUTBOUND)`.
- `CreateActivityDto.direction?: 'OUTBOUND' | 'INBOUND'`; INBOUND only with WHATSAPP and requires
  `content`. Inbound: no `lastContactedAt`, no NEW→CONTACTED.
- `CreateActivityResponseDto.aiAnalysis: { id: string; status: 'PENDING'|'DONE'|'FAILED';
  needsReview: boolean } | null`; `ActivityDto.direction`.
- `M1Client.isConfigured(): boolean`; `M1Client.analyze(req: M1AnalyzeRequest, requestId: string):
  Promise<M1AnalysisResult>` throwing `M1TransportError` (network, timeout, 5xx) or
  `M1RejectedError` (4xx, invalid body).
- `validateM1Result(body: unknown): M1AnalysisResult` (throws `M1RejectedError('invalid_response')`):
  all response fields present with the right types; intents/slot names within the enums from
  `ml/m1-fastapi/app/main.py`; every `intent_scores` value finite and in [0, 1]; slot confidence in
  [0, 1].
- `MessageAnalysisService.analyzeActivity(brokerageId, activityId): Promise<{id,status,needsReview}
  | null>` — builds context = up to 8 previous WHATSAPP activities of the lead with non-empty
  content, oldest first, role `client` for INBOUND else `broker`; request body `{ conversation_id:
  leadId, message_id: activityId, sender: 'client', text, context, timestamp }`.
- `MessageAnalysisService.retryPending(now: Date): Promise<void>` — per active brokerage, PENDING
  rows with `updatedAt < now − 1 min` and `attempts < 3`, claimed with a conditional update.
- Rotation: raw candidate query and per-lead re-check ignore `direction = 'INBOUND'` activities.
- Dashboards: broker `/dashboard/me` and team `/dashboard/team` WhatsApp counts and contacted/unique
  lead counts only count `direction = 'OUTBOUND'`.

- [ ] Step 1: failing unit tests — `m1-result.validator.spec.ts` (valid sample from CONTEXT.md passes;
  score 1.2 → rejected; unknown intent → rejected; missing `trace_id` → rejected; NaN → rejected);
  `create-activity.dto.spec.ts` (INBOUND + CALL → 400; INBOUND WHATSAPP without content → 400).
- [ ] Step 2: run → FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: run → PASS.
- [ ] Step 5: integration `test/m1-integration.int-spec.ts` with a fake M1 HTTP server (Node `http`
  on port 0, scripted responses): inbound message → 201 with `aiAnalysis.status = DONE`, row stored
  with versions + trace id, request carried `X-Internal-Token` and the 8-message context oldest-first
  with correct roles; M1 returns 503 → 201, PENDING, attempts 1, and `retryPending` later → DONE; M1
  returns 400 or invalid JSON → FAILED; M1 hangs > timeout → PENDING; no `M1_URL` → `aiAnalysis:
  null`, no row; inbound message does not set `lastContactedAt` or change status; inbound message
  does not stop rotation (`rotateExpiredLeads`); dashboard counts unchanged by inbound messages; Alex
  tenant reads 0 analyses (RLS).
- [ ] Step 6: full gates pass; commit `feat(backend): send logged client messages to M1 for analysis`.

### Task 2: Suggestions, apply/dismiss, demo wiring

**Files:** `src/m1/{suggestions.mapper.ts, ai-suggestions.controller.ts, ai-suggestions.service.ts,
dto/*}`, `scripts/demo.mjs`, `backend/README.md`, tests.

**Interfaces (produces):**
- `mapSuggestions(slots: M1Slot[], lead: {propertyType, preferredAreas, budgetMax}):
  { suggestions: {field: 'propertyType'|'preferredAreas'|'budgetMax'; value; label}[]; details:
  {name, value, unit}[] }` — rules exactly as the spec §4 (confidence floor, one distinct
  total_price ≥ 100,000, area/type maps, skip equal-to-current).
- `GET /leads/:id/ai-suggestions` (readable lead), `POST /leads/:id/ai-suggestions/:analysisId/apply`
  body `{ fields: [...] }` (assignee; lead row lock; conditional update on
  `suggestionsResolvedAt IS NULL`; validation identical to `PATCH /leads/:id` incl. budgetMin ≤
  budgetMax; 409 when abstained, resolved, or a requested field has no suggestion),
  `POST /leads/:id/ai-suggestions/:analysisId/dismiss` (assignee).
- Demo: if `ml/m1-fastapi/.venv/bin/python` exists, spawn `python -m uvicorn app.main:app --port
  <free>` in `ml/m1-fastapi` with a random `M1_API_TOKEN`, wait for `/healthz`, pass `M1_URL` and
  the token to the API, stop it on shutdown; print "AI suggestions: on/off".

- [ ] Step 1: failing unit tests `suggestions.mapper.spec.ts`: the CONTEXT.md example gives villa /
  New Cairo / 2,000,000; two different total_price → no budget suggestion; total_price 3 → none;
  confidence 0.62 → none; value equal to current → omitted; area already in preferredAreas → omitted;
  studio → no type suggestion; bedrooms → detail only.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: run → PASS.
- [ ] Step 5: integration (extend `test/m1-integration.int-spec.ts`): GET lists DONE unresolved
  newest-first with excerpt ≤ 120 chars; TL of the team can GET, other broker → 404, other tenant →
  404; apply selected fields updates the lead and resolves; second apply → 409; concurrent applies →
  one 200 one 409; apply on abstained → 409; dismiss resolves; budget conflicting with budgetMin → 400
  and nothing resolved.
- [ ] Step 6: full gates + `npm run demo` smoke with the venv present; commit
  `feat(backend): AI suggestions from client messages`.
