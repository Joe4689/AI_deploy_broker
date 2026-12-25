# BrokerIQ Web: Team Leader (v3)

Team-leader web app for the BrokerIQ CRM and sales coach. It is the broker app (`../frontend`) plus a
**My team** area, built from the Team Leader Figma (file `6qSGAqz4EQad9Kvk6CAzFb`) in
**English (LTR)** and **Egyptian Arabic (RTL)**, **light and dark**, on mock data behind the same
Promise-based API layer.

The signed-in user is **Tarek Nabil**, team leader of Team Delta. He keeps the broker screens for his
own leads (**My work**: Today, Chats, Leads, Agenda) and gets five team screens (**My team**).

Stack: React 19 + TypeScript (strict) + Vite, React Router, Tailwind CSS v4 (driven by generated
tokens), i18next, Phosphor icons, Readex Pro. No UI kit, no chart library, no animation library.

## Run against the backend (live mode, default)

Start the NestJS backend first (from `../backend`):

```bash
npm run demo       # seeds the demo DB and starts NestJS on http://localhost:3000
```

Then start the web app from `team-leader/` (`vite.config.ts` proxies `/api` → `http://localhost:3000`):

```bash
npm install
npm run dev        # http://localhost:5173 (regenerates theme CSS first)
```

Sign in with one of the demo accounts seeded by the backend (`BROKER` → broker workspace, `TEAM_LEADER` → includes **My team**). Session restore on reload uses `refreshToken` in `sessionStorage`, with the `accessToken` kept in memory.

### Mock demo mode & checks

```bash
VITE_API_MODE=mock npm run dev   # run the standalone mock demo without a backend
npm test                         # Vitest (runs in mock mode): formatters, mappers, HTTP auth/retry, dataset, i18n, smoke tests
npm run test:e2e                 # Playwright: starts the whole demo and scores leads in a real browser
npm run typecheck
npm run lint
npm run check:hardcoded          # no hex colors, px values, loose font sizes, left/right, brand name, JSX strings
npm run build
```

### Live vs not connected yet

- **Live (`/api/v1`):** Authentication (`POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`), user profile (`GET|PATCH /me/profile`), leads (`GET /leads/my`, `POST /leads`, `GET /leads/:id`, `PATCH /leads/:id`, `PATCH /leads/:id/status`), activities & M1 inbound message analysis/suggestions (`GET|POST /leads/:id/activities`, `GET /leads/:id/ai-suggestions`, `POST .../:analysisId/apply|dismiss`), calls & follow-ups (`GET|POST /leads/:id/follow-ups`, `PATCH /follow-ups/:id`), site visits (`GET /site-visits/my`, `POST /leads/:id/site-visits`, `PATCH /site-visits/:id`), properties & property matches/options (`GET /properties`, `GET /leads/:id/property-matches`, `POST /leads/:id/property-options`), broker & team metrics (`GET /dashboard/me`, `GET /dashboard/team`), coaching tips (`GET /me/coaching`, `POST /coaching/:id/dismiss`), notifications (`GET /notifications/my`, `POST /notifications/read-all`), AI feedback (`POST /ai-feedback`), lead scoring (`POST /scoring-runs`, `GET /scoring-runs/latest`, `GET /scoring-runs/:id`, `GET|PUT /scoring-rules`), and team routes (`GET /team/overview`, `/team/attention`, `/team/brokers`, `/team/brokers/:userId`, `/team/leads`, `POST /team/leads/:id/reassign`, `/team/leads/:id/auto-assign`, `GET /team/leads/:id/suggested-brokers`, `POST /team/members/:userId/nudge`, `GET|PUT /team/targets`, coaching reviews & 1:1 routes).
- **Intentionally unavailable (no backend yet):** conversational Copilot Q&A & AI draft replies, WhatsApp template/connection management (composer allows logging outbound WhatsApp text directly), agenda scheduling suggestions, and bulk team lead "Unassigned pool" tab (replaced by per-lead **Let the system assign**). Today's done/skip/snooze state is held in memory and reported to `POST /ai-feedback` (`SUGGESTION`). Client display preferences (language, theme, numerals, price format) remain stored locally in `localStorage`.

URL switches for mock demos (`VITE_API_MODE=mock`):

| URL | Effect |
| --- | --- |
| `?reset=1` | Back to the seed data (changes are kept in localStorage) |
| `?mock=error` | Reads fail: "We could not load your team" with **Try again** |
| `?mock=empty` | Lists come back empty: Team today shows "All clear for now" |
| `?mock=ai-off` | ML is down: no lead scores, no Copilot ranking or pattern; brokers listed by load instead |
| `?mock=slow` | 2–3 s latency to see the loading skeletons |
| `?mock=offline` | Offline banner, "As of" times on the numbers, Reassign turned off |
| `?mock=normal` | Back to normal (remembered for the tab session) |
| `?role=broker` | See a team page the way a broker would ("This page is for team leaders"); `?role=team_leader` undoes it |

