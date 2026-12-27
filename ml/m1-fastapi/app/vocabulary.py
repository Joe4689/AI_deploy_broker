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
    "فيلا مستقلة": "standalone_villa", "فيلا دور واحد": "standalone_villa", "فيلا ستاند الون": "standalone_villa",
    "فيلا استاند الون": "standalone_villa", "ستاند الون": "standalone_villa",
    "ستاندالون": "standalone_villa", "standalone": "standalone_villa", "stand alone": "standalone_villa",
    "standalone villa": "standalone_villa",
    "توين هاوس": "twin_house", "فيلا توين": "twin_house", "توين": "twin_house", "توينز": "twin_house",
    "twin house": "twin_house", "twinhouse": "twin_house", "twin": "twin_house", "twin villa": "twin_house",
    "تاون هاوس": "townhouse", "townhouse": "townhouse", "town house": "townhouse",
    "فيلا": "villa", "فلل": "villa", "villa": "villa",
    "شاليه": "chalet", "chalet": "chalet",
    "عيادة": "clinic", "عيادات": "clinic", "clinic": "clinic",
    # Not "مكتب" and "محل" alone: "هاجي المكتب" is a meeting, not an office to buy
    "مكتب اداري": "office", "مكاتب اداري": "office", "office space": "office",
    "محل تجاري": "retail", "retail": "retail",
    "مطعم": "fnb", "كافيه": "fnb", "restaurant": "fnb", "cafe": "fnb", "f&b": "fnb",
    # Known kinds of property with no value of their own: the client's words are kept
    "صيدلية": "other", "pharmacy": "other", "كشك": "other", "kiosk": "other", "مخزن": "other", "warehouse": "other",
    "قطعة أرض": "other",
}
# Words for a property that do not say its type
GENERIC_PROPERTY = {"وحدة", "وحدات", "عقار", "عقارات", "مشروع", "كمبوند", "حاجة", "بيت", "مكان", "unit", "units",
                    "property", "properties", "home", "place", "project", "compound", "resale", "ريسيل"}
