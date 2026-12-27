# Lead scoring: system design plan

Date: 2026-12-25. Status: **approved by the product owner on 2026-12-25**. Progress is in the [roadmap](#12-roadmap).
Added the same day at the owner's request: the points table can be edited from the site.
Added on 2026-12-27 at the owner's request: agent notes that move the score, a start of 40, complaints separate from
opt-outs, and four new slots ([decisions 10 to 12](../adr/README.md)).

One press of **Score leads** reads the client messages that have not been read, then scores the
leads from 0 to 100. A timer can start the same run later. This plan covers M1 (understanding
messages) and the first version of M2 (scoring), on top of the existing backend, web app and M1
service.

Labels: **Confirmed** = the owner said it, or it is in the repo. **Assumed** = the author's
inference, open to correction. **Open** = needs an answer, with the milestone that needs it.

| Section | |
|---|---|
| [1. Scope](#1-scope) | [7. Security and privacy](#7-security-and-privacy) |
| [2. Requirements](#2-requirements) | [8. Failures, logs and monitoring](#8-failures-logs-and-monitoring) |
| [3. Architecture](#3-architecture) | [9. Testing](#9-testing) |
| [4. Scoring rules](#4-scoring-rules) | [10. Deployment and cost](#10-deployment-and-cost) |
| [5. Data model](#5-data-model) | [11. Risks](#11-risks) |
| [6. API](#6-api) | [12. Roadmap](#12-roadmap) |

Decisions and their reasons are in [`docs/adr`](../adr/README.md).

## 1. Scope

**In scope**

- A **Score leads** button for brokers (their own leads) and team leaders (their team's leads). *Confirmed*
- Intents read by Jev 1.16 and details (slots) read by GPT-6 Luna, both through OpenRouter. *Confirmed*
- Swapping either model for MARBERTv2 by changing a setting. *Confirmed*
- Scores from the thesis points tables (Chapter 4, Tables 4.4 and 4.5). *Confirmed*
- Editing the points table from the site. *Confirmed*
- Agent notes with tags that move the score. *Confirmed*
- Score, bucket and top 3 reasons in the lead lists and on the lead page.
- A timer that starts the same run, built last and switched off by default. *Confirmed*
- Invented demo chats, written for this project. *Confirmed*

**Not in this plan**

- Sending WhatsApp messages. Receiving them was added later: they are read and scored on arrival, with no press
  ([ADR 13](../adr/0013-live-whatsapp-with-baileys.md)). This plan covers the press.
- Changing one lead's final score by hand. *Confirmed*
- Transcribing voice notes (M3), unit matching changes (M4), the coach chatbot and performance reports.
- A learned scoring model (M2 V2). Each run saves the data it will need.
- A suggested next action. The web app has a place for it, but no rule for it is agreed.
- Training or serving MARBERTv2.

**Existing behaviour that changes**

| Today | After |
|---|---|
| M1 reads a client message the moment it is logged | It is read on the next press. AI suggestions appear then |
| A 5-minute job retries failed readings by itself | The next press retries them. The job is removed |
| M1 falls back to a keyword list when a model fails | No silent fallback: the message stays unread and is retried |
| M1 knows 10 intents and 11 slots | 25 intents and 23 slots (decisions [4](../adr/0004-intent-and-slot-list.md), [8](../adr/0008-six-new-slots.md), [10](../adr/0010-short-prices-and-implied-wishes.md) and [12](../adr/0012-lower-start-and-complaints.md)) |
| M1 has its own WhatsApp demo endpoint | Removed. It is unused, and it would call paid models outside a run |
| Sample leads carry invented scores | Sample leads start with no score |

## 2. Requirements

### Functional

| # | Requirement | Accepted when |
|---|---|---|
| F1 | A broker presses the button and their open leads are scored | Only leads assigned to that broker get a new score |
| F2 | A team leader presses it and the whole team's open leads are scored | Every team member's leads, the leader's own included, and no other team's |
| F3 | A run reads unread client messages first | No message with a finished reading is sent to a model again |
| F4 | Progress is visible | The page shows messages read and leads scored, also after a reload |
| F5 | Scores follow section 4 | The worked examples there pass as tests |
| F6 | Each score explains itself | Up to 3 reasons, each with its points, from stored readings and never written by a model |
| F7 | Unsure readings earn nothing | They are marked for review and add no points |
| F8 | Models can be swapped by a setting | The same tests pass with each provider, with no change in the backend or web app |
| F9 | A timer can start runs | With the interval set, a run starts with no press. With it empty, none does |
| F10 | Nothing is written to a lead's profile without the broker | Suggestions still need **Apply** |
| F11 | A team leader edits their team's points from the site | The next press scores that team's open leads with the new points, with no new model calls, and no other team changes |
| F12 | An agent adds a tag to a note and the score changes | The next press counts it, within 20 points for all notes. A tag with the agent's own points counts only after the team leader approves it |

### Non-functional

These are targets, not measurements.

| Area | Target |
|---|---|
| Button response | 500 ms or less (p95): the press only creates the run |
| Run time | 60 s or less (p95) for 50 unread messages |
| Rest of the CRM | Works normally when M1 or OpenRouter is down |
| Cost | Under $0.50 per 1,000 client messages, plus a spending limit on the key |
| Isolation | No data crosses brokerages, enforced by row-level security |
| Accessibility and language | Button, progress and reasons in English and Arabic, usable by keyboard and screen reader |

## 3. Architecture

### Context

```mermaid
flowchart LR
    broker([Broker])
    leader([Team leader])
    subgraph brokeriq [BrokerIQ]
        sys[CRM with lead scoring]
    end
    or[OpenRouter<br/>Jev 1.16 and GPT-6 Luna]
    broker -->|logs client messages,<br/>presses Score leads| sys
    leader -->|scores the team| sys
    sys -->|redacted text only| or
    or -->|intents and slots| sys
```

### Containers

```mermaid
flowchart TB
    web[Web app<br/>React, team-leader/]
    subgraph api [Backend, NestJS]
        runs[Scoring runs<br/>new]
        engine[Score rules<br/>new, pure functions]
        analysis[Message analysis<br/>exists]
        timer[Timer<br/>new, off by default]
    end
    db[(PostgreSQL<br/>row-level security)]
    subgraph m1 [M1 service, FastAPI]
        clean[Clean and redact]
        intent{{Intent provider}}
        slot{{Slot provider}}
        check[Check and decide]
    end
    or[OpenRouter]
    web -->|start, then poll| runs
    timer --> runs
    runs --> analysis
    runs --> engine
    runs --> db
    analysis --> db
    analysis -->|one message + context| clean
    clean --> intent --> check
    clean --> slot --> check
    intent -->|jev| or
    slot -->|gpt| or
```

| Part | Owns | Does not own |
|---|---|---|
| Web app | Button, progress, display | Any scoring rule |
| Scoring runs | Who and what a run covers, progress, one run at a time | Reading text |
| Score rules | Points, fading, bucket, reasons | Database and network access |
| Message analysis | One stored reading per message, attempts | Which model is used |
| M1 service | Cleaning, redaction, models, thresholds, checks | The database, and any memory of past messages |

The OpenRouter key lives only in the M1 service.

### One press

```mermaid
sequenceDiagram
    actor U as Broker or team leader
    participant W as Web app
    participant B as Backend
    participant D as PostgreSQL
    participant M as M1 service
    participant O as OpenRouter
    U->>W: Score leads
    W->>B: POST /scoring-runs
    B->>D: Lock, check overlap, create run
    B-->>W: 202 with run id
    loop every 3 s until finished
        W->>B: GET /scoring-runs/:id
        B-->>W: messages read, leads scored
    end
    B->>D: Collect unread client messages
    par 5 messages at a time
        B->>M: Message and up to 8 earlier ones
        M->>M: Clean, detect Arabizi, redact
        par
            M->>O: Jev: which intents?
        and
            M->>O: GPT: which slots?
        end
        M->>M: Check format, values and conflicts
        M-->>B: Intents, slots, abstained or not
        B->>D: Save the reading
    end
    B->>D: Load readings, score, save snapshots
    B->>D: Close run
```

**How a run works**

- The press creates a `scoring_runs` row and answers at once. The work continues inside the backend
  process. There is no separate queue: unread messages are rows in PostgreSQL, so a crash loses
  nothing and the next press continues ([ADR 1](../adr/0001-keep-the-current-stack.md)).
- **One run at a time per broker.** A run stores the brokers it covers. A press that overlaps a running
  run gets that run's id, and the page shows its progress. A lock on the brokerage makes the check safe
  when two people press together.
- **Unread** means a client message with no reading, or a pending one with attempts left. Messages
  logged while M1 was off are picked up too.
- **Limit:** 200 messages per run, leads with the newest client messages first. The rest wait for the
  next press, and the page says so.
- **Never a partial score.** If a lead still has an unread message after the reading step, it keeps its
  previous score and is counted as not updated. After 3 failed attempts the message stays failed,
  goes to review (`processing_failed`), and the lead is scored without it.
- **Open leads only.** Won and lost leads are skipped.
- **The timer** makes one run per brokerage, covering all its active brokers. If a manual run is in progress it
  waits for the next check.

### Swapping models

M1 has two settings, one per job:

| Setting | Values | Demo |
|---|---|---|
| `M1_INTENT_PROVIDER` | `jev`, `marbert`, `keywords` | `jev` |
| `M1_SLOT_PROVIDER` | `gpt`, `marbert`, `rules` | `gpt` |

- `keywords` and `rules` are today's word lists, honestly renamed. They let the demo and the tests run
  with no key, and the page then says that no AI model was used.
- `marbert` is added when the trained model is ready. One pass of it can serve both jobs.
- Each provider brings its own thresholds. The backend only sees "these intents passed", so a swap
  changes no scoring code.
- Every reading stores the provider and version that produced it. Old readings are kept, not redone.
- The switch follows the thesis rule: MARBERTv2 replaces a provider once it does better on the held-out
  test. The exact bar is *Open*, and only needed at that point.

### How the M1 guide is applied

| Guide step | In this design |
|---|---|
| 1-2. Webhook, fast reply | WhatsApp messages come through a live connection ([ADR 13](../adr/0013-live-whatsapp-with-baileys.md)). The press answers at once in the same way |
| 3. Durable queue in PostgreSQL | The analysis rows: one per message, saved with the message, retried, and never written twice |
| 3. Order within a conversation | Not needed for reading, because context is the earlier messages themselves. Scoring uses message times |
| 4. Context and cleaning | Up to 8 earlier messages, one versioned cleaner. Arabizi is flagged, never converted |
| 5. MARBERTv2 | Hosted models for now, behind the same contract |
| 6. Checks | Format, values, numbers and conflicts in M1. Merging across messages happens in the score rules |
| 7. Abstain | Reasons 1, 2, 3 and 6 of the guide, plus Arabizi. Reason 4 needs a list of required slots, which nobody has set. Reason 5 is for voice notes |
| 8. Monitoring | Section 8. Broker corrections are already stored, ready for retraining |

## 4. Scoring rules

```text
score = clamp(40 + interest + rejections + details + notes + fast reply, 0, 100)
```

Rounded to a whole number, then: **Hot** 70 or more, **Warm** 40 to 69, **Cold** below 40.

### Intents (Table 4.4)

| Interest (fades) | Points | Rejection (stays) | Points |
|---|---:|---|---:|
| `viewing_request` | +30 | `price_objection` | −5 |
| `buying_readiness` | +30 | `decision_maker_blocker` | −5 |
| `call_or_meeting_request` | +20 | `product_or_location_mismatch` | −10 |
| `negotiation` | +15 | `passive_brush_off` | −10 |
| `price_inquiry` | +10 | `meeting_cancellation` | −10 |
| `availability` | +10 | `timeline_postponement` | −15 |
| `financing` | +10 | `not_interested` | −30 |
| `unit_details_inquiry` | +10 | `broker_complaint` | −10 |
| `property_search` | +10 | **No points** | |
| `location_question` | +5 | `other`, `sell_or_trade_in` | 0 |
| `developer_or_roi_inquiry` | +5 | `listing_forward` | 0 |
| `follow_up` | +5 | | |

- `opt_out`: score 0, Cold, and marked **do not contact**. It holds until the client later
  shows interest again. *Assumed*
- `wrong_number_or_invalid`: no score, sent to review. It holds in the same way.
- `broker_complaint`: the team leader also gets a notification, once per message.
- `timeline_postponement`: the lead scores 35 at most until the client, or an agent's note, shows interest again. *Confirmed*

### Details (Table 4.5)

| Detail | Points |
|---|---:|
| Any of `total_price`, `down_payment`, `monthly_installment` | +10 |
| `location` or `project` | +5 |
| `property_type` | +5 |
| `bedrooms` or `area_m2` | +5 |
| Most a lead can get from details | +20 |

Details also count when no intent was found. What the client refuses (`excluded`) never counts.

### Agent notes

A note can have one tag ([decision 11](../adr/0011-agent-notes.md)). *Confirmed*

| Tag | Counts as | Tag | Counts as |
|---|---|---|---|
| Ready to reserve | `buying_readiness` | Didn't like the unit | `product_or_location_mismatch` |
| Wants a visit | `viewing_request` | Postponed | `timeline_postponement` |
| Made an offer | `negotiation` | Bought elsewhere | `not_interested` |
| Must ask the family | `decision_maker_blocker` | Just a note | Nothing, 0 points |

- A tag has the points of its intent in the team's table. All notes together add or take 20 points at most.
- An agent can write a new tag. The AI suggests the closest intent and the agent confirms it: no approval needed.
- An agent can also give a new tag its own points, from −20 to +20. It adds 0 until the team leader approves it, once.
- The team leader can change, reject or remove the team's tags. An undone note adds 0.

### Time and repetition

- **Interest halves every 48 hours**, counted from the message: `points × 0.5^(hours / 48)`. *Confirmed*
- **Rejections do not fade.** *Confirmed.* This differs from Chapter 4, where everything fades and a
  client who said no drifts back up to where they started ([ADR 5](../adr/0005-score-rules.md)).
- **Details do not fade.**
- **Each intent counts once per lead**, at its latest mention. Asking the price five times is +10. *Assumed*
- **Fast reply is +10** when the client's latest message came within 2 hours of the broker's message
  before it. It ends 48 hours after that message. *Assumed*

### What earns nothing

- A reading where M1 abstained. It is marked for review.
- Arabizi (Arabic in Latin letters, such as *3ayez*). M1 marks it for review without calling a model,
  because every model tested fails on it. Plain English is scored normally.
- A lead with no readable client message has **no score**, not 40. *Assumed*

### Editing the points

The tables above are the starting points. A settings page changes them ([ADR 7](../adr/0007-editable-points.md)).

- **What can change:** the points of each intent and detail, the most a lead can get from details, and the
  fast reply points. Whole numbers, from −50 to +50 for an intent and from 0 to 50 for the rest. *Assumed*
- **What cannot:** the starting 40, the Hot and Warm limits, the 48 hours, the limits for notes and postponed clients,
  and the special rules for `opt_out` and `wrong_number_or_invalid`. *Assumed*
- **The sign decides fading.** Positive points fade and negative points stay, also after an edit.
- **When it applies:** from the next press, to the team's open leads. Messages are not read again, so it costs nothing.
- **History:** each save is a new version with who and when. A score keeps the version it was made with, so an
  old score can always be explained. One button brings back the thesis points.
- **Who:** each team leader edits the points for their own team. *Confirmed.* Brokers can see their team's
  points but not change them. *Assumed*
- **Which points a lead gets:** those of the team its broker is in when the run happens. A broker with no team
  gets the thesis points. So the same chat can score differently in two teams, and scores are only compared
  inside a team.

### Worked examples

| Lead | Calculation | Result |
|---|---|---|
| Asks for a viewing now, gives a budget, replied within an hour | 40 + 30 + 10 + 10 | 90, Hot |
| The same lead after 4 days of silence | 40 + 7.5 + 10 | 58, Warm |
| "Not interested" 10 days ago, nothing else | 40 − 30 | 10, Cold |
| Asked the price five times today, no fast reply | 40 + 10 | 50, Warm |
| Rejected a unit 10 days ago, then asks for a viewing today, no fast reply | 40 + 30 − 10 | 60, Warm |

A quiet lead with no rejection settles at 40 or a little above, so silence alone never makes a lead Cold.

### Reasons

The three largest contributions by size, positive or negative, after fading. Each keeps its code,
points, time and source message. The web app turns codes into English or Arabic sentences.

## 5. Data model

```mermaid
erDiagram
    leads ||--o{ activities : "has"
    activities ||--o| message_analyses : "read as"
    scoring_runs ||--o{ lead_scores : "produces"
    leads ||--o{ lead_scores : "scored in"
    leads |o--o| lead_scores : "current score"
    scoring_rules |o--o{ lead_scores : "points used"
    users |o--o{ scoring_rules : "saves"
    users |o--o{ scoring_runs : "starts"
    note_tags |o--o{ activities : "tag of a note"
    scoring_runs {
        string id PK
        string brokerageId FK
        enum trigger "MANUAL, SCHEDULED"
        string startedById FK "null for the timer"
        string_array assigneeIds "brokers covered"
        enum status "RUNNING, COMPLETED, FAILED"
        int messagesTotal
        int messagesRead
        int messagesFailed
        int messagesLeft "over the limit"
        int leadsTotal
        int leadsScored
        int leadsNotUpdated
        json providers "names and versions used"
        string error "code, never message text"
        datetime startedAt
        datetime heartbeatAt
        datetime finishedAt
    }
    lead_scores {
        string id PK
        string brokerageId FK
        string leadId FK
        string runId FK
        enum state "SCORED, NO_MESSAGES, DO_NOT_CONTACT, NEEDS_REVIEW"
        int score "null unless SCORED or DO_NOT_CONTACT"
        json contributions "code, points, time, message id"
        json features "inputs as known at that time"
        string rulesVersion
        string rulesId FK "null for the thesis points"
        datetime scoredAt
    }
    scoring_rules {
        string id PK
        string brokerageId FK
        string teamId FK
        int version "1, 2, 3 per team"
        json points
        string savedById FK
        datetime savedAt
    }
    note_tags {
        string id PK
        string brokerageId FK
        string teamId FK
        string name "unique per team while in use"
        string description
        string intent "or null"
        int points "the agent's own, or null"
        string reason
        enum status "ACTIVE, WAITING, REJECTED, REMOVED"
        string createdById FK
        string reviewedById FK
    }
```

- `leads` gains `currentScoreId`. The existing `leads.score` is kept in step with it in the same
  transaction, because the lead list already sorts by it.
- `message_analyses` keeps its shape. Its intent and slot values only gain new names.
- `lead_scores` is add-only. It is the history behind the trend and the training data for M2 V2.
- `scoring_rules` is add-only too. A team's newest version is the one in use. With no row, the thesis points apply.
- `activities` gains `readyTag`, `noteTagId`, `undoneAt` and `undoneById`. A note has a ready tag or a team tag, never both.
- **Constraints:** one `lead_scores` row per run and lead, and one `scoring_rules` row per team and
  version. All four new tables have `brokerageId`, a
  row-level security policy and grants, like every other table.
- **Indexes:** `scoring_runs (brokerageId, status)`, `scoring_runs (brokerageId, startedAt)`,
  `lead_scores (brokerageId, leadId, scoredAt)`.
- **Deletes:** deleting a lead deletes its scores. Deleting a user keeps the run without its starter.
- **Migrations:** add tables and columns only. One also renames the stored intent `opt_out_or_complaint` to `opt_out`. The seed stops
  writing invented scores.
- **Backups:** the demo database is temporary. A hosted database needs daily backups, chosen with the
  host. *Open, milestone 5*

## 6. API

Under `/api/v1`, with the existing login and error format. Swagger is generated from the code and becomes
the detailed reference.

| Endpoint | Who | Result |
|---|---|---|
| `POST /scoring-runs` | Broker, team leader | `202` with the run. No body: the caller's role sets the scope |
| `GET /scoring-runs/latest` | Broker, team leader | The newest run that covers the caller. Empty before the first one |
| `GET /scoring-runs/:id` | Anyone the run covers, their team leader, or its starter | The run. `404` for everyone else |
| `GET /scoring-rules` | Broker, team leader | The points of the caller's team, their version, who saved them and when, and the thesis points |
| `PUT /scoring-rules` | Team leader | Saves a new version for their team. `400` lists every value out of range. `409` (`RULES_CHANGED`) when someone else saved first |
| `GET /note-tags` | Broker, team leader | The ready tags with their points, and the team's own tags |
| `POST /note-tags/match` | Broker, team leader | The intent closest to a new tag, whether the AI is sure, and a similar tag if there is one |
| `POST /note-tags` | Broker, team leader | Adds a tag. With own points it is `WAITING`. `409` (`TAG_EXISTS`) for a name in use |
| `PATCH /note-tags/:id`, `DELETE /note-tags/:id` | Team leader | Approves, changes, rejects or removes a tag |
| `POST /leads/:id/activities/:activityId/undo` | Anyone who can write on the lead | Keeps the note and takes its points away |

| Error on `POST` | Code | Meaning |
|---|---|---|
| `409` | `RUN_IN_PROGRESS` | A run already covers some of these leads. Includes `runId` |
| `503` | `AI_NOT_CONFIGURED` | M1 is not set up |
| `429` | | More than 6 presses in a minute |

```json
{
  "id": "cm...", "status": "RUNNING", "trigger": "MANUAL",
  "providers": { "intents": "jev-1.16", "slots": "gpt-6-luna" },
  "messages": { "total": 18, "read": 7, "failed": 0, "left": 0 },
  "leads": { "total": 11, "scored": 0, "notUpdated": 0 },
  "error": null, "startedAt": "2026-12-25T16:00:00Z", "finishedAt": null
}
```

`error` says why messages were left unread, or why the run failed. A run that skipped messages during an outage
still ends as `COMPLETED`, because it scored every lead it could.

`PUT /scoring-rules` takes the whole table and the version it was loaded with:

```json
{
  "basedOnVersion": 2,
  "points": {
    "intents": { "viewing_request": 30, "price_inquiry": 25, "...": 0 },
    "details": { "budget": 10, "place": 5, "propertyType": 5, "size": 5 },
    "detailsMax": 20, "fastReply": 10
  }
}
```

`GET /leads/my`, `GET /leads/:id` and `GET /team/leads` gain a `scoring` field, `null` before the first
run. `score` stays for existing callers. The lead page also gets the last 7 scores as `trend`.

```json
"scoring": {
  "state": "SCORED", "score": 58, "bucket": "WARM",
  "reasons": [
    { "code": "detail_budget", "points": 10 },
    { "code": "viewing_request", "points": 7.5, "at": "2026-12-21T16:00:00Z", "activityId": "cm..." }
  ],
  "scoredAt": "2026-12-25T16:00:09Z", "rulesVersion": "m2-policy-1.1.0", "pointsVersion": 0
}
```

A reason's code is an intent, `detail_budget`, `detail_place`, `detail_propertyType`, `detail_size`,
`fast_reply`, `note` (with its tag and writer), `notes_limit` or `postponed_limit`. `pointsVersion` 0 means the thesis points.

Both lists gain `bucket=HOT|WARM|COLD`, and `GET /team/leads` also gains `sortBy=score`.

### M1 service

`POST /v1/analyze` keeps its request and response shape, with these additions:

- 14 new intents, and the `project` and `meeting_datetime` slots.
- Slot `clean` may be a range: `{ "min": 3000000, "max": 5000000 }`.
- Optional `redact_terms` in the request: the client's and broker's names, removed before any model call.
- `503` when a provider is down or out of credit, `504` when it times out on this message. Either way the
  message stays unread. Only `504` counts as one of its 3 attempts.
- New `abstain_reason` values: `arabizi` and `invalid_output`.

**Jev** gets one yes/no question per intent, all in one request to OpenRouter's Decisions API, with the definitions from the project's
labelling prompt. An intent passes at 0.60. At most two are kept, following the labelling rules: rejections
first, then the most likely. `other` is dropped when anything else passes. `listing_forward` is not asked.

**GPT** gets the project's slot prompt (`Slot_extraction_Prompt.txt`, with its examples and descriptions) plus a
few rules added after testing, and must answer in a fixed JSON format. M1 then checks that every
span is really in the message and recalculates amounts by rule. A slot's `confidence` states which checks
it passed. It is not a probability.

| Check | Confidence | Scores | Offered as a suggestion |
|---|---:|---|---|
| Span found, and the rule agrees on the value | 0.90 | Yes | Yes |
| Span found, no rule to confirm the value. Also implied wishes and short prices | 0.70 | Yes | Yes |
| Amount too small to be right | 0.50 | No | No |
| Span not in the message | Dropped | No | No |

## 7. Security and privacy

**Roles**

| | Broker | Team leader | Sales and marketing managers |
|---|---|---|---|
| Start a run | Own leads | Own team's leads | No |
| See a score | Own leads | Own team's leads | No |

**What leaves the system:** the cleaned message and up to 8 earlier ones. Phones, emails, ID numbers, links
and the known client and broker names are replaced first. Requests are only sent to providers that do not
store data. Both models have one (checked on 2026-12-25).

**Limit of redaction:** a third person's name typed in a chat is not caught, and neither is a known name written
in the other alphabet. That is acceptable for invented
chats. Real chats need a stronger remover and client consent first
([ADR 6](../adr/0006-demo-data-and-privacy.md)).

| OWASP Top 10 (2025) | How it applies here |
|---|---|
| Broken access control | Scope comes from the login, never from the request. Other people's runs answer 404. OpenRouter's address is fixed in code, and no link in a message is opened |
| Security misconfiguration | M1 refuses to start with a paid provider unless its key and its own access token are set |
| Software supply chain failures | No new library: `httpx` is already listed in M1. The dependency scan is extended to all three parts |
| Cryptographic failures | HTTPS to OpenRouter. Phone and email stay encrypted as today |
| Injection | No SQL is built from text. Client text is data to the models: they have no tools and answers are checked against fixed lists. A trick can at worst change one lead's score |
| Insecure design | No silent fallback, no partial scores, limits on presses and messages |
| Authentication failures | Existing login, unchanged |
| Software or data integrity failures | Model versions are pinned, and stored with each reading |
| Logging and alerting failures | Runs and failures are logged, with ids only |
| Mishandling of exceptional conditions | Every failure in section 8 has a defined result, and none of them awards points |

**Secrets:** `OPENROUTER_API_KEY` is set only in the M1 service's environment, by the owner. It is never
committed, logged or sent to the browser.

## 8. Failures, logs and monitoring

| Failure | What happens | What the user sees |
|---|---|---|
| OpenRouter slow, busy or down | One quick retry inside the run, then the message stays unread. After 5 failures in a row the run stops reading | "3 messages could not be read. Press again to retry" |
| Key invalid or out of credit | Reading stops at once | "The AI service needs attention" |
| Model returns a bad format | The message goes to review | A review mark on the message |
| M1 down | Leads with unread messages keep their old score. The others are still rescored | As above |
| Backend restarts during a run | After 2 minutes without a heartbeat the run counts as failed, and the next press can start | "The last run stopped. Press again" |
| Two people press together | The second press starts nothing if the runs share a broker | The running run's progress, then the button again for any leads it did not cover |

An out-of-credit or down provider does not use up a message's 3 attempts, so an outage never pushes
messages to review.

- **Logged:** run id, counts, time taken, provider, version, cost and error code. Never message text.
- **Cost:** each paid call is saved to a local file, and `python -m app.costs` adds up any period
  ([ADR 9](../adr/0009-ai-cost-history.md)). It is for the developer and not on the site.
- **Watched:** failed messages per run, abstain rate, run time, cost per run, share of each bucket, and
  "score is wrong" feedback, which the web app already collects.
- **Alerts:** for the demo, the run result on the page. A hosted version alerts when two runs in a row fail.

## 9. Testing

| Level | Covers |
|---|---|
| Unit, backend | Every points row, edited points, fading at 0, 24, 48 and 96 hours, bucket edges 39/40 and 69/70, repeats, do-not-contact, reasons, all worked examples |
| Unit, M1 | Cleaning, Arabizi against plain English, redaction, amounts such as "2 مليون" and "مليون ونص", spans that are not in the message |
| Contract, M1 | The same test set runs against every provider. OpenRouter is replaced by a fake server that also returns errors, delays and bad JSON |
| Integration, backend | Real PostgreSQL: scope per role, two presses at once, crash and resume, attempts, no leak between brokerages |
| End to end | In a browser: broker logs a message, presses, sees the score and its reasons. The leader sees the team. One run with M1 down |
| Live check | A few invented messages through the real models. Run by hand, never in CI, because it costs money |

**Model quality.** Before the demo, Jev and GPT are measured on invented messages with known answers, about
10 per intent, and the results are reported per intent. Invented messages are easier than real ones, so
these numbers will look better than real performance. Measuring on the real held-out chats would send them
to OpenRouter, which the demo decision rules out.

**CI** runs lint, type check, tests and build for the parts a pull request touches, as today. A dependency
scan is added for the web app and M1.

## 10. Deployment and cost

- **Demo:** on one computer, with the existing `npm run demo` and `npm run dev`. The key goes in
  `ml/m1-fastapi/.env`, which git ignores.
- **Vercel** suits the web app and a documentation site built from `/docs`. The backend, PostgreSQL and M1
  run continuously, so they need another host. *Open, milestone 5:* which host, and whether the site is
  public.
- **Rollback:** providers go back with a setting. The backend goes back by redeploying the previous version,
  which still works because the migration only adds.

| Cost | Estimate |
|---|---|
| Jev 1.16 | $0.021 per million input tokens until 31 December 2026, then $0.042. Output is free |
| GPT-6 Luna | $0.10 per million input tokens, $0.50 per million output tokens |
| Both, per 1,000 messages | Under $0.50, at roughly 2,000 to 2,500 tokens in per model and 150 out |
| One full run (200 messages) | Under $0.10 |
| Hosting | $0 for the demo. *Open* for a hosted version |

Prices were read on 2026-12-25 from [OpenAI](https://developers.openai.com/docs/models/gpt-6-luna) and a
[Jev 1.16 review](https://www.requesty.ai/blog/jev-1-16-decision-model.md).

## 11. Risks

| Risk | Response |
|---|---|
| Neither model has been measured on Egyptian real-estate chat | Measure in milestone 2, before any screen is built on them |
| The first threshold came from an older Jev version | Rechecked twice. It is 0.60 now |
| An agent pushes a lead up with notes | 20 points at most, the writer's name on every reason, and undo |
| A wrong "opt out" sets a good lead to 0 | The reason and its message are shown, and later interest from the client lifts it |
| Work runs inside the backend, so a restart stops a run | Accepted: messages stay unread and the next press continues. Revisit with several backend servers |
| The existing limit of 100 requests a minute counts per address, and an office can share one | Progress is polled every 2 seconds and gets its own limit |
| Scores age between presses, because interest fades | The page shows when leads were last scored. The timer solves it |

## 12. Roadmap

Each milestone is one pull request, shown to the owner before the next begins.

**1. Foundations** (no paid calls)
- [x] M1: provider settings, 24 intents, 13 slots, ranges, `redact_terms`
- [x] M1: fix Arabizi detection, extend redaction, remove the demo webhook
- [x] Backend: new tables and new names in the M1 checks. Seed without invented scores
- [x] Web app: English and Arabic names for the new intents
- [x] Done when all existing tests pass and the demo still runs with no key

**2. Models**
- [x] Jev and GPT providers, with fake-server tests
- [x] Backend sends the client's and broker's names as `redact_terms`
- [x] Live check, data-retention check and [quality report](../../ml/m1-fastapi/eval/results.md) on invented messages
- [x] Needs from the owner: an OpenRouter key with a spending limit

**3. Scoring**
- [x] Score rules with the worked examples as tests
- [x] Runs: scope, overlap, progress, resume. Reading moves from logging to the press
- [x] A provider outage does not use up a message's 3 attempts
- [x] New fields on the lead endpoints
- [x] Points table saved per team, with versions and its endpoints

**4. Screens and demo**
- [x] Button and progress on the leads and team leads pages. Scores, reasons and filters switched on
- [x] English and Arabic text for the reasons
- [x] Settings page to edit the points
- [x] Invented demo chats, end-to-end tests, updated demo guide
- [x] Changes after the audit: short prices, implied wishes, 23 slots, start of 40, complaints, agent notes

**5. Timer and publishing**
- [ ] Timer, off by default: `SCORING_INTERVAL_MINUTES=300` is every 5 hours
- [ ] Documentation site, and hosting if wanted
