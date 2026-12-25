"""Word lists and patterns that read a message with no AI model. They let the demo and the tests run with no key."""
from __future__ import annotations

import re

from .amounts import LARGEST_M_AS_MILLION, find_amounts
from .providers import Context, IntentResult, SlotResult
from .schemas import INTENTS, Slot
from .text import fold
from .vocabulary import (
    FEATURES, FLOORS, LOCATIONS, PAYMENT_TYPES, PROJECTS, PROPERTY_TYPES, PURPOSES, lookup, lookup_all,
    written_currency, written_period,
)

# --- Intents -----------------------------------------------------------------------------------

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
    max_intents = None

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


# --- Slots ------------------------------------------------------------------------------------

_BEDROOMS = re.compile(r"(?<!\d)(\d{1,3})\s*(?:bed(?:room)?s?|br|rooms?|غرف|اوض)(?![a-z])")
# Counts and their Arabic dual. "على 7 سنين" is the length of a plan, and "بعد سنتين" is not
_COUNTS = {
    "bathrooms": (re.compile(r"(?<!\d)(\d)\s*(?:حمام(?!\s*سباح)|bath(?:room)?s?(?![a-z]))|(حمامين)"), None),
    "levels": (re.compile(r"(?<!\d)(\d)\s*(?:ادوار|levels|stor(?:ey|ie)s?|floors)(?![a-z])|(?<!\w)(دورين)"), None),
    "plan_years": (re.compile(r"(?:علي|over)\s*(\d{1,2})\s*(?:سنين|سنوات|سنه|سنة|years?)|علي\s+(سنتين)"), "years"),
}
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
_PER_METER = re.compile(r"\s*(?:egp|جنيه)?\s*(?:للمتر|المتر|/\s*m|per\s+(?:sq|m))")
# Below this a bare number is a year, an hour or a room count, not an amount
_SMALLEST_BARE_AMOUNT = 10_000


class RuleSlotProvider:
    name = "rules"
    version = "rules-2.3.0"

    def extract(self, context: Context, current: str, timestamp: str | None) -> SlotResult:
        text = fold(current)
        slots: list[Slot] = []

        for name, words, confidence in (
            ("property_type", PROPERTY_TYPES, 0.91), ("location", LOCATIONS, 0.88),
            ("project", PROJECTS, 0.88), ("payment_type", PAYMENT_TYPES, 0.94),
        ):
            if found := lookup(words, current):
                clean, start, end = found
                slots.append(Slot(name=name, raw=current[start:end], clean=clean, confidence=confidence, source="rule"))

        for name, words in (("features", FEATURES), ("floor", FLOORS), ("purpose", PURPOSES)):
            for clean, start, end in lookup_all(words, current):
                slots.append(Slot(name=name, raw=current[start:end], clean=clean, confidence=0.84, source="rule"))

        for name, (pattern, unit) in _COUNTS.items():
            if count := pattern.search(text):
                raw = current[count.start() : count.end()]
                clean = int(count[1]) if count[1] else 2
                slots.append(Slot(name=name, raw=raw, clean=clean, unit=unit, confidence=0.84, source="rule"))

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
        return SlotResult(slots)

    def _amounts(self, current: str, text: str, taken: list[tuple[int, int]]) -> list[Slot]:
        if not any(word in text for word in _MONEY_WORDS):
            return []
        amounts = [a for a in find_amounts(text) if not any(start < a.end and a.start < end for start, end in taken)]
        written = written_currency(current)
        # EGP unless another currency is written. The backend never uses a foreign amount as an EGP budget
        currency = written[0] if written else "EGP"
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
            period = written_period(current) if name == "monthly_installment" else None
            slots.append(Slot(
                name=name, raw=raw, clean=amount.value, unit=unit, period=period, confidence=0.84, source="rule",
            ))
        if written:
            code, start, end = written
            slots.append(Slot(name="currency", raw=current[start:end], clean=code, confidence=0.94, source="rule"))
        return slots
