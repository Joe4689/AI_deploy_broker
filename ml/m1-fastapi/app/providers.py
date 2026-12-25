"""The models behind M1. One provider reads intents and one reads slots, each chosen by a setting."""
from __future__ import annotations

import os
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Protocol

from .amounts import LARGEST_M_AS_MILLION, find_amounts
from .schemas import INTENTS, Slot
from .text import fold

Context = list[dict[str, str]]


@dataclass(frozen=True)
class IntentResult:
    scores: dict[str, float]
    warnings: list[str] = field(default_factory=list)


class IntentProvider(Protocol):
    name: str
    version: str
    calibration_version: str
    # An intent passes when its score reaches its threshold
    thresholds: dict[str, float]

    def predict(self, context: Context, current: str) -> IntentResult: ...


class SlotProvider(Protocol):
    name: str
    version: str

    def extract(self, context: Context, current: str) -> list[Slot]: ...


# --- keywords: no AI model. Lets the demo and the tests run with no key ------------------------

_KEYWORDS: dict[str, list[str]] = {
    "price_inquiry": ["price", "how much", "سعر", "كام", "مليون", "جنيه"],
    "availability": ["available", "متاح", "لسه موجود", "لسة موجود"],
    "viewing_request": ["visit", "view", "viewing", "عاين", "اشوف", "معاينة"],
    "property_search": ["looking for", "عايز", "محتاج", "شقة", "فيلا", "apartment", "villa"],
    "negotiation": ["discount", "lower", "خصم", "تفاوض", "نهائي"],
    "financing": ["installment", "تقسيط", "تمويل", "mortgage"],
    "location_question": ["where", "location", "near", "فين", "مكان", "تجمع", "زايد"],
    "follow_up": ["what about", "the other", "والتاني", "لسه", "same one"],
    "unit_details_inquiry": ["which floor", "layout", "photo", "finishing", "الدور", "تشطيب", "صور"],
    "developer_or_roi_inquiry": ["developer", "roi", "return on investment", "المطور", "العائد"],
    "call_or_meeting_request": ["call me", "meeting", "كلمني", "نتقابل", "مكالمة"],
    "buying_readiness": ["reserve", "eoi", "احجز"],
    "price_objection": ["expensive", "over budget", "غالي"],
    "product_or_location_mismatch": ["not suitable", "doesn't suit", "مش مناسب", "مش عاجب"],
    "decision_maker_blocker": ["my wife", "my husband", "مراتي", "جوزي"],
    "meeting_cancellation": ["cancel", "الغي", "مش هقدر اجي"],
    "timeline_postponement": ["next year", "بعد العيد", "السنة الجاية"],
    "passive_brush_off": ["think about it", "get back to you", "هفكر"],
    "not_interested": ["not interested", "already bought", "مش مهتم", "خلاص اشتريت"],
    "opt_out_or_complaint": ["stop messaging", "unsubscribe", "متبعتليش", "متكلمنيش"],
    "wrong_number_or_invalid": ["wrong number", "الرقم غلط", "رقم غلط"],
    "sell_or_trade_in": ["sell my", "ابيع"],
    "listing_forward": ["<link>", "forwarded", "تفاصيل الإعلان"],
    "other": ["ok", "okay", "تمام", "thanks", "شكرا", "hello", "اهلا"],
}


def _keyword_pattern(keyword: str) -> re.Pattern[str]:
    word = re.escape(fold(keyword))
    # English matches whole words, so "looking" is not "ok". Arabic also matches inside words, as in "التجمع"
    return re.compile(rf"(?<![a-z]){word}(?:s|es)?(?![a-z])" if keyword.isascii() else word)


# Longest first: "متكلمنيش" (stop calling) is found before the "كلمني" (call me) inside it
_KEYWORD_PATTERNS = sorted(
    ((_keyword_pattern(keyword), intent, len(keyword)) for intent, words in _KEYWORDS.items() for keyword in words),
    key=lambda item: -item[2],
)
_NEGATED = re.compile(r"(?:^|\s)(?:مش|not)\s+$")


