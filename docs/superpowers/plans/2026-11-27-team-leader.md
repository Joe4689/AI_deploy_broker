# Team Leader Backend Implementation Plan

> **For agentic workers:** each task is delegated to agy (Antigravity CLI) as one brief, then
> reviewed, then CodeRabbit → simplify → code-review per branch. Steps use checkbox
> (`- [ ]`) syntax for tracking.

**Goal:** Add the Team Leader layer on top of the finished Broker vertical: team leads view,
manual and automatic withdrawal, coaching with action items, and a team dashboard.

**Architecture:** New `src/team/` module (members, team leads, reassign, coaching TL routes,
team dashboard controller method lives in `src/dashboard/`), new `src/coaching/` module
(service + broker `/me/coaching` routes), rotation job added to the existing
`ReminderScheduler`. One shared `transferLeadOwnership` helper used by manual and automatic
withdrawal. Same tenant client, RLS, validation and race-safety patterns as the Broker work.

**Tech Stack:** NestJS 12, Prisma 7.10 + `@prisma/adapter-pg`, PostgreSQL RLS, Jest
(unit / e2e / integration on embedded-postgres), class-validator, `@nestjs/schedule`.

**Spec:** `docs/superpowers/specs/2026-11-27-team-leader-design.md` (read it first; this plan
only adds the decisions it leaves open).

## Global Constraints

- Every new table: `brokerageId` column + `ENABLE ROW LEVEL SECURITY` + policy on
  `current_setting('app.brokerage_id', true)` exactly like
  `prisma/migrations/20261024090000_notifications/migration.sql`; GRANT to `brokeriq_app`.
- Queries via `this.prisma.tenant` / `this.prisma.tenantTransaction(async (tx) => …)`;
  scheduler per brokerage via `BrokeragesDirectory.listActiveIds()` + `withTenant(id)`.
  No new `SystemPrismaService` uses.
- Lead row lock: `` await tx.$executeRaw`SELECT id FROM leads WHERE id = ${leadId} FOR UPDATE` ``.
- Unauthorized access to a lead / member / session / item → **404**, never 403.
- Every route has `@Roles(...)`; ids use `ParseCuidPipe`; DTOs use class-validator and the
  control-char validators in `src/common/validation/`; responses are explicit DTOs.
- `notify()` is called **after** the transaction commits (it uses its own tenant client).
- No `NODE_ENV === 'test'`, `setTimeout`, `$queryRawUnsafe`/`$executeRawUnsafe` in `src`.
- Tests pass with no `.env`: `npm test`, `npm run test:e2e`, `npm run test:int`, `npm run lint`,
  `npm run build`.
- Stuck threshold: 3 days. Fresh-lead lifetime default: 60 minutes. Clock paused
  00:00–08:00 Africa/Cairo every day. Rotation batch cap: 200 leads per brokerage per run.
- One commit per task.

## Review Focus

1. A TL whose team has no other members (or who leads no team) calls every team route →
   empty lists / 404 on targets, never 500. Test in Task 1 and Task 2.
2. Rotation when the cursor user was deactivated or moved brokerage → starts from the first
   agent, never throws. Unit test in Task 3.
3. A lead assigned at 23:30 Cairo with a 60-minute lifetime → expires at 08:30, not 00:30.
   Unit test in Task 3 (`activeMinutesBetween`), including a span crossing two nights.
4. A call logged by the assignee while the rotation job holds candidates → the call wins,
   lead not moved. Integration race test in Task 3.
5. Coaching session for a broker who later moves to another team → the authoring TL still
   sees what they wrote; the new TL does not. Integration test in Task 4.

---

## Branch 1 — `feat/tl-team-leads` (on top of `feat/broker-extras`; design doc already committed)

### Task 1: Schema for ownership changes + team members + team leads view

**Files:**
- Create migration `prisma/migrations/20261127010000_team_leader_ownership/migration.sql`
- Modify: `prisma/schema.prisma` (ActivityType += `LEAD_REASSIGNED`, `LEAD_WITHDRAWN`;
  `Activity.fromUserId String?`, `Activity.toUserId String?` with relations to User and
  `@@index([brokerageId, fromUserId, occurredAt])`, `@@index([brokerageId, toUserId, occurredAt])`;
  `Lead.assignedManually Boolean @default(false)`)
