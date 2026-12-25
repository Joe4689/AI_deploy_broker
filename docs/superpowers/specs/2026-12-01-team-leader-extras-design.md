# Team-leader extras (backend for the team screens) — design

Date: 2026-12-01. Status: approved by the owner 2026-12-01.

## Intent

The frontend team-leader app (branch `feat/team-leader-web`, folder `team-leader/`) calls team
functions our backend does not have yet. The owner chose to build the missing backend before
connecting the frontend (connection = a later project). This project covers the team-leader pieces
that need no outside service: targets, "let the system assign", nudges, 1:1 planning, coaching chat
reviews, a broker ranking for the Reassign drawer, and storing broker feedback on AI results.

Success: the write calls of `team-leader/src/core/api/team.ts` (`saveTargets`, `returnToPool` →
auto-assign, `nudge`, `planOneOnOne`, `addAgendaItem`, `toggleAgendaItem`, `addComment`,
`saveFeedback`), its reads `targets`, `reviews`, `suggest`, and `corrections.submit` each have a
backend endpoint that can serve them, with every rule enforced on the server.

## Order of the bigger effort (owner, 2026-12-01)

1. **This project.** 1b. Team read screens (next project, own design): `summary`, `brokers`,
`attention`, `broker` detail, and the Team leads tabs/filters (unreplied, stale, won this month),
which need numbers the backend doesn't compute yet (first-reply time, stale/unreplied counts,
per-broker pipeline, attention items). 2. Unit matching (rule-based). 3. Connect the frontend (login, one app for both
roles, data mapping). Later: lead score (M2), sending WhatsApp (Twilio), Copilot.

## Owner decisions (2026-12-01)

1. Build the missing backend first, then connect the frontend.
2. **No unassigned pool.** The 27 Nov rule stays: no lead is ever left without an owner. The
   frontend's "Unassigned pool" tab will be dropped, and "Return to pool" becomes **"Let the system
   assign"**: the lead goes straight to the next broker in the round-robin, never back to the
   current owner.
3. Approach A (below): backend-style endpoints, every number and rule computed on the server.

## Goals

- Team targets per quarter, split per broker by the team leader, with closed deals and projections.
- "Let the system assign" for one lead.
- Nudge a broker about some of their leads (in-app notification for now).
- 1:1 planning per broker with a checkable agenda.
- Coaching chat reviews: comments on messages, draft/send feedback, sending creates a coaching
  session (the existing broker flow then applies).
- Ranked broker suggestions for reassigning a lead.
- Store broker feedback on AI results as training data.

## Non-goals

- Lead score, Copilot (including the "pattern Copilot found" on broker detail), WhatsApp sending.
  WhatsApp nudges come with the Twilio project.