class KeywordIntentProvider:
    """A word list, not a model: it misses anything phrased differently."""

    name = "keywords"
    version = "keywords-2.0.0"
    calibration_version = "none"
    thresholds = dict.fromkeys(INTENTS, 0.5)

    def predict(self, context: Context, current: str) -> IntentResult:
        text = fold(current)
        hits = dict.fromkeys(INTENTS, 0)
        for pattern, intent, _ in _KEYWORD_PATTERNS:
            found = pattern.search(text)
            # "مش غالي" (not expensive) is not an objection
            if found and not _NEGATED.search(text[: found.start()]):
                hits[intent] += 1
                # Blank the words that matched, keeping positions
                text = pattern.sub(lambda match: "\0" * len(match.group()), text)
        # "I can't make the viewing" is a cancellation, not a request
        if hits["meeting_cancellation"]:
            hits["viewing_request"] = hits["call_or_meeting_request"] = 0
        return IntentResult({name: min(0.96, 0.54 + n * 0.12) if n else 0.03 for name, n in hits.items()})


# --- rules: slots by pattern ------------------------------------------------------------------

_PROPERTY_TYPES = {
    "villa": "villa", "فيلا": "villa", "apartment": "apartment", "شقة": "apartment", "duplex": "duplex",
    "استوديو": "studio", "studio": "studio", "townhouse": "townhouse",
}
_LOCATIONS = {
    "التجمع": "loc_tagamoa", "tagamoa": "loc_tagamoa", "new cairo": "loc_new_cairo",
    "الشيخ زايد": "loc_sheikh_zayed", "sheikh zayed": "loc_sheikh_zayed",
}
_PROJECTS = {
    "hyde park": "Hyde Park", "هايد بارك": "Hyde Park", "sodic": "SODIC", "سوديك": "SODIC",
    "mountain view": "Mountain View", "ماونتن فيو": "Mountain View", "palm hills": "Palm Hills",
    "بالم هيلز": "Palm Hills", "madinaty": "Madinaty", "مدينتي": "Madinaty", "o west": "O West",
}
_BEDROOMS = re.compile(r"(?<!\d)(\d{1,3})\s*(?:bed(?:room)?s?|br|rooms?|غرف|اوض)(?![a-z])")
_AREA = re.compile(
    r"(?<![\d.,])(?:(\d{2,4})\s*(?:-|to|ل)\s*)?(\d{2,4})\s*(?:m2|sqm|met(?:er|re)s?|متر|م(?!\w)|m(?![a-z]))"
)
_MEETING = re.compile(
    r"(?:(?:بكره|بكرة|النهارده|النهاردة|(?:يوم\s+)?(?:السبت|الاحد|الاتنين|التلات|الاربع|الخميس|الجمعه|الجمعة))"
    r"(?:\s+الساعه|\s+الساعة)?(?:\s+\d{1,2}(?::\d{2})?)?"
    r"|(?:tomorrow|today|(?:on\s+)?(?:satur|sun|mon|tues|wednes|thurs|fri)day)(?:\s+at)?(?:\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?)"
    r"(?!\w)"
)
_MONEY_WORDS = ("مليون", "million", "جنيه", "egp", "price", "سعر", "down", "مقدم", "budget", "ميزاني", "قسط", "installment", "$", "دولار")
_AMOUNT_LABELS = re.compile(
    r"(?P<down_payment>down\s*payment|down|مقدم)"
    r"|(?P<monthly_installment>قسط|installments?|monthly|per month|شهري|في الشهر)"
    r"|(?P<total_price>price|budget|total|سعر|ميزاني)"
)
_CURRENCIES = {
    "EGP": r"egp|\ble\b|جنيه", "USD": r"usd|\$|dollars?|دولار", "AED": r"aed|dirhams?|درهم", "SAR": r"sar\b|riyals?|ريال",
}
_PER_METER = re.compile(r"\s*(?:egp|جنيه)?\s*(?:للمتر|المتر|/\s*m|per\s+(?:sq|m))")
# Below this a bare number is a year, an hour or a room count, not an amount
_SMALLEST_BARE_AMOUNT = 10_000


