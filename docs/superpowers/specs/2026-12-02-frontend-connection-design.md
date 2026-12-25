# Frontend connection (team read screens + live web app) — design

Date: 2026-12-02. Status: decided under the owner's standing instruction of 2026-12-01
("finish all the work as we planned without asking me … connect the frontend with the backend …
put the connected stuff on main"). Every call below can be overridden.

## Intent

Run the friend's React web app (branch `feat/team-leader-web`) against the real NestJS backend and
M1, so a broker and a team leader log in and work on real data. The owner wants something like
Swagger to show the system is connected; the backend already serves Swagger at `/api/docs` and the
M1 FastAPI service serves its own docs at `/docs`.

## Order (as planned with the owner)

1. Team-leader extras (done, PR `feat/tl-extras`).
1b. Team read screens — the backend part of this document (branch `feat/team-reads`).
2. Unit matching — already exists (`GET /leads/:id/property-matches`, 0–100 score + reasons), so it
   needs only mapping in the web app.
6. Connect the web app — the frontend part of this document (branch `feat/web-connect`).
Later (owner): lead score (M2), sending WhatsApp, Copilot.

## Decisions

1. **One app for both roles.** The connected app is `team-leader/` (it contains every broker screen
   plus "My team", and already hides team pages from brokers). The role comes from the login.
   `frontend/` stays as the friend left it (mock data) and is not part of the demo.
2. **Live by default, mock still available.** `team-leader/src/core/api/index.ts` picks `live`
   (HTTP to the backend) unless `VITE_API_MODE=mock`. Vitest runs in mock mode, so the friend's
   tests keep passing. The UI still only imports `@/core/api`.
3. **Auth.** New Login page (email + password) → `POST /auth/login`. Access token in memory, refresh
   token in `sessionStorage` (tab-scoped; survives reload, not a new tab). 401 → one refresh
   attempt (`POST /auth/refresh`) → retry, else back to Login. Logout → `POST /auth/logout`.
   `GET /auth/me` provides the user; `meSync()` returns the cached user (loaded before the app
   renders). Shortcut noted: httpOnly refresh cookies would be safer; that needs a backend change.
4. **Dev proxy.** Vite proxies `/api` → `http://localhost:3000`, so no CORS setup is needed.
5. **Features with no backend yet** (owner deferred them) show the app's existing "AI unavailable"
   states, never fake data:
   - lead score → `status: 'unavailable'` (the queue sorts by latest activity, as in `?mock=ai-off`);
   - Copilot ask → a fixed "Copilot is not connected yet" answer; draft reply → `null`;
   - WhatsApp status → not connected, templates → `[]`;
   - agenda suggestions → `[]`; snooze / done / skip / restore on Today → kept in memory for the
     session and reported to `/ai-feedback` (`SUGGESTION`) so the feedback is still collected.
6. **Messages.** A chat = the lead's WHATSAPP activities. Sending = logging an OUTBOUND WhatsApp
   activity (status shown as sent; real sending comes with Twilio). A **"Log client message"**
   action in the thread logs an INBOUND message, which triggers M1. Inbound messages show M1's
   intents (from `GET /leads/:id/ai-suggestions`, matched by `activityId`), and pending suggestions
   show with **Apply** / **Dismiss** (`POST …/apply` / `…/dismiss`); applied values update the lead.
7. **Mapping rules** (in one file, `core/api/live/mappers.ts`):
   - names → `{ en: fullName, ar: fullName }`; gender → `'male'` default (no column);
   - stage: NEW→1, CONTACTED→2, QUALIFIED→3, PROPERTIES_SENT→3, SITE_VISIT→4, NEGOTIATION→5;
     WON/LOST → outcome `won` / `lost`; `setStage` maps back (3 → QUALIFIED);
   - area strings ↔ `AreaKey`: "New Cairo"→`new_cairo`, "Fifth Settlement"→`fifth_settlement`,
     "New Heliopolis"→`new_heliopolis`, "Sheikh Zayed"→`sheikh_zayed`, "6th of October"/
     "October"→`october`, others ignored for slots;
   - property type ↔ `UnitType` (APARTMENT, VILLA, TOWNHOUSE, DUPLEX; others shown as apartment);
   - money: backend decimals (strings) → numbers;
   - corrections → `POST /ai-feedback` with the matching `target`.
8. **Matches** = `GET /leads/:id/property-matches`: score ≥ 50 → matched, else excluded with its
   reasons; reactions → `/ai-feedback` (`REACTION`); "send" → `POST /leads/:id/property-options`.
9. **Team screens** use the new read endpoints below plus the extras endpoints. "Return to pool"
   is relabelled **"Let the system assign"** and calls `POST /team/leads/:id/auto-assign`; the
   **Unassigned pool** tab is removed (owner, 2026-12-01).

## Backend additions (`feat/team-reads`, stacked on `feat/tl-extras`)

Definitions: *unreplied* = open lead with no OUTBOUND non-ownership activity by its assignee since
`assignedAt`; *stale* = open lead whose latest non-ownership activity (or `assignedAt` when none) is
4+ Cairo calendar days ago; *week* = the Cairo work week (`getCairoPeriodBounds('week')`).

- `GET /team/overview` (TL): `{ asOf, team: { id, name }, brokerCount, activeLeads, unreplied:
  { count, longestMin, brokerId }, firstReply: { teamMin, targetMin: 15 }, target: { done, total,
  endsAt, daysLeft } | null, stale: { count, days: 4, topBrokerIds (≤ 2), topCount },
  distributionToday: { auto, manual }, coachingQueue: [{ brokerId, reason, reviewId,
  oneOnOneAt }] }` (auto = LEAD_WITHDRAWN activities today on team leads; manual = LEAD_REASSIGNED
  activities today by the leader; queue = TO_REVIEW reviews).
- `GET /team/attention` (TL): items `{ id, kind, brokerId, leadId?, params, nudgedAt? }` with kinds
  `unreplied` (≥ 40 active minutes, params.minutes), `at_capacity` (active > capacity),
  `stale_pattern` (≥ 5 stale leads), `visit_tomorrow` (SCHEDULED site visit tomorrow, Cairo);
  `nudgedAt` = latest NUDGE from this leader to that broker (for the lead when given).
- `GET /team/brokers` (TL): every active member incl. the leader: `{ userId, fullName, role,
  seniority, isYou, joinedAt, capacity, stats: { active, stale, unreplied, firstReplyMin, closed,
  target, projected, status, visitsToDeals: { deals, visits }, week: { calls, replies, visits,
  notes }, pipeline: Record<LeadStatus (open ones), number> } }`; status = at_capacity (active >
  capacity) › needs_coaching (overdue open coaching items) › behind (target status behind) ›
  on_track. Reuse `src/team/metrics`, `src/team/targets`.
- `GET /team/brokers/:userId` (TL, member of my team): the row above + `team: { firstReplyMin,
  activeAvg, staleAvg, visitsToDeals }` + `oneOnOne` (same shape as Task 2) + `notes`: latest 10
  coaching sessions `{ id, createdAt, topic, notes }`.
- `GET /team/leads` gains `tab = all | unreplied | stale | won` (won = WON with deal signed this
  Cairo month) and the response gains `counts: { all, unreplied, stale, won }`.
- `POST /leads` (BROKER, TEAM_LEADER): `{ fullName, phone, email?, budgetMin?, budgetMax?,
  preferredAreas?, propertyType?, notes? }`, same validation as `PATCH /leads/:id` plus Egyptian
  phone normalisation used by search; creates a NEW lead assigned to the caller with
  `assignedManually = true` (own lead, exempt from rotation), phone/email encrypted + blind index;
  same phone already in the brokerage → 409 `{ code: 'DUPLICATE_PHONE' }`. Returns the lead detail.
- `GET /leads/:id/ai-suggestions` items gain `activityId`.

## Demo

`npm run demo` (backend) keeps starting Postgres, seed, API (+ M1 when its venv exists). A root
`npm run demo`-style script is not added; `docs/DEMO.md` explains the two terminals (backend demo +
`npm run dev` in `team-leader/`), the seeded logins, Swagger at
`http://localhost:3000/api/docs`, M1 docs at the printed M1 URL + `/docs`, and a 5-minute
walkthrough proving each layer is connected (browser network tab → API → database → M1).

## Left to the builder

File layout inside `core/api/live/`, exact Swagger wording, component placement of "Log client
message", query shapes behind the new endpoints (ids-only raw SQL is fine, never raw timestamps).
