# BrokerIQ Web (Team Leader): A Plain-Language Guide to the Code

This guide explains the whole BrokerIQ web app in everyday language: what it does, how it is
built, where every file lives, how the pieces talk to each other, and how to change things safely.
Section 18 lists questions the doctor is likely to ask, with short answers.

> **This is the team leader app.** Sections 1 to 21 describe the shared base (the broker app it was
> copied from). **Section 22** explains everything the team leader version adds: the five team screens,
> the team data and rules, and what changed in language and Copilot.

You don't need to read it top to bottom. Use the contents to jump around.

---

## Contents

1. [What the app is](#1-what-the-app-is)
2. [The tools we used, in plain words](#2-the-tools-we-used-in-plain-words)
3. [How to run it](#3-how-to-run-it)
4. [The big idea: two halves](#4-the-big-idea-two-halves)
5. [A map of every folder and file](#5-a-map-of-every-folder-and-file)
6. [How a screen gets its data, step by step](#6-how-a-screen-gets-its-data-step-by-step)
7. [The fake backend (mock API)](#7-the-fake-backend-mock-api)
8. [The data: what a "lead", a "message" and a "match" are](#8-the-data-what-a-lead-a-message-and-a-match-are)
9. [The AI features and their four states](#9-the-ai-features-and-their-four-states)
10. [The design system: colors, spacing, fonts](#10-the-design-system-colors-spacing-fonts)
11. [Arabic, right-to-left and numbers](#11-arabic-right-to-left-and-numbers)
12. [The building blocks (components)](#12-the-building-blocks-components)
13. [Every screen, what it does, and its files](#13-every-screen-what-it-does-and-its-files)
14. [The important flows](#14-the-important-flows)
15. [Animation and accessibility](#15-animation-and-accessibility)
16. [How quality is checked](#16-how-quality-is-checked)
17. [How to do common tasks](#17-how-to-do-common-tasks)
18. [Questions the doctor may ask](#18-questions-the-doctor-may-ask)
19. [Decisions we made and why](#19-decisions-we-made-and-why)
20. [Known limits and next steps](#20-known-limits-and-next-steps)
21. [Glossary](#21-glossary)
22. [The team leader app](#22-the-team-leader-app)

---

## 1. What the app is

BrokerIQ is a **CRM and sales coach for real estate brokers in Egypt**. A CRM ("customer
relationship management") is a tool that keeps track of customers and what to do with each one.

Here is a day in the life of the broker the app was designed around (Mariam):

- Customers ("leads") see an ad on Facebook or a property portal and leave their number. They are
  **assigned to her automatically**.
- She **calls** them, **chats on WhatsApp**, **suggests units** (apartments) that fit their budget,
  **books site visits**, and eventually **closes a deal**.
- The app helps her decide **who to contact first**, remembers **what each customer wants**, and
  **coaches** her with private statistics about her own performance.

Several "AI" features support this. In this version they are simulated with realistic fake data,
since the real AI models live in the backend, which is a separate project:

| AI feature | What it does for the broker |
|---|---|
| **M1: Understanding messages** | Reads WhatsApp messages and voice notes and picks out what the customer wants ("visit request", "budget 6–7M"). Voice notes are first turned into text. |
| **M2: Lead score** | Gives every customer a 0–100 score, a label (Hot / Warm / Cold), the top 3 reasons, and a suggested next step. |
| **M3-lite: Call logs** | The broker logs each phone call (duration, outcome, notes). |
| **M4: Property matching** | Finds units that fit the customer. Units outside their budget, area, unit type or bedroom count are excluded, then the rest are ranked. |
| **M5: Coaching** | Shows the broker how fast she replies, how long she waits between follow-ups, and so on. |
| **Copilot** | A chat assistant (opened with Ctrl+K) that answers questions and **writes draft messages**. It **never sends** anything by itself. |

The app works in **English and Egyptian Arabic** (Arabic reads right-to-left), in **light and
dark** mode, and on desktop and phone screens.

---

## 2. The tools we used, in plain words

| Tool | What it is | Why we use it |
|---|---|---|
| **React** | A library for building screens out of small reusable pieces called *components* (a button, a card, a chat bubble). | It's the industry standard for web apps, and the same thinking carries over to React Native for the mobile app. |
| **TypeScript** | JavaScript with *types*: you declare "this is a Lead, and a Lead always has a name and a phone". | The editor catches mistakes before the app runs. If a field is renamed, every place that uses it turns red. |
| **Vite** | The tool that runs the app while you develop and packs it for production. | Very fast, and it refreshes the page instantly when you save a file. |
| **React Router** | Maps web addresses (URLs) to screens: `/leads` shows the Leads screen. | Each screen gets its own link that can be bookmarked or shared. |
| **Tailwind CSS** | A way to style elements with short class names (`p-200` means "padding 16px"). | It's fast to write, and we limited it so only *our* design values can be used (section 10). |
| **i18next** | A translation library. Code asks for `t('today.logCall')` and gets "Log a call" or "سجّل مكالمة". | Every visible word goes through it, which makes Arabic possible. |
| **Phosphor Icons** | The icon set used in the Figma design. | It matches the design exactly. |
| **Readex Pro** | The font. It supports Arabic and Latin letters in one family. | It's the font chosen in the design. |
| **Vitest** | Runs automatic tests. | It proves the numbers and rules stay correct. |
| **ESLint** | A "spell checker" for code. | It enforces good practices and our own rules. |

There is no UI kit (pre-made design library), no chart library and no animation library.
Everything visual is built by hand to match the Figma design exactly.

---

## 3. How to run it

You need Node.js 20 or newer. In a terminal, inside the project folder:

```bash
npm install        # downloads the libraries (first time only)
npm run dev        # starts the app → open http://localhost:5173
```

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Runs the automatic tests. |
| `npm run test:e2e` | Starts the whole demo and tests lead scoring in a real browser (`e2e/`). |
| `npm run typecheck` | Checks all types (catches mistakes). |
| `npm run lint` | Checks code style and our rules. |
| `npm run check:hardcoded` | Proves nobody typed a raw color, spacing or text value directly into a component. |
| `npm run build` | Makes the production version in `dist/`. |

### Demo tricks (add these to the address bar)

| Address | What you see |
|---|---|
| `http://localhost:5173/?reset=1` | Resets all the data to the original state. Your changes are saved in the browser until you do this. |
| `?mock=error` | Pretends the internet failed: each section shows "Couldn't load this" with a **Try again** button. |
| `?mock=empty` | Pretends there is no data: shows the "empty" screens. |
| `?mock=ai-off` | Pretends the AI is down: scores show "—  Scoring paused" and the app keeps working. |
| `?mock=slow` | Makes loading slow so you can see the grey loading placeholders. |
| `?mock=normal` | Back to normal. |

Two extra screens for developers:

- `/dev/foundations` shows every color, spacing step and font size.
- `/dev/gallery` shows every component in every state, with switches for light/dark and left-to-right/right-to-left.

These are useful in the meeting to show the design system.

---

## 4. The big idea: two halves

The code is split into **two folders** with a strict rule between them:

```
src/
├── core/   ← the "brain": data, rules, translations, design values.
│           Plain TypeScript. No screens, no browser.
└── web/    ← the "face": the screens you see in the browser.
```

**An analogy:** think of a restaurant. `core/` is the kitchen: recipes, ingredients, how food is
cooked. `web/` is the dining room: tables, plates, how food is presented. Later we will open a
second dining room, the **mobile app** (React Native / Expo). It can use the same kitchen without
rebuilding it.

What lives in `core/` and will be **reused by the mobile app**:

- the design values (colors, spacing, fonts)
- the data types (what a Lead is)
- the API layer (how to get data)
- the business rules (matching, scoring order, the WhatsApp 24-hour rule)
- the number/date/price formatting
- all the English and Arabic text

What lives in `web/` and will be **rebuilt for mobile**: the screens and components.

**The rule is enforced automatically.** If someone tries to use React or the browser inside
`core/`, the lint check fails (see `eslint.config.js`).

There is a second important boundary: **screens never touch data directly.** They always ask the
**API layer** (`core/api`), which returns the data later (a "Promise"). Today the API reads fake data.
When the real backend is ready, only `core/api` changes and **not a single screen file needs
editing**.

```
 ┌──────────────┐    asks     ┌──────────────┐   today   ┌──────────────────┐
 │  web/ screen │ ──────────► │  core/api    │ ────────► │ core/mocks (fake)│
 │  (React)     │ ◄────────── │  (Promises)  │           └──────────────────┘
 └──────────────┘   data      └──────────────┘   later   ┌──────────────────┐
                                     └─────────────────► │ Node.js backend  │
                                                         └──────────────────┘
```

---

## 5. A map of every folder and file

About 14,000 lines of code in roughly 95 files. Here is what each one does.

### Project root

| File | What it is |
|---|---|
| `package.json` | The list of libraries and the commands (`npm run dev`, etc.). |
| `index.html` | The single HTML page the app lives in. Mostly empty; React fills it. |
| `vite.config.ts` | Settings for Vite and the tests. |
| `tsconfig*.json` | TypeScript settings (strict mode is on). |
| `eslint.config.js` | Code rules, including "core/ must not use React or the browser". |
| `README.md` | Short technical summary. |
| `CODE_GUIDE.md` | This guide. |

### `scripts/`: helper programs

| File | What it does |
|---|---|
| `gen-theme.ts` | Reads the design values from `core/theme` and **writes a CSS file** (`theme.generated.css`) that the browser understands. Runs automatically before `dev`, `build` and `test`. |
| `check-hardcoded.ts` | Searches all the code for forbidden things: raw colors like `#C2410C`, raw sizes like `13px`, the word "left"/"right" in styles, the product name typed directly, or English words typed straight into a screen. Fails if it finds any. |

### `src/core/`: the brain (shared with mobile later)

#### `core/theme/`: design values

| File | What it holds |
|---|---|
| `palette.ts` | **The only file with real color codes.** Named colors like `terracotta600: '#C2410C'`. |
| `tokens.ts` | **Meaningful color names** for light and dark mode, using the Figma names: `surface.primary`, `text.secondary`, `ai.primary`, `lead.hot`. Each one points to a palette color. |
| `scale.ts` | Spacing steps (`0, 2, 4, 8, 12, 16, 24…96`), corner radii, fixed sizes (sidebar 240px, side panel 400px), the 26 named text styles (heading1 … caption5), and animation timings. |
| `brand.ts` | The product name ("BrokerIQ") and the assistant's name ("Copilot" / "المساعد"). **Rebranding means editing only this file and `palette.ts`.** |

#### `core/types/index.ts`: the data dictionary

Defines the shape of every piece of data: `Lead`, `Message`, `Match`, `Unit`, `Project`,
`CallLog`, `Visit`, `AgendaItem`, `AIResult`, settings and so on. Both the fake data and the future
backend must follow these shapes. Explained in section 8.

#### `core/api/`: the API layer (the only door to data)

All the API files together form one object called `api`:

| File | Functions | Used for |
|---|---|---|
| `leads.ts` | `list`, `get`, `queue`, `snooze`, `resolve`, `restore`, `create`, `setStage`, `updateSlot`, `addNote`, `notifications` | Customers. `queue()` returns today's "Next up" list. |
| `messages.ts` | `inbox`, `list`, `send`, `retry`, `markRead`, `voice`, `revertProfileUpdate`, `templates` | WhatsApp chats. `send` refuses free text if the 24-hour window is closed. |
| `calls.ts` | `list`, `log` | Phone call logs. |
| `visits.ts` | `list`, `forLead`, `book` | Site visits. |
| `matches.ts` | `forLead`, `setReaction`, `send` | Units that fit a customer, and the customer's reactions ("liked", "too expensive"). |
| `units.ts` | `search`, `projects`, `get`, `all` | The property inventory. |
| `corrections.ts` | `submit` | Saves every time the broker corrects the AI (training data). |
| `copilot.ts` | `ask`, `draftReply` | The assistant's answers and suggested replies. |
| `metrics.ts` | `today`, `performance` | Numbers for the Today page and My performance. |
| `agenda.ts` | `list`, `overdue`, `toggle`, `create`, `reschedule`, `suggestions`, `dismissSuggestion` | Tasks and the calendar. |
| `settings.ts` | `get`, `update`, `me` | User preferences and profile. |
| `whatsapp.ts` | `status`, `connect`, `disconnect`, `senders`, `linkSender`, `ignoreSender`, `listen` | The WhatsApp connection. `listen` hears new messages and scores the moment the server has them (`web/data/useLiveUpdates.ts`). |
| `shared.ts` | helpers | Error types and the rule "when AI is off, hide AI values". |
| `index.ts` | | Bundles everything into `api` and exports it. |

#### `core/mocks/`: the fake backend

| File | What it does |
|---|---|
| `seed.ts` | **All the starting data**: 24 leads, 21 projects, units, messages, calls, visits, agenda items, templates, metrics. Built so every number agrees across screens. |
| `db.ts` | A tiny in-memory "database". It copies the seed, lets the API read and change it, and saves it in the browser so changes survive a refresh. |
| `flags.ts` | Adds a fake network delay (200–600 ms) and handles the demo modes (`error`, `empty`, `ai-off`, `slow`). |
| `dataset.test.ts` | Tests that prove the data agrees (24 leads, 6 hot, Ahmed has 2 matches, and so on). |

#### `core/logic/`: business rules

| File | The rule it holds |
|---|---|
| `matching.ts` | **Property matching (M4).** Hard filters first: price ≤ budget, same area, same unit type, same bedrooms. Units that fail any filter are *excluded* with the exact reason ("EGP 2.8M over budget · 4 bedrooms, not 3"). Units that pass are ranked by a fit score. |
| `replyWindow.ts` | **The WhatsApp 24-hour rule.** A business may send free text only within 24 hours of the customer's last message. After that, only pre-approved "templates" are allowed. |
| `leads.ts` | Filtering, sorting, counting leads, and building today's queue (ranked by score, or by latest activity when AI is down). |
| `drafts.ts` | Writes **Egyptian Arabic WhatsApp drafts** (price-objection reply, units message, visit confirmation, filled templates) and **detects availability** in call notes ("Free Thursday after 4" → Thursday, 16:00). |
| `phone.ts` | Checks and formats Egyptian mobile numbers. |
| `dates.ts` | Date helpers (add days, start of week, Friday weekend). |
| `clock.ts` | **The demo clock.** The app always starts on **Sunday 29 Nov 2026 at 11:19 AM** and then runs in real time, so "12 min ago" always makes sense. |

#### `core/format/`: turning numbers into text

`index.ts` has one `createFormatter(...)` that produces numbers, prices, times, dates, durations and
"x minutes ago", correctly for each language:

| Value | English | Arabic |
|---|---|---|
| Price (short) | EGP 6.4M | EGP ٦٫٤M |
| Price (words) | 6.4 million | ٦٫٤ مليون ج.م |
| Time | 10:42 AM | ١٠:٤٢ ص |
| Relative | 12 min ago | من ١٢ دقيقة |
| Duration | 3 h | ٣ ساعات |
| Date | Sunday, 29 November | الحد ٢٩ نوفمبر |

It also handles Arabic plural grammar. Arabic changes the noun with the number: 1 → "ساعة",
2 → "ساعتين", 3–10 → "٣ ساعات", 11+ → "١١ ساعة". `format.test.ts` tests all of this.

#### `core/i18n/`: all the text

| File | What it holds |
|---|---|
| `locales/en.ts` | Every English sentence in the app (about 600 strings), grouped by screen. |
| `locales/ar.ts` | The same keys in **Egyptian Arabic**, copied from the Arabic Figma frames, plus masculine versions (section 11). |
| `index.ts` | A small translator the "brain" uses for Copilot answers. |
| `i18n.test.ts` | A test that fails if any English sentence is missing in Arabic. |

### `src/web/`: the face (browser only)

#### `web/main.tsx` and `web/app/`: start-up and wiring

| File | What it does |
|---|---|
| `main.tsx` | **The starting point.** Prepares storage, reads the demo mode, sets the language and direction, and draws the app. |
| `app/bootstrap.ts` | Connects the fake database to the browser's storage and reads `?reset=1` and `?mock=…`. |
| `app/App.tsx` | Wraps the app in its "providers" (shared services, see below) and the router. |
| `app/routes.tsx` | **The list of all addresses** and which screen each one shows. |
| `app/PreferencesProvider.tsx` | Holds the user's settings (language, theme, number style) and shares them with every screen. |
| `app/OverlayProvider.tsx` | Controls the pop-up panels shared across screens (Copilot, Log call, Book visit, New lead) and **tracks phone calls** (section 14). |

> **What's a "provider"?** A provider is a shared service placed around the whole app, like the
> electricity in a building: any room (screen) can plug in. Settings, theme, language, toasts and
> overlays are all providers.

#### `web/theme/` and `web/i18n/`: look and language

| File | What it does |
|---|---|
| `theme/ThemeProvider.tsx` | Decides light or dark (from Settings or the device) and tells the page. |
| `i18n/i18n.ts` | Starts the translation library with the texts from `core`. |
| `i18n/LocaleProvider.tsx` | Switches the language **live**, flips the page direction (right-to-left for Arabic), and provides `useT()` (translate) and `fmt` (format numbers). |

#### `web/styles/`

| File | What it does |
|---|---|
| `index.css` | Global styles: background, font, the **focus ring** (outline for keyboard users), and all the **animations** (shimmer, card rise, drawer slide, bell swing) plus "reduce motion". |
| `theme.generated.css` | **Generated automatically; don't edit by hand.** All design values as CSS. |

#### `web/data/hooks.ts` and `web/hooks/`

| File | What it does |
|---|---|
| `hooks/useResource.ts` | **How screens load data.** You give it a name (like `'leads'`) and an API call. It returns `data`, `loading` and `error`, remembers results, and has an `invalidate()` function to refresh data after a change. |
| `data/hooks.ts` | Ready-made data hooks: `useLeads()`, `useLead(id)`, `useQueue()`, `useMessages(id)`, `useMatches(id)`, `useToday()`, and more. |
| `hooks/misc.ts` | Small helpers: the ticking clock, "reduce motion", Ctrl+K shortcut, count-up animation, "has this scrolled into view". |

#### `web/lib/`

| File | What it does |
|---|---|
| `describe.ts` | Turns AI codes into sentences, e.g. reason `asked_payment_plan` + time → "Asked about the payment plan 12 min ago". **Every screen uses this**, so the wording is identical everywhere. |
| `useDescribe.ts` | Gives `describe` the current language, formatter, clock and project names. |
| `cn.ts` | Joins CSS class names. |

#### `web/components/`: the building blocks (section 12)

| Folder | Contents |
|---|---|
| `primitives/` | `Text` (the only way to show text with a size), `Icon` and `DirIcon` (icons that flip in Arabic), `Ltr`/`Bidi` (keeps phone numbers readable in Arabic). |
| `ui/` | Buttons, inputs, toggles, tabs, menus, tooltips, pop-ups, toasts, cards, skeletons, empty and error states, pagination, day picker, filter menus. |
| `ai/` | AI chips with the correction menu, the score badge, confidence bars, the "Scoring paused" state, the suggested-step box. |
| `lead/` | Stage tag + 5 progress dots, facts (icon + value), source icons, "whose turn" icons. |
| `chat/` | Chat bubbles, voice notes with transcripts, the "Added to his profile" line, property cards with reactions, the message composer, the reply-window bar, the Copilot draft card. |
| `charts/` | Chart card with "View as table", horizontal bars, vertical bars with a target line. |
| `layout/` | The app frame: sidebar, top bar, and the shell that holds everything. |

#### `web/features/`: bigger pieces used by screens

| Folder | What it is |
|---|---|
| `today/NextUp.tsx` | The "Next up" card stack on Today, with Done/Snooze animations. |
| `thread/LeadThread.tsx` | **The conversation**: tabs (Conversation, Activity, Calls, Notes), messages and composer. **Shared by the Lead workspace and Chats.** |
| `scoring/ScoreLeads.tsx` | The **Score leads** button and the strip under it: progress of the run, then its result. |
| `workspace/AIPanel.tsx` | The right-side AI panel: score card, "What he's looking for", matching units. |
| `copilot/CopilotPanel.tsx` | The Copilot side panel. |
| `calls/LogCallDrawer.tsx` | The "How did the call go?" drawer. |
| `visits/BookVisitModal.tsx` | The "Book a site visit" pop-up. |
| `leads/NewLeadModal.tsx` | The "Add a lead" pop-up. |

#### `web/pages/`: one file per screen (section 13)

`TodayPage`, `LeadsPage`, `WorkspacePage`, `ChatsPage`, `AgendaPage`, `PropertiesPage`,
`MatchesPage`, `PerformancePage`, `SettingsPage`, `NotFoundPage`, plus `dev/FoundationsPage` and
`dev/GalleryPage`.

#### `web/test/`

| File | What it does |
|---|---|
| `setup.ts` | Prepares the test environment (turns off fake delays, pins the clock). |
| `scoring.test.tsx` | The Score leads button, the messages after a run, and the points page. |
| `app.test.tsx` | Opens the real app in a test browser and checks Today shows correctly in English and Arabic (and that Arabic flips the direction). |

---

## 6. How a screen gets its data, step by step

Let's follow the **Today** screen, from opening the page to seeing "8 calls waiting for you today".

1. **The browser opens `/`.** `main.tsx` runs: it connects the fake database to browser storage,
   reads the saved settings (say English, light), and draws `<App />`.
2. **The router** (`routes.tsx`) sees `/` and shows `TodayPage`, inside `AppShell` (sidebar + top
   bar).
3. **`TodayPage` asks for data** with `useToday()`. This hook calls `api.metrics.today()`.
4. **The API** (`core/api/metrics.ts`) waits 200–600 ms to imitate the internet, reads the leads from
   the fake database, works out the queue (8 leads), counts how many are hot (3), finds the oldest
   wait (3 h), and returns a `TodaySummary` object.
5. **While waiting**, the screen shows grey skeleton placeholders. **If it fails**
   (`?mock=error`), that section shows an error with **Try again** while the rest stays.
6. **When the data arrives**, the screen draws the tiles. Words come from `t('today.kpi.calls')`
   → "calls waiting for you today" (or "مكالمات مستنياكي النهارده"), and numbers come from
   `fmt.number(8)` → "8" (or "٨").

**When something changes** (Mariam clicks **Done** on Ahmed's card):

1. The card **slides away** (animation).
2. The screen calls `api.leads.resolve('lead-ahmed', 'done')`, which updates the database and saves
   a "training signal".
3. The screen calls `invalidate('metrics:today')`, so every component showing that data **reloads
   it automatically**. The tile now says 7, the next card (Mona) rises, and the sidebar badges update.
4. A toast says "Ahmed Hassan is done for now" with an **Undo** button.

The same pattern (ask the API, show loading/error/data, refresh after changes) repeats on every
screen.

---

## 7. The fake backend (mock API)

The real backend (Node.js + PostgreSQL + Redis) is a separate project. So the app has a
**pretend backend** inside `core/mocks` that behaves like a real one:

- **It answers slowly** (200–600 ms) like a real server, so loading states are real.
- **It remembers changes.** If you log a call, it stays logged after a refresh (saved in the
  browser's `localStorage` under `brokeriq.demo.v3`). `?reset=1` starts over.
- **It can fail on purpose** for demos (`?mock=error`, `empty`, `ai-off`, `slow`).

### The story the data tells (the "canonical dataset")

Everything is consistent, so numbers never contradict each other across screens:

- Today is **Sunday 29 November 2026**. The broker is **Mariam Samir**, Senior broker, Team Delta.
- **24 active leads:** New 6 · Contacted 7 · Qualified 5 · Visit booked 3 · Negotiating 3.
  Hot 6 · Warm 9 · Cold 9. **5 are "waiting on you".**
- **8 need her today** (3 of them hot). **3 are going cold** (no reply for 4+ days: Salma, Omar, Dina).
- **Q4 target:** 7 of 12 deals. The team: 31 of 48. 23 working days left.
- **The star example, Ahmed Hassan:** score 92 (hot), wants a 3-bedroom apartment in New Cairo,
  budget 6–7M, sent a voice note ("بص أنا في حدود ٦ لـ ٧ مليون…", 82% confidence) and an Arabizi
  message ("el se3r 3aly shwaya…" = "the price is a bit high"). He has **2 matching units**
  (Mountain View iCity 94%, SODIC East 89%) and **2 excluded** (Zed East: over budget and 4
  bedrooms; Palm Hills October: wrong area).

A test file (`dataset.test.ts`) checks these numbers automatically, so nobody can break them by
accident.

### Swapping in the real backend later

Each API function today looks roughly like this:

```ts
list: () => read(() => activeLeads().map(leadView))
```

With the real backend it becomes:

```ts
list: () => fetch('/api/leads').then((r) => r.json())
```

Same name, same returned type, so **no screen changes**. That's the point of the API boundary.

---

## 8. The data: what a "lead", a "message" and a "match" are

All defined in `core/types/index.ts`. The most important ones in plain words:

### `Lead`: a customer

| Field | Meaning |
|---|---|
| `name` | Their name in English and Arabic. |
| `phone` | Stored as `+201001234567`, shown as `+20 100 123 4567`. |
| `source` | Where they came from: facebook, portal, referral, whatsapp. |
| `projectId`, `budget` | The project they asked about and their budget. |
| `stage` | 1–5: New → Contacted → Qualified → Visit booked → Negotiating. |
| `score` | The AI score (an `AIResult`, see below): number, hot/warm/cold, reasons, next step. |
| `slots` | What the AI learned they want: budget, area, unit type + bedrooms, payment, delivery year. |
| `lastInboundAt` | When they last messaged. **This drives the WhatsApp 24-hour window.** |
| `waitingOn` | Whose turn it is: the broker's, the lead's, or scheduled. |
| `needsYouToday` | Whether they appear in today's queue. |

### `Message`: one WhatsApp message

`direction` (in or out), `kind` (text, voice, property card, template, system line), `body` (the
text **exactly as written**, never changed), `status` (sent, delivered, read, failed), plus AI
results: `intents` (what it means) and `transcript` (for voice notes).

### `Match`: a unit compared with a customer

The `unit` and `project`, a `fit` score (AI), `hardFilterPass` (true/false), `failedFilters`
(exactly why it was excluded), `reasons` (✓ within budget, ✓ New Cairo, ⚠ 7-year plan, not 8), and
the customer's `reaction`.

### `AIResult<T>`: the wrapper around every AI output

This is the key idea for the AI part. **Every AI value comes wrapped** like this:

```ts
{
  status: 'pending' | 'ready' | 'low_confidence' | 'unavailable',
  value: ...,          // the actual answer, or null
  confidence: 0.82,    // how sure the model is (0–1)
  reasons: [...],      // why (for scores and matches)
  sourceMessageId,     // which message it came from
  modelVersion: '...'  // which model produced it
}
```

Because every AI value carries a `status`, the screen always knows how to show it, even when the
AI is still working or down.

---

## 9. The AI features and their four states

**Every AI output can be in one of four states**, and the app has a design for each:

| State | Meaning | What the user sees |
|---|---|---|
| **pending** | The AI is still working. | A soft purple **shimmer** (moving shine). |
| **ready** | A confident answer. | Normal AI chip (purple, with a sparkle ✦). |
| **low_confidence** | The AI isn't sure. | A **dashed** chip with "?", or "· please confirm". |
| **unavailable** | The AI service is down or failed. | "—  Scoring paused", or "Couldn't transcribe · listen and tag it". **The app keeps working.** |

**AI is always shown in purple** (`ai.*` colors) so the broker can tell at a glance which parts are
machine-made.

### The broker can correct the AI (training data)

Whenever the AI is wrong, the broker can fix it, and the fix is saved through
`api.corrections.submit()` so the model can learn:

- **Intent chips** under a message ("Price objection"): click to choose "Correct to: Visit request" or "Not an intent".
- **"Added to his profile: budget 6–7M"**: **Wrong** (remove it, marked as an error) or **Undo**.
- **Slots** in "What he's looking for": click a value to edit it.
- **Score**: "Not right? Tell us why" (too high, too low, wrong next step).
- **Reactions** to units: one tap confirms an AI-suggested reaction ("Too expensive · suggested").
- **Skipping a Next-up suggestion** asks for an optional one-tap reason.

Each correction shows the toast "Saved. Thanks, this trains the model."

### When the AI is down (`?mock=ai-off`)

- A grey banner says "AI is paused. The app keeps working."
- Scores show "—" and "Scoring paused".
- **The queue sorts by latest activity** instead of score.
- Matching still works: the hard filters are plain rules, not AI. Only the fit % disappears.
- Copilot still answers using activity instead of scores.

---

## 10. The design system: colors, spacing, fonts

### The problem it solves

If developers type colors and sizes directly ("#C2410C", "13px") all over the code, the app slowly
drifts away from the design, and dark mode or a rebrand becomes a nightmare.

### How it works here: three layers

```
 palette.ts         →   tokens.ts                     →   components
 (real colors)          (meaningful names, per mode)      (use names only)

 terracotta600 ─────►  action.primary (light) ─────────►  <Button variant="primary">
 terracotta400 ─────►  action.primary (dark)
```

1. **Palette** (`palette.ts`): the actual color codes, named by color. This is the **only** place
   colors appear.
2. **Tokens** (`tokens.ts`): names that describe a *job*, like "primary action" or "secondary
   text", with one value for **light** and one for **dark**. These match the Figma variable names
   exactly (`Surface/Primary` → `surface.primary`).
3. **Components** only ever use token names, so **dark mode works automatically**: the same name
   simply points to a different color.

### From TypeScript to the browser

The script `scripts/gen-theme.ts` reads `tokens.ts` and `scale.ts` and writes
`theme.generated.css`, which:

- defines every token as a CSS variable for light and for dark mode
- configures Tailwind so that **only our values exist**. For example `p-200` = 16px
  (Figma's `spacing/200`), `rounded-8` = 8px, `text-body6` = 14px/20px, `bg-surface-secondary`.
  Tailwind's default sizes are deleted, so you *can't* use a random size even by accident.

### The scales

- **Spacing:** 0, 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96 px (named 0, 25, 50, 75, 100,
  200 … 900 like Figma).
- **Corner radius:** 0, 2, 4, 6, 8, 12, 16, 24, full.
- **Text styles:** heading1–6, title1–5, body1–6, button sizes, caption1–5. Line heights are
  deliberately tall so Arabic accents aren't cut off.
- **Font:** Readex Pro (Arabic + English in one font).
- **Icons:** Phosphor. Outline normally, "duotone" (two-tone) for the active sidebar item.

### Rebranding

Change the name in `brand.ts` and the colors in `palette.ts`. That's it. The check script makes
sure the product name isn't typed anywhere else.

---

## 11. Arabic, right-to-left and numbers

This is one of the hardest parts of the project. Here's how each problem was solved.

### 1. Every word is translatable

No screen contains English text directly. It always asks `t('some.key')`. The English and Arabic
versions live in `core/i18n/locales/en.ts` and `ar.ts`. A test fails if any key is missing in
Arabic, and the check script fails if someone types English straight into a screen.

### 2. Egyptian Arabic, addressing the broker as a woman or a man

The Arabic copy was taken from the Arabic Figma frames, written in Egyptian dialect and addressed
to a **female** broker (Mariam): "اتصلي دلوقتي" (call now, said to a woman). For male brokers, a
**masculine** version is stored with the suffix `_male`: "اتصل دلوقتي". The app picks
automatically based on **Settings → Address me as**.

The **customer's** gender also matters: "What he's looking for" / "What she's looking for"
(بيدوّر / بتدوّر). These use `.him` / `.her` keys.

### 3. The whole layout flips

When you switch to Arabic, the app sets `dir="rtl"` on the page **instantly** (no reload on the
web). The sidebar moves to the right, chat bubbles swap sides, drawers slide from the left, and
progress bars fill from the right.

This works because the styles use **logical directions**: "start/end" instead of "left/right".
"Margin at the start" means left in English and right in Arabic. The check script forbids
left/right in styles.

**Arrows flip; other icons don't.** A "next" arrow points left in Arabic. `DirIcon` handles this.
A phone or calendar icon never flips.

### 4. Numbers: ١٢٣ or 123?

**Settings → Numbers** lets the broker choose Arabic-Indic digits (١ ٢ ٣) or Western digits
(1 2 3), and **Prices** lets them choose "EGP 6.4M" or "٦٫٤ مليون ج.م". All numbers go through the
formatter (`core/format`), which also uses the Arabic decimal mark (٫).

**Customer messages are never changed.** If a customer wrote "٦ لـ ٧ مليون", that's exactly what's
shown.

### 5. Mixed-direction text

When an English or number run sits inside Arabic text, browsers can scramble it.
`+20 100 123 4567` might show as `20+ …`. The fix is to **isolate** the run as left-to-right:

- the `<Ltr>` component wraps phone numbers and similar in `<bdi dir="ltr">`
- inside translated sentences, special invisible Unicode characters (LRI … PDI) do the same job
- chat messages use `dir="auto"`, so an Arabic, English or Arabizi message each aligns by its own content

---

## 12. The building blocks (components)

Each component handles its own states: **default, hover, pressed, keyboard focus (a 2px outline)
and disabled**. Every interactive element has a label for screen readers, and icon-only buttons
show a **tooltip** on hover.

| Component | Where | Notes |
|---|---|---|
| `Text` | primitives | The only way to show sized text: `<Text variant="body6" tone="secondary">`. |
| `Icon`, `DirIcon` | primitives | Token colors; `DirIcon` flips in Arabic. |
| `Ltr`, `Bidi` | primitives | Keep phone numbers and prices readable inside Arabic. |
| `Button` | ui | Primary (one main action per screen), secondary, tertiary (link-like), error, warning; md/sm; loading. |
| `IconButton` | ui | Round or square, always with a tooltip. |
| `Input`, `TextArea`, `Select`, `Field` | ui | Label, helper text, and an error that says what failed and how to fix it. |
| `Toggle`, `Checkbox`, `SegmentedControl`, `Chip` | ui | Switches and choices. |
| `Tabs` | ui | Arrow keys follow the reading direction. |
| `Popover`, `MenuItem`, `FilterMenu` | ui | Drop-down menus that close on Esc and return focus to the button. |
| `Tooltip` | ui | Shows on hover and keyboard focus. |
| `Modal`, `Drawer` | ui | Pop-up and side panel, built on the browser's native `<dialog>` (traps keyboard focus, Esc closes). |
| `Toast` | ui | Little message at the top; disappears after 6 s, pauses on hover. |
| `Card`, `Skeleton`, `EmptyState`, `ErrorState`, `Avatar`, `Tag`, `ProgressBar`, `Breadcrumbs`, `PageHeader` | ui | Display pieces. |
| `DayStrip`, `Pagination` | ui | Day picker and page navigation. |
| `AIChip` | ai | Purple chip with sparkle; dashed if unsure; click opens the correction menu. |
| `LeadScoreBadge` | ai | Always **icon + word + number** (🔥 92 · Hot), never color alone; hover shows the top 3 reasons. |
| `Confidence` | ai | 3 bars (high ≥ 90%, medium 75–89%, low < 75%); exact % in the tooltip. |
| `StageTag`, `StageProgress` | lead | Stage word + 5 dots. |
| `Fact`, `SourceIcon`, `TurnIcon` | lead | Icon + value with a tooltip giving the full word. |
| `Bubble`, `VoiceNote`, `IntentChips`, `AIUpdateLine`, `PropertyMessage` | chat | The chat pieces. |
| `Composer`, `ReplyWindowBar`, `CopilotDraft` | chat | Writing messages. |
| `ChartCard`, `HBarChart`, `VBarChart` | charts | Every chart has a heading stating the question and time, numbers printed on bars, and a **View as table** switch. |

---

## 13. Every screen, what it does, and its files

| # | Screen (address) | What it shows | Main files |
|---|---|---|---|
| 01 | **Today** (`/`) | Greeting, 4 key-number tiles (each links to its list), **Next up** card stack (one lead at a time, ranked by score), up-next mini list, pipeline chart, today's agenda, Q4 target, private coaching card. | `pages/TodayPage.tsx`, `features/today/NextUp.tsx` |
| 02 | **Leads** (`/leads`) | Table of all leads: name + source + phone, project & budget, stage + dots, score, "waiting since" with a whose-turn icon, next-step button. Quick filters, drop-down filters, sort, pagination, board view placeholder. **No bulk selection for brokers** (team-leader only). | `pages/LeadsPage.tsx` |
| 02b | **Score points** (`/points`) | The points behind the lead scores. A team leader edits them for the team, a broker only reads them. | `pages/ScorePointsPage.tsx` |
| 03 | **Lead workspace** (`/leads/:id`) | Header with identity and actions; the conversation (main column); the AI panel (score card, "What he's looking for", matching units). | `pages/WorkspacePage.tsx`, `features/thread/LeadThread.tsx`, `features/workspace/AIPanel.tsx` |
| 04 | **Chats** (`/chats`, `/chats/:id`) | WhatsApp inbox (search, filters, unread counts, voice previews) and the same conversation as 03. "Lead profile" opens the AI panel as a side drawer. | `pages/ChatsPage.tsx` |
| 05 | **Log call** (drawer) | Opens automatically when you return from a call: duration (estimated), direction, outcome, notes, Copilot-detected follow-up, next follow-up, move stage. | `features/calls/LogCallDrawer.tsx` |
| 06 | **Book visit** (pop-up) | Lead + unit, day strip, time, the customer's availability (from the call note), meeting point, an editable WhatsApp confirmation (or a template if the window is closed), toggles. | `features/visits/BookVisitModal.tsx` |
| 07 | **Agenda** (`/agenda`) | Week strip with counts; Overdue, Today, Tomorrow groups; tick to complete (with undo); Copilot suggestions; visits this week; add task. | `pages/AgendaPage.tsx` |
| 08 | **Properties** (`/properties?lead=…`) | Inventory with filters. When "choosing for Ahmed", filters come from his profile **without changing it**. Project cards with AI match %, shortlist, sticky "Review and send" bar. | `pages/PropertiesPage.tsx` |
| 09 | **Matched units** (`/leads/:id/matches`) | His criteria as AI chips; units that fit (✓/⚠ reasons); excluded units with the exact reason; send panel with an Egyptian Arabic draft; reaction history. | `pages/MatchesPage.tsx` |
| 10 | **My performance** (`/performance`) | Private page: 4 coaching numbers vs the team, first-reply bar chart with the 10-minute target line, calls summary, tips, Q4 deals. | `pages/PerformancePage.tsx` |
| 11 | **Copilot** (Ctrl/Cmd+K) | Side panel that knows which screen you're on. Answers are **action cards** (lead rows with buttons, draft cards), with a sources line. | `features/copilot/CopilotPanel.tsx` |
| 12 | **Settings** (`/settings`) | Language, numbers, prices, theme, address-me-as, notifications, WhatsApp connection and templates, developer tools. | `pages/SettingsPage.tsx` |
| 13 | **States** | Not a page: every state from the Figma "States" frame is built into the real components (loading, empty, error, AI unavailable, intent pending/low/correction, voice failed, template-only composer, hot-lead alert, message status). | spread across components |

---

## 14. The important flows

### A. The call flow (the smartest part)

1. The broker clicks **Call now**. The app **remembers the start time** and opens the phone dialer
   (`tel:` link).
2. On a phone, the browser tab is hidden while she talks. **When she comes back**, the browser fires
   a `visibilitychange` event, and the app **automatically opens the Log call drawer**, with the
   duration already estimated from how long she was away.
3. On a desktop (no dialer), a bar says "On a call with Ahmed" with an **"I'm back · log the call"**
   button that does the same.
4. She types notes like "Free Thursday after 4". **Copilot reads the note** (`detectAvailability`)
   and suggests "visit Thursday after 4 PM" with a **Book it** button.
5. **Save call** stores the call (`api.calls.log`), updates the lead (stage, availability, queue,
   agenda) and, if she chose the visit, opens **Book visit** already set to Thursday 4:00 PM, with
   "He said he is free Thursday after 4 · from the call on 29 Nov".
6. **Confirm visit and send** books it, sends the WhatsApp confirmation, and updates Today ("3 site
   visits this week").

Code: `app/OverlayProvider.tsx` (call tracking), `features/calls/LogCallDrawer.tsx`,
`features/visits/BookVisitModal.tsx`, `core/api/calls.ts`, `core/api/visits.ts`.

### B. The WhatsApp 24-hour rule

WhatsApp only lets businesses send **free text within 24 hours** of the customer's last message.
After that, only **pre-approved templates** may be sent.

- `core/logic/replyWindow.ts` computes "open, 22 h left" or "closed 3 days ago" from `lastInboundAt`.
- **Window open:** the composer is normal and shows "Reply window open · 22 h left".
- **Window closed:** the composer becomes **template-only** (a template picker + "Send template"),
  Copilot drafts from a template, and Book visit uses the "Visit confirmation" template.
- **Enforced in the API too:** `api.messages.send` refuses free text when the window is closed, so it
  can't be bypassed.

Try it: open Ahmed (open window) and Salma or Dina (closed) in Chats.

### C. Copilot never sends

Copilot answers with cards. Its drafts have **Insert into chat** and **Edit**, which **put the text
into the composer**. The broker still has to press Send herself. The panel says so: "Copilot never
sends messages for you". Code: `features/copilot/CopilotPanel.tsx`, `core/api/copilot.ts`.

### D. Next up stack (Today)

One lead at a time, highest score first. **Done** (with optional reason) or **Snooze 1 h** slides the
card toward the end edge and fades it; the next card rises. A toast offers **Undo**.

### E. Matching (M4)

`core/logic/matching.ts`: first the **hard filters** (budget, area, type, bedrooms). Failing units are
**never shown as matches**; they appear in "Outside his criteria" with the exact reason. Passing
units are ranked by fit. Properties uses the same rules for its "% match".

---

## 15. Animation and accessibility

### Animation (subtle and purposeful)

All animations use one smooth curve and short durations (from `scale.ts`):

| Where | What moves | Time |
|---|---|---|
| Next up Done/Snooze | card slides out, next card rises | 300 ms |
| AI chips appear | fade + rise; shimmer while pending | 200 ms |
| Score opens | counts up 0 → 92 (once per lead per session) | 400 ms |
| Drawer / Copilot | slides in from the end edge with a dark backdrop | 300 ms |
| Pop-up | grows from 96% + fade | 200 ms |
| Toast | slides from the top, auto-closes after 6 s | 250 ms |
| Progress / target bars | fill the first time they're seen | 600 ms |
| Composer | microphone ↔ send button cross-fade | 150 ms |
| Bell | swings once when a hot-lead alert arrives (no loop) | 400 ms |

If the device has **"reduce motion"** turned on, everything becomes a simple fade and the shimmers
stop. Only the AI "pending" shimmer ever loops.

### Accessibility (usable by everyone)

- **Keyboard:** everything works with Tab and Enter; a clear 2px outline shows where you are; Esc
  closes pop-ups and drawers, and focus returns to the button that opened them; Ctrl/Cmd+K opens
  Copilot; a hidden "Skip to content" link appears for keyboard users.
- **Screen readers:** every button and icon has a spoken label; scores are read as "Lead score 92,
  Hot"; loading and error messages are announced.
- **Never color alone:** hot/warm/cold always come with an icon and a word.
- **Contrast:** colors come from the Figma design system, which was built for contrast in both
  modes.

---

## 16. How quality is checked

| Check | Command | What it proves |
|---|---|---|
| **Type check** | `npm run typecheck` | No type mistakes anywhere (strict mode). |
| **Lint** | `npm run lint` | Good React practices, accessibility rules, and **core stays free of React and the browser**. |
| **Hardcoded check** | `npm run check:hardcoded` | No raw colors, raw pixel sizes, loose font sizes, left/right styles, typed product name, or English typed into screens. This is how we "prove with grep" that everything uses the design system. |
| **Tests** | `npm test` | 20 tests: formatting in both languages, Arabic plurals, the dataset numbers, matching results, the 24-hour rule, Copilot drafting from a template, AI-off behavior, availability detection, phone numbers, translation completeness, and the real app rendering in English and Arabic. |
| **Build** | `npm run build` | The production version builds. |

All five pass.

---

## 17. How to do common tasks

### Change or add a piece of text

1. Open `src/core/i18n/locales/en.ts`, find the right section, and edit or add the key.
2. Add the same key in `ar.ts` (Egyptian Arabic). If the sentence speaks to the broker in the
   feminine, also add a `_male` version.
3. In the screen, use `t('section.key')`. Numbers inside sentences are formatted first:
   `t('today.target.of', { total: fmt.number(12) })`.

### Change a color

- **For a rebrand:** edit `src/core/theme/palette.ts`.
- **To change which color a role uses:** edit `tokens.ts` (light and dark).
- Then run `npm run tokens` (it also runs automatically with `dev`, `build` and `test`).

### Add a spacing or fixed size

Add it to `scale.ts` (`space` or `size`), then use it as a class, e.g. `w-panel`. Don't type pixel
values in components; the check will fail.

### Add a new screen

1. Create `src/web/pages/MyPage.tsx`.
2. Add it to `src/web/app/routes.tsx`.
3. If it needs a sidebar link, add a `NavItem` in `components/layout/Sidebar.tsx`.
4. Add its texts to `en.ts`/`ar.ts`.

### Add new data

1. Describe its shape in `core/types/index.ts`.
2. Add fake records in `core/mocks/seed.ts`.
3. Add an API function in `core/api/…` (returning a Promise).
4. Add a hook in `web/data/hooks.ts`, then use it in the screen.
5. After a change, call `invalidate('key')` so screens refresh.

### Connect the real backend

Replace the body of each function in `core/api/*.ts` with a `fetch` to the backend, keeping the
same names and return types. Then remove `core/mocks`. Screens don't change.

### Test a broken or empty state

Use `?mock=error`, `?mock=empty`, `?mock=ai-off` or `?mock=slow`.

---

## 18. Questions the doctor may ask

**Q: Why is the project split into `core` and `web`?**
So the mobile app can reuse everything that isn't a screen: data, rules, translations and design
values. Only the screens are rebuilt for mobile. The split is enforced by the lint rules.

**Q: How will this connect to the real backend?**
Through the API layer (`core/api`). Every function already returns a Promise of typed data, exactly
as a network call would. We replace each function's body with a call to the backend; no screen file
changes.

**Q: How do you guarantee the design matches Figma?**
Design values (colors, spacing, fonts) are defined once in `core/theme` with the **same names as the
Figma variables**. A script turns them into CSS, and Tailwind is restricted to those values only.
A check script fails the build if anyone types a raw color or size. Every screen was compared with
its Figma frame in English and Arabic, light and dark.

**Q: How does dark mode work?**
Each color "token" has a light and a dark value. Components only use token names, so switching the
mode swaps every color at once. Users choose Light, Dark or "Match my device".

**Q: How is Arabic handled?**
Every word is a translation key with English and Egyptian Arabic versions taken from the Arabic
Figma frames. Switching language flips the layout live using logical (start/end) styles. Numbers
and prices follow the user's preferred digits, phone numbers and prices are isolated so they don't
get scrambled, and customer messages are never changed. Masculine forms exist for male brokers.

**Q: What happens if the AI service goes down?**
Every AI value carries a status. When it's "unavailable", the app shows "Scoring paused", sorts the
queue by latest activity, and keeps everything else working. Demo it with `?mock=ai-off`.

**Q: How does the AI improve over time?**
Every time the broker corrects the AI (wrong intent, wrong budget, wrong reaction, a skipped
suggestion), the correction is sent to `api.corrections.submit()` as training data.

**Q: Can Copilot send messages by itself?**
No. It only drafts. Drafts are inserted into the composer and the broker must press Send. It also
respects the WhatsApp 24-hour rule, using approved templates when the window is closed.

**Q: How is the WhatsApp 24-hour rule enforced?**
Twice. The interface switches the composer to template-only mode, and the API refuses free text
when the window is closed.

**Q: How does property matching work?**
Hard filters first: budget, area, unit type and bedrooms. A unit that fails any of them is never
shown as a match; it's listed as excluded with the exact reason. Units that pass are ranked by a
fit score.

**Q: How do you know the numbers are correct?**
All data comes from one consistent dataset, and automated tests check the key numbers (24 leads,
6 hot, 8 in the queue, Ahmed's 2 matches, and so on).

**Q: Why not use a ready-made UI library or chart library?**
The design is custom (Figma), so a UI kit would fight it. Building our own components keeps them
exactly on-design, accessible, and the same in both directions. Charts are small and built with SVG.

**Q: Why React web now instead of React Native for everything?**
The desktop broker experience (multi-column workspace, wide tables, side panels) is quite different
from a phone layout, and real HTML gives better accessibility, keyboard support and right-to-left
text handling on the web. Sharing `core` keeps most of the work reusable for the Expo mobile app.

**Q: Is it accessible?**
Yes: full keyboard support, visible focus, Esc to close, focus returns correctly, labels for
screen readers, never color-only meaning, and reduced-motion support.

---

## 19. Decisions we made and why

| Decision | Reason |
|---|---|
| React web + a shared `core` | Best web quality now; data, rules and texts reused by the mobile app later. |
| An API layer that returns Promises | The backend can be swapped in without touching screens. |
| A fake backend with demo modes | Every state (loading, empty, error, AI down) can be shown and tested. |
| One consistent dataset | Numbers agree on every screen; tests guard them. |
| Design tokens generated into CSS | One source of truth for design; dark mode and rebranding are trivial. |
| Restricted Tailwind + a check script | Makes it impossible to drift from the design. |
| Logical (start/end) styles | Arabic layout works automatically. |
| Native `<dialog>` for pop-ups | Built-in focus trapping and Esc, so better accessibility for free. |
| No external UI/chart/animation libraries | Exact design match, smaller surface, fewer surprises. |

**Where Figma contradicted itself**, we followed the data, because the spec says any data
contradiction is a bug. For example: times are computed from the data instead of copied from Figma;
both screens show the same 2 excluded units; "budget fits 2 units", not 3; and Copilot's reply says
SODIC East's plan is 7 years (its real plan), not 8. The full list is in `README.md` under
"Deviations".

---

## 20. Known limits and next steps

- **Placeholder features** (they say "Not available yet"): Board view, Import, Saved searches, More
  filters, attachments, voice recording.
- **Load size:** the app ships as one ~940 kB file. Loading each screen separately (code
  splitting) would make the first load faster.
- **Mobile app:** the Expo app should reuse `src/core`. Native-only parts are the app returning from
  a call (Android/iOS "AppState") and switching Arabic direction, which needs an app restart on
  mobile.
- **Real backend:** replace the bodies in `src/core/api`, and the fake data goes away.

---

## 21. Glossary

| Word | Meaning |
|---|---|
| **Component** | A reusable piece of screen (a button, a card). |
| **Props** | The settings you pass into a component (`<Button variant="primary">`). |
| **State** | Data a component remembers while it's on screen (e.g. "is this menu open?"). |
| **Hook** | A React function that gives a component a power, like `useLeads()` (get leads) or `useT()` (translate). |
| **Provider** | A shared service around the whole app (settings, theme, language, toasts). |
| **Route** | A web address mapped to a screen (`/leads` → Leads screen). |
| **API** | The set of functions the screens use to get and change data. |
| **Promise** | A value that arrives later (like a data request that takes time). |
| **Mock** | Fake data or a fake service that behaves like the real one. |
| **Seed** | The starting fake data. |
| **Type** | A description of what a piece of data looks like (a Lead has a name, a phone…). |
| **Token** | A named design value like `surface.primary`, with one value per mode. |
| **Palette** | The raw list of colors. |
| **Tailwind class** | A short style name in the code, like `p-200` (padding 16px). |
| **i18n** | Short for "internationalization" (18 letters between i and n): making an app work in several languages. |
| **RTL / LTR** | Right-to-left (Arabic) / left-to-right (English). |
| **Bidi** | "Bidirectional": text mixing right-to-left and left-to-right. |
| **Arabizi** | Arabic written with Latin letters and numbers ("el se3r 3aly"). |
| **Intent** | What a customer means by a message ("price objection", "visit request"). |
| **Slot** | A piece of information the AI extracted (budget, area, bedrooms). |
| **Hard filter** | A must-have rule; failing it excludes a unit completely. |
| **Template (WhatsApp)** | A pre-approved message allowed after the 24-hour window closes. |
| **Toast** | A small message that appears briefly at the top. |
| **Drawer** | A panel that slides in from the side. |
| **Modal** | A pop-up window that blocks the page behind it. |
| **Skeleton** | Grey shapes shown while content is loading. |
| **Lint** | An automatic code checker for style and rules. |
| **Build** | Packing the app for production. |

---

## 22. The team leader app

This folder (`team-leader/`) started as a copy of the broker app (`frontend/`). Everything in
sections 1 to 21 still applies. This section explains only what was added or changed so that a
**team leader** can run his team, not just his own leads.

### Who is using it

The signed-in person is **Tarek Nabil**, team leader of Team Delta (6 brokers). A team leader is
also a broker: he still has his own 9 leads. So the sidebar has two groups:

- **My work:** Today, Chats, Leads, Agenda, Properties, My performance. These are the broker screens, showing only Tarek's leads.
- **My team:** Team today, Team leads, Coaching, Targets. These are new.

A "My work | Team" switch on both Today screens jumps between his day and his team's day.

My performance shows Tarek's own coaching numbers (his one stale lead is Fady); its stale-leads
tile opens that list.

### The five new screens

| Screen (address) | What the leader does there | File |
|---|---|---|
| **Team today** (`/team`) | Sees the 4 numbers that matter (hot leads waiting, team first reply, Q4 deals, stale leads), a short **Needs your attention** list with one-click actions (Nudge, Reassign, View his load, Review a chat, Remind), the Q4 target, who needs coaching, how leads were distributed today, and a table of every broker. | `pages/team/TeamTodayPage.tsx` |
| **Team leads** (`/team/leads`) | Every lead on the team in tabs (All, Unreplied, Stale, Unassigned pool, Won this month), with filters. Ticking rows shows a black bar to reassign, return to the pool or nudge in bulk. | `pages/team/TeamLeadsPage.tsx` |
| **Reassign lead** (side drawer) | Moves a lead to another broker. Copilot ranks who fits best (area experience, reply speed, workload) and warns when someone is at capacity. A reason is required because the move is logged. | `features/team/TeamOverlays.tsx` |
| **Broker detail** (`/team/brokers/:id`) | One broker's numbers next to the team's, the habit Copilot noticed in his chats, his pipeline, his week, and the agenda for the next one-to-one meeting. | `pages/team/BrokerDetailPage.tsx` |
| **Coaching** (`/team/coaching`) | Reads a real chat (read only), leaves comments under messages, and sends written feedback. Feedback can be added to the next 1:1 agenda automatically. | `pages/team/CoachingPage.tsx` |
| **Targets** (`/team/targets`) | Splits the team's Q4 target (48 deals, set by Sales) between brokers with + / − buttons. The app refuses to save a split that does not add up to 48, because every deal needs an owner. | `pages/team/TargetsPage.tsx` |

Shared pieces for these screens live in `features/team/`:

- `shared.tsx`: small components (status tags, thin progress bars, the offline banner, the
  permission gate, the My work / Team switch).
- `teamUtils.ts`: helpers (look up a broker by id, "his/her" for a broker, are we offline?).
- `TeamOverlays.tsx`: the reassign drawer and the "Plan 1:1" pop-up, opened from any team screen.

### Where the team data comes from

Same idea as section 6: screens never touch the data directly; they ask the API.

- `core/api/team.ts` is the new "door". It has functions like `team.summary()`, `team.brokers()`,
  `team.attention()`, `team.leads({ tab, filters })`, `team.reassign(...)`, `team.nudge(...)`,
  `team.reviews()`, `team.saveFeedback(...)`, `team.planOneOnOne(...)` and `team.saveTargets(...)`.
  Each returns a Promise, so the real backend can replace it later without touching the screens.
- `core/logic/team.ts` holds the rules in one place so the screens and the backend agree:
  - a lead is **stale** after 4 calendar days with no touch;
  - a lead is **unreplied** while the broker never answered it;
  - a broker is **at capacity** above 25 active leads (automatic assignment skips him);
  - a target is **ahead / on track / at risk / behind** depending on the projected finish.
- `core/mocks/seed.ts` now also builds the team: the 6 brokers, their 114 active leads (Mariam's 24
  are exactly the broker app's), the unassigned pool, deals won this month, chats to review,
  Copilot's pattern for Ali, the 1:1 agenda and the target split. Leads that are not named in the
  Figma are generated by a fixed random sequence, so the numbers are the same on every run.
- `web/data/hooks.ts` got matching hooks (`useTeamSummary`, `useTeamLeads`, …). Every team action
  refreshes everything under the `team` key, plus "My work" when a lead changes owner.

`core/mocks/dataset.test.ts` checks the team numbers against the Figma (114 leads, 2 hot waiting,
31 of 48, 26 stale, the match percentages, the target split, and so on).

### Safety and fairness rules built in

- **Reassigning is logged.** Every move stores who, from whom, to whom and why (`db.audit`), and the
  new broker's first-reply clock starts again.
- **Coaching is transparent.** The coaching chat says, in red, that the broker can see the review and
  every comment. Copilot's tips go to the broker first; the leader sees them after the broker reviews
  them or after 7 days.
- **Nothing is sent by Copilot.** Nudges, reminders and feedback are actions the leader takes himself.
- **Brokers can't open team pages.** Each team page is wrapped in a "role gate". Add `?role=broker`
  to the address to see the "This page is for team leaders" screen.
- **Offline.** With `?mock=offline` (or a real lost connection) the numbers show "As of" the last
  time, a yellow banner explains it, and Reassign is turned off.

### Language changes

- All team text lives under `team.*` in `core/i18n/locales/en.ts` and `ar.ts`.
- The broker screens speak to a woman by default (`_male` versions exist). The team screens follow the
  Team Leader Figma and speak to a man (Tarek), with `_female` versions. `useT()` now passes the user's
  gender, so the right form is picked automatically in both cases.
- Broker pronouns ("his load" / "her load") use `.him` / `.her` keys, like lead pronouns.
- Arabic stage and score names were aligned with the Team Leader Figma (اتكلمنا معاه، معاينة متحددة). Lead scores read عاجل / متوسط / أولوية منخفضة in both apps.

### Copilot for team leaders

The Copilot panel has a new first suggestion, **"Who needs my help today?"**. It answers from the team
data (how many things need the leader, which hot lead to start with, and with whom) and lists those
leads with buttons. The search box placeholder now reads "Ask Copilot about your team, or search
leads and brokers".

### Questions the doctor may ask about the team leader part

**Why a separate folder instead of one app with roles?**
For the graduation demo each role has its own Figma file and story. Keeping them apart lets each be
shown on its own. Both share the same `core/` design: when the backend arrives, the real app can merge
them and choose the sidebar by the user's role (the code already checks `user.role === 'team_leader'`).

**How does Copilot decide who should take a lead?**
In the mock, a simple score: deals the broker closed in that project, his first-reply speed, and his
current workload (people at capacity are pushed down and flagged). For Sherine the scores are fixed
to the Figma values. The real model would return the same shape (`BrokerSuggestion`).

**What stops a leader from setting impossible targets?**
The split must add up to the team target set by Sales. The API itself refuses it
(`SplitMismatchError`), not just the screen, so the backend can enforce the same rule.

**Isn't reading brokers' chats invasive?**
The design makes it open, not secret: the broker is told the chat was reviewed and sees every comment,
and Copilot's private tips go to the broker first.
