# BrokerIQ M1 FastAPI — Feature 1

Feature 1 is the message-understanding service described in the attached M1 guide: intents, slots, validation, and safe abstention. It is designed to sit beside a Node.js frontend/backend and expose a stable HTTP contract.

## Quick start

```bash
cd ml/m1-fastapi
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

- API docs: http://localhost:8000/docs
- Health: `GET /healthz`
- Analyze: `POST /v1/analyze`
- Match an agent's tag to an intent: `POST /v1/match-tag`
- Tests: `pytest -q`

Without `python3-venv`, create the environment with [uv](https://docs.astral.sh/uv/) instead:
`uv venv .venv && uv pip install -r requirements.txt`.

## Service token

Set `M1_API_TOKEN` to require header `X-Internal-Token: <token>` on every route except `/healthz`.
The BrokerIQ backend sends it from its own `M1_API_TOKEN`. Leave it unset for local development.

See [`CONTEXT.md`](CONTEXT.md) for the full contract with the backend, and the
[lead scoring plan](../../docs/scoring/plan.md) for what comes next.

## Settings

| Setting | Values | Default |
|---|---|---|
| `M1_INTENT_PROVIDER` | `keywords`, `jev` | `keywords` |
| `M1_SLOT_PROVIDER` | `rules`, `gpt` | `rules` |
| `OPENROUTER_API_KEY` | Needed for `jev` and `gpt` | |
| `M1_API_TOKEN` | Needed for `jev` and `gpt`, so that only the backend can spend the key's credit | |

- `keywords` and `rules` are word lists and patterns, **not AI models**. They let the demo and the tests run
  with no key, and they miss anything phrased in a way they do not list.
- `jev` is Jev 1.16 and `gpt` is GPT-6 Luna, both through OpenRouter. They cost money per message.
- `marbert` is planned for both settings.

Any wrong or missing setting stops the service at start, so a typo never changes the model silently.

### Turn on the hosted models

1. Create an [OpenRouter key](https://openrouter.ai/settings/keys) with a credit limit.
2. Copy `.env.example` to `.env`, which git ignores. Set the two providers to `jev` and `gpt`, and add the key.
3. Run `npm run demo` in `backend/`. It prints which models read the messages.

Without the demo script, start the service with `uvicorn app.main:app --port 8000 --env-file .env`, and set
`M1_TIMEOUT_MS=20000` in the backend: M1 waits up to 12 seconds for a model.

## Follow the cost

```bash
python -m app.costs                                  # the last 30 days, day by day
python -m app.costs --days 1                         # today
python -m app.costs --by month --days 365            # or --by week
python -m app.costs --from 2026-12-01 --to 2026-12-15
```

M1 writes every paid call to `costs.jsonl`, also from the demo and the quality test, and git ignores it. The command
needs only Python, not the `.venv`. Costs from before this file existed are on OpenRouter's
[Activity page](https://openrouter.ai/activity), which also has the final numbers. `M1_COST_FILE` puts the file
somewhere else.

## Measure quality

```bash
python -m eval.run --out report.md
```

This reads 308 invented messages with known answers ([`eval/messages.jsonl`](eval/messages.jsonl)) with the
providers chosen in the environment, and reports results per intent and slot, time and cost. With hosted
models it spends credit, so it is never part of the automatic tests. It stops at $0.05 unless `--max-cost` says
otherwise. `--every 5` reads only every fifth message, and `--from-row 266` skips the ones before it.

The last results are in [`eval/results.md`](eval/results.md).

## Code

| File | What it holds |
|---|---|
| `app/schemas.py` | Request and response, the 25 intents and the 23 slots |
| `app/text.py` | Cleaning, Arabizi detection, redaction |
| `app/amounts.py` | Reading amounts such as "مليون ونص", "3-5 million" and "budget 7" |
| `app/polarity.py` | Whether the client wants a detail or refuses it |
| `app/delivery.py` | Delivery dates such as "next year" and "ready" |
| `app/vocabulary.py` | Known property types, places, projects with their places, and currencies |
| `app/providers.py` | What M1 needs from any model, and the three ways one can fail |
| `app/keywords.py` | The `keywords` and `rules` providers |
| `app/jev.py` | The question asked for each intent |
| `app/tags.py` | The closest intent to a tag that an agent writes |
| `app/gpt.py` | The slot prompt, and the checks on every slot it returns |
| `app/openrouter.py` | The only place that calls outside |
| `app/costs.py` | The cost of each paid call, and the command that adds them up |
| `app/settings.py` | Chooses the providers |
| `app/analysis.py` | One message in, one checked reading out |