- A Sales Manager role or screen. The team target is seeded for now.
- Changing automatic assignment or rotation. Capacity (below) is shown, but rotation doesn't use it
  (the weighted assignment formula is still the owner's open item).
- The frontend changes themselves (dropping the pool tab etc.) — done in the connection project.
- The team read screens listed under 1b above (`summary`, `brokers`, `attention`, `broker`,
  `allLeads`, the `leads` tabs and filters). They reuse helpers from this project (first-reply
  minutes, active count, capacity), so build those as shared utilities.
- Bulk endpoints. The frontend's bulk bar loops over per-lead calls (max 8 rows a page).

## Anti-goals

- A lead without an owner, ever.
- A rule only the browser enforces (split must add up, team membership, capacity flag).
- AI feedback changing lead data or analyses. It is stored only.

## Constraints

Everything from the Broker, Team Leader and M1 work: RLS on every new table (`brokerageId`, ENABLE +
tenant policy + GRANT like `20261024090000_notifications`), tenant client / `tenantTransaction`
only, raw SQL only as tagged templates with `utcWallTime` bounds and never reading timestamps back,
404-not-403, DTO validation with the control-char validators, explicit response DTOs, race-safe
writes (row lock / conditional update + 409), tests pass with no `.env`, the 20-item security
checklist. Team-leader routes use `@Roles(TEAM_LEADER)` and `TeamAccessService`
(`getLedTeamMemberIds`, `assertActiveMember`); "my team" = members of the team the caller leads
plus the caller.

## Approaches considered

- **A. Backend-style endpoints, server computes everything (chosen).** Same style as the existing
  API; the frontend's `src/core/api` maps responses to its types in the connection project. Keeps
  the backend independent of one UI (the mobile app can reuse it) and keeps rules on the server.
- B. Endpoints returning the frontend's exact types (`TargetSplit`, `{en, ar}` texts). Little
  mapping, but ties the backend to one UI and its mock types.
- C. Backend stores raw data, browser computes rules. Least code, but rules can be bypassed.

## Design

### 1. Targets

- Tables: `TeamTarget { id, brokerageId, teamId, quarterStart (date, first day of a calendar
  quarter, Cairo), dealsTarget Int, salesValueEgp Decimal?, setByLabel String?, splitSavedAt?,
  splitSavedById?, unique(teamId, quarterStart) }` and `BrokerTarget { id, brokerageId,
  teamTargetId, userId, dealsTarget Int ≥ 0, unique(teamTargetId, userId) }`.
- The seed creates the team target for the quarter of the seed's run date **and the next quarter**
  for each seeded team (48 deals / 360M EGP for the demo team, `setByLabel` "Sales manager"), with
  an initial split for the current quarter only. `npm run demo` seeds on every start, so the demo
  always has a current target. No API sets the team target (Sales Manager project).
- `GET /team/targets` (current quarter): `{ quarter: { label: "Q4 2026", start, end }, teamTarget,
  salesValue, setBy, savedAt, rows: [{ userId, fullName, isYou, target, closed, projected: { min,
  max }, status }], totals: { target, closed, projected: { min, max } } }`. Rows = the caller and
  every active member (target 0 when no `BrokerTarget`). No team target for this quarter → 404 with
  `code: 'NO_TEAM_TARGET'` (the frontend shows "no target set yet"); targets never carry forward.
- `closed` = deals with `closedById` = that user and `signedAt` inside the quarter (Cairo bounds).
- `projected` (design call): elapsed = days from quarter start to today (min 1), remaining = days
  to quarter end; pace = closed / elapsed; `min = closed + floor(pace × remaining × 0.8)`,
  `max = closed + ceil(pace × remaining × 1.2)`. Calendar days, not working days (avoids a holiday
  table). `status` = the frontend rule from `team-leader/src/core/logic/team.ts` `targetStatus`
  (ahead / on_track / at_risk / behind).
- `PUT /team/targets` body `{ rows: [{ userId, target (0–999) }] }`: exactly one row per member
  shown in GET (missing or extra or foreign ids → 400/404), sum must equal `dealsTarget` → 400 with
  `{ code: 'SPLIT_MISMATCH', total, teamTarget }`. In one transaction: lock the `TeamTarget` row
  (`FOR UPDATE`), upsert rows, set `splitSavedAt` / `splitSavedById`. Returns the GET shape.

### 2. Let the system assign

- `POST /team/leads/:id/auto-assign` (no body). The lead must be an open lead (not WON/LOST)
  owned by someone in "my team" (else 404). In one transaction, same locking order as the rotation
  (lead `FOR UPDATE`, then brokerage `FOR NO KEY UPDATE`): pick with the existing `pickNextAgent`
  over the same brokerage-wide eligible list and cursor the rotation uses, excluding the current
  owner; move with `transferLeadOwnership` (activity `LEAD_REASSIGNED`, `assignedAt = now`),
  `assignedManually = false` (automatic rules apply again), advance `rotationCursorUserId`;
  notifications via `notifyOwnershipChange` after commit. No eligible agent → 409, lead unchanged.
- Existing code to change: `transferLeadOwnership` hard-codes `assignedManually: kind ===
  'LEAD_REASSIGNED'`; add an optional `assignedManually` input (default = today's behaviour).
  `notifyOwnershipChange` tells the old owner "to another team member"; give it a variant for a
  lead that left the team ("reassigned by your team leader").
- The pick is brokerage-wide (owner's rotation rule), so the lead may leave the team; the response
  says who got it: `{ leadId, assignedTo: { id, fullName }, leftTeam: boolean }`.

### 3. Nudge

- `POST /team/members/:userId/nudge` body `{ leadIds?: string[] (0–20, unique CUIDs), note?: string
  (≤ 300, single line) }`. Member must be an active member of my team (404); every lead must be
  assigned to that member (404). Creates one notification of new type `NUDGE` for the member
  (title "Your team leader nudged you", body = note or "About N leads", `leadId` set when exactly
  one lead, `entityId` = leader id, `dedupeKey = nudge:<new cuid>`). At most one nudge per member
  per leader in any 10-minute window: in one transaction, lock the member's `users` row
  (`FOR NO KEY UPDATE`), check for a `NUDGE` notification to that member with `entityId` = leader
  and `createdAt` within the last 10 minutes (→ 429), then insert directly with the tx client
  (`NotificationsService.notify` silently skips duplicates and returns nothing, so it can't report
  the limit). Returns 201 `{ sentAt }`.

### 4. 1:1 planning

- Tables: `OneOnOne { id, brokerageId, teamLeaderId, brokerId, scheduledAt, durationMin (15–120,
  default 30), createdAt, updatedAt }`, `OneOnOneAgendaItem { id, brokerageId, oneOnOneId, text
  (1–200, single line), done Boolean, createdAt }`.
- "The broker's next 1:1" = the newest `OneOnOne` for (leader, broker).
- `GET /team/members/:userId/one-on-one` → `{ id, scheduledAt, durationMin, agenda: [{ id, text,
  done }] } | null`.
- `PUT /team/members/:userId/one-on-one` body `{ scheduledAt (future, ≤ 90 days), durationMin? }`:
  if the next 1:1 is still in the future → reschedule it; otherwise create a new one and copy its
  not-done agenda items. Notifies the broker (new type `ONE_ON_ONE_PLANNED`, dedupe per 1:1 id +
  scheduledAt).
- `POST /team/members/:userId/one-on-one/agenda` `{ text }` (max 30 items → 400; no 1:1 → 404).
- `PATCH /team/one-on-one/agenda/:itemId` `{ done: boolean }` (item must belong to a 1:1 of mine).
- Only the leader sees 1:1s for now; the broker only gets the notification.

### 5. Coaching chat reviews

- Tables: `CoachingReview { id, brokerageId, teamLeaderId, brokerId, leadId, reason
  (SLOW_FIRST_REPLY | WON_EXAMPLE | OTHER), status (TO_REVIEW | REVIEWED), feedbackRating (KEEP |
  WORK_ON)?, feedbackMessage?, feedbackAddToOneOnOne Boolean default false, feedbackSavedAt?,
  coachingSessionId? @unique, createdAt, updatedAt }`, `CoachingReviewComment { id, brokerageId,
  reviewId, afterActivityId (FK activities), text (1–1000, multiline rules), createdAt }`.
- **Where reviews come from** (design call; the frontend's AI-picked reasons need M3, which is
  later): `GET /team/coaching/candidates` lists rule-based suggestions, computed on read, not stored:
  - SLOW_FIRST_REPLY: a member's lead assigned in the last 14 days whose first OUTBOUND activity by
    that member came more than 60 active minutes after `assignedAt` (reuse `activeMinutesBetween`,
    night pause included), or none yet after 60 active minutes;
  - WON_EXAMPLE: a member's deal signed in the last 30 days.
  Leads that already have a review are left out. Max 20, newest first.
- `POST /team/coaching/reviews` `{ leadId, reason }`: lead must be owned by an active member of my
  team (not me), and have at least one WhatsApp activity; one TO_REVIEW review per lead (409).
- `GET /team/coaching/reviews?status=TO_REVIEW|REVIEWED` (list, newest first, max 50) and
  `GET /team/coaching/reviews/:id` → review + `messages` = the lead's WHATSAPP activities (both
  directions), oldest first, max 200, + comments + feedback.
- `POST /team/coaching/reviews/:id/comments` `{ afterActivityId, text }`: the activity must be a
  WhatsApp activity of the review's lead; 409 once REVIEWED.
- `PUT /team/coaching/reviews/:id/feedback` `{ rating, message (1–2000, multiline), addToOneOnOne,
  send: boolean }`. `send: false` saves a draft. `send: true`, in one transaction with a conditional
  update on `status = TO_REVIEW` (else 409): status REVIEWED, create a `CoachingSession` through the
  existing coaching service code — `createSession` today opens its own transaction, checks the lead
  before it, and notifies itself, so extract a part that takes a tx client and leaves the
  notification to the caller (topic: SLOW_FIRST_REPLY → FOLLOW_UP_DISCIPLINE, WON_EXAMPLE →
  CLOSING, OTHER → OTHER; notes = message; leadId = the review's lead if it is still assigned to that
  broker, else null — feedback on a past chat stays valid after a reassign; no action items), link
  `coachingSessionId`; if `addToOneOnOne` and the broker has a future 1:1, append the message's first
  sentence (≤ 200 chars) to its agenda. If the broker is no longer an active member of my team →
  409 and nothing is saved. The broker gets the existing `COACHING_SESSION`
  notification after commit.
- Comments are visible to the leader only; the broker sees the sent feedback as a coaching session.

### 6. Broker ranking for Reassign

- `GET /team/leads/:id/suggested-brokers`: lead owned by someone in my team (404). Candidates =
  active members of my team except the current owner and except me. Top 3 by `fit`:
  - `dealsInArea` = deals closed by the candidate (all time) whose property's project `area` is in
    the lead's `preferredAreas`;
  - `firstReplyMin` = median over the candidate's leads assigned in the last 30 days of active
    minutes from `assignedAt` to their first OUTBOUND activity (no data → team median, else 0);
  - `active` = the candidate's open leads; `capacity` = 25 for brokers, 12 for team leaders
    (constants, display only); `overCapacity = active ≥ capacity`;
  - `fit = clamp(0.7 + 0.05 × min(dealsInArea, 3) − 0.006 × firstReplyMin − (overCapacity ? 0.12
    : 0), 0.4, 0.95)` (the frontend formula);
  - `facts`: `deals_in_area` if ≥ 2, always `first_reply`, `knows_area` if exactly 1, else `load`
    when not over capacity.
  Response `[{ userId, fullName, fit, facts, active, capacity, overCapacity }]`.

### 7. Feedback on AI results

- Table `AiFeedback { id, brokerageId, userId, target (INTENT | SLOT | PROFILE_UPDATE | SCORE |
  SUGGESTION | REACTION), leadId, activityId?, payload Json, createdAt }`, index (brokerageId,
  target, createdAt).
- `POST /ai-feedback` (BROKER, TEAM_LEADER), validated per `target`:
  - INTENT `{ activityId, intent, correctTo | null }`; PROFILE_UPDATE `{ activityId, action: wrong |
    undo }` — activity must be an INBOUND WhatsApp activity of a lead the caller can read;
  - SLOT `{ leadId, slot, value, previous }`; SCORE `{ leadId, reason: too_high | too_low |
    wrong_next_step }`; SUGGESTION `{ leadId, action: done | snooze | skip, reason? (≤ 200) }`;
    REACTION `{ leadId, propertyId, reaction: liked | wrong_area | wants_visit | too_expensive,
    accepted }` — lead readable by the caller.
  - `intent`, `correctTo`, `slot`: `^[a-z_]{1,40}$` (frontend and M1 vocabularies differ; the
    connection project maps them). `value` / `previous`: JSON, ≤ 1 KB serialized.
  Stored as is; nothing else changes. 201 `{ id }`. Lead not readable → 404.

### Delivery

One branch `feat/tl-extras`, stacked on `feat/m1-integration` (needs the team module and
`Activity.direction`), one PR, three tasks / commits:
1. Targets, let the system assign, nudge, broker ranking (+ seed for targets).
2. 1:1 planning and coaching chat reviews.
3. AI feedback.
Same workflow: agy implements each task, then a review re-runs the gates, then CodeRabbit →
simplify → code-review.

## Design calls (owner may override)

- Projection formula (pace ± 20 %, calendar days).
- Capacity 25 / 12 as display-only constants; rotation unchanged.
- Nudge = in-app notification, one per member per 10 minutes.
- Coaching review candidates from two rules (slow first reply, won example); the "prices before a
  visit" reason and AI talking points wait for M3.
- A sent review becomes a coaching session; comments stay leader-only.
- AI feedback accepts free-form intent/slot names (snake_case) and only stores them.
- Team read screens split out as project 1b with its own design.
- Seed creates the current and next quarter's team target; no carry-forward; 404 `NO_TEAM_TARGET`.
- A review whose lead moved to someone else can still be sent; the coaching session then has no
  lead attached. Inactive/left broker → 409.
- Nudge limit is a sliding 10-minute window checked under a row lock.

## Left to the builder

File layout, DTO and table names, Swagger wording, migration names, index choices, the exact
notification texts.
