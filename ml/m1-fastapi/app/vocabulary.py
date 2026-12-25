"""Words the rules know, and the one value each stands for. Anything else is left to the model."""
from __future__ import annotations

import re

from .text import fold

PROPERTY_TYPES = {
    "شقة": "apartment", "شقق": "apartment", "apartment": "apartment", "flat": "apartment",
    "استوديو": "studio", "ستوديو": "studio", "studio": "studio",
    "دوبلكس": "duplex", "duplex": "duplex",
    "بنتهاوس": "penthouse", "penthouse": "penthouse",
    "فيلا مستقلة": "standalone_villa", "standalone villa": "standalone_villa",
    "توين هاوس": "twin_house", "twin house": "twin_house", "twinhouse": "twin_house",
    "تاون هاوس": "townhouse", "townhouse": "townhouse", "town house": "townhouse",
    "فيلا": "villa", "villa": "villa",
    "شاليه": "chalet", "chalet": "chalet",
    "عيادة": "clinic", "clinic": "clinic",
    # Not "مكتب" and "محل": "هاجي المكتب" is a meeting, not an office to buy
    "مكتب اداري": "office", "office space": "office", "محل تجاري": "retail", "retail": "retail",
}
FINISHING = {
    "على الطوب": "plastered", "على المحارة": "plastered", "متمحرة": "plastered", "core and shell": "plastered",
    "نص تشطيب": "semi_finished", "نصف تشطيب": "semi_finished", "semi finished": "semi_finished",
    "semi-finished": "semi_finished",
    "متشطبة": "fully_finished", "متشطب": "fully_finished", "تشطيب كامل": "fully_finished",
    "fully finished": "fully_finished",
    "مفروشة": "furnished", "مفروش": "furnished", "furnished": "furnished",
}
PAYMENT_TYPES = {
    "كاش": "cash", "نقد": "cash", "cash": "cash",
    "تمويل": "mortgage", "mortgage": "mortgage",
    "تقسيط": "installments", "installment": "installments",
    "ريسيل": "resale", "resale": "resale",
}
# The backend turns these codes into the area names of a lead (suggestions.mapper.ts)
LOCATIONS = {
    "التجمع": "loc_tagamoa", "tagamoa": "loc_tagamoa", "fifth settlement": "loc_tagamoa",
    "القاهرة الجديدة": "loc_new_cairo", "new cairo": "loc_new_cairo",
    "زايد": "loc_sheikh_zayed", "الشيخ زايد": "loc_sheikh_zayed", "zayed": "loc_sheikh_zayed",
    "sheikh zayed": "loc_sheikh_zayed",
}
PROJECTS = {
    "hyde park": "Hyde Park", "هايد بارك": "Hyde Park", "sodic": "SODIC", "سوديك": "SODIC",
    "mountain view": "Mountain View", "ماونتن فيو": "Mountain View", "palm hills": "Palm Hills",
    "بالم هيلز": "Palm Hills", "madinaty": "Madinaty", "مدينتي": "Madinaty", "o west": "O West",
}
_CURRENCIES = {
    "EGP": r"egp|\ble\b|جنيه", "USD": r"usd|\$|dollars?|دولار", "AED": r"\baed\b|dirhams?|درهم",
    "SAR": r"\bsar\b|riyals?|ريال",
}
CURRENCIES = tuple(_CURRENCIES)


def lookup(words: dict[str, str], text: str) -> tuple[str, int, int] | None:
    """The value and position of the longest known word in a text, or None. "فيلا مستقلة" wins over "فيلا"."""
    folded = fold(text)
    best: tuple[str, int, int] | None = None
    for word, value in words.items():
        needle = re.escape(fold(word))
        found = re.search(rf"(?<![a-z]){needle}s?(?![a-z])" if word.isascii() else needle, folded)
        if found and (best is None or found.end() - found.start() > best[2] - best[1]):
            best = value, found.start(), found.end()
    return best


def written_currency(text: str) -> tuple[str, int, int] | None:
    """The first currency written in a text, with its position."""
    folded = fold(text)
    found = [(match.start(), code, match) for code, pattern in _CURRENCIES.items() if (match := re.search(pattern, folded))]
    if not found:
        return None
    _, code, match = min(found, key=lambda item: item[0])
    return code, match.start(), match.end()


# In this order because "نص سنوي" and "ربع سنوي" also hold "سنوي"
_PERIODS = {
    "semi_annual": r"نصف? سنوي|كل\s*(?:6|ست)\s*(?:شهور|اشهر)|semi[- ]?annual|every\s*(?:6|six) months",
    "quarterly": r"ربع سنوي|كل\s*(?:3|تلات|ثلاث)\s*(?:شهور|اشهر)|quarter|every\s*(?:3|three) months",
    "monthly": r"شهري|في الشهر|كل شهر|monthly|(?:per|a|every) month",
    "yearly": r"سنوي|في السنه|في السنة|كل سنه|كل سنة|yearly|annual|(?:per|a|every) year",
}


def written_period(text: str) -> str | None:
    """How often an installment is paid, when a text says it."""
    folded = fold(text)
    return next((period for period, pattern in _PERIODS.items() if re.search(pattern, folded)), None)


def without_period(text: str) -> str:
    """The text without its period, so that "250 ألف كل 3 شهور" holds one amount and not two."""
    folded = fold(text)
    for pattern in _PERIODS.values():
        if match := re.search(pattern, folded):
            return f"{text[: match.start()]} {text[match.end() :]}"
    return text
