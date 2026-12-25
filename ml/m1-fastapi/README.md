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
- Tests: `pytest -q`

Without `python3-venv`, create the environment with [uv](https://docs.astral.sh/uv/) instead:
`uv venv .venv && VIRTUAL_ENV=.venv uv pip install -r requirements.txt`.

## Service token

Set `M1_API_TOKEN` to require header `X-Internal-Token: <token>` on every route except `/healthz`.
The BrokerIQ backend sends it from its own `M1_API_TOKEN`. Leave it unset for local development.

See [`CONTEXT.md`](CONTEXT.md) for the full contract with the backend, and the
[lead scoring plan](../../docs/scoring/plan.md) for what comes next.

## Settings

| Setting | Available now | Default | Planned |
|---|---|---|---|
| `M1_INTENT_PROVIDER` | `keywords` | `keywords` | `jev`, `marbert` |
| `M1_SLOT_PROVIDER` | `rules` | `rules` | `gpt`, `marbert` |

Any other value stops the service at start, so a typo never changes the model silently.

## What it does today

`keywords` and `rules` are word lists and patterns, **not AI models**. They let the demo and the tests run
with no key, and they miss anything phrased in a way they do not list. Every result names the provider that
made it. Nothing is sent outside this process.

## Code

| File | What it holds |
|---|---|
| `app/schemas.py` | Request and response, the 24 intents and the 13 slots |
| `app/text.py` | Cleaning, Arabizi detection, redaction |
| `app/amounts.py` | Reading amounts such as "مليون ونص" and "3-5 million" |
| `app/providers.py` | Intent and slot providers, and the settings that choose them |
| `app/analysis.py` | One message in, one checked reading out |
