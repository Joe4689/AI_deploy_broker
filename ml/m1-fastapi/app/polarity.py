"""Tells whether a detail is refused or feared, so that "مش عايز جنينة" never becomes a wish for a garden."""
from __future__ import annotations

import re
from typing import Literal

from .text import fold

Polarity = Literal["refused", "doubted"]

_REFUSE = (
    r"(?:مش|مو)\s*(?:عايز\w*|عاوز\w*|حابب\w*|حاب\w*|محتاج\w*|هينفع|بحب)|ما\s*بحبش|مبحبش|بلاش|من غير|مينفعش|"
    r"(?:do not|don't|dont|doesn't|didn't)\s+(?:want|need|like)|not (?:interested|looking)"
)
_DOUBT = r"خايف\w*|خوف|قلقان\w*|متردد\w*|مش\s*متاكد\w*|afraid|scared|worried|hesitant|not sure"
_WANT = r"عايز\w*|عاوز\w*|محتاج\w*|بدور|يناسبني|\bwant\b|\bneed\b|\blooking for\b|\bprefer\b|بفضل"
# Another clause begins, or a limit that is not a refusal: "مش عايز اقل من 3 غرف", "مش عايز غير التجمع"
_BREAK = re.compile(
    rf"[،؛,.;!?؟\n]|\b(?:لكن|بس|but|just|only|غير|الا|اقل|اكتر|اكثر|less|more|under|over)\b|{_WANT}"
)
_BEFORE = re.compile(rf"(?P<refused>{_REFUSE})|(?P<doubted>{_DOUBT})")
_NEXT_TO = re.compile(r"(?:^|[^\w])(?:مش|not|no|without|بلاش|غير)\s+(?:في\s+|in\s+|the\s+|ال)?$")
_NOTHING_BUT = re.compile(r"(?:مش|ما)\s[^،؛,.;!?؟\n]*(?:غير|الا)\s+(?:في\s+)?(?:ال)?$")
# "ده مش في أكتوبر" describes a unit, and "مش واجهة؟" asks. Neither says what the client wants
_ABOUT_A_UNIT = re.compile(r"(?:^|[^\w])(?:ده|دي|دا|هو|هي|انها|انه|it is|it's|this is|that is)\s+(?:مش|not)\s[^،,.\n]*$")
_AFTER = re.compile(
    r"\s*(?:(?:دي|ده|دا)\s+)?(?:(?:مش|مو)\s*(?:مناسب\w*|عايز\w*|عاوز\w*|هينفع\w*|عاجب\w*)|(?:ما\s*|م)(?:ينفع|يناسب|تنفع|تناسب)ني?ش|"
    r"(?:is not|isn't|doesn't|does not) (?:suit|work|good)|لا(?!\w)|لأ(?!\w))"
)


def polarity(text: str, start: int, end: int) -> Polarity | None:
    """How the client speaks about the words from `start` to `end`. None means nothing negative is said."""
    folded = fold(text)
    before = folded[:start]
    if _NOTHING_BUT.search(before):
        return None
    if _NEXT_TO.search(before) and (_ABOUT_A_UNIT.search(before) or re.match(r"\s*[?؟]", folded[end:])):
        return "doubted"
    if _NEXT_TO.search(before) or _AFTER.match(folded, end):
        return "refused"
    found = None
    for found in _BEFORE.finditer(before):
        pass
    if found and not _BREAK.search(before, found.end()):
        return "refused" if found["refused"] else "doubted"
    # The quoted words can hold the fear themselves: "خايف من الاستثمار"
    return "doubted" if re.search(_DOUBT, folded[start:end]) else None