- Create: `src/team/team.module.ts`, `src/team/team.controller.ts`, `src/team/team.service.ts`,
  `src/team/team-access.service.ts`, `src/team/utils/stuck-lead.util.ts`,
  `src/team/dto/{team-member.dto.ts,get-team-leads-query.dto.ts,team-lead-list-item.dto.ts,team-lead-list-response.dto.ts}`
- Modify: `src/app.module.ts` (import TeamModule); activity timeline mapper so the two new
  types render (content + from/to user names)
- Test: `src/team/utils/stuck-lead.util.spec.ts`, `test/team.int-spec.ts`

**Interfaces:**
- Produces:
  - `TeamAccessService.getLedTeamMemberIds(leaderId: string, tx?): Promise<string[]>` — active
    and inactive member ids of the team where `leaderId` = caller (includes the TL); `[]` if none.
  - `TeamAccessService.assertActiveMember(leaderId: string, userId: string, tx?): Promise<User>`
    — 404 unless `userId` is an active member of that team (the TL counts).
  - `StuckReason = 'OVERDUE_FOLLOW_UP' | 'NO_RECENT_ACTIVITY'`;
    `getStuckReasons(lead: { status; nextFollowUpAt; lastContactedAt; assignedAt }, now: Date): StuckReason[]`;
    `STUCK_INACTIVITY_DAYS = 3`; `buildStuckLeadFilter(now: Date): Prisma.LeadWhereInput`
    (same rule as SQL/Prisma `OR`).
  - Routes (all `@Roles(Role.TEAM_LEADER)`, controller prefix `team`):
    `GET /team/members` → `TeamMemberDto[]`
    `{ id, fullName, seniority, isActive, activeLeads, overdueFollowUps }`;
    `GET /team/leads` → `TeamLeadListResponseDto` (same paging shape as `LeadListResponseDto`),
    items = `LeadListItemDto` fields + `assignee: { id, fullName }` + `stuckReasons: StuckReason[]`.
    Query: `assigneeId?` (cuid, must be in team else empty result), `status?`, `stuck?`
    (boolean, `@Transform` from `'true'|'false'`), `search?`, `page`, `limit` (copy
    `GetMyLeadsQueryDto` limits).

- [ ] **Step 1: Write failing unit tests** in `stuck-lead.util.spec.ts`:
  `returns OVERDUE_FOLLOW_UP when nextFollowUpAt < now`;
  `returns NO_RECENT_ACTIVITY when lastContactedAt is 3 days + 1 min old`;
  `uses assignedAt when lastContactedAt is null`;
  `returns [] for WON and LOST leads`; `returns both reasons when both apply`.
- [ ] **Step 2:** `npm test -- stuck-lead` → FAIL (module not found).
- [ ] **Step 3:** schema + migration (`npx prisma migrate dev --create-only` style SQL, enum
  values via `ALTER TYPE "ActivityType" ADD VALUE`), then util, access service, service,
  controller, DTOs. Reuse `buildLeadSearchFilter` and the existing lead list mapper.
- [ ] **Step 4:** `npm test -- stuck-lead` → PASS.
- [ ] **Step 5: Integration tests** in `test/team.int-spec.ts` (copy setup from
  `test/leads.int-spec.ts`): Cairo TL sees broker1+broker2 leads and own leads;
  `assigneeId` of an Alex broker → empty list; `stuck=true` returns only stuck leads;
  broker calling `/team/leads` → 403 from RolesGuard (role check, not existence);
  Alex TL never sees Cairo leads; TL with no team → `[]` for both routes.
- [ ] **Step 6:** `npm run test:int -- team` → PASS; `npm run lint && npm run build`.
- [ ] **Step 7: Commit** `feat(backend): team members and team leads view for team leaders`.

### Task 2: `transferLeadOwnership` + manual reassign

