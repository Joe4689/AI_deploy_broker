# M1 (message understanding) integration — design

Date: 2026-11-30. Status: approved by the owner 2026-11-30.

## Intent

M1 Feature 1 is a FastAPI service (`POST /v1/analyze`) that reads one client message plus recent
context and returns intents, slots (budget, area, property type, …), validation warnings and an
`abstained` flag. It currently runs a deterministic heuristic baseline; the trained MARBERTv2 model
will replace it later without changing the HTTP contract. This work connects it to the NestJS
backend so a broker gets AI suggestions on a lead from what the client wrote.

Success: in the demo, a broker logs a client's WhatsApp message on a lead; the response says the
analysis is done, and `GET /leads/:id/ai-suggestions` shows "AI suggests: villa, New Cairo, budget 2,000,000 — client asked about
financing", which the broker applies or dismisses with one call. An uncertain message shows as
"needs your review" and changes nothing.

## Owner decisions (2026-11-30)

1. **Input:** the broker logs the client's message on the lead (incoming WhatsApp message). The real
   WhatsApp Cloud API webhook is a later task and will feed the same path.
2. **Use of results:** suggestions only. Nothing is written to lead fields until the broker applies
   it. Abstained results are shown as needing review and offer no suggestions.
3. **Code location:** the FastAPI service moves into this repo as `ml/m1-fastapi/`.

## Goals

- Store incoming client messages and send each to M1 with up to 8 previous WhatsApp messages of that
  lead as context (oldest first, roles `client` / `broker`).
- Persist every analysis (versions, trace id, intents, slots, abstention) linked to its message.
- Turn confident slots into field suggestions the broker applies or dismisses.
- Keep the backend fully working when M1 is not configured or down.

## Non-goals

