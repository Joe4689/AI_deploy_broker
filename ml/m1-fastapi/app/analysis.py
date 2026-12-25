"""One message in, one checked reading out."""
from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor, wait
from contextvars import copy_context
from typing import Any

from .providers import IntentProvider, InvalidOutput, SlotProvider
from .schemas import INTENTS, REJECTIONS, AnalysisResult, AnalyzeRequest, Slot
from .text import NORMALIZER_VERSION, normalize_text, redact

# Two hosted models are asked at the same time, so a message takes as long as the slower one
_pool = ThreadPoolExecutor(max_workers=16, thread_name_prefix="m1-provider")


def _bounds(value: Any) -> tuple[float, float] | None:
    """Lowest and highest value of a number or a range."""
    if isinstance(value, dict):
        return value["min"], value["max"]
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return value, value
    return None


def decide(
    scores: dict[str, float], thresholds: dict[str, float], slots: list[Slot], max_intents: int | None = None,
) -> tuple[list[str], str | None, list[str]]:
    """Returns the intents that pass, the reason to abstain (or None) and warnings."""
    warnings: list[str] = []
    intents = [intent for intent in INTENTS if scores.get(intent, -1) >= thresholds[intent]]
    if not intents:
        return [], "no_intent_above_threshold", warnings
    if "other" in intents and len(intents) > 1:
        warnings.append("other_conflict")
        intents.remove("other")
    if max_intents and len(intents) > max_intents:
        # The labelling rule: rejections first, then the clearest
        kept = sorted(intents, key=lambda intent: (intent not in REJECTIONS, -scores[intent]))[:max_intents]
        intents = [intent for intent in intents if intent in kept]

    by_name = {slot.name: slot for slot in slots}
    total, down, bedrooms = (by_name.get(name) for name in ("total_price", "down_payment", "bedrooms"))
    if total and down and total.unit == down.unit:
        total_range, down_range = _bounds(total.clean), _bounds(down.clean)
        if total_range and down_range and down_range[1] >= total_range[1]:
            return intents, "constraint_violation", ["down_payment_must_be_less_than_total_price"]
    bedroom_range = _bounds(bedrooms.clean) if bedrooms else None
    if bedroom_range and not 1 <= bedroom_range[0] <= bedroom_range[1] <= 10:
        return intents, "constraint_violation", ["bedrooms_out_of_range"]
    if total and "currency" not in by_name:
        warnings.append("currency_assumed_EGP")
    return intents, None, warnings


def analyze_message(request: AnalyzeRequest, intent_provider: IntentProvider, slot_provider: SlotProvider) -> AnalysisResult:
    def clean(text: str) -> tuple[str, dict[str, bool]]:
        normalized, flags = normalize_text(text)
        return redact(normalized, request.redact_terms), flags

    text, flags = clean(request.text)
    scores: dict[str, float] = {}
    slots: list[Slot] = []
    intents: list[str] = []
    warnings: list[str] = []
    if flags["arabizi"]:
        # No model reads Arabizi reliably, so a person does. No provider is called
        reason: str | None = "arabizi"
    else:
        context = [{"role": item.get("role", "client"), "text": clean(item.get("text", ""))[0]} for item in request.context]
        extracting = _pool.submit(copy_context().run, slot_provider.extract, context, text, request.timestamp)
        try:
            reading = intent_provider.predict(context, text)
            found = extracting.result()
        except InvalidOutput:
            wait([extracting])  # its cost still has to be counted
            reason = "invalid_output"
        except Exception:
            wait([extracting])
            raise
        else:
            slots = found.slots
            scores = {name: round(float(value), 4) for name, value in reading.scores.items()}
            intents, reason, notes = decide(
                reading.scores, intent_provider.thresholds, slots, intent_provider.max_intents
            )
            warnings = [*reading.warnings, *found.warnings, *notes]

    return AnalysisResult(
        intents=intents, intent_scores=scores, slots=slots,
        abstained=reason is not None, abstain_reason=reason, warnings=warnings,
        intent_provider=intent_provider.name, intent_provider_version=intent_provider.version,
        calibration_version=intent_provider.calibration_version, model_version=slot_provider.version,
        normalizer_version=NORMALIZER_VERSION, trace_id="tr_" + uuid.uuid4().hex[:12],
    )