## The team screens

| Route | Figma | What it does |
| --- | --- | --- |
| `/team` | TL 01 Team today | Greeting with the **My work / Team** switch, 4 key numbers (each opens its list), **Needs your attention** (hot lead with no reply → Nudge / Reassign; broker at capacity; stale-lead pattern; unconfirmed visit → Remind), Q4 team target, coaching queue, today's lead distribution, **Your brokers** table with Compare |
| `/team/leads` | TL 02 Team leads | Tabs (All, Unreplied, Stale, Won this month), search and filters kept in the URL, row checkboxes with a bulk bar (Reassign, Let the system assign, Nudge brokers), 8 rows a page, Export to CSV |
| drawer | TL 03 Reassign lead | Lead summary and where it is now, brokers ranked by Copilot (match %, facts, over-capacity warning), required reason, 3 switches, audit note, Undo toast |
| `/team/brokers/:id` | TL 04 Broker detail | 5 numbers against the team, the pattern Copilot found (add to 1:1 agenda), pipeline by stage, This week, next 1:1 with a checkable agenda; Leads, Chats and Coaching notes tabs |
| `/team/coaching` | TL 05 Coaching review | Chats to review, the read-only chat with the leader's comments, coaching points, feedback (Keep doing / Work on, add to the 1:1, Save draft / Send) |
| `/team/targets` | TL 06 Targets | Steppers per broker, Team target / Split adds up / Projected finish cards, totals; saving a split that does not add up to 48 is refused with a toast |
| `/team/costs` | — | What Jev and GPT cost today, in the last 7 or 30 days or between two dates: total, per day or month, per model |
| everywhere | TL 07 States | Loading skeletons, empty, error, permission, offline, toasts |

Business rules live in `src/core/logic/team.ts` and `src/core/api/team.ts`:

- **Stale** = no touch for 4 or more calendar days. **Unreplied** = no first reply yet.
- A broker is **at capacity** above 25 active leads (12 for the leader); automatic assignment skips them.
- **Target pace:** *ahead* if even the low projection beats the target, *on track* if the high one
  reaches it, *at risk* if one deal short, otherwise *behind*.
- A **reassignment** restarts the first-reply clock and is written to the audit trail.
- **Copilot tips** reach the broker first; the leader sees them after the broker reviews them or after 7 days.

## Architecture: `core/` is shared, `web/` is the web UI

```
src/
  core/            Platform-free TypeScript, shared with the future Expo/React Native app.
                   ESLint forbids React, DOM globals and web imports here.
    theme/         palette.ts (only raw colors) · tokens.ts (light/dark semantic tokens, Figma names)
                   scale.ts (spacing/0…900, radius, sizes, text styles, motion) · brand.ts
    types/         Shared data model (AIResult<T>, Lead, Message, Match, …) for mocks and the Node backend
    api/           api.leads · messages · calls · visits · matches · corrections · copilot · metrics
                   · settings · agenda · units · team (summary, brokers, attention, leads,
                   reassign, nudge, reviews, feedback, 1:1s, targets) — every function returns a Promise of typed data
    mocks/         seed.ts (canonical dataset) · db.ts (in-memory + pluggable storage) · flags.ts
    logic/         matching (hard filters, then ranking) · reply window · queue/filters · drafts · clock
                   · team (stale, unreplied, target pace, split total)
    format/        formatNumber / Price / Time / Relative, Arabic plurals, bidi isolates
    i18n/locales/  en.ts, ar.ts (Egyptian Arabic from the Figma AR frames)
  web/
    app/           bootstrap, providers (preferences, overlays incl. call tracking), routes
    theme/         ThemeProvider + useTheme (Light / Dark / Match my device)
    i18n/          i18next setup, LocaleProvider (live dir/lang switch), useT (broker gender), pron()
    styles/        index.css (base, focus ring, motion) · theme.generated.css (from core/theme)
    components/    primitives (Text, Icon, DirIcon, Ltr/Bidi) · ui · ai · lead · chat · charts · layout
    features/      today · thread (conversation shared by 03/04) · workspace AI panel · copilot
                   · calls (log call drawer) · visits (book visit modal) · leads (new lead)
                   · team (reassign drawer, plan 1:1 modal, role gate, offline banner, helpers)
    pages/         one per route (+ team/ for the five team screens, + dev/)
scripts/           gen-theme.ts (tokens → CSS) · check-hardcoded.ts
```

Swapping the mocks for the real backend changes only `src/core/api` (and `core/mocks` disappears).
The UI never imports `core/mocks`.

### Design tokens

`src/core/theme/tokens.ts` holds one typed object per mode keyed by the Figma variable names
(`Surface/Primary-Hover` → `surface.primaryHover`). `npm run tokens` writes
`src/web/styles/theme.generated.css`: CSS variables per mode plus a Tailwind theme that **resets every
default scale**, so only named steps exist (`p-200` = spacing/200 = 16 px, `rounded-8`,
`text-body6`, `bg-surface-secondary`, `text-ai-primary`, …). A rebrand touches `brand.ts` and
`palette.ts` only.