# The broker's own office, not one to buy
BROKER_OFFICE = {"المكتب", "مكتبك", "مكتبكم", "في المكتب", "the office", "your office", "at the office"}
FINISHING = {
    "على الطوب": "plastered", "على المحارة": "plastered", "متمحرة": "plastered", "core and shell": "plastered",
    "من غير تشطيب": "unfinished", "unfinished": "unfinished",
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
    "غرفة مربية": "extra_rooms", "غرفة ناني": "extra_rooms", "غرفة سواق": "extra_rooms", "غرفة خدم": "extra_rooms",
    "nanny": "extra_rooms", "nanny room": "extra_rooms", "driver room": "extra_rooms", "maid room": "extra_rooms",
    "بره كمبوند": "outside_compound", "بره الكمبوند": "outside_compound", "برا كمبوند": "outside_compound", "مش في كمبوند": "outside_compound",
    "outside compound": "outside_compound", "outside a compound": "outside_compound",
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
    "زايد الجديدة": "loc_new_zayed", "الشيخ زايد الجديدة": "loc_new_zayed", "نيو زايد": "loc_new_zayed",
    "new zayed": "loc_new_zayed", "new sheikh zayed": "loc_new_zayed",
    "اكتوبر": "loc_october", "6 اكتوبر": "loc_october", "السادس من اكتوبر": "loc_october", "october": "loc_october",
    "6th of october": "loc_october", "6 october": "loc_october",
    "حدائق اكتوبر": "loc_october_gardens", "حدايق اكتوبر": "loc_october_gardens", "october gardens": "loc_october_gardens",
    "راس الحكمة": "loc_ras_el_hekma", "ras el hekma": "loc_ras_el_hekma", "ras el hikma": "loc_ras_el_hekma",
    "ras elhekma": "loc_ras_el_hekma",
    "الضبعة": "loc_dabaa", "dabaa": "loc_dabaa",
    "سيدي عبد الرحمن": "loc_sidi_abdelrahman", "سيدي عبدالرحمن": "loc_sidi_abdelrahman",
    "sidi abdelrahman": "loc_sidi_abdelrahman", "sidi abdel rahman": "loc_sidi_abdelrahman",
    "الساحل": "loc_north_coast", "north coast": "loc_north_coast", "sahel": "loc_north_coast",
    "العلمين": "loc_new_alamein", "alamein": "loc_new_alamein", "new alamein": "loc_new_alamein",
    "العين السخنة": "loc_ain_sokhna", "السخنة": "loc_ain_sokhna", "sokhna": "loc_ain_sokhna",
    "ain sokhna": "loc_ain_sokhna",
    "الجونة": "loc_el_gouna", "gouna": "loc_el_gouna",
    "العاصمة": "loc_new_capital", "العاصمة الادارية": "loc_new_capital", "new capital": "loc_new_capital",
    "administrative capital": "loc_new_capital", "new administrative capital": "loc_new_capital",
    "مستقبل سيتي": "loc_mostakbal_city", "مدينة المستقبل": "loc_mostakbal_city", "mostakbal": "loc_mostakbal_city",
    "المعادي": "loc_maadi", "maadi": "loc_maadi",
    "مصر الجديدة": "loc_heliopolis", "هليوبوليس": "loc_heliopolis", "heliopolis": "loc_heliopolis",
    "هليوبوليس الجديدة": "loc_new_heliopolis", "new heliopolis": "loc_new_heliopolis",
    "الشروق": "loc_el_shorouk", "shorouk": "loc_el_shorouk",
    "مدينتي": "loc_madinaty", "madinaty": "loc_madinaty",
}
# In "شهر اكتوبر" it is a month
_MONTH = re.compile(r"(?:شهر|استلام|تسليم)\s+اكتوبر|october\s+20\d\d|(?:until|by|since)\s+october")
PROJECTS = {
    "hyde park": "Hyde Park", "هايد بارك": "Hyde Park", "sodic": "SODIC", "سوديك": "SODIC",
    "mountain view": "Mountain View", "ماونتن فيو": "Mountain View", "palm hills": "Palm Hills",
    "بالم هيلز": "Palm Hills",
    "o west": "O West", "owest": "O West", "او ويست": "O West", "mivida": "Mivida", "ميفيدا": "Mivida",
    "eastown": "Eastown", "ايست تاون": "Eastown", "villette": "Villette", "فيليت": "Villette",
    "lake view": "Lake View", "ليك فيو": "Lake View", "cairo festival city": "Cairo Festival City",
    "كايرو فستيفال": "Cairo Festival City", "taj city": "Taj City", "تاج سيتي": "Taj City",
    "fifth square": "Fifth Square", "badya": "Badya", "باديه": "Badya", "grand heights": "Grand Heights",
    "جراند هايتس": "Grand Heights", "allegria": "Allegria", "اليجريا": "Allegria", "westown": "Westown",
    "beverly hills": "Beverly Hills", "بيفرلي هيلز": "Beverly Hills", "bloomfields": "Bloomfields",
    "بلومفيلدز": "Bloomfields", "the med": "The Med", "ذا ميد": "The Med", "fouka bay": "Fouka Bay",
    "فوكا باي": "Fouka Bay", "d-bay": "D-Bay", "d bay": "D-Bay", "دي باي": "D-Bay", "seazen": "Seazen",
    "marassi": "Marassi", "مراسي": "Marassi", "hacienda bay": "Hacienda Bay",
    "هاسيندا باي": "Hacienda Bay", "il monte galala": "Il Monte Galala", "المونت جلالة": "Il Monte Galala",
}
# Where a compound is. Developers with projects in several cities (SODIC, Palm Hills, Mountain View) are left out
LOCATION_OF_PROJECT = {
    **dict.fromkeys(("Hyde Park", "Mivida", "Eastown", "Villette", "Lake View", "Cairo Festival City", "Taj City",
                     "Fifth Square"), "loc_new_cairo"),
    **dict.fromkeys(("O West", "Badya", "Grand Heights"), "loc_october"),
    **dict.fromkeys(("Allegria", "Westown", "Beverly Hills"), "loc_sheikh_zayed"),
    "Bloomfields": "loc_mostakbal_city",
    **dict.fromkeys(("The Med", "Fouka Bay"), "loc_ras_el_hekma"),
    **dict.fromkeys(("D-Bay", "Seazen"), "loc_dabaa"),
    **dict.fromkeys(("Marassi", "Hacienda Bay"), "loc_sidi_abdelrahman"),
    "Il Monte Galala": "loc_ain_sokhna",
}
# Sites and apps that list properties. They are never a project
PORTALS = dict.fromkeys((
    "nawy", "ناوي", "property finder", "propertyfinder", "بروبرتي فايندر", "aqarmap", "عقار ماب", "dubizzle", "دوبيزل",
    "olx", "اوليكس", "bayut", "بيوت",
), True)
_CURRENCIES = {
    "EGP": r"egp|\ble\b|جنيه", "USD": r"usd|\$|dollars?|دولار", "AED": r"\baed\b|dirhams?|درهم",
    "SAR": r"\bsar\b|riyals?|ريال",
}
CURRENCIES = tuple(_CURRENCIES)


def _key(text: str) -> str:
    """For comparing words: "راس الحكمه" and "رأس الحكمة" are one place. Keeps the length."""
    return fold(text).replace("ة", "ه")


def is_any_of(words: set[str], span: str) -> bool:
    """Whether a span is one of these words and nothing more."""
    return re.sub(r"[^\w\s&]", "", _key(span)).strip() in {_key(word) for word in words}


def find_locations(text: str) -> list[tuple[str, int, int]]:
    folded = _MONTH.sub(lambda month: "|" * len(month[0]), fold(text))
    return lookup_all(LOCATIONS, folded)


def lookup(words: dict[str, Any], text: str) -> tuple[Any, int, int] | None:
    """The value and position of the longest known word in a text, or None. "فيلا مستقلة" wins over "فيلا"."""
    folded = _key(text)
    best: tuple[Any, int, int] | None = None
    for word, value in words.items():
        needle = re.escape(_key(word))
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
