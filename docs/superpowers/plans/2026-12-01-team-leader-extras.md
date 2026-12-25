# Team-Leader Extras Implementation Plan

> **For agentic workers:** each task is delegated to agy as one brief, reviewed, then
> CodeRabbit → simplify → code-review. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Backend for the team-leader screens that have none: targets, "let the system assign",
nudges, 1:1 planning, coaching chat reviews, broker ranking for Reassign, and AI feedback storage.

**Architecture:** New team-leader routes under `/team` (`@Roles(TEAM_LEADER)`, scoped through
`TeamAccessService`), new RLS tables per feature, shared broker-metric helpers reused by project 1b.
Auto-assign reuses the rotation's pick/cursor through one extracted helper. Sending a coaching
review creates a coaching session through a transaction-aware part extracted from `CoachingService`.

**Tech Stack:** NestJS 12, Prisma 7 (`@prisma/adapter-pg`), PostgreSQL RLS, class-validator, Jest.

**Spec:** `docs/superpowers/specs/2026-12-01-team-leader-extras-design.md`

## Global Constraints

- Branch `feat/tl-extras` (stacked on `feat/m1-integration`); one commit per task.
- Every new table has `brokerageId`, RLS ENABLE + tenant policy + GRANT exactly like
  `prisma/migrations/20261024090000_notifications/migration.sql`.
- Tenant client / `tenantTransaction` / `tenantTransactionFor` only; raw SQL only as tagged
  templates inside a tenant transaction, bounds through `utcWallTime`, never read timestamps back
  from raw SQL (ids / counts only).
- 404-not-403 for anything outside "my team" (members of the team the caller leads, plus the
  caller) or another brokerage; DTO validation with the control-char validators
  (`NoControlCharacters`, single-line vs multiline as the spec says); explicit response DTOs;
  CUID path params through `ParseCuidPipe`.
- Race-safe writes: row lock (`FOR UPDATE` / `FOR NO KEY UPDATE`) or conditional `updateMany` + 409.
- Cairo dates: quarter and day bounds in `Africa/Cairo` via `getCairoMidnightForDate`
  (`src/dashboard/utils/period-bounds.util.ts`).
- Constants (one file each feature): `BROKER_CAPACITY = 25`, `TEAM_LEADER_CAPACITY = 12`,
  `NUDGE_WINDOW_MS = 10 * 60_000`, `PROJECTION_LOW = 0.8`, `PROJECTION_HIGH = 1.2`,
  `SLOW_FIRST_REPLY_ACTIVE_MIN = 60`, `REVIEW_CANDIDATE_REPLY_DAYS = 14`,
  `REVIEW_CANDIDATE_WON_DAYS = 30`, `FIRST_REPLY_WINDOW_DAYS = 30`, `MAX_AGENDA_ITEMS = 30`.
- Gates with no `.env` (move it out of the folder and always move it back): `npm run lint`,
  `npm run build`, `npm test`, `npm run test:e2e`, `npm run test:int`.

## Review Focus

1. A team member leaves or joins between GET and PUT `/team/targets` → PUT validates against the
   members at save time under the `TeamTarget` lock → 400, nothing written. (Task 1 test.)
2. Auto-assign racing the rotation cron on the same lead → lead lock; exactly one ownership change,
   lead never ownerless, cursor advanced once per change. (Task 1 test.)
3. Two "send" clicks on one review, or the lead reassigned before sending → one coaching session;
   second send 409; a moved lead gives a session with `leadId = null`. (Task 2 test.)
4. Cairo quarter edge: a deal signed 2026-12-31 23:30 Cairo counts in Q4 2026; one signed
   2027-01-01 00:10 Cairo does not. (Task 1 unit + integration test.)
5. Another team's leader, another brokerage, or a broker calling any new `/team` route → 404 (other
   leader / tenant) or 403 (wrong role, existing guard), never data. (Task 1 & 2 tests.)

---

### Task 1: Targets, let the system assign, nudge, broker ranking

**Files:**
- Migration `prisma/migrations/20261201010000_team_targets_nudge/migration.sql`,
  `prisma/schema.prisma` (`TeamTarget`, `BrokerTarget`, `NotificationType.NUDGE`), `prisma/seed.ts`.
- Create `src/team/targets/{team-targets.controller.ts, team-targets.service.ts, dto/*,
  quarter.util.ts, projection.util.ts}` + specs.
- Create `src/team/metrics/broker-metrics.util.ts` (+ spec for its pure parts),
  `src/team/suggestions/broker-fit.util.ts` (+ spec), `src/team/suggestions/broker-suggestions.service.ts`.