### Language, direction, numbers

- Every string goes through `t()`. The broker screens address the user in the feminine with `_male`
  variants; the `team.*` strings follow the Team Leader Figma (masculine, Tarek) with `_female`
  variants. Settings → "Address me as" picks the form. Lead and broker pronouns use `.him` / `.her`.
- Switching language sets `dir` and `lang` on `<html>` live. Layout uses logical properties only.
- Settings → Numbers (1 2 3 / ١ ٢ ٣) and Prices (EGP 6.4M / ٦٫٤ مليون ج.م), per language.
- Phone numbers, short prices and Arabizi are isolated LTR runs (`<Ltr>` → `<bdi dir="ltr">`, or
  LRI/PDI inside translated strings). Customer messages are never reformatted and align by content.

### Behaviour highlights

- **Call tracking:** Call stores `callStartedAt`; returning to the tab (`visibilitychange`) opens the
  Log call drawer with the time away as the duration. On desktop (no dialer) an "I'm back" bar does it.
- **Reply window:** computed from the lead's last inbound message. When closed, the composer becomes
  template-only and Copilot drafts from an approved template. Copilot only drafts; it never sends.
- **AI states:** every AI field handles pending, ready, low confidence and unavailable.
- **Corrections** (intent chips, slots, "Wrong/Undo", score feedback, reactions, skipped suggestions)
  go through `api.corrections.submit()` / typed endpoints and are stored as training data.
- **Motion:** brand curve `cubic-bezier(0.22, 1, 0.36, 1)`, durations from `scale.ts`;
  `prefers-reduced-motion` turns everything into plain fades and stops shimmers.

## Canonical data (one source, every screen agrees)

Sunday 29 Nov 2026, 11:19 AM (the clock then runs in real time). Team Delta, 6 brokers, **114 active
leads**: Mariam 24 · Hossam 27 (at capacity) · Yasmin 21 · Ali 18 (needs coaching) · Nada 15 (behind)
· Tarek 9. Mariam's 24 leads are the same as in the broker app. 2 hot leads have no reply (longest:
Sherine Lotfy, 42 min, with Nada). Team first reply 15 min (target under 10). Q4: 31 of 48 deals,
23 working days left (about 4 a week). 26 stale leads, 16 of them with Nada and Ali. Tabs: 114 · 5
unreplied · 26 stale · 3 in the pool · 9 won this month. Copilot ranks Mariam 86 %, Yasmin 79 %,
Hossam 71 % for Sherine. Targets 12 · 11 · 9 · 6 · 6 · 4 = 48. `src/core/mocks/dataset.test.ts`
asserts these numbers.

## Deviations from Figma

1. **Shared leads:** Mariam's 24 leads come from the broker app, so a few of her hot leads (Ahmed
   Hassan 92, Mona Adel 88) sort above Sherine on Team leads. Ahmed Gamal belongs to Hossam.
2. **Omar Lashin** (Figma row 8, "Unassigned pool") appears only in the Unassigned pool tab, because
   the All tab lists the 114 assigned leads.
3. **Won example:** the reviewed "good example" chat is Dalia Mourad's (Yasmin), because Nourhan Adel
   is still an active lead in the same frames.
4. **Attention threshold:** a hot lead is flagged after 40 min without a reply, so Sherine (42 min)
   is flagged and Dina (33 min) is not, which matches the frame.
5. **Order of names:** "16 of them with Nada and Ali" lists the broker with more stale leads first
   (Nada 9, Ali 7); Figma says "Ali and Nada".
6. **Team first reply** stays 15 min (team-wide, per lead) even though it is not the plain average of
   the six broker averages.
7. **Reassign drawer defaults:** Copilot's top pick and "No first reply" are preselected for
   unanswered leads (as in the frame) but can be changed. Without AI ranking, brokers are listed by load.
8. **Arabic wording** follows the TL Figma: lead score عاجل / متوسط / أولوية منخفضة, its stage names (اتكلمنا معاه، معاينة متحددة…),
   masculine address, "Copilot" left untranslated. The Figma "فيلات" for Villette is written "فيليت".
9. **Additions:** the "Plan 1:1" pop-up, inline "Add agenda item", a comment box on the coaching chat,
   the More actions menu on Team leads rows, the `?mock=offline` mode.

## Known limits / next steps

- The bundle is a single ~1.1 MB chunk; route-level code splitting would cut the first load.
- Assignment rules, Board view, Import, attachments and voice recording say "Not available yet".
- Nudges, reminders and "Send feedback" are recorded in the mock database; real WhatsApp delivery
  belongs to the backend.
- Native-only items (AppState call return, `I18nManager.forceRTL` + reload) belong in the Expo app.
