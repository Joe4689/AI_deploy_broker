"""Word lists and patterns that read a message with no AI model. They let the demo and the tests run with no key."""
from __future__ import annotations

import re

from .amounts import (
    LARGEST_M_AS_MILLION, Amount, Value, find_amounts, is_split, is_too_small, shorthand_at,
)
from .delivery import IMMEDIATE, check_delivery
from .polarity import polarity
from .providers import Context, IntentResult, SlotResult
from .schemas import EXCLUDED_KINDS, INTENTS, Slot
from .text import fold
from .vocabulary import (
    FEATURES, FINISHING, FLOORS, PAYMENT_TYPES, PROJECTS, PROPERTY_TYPES, PURPOSES, find_locations, lookup_all,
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
    "opt_out": ["stop messaging", "unsubscribe", "متبعتليش", "متكلمنيش"],
    "broker_complaint": ["complain", "bad service", "محدش رد", "اسلوبك", "بتضيع وقتي", "شكوى"],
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
    version = "keywords-2.1.0"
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

_BEDROOMS = re.compile(
    r"(?P<least>(?:علي الاقل|at least)\s*)?(?<!\d)(?P<count>\d{1,3})\s*(?P<plus>\+)?\s*"
    r"(?:bed(?:room)?s?|br|rooms?|غرف|اوض)(?![a-z])(?P<more>\s*(?:او اكتر|او اكثر|فاكتر|or more|\+))?"
    r"|(?<!\w)(?:غرفتين|اوضتين)"
)
# Counts and their Arabic dual. "على 7 سنين" is the length of a plan, and "بعد سنتين" is not
_COUNTS = {
    "bathrooms": (re.compile(r"(?<!\d)(\d)\s*(?:حمام(?!\s*سباح)|bath(?:room)?s?(?![a-z]))|(حمامين)"), None),
    "levels": (re.compile(r"(?<!\d)(\d)\s*(?:ادوار|levels|stor(?:ey|ie)s?|floors)(?![a-z])|(?<!\w)(دورين)|(?<!\w)(?P<one>دور واحد|one[- ]stor(?:e?y|ied))"), None),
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
_DELIVERY = re.compile(
    r"(?:استلام|تسليم|delivery)\W+(?:(?:خلال|بعد|كمان|في|سنه|سنة|within|in|after)\s+)?"
    r"(?:فوري|immediate(?:ly)?|جاهز|(?P<year>20\d\d)|\d{1,2}\s*(?:سنين|سنوات|years?|شهور|اشهر|شهر|months?)|سنتين|شهرين)"
)
_MONEY_WORDS = ("مليون", "million", "جنيه", "egp", "price", "سعر", "down", "مقدم", "budget", "ميزاني", "قسط", "installment", "$", "دولار", "اوفر", "المتر", "توتال", "اجمالي")
_AMOUNT_LABELS = re.compile(
    r"(?P<down_payment>down\s*payment|down|مقدم)"
    r"|(?P<monthly_installment>قسط|installments?|monthly|per month|شهري|في الشهر)"
    r"|(?P<resale_over>اوفر(?!\w))"
    r"|(?P<total_price>price|budget|total|سعر|ميزاني|توتال|اجمالي)"
)
_METER_PRICE = re.compile(r"(?:سعر\s*(?:ال)?متر|المتر\s*(?:ب|ال|عند)|price per (?:met\w+|sq\w*))[^\d،,.\n]*$")
_OUTDOOR = re.compile(
    r"(?:(?:مساحة|مساحه)\s*)?(?:خارجي\w*|outdoor(?: area)?|جنينة|جنينه|garden|روف|roof)\s*(?:of\s*)?(\d{1,4})\s*"
    r"(?:m2|sqm|met(?:er|re)s?|متر|م(?!\w)|m(?![a-z]))"
)
# "على 7 سنين" and "3 غرف" are not money
_NOT_MONEY = re.compile(
    r"\s*(?:سن|شهر|شهور|اشهر|year|month|غرف|اوض|bed|br|حمام|bath|ادوار|floor|متر|م(?!\w)|m2|sqm|met(?:er|re)|%|٪|egp|جنيه)"
)
_PER_METER = re.compile(r"\s*(?:egp|جنيه)?\s*(?:للمتر|المتر|/\s*m|per\s+(?:sq|m))")
# Between a word about money and its number: "الدور 3" and "السعر كام؟ 3 غرف" are about something else
_OTHER_NUMBER = re.compile(r"[?؟\n]|دور|عماره|عمارة|مرحله|مرحلة|رقم|يوم|الساعه|الساعة|floor|phase|building|unit")
_LONGEST_GAP = 20
# Below this a bare number is a year, an hour or a room count, not an amount
_SMALLEST_BARE_AMOUNT = 10_000


class RuleSlotProvider:
    name = "rules"
    version = "rules-3.0.0"

    def extract(self, context: Context, current: str, timestamp: str | None) -> SlotResult:
        text = fold(current)
        slots: list[Slot] = []

        for name, found, confidence, limit in (
            ("property_type", lookup_all(PROPERTY_TYPES, current), 0.91, 1),
            ("location", find_locations(current), 0.88, None),
            ("project", lookup_all(PROJECTS, current), 0.88, None),
            ("payment_type", lookup_all(PAYMENT_TYPES, current), 0.94, 1),
            ("finishing", lookup_all(FINISHING, current), 0.84, 1),
            ("features", lookup_all(FEATURES, current), 0.84, None),
            ("floor", lookup_all(FLOORS, current), 0.84, None),
            ("purpose", lookup_all(PURPOSES, current), 0.84, None),
        ):
            wanted = []
            for clean, start, end in found:
                slot = Slot(name=name, raw=current[start:end], clean=clean, confidence=confidence, source="rule")
                said = polarity(current, start, end)
                if said is None:
                    wanted.append(slot)
                elif said == "refused" and name in EXCLUDED_KINDS:
                    slots.append(slot.model_copy(update={"name": "excluded", "kind": name}))
            slots.extend(wanted[:limit])

        for name, (pattern, unit) in _COUNTS.items():
            if count := pattern.search(text):
                raw = current[count.start() : count.end()]
                clean = int(count[1]) if count[1] else 1 if count.groupdict().get("one") else 2
                slots.append(Slot(name=name, raw=raw, clean=clean, unit=unit, confidence=0.84, source="rule"))

        bedroom = _BEDROOMS.search(text)
        if bedroom:
            raw = current[bedroom.start() : bedroom.end()]
            count = int(bedroom["count"] or 2)
            clean = {"min": count, "max": None} if any(bedroom[k] for k in ("least", "plus", "more")) else count
            slots.append(Slot(name="bedrooms", raw=raw, clean=clean, confidence=0.90, source="rule"))

        outdoor = _OUTDOOR.search(text)
        if outdoor:
            raw = current[outdoor.start() : outdoor.end()]
            slots.append(Slot(
                name="outdoor_area_m2", raw=raw, clean=int(outdoor[1]), unit="m2", confidence=0.84, source="rule",
            ))
            # Hidden from the search for the unit's own size, with positions kept
            text = f"{text[: outdoor.start()]}{'|' * len(outdoor[0])}{text[outdoor.end() :]}"

        area = _AREA.search(text)
        # "5m" is a price and "150m" is an area
        if area and int(area[2]) > LARGEST_M_AS_MILLION:
            low, high = area[1], int(area[2])
            clean = {"min": int(low), "max": high} if low and int(low) < high else high
            raw = current[area.start() : area.end()]
            slots.append(Slot(name="area_m2", raw=raw, clean=clean, unit="m2", confidence=0.90, source="rule"))

        if delivery := _DELIVERY.search(text):
            raw = current[delivery.start() : delivery.end()]
            if found := check_delivery(raw, delivery["year"] or IMMEDIATE, timestamp):
                clean, kind, _ = found
                slots.append(Slot(
                    name="delivery_date", raw=raw, clean=clean, extraction_kind=kind,
                    reason="relative_date" if kind == "calculated" else None, confidence=0.84, source="rule",
                ))

        if meeting := _MEETING.search(text):
            # The words only: turning "tomorrow at 5" into a date is not done yet
            raw = current[meeting.start() : meeting.end()]
            slots.append(Slot(name="meeting_datetime", raw=raw, clean=raw, confidence=0.70, source="rule"))

        taken = [match.span() for match in (bedroom, area, meeting) if match]
        slots.extend(self._amounts(current, text, taken))
        return SlotResult(slots)

    @staticmethod
    def _short(name: str, text: str, amount: Amount, between: str | None, label: re.Match[str] | None) -> tuple[Value, int] | None:
        """The full amount behind "مقدم 2" or "400 بس مقدم". Only next to a word about money."""
        if amount.has_unit and not is_split(name, text, amount):
            return None
        if name != "price_per_m2":
            if label is None:
                return None
            gap = between if between is not None else text[amount.end : label.start()]
            if len(gap) > _LONGEST_GAP or _OTHER_NUMBER.search(gap):
                return None
        short = shorthand_at(name, text, amount.start)
        return short if short and not _NOT_MONEY.match(text, short[1]) else None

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
            if amount.start < previous_end:
                continue  # the second half of "5 700"
            before = text[previous_end : amount.start]
            is_last = index + 1 == len(amounts)
            percent = re.match(r"\s*[%٪]", text[amount.end :])
            # The closest label before the amount. With none, one after it: "2 مليون مقدم", "400 مقدم وقسط 50".
            # A single label between two amounts belongs to the nearer one, and to the second in "9 million down payment 2 million"
            labels = list(_AMOUNT_LABELS.finditer(before))
            after = list(_AMOUNT_LABELS.finditer(text, amount.end, len(text) if is_last else amounts[index + 1].start))
            label = labels[-1] if labels else after[0] if after and (
                is_last or len(after) > 1
                or after[0].start() - amount.end < amounts[index + 1].start - after[0].end()
            ) else None
            name = label.lastgroup if label else "total_price"
            if label is None and not percent and written_period(text[amount.end : amount.end + _LONGEST_GAP]):
                name = "monthly_installment"  # "90 ألف ربع سنوي"
            if _PER_METER.match(text, amount.end) or _METER_PRICE.search(before):
                name = "price_per_m2"
            value, end, confidence, why = amount.value, amount.end, 0.84, {}
            if percent:
                if name != "down_payment":
                    previous_end = end
                    continue
                end += percent.end()
            elif currency == "EGP" and (short := self._short(name, text, amount, before[labels[-1].end() :] if labels else None, label)):
                value, end = short
                confidence, why = 0.70, {"extraction_kind": "inferred", "reason": "shorthand"}
            elif not amount.has_unit and (amount.highest < _SMALLEST_BARE_AMOUNT or is_too_small(name, value)):
                previous_end = end
                continue
            previous_end = max(end, label.end()) if label and not labels else end
            raw = current[amount.start : end]
            unit = "%" if percent else currency
            period = written_period(current) if name == "monthly_installment" else None
            slots.append(Slot(
                name=name, raw=raw, clean=value, unit=unit, period=period, confidence=confidence, source="rule", **why,
            ))
        if written:
            code, start, end = written
            slots.append(Slot(name="currency", raw=current[start:end], clean=code, confidence=0.94, source="rule"))
        return slots