- Create `src/team/rotation/rotation-target.util.ts`; modify `lead-rotation.service.ts` to use it.
- Modify `src/team/utils/transfer-lead-ownership.util.ts`, `src/team/team.controller.ts`,
  `src/team/team.service.ts`, `src/team/team.module.ts`.
- Test `test/team-extras.int-spec.ts`.

**Interfaces (produces):**
- `cairoQuarter(now: Date): { label: string; start: Date; end: Date }` — `start` = Cairo midnight of
  the quarter's first day, `end` = Cairo midnight of the next quarter's first day (exclusive),
  label `"Q4 2026"`.
- `projectDeals(closed: number, quarter: {start; end}, now: Date): { min: number; max: number }` —
  elapsed = whole Cairo days from `start` to today (min 1), remaining = whole days from today to
  `end`; pace = closed / elapsed; `min = closed + floor(pace·remaining·0.8)`,
  `max = closed + ceil(pace·remaining·1.2)`.
- `targetStatus(row: { target; projected }): 'ahead'|'on_track'|'at_risk'|'behind'` — copy of the
  frontend rule in the spec.
- `firstReplyMinutes(tx, userIds: string[], since: Date, now: Date): Promise<Map<string, number |
  null>>` — median `activeMinutesBetween(assignedAt, firstOutboundAt)` over each user's leads with
  `assignedAt ≥ since`, first OUTBOUND activity by that user after `assignedAt`; null when none;
  model queries only, a fixed number of queries regardless of lead count.
- `activeLeadCounts(tx, userIds): Promise<Map<string, number>>` (status not WON/LOST);
  `capacityFor(role: Role): number`.
- `brokerFit({ dealsInArea, firstReplyMin, overCapacity }): number` and
  `brokerFacts({ dealsInArea, firstReplyMin, active, capacity, overCapacity }): BrokerFact[]` per spec §6.
- `advanceRotation(tx, brokerageId: string, excludeUserId: string): Promise<string | null>` — caller
  has locked the lead then the brokerage; reads `rotationCursorUserId`, same agent list as today
  (active BROKER/TEAM_LEADER of the brokerage, `createdAt asc, id asc`), `pickNextAgent`, writes the
  cursor when an agent was picked, returns its id.
- `TransferLeadOwnershipInput.assignedManually?: boolean` (default unchanged:
  `kind === 'LEAD_REASSIGNED'`); `notifyOwnershipChange(..., options?: { leftTeam?: boolean })`.
- Routes: `GET|PUT /team/targets`, `POST /team/leads/:id/auto-assign`,
  `POST /team/members/:userId/nudge`, `GET /team/leads/:id/suggested-brokers` — shapes, status codes
  and error codes (`SPLIT_MISMATCH`, `NO_TEAM_TARGET`) exactly as spec §1–3, §6.

- [ ] **Step 1: Failing unit tests**
  - `quarter.util.spec.ts`: `2026-12-01T10:00Z` → label `Q4 2026`, start = Cairo midnight
    2026-10-01, end = Cairo midnight 2027-01-01; `2026-12-31T22:30Z` (00:30 Cairo, 1 Jan) →
    `Q1 2027`; `2026-03-31T21:59Z` → `Q1 2026`.
  - `projection.util.spec.ts`: closed 7, Q4 2026, now 2026-12-01 noon Cairo → `{ min: 9, max: 12 }`
    (elapsed 61, remaining 31); closed 0 → `{ 0, 0 }`; first day of the quarter (elapsed clamps to
    1) closed 1 → max finite; `targetStatus`: `{12,{13,14}}` ahead, `{12,{11,12}}` on_track,
    `{12,{11,11}}` at_risk, `{12,{9,10}}` behind.
  - `broker-fit.util.spec.ts`: `{3,10,false}` → 0.79; `{0,60,true}` → 0.4 (clamp); `{10,0,false}` →
    0.85; facts: dealsInArea 2 → `deals_in_area` + `first_reply` + `load`; 1 → `first_reply` +
    `knows_area`; over capacity, 0 deals → only `first_reply`.