- Real WhatsApp inbound/outbound (Meta Cloud API / Twilio).
- Replacing the heuristic provider with MARBERTv2, Jev, calibration work (ML teammate's scope).
- Using intents to change lead status or book visits automatically.
- New lead columns for bedrooms / down payment / payment type (shown as info only for now).

## Anti-goals

- Writing anything to a lead's fields without an explicit broker action, or ever from an abstained
  result.
- Raw message text in logs, or sent anywhere except the in-cluster M1 service.
- An activity request failing because M1 is slow or down.

## Constraints

Everything from the Broker/Team Leader work applies: tenant isolation (RLS on new tables,
`brokerageId` on rows), 404-not-403, DTO validation and control-char rules, race-safe writes, tests
pass with no `.env`, the 20-item security checklist.

## Approaches considered

- **Input:** broker logs the message (**chosen**) vs. build the WhatsApp webhook now (needs a Meta
  app, number and public URL before it can be tested).
- **Applying results:** suggestions the broker confirms (**chosen**) vs. auto-fill empty fields
  (a wrong heuristic guess would land in the CRM).
- **Calling M1:** synchronously after the message is committed, short timeout, with a durable status
  row and a cron retry (**chosen**) vs. a separate job queue (Postgres queue/Redis — more moving
  parts than a graduation demo needs; the status row keeps the door open).
- **Code location:** monorepo `ml/m1-fastapi` (**chosen**) vs. separate repo.

## Design (decided)

### 1. `ml/m1-fastapi/` (the service)

- Copy the provided project as is (app, tests, Dockerfile, requirements, README, CONTEXT.md).
- Add one change: optional service token. If env `M1_API_TOKEN` is set, every route except
  `/healthz` requires header `X-Internal-Token` equal to it (constant-time compare), else 401.
  Unset = open (local dev).
- CI: a `ml-m1-ci.yml` workflow running `pytest -q` on Python 3.12 for `ml/m1-fastapi/**`.

### 2. Incoming client messages (backend)

- New column `Activity.direction` enum `ActivityDirection { OUTBOUND, INBOUND }`, default
  `OUTBOUND` (existing rows are what the broker sent).
- `POST /leads/:id/activities` accepts `direction: 'INBOUND'` only with `type: 'WHATSAPP'`, and then
  `content` is required (1–2000 chars, same multiline rules). Inbound messages do **not** set
  `lastContactedAt` and do **not** auto-move NEW → CONTACTED (the client wrote, the broker didn't
  act). They are writable only by the lead's assignee, like every activity.
- Timeline shows `direction`.
- **Inbound messages are never "the broker acting".** Every place that treats an assignee activity
  as action excludes `direction = INBOUND`: the fresh-lead rotation expiry check (raw candidate query
  and the per-lead re-check), and the broker/team dashboards' WhatsApp and contacted counts.
  Otherwise logging a client message would stop a lead from rotating and inflate a broker's numbers.
- The create response gains `aiAnalysis: { id, status, needsReview } | null` (null for non-inbound
  activities or when M1 is not configured); the suggestions themselves come from the GET below.

### 3. Analysis

- New table `MessageAnalysis` (RLS): `id, brokerageId, leadId, activityId @unique, status
  (PENDING | DONE | FAILED), attempts Int, lastError String?, traceId?, intents String[],
  intentScores Json?, slots Json?, abstained Boolean?, abstainReason?, warnings String[],
  modelVersion?, normalizerVersion?, calibrationVersion?, intentProvider?, intentProviderVersion?,
  suggestionsResolvedAt DateTime?, createdAt, updatedAt`.
- `M1Client` (in `src/m1/`): `analyze(request): Promise<M1Result>` with `fetch`, 5 s timeout via
  `AbortSignal.timeout`, headers `x-request-id = analysis.id` and `X-Internal-Token` when set.
  Response validated (shape + enums + `intent_scores` values in [0, 1]); an invalid response is a
  FAILED attempt with `lastError='invalid_response'`, never silently repaired.
- Config (all optional): `M1_URL`, `M1_API_TOKEN`, `M1_TIMEOUT_MS` (default 5000). Without
  `M1_URL`, no analysis row is created and suggestions endpoints return an empty list.
- Flow: after the inbound activity transaction commits, create the `MessageAnalysis` row (PENDING)
  and call M1 inline. Success → DONE with all fields. Transport error / timeout / 5xx → stays
  PENDING with `attempts+1`; 4xx or invalid body → FAILED. The activity response never fails
  because of M1.
- Retry: the existing 5-minute scheduler also retries PENDING analyses older than 1 minute with
  `attempts < 3` (then FAILED), per active brokerage, conditional update on status to avoid double
  processing.
- Logs carry `traceId` / analysis id, never message text.

### 4. Suggestions

- Mapping of slots to lead fields (only these produce suggestions):
  - `property_type`: villa→VILLA, apartment→APARTMENT, duplex→DUPLEX, townhouse→TOWNHOUSE;
    others → no suggestion.
  - `location`: `loc_tagamoa`/`loc_new_cairo` → "New Cairo", `loc_sheikh_zayed` → "Sheikh Zayed";
    suggestion = add that area to `preferredAreas` (skip if already present).
  - `total_price` → `budgetMax`, only when the message yields exactly one distinct `total_price`
    value and it is ≥ 100,000 EGP (several different prices, or a tiny number like "3", give no
    suggestion). Labelled "budget (price mentioned)" since an asked-about price is not always the
    client's budget; the broker decides.
  - Only slots with `confidence ≥ 0.8` produce suggestions (the baseline emits 0.84–0.94 for real
    hits and 0.62 for the assumed currency). Constants in one file, to be retuned with the trained
    model.
  - Other slots (`bedrooms`, `down_payment`, `monthly_installment`, `payment_type`, …) are returned
    as `details` (info only).
  - A suggestion equal to the lead's current value is omitted.
- `GET /leads/:id/ai-suggestions` (lead readable: assignee or their TL): DONE analyses with
  `suggestionsResolvedAt = null`, newest first, each with `messageExcerpt` (first 120 chars),
  `intents`, `suggestions[] { field, value, label }`, `details[]`, `abstained`, `abstainReason`,
  `traceId`, versions. Abstained items have `suggestions: []` and `needsReview: true`.
- `POST /leads/:id/ai-suggestions/:analysisId/apply` body `{ fields: ('propertyType' |
  'preferredAreas' | 'budgetMax')[] }` (assignee only): applies the chosen suggestions through the
  same validation as `PATCH /leads/:id` (e.g. budgetMin ≤ budgetMax → 400), sets
  `suggestionsResolvedAt`, and writes no activity. 409 if already
  resolved or abstained. Lead row lock + conditional update on `suggestionsResolvedAt IS NULL`.
- `POST /leads/:id/ai-suggestions/:analysisId/dismiss` (assignee only): sets
  `suggestionsResolvedAt` (abstained items are dismissed this way after review).

### 5. Demo and docs

- `npm run demo` starts M1 too when `ml/m1-fastapi/.venv` exists (README says how to create it with
  `uv`), sets `M1_URL`, and prints that AI suggestions are on; otherwise prints that they are off.
- Seed: none needed (suggestions come from a logged message).

## Delivery

1. `feat/m1-service`, branched from `main` (it touches only `ml/` and its CI workflow, so it is
   independent of the backend PRs) — `ml/m1-fastapi` + token + non-root Dockerfile + CI.
2. `feat/m1-integration`, stacked on `feat/tl-dashboard` (needs the backend, and changes the rotation
   and team dashboard queries) — Activity direction, MessageAnalysis, M1Client, flow + retry,
   suggestions endpoints, demo wiring. Integration tests use a fake M1 HTTP server (like
   `test/fakes`). The demo starts M1 only when `ml/m1-fastapi/.venv` exists, so it works before
   and after `feat/m1-service` is merged.

## Calls made after the builder check (owner may override)

- Inbound messages excluded from rotation "action" and dashboard counts.
- Budget suggestion rule: one distinct `total_price` ≥ 100,000 EGP, slot confidence floor 0.8.
- Activity create response carries a small `aiAnalysis` status; suggestions via the GET endpoint.

## Left to the builder

File layout inside `src/m1/`, DTO names, Swagger wording, migration names, index choices.
