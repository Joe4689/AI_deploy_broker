"""Checks when the client wants to receive the unit."""
from __future__ import annotations

import re
from datetime import datetime

from .text import fold

IMMEDIATE, NEAR = "immediate", "near"
_NOW = re.compile(r"فوري|حالا|دلوقتي|جاهز|علي طول|immediate|ready|right away|\bnow\b|asap")
# "استلام؟" asks when, so it says nothing about now
_ONLY_THE_WORD = re.compile(
    r"\W*(?:و|ال)*(?:استلام\w*|تسليم\w*|delivery|handover)\W*(?:امتي|ايه|كام|when|date|\s)*\W*"
)
_DATE = re.compile(r"20\d\d(?:-(?:0[1-9]|1[0-2])(?:-\d\d)?)?")
_LENGTH = re.compile(
    r"(?:(\d{1,2})\s*(?P<plural>سنين|سنوات|سنه|سنة|years?|شهور|اشهر|شهر|months?))"
    r"|(?P<dual>سنتين|شهرين)|(?P<one>(?<!\w)(?:سنه|سنة|شهر|a year|a month)(?!\w))"
)


def after_a_while(span: str, message_time: str | None) -> str | None:
    """The year or month that "بعد سنتين" or "6 شهور" ends in, counted from the message."""
    length = _LENGTH.search(fold(span))
    if not length or not message_time:
        return None
    try:
        start = datetime.fromisoformat(message_time.replace("Z", "+00:00"))
    except ValueError:
        return None
    count = int(length[1]) if length[1] else 2 if length["dual"] else 1
    if re.search(r"سن|year", length[0]):
        return str(start.year + count)
    months = start.month - 1 + count
    return f"{start.year + months // 12}-{months % 12 + 1:02d}"


def check_delivery(span: str, value: str, message_time: str | None) -> tuple[str, str, bool] | None:
    """The value, how it was found and whether a rule confirms it. None when the client says no time at all."""
    folded = fold(span)
    value = value.lower()
    if worked_out := after_a_while(span, message_time):
        return worked_out, "calculated", True
    if value in (IMMEDIATE, NEAR):
        if _NOW.search(folded):
            return IMMEDIATE, "explicit", True
        return None if _ONLY_THE_WORD.fullmatch(folded) else (NEAR, "inferred", False)
    if not _DATE.fullmatch(value):
        return None
    return (value, "explicit", True) if value in span else (value, "calculated", False)