- [ ] **Step 2: Run** `npm test -- quarter projection broker-fit` → FAIL (modules missing).
- [ ] **Step 3: Implement** the utils, migration + schema, seed (current and next quarter
  `TeamTarget` per seeded team: 48 deals, 360,000,000 EGP, `setByLabel` "Sales manager"; current
  quarter split across the leader and members summing to 48), services, controllers.
  `lead-rotation.service.ts` switches to `advanceRotation` with no behaviour change. Auto-assign
  locks lead then brokerage, calls `advanceRotation(…, currentOwner)`, then
  `transferLeadOwnership({ kind: 'LEAD_REASSIGNED', assignedManually: false, actorUserId: leader })`,
  notifies after commit with `leftTeam`. Nudge inserts with the tx client after locking the member's
  `users` row and checking the window (spec §3).
- [ ] **Step 4: Run** the unit tests → PASS.
- [ ] **Step 5: Integration** `test/team-extras.int-spec.ts` (scheduler disabled, rows cleaned up):
  - targets: GET rows = leader + active members with `closed` from seeded deals; a deal at
    2026-12-31 23:30 Cairo counts, 2027-01-01 00:10 Cairo doesn't (Review Focus 4); PUT valid → 200
    and `savedAt` set; sum ≠ 48 → 400 `SPLIT_MISMATCH` with `total`; missing member → 400; foreign
    user id → 404; member deactivated between GET and PUT → 400 (Review Focus 1); no target for the
    quarter → 404 `NO_TEAM_TARGET`; broker → 403; leader of another brokerage → 404.
  - auto-assign: owner changes to the next agent ≠ previous owner, `assignedManually = false`,
    cursor = new owner, `LEAD_REASSIGNED` activity, notifications to both; response `leftTeam` true
    when the new owner is outside the team; WON lead → 404; another team's lead → 404; brokerage
    with only the owner active → 409, lead unchanged; auto-assign concurrent with
    `rotateExpiredLeads` on an expired fresh lead → exactly one LEAD_* activity created and the lead
    has an owner (Review Focus 2, use `waitForLockWaiters`).
  - nudge: 201 + one `NUDGE` notification for the member; second within 10 min → 429; two concurrent
    → one 201 one 429; lead not assigned to that member → 404; non-member → 404.
  - suggested-brokers: excludes owner and leader, ≤ 3, sorted by `fit` desc, `overCapacity` true for
    a member seeded with 25 open leads.
- [ ] **Step 6:** full gates pass; commit `feat(backend): team targets, let-the-system-assign,
  nudges and broker suggestions`.

### Task 2: 1:1 planning and coaching chat reviews

**Files:**
- Migration `prisma/migrations/20261201020000_one_on_ones_coaching_reviews/migration.sql`,
  `prisma/schema.prisma` (`OneOnOne`, `OneOnOneAgendaItem`, `CoachingReview`,
  `CoachingReviewComment`, enums `CoachingReviewReason`, `CoachingReviewStatus`,
  `CoachingFeedbackRating`, `NotificationType.ONE_ON_ONE_PLANNED`).
- Create `src/coaching/one-on-ones/{one-on-ones.controller.ts, one-on-ones.service.ts, dto/*}`,
  `src/coaching/reviews/{coaching-reviews.controller.ts, coaching-reviews.service.ts,
  review-candidates.util.ts, dto/*}`.
- Modify `src/coaching/coaching.service.ts`, `src/coaching/coaching.module.ts`.
- Test `test/coaching-reviews.int-spec.ts`; extend `test/coaching.int-spec.ts` only if the refactor
  needs it.

**Interfaces:**
- Consumes: `TeamAccessService.getLedTeamMemberIds / assertActiveMember`, `activeMinutesBetween`.
- Produces:
  - `CoachingService.createSessionInTx(tx, input: { brokerageId; teamLeaderId; brokerId; topic;
    notes; leadId: string | null; actionItems: { title; dueAt: Date }[] }): Promise<CoachingSessionDto>`
    — no lead check, no notification; `createSession` keeps its validation and calls it, then
    notifies as today. `notifySessionCreated(session)` is the extracted notification step.
  - `appendAgendaItem(tx, oneOnOneId, text): Promise<void>` (enforces `MAX_AGENDA_ITEMS`).
  - `reviewCandidateReason(input): 'SLOW_FIRST_REPLY' | null` pure helper for the active-minutes rule.
  - Routes exactly as spec §4–5: `GET|PUT /team/members/:userId/one-on-one`,
    `POST /team/members/:userId/one-on-one/agenda`, `PATCH /team/one-on-one/agenda/:itemId`,
    `GET /team/coaching/candidates`, `POST|GET /team/coaching/reviews`,
    `GET /team/coaching/reviews/:id`, `POST /team/coaching/reviews/:id/comments`,
    `PUT /team/coaching/reviews/:id/feedback`.

