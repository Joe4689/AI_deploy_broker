"""Words the rules know, and the one value each stands for. Anything else is left to the model."""
from __future__ import annotations

import re
from typing import Any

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
# "البحري" is north-facing, and "البحر" inside it is the sea
FEATURES = {
    "جنينة": "garden", "حديقة": "garden", "garden": "garden",
    "بسين": "pool", "بيسين": "pool", "حمام سباحة": "pool", "pool": "pool",
    "روف": "roof", "roof": "roof",
    "تراس": "terrace", "تيراس": "terrace", "بلكونة": "terrace", "terrace": "terrace", "balcony": "terrace",
    "شايف البحر": "sea_view", "شايفة البحر": "sea_view", "على البحر": "sea_view", "sea view": "sea_view",
    "فيو مفتوح": "open_view", "open view": "open_view",
    "واجهة": "street_front", "شارع رئيسي": "street_front", "الشارع الرئيسي": "street_front",
    "main street": "street_front",
    "بحري": "north_facing", "البحري": "north_facing", "على البحري": "north_facing", "north facing": "north_facing",
    "جراج": "parking", "garage": "parking", "parking": "parking",
    "أسانسير": "elevator", "elevator": "elevator",
}
FLOORS: dict[str, str | int] = {
    "أرضي": "ground", "ground": "ground", "متكرر": "typical", "typical": "typical",
    "آخر دور": "last", "الدور الأخير": "last", "last floor": "last", "top floor": "last",
    "الدور الأول": 1, "دور أول": 1, "first floor": 1, "1st": 1,
    "الدور التاني": 2, "دور تاني": 2, "second floor": 2, "2nd": 2,
    "الدور التالت": 3, "دور تالت": 3, "third floor": 3, "3rd": 3,
    "الدور الرابع": 4, "دور رابع": 4, "fourth floor": 4, "4th": 4,
    "الدور الخامس": 5, "دور خامس": 5, "fifth floor": 5, "5th": 5,
}
PURPOSES = {
    "أسكن": "live", "للسكن": "live", "نسكن": "live", "to live in": "live",
    "أأجرها": "rent_out", "أأجره": "rent_out", "هأجرها": "rent_out", "rent it out": "rent_out",
    "للاستثمار": "invest", "أستثمر": "invest", "as an investment": "invest", "to invest": "invest",
    "هفتح": "business", "لشركتي": "business", "for my business": "business",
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


def lookup(words: dict[str, Any], text: str) -> tuple[Any, int, int] | None:
    """The value and position of the longest known word in a text, or None. "فيلا مستقلة" wins over "فيلا"."""
    folded = fold(text)
    best: tuple[Any, int, int] | None = None
    for word, value in words.items():
        needle = re.escape(fold(word))
        found = re.search(rf"(?<![a-z]){needle}s?(?![a-z])" if word.isascii() else needle, folded)
        if found and (best is None or found.end() - found.start() > best[2] - best[1]):
            best = value, found.start(), found.end()
    return best


def lookup_all(words: dict[str, Any], text: str) -> list[tuple[Any, int, int]]:
    """Every known word in a text, in order. A word inside a longer one does not count."""
    found = []
    while match := lookup(words, text):
        value, start, end = match
        if value not in [known for known, _, _ in found]:
            found.append(match)
        text = f"{text[:start]}{'|' * (end - start)}{text[end:]}"
    return sorted(found, key=lambda item: item[1])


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
