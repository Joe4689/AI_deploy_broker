# M1 contract and rules

M1 is a stateless FastAPI service. It takes one client message with up to eight earlier ones and returns
intents, details (slots), and whether it is sure enough to be used. The backend calls it, stores the result
and decides what to do with it. How to run it is in the [README](README.md).

## `POST /v1/analyze`

```json
{
  "conversation_id": "conv_9001",
  "message_id": "msg_123",
  "timestamp": "2026-10-15T10:22:00Z",
  "sender": "client",
  "text": "ميزانيتي من ٣ لـ ٥ مليون، ينفع تقسيط؟",
  "context": [{ "role": "broker", "text": "عندي فيلا في التجمع" }],
  "redact_terms": ["Mona Adel", "Karim"]
}
```

- `text` is required. `context` is oldest first, without the current message.
- `redact_terms` is optional: up to 10 names to replace with `<NAME>` before any provider reads the text.

```json
{
  "intents": ["price_inquiry", "financing"],
  "intent_scores": { "price_inquiry": 0.66, "financing": 0.66, "other": 0.03 },
  "slots": [
    { "name": "payment_type", "raw": "تقسيط", "clean": "installments", "unit": null, "extraction_kind": "explicit", "confidence": 0.94, "source": "rule" },
    { "name": "total_price", "raw": "3 ل 5 مليون", "clean": { "min": 3000000, "max": 5000000 }, "unit": "EGP", "extraction_kind": "explicit", "confidence": 0.84, "source": "rule" }
  ],
  "abstained": false,
  "abstain_reason": null,
  "warnings": ["currency_assumed_EGP"],
  "intent_provider": "keywords",
  "intent_provider_version": "keywords-2.1.0",
  "calibration_version": "none",
  "model_version": "rules-3.0.0",
  "normalizer_version": "normalizer-2.0.0",
  "trace_id": "tr_abc123"
}
```

- `intent_scores` holds every intent. It is shortened here.
- `clean` is one value or a range. A range with `"max": null` is open, as in "4 bedrooms or more". `raw` is the exact text, after cleaning.
- A `monthly_installment` slot also has `period`: `monthly`, `quarterly`, `semi_annual`, `yearly`, or null when the
  client does not say. Its `clean` is the amount per period, never converted to a month. Other slots have null.
- `extraction_kind` says how the value was found: `explicit` in the client's words, `inferred` from what they mean,
  or `calculated` by a rule. When it is not `explicit`, `reason` says why: `shorthand` ("budget 7"), `implied_wish`,
  `location_of_project`, `relative_date` or `months_to_years`.
- An `excluded` slot is something the client refuses. Its `kind` says what: `location`, `project`, `property_type`,
  `area_m2`, `floor` or `features`. Other slots have null.
- `model_version` is the version of the slot provider.
- `other` is a valid intent, not an abstention.

| `abstain_reason` | Meaning |
|---|---|
| `no_intent_above_threshold` | Nothing was clear enough |
| `constraint_violation` | The details contradict each other, such as a down payment above the price. See `warnings` |
| `arabizi` | Arabic in Latin letters (*3ayez*). No provider was called |
| `invalid_output` | The model's answer could not be used, or it refused the message |

When `abstained` is true, a person reviews the message and nothing from it reaches the lead.

| Error | `detail` | Meaning |
|---|---|---|
| 401 | `invalid_internal_token` | Wrong or missing `X-Internal-Token` |
| 503 | `provider_down`, `provider_busy`, `provider_unreachable` | Try later |
| 503 | `provider_out_of_credit`, `provider_key_rejected`, `provider_rejected_request` | Someone must fix the key or the settings |
| 504 | `provider_timeout` | This message got no answer in time |

After a 503 or 504 the message was not read. The caller keeps it and tries again.

A hosted slot's `confidence` says which checks it passed. It is not a probability: 0.90 means a rule gives the
same value, 0.70 means the words are in the message but no rule can confirm the value, and 0.50 means the amount is too
small to be right. The backend ignores slots below 0.60.

## `POST /v1/match-tag`

Finds the intent closest to a tag that an agent writes for a lead. The slot provider's model answers, or the word list.

```json
{ "name": "Waits for a bonus", "description": "Will buy when the yearly bonus is paid" }
```

```json
{ "intent": "timeline_postponement", "sure": true, "matcher_version": "gpt-6-luna+t1" }
```

- `intent` is null when nothing fits. It is never `opt_out`, `wrong_number_or_invalid`, `listing_forward` or `other`.
- The word list is never `sure`. The agent always confirms or changes the answer.
- Phones, links and emails are removed first. Errors are the same as for `/v1/analyze`.

## Intents and slots

The lists are in [`app/schemas.py`](app/schemas.py), and the backend keeps the same ones in
`backend/src/m1/m1.types.ts`. Stored readings use these names: add new ones, never rename.

## Order of work

1. **Clean:** Unicode forms, Arabic digits, vowel marks, stretched letters, invisible marks, emoji.
2. **Arabizi check:** if it is Arabizi, stop here and abstain.
3. **Redact:** links, emails, ID numbers, phones and `redact_terms`, in the message and its context.
4. **Read:** the intent provider and the slot provider see only the redacted text.
5. **Check:** intent thresholds, then contradictions between details.

## Adding a provider

Implement `IntentProvider` or `SlotProvider` from [`app/providers.py`](app/providers.py) and add it to
[`app/settings.py`](app/settings.py). An intent provider returns a score from 0 to 1 for each intent and brings its own
thresholds, so nothing else changes.

## Rules

- No silent fallback: a failed provider is an error, never another provider's answer.
- Never write message text to logs.
- Names in `redact_terms` are the only names removed, and only as they are spelled there: "Ahmed" does not
  remove "أحمد". A third person's name is not caught either. Real chats need a stronger step before any hosted model reads
  them ([decision 6](../../docs/adr/0006-demo-data-and-privacy.md)).