**Files:**
- Create: `src/team/utils/transfer-lead-ownership.util.ts`,
  `src/team/dto/{reassign-lead.dto.ts,reassign-lead-response.dto.ts}`
- Modify: `src/team/team.controller.ts`, `src/team/team.service.ts`, `src/team/team.module.ts`
  (import NotificationsModule)
- Test: `src/team/dto/reassign-lead.dto.spec.ts`, extend `test/team.int-spec.ts`

**Interfaces:**
- Consumes: Task 1 `TeamAccessService`, `NotificationsService.notify(NotifyInput)`.
- Produces:
  ```ts
  type OwnershipChangeKind = 'LEAD_REASSIGNED' | 'LEAD_WITHDRAWN';
  interface OwnershipChange { activityId: string; leadId: string; leadName: string;
    fromUserId: string; toUserId: string; kind: OwnershipChangeKind; }
  // Caller holds the lead row lock inside tx.
  transferLeadOwnership(tx: Prisma.TransactionClient, input: {
    brokerageId: string; leadId: string; fromUserId: string; toUserId: string;
    actorUserId: string; kind: OwnershipChangeKind; reason?: string; now: Date;
  }): Promise<OwnershipChange>
  notifyOwnershipChange(notifications: NotificationsService, brokerageId: string,
    change: OwnershipChange): Promise<void>
  ```
  Effects exactly as spec §Shared (assignedAt = now, assignedManually = kind ===
  'LEAD_REASSIGNED', pending follow-ups + scheduled visits move, one Activity with
  fromUserId/toUserId, `recomputeLeadNextFollowUp` not needed since dueAt unchanged).
  Notifications: new owner `LEAD_ASSIGNED`; old owner `LEAD_REASSIGNED_AWAY` or
  `LEAD_WITHDRAWN`; dedupeKey `ownership:${activityId}`. Activity content: reason, or
  `'Fresh lead lifetime expired'` for LEAD_WITHDRAWN.
  - Route: `POST /team/leads/:id/reassign` `@Roles(TEAM_LEADER)`, body
    `ReassignLeadDto { toUserId: string (IsCuid); reason?: string (≤500, trimmed, multiline control-char rule) }`
    → `ReassignLeadResponseDto { leadId, fromUser: {id, fullName}, toUser: {id, fullName}, assignedAt }`.
  - Order inside `tenantTransaction`: lock lead → load lead → 404 unless the current assignee
    is in the caller's team (`getLedTeamMemberIds`) → 409 if WON/LOST → 409 if assignee ===
    toUserId → `assertActiveMember(caller, toUserId)` (404) → transfer. Notify after commit.

- [ ] **Step 1: Failing DTO tests**: rejects missing/invalid `toUserId`; rejects reason of 501
  chars; rejects reason with `\u0000`; accepts multiline reason.
- [ ] **Step 2:** `npm test -- reassign-lead.dto` → FAIL.
- [ ] **Step 3:** implement util, DTOs, service method `reassignLead(user, leadId, dto)`, route.
- [ ] **Step 4:** `npm test -- reassign-lead.dto` → PASS.
- [ ] **Step 5: Integration tests**: reassign broker1→broker2 moves lead, pending follow-up and
  scheduled visit to broker2, writes `LEAD_REASSIGNED` activity with from/to, sets
  `assignedManually = true`, creates both notifications; reassign to self works; target in
  other team → 404; inactive target → 404; lead of another team → 404; WON lead → 409; same
  assignee → 409; broker1 can no longer write the lead (PATCH → 404); two concurrent
  reassigns of the same lead to different targets → exactly one succeeds, the other 409
  (use the row-lock technique from `test/offers.int-spec.ts`).
- [ ] **Step 6:** `npm run test:int -- team` → PASS; lint + build.
- [ ] **Step 7: Commit** `feat(backend): team leader reassigns leads within the team`.

---

## Branch 2 — `feat/tl-lead-rotation` (on top of `feat/tl-team-leads`)

### Task 3: Fresh-lead lifetime and automatic round-robin withdrawal