class RuleSlotProvider:
    name = "rules"
    version = "rules-2.0.0"

    def extract(self, context: Context, current: str) -> list[Slot]:
        text = fold(current)
        slots: list[Slot] = []

        def first_of(name: str, words: Mapping[str, str], confidence: float) -> None:
            for word, clean in words.items():
                at = text.find(fold(word))
                if at >= 0:
                    raw = current[at : at + len(word)]
                    slots.append(Slot(name=name, raw=raw, clean=clean, confidence=confidence, source="rule"))
                    return

        first_of("property_type", _PROPERTY_TYPES, 0.91)
        first_of("location", _LOCATIONS, 0.88)
        first_of("project", _PROJECTS, 0.88)
        for pattern, clean in ((r"تقسيط|installments?|mortgage|تمويل", "installments"), (r"نقد|كاش|cash", "cash")):
            if found := re.search(pattern, text):
                raw = current[found.start() : found.end()]
                slots.append(Slot(name="payment_type", raw=raw, clean=clean, confidence=0.94, source="rule"))

        bedroom = _BEDROOMS.search(text)
        if bedroom:
            raw = current[bedroom.start() : bedroom.end()]
            slots.append(Slot(name="bedrooms", raw=raw, clean=int(bedroom[1]), confidence=0.90, source="rule"))

        area = _AREA.search(text)
        # "5m" is a price and "150m" is an area
        if area and int(area[2]) > LARGEST_M_AS_MILLION:
            low, high = area[1], int(area[2])
            clean = {"min": int(low), "max": high} if low and int(low) < high else high
            raw = current[area.start() : area.end()]
            slots.append(Slot(name="area_m2", raw=raw, clean=clean, unit="m2", confidence=0.90, source="rule"))

        if meeting := _MEETING.search(text):
            # The words only: turning "tomorrow at 5" into a date is not done yet
            raw = current[meeting.start() : meeting.end()]
            slots.append(Slot(name="meeting_datetime", raw=raw, clean=raw, confidence=0.70, source="rule"))

        taken = [match.span() for match in (bedroom, area, meeting) if match]
        slots.extend(self._amounts(current, text, taken))
        return slots

    def _amounts(self, current: str, text: str, taken: list[tuple[int, int]]) -> list[Slot]:
        if not any(word in text for word in _MONEY_WORDS):
            return []
        amounts = [a for a in find_amounts(text) if not any(start < a.end and a.start < end for start, end in taken)]
        written = [(code, match) for code, pattern in _CURRENCIES.items() if (match := re.search(pattern, text))]
        # EGP unless another currency is written. The backend never uses a foreign amount as an EGP budget
        currency = written[0][0] if written else "EGP"
        slots: list[Slot] = []
        previous_end = 0
        for index, amount in enumerate(amounts):
            before = text[previous_end : amount.start]
            next_start = amounts[index + 1].start if index + 1 < len(amounts) else None
            previous_end = amount.end
            percent = re.match(r"\s*[%٪]", text[amount.end :])
            if not percent and not amount.has_unit and amount.highest < _SMALLEST_BARE_AMOUNT:
                continue
            if _PER_METER.match(text, amount.end):
                continue
            # The closest label before the amount. With none, a label after the last amount: "2 مليون مقدم"
            labels = list(_AMOUNT_LABELS.finditer(before))
            if labels:
                name = labels[-1].lastgroup
            else:
                after = _AMOUNT_LABELS.search(text, amount.end) if next_start is None else None
                name = after.lastgroup if after else "total_price"
            if percent and name != "down_payment":
                continue
            raw = current[amount.start : amount.end + (percent.end() if percent else 0)]
            unit = "%" if percent else currency
            slots.append(Slot(name=name, raw=raw, clean=amount.value, unit=unit, confidence=0.84, source="rule"))
        for code, found in written:
            raw = current[found.start() : found.end()]
            slots.append(Slot(name="currency", raw=raw, clean=code, confidence=0.94, source="rule"))
        return slots


# --- Settings ---------------------------------------------------------------------------------

_INTENT_PROVIDERS = {"keywords": KeywordIntentProvider}
_SLOT_PROVIDERS = {"rules": RuleSlotProvider}
# Agreed in docs/scoring/plan.md and not built yet
_PLANNED = {"M1_INTENT_PROVIDER": ("jev", "marbert"), "M1_SLOT_PROVIDER": ("gpt", "marbert")}


def _choose(setting: str, built: Mapping[str, type], default: str, env: Mapping[str, str]):
    value = env.get(setting, "").strip().lower() or default
    if value in built:
        return built[value]()
    options = ", ".join(built)
    if value in _PLANNED[setting]:
        raise RuntimeError(f"{setting}={value} is planned but not built yet. Available now: {options}")
    raise RuntimeError(f"{setting}={value} is not a known provider. Available now: {options}")


def load_providers(env: Mapping[str, str] | None = None) -> tuple[IntentProvider, SlotProvider]:
    """Reads the settings. An unknown value stops the service at start, so a typo never changes the model silently."""
    env = os.environ if env is None else env
    return (
        _choose("M1_INTENT_PROVIDER", _INTENT_PROVIDERS, "keywords", env),
        _choose("M1_SLOT_PROVIDER", _SLOT_PROVIDERS, "rules", env),
    )
