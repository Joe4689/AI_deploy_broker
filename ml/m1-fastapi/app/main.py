from __future__ import annotations

import hashlib
import hmac
import os
import re
import time
import unicodedata
import uuid
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Protocol

from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field, ValidationError, field_validator

INTENTS = [
    "price_inquiry", "availability", "viewing_request", "property_search",
    "negotiation", "financing", "location_question", "follow_up",
    "listing_forward", "other",
]
SLOTS = [
    "location", "property_type", "total_price", "down_payment",
    "monthly_installment", "bedrooms", "area_m2", "currency", "finishing",
    "payment_type", "delivery_date",
]
NORMALIZER_VERSION = "normalizer-1.0.0"
MARBERT_VERSION = "marbert-baseline-heuristic-1.0.0"
CALIBRATION_VERSION = "calibration-default-1.0.0"

class AnalyzeRequest(BaseModel):
    event_id: str | None = None
    conversation_id: str = Field(default="unknown", min_length=1)
    message_id: str | None = None
    timestamp: str | None = None
    sender: str = "client"
    text: str = Field(min_length=1, max_length=10000)
    context: list[dict[str, str]] = Field(default_factory=list, max_length=8)
    mode: str | None = None

    @field_validator("sender")
    @classmethod
    def valid_sender(cls, value: str) -> str:
        if value not in {"client", "broker", "system"}:
            raise ValueError("sender must be client, broker, or system")
        return value

class Slot(BaseModel):
    name: str
    raw: str
    clean: Any
    unit: str | None = None
    confidence: float = Field(ge=0, le=1)
    source: str = "model+rule"

class AnalysisResult(BaseModel):
    intents: list[str]
    intent_scores: dict[str, float]
    slots: list[Slot]
    abstained: bool
    abstain_reason: str | None = None
    warnings: list[str] = Field(default_factory=list)
    intent_provider: str
    intent_provider_version: str
    calibration_version: str
    model_version: str
    normalizer_version: str
    trace_id: str

class WebhookResponse(BaseModel):
    accepted: int
    ignored: int
    duplicate: int
    trace_ids: list[str]

class IntentResult:
    def __init__(self, scores: dict[str, float], provider: str, version: str, latency_ms: float, warnings: list[str] | None = None):
        self.scores = scores
        self.provider = provider
        self.version = version
        self.latency_ms = latency_ms
        self.warnings = warnings or []

class IntentProvider(Protocol):
    def predict(self, context: list[dict[str, str]], current: str) -> IntentResult: ...


def normalize_text(text: str) -> tuple[str, dict[str, bool]]:
    value = unicodedata.normalize("NFKC", text)
    flags = {"arabizi": bool(re.search(r"(?:3ay|7ab|5alas|sh|kh|ch)[a-z0-9]*", value, re.I)),
             "voice_transcript": False, "stretch_collapsed": False}
    value = value.replace("ـ", "")
    value = re.sub(r"[\u064B-\u065F\u0670]", "", value)
    value = value.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789"))
    # Digits are excluded: "2000000" is a number, not a stretched word
    collapsed = re.sub(r"([^\d])\1{2,}", lambda m: (m.group(1) * 2 if m.group(1).isascii() else m.group(1)), value)
    flags["stretch_collapsed"] = collapsed != value
    value = re.sub(r"[\U00010000-\U0010ffff]", " ", collapsed)
    value = re.sub(r"\s+", " ", value).strip()
    return value, flags