**Files:**
- Create migration `prisma/migrations/20261127020000_fresh_lead_rotation/migration.sql`
  (`Brokerage.freshLeadLifetimeMinutes Int @default(60)` CHECK > 0,
  `Brokerage.rotationCursorUserId String?`; index on leads `(brokerageId, status, assignedAt)`)
- Create: `src/team/rotation/{active-minutes.util.ts,pick-next-agent.util.ts,lead-rotation.service.ts}`
- Modify: `src/notifications/reminder.scheduler.ts` (third job), `src/team/team.module.ts`
  (export `LeadRotationService`), notifications module imports as needed without a cycle
  (scheduler may move to depend on `LeadRotationService` via a forwardRef-free import:
  put the job registration in a new `src/team/rotation/rotation.scheduler.ts` that copies the
  `ReminderScheduler` pattern and the same `NOTIFICATIONS_SCHEDULER_ENABLED` switch — prefer this),
  `prisma/seed.ts` (one Cairo NEW lead assigned 3 hours ago to broker1, no activity, so the
  demo rotates it on the first run).
- Test: `src/team/rotation/*.spec.ts`, `test/lead-rotation.int-spec.ts`

**Interfaces:**
- Consumes: Task 2 `transferLeadOwnership`, `notifyOwnershipChange`.
- Produces:
  - `ROTATION_CRON_NAME = 'team_rotate_expired_fresh_leads'`, cron `*/5 * * * *`.
  - `activeMinutesBetween(from: Date, to: Date): number` — whole minutes of [from, to) whose
    Africa/Cairo wall time is in [08:00, 24:00). Use `getCairoMidnightForDate` /
    `getCairoStartOfDay` helpers; loop per Cairo day (≤ a few iterations), not per minute.
  - `pickNextAgent(agents: { id: string }[], cursorId: string | null, excludeId: string): string | null`
    — `agents` already ordered by `createdAt, id`; start after `cursorId` (or at index 0 if
    null/unknown), wrap, skip `excludeId`; `null` if no eligible agent.
  - `LeadRotationService.rotateExpiredLeads(now: Date = new Date()): Promise<void>` — per
    active brokerage (failures logged per brokerage, like `forEachBrokerage`):
    1. read lifetime; candidates = `status NEW`, `assignedToId not null`,
       `assignedManually = false`, `assignedAt < now − lifetime minutes`, order `assignedAt`,
       take 200.
    2. keep those with `activeMinutesBetween(assignedAt, now) >= lifetime`.
    3. per lead, own `tenantTransaction`: lock lead, then
       `` SELECT id FROM brokerages WHERE id = ${brokerageId} FOR UPDATE ``; re-check expiry
       (status, assignee, assignedManually, assignedAt, and no Activity by the assignee with
       `occurredAt >= assignedAt` and type not in LEAD_REASSIGNED/LEAD_WITHDRAWN); agents =
       active BROKER/TEAM_LEADER users ordered `createdAt, id`; `pickNextAgent`; null → skip;
       transfer with kind `LEAD_WITHDRAWN`, `actorUserId` = previous assignee; set cursor.
       Notify after commit.

- [ ] **Step 1: Failing unit tests** `active-minutes.util.spec.ts`:
  10:00→11:00 Cairo = 60; 23:30→00:30 = 30; 23:30→08:30 next day = 60; 07:00→09:00 = 60;
  23:00 day 1 → 09:00 day 3 = 60+960+60 = 1080; `to <= from` → 0.
  `pick-next-agent.util.spec.ts`: [a,b,c] cursor a exclude b → c; cursor c exclude a → b
  (wraps); cursor null exclude a → b; unknown cursor → first non-excluded; [a] exclude a → null;
  [] → null.
- [ ] **Step 2:** `npm test -- rotation` → FAIL.
- [ ] **Step 3:** implement utils, migration, service, scheduler, seed lead.
- [ ] **Step 4:** `npm test -- rotation` → PASS.
- [ ] **Step 5: Integration tests** `test/lead-rotation.int-spec.ts` (call
  `rotateExpiredLeads(fixedNow)` directly; scheduler disabled in tests): expired lead moves to
  the next agent and the cursor advances; 3 expired leads of one agent go to 3 different
  agents; lead with a NOTE by the assignee after assignedAt stays; `assignedManually` lead
  stays; lead assigned 23:30 Cairo not moved at 00:45 but moved at 08:31; lead in another
  brokerage untouched and agents never cross brokerages; deactivated agents skipped; race:
  hold the lead row lock in a parallel tx, log a CALL, release → rotation leaves it; a
  rotated lead keeps rotating on the next run if the new agent also ignores it.
