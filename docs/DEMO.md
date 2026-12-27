# BrokerIQ — running and showing the connected system

Three parts talk to each other:

```
Browser (React app, team-leader/)  ──/api──▶  NestJS API (backend/)  ──HTTP + token──▶  M1 FastAPI (ml/m1-fastapi/)
                                                    │
                                                    ▼
                                         PostgreSQL (row-level security per brokerage)
```

## One-time setup

You need Node 22.13 or newer and [uv](https://docs.astral.sh/uv/) (for the Python service).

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
`M1_INTENT_PROVIDER=jev` and `M1_SLOT_PROVIDER=gpt`, and add your OpenRouter key. Git ignores this file. The demo
chats are invented, and what you type must be too: the text goes to OpenRouter.
To see what it cost, run `python -m app.costs` in `ml/m1-fastapi` ([options](../ml/m1-fastapi/README.md#follow-the-cost)).

## Run it (two terminals)

Terminal 1, backend + database + M1:

```bash
cd backend && npm run demo
```

It starts a temporary PostgreSQL, applies the migrations, seeds two brokerages with invented chats, starts M1
and the API, then prints:

```
Swagger UI : http://localhost:3000/api/docs
Password   : Demo-xxxxxxxx   (all seeded users)
Brokers    : broker1.cairo@brokeriq.com, broker2.cairo@brokeriq.com
Team leader: leader.cairo@brokeriq.com
AI suggestions: on (M1 at http://127.0.0.1:<port>, read by jev-1.16+q3 and gpt-6-luna+p6)
```

`DEMO_PASSWORD=YourChoice npm run demo` picks the password. Ctrl+C stops everything and deletes
the temporary database.

Terminal 2, the web app:

```bash
cd team-leader && npm run dev
```

Open http://localhost:5173 and sign in with a seeded user and the printed password.

## Showing that everything is connected (about 15 minutes)

1. **Swagger (the API itself).** Open http://localhost:3000/api/docs. Every endpoint is listed with
   its request and response. `POST /api/v1/auth/login` with `leader.cairo@brokeriq.com` and the
   password → copy `accessToken` → **Authorize** → try `GET /api/v1/team/overview`.
2. **M1 docs (the AI service).** Open the printed M1 URL + `/docs` (FastAPI's own Swagger). Calling
   `/v1/analyze` from there returns 401: only the backend has the internal token.
3. **Web app as a broker** (`broker1.cairo@brokeriq.com`). Open the browser DevTools → Network tab,
   filter `api/v1`: every screen (Today, Leads, a lead, Chats, Agenda, Properties, My performance) is
   loaded from the API.
4. **Lead scoring.** Open **Leads**. No lead has a score yet. Press **Score leads**: the page shows the
   messages being read, then the scores. Point at a score to see its top 3 reasons and their points. The demo
   chats cover a client ready to visit, one who postponed, one who bought elsewhere and one who writes Arabic in
   Latin letters (needs review).
5. **A live message.** Chats → pick a lead → **Log client message** → type, for example,
   `عايز فيلا في الشيخ زايد، ميزانيتي 9 مليون، في تقسيط؟` → **Log message**. The message is saved unread. Press
   **Score leads** again: only this message is read, and the lead's score changes. The chat now shows the
   detected intents and an **AI suggestion** (villa · Sheikh Zayed · max budget 9M). Press **Apply**: the lead's
   profile updates (the header budget changes).
   Open the lead from **Leads** to see **What he's looking for**: every detail read from the chat, with the client's
   own words. A value that the client did not say outright is labelled, so check it. **See more** lists the details
   that are still missing.
6. **The points, as the team leader** (`leader.cairo@brokeriq.com`). **Score points** in the menu lists the points
   of each intent and detail. Change one, for example **Not interested** from -30 to -50, and save. Then press
   **Score leads** in **Team leads**: the scores change, and messages that were already read are not read again.
   **Use the thesis points** brings the original points back. Brokers can see the points of their team but not
   change them.
7. **Agent notes.** As the broker, open a lead → **Notes** and pick a tag such as **Made an offer** → **Save**. The next
   press of **Score leads** counts it. **New tag** adds one for the team: the AI suggests what it counts as, or the
   agent sets the points and sends it for approval. As the team leader, the bell shows the waiting tag, and **Score
   points** has **Approve**, **Reject** and **Change points**. The demo has one tag waiting. **Undo** takes a note's
   points away.
8. **A complaint.** Mona El-Sayed complains that nobody answered. After a press, the team leader's bell shows it. A
   complaint takes 10 points, while "stop messaging me" sets the score to 0 and marks **Do not contact**.
9. **Rules on the server.** Apply a budget lower than the lead's minimum → the API refuses (400);
   apply twice → 409. A broker never sees the **My team** area.
10. **Web app as the team leader** (`leader.cairo@brokeriq.com`). Team today, Team leads (tabs with
   live counts), a broker's page, Coaching, Q4 targets. Save a target split that doesn't add up to
   48 → refused. Select a lead → **Let the system assign** → it moves to the next broker in the
   round-robin.
11. **Tenant isolation.** Sign in as `broker1.alex@brokeriq.com` (another brokerage): none of the
   Cairo data is visible. Postgres row-level security enforces this, not only the UI.

## WhatsApp

You need a **spare** WhatsApp number for the broker and a second phone to play the client. Use invented chats only: the
text goes to OpenRouter when Jev and GPT are on. Baileys is not an official WhatsApp connection, and WhatsApp can ban the
number ([decision 13](adr/0013-live-whatsapp-with-baileys.md)).

1. Sign in as `broker1.cairo@brokeriq.com`. Press **New lead** and give the lead the client phone's number.
2. **Settings** → **Connect WhatsApp**. On the spare phone, open WhatsApp → **Linked devices** → **Link a device**, and
   scan the code. The page changes to **Connected** by itself.
3. Open the new lead's chat and send a message from the client phone. It appears by itself, then its intents and the
   score follow. There is nothing to press.
4. Reply from WhatsApp on the spare phone: the reply appears too. A reply typed on the site is only saved, not sent.
5. Send a voice note. It can be played, and says **Not transcribed yet** until the transcription module is connected.
6. If a message does not appear, look in **Settings** under **Who is this?**. WhatsApp hides some numbers, so pick the
   lead there once.

- **Speed:** the terminal of the backend shows a line for each message. `whatsappMs` is the time from the client's
  phone to our server (up to 1 second too high), and `serverMs` is our part.
- **A restart** keeps the WhatsApp login (`backend/.whatsapp`, which git ignores), so no new scan is needed. The demo
  database starts fresh, so add the lead again.
- **Afterwards** press **Disconnect** in Settings. It removes the login here and on the phone.
- **Without phones,** `WHATSAPP_PROVIDER=simulated npm run demo` does the same with made-up messages: in Swagger, use
  `POST /whatsapp/simulated/scan` and `POST /whatsapp/simulated/messages`.

## What is not connected yet (shown honestly in the UI)

- Scoring at a fixed interval. WhatsApp messages are scored on arrival, and everything else when someone presses the button. The timer is the last step of the
  [plan](scoring/plan.md).
- Copilot answers and drafted replies — "Copilot is not connected yet".
- Sending WhatsApp messages from the site. A reply typed there is saved on the lead, not sent.
- Turning voice notes into text, reading photos, and importing chats from before the connection.

`VITE_API_MODE=mock npm run dev` in `team-leader/` still runs the original design demo on mock data.

## Automated checks

Backend: `npm run lint`, `npm run build`, `npm test`, `npm run test:e2e`, `npm run test:int`
(embedded PostgreSQL, no `.env`). Web: `npm run lint`, `npm run typecheck`,
`npm run check:hardcoded`, `npm test`, `npm run build`. Browser tests: `npm run test:e2e` in `team-leader/`
starts the whole demo with the free word list and presses the button in a real browser. Stop a running demo
first, and run `npx playwright install chromium` once. M1: `pytest -q`. GitHub Actions runs the
backend and M1 suites plus a secret scan on every pull request.
