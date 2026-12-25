"""Cleaning, Arabizi detection and redaction. Everything here runs before any model sees the text."""
from __future__ import annotations

import re
import unicodedata

NORMALIZER_VERSION = "normalizer-2.0.0"

# Digits, and the Arabic decimal and thousands separators
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹٫٬", "01234567890123456789.,")
_ALEF_AND_YEH = str.maketrans("أإآٱى", "ااااي")


def normalize_text(text: str) -> tuple[str, dict[str, bool]]:
    value = unicodedata.normalize("NFKC", text)
    value = value.replace("ـ", "")
    value = re.sub(r"[\u064B-\u065F\u0670]", "", value)
    # Invisible marks: phones pasted from WhatsApp carry direction marks that would hide them from redaction
    value = "".join(char for char in value if unicodedata.category(char) != "Cf")
    value = value.translate(_DIGITS)
    # Digits are excluded: "2000000" is a number, not a stretched word
    collapsed = re.sub(r"([^\d])\1{2,}", lambda m: (m.group(1) * 2 if m.group(1).isascii() else m.group(1)), value)
    flags = {"voice_transcript": False, "stretch_collapsed": collapsed != value}
    value = re.sub(r"[\U00010000-\U0010ffff]", " ", collapsed)
    value = re.sub(r"\s+", " ", value).strip()
    flags["arabizi"] = is_arabizi(value)
    return value, flags


def fold(text: str) -> str:
    """Lowercase and unify alef and yeh, for matching only. Keeps the length, so positions still line up."""
    return "".join(low if len(low := char.lower()) == 1 else char for char in text).translate(_ALEF_AND_YEH)


# --- Arabizi: Egyptian Arabic in Latin letters -------------------------------------------------

# 2, 3, 5, 6, 7, 8 and 9 stand for Arabic letters inside a word: 3ayez, sha2a, tagamo3, 7agz.
# Two digits in a row or fewer than two letters is a code (WEV36B01, 2O5), not a word.
_LETTER_DIGIT = re.compile(r"(?!.*\d\d)(?=.*[a-z].*[a-z])(?:[a-z]+[2356789]|[23578][a-z])[a-z\d]*")
# English that also mixes letters and digits: 3br, 2nd, 150sqm, 5pm, 500k, 3bedrooms, q4, b2b, m2
_ENGLISH_LETTER_DIGIT = re.compile(
    r"\d+(?:st|nd|rd|th|[ap]m|k|m|mn|bn|b|br|bd|bed|bhk|beds?|bedrooms?|baths?|bathrooms?|rooms?|floors?|units?|"
    r"mil|million|thousand|egp|le|usd|aed|sar|sqm|sq|m2|mt|meters?|metres?|min|mins|hrs?|hours?|days?|weeks?|"
    r"months?|mo|years?|yrs?|y|x|d|h|km)"
    r"|(?:q|h|m|b|v|g|r|t|a|c|d|p|block|phase|zone|building|villa|type|unit|floor|sqm|egp|usd|le|dp|o|no|room|bldg|mp)\d+"
    r"|\d+x\d+|b2b|b2c|o2"
)
_ARABIZI_WORDS = frozenset(
    "ana enta enty ento howa heya homa ayez ayza awez msh mesh mosh mafesh mafish keda kda "
    "bas kman kaman leh leeh eh eih emta fein feen fen bkam bekam kam aywa aiwa tab tayeb tyb tamam tmam "
    "shukran shokran salam ahlan ezayak ezayek habibi basha ya law lw momken mumkin mumken elly illi elli "
    "hya howwa ento shof ashoof ashof abl qabl gowa barra dah dih fih feh fi "
    "shaqa shoqa shqa gneh geneh gneih alf malyon melyon mlyoon meqadam moqadam moqaddam taqseet taqset kist aqsat "
    "metr estelam ostaz bokra bukra bokrah inshallah insha isa rabena wallahi walahi yaret yareit "
    "khalas suwar sowar ghoraf ghorfa shahr shahri shahry qest ely mestany mstny feeha awi awy reet donia khales "
    "kalemny kalmny men mn el w wel bel fel lel ".split()
)
# Also ordinary English words, names or typos, so they never count alone
_WEAK_WORDS = frozenset("la fi men el w ya eh kam tab bas isa fen kist abl fel bel wel lel".split())


def is_arabizi(text: str) -> bool:
    lower = text.lower()
    words = re.findall(r"(?<![a-z\d<])[a-z\d]*[a-z][a-z\d]*(?![a-z\d>])", re.sub(r"https?://\S+|\S+@\S+", " ", lower))
    if not words:
        return False
    # A mostly Arabic-script message with one Latin word is read normally
    arabic_letters = len(re.findall(r"[\u0621-\u064A]", text))
    if arabic_letters > sum(len(word) for word in words):
        return False
    if any(_LETTER_DIGIT.fullmatch(word) and not _ENGLISH_LETTER_DIGIT.fullmatch(word) for word in words):
        return True
    known = [word for word in words if word in _ARABIZI_WORDS]
    strong = [word for word in known if word not in _WEAK_WORDS]
    return bool(strong) and (len(known) >= 2 or len(known) * 2 >= len(words))


# --- Redaction ---------------------------------------------------------------------------------

# Normalizing shortens "www" to "ww"
_LINK = re.compile(r"(?:https?://|\bww+\.)\S+", re.I)
_EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")
_NATIONAL_ID = re.compile(r"(?<!\d)\d{14}(?!\d)")
_PHONE = re.compile(
    r"(?<![\d.,])(?:"
    r"(?:(?:\+|00)?20[\s-]?|0)?1[0125](?:[\s-]?\d){8}"  # Egyptian mobile, with or without its prefix
    r"|(?:\+|00)[1-9](?:[\s().-]?\d){7,13}"  # any other country
    r"|0[2-9]\d?[\s-]?\d{7,8}"  # Egyptian landline
    r")(?!\d)"
)


def redact(text: str, terms: list[str] | None = None) -> str:
    """Replace links, emails, ID numbers, phones and the given names. Expects normalized text."""
    text = _LINK.sub("<LINK>", text)
    text = _EMAIL.sub("<EMAIL>", text)
    text = _NATIONAL_ID.sub("<ID>", text)
    text = _PHONE.sub("<PHONE>", text)
    # Longest first, so a full name goes before the first name inside it
    for term in sorted(terms or [], key=len, reverse=True):
        needle = fold(normalize_text(term)[0])
        if len(needle) < 2:
            continue
        # One attached Arabic letter is allowed before the name: "لأحمد", "وأحمد"
        pattern = re.compile(rf"(?<![^\W_])([وفبلك]?){re.escape(needle)}(?![^\W_])")
        for match in reversed(list(pattern.finditer(fold(text)))):
            text = text[: match.end(1)] + "<NAME>" + text[match.end() :]
    return text
