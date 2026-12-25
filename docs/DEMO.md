# BrokerIQ — running and showing the connected system

Three parts talk to each other:

```
Browser (React app, team-leader/)  ──/api──▶  NestJS API (backend/)  ──HTTP + token──▶  M1 FastAPI (ml/m1-fastapi/)
                                                    │
                                                    ▼
                                         PostgreSQL (row-level security per brokerage)
```

## One-time setup

You need Node 22+ and [uv](https://docs.astral.sh/uv/) (for the Python service).

```bash
cd backend && npm ci
```

```bash
cd team-leader && npm ci
```

```bash
cd ml/m1-fastapi && uv venv .venv && uv pip install -r requirements.txt
```

No `.env` and no database install are needed for the demo. Without a key, a word list reads the messages.

**To read messages with Jev and GPT,** copy `ml/m1-fastapi/.env.example` to `ml/m1-fastapi/.env`, set
`M1_INTENT_PROVIDER=jev` and `M1_SLOT_PROVIDER=gpt`, and add your OpenRouter key. Git ignores this file. Type
only invented messages: the text goes to OpenRouter.

## Run it (two terminals)

Terminal 1, backend + database + M1:

```bash
cd backend && npm run demo
```

It starts a temporary PostgreSQL, applies the migrations, seeds two brokerages, starts M1 and the
API, then prints:

```
Swagger UI : http://localhost:3000/api/docs
Password   : Demo-xxxxxxxx   (all seeded users)
Brokers    : broker1.cairo@brokeriq.com, broker2.cairo@brokeriq.com
Team leader: leader.cairo@brokeriq.com
AI suggestions: on (M1 at http://127.0.0.1:<port>, read by jev-1.16+q2 and gpt-6-luna+p3)
```

`DEMO_PASSWORD=YourChoice npm run demo` picks the password. Ctrl+C stops everything and deletes
the temporary database.

Terminal 2, the web app:

```bash
cd team-leader && npm run dev
```

Open http://localhost:5173 and sign in with a seeded user and the printed password.

## Showing that everything is connected (about 5 minutes)

1. **Swagger (the API itself).** Open http://localhost:3000/api/docs. Every endpoint is listed with
   its request and response. `POST /api/v1/auth/login` with `leader.cairo@brokeriq.com` and the
   password → copy `accessToken` → **Authorize** → try `GET /api/v1/team/overview`.
2. **M1 docs (the AI service).** Open the printed M1 URL + `/docs` (FastAPI's own Swagger). Calling
   `/v1/analyze` from there returns 401: only the backend has the internal token.
3. **Web app as a broker** (`broker1.cairo@brokeriq.com`). Open the browser DevTools → Network tab,
   filter `api/v1`: every screen (Today, Leads, a lead, Chats, Agenda, Properties, My performance) is
   loaded from the API.
4. **The AI flow end to end.** Chats → pick a lead → **Log client message** → type, for example,
   `عايز فيلا في الشيخ زايد، ميزانيتي 9 مليون، في تقسيط؟` → **Log message**. The backend saves the
   message unread. The page has no **Score leads** button yet, so start a run from Swagger: authorize as
   the same broker and execute `POST /api/v1/scoring-runs`. After a few seconds `GET /api/v1/leads/my`
   shows the lead's score and its reasons under `scoring`. Reload the chat: it shows the detected intents and an
   **AI suggestion** (villa · Sheikh Zayed · max budget 9M). Press **Apply**: the lead's profile updates (the header
   budget changes). In Network you see `POST …/activities` then `POST …/ai-suggestions/:id/apply`.
5. **Rules on the server.** Apply a budget lower than the lead's minimum → the API refuses (400);
   apply twice → 409. A broker never sees the **My team** area.
6. **Web app as the team leader** (`leader.cairo@brokeriq.com`). Team today, Team leads (tabs with
   live counts), a broker's page, Coaching, Q4 targets. Save a target split that doesn't add up to
   48 → refused. Select a lead → **Let the system assign** → it moves to the next broker in the
   round-robin.
7. **Tenant isolation.** Sign in as `broker1.alex@brokeriq.com` (another brokerage): none of the
   Cairo data is visible. Postgres row-level security enforces this, not only the UI.

## What is not connected yet (shown honestly in the UI)

- Lead score / hot-warm-cold (M2): the API scores leads, but the pages still show "—". The button and the
  scores on the pages come next. See the [plan](scoring/plan.md).
- Copilot answers and drafted replies — "Copilot is not connected yet".
- Sending real WhatsApp messages (Twilio) — messages are logged on the lead, not sent.

`VITE_API_MODE=mock npm run dev` in `team-leader/` still runs the original design demo on mock data.

## Automated checks

Backend: `npm run lint`, `npm run build`, `npm test`, `npm run test:e2e`, `npm run test:int`
(embedded PostgreSQL, no `.env`). Web: `npm run lint`, `npm run typecheck`,
`npm run check:hardcoded`, `npm test`, `npm run build`. M1: `pytest -q`. GitHub Actions runs the
backend and M1 suites plus a secret scan on every pull request.
