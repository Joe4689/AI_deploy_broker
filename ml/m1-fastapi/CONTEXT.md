# BrokerIQ M1 — Feature 1 Context

## What this repository is

This is a runnable FastAPI vertical slice for **Feature 1: message understanding**. It accepts one WhatsApp-style client message plus recent conversation context and returns a stable result envelope containing:

- multi-label intents;
- extracted slots/details;
- calibrated-score-shaped intent scores;
- deterministic validation and abstention;
- provider/model/normalizer/calibration versions;
- warnings and a trace ID.

The implementation is deliberately small and dependency-light so the Node.js team can integrate against it immediately. The current local provider is a deterministic heuristic baseline, not a trained MARBERTv2 checkpoint. Replace `MarbertBaselineProvider` with the real model adapter without changing the HTTP contract.

The design follows `BrokerIQ_M1_Guide_v3_Jev.pdf`: MARBERTv2 remains responsible for slots; an intent provider abstraction allows a future Jev provider; Jev is disabled by default and must only receive redacted text after privacy sign-off.

## Run it

```bash
cd ml/m1-fastapi
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

OpenAPI is available at `http://localhost:8000/docs`; health is `GET /healthz`.

Run tests:

```bash
pytest -q
```

## API contract

### `POST /v1/analyze`

Request:

```json
{
  "event_id": "evt_123",
  "conversation_id": "conv_9001",
  "message_id": "wamid.HBg...",
  "timestamp": "2026-10-15T10:22:00Z",
  "sender": "client",
  "text": "طب ممكن ٢ مليون تقسيط؟",
  "context": [
    {"role": "broker", "text": "عندي فيلا في التجمع"}
  ]
}
```

`text` is required. `context` is optional and should be ordered oldest-first. Keep the current message out of context. The service currently accepts up to eight context messages and normalizes both context and current text with the same versioned normalizer.

Response shape:

```json
{
  "intents": ["price_inquiry", "financing"],
  "intent_scores": {"price_inquiry": 0.78, "financing": 0.66, "other": 0.03},
  "slots": [
    {"name": "total_price", "raw": "2 مليون", "clean": 2000000, "unit": "EGP", "confidence": 0.84, "source": "model+rule"},
    {"name": "payment_type", "raw": "تقسيط", "clean": "installments", "unit": null, "confidence": 0.94, "source": "rule"}
  ],
  "abstained": false,
  "abstain_reason": null,
  "warnings": ["currency_assumed_EGP"],
  "intent_provider": "marbert",
  "intent_provider_version": "marbert-baseline-heuristic-1.0.0",
  "calibration_version": "calibration-default-1.0.0",
  "model_version": "marbert-baseline-heuristic-1.0.0",
  "normalizer_version": "normalizer-1.0.0",
  "trace_id": "tr_abc123"
}
```

Do not treat `intent_scores` as a permission to write to the CRM. The backend must honor `abstained`. If true, create a human-review item and do not write structured CRM fields until confirmed. `other` is a valid intent and is not an abstention.

Current intent enum: `price_inquiry`, `availability`, `viewing_request`, `property_search`, `negotiation`, `financing`, `location_question`, `follow_up`, `listing_forward`, `other`.

Current slot enum: `location`, `property_type`, `total_price`, `down_payment`, `monthly_installment`, `bedrooms`, `area_m2`, `currency`, `finishing`, `payment_type`, `delivery_date`.

### `POST /v1/webhooks/whatsapp`

This accepts the relevant subset of a Meta/WhatsApp payload and converts text messages into Feature 1 analyses. It is an adapter/demo path. Before production, verify `X-Hub-Signature-256` over the **raw request bytes**, persist an idempotent event, enqueue it, and return 202 before model work. The current example processes inline to keep the scaffold easy to run.

## Node.js integration example

```ts
const response = await fetch(`${FASTAPI_URL}/v1/analyze`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-request-id": requestId,
    ...(process.env.M1_API_TOKEN ? { "x-internal-token": process.env.M1_API_TOKEN } : {}),
  },
  body: JSON.stringify({
    conversation_id: conversation.id,
    message_id: whatsappMessage.id,
    sender: "client",
    text: whatsappMessage.text.body,
    context: recentMessages.slice(-8).map(m => ({ role: m.sender === "client" ? "client" : "broker", text: m.text }))
  })
});
if (!response.ok) throw new Error(`Feature 1 failed: ${response.status}`);
const result = await response.json();
if (result.abstained) {
  await reviewQueue.create({ traceId: result.trace_id, reason: result.abstain_reason, result });
} else {
  await crm.applyFeature1Result({ idempotencyKey: messageId, result });
}
```

Use a timeout in Node.js, retry only transport failures, and pass through `trace_id` into logs. Do not retry a successful analysis as a new CRM write without the same idempotency key.

## Extension points for future features

### Adding a new AI feature

Create a new module under `app/features/<feature_name>/` and give it its own versioned request/response models. Keep Feature 1’s output immutable. A later feature should consume `AnalysisResult` or a stored, validated projection of it—not re-parse the original message independently.

Recommended pattern:

1. `Feature2Request` references `trace_id`, `conversation_id`, and the Feature 1 result.
2. Feature 2 validates that Feature 1 did not abstain before using structured slots.
3. Feature 2 emits its own `feature_version`, warnings, and trace ID.
4. The orchestrator stores a link between the two results.
5. Any external provider is hidden behind a protocol/interface and has explicit timeout, fallback, version pinning, and redaction behavior.

### Replacing the local baseline

Implement the `IntentProvider` protocol in `app/main.py` or move it to `app/providers/`. A real MARBERT adapter should return all ten intent keys, raw scores in `[0, 1]`, a pinned model version, latency, and optional warnings. Slots must still come from the local MARBERT pipeline.

### Adding Jev safely

Implement `JevProvider.predict()` using the pinned TypeSafe SDK. Send only `redact_pii(normalized_text)` and redacted context. Keep question wording as constants; never construct questions from client text. Start in shadow mode, persist comparison metrics, re-calibrate Jev per intent on the project calibration split, and switch to live only after the paired P2 benchmark supports it. A Jev timeout or invalid response should fall back to MARBERT with `jev_unavailable_fallback` or `jev_invalid_output`.

### Database/queue integration

The current scaffold is stateless. Production should add an Event table/queue with:

- unique `message_id` for idempotency;
- `received → processing → done/failed` status;
- at-least-once delivery and bounded retries;
- conversation ordering by message timestamp;
- dead-letter/human-review records;
- result storage keyed by `trace_id`.

Postgres is the proposed durable queue from the guide. Redis Streams or a broker are valid alternatives if ordering and retry semantics are preserved.

## Non-negotiable safety/quality rules

- Never silently repair malformed provider probabilities; reject or fall back.
- Never write a guessed result to CRM when `abstained=true`.
- Preserve raw text only in access-controlled storage; do not put it in logs.
- Redact phone numbers, emails, national-ID-like numbers, and names before external inference.
- Keep model, provider, calibrator, and normalizer versions in every result.
- Validate cross-decision constraints such as `down_payment < total_price`.
- Add contract tests before changing field names or enum values.

## What is intentionally open

The guide leaves these for team sign-off: final thresholds and slot floors, required slots per intent, gazetteer granularity, default currency policy, context size, voice/image/OCR behavior, raw-text retention, Jev privacy/consent/budget, CRM schema, and production queue choice. Treat the current defaults as scaffolding, not benchmark results.