def redact_pii(text: str) -> str:
    # Redaction is deliberately conservative; the raw text never leaves this process in the Jev path.
    text = re.sub(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b", "<EMAIL>", text)
    text = re.sub(r"(?<!\d)(?:\+?20|0)?1[0125]\d{8,9}(?!\d)", "<PHONE>", text)
    text = re.sub(r"(?<!\d)\d{14}(?!\d)", "<ID>", text)
    return text


class MarbertBaselineProvider:
    """Deterministic development provider; replace with the fine-tuned MARBERTv2 adapter."""
    def predict(self, context: list[dict[str, str]], current: str) -> IntentResult:
        start = time.perf_counter()
        t = current.lower()
        scores = {name: 0.03 for name in INTENTS}
        rules = {
            "price_inquiry": ["price", "how much", "سعر", "كام", "مليون", "جنيه"],
            "availability": ["available", "متاح", "لسه موجود", "لسة موجود"],
            "viewing_request": ["visit", "view", "viewing", "عاين", "اشوف", "معاينة"],
            "property_search": ["looking for", "عايز", "محتاج", "شقة", "فيلا", "apartment", "villa"],
            "negotiation": ["discount", "lower", "خصم", "تفاوض", "نهائي"],
            "financing": ["installment", "installments", "تقسيط", "تمويل", "mortgage"],
            "location_question": ["where", "location", "near", "فين", "مكان", "تجمع", "زايد"],
            "follow_up": ["what about", "the other", "والتاني", "لسه", "same one"],
            "listing_forward": ["http://", "https://", "forwarded", "تفاصيل الإعلان"],
            "other": ["ok", "okay", "تمام", "thanks", "شكرا", "hello", "اهلا"],
        }
        for intent, keywords in rules.items():
            hits = sum(1 for keyword in keywords if keyword in t)
            if hits:
                scores[intent] = min(0.96, 0.54 + hits * 0.12)
        if scores["other"] > 0.5 and any(scores[i] > 0.5 for i in INTENTS[:-1]):
            scores["other"] = 0.08
        return IntentResult(scores, "marbert", MARBERT_VERSION, (time.perf_counter() - start) * 1000)


class JevProvider:
    """Integration seam for TypeSafe Jev. It is intentionally unavailable until privacy sign-off and SDK wiring."""
    def __init__(self, enabled: bool = False):
        self.enabled = enabled

    def predict(self, context: list[dict[str, str]], current: str) -> IntentResult:
        if not self.enabled:
            raise RuntimeError("jev_disabled_privacy_signoff_required")
        # Replace this body with the pinned TypeSafe SDK call. Only redacted text may be sent.
        raise RuntimeError("jev_not_configured")


def extract_slots(text: str) -> list[Slot]:
    slots: list[Slot] = []
    lower = text.lower()
    property_types = {"villa": "villa", "فيلا": "villa", "apartment": "apartment", "شقة": "apartment", "duplex": "duplex", "استوديو": "studio", "studio": "studio", "townhouse": "townhouse"}
    for raw, clean in property_types.items():
        if raw in lower:
            slots.append(Slot(name="property_type", raw=raw, clean=clean, confidence=0.91, source="rule"))
            break
    locations = {"التجمع": "loc_tagamoa", "tagamoa": "loc_tagamoa", "new cairo": "loc_new_cairo", "الشيخ زايد": "loc_sheikh_zayed", "sheikh zayed": "loc_sheikh_zayed"}
    for raw, clean in locations.items():
        if raw in lower:
            slots.append(Slot(name="location", raw=raw, clean=clean, confidence=0.88, source="rule"))
            break
    if re.search(r"تقسيط|installment|mortgage|تمويل", lower):
        slots.append(Slot(name="payment_type", raw="تقسيط" if "تقسيط" in lower else "installment", clean="installments", confidence=0.94, source="rule"))
    if re.search(r"نقد|cash", lower):
        slots.append(Slot(name="payment_type", raw="cash", clean="cash", confidence=0.94, source="rule"))
    bedroom = re.search(r"(?<!\d)(\d{1,3})\s*(?:bed|bedroom|rooms?|غرف)", lower)
    if bedroom:
        slots.append(Slot(name="bedrooms", raw=bedroom.group(0), clean=int(bedroom.group(1)), confidence=0.90, source="model+rule"))
    money_matches = list(re.finditer(r"(\d+(?:\.\d+)?)\s*(مليون|million|ألف|الف|k|جنيه|egp)?", lower))
    for money in money_matches:
        # A bedroom count is not an amount of money
        if bedroom and bedroom.start() <= money.start() < bedroom.end():
            continue
        window = lower[max(0, money.start() - 30):money.start()]
        if not (any(x in lower for x in ["مليون", "million", "جنيه", "egp", "price", "سعر", "down", "مقدم"])):
            continue
        amount = float(money.group(1))
        multiplier = 1_000_000 if money.group(2) in {"مليون", "million"} else 1000 if money.group(2) in {"ألف", "الف", "k"} else 1
        clean = int(amount * multiplier) if (amount * multiplier).is_integer() else amount * multiplier
        name = "down_payment" if any(x in window for x in ["down", "مقدم"]) else "total_price"
        # Keep both values, but avoid treating a bare bedroom count as a price.
        if name == "total_price" and any(slot.name == "total_price" for slot in slots):
            name = "down_payment" if any(x in window for x in ["down", "مقدم"]) else "total_price"
        slots.append(Slot(name=name, raw=money.group(0), clean=clean, unit="EGP", confidence=0.84, source="model+rule"))
        if "currency" not in [s.name for s in slots]:
            slots.append(Slot(name="currency", raw="EGP", clean="EGP", confidence=0.62, source="rule"))
    return slots


def validate_and_decide(scores: dict[str, float], slots: list[Slot]) -> tuple[list[str], bool, str | None, list[str]]:
    warnings: list[str] = []
    thresholds = {intent: 0.5 for intent in INTENTS}
    intents = [i for i in INTENTS if scores.get(i, -1) >= thresholds[i]]
    if not intents:
        return [], True, "no_intent_above_threshold", warnings
    if "other" in intents and len(intents) > 1:
        warnings.append("other_conflict")
        intents.remove("other")
    by_name = {slot.name: slot for slot in slots}
    total = by_name.get("total_price")
    down = by_name.get("down_payment")
    if total and down and isinstance(total.clean, (int, float)) and isinstance(down.clean, (int, float)) and down.clean >= total.clean:
        return intents, True, "constraint_violation", ["down_payment_must_be_less_than_total_price"]
    bedrooms = by_name.get("bedrooms")
    if bedrooms and not 1 <= bedrooms.clean <= 10:
        return intents, True, "constraint_violation", ["bedrooms_out_of_range"]
    if "currency" not in by_name and total:
        warnings.append("currency_assumed_EGP")
    return intents, False, None, warnings


def analyze_message(request: AnalyzeRequest, live_provider: IntentProvider, shadow_provider: IntentProvider | None = None) -> AnalysisResult:
    trace_id = "tr_" + uuid.uuid4().hex[:12]
    normalized, flags = normalize_text(request.text)
    context = [{"role": item.get("role", "client"), "text": normalize_text(item.get("text", ""))[0]} for item in request.context]
    try:
        live = live_provider.predict(context, normalized)
    except Exception:
        if not isinstance(live_provider, MarbertBaselineProvider):
            live = MarbertBaselineProvider().predict(context, normalized)
            live.warnings.append("jev_unavailable_fallback")
        else:
            raise
    warnings = list(live.warnings)
    if shadow_provider:
        try:
            shadow = shadow_provider.predict([{**m, "text": redact_pii(m["text"])} for m in context], redact_pii(normalized))
            warnings.append(f"shadow_{shadow.provider}_recorded")
        except Exception:
            warnings.append("shadow_provider_unavailable")
    slots = extract_slots(normalized)
    intents, abstained, reason, decision_warnings = validate_and_decide(live.scores, slots)
    warnings.extend(decision_warnings)
    if flags.get("arabizi"):
        warnings.append("arabizi_detected")
    return AnalysisResult(
        intents=intents, intent_scores={key: round(float(value), 4) for key, value in live.scores.items()}, slots=slots,
        abstained=abstained, abstain_reason=reason, warnings=warnings,
        intent_provider=live.provider, intent_provider_version=live.version,
        calibration_version=CALIBRATION_VERSION, model_version=MARBERT_VERSION,
        normalizer_version=NORMALIZER_VERSION, trace_id=trace_id,
    )

def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    """When M1_API_TOKEN is set, only callers presenting it (the BrokerIQ backend) may use the API."""
    expected = os.environ.get("M1_API_TOKEN")
    if expected and not hmac.compare_digest((x_internal_token or "").encode(), expected.encode()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_internal_token")


app = FastAPI(title="BrokerIQ M1 Feature 1", version="0.1.0", description="Message understanding: intents, slots, validation and abstention.")
marbert = MarbertBaselineProvider()

@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok", "service": "brokeriq-m1", "feature": "message-understanding"}

@app.post("/v1/analyze", response_model=AnalysisResult, dependencies=[Depends(require_internal_token)])
def analyze(request: AnalyzeRequest) -> AnalysisResult:
    return analyze_message(request, marbert)

@app.post("/v1/webhooks/whatsapp", response_model=WebhookResponse, status_code=status.HTTP_202_ACCEPTED, dependencies=[Depends(require_internal_token)])
def whatsapp_webhook(payload: dict[str, Any], x_hub_signature_256: str | None = Header(default=None)) -> WebhookResponse:
    # Production note: verify X-Hub-Signature-256 over raw request bytes before parsing.
    events = []
    invalid = 0
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            for message in value.get("messages", []):
                if message.get("type") != "text" or not message.get("text", {}).get("body"):
                    continue
                try:
                    events.append(AnalyzeRequest(
                        event_id="evt_" + uuid.uuid4().hex[:10], message_id=message.get("id"),
                        conversation_id=message.get("from", "unknown"), timestamp=message.get("timestamp"),
                        text=message["text"]["body"], sender="client",
                    ))
                except ValidationError:
                    invalid += 1  # e.g. a body over the length limit: skip it instead of failing the whole batch
    if not events:
        return WebhookResponse(accepted=0, ignored=max(invalid, 1), duplicate=0, trace_ids=[])
    traces = [analyze_message(event, marbert).trace_id for event in events]
    return WebhookResponse(accepted=len(traces), ignored=invalid, duplicate=0, trace_ids=traces)
