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
- WhatsApp adapter: `POST /v1/webhooks/whatsapp`
- Tests: `pytest -q`

Without `python3-venv`, create the environment with [uv](https://docs.astral.sh/uv/) instead:
`uv venv .venv && VIRTUAL_ENV=.venv uv pip install -r requirements.txt`.

## Service token

Set `M1_API_TOKEN` to require header `X-Internal-Token: <token>` on every route except `/healthz`.
The BrokerIQ backend sends it from its own `M1_API_TOKEN`. Leave it unset for local development.

See [`CONTEXT.md`](CONTEXT.md) for the full integration contract, Node.js example, future AI feature pattern, production queue notes, and Jev rollout rules.

## Current implementation note

The service runs with a deterministic local baseline provider so it works without downloading model weights or sending text to an external service. Replace that adapter with the trained MARBERTv2 implementation when the model artifact, calibration files, and dataset decisions are ready. Jev is an explicit integration seam and is disabled by default.