- [ ] **Step 6:** `npm run test:int -- lead-rotation` → PASS; full `npm test`, lint, build.
- [ ] **Step 7: Commit** `feat(backend): rotate untouched fresh leads round-robin`.

---

## Branch 3 — `feat/tl-coaching` (on top of `feat/tl-lead-rotation`)

### Task 4: Coaching sessions and action items

**Files:**
- Create migration `prisma/migrations/20261127030000_coaching/migration.sql`
  (tables, enums `CoachingTopic`, `CoachingItemStatus`; NotificationType +=
  `COACHING_SESSION`, `COACHING_ITEM_DUE`, `COACHING_ITEM_DONE`; RLS on both tables;
  indexes `coaching_sessions(brokerageId, brokerId, createdAt)`,
  `coaching_sessions(brokerageId, teamLeaderId, brokerId, createdAt)`,
  `coaching_action_items(brokerageId, brokerId, status, dueAt)`)
- Create: `src/coaching/{coaching.module.ts,coaching.service.ts,me-coaching.controller.ts,team-coaching.controller.ts}`,
  `src/coaching/dto/*`, `src/coaching/mappers/coaching.mapper.ts`
- Modify: `src/notifications/notifications.service.ts` (`generateForBrokerage` adds coaching
  item reminders), notification utils (window + dedupe key), `prisma/seed.ts` (one Cairo
  session from leader.cairo to broker1.cairo with 2 items, one due tomorrow), `src/app.module.ts`
- Test: `src/coaching/dto/*.spec.ts`, `test/coaching.int-spec.ts`

**Interfaces:**
- Consumes: `TeamAccessService.assertActiveMember`, `LeadAccessService.findReadable`,
  `NotificationsService.notify`.
- Produces (schema exactly as spec §4; `notes` ≤ 4000, `title` ≤ 300, items 0–10, `dueAt`
  ISO string, must be > now):
  - TL routes (`@Roles(TEAM_LEADER)`):
    `POST /team/members/:brokerId/coaching` → `CoachingSessionDto` (201). `brokerId` must be
    an active member of the caller's team and ≠ caller (404).
    `GET /team/members/:brokerId/coaching?page&limit` → sessions where
    `teamLeaderId = caller AND brokerId = :brokerId` (no team check on read, so history
    survives team moves; empty if none).
    `PATCH /team/coaching/action-items/:id/cancel` → `CoachingActionItemDto`; 404 unless the
    item's session `teamLeaderId = caller`; 409 unless OPEN (conditional `updateMany`).
  - Broker routes (`@Roles(BROKER, TEAM_LEADER)`, controller prefix `me/coaching`):
    `GET /me/coaching?openItemsOnly&page&limit`;
    `POST /me/coaching/:id/acknowledge` (idempotent, 404 unless `brokerId = caller`);
    `POST /me/coaching/action-items/:id/done` (404 unless `brokerId = caller`; 409 unless
    OPEN; notifies TL `COACHING_ITEM_DONE`, dedupe `coaching-done:${itemId}`).
  - `CoachingSessionDto { id, topic, notes, lead: {id, fullName} | null, teamLeader: {id, fullName},
    broker: {id, fullName}, acknowledgedAt, createdAt, actionItems: CoachingActionItemDto[] }`;
    `CoachingActionItemDto { id, title, dueAt, status, completedAt }`.
  - Notifications: on create → broker `COACHING_SESSION`, dedupe `coaching:${sessionId}`;
    reminders → broker `COACHING_ITEM_DUE` for OPEN items with `dueAt` in
    [now − 24h, now + 24h], dedupe `coaching-due:${itemId}` (one reminder per item).