- [ ] **Step 1: Failing unit tests** — `review-candidates.util.spec.ts`: assigned Sun 10:00 Cairo,
  first outbound 10:59 → null; 11:01 → `SLOW_FIRST_REPLY`; assigned 23:30, first outbound 08:30 next
  day (exactly 60 active min, night paused) → null; 08:31 → `SLOW_FIRST_REPLY`; no outbound and 61 active min passed → `SLOW_FIRST_REPLY`.
  `one-on-ones` DTO spec: `scheduledAt` in the past → 400; > 90 days → 400; `durationMin` 10 → 400.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** PUT 1:1: future next 1:1 → update; else create and copy not-done items;
  notify after commit with `dedupeKey = one-on-one:<id>:<scheduledAt ISO>`. Feedback send: one
  transaction, conditional `updateMany` on `{ id, status: TO_REVIEW }` (count 0 → 409), broker still
  an active member (else 409), `createSessionInTx` with the topic map and `leadId` = review lead only
  if `lead.assignedToId === brokerId`, link `coachingSessionId`, append the first sentence (split on
  `'. '`, ≤ 200 chars) to a future 1:1 when `addToOneOnOne`; `notifySessionCreated` after commit.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Integration** `test/coaching-reviews.int-spec.ts`:
  - 1:1: PUT creates; PUT again while future → same id rescheduled; after it passed → new id with the
    not-done items copied and done ones not; 31st agenda item → 400; toggling another leader's item →
    404; broker gets `ONE_ON_ONE_PLANNED`.
  - candidates: a slow-reply lead and a recently won deal appear with their reasons; a lead with a
    review doesn't; leader's own leads don't.
  - reviews: create → 201; second TO_REVIEW for the same lead → 409; lead with no WhatsApp activity →
    400; GET detail lists WhatsApp activities oldest first with comments; comment on an activity of
    another lead → 404; comment after REVIEWED → 409.
  - feedback: draft save keeps TO_REVIEW; send → REVIEWED, one coaching session (topic per map,
    notes = message), broker `COACHING_SESSION` notification, first sentence on the future 1:1; two
    concurrent sends → one 200 one 409, one session (Review Focus 3); lead reassigned before send →
    session `leadId` null; broker deactivated → 409 nothing saved; other leader → 404 (Review Focus 5).
- [ ] **Step 6:** full gates; commit `feat(backend): 1:1 planning and coaching chat reviews`.

### Task 3: Feedback on AI results

**Files:**
- Migration `prisma/migrations/20261201030000_ai_feedback/migration.sql`, `prisma/schema.prisma`
  (`AiFeedback`, enum `AiFeedbackTarget`).
- Create `src/ai-feedback/{ai-feedback.module.ts, ai-feedback.controller.ts,
  ai-feedback.service.ts, ai-feedback-body.pipe.ts, dto/*}`; register in `app.module.ts`.
- Test `src/ai-feedback/ai-feedback-body.pipe.spec.ts`, `test/ai-feedback.int-spec.ts`.

**Interfaces (produces):**
- `POST /ai-feedback` (BROKER, TEAM_LEADER), flat body `{ target, …fields }` per spec §7.
  `AiFeedbackBodyPipe` picks the DTO class by `target` (`INTENT`, `SLOT`, `PROFILE_UPDATE`, `SCORE`,
  `SUGGESTION`, `REACTION`), validates with `whitelist` + `forbidNonWhitelisted`; unknown target →
  400. Stored `payload` = the validated fields minus `target`, `leadId`, `activityId`.

- [ ] **Step 1: Failing unit tests** (`ai-feedback-body.pipe.spec.ts`): valid INTENT
  `{ activityId: <cuid>, intent: 'budget', correctTo: null }` passes; `intent: 'Budget!'` → 400;
  SLOT `value` serialized > 1024 bytes → 400; SCORE `reason: 'meh'` → 400; extra field → 400;
  `target: 'OTHER'` → 400.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** INTENT / PROFILE_UPDATE resolve the activity
  (must be INBOUND WHATSAPP) and its lead, then `LeadAccessService.findReadable`; others check the
  lead directly; REACTION also checks the property exists in the tenant. **Step 4: Run** → PASS.
- [ ] **Step 5: Integration** `test/ai-feedback.int-spec.ts`: each target stores one row with the
  expected `payload` and nothing on the lead / analysis changes; activity that is OUTBOUND → 400;
  another broker's lead → 404; TL of the lead's team → 201; other tenant → 404.
- [ ] **Step 6:** full gates; commit `feat(backend): store broker feedback on AI results`.
