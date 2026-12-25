# Team Leader backend — design

Date: 2026-11-27. Status: draft for owner approval.

## Intent

BrokerIQ is a graduation-project CRM for Egyptian real-estate brokerages. The Broker
vertical is done (5 stacked PRs, #2–#6). The Team Leader **extends** the Broker: every
Broker endpoint already accepts `TEAM_LEADER`, and a TL can already *read* any lead or deal
whose assignee is in the team they lead (`LeadAccessService.findReadable`,
`DealsAccessService`). What is missing is what a TL does *on top of* brokering:
supervise the team, take leads off stuck agents, coach fresh agents, and see team
performance.

Success: a TL can log in to the demo, see every lead in their team with stuck ones
flagged, move a lead to another agent, record a coaching session with action items the
broker then completes, and see a team dashboard; and an untouched fresh lead visibly
rotates to the next agent on its own.

## Goals

1. **Team leads view** — every lead assigned to a member of the TL's team, filterable.
2. **Manual withdrawal (reassign)** — TL moves a lead to a team member or themselves.
3. **Automatic withdrawal (fresh-lead lifetime)** — a fresh lead nobody acts on moves to
   the next agent in the brokerage, repeating until someone acts.
4. **Coaching** — sessions with notes and action items; broker acknowledges and completes.
5. **Team dashboard** — team totals plus one row per member, including withdrawals and
   coaching follow-through.

## Non-goals

- The weighted assignment formula (senior agents get more slots) and initial assignment of
  incoming leads — still an open item in the project summary. Only *rotation* is built now.
- Sales Manager cross-team redistribution, targets, reports.
- An endpoint to edit the fresh-lead lifetime (column + seed value only; Sales Manager /
  admin settings come later).
- Editing or deleting coaching sessions after creation (it is a log).
- An unassigned lead pool. No lead is ever left without an owner.

## Anti-goals

- A TL must never read or change anything outside their own team (except leads that
  rotation or reassignment put *into* their team). Cross-tenant access stays impossible
  (RLS + `brokerageId`).
- Coaching notes are private to the authoring TL and the coached broker. Not visible to
  other brokers or other TLs.
- No 403s that reveal existence: unauthorized access to a lead/member/session is 404,
  same as the Broker vertical.

## Constraints (carried from the Broker work)

- NestJS 12, Prisma 7 + `@prisma/adapter-pg`, Postgres RLS on `app.brokerage_id`
  (ENABLE, not FORCE) for every new table, tenant client via `PrismaService.tenant` /
  `tenantTransaction`. `SystemPrismaService` stays limited to its current allowed uses;
  the scheduler iterates brokerages with `BrokeragesDirectory.listActiveIds` and
  `withTenant(id)` like `NotificationsService.generateDueReminders`.
- Race safety: conditional `updateMany` + 409, or lead row lock `SELECT … FOR UPDATE`.
- Validation on every DTO (class-validator, control-char validators), trimmed response
  DTOs, `ParseCuidPipe` on ids, `@Roles(...)` on every route, throttling as today.
- The 20-item security checklist applies.
- Tests must pass with no `.env` (unit, e2e, integration on embedded Postgres).

## Approaches considered

**Withdrawal semantics.** (A) Withdraw = TL takes the lead / reassigns within the team —
*chosen for manual withdrawal*. (B) Withdraw to an unassigned pool — rejected: no
assignment engine exists yet, so pooled leads would sit idle; owner wants no ownerless
leads.

**Automatic rotation pool.** (A) Same team, least-loaded first. (B) Whole brokerage,
round-robin — *chosen by the owner*. Closer to the future assignment engine.

**Coaching.** (A) Coaching log only. (B) Log + action items with due dates, broker marks
done, reminders, dashboard columns — *chosen by the owner*: coaching is about
follow-through, B makes it visible.

## Design (decided)

### Shared: changing a lead's owner

One internal function `transferLeadOwnership(tx, lead, toUserId, actorId, kind, reason?)`
used by both manual and automatic withdrawal, inside a transaction holding the lead row
lock:

- `lead.assignedToId = toUserId`, `lead.assignedAt = now` (this restarts the lifetime clock),
  `lead.assignedManually = true` for manual reassign, `false` for automatic rotation
  (new column `Lead.assignedManually Boolean @default(false)`).
- Pending follow-ups (`status = PENDING`) and scheduled site visits (`status = SCHEDULED`)
  of that lead move to the new owner (`userId = toUserId`), so reminders reach whoever owns
  the lead and the old owner keeps no write path. No calendar-clash check for transferred
  visits (the new owner can reschedule).
  `shortcut: no double-booking check on transferred visits, add one if pilots complain.`
- Offers are left as they are (the new owner can supersede).
- Writes one Activity on the lead: new `ActivityType` values `LEAD_REASSIGNED` (manual)
  and `LEAD_WITHDRAWN` (automatic). `userId` = actor (TL for manual; for automatic, the
  previous assignee, since `Activity.userId` is required), `content` = reason / "Fresh lead
  lifetime expired", plus new nullable columns `fromUserId`, `toUserId` on Activity so the
  dashboard can count withdrawals per agent.
- Notifications (existing `notify()`, types already in the enum): new owner gets
  `LEAD_ASSIGNED`; previous owner gets `LEAD_REASSIGNED_AWAY` (manual) or
  `LEAD_WITHDRAWN` (automatic). Dedupe key includes the activity id.

### 1. Team leads view and members

- `GET /team/members` (TEAM_LEADER) — members of the team the caller leads (includes the
  TL, who is a member of their own team in the seed): id, fullName, seniority, isActive,
  counts of active leads and overdue follow-ups. Used as the reassign picker.
- `GET /team/leads` (TEAM_LEADER) — leads whose assignee is a member of the caller's team.
  Query: `assigneeId?`, `status?`, `stuck?` (boolean), `search?` (same name/phone
  blind-index search as `/leads/my`), `page`, `limit`. Same item shape as the broker queue
  plus `assignee { id, fullName }` and `stuckReasons[]`.
- **Stuck** (open leads only, i.e. not WON/LOST): `OVERDUE_FOLLOW_UP` when
  `nextFollowUpAt < now`; `NO_RECENT_ACTIVITY` when `coalesce(lastContactedAt, assignedAt)`
  is older than 3 days. Constant, not configurable.
- A TL who leads no team gets empty lists (not an error).

### 2. Manual withdrawal

- `POST /team/leads/:id/reassign` (TEAM_LEADER), body `{ toUserId, reason? }`
  (reason ≤ 500 chars, control-char validated).
- Lead must be readable by the TL via the team rule (else 404), open (WON/LOST → 409),
  and not already assigned to `toUserId` (409). `toUserId` must be an active member of the
  caller's team, or the caller (else 404).
- Runs `transferLeadOwnership` with kind `LEAD_REASSIGNED`. Concurrency: lead row lock;
  re-check assignee after the lock.

### 3. Automatic withdrawal (fresh-lead lifetime)

- New column `Brokerage.freshLeadLifetimeMinutes Int @default(60)` (owner: 1 hour).
- **The clock pauses 00:00–08:00 Cairo time, every day** (owner decision; no weekend
  exception). Elapsed time = minutes between `assignedAt` and now that fall in
  08:00–24:00 Cairo. Pure function `activeMinutesBetween(from, to)` using the existing
  Cairo time helpers; SQL pre-filters candidates with `assignedAt < now − lifetime`
  (wall-clock is an upper bound of active time) and the function filters the rest.
- A lead is **expired** when: `status = NEW`, `assignedToId` not null,
  `assignedManually = false` (**a lead a TL hand-picked is exempt** — owner decision; it
  shows up as stuck instead), active minutes since `assignedAt` ≥ lifetime, and there is
  **no Activity by the current assignee with `occurredAt >= assignedAt`, ignoring
  `LEAD_REASSIGNED`/`LEAD_WITHDRAWN`** (any call, WhatsApp, note, status change, share…
  counts as taking action; ownership changes do not).
- **Rotation order (true round-robin):** all active users of the brokerage with role
  BROKER or TEAM_LEADER, ordered by `createdAt, id`, and a per-brokerage cursor
  `Brokerage.rotationCursorUserId String?` (last agent who received a rotated lead).
  Next agent = the first in that order after the cursor, wrapping around, skipping the
  lead's current assignee; the cursor then moves to that agent. Unknown/deactivated cursor
  → start from the first agent. Fewer than 2 agents → do nothing. So 10 expired leads from
  one agent spread over the next 10 agents instead of all landing on one.
  This "pick next agent" step is one pure function
  `pickNextAgent(agents, cursorId, excludeId)` so the weighted formula can replace it.
  The cursor is read and written under a brokerage-row lock in each lead's transaction.
- Runs in the existing 5-minute scheduler (same `NOTIFICATIONS_SCHEDULER_ENABLED`
  switch), per active brokerage, as its own cron job. Each expired lead is moved in its own
  transaction with the lead row lock, re-checking the expiry condition after locking (so a
  call logged meanwhile wins). Uses `transferLeadOwnership` with kind `LEAD_WITHDRAWN`.
- Batch cap per brokerage per run (e.g. 200) to bound a run.

### 4. Coaching

New tables (RLS-enabled, `brokerageId` on each):

- `CoachingSession { id, brokerageId, teamLeaderId, brokerId, topic CoachingTopic,
  notes (≤ 4000), leadId?, acknowledgedAt?, createdAt }`
- `CoachingActionItem { id, brokerageId, sessionId, brokerId, title (≤ 300), dueAt,
  status CoachingItemStatus (OPEN | DONE | CANCELLED), completedAt?, createdAt, updatedAt }`
- `enum CoachingTopic { CALL_HANDLING, OBJECTION_HANDLING, PROPERTY_KNOWLEDGE,
  FOLLOW_UP_DISCIPLINE, NEGOTIATION, CLOSING, CRM_USAGE, OTHER }`

Team Leader routes:

- `POST /team/members/:brokerId/coaching` — body `{ topic, notes, leadId?, actionItems?:
  [{ title, dueAt }] (0–10) }`. `brokerId` must be an active member of the caller's team
  other than the caller (404). `leadId`, if given, must be readable by the TL. `dueAt`
  must be in the future. Broker gets a `COACHING_SESSION` notification.
- `GET /team/members/:brokerId/coaching` — sessions this TL wrote for that broker, newest
  first, with items, paginated.
- `PATCH /team/coaching/action-items/:id/cancel` — TL who wrote the session cancels an
  OPEN item (else 404/409).

Broker routes (BROKER and TEAM_LEADER, since a TL can be coached by nobody now but the
route is harmless):

- `GET /me/coaching` — sessions about me, newest first, with items, paginated; filter
  `openItemsOnly?`.
- `POST /me/coaching/:id/acknowledge` — sets `acknowledgedAt` once (idempotent: second
  call returns the same row).
- `POST /me/coaching/action-items/:id/done` — OPEN → DONE (conditional update, 409 if not
  OPEN). Notifies the authoring TL (`COACHING_ITEM_DONE`).

Reminders: the existing reminder job also creates `COACHING_ITEM_DUE` notifications for
OPEN items due within the next 24 h or overdue (same window/dedupe pattern as follow-ups).

New `NotificationType` values: `COACHING_SESSION`, `COACHING_ITEM_DUE`,
`COACHING_ITEM_DONE`.

Access: a session is visible to `teamLeaderId` and `brokerId` only; anyone else 404.

### 5. Team dashboard

- `GET /dashboard/team?period=` (TEAM_LEADER), same period values and Cairo-time bounds
  as `GET /dashboard/me` (reuse `dashboard/utils`, `utcWallTime()`).
- One row per team member + a totals row:
  - `activeLeads` (now), `newLeadsInPeriod` (currently owned leads assigned in period
    plus leads withdrawn from this agent in period, distinct),
    `contactedRate` (share of `newLeadsInPeriod` that the agent moved out of NEW; withdrawn
    ones count as not contacted, so losing leads to rotation lowers the rate).
    `shortcut: no full assignment history; initial assignment by the future engine should
    also write an ownership Activity, then compute from that.`
  - `overdueFollowUps` (now), `siteVisitsCompleted`, `dealsWon`, `commission` (period),
  - `leadsWithdrawnFrom` / `leadsReceived` (period, from the new Activity
    `fromUserId`/`toUserId`, both kinds),
  - `coachingOpenItems`, `coachingOverdueItems` (now).
- Unique-lead counts use `COUNT(DISTINCT)` as in the broker dashboard.

## Delivery

Stacked branches on top of `feat/broker-extras`, one commit per task, same pipeline as the
Broker work (agy implements → review → CodeRabbit → simplify → code-review →
verification with no `.env`):

1. `feat/tl-team-leads` — this doc, members + team leads view, `transferLeadOwnership`,
   manual reassign, Activity columns/types.
2. `feat/tl-lead-rotation` — lifetime column, expiry query, rotation function, cron job.
3. `feat/tl-coaching` — coaching tables, routes, notifications, reminders.
4. `feat/tl-dashboard` — team dashboard.

Each with unit tests for pure logic (stuck reasons, next-agent rotation) and integration
tests on embedded Postgres for access rules (other team / other tenant → 404), races
(reassign vs. call logged; rotation vs. call logged; double reassign), and RLS on the new
tables. Seed gets one coaching session and one fresh lead old enough to rotate in the demo.

## Calls made after the builder check (owner may override)

- Dashboard denominators include withdrawn leads (above) instead of adding a full
  assignment-history table.
- Ownership activities don't count as "taking action".
- True round-robin with a cursor instead of "next after current assignee".

## Left to the builder

- DTO and file layout following the existing modules (`src/team/`, `src/coaching/`).
- Exact pagination defaults (copy `/leads/my`).
- Migration names and index choices.
- Swagger annotations matching the existing controllers.