- [ ] **Step 1: Failing DTO tests**: 11 action items rejected; notes 4001 chars rejected;
  `dueAt` not ISO rejected; unknown topic rejected; control chars in title rejected.
- [ ] **Step 2:** `npm test -- coaching` → FAIL.
- [ ] **Step 3:** migration, module, service, controllers, mapper, reminders, seed.
- [ ] **Step 4:** `npm test -- coaching` → PASS.
- [ ] **Step 5: Integration tests** `test/coaching.int-spec.ts`: TL creates session with items
  for broker1 → broker1 gets notification and sees it in `/me/coaching`; broker2 cannot see
  it (list empty, acknowledge → 404, done → 404); TL coaching self → 404; broker of other
  team → 404; `leadId` not readable by TL → 404; past `dueAt` → 400; done twice → second
  409; cancel after done → 409; cancel by another TL → 404; acknowledge twice returns same
  `acknowledgedAt`; broker moved to a second Cairo team (created in the test) → old TL still
  lists the session, new TL's list empty; reminder job creates exactly one `COACHING_ITEM_DUE` per due item across two runs;
  RLS: Alex tenant client reads 0 coaching rows.
- [ ] **Step 6:** `npm run test:int -- coaching notifications` → PASS; full unit, lint, build.
- [ ] **Step 7: Commit** `feat(backend): coaching sessions with action items`.

---

## Branch 4 — `feat/tl-dashboard` (on top of `feat/tl-coaching`)

### Task 5: Team dashboard

**Files:**
- Create: `src/dashboard/dto/{team-dashboard-response.dto.ts,team-dashboard-member-row.dto.ts}`
- Modify: `src/dashboard/dashboard.controller.ts` (`GET /dashboard/team`,
  `@Roles(TEAM_LEADER)`, same `DashboardQueryDto`), `src/dashboard/dashboard.service.ts`
  (`getTeamDashboard(user, period)`), `src/dashboard/dashboard.module.ts` (import TeamModule)
- Test: `test/team-dashboard.int-spec.ts`

**Interfaces:**
- Consumes: `getCairoPeriodBounds`, `utcWallTime()` pattern from `getBrokerDashboard`,
  `TeamAccessService.getLedTeamMemberIds`.
- Produces: `TeamDashboardResponseDto { period, from, to, totals: TeamDashboardMemberRowDto-without-member, members: TeamDashboardMemberRowDto[] }`;
  row = `{ member: {id, fullName, seniority}, activeLeads, newLeadsInPeriod, contactedRate
  (0–1, 2 decimals, 0 when denominator 0), overdueFollowUps, siteVisitsCompleted, dealsWon,
  commission (string decimal, like broker dashboard), leadsWithdrawnFrom, leadsReceived,
  coachingOpenItems, coachingOverdueItems }`. Definitions exactly as spec §5. Totals:
  sums, `contactedRate` recomputed from summed numerator/denominator. Members ordered by
  fullName. One grouped SQL query per metric family (no per-member query loop).

- [ ] **Step 1: Integration tests first** (`test/team-dashboard.int-spec.ts`, fixed `now`):
  seed a period with known numbers for broker1/broker2 and assert every field of both rows
  and totals; a lead withdrawn from broker1 in the period counts in broker1's
  `newLeadsInPeriod` and `leadsWithdrawnFrom` and broker2's `leadsReceived`; a lead counted
  for two members is counted once in totals' unique counts; empty team → zero totals,
  `members: []`; broker calling → 403; Alex data never appears.
- [ ] **Step 2:** `npm run test:int -- team-dashboard` → FAIL.
- [ ] **Step 3:** implement DTOs, service method, route.
- [ ] **Step 4:** `npm run test:int -- team-dashboard` → PASS.
- [ ] **Step 5:** full verification with no `.env`: `npm test`, `npm run test:e2e`,
  `npm run test:int`, `npm run lint`, `npm run build`, `npm run security:audit`;
  `npm run demo` smoke (login as leader.cairo → `/team/leads`, `/dashboard/team`).
- [ ] **Step 6: Commit** `feat(backend): team dashboard for team leaders`.
