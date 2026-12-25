# BrokerIQ Web (v3)

Broker-facing web app for the BrokerIQ CRM and sales coach ("BrokerIQ" is a placeholder name, set
in `src/core/theme/brand.ts`). It implements the v3 Figma design ("BrokerIQ v3 — Web screens (EN + AR)")
in **English (LTR)** and **Egyptian Arabic (RTL)**, in **light and dark** mode, on mock data behind a
Promise-based API layer.

Stack: React 19 + TypeScript (strict) + Vite, React Router, Tailwind CSS v4 (driven by generated
tokens), i18next, Phosphor icons, Readex Pro. No UI kit, no chart library, no animation library.

## Run

```bash
npm install
npm run dev        # http://localhost:5173 (regenerates theme CSS first)
npm test           # Vitest: formatters, canonical dataset, translations, app smoke tests
npm run typecheck
npm run lint
npm run check:hardcoded   # proves: no hex colors, px values, loose font sizes, left/right, brand name, JSX strings
npm run build
```

URL switches for demos:

| URL | Effect |
| --- | --- |
| `?reset=1` | Back to the seed data (changes are kept in localStorage) |
| `?mock=error` | Reads fail: every section shows its error with **Try again**, the rest of the page stays |
| `?mock=empty` | Lists come back empty (empty states with a next step) |
| `?mock=ai-off` | ML is down: scores show "—  Scoring paused", queue sorts by latest activity, app keeps working |
| `?mock=slow` | 2–3 s latency to see the loading skeletons |
| `?mock=normal` | Back to normal (the mode is remembered for the tab session) |

Dev screens: `/dev/foundations` (tokens in both modes and directions, scales, bidi and number checks)
and `/dev/gallery` (every component variant, switchable theme × direction).

## Architecture: `core/` is shared, `web/` is the web UI

```
src/
  core/            Platform-free TypeScript, shared with the future Expo/React Native app.
                   ESLint forbids React, DOM globals and web imports here.
    theme/         palette.ts (only raw colors) · tokens.ts (light/dark semantic tokens, Figma names)
                   scale.ts (spacing/0…900, radius, sizes, text styles, motion) · brand.ts
    types/         Shared data model (AIResult<T>, Lead, Message, Match, …) for mocks and the Node backend
    api/           api.leads · messages · calls · visits · matches · corrections · copilot · metrics
                   · settings · agenda · units — every function returns a Promise of typed data
    mocks/         seed.ts (canonical dataset) · db.ts (in-memory + pluggable storage) · flags.ts
    logic/         matching (hard filters, then ranking) · reply window · queue/filters · drafts · clock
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
    pages/         one per route (+ dev/)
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

- Every string goes through `t()`. Arabic addresses the broker in the feminine (Mariam); masculine
  forms are `_male` keys picked from Settings → "Address me as". Lead pronouns use `.him` / `.her` keys.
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

Sunday 29 Nov 2026, 11:19 AM (clock then runs in real time). Mariam Samir, Senior broker, Team Delta.
24 active leads (New 6 · Contacted 7 · Qualified 5 · Visit booked 3 · Negotiating 3; Hot 6 · Warm 9 ·
Cold 9; 5 waiting on you). Today's queue: 8 leads, 3 hot. Q4: 7 of 12, team 31 of 48, 23 working days.
The 8 named leads, Ahmed's chat, voice note (82 %) and Arabizi message, his units and the closed Q4 deals
follow the spec. `src/core/mocks/dataset.test.ts` asserts these numbers.

## Deviations from Figma and the spec

Figma wins for visuals and the spec for behaviour, but a few Figma texts contradict each other or the
data. Where they did, the data wins (the spec says any data contradiction is a bug):

1. **Stack:** the spec targets Expo/React Native; this build is React web as agreed, with the shared
   `core/` ready for the Expo app.
2. **Times derived from data:** Figma mixes "as of 9:40 AM" with messages at 11:07. Here "as of" is
   the fetch time. Karim waits 3 h (spec), so the KPI says "oldest waiting 3 h", not 2 h. Inbox times
   follow the messages (for example Nour's first message is 11:01, which makes "18 min" true).
3. **Leads page 1:** with 6 hot leads (spec), page 1 sorted by score shows three more hot leads
   (Hossam, Laila, Tarek, scores 80–82) before Karim. Salma, Omar and Dina move to page 2.
4. **Excluded units:** Workspace says "Outside his criteria · 1" and Matched units says "· 2". Both
   show the same 2 (Zed East, over budget and 4 bedrooms; Palm Hills October, wrong area).
5. **"Budget fits 3 available units"** became **2**, because 2 units pass his hard filters.
6. **Copilot draft:** the Figma reply says SODIC East has "the same 8-year plan", but its plan is
   7 years, so the draft says 7.
7. **My performance** shows the **last full week** (22–28 Nov): on Sunday morning the current week
   has no data yet. The filter button reads "Last week".
8. **Additions not in Figma:** Settings → "Address me as"; the "Done" menu with one-tap skip reasons; the active-call bar; the New lead modal
   behind the top-bar button; a "Done" group in Agenda for undo.
9. **Arabic strings not in the Figma frames** (tooltips, errors, empty states, masculine forms) were
   written in the same Egyptian register. In the AR frames, "You:" in the inbox was left in English;
   it is translated here ("إنتي:").
10. **Bar chart in RTL** mirrors with the y-axis on the right (start side in Arabic). The spec says
    "end side"; this is the conventional Arabic chart layout. Easy to flip if needed.

## Known limits / next steps

- The bundle is a single ~940 kB chunk; route-level code splitting would cut the first load.
- Board view, Import, Saved searches, More filters, attachments and voice recording are stubs that say
  "Not available yet".
- Native-only items (AppState call return, `I18nManager.forceRTL` + reload) belong in the Expo app.
