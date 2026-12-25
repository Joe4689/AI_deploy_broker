"""Reads amounts of money by rule: "2 مليون", "مليون ونص", "500k", "من 3 ل 5 مليون".

Works on normalized text (see text.py). The same rules check the amounts a hosted model returns.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

# An amount, or a range as {"min": ..., "max": ...}
Value = int | float | dict[str, int | float]

_NUMBER = r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?"
_MILLION = r"مليون|ملايين|million|mln|mn|m"
_THOUSAND = r"[أا]لف|[آا]لاف|thousand|k"
_UNIT = rf"(?:{_MILLION}|{_THOUSAND})(?![^\W\d_])"
_FRACTION = r"نص|نصف|ربع"
_AMOUNT = re.compile(
    rf"(?<![\d.,])(?P<number>{_NUMBER})\s*(?P<unit>{_UNIT})?(?P<after>\s*و\s*(?:{_FRACTION})(?!\w))?"
    rf"|(?<!\w)(?P<two>مليونين|[أا]لفين)(?P<two_after>\s*و\s*(?:{_FRACTION})(?!\w))?(?!\w)"
    rf"|(?<!\w)(?P<part>{_FRACTION})\s+(?P<part_unit>مليون)(?!\w)"
    rf"|(?<!\w)(?P<one>مليون|a million)(?P<one_after>\s*و\s*(?:{_FRACTION})(?!\w))?(?!\w)",
    re.I,
)
_RANGE_JOIN = re.compile(r"\s*(?:-|–|—|to|and|ل|الي|إلى|الى|لحد|و)\s*", re.I)
_RANGE_START = re.compile(r"(?:من|بين|ما بين|from|between)\s*$", re.I)
_PLUS_THOUSANDS = re.compile(r"\s*و\s*")
_AREA_UNIT = re.compile(r"\s*(?:متر|م(?!\w)|m2|sqm|sq\.?\s?m|met(?:er|re)s?)", re.I)
# Meters and millions share the letter m: no flat is under 30 m2, and no price here is over 30 million "m"
LARGEST_M_AS_MILLION = 30


@dataclass(frozen=True)
class Amount:
    value: Value
    start: int
    end: int
    has_unit: bool

    @property
    def highest(self) -> float:
        return self.value["max"] if isinstance(self.value, dict) else self.value


def _fraction(text: str | None) -> float:
    if not text:
        return 0
    return 0.25 if "ربع" in text else 0.5


def _multiplier(unit: str | None) -> int:
    if not unit:
        return 1
    return 1_000_000 if re.fullmatch(_MILLION, unit, re.I) else 1_000


def _whole(value: float) -> int | float:
    value = round(value, 4)
    return int(value) if float(value).is_integer() else value


def _read(match: re.Match[str]) -> Amount | None:
    group = match.groupdict()
    if group["number"]:
        number = float(group["number"].replace(",", ""))
        unit = group["unit"]
        if unit and unit.lower() == "m" and number > LARGEST_M_AS_MILLION:
            return None  # an area: 150m
        # "و نص" only adds to a unit: "2 مليون ونص", never "3 ونص"
        extra = _fraction(group["after"]) if unit else 0
        end = match.end() if unit else match.end("number")
        return Amount(_whole((number + extra) * _multiplier(unit)), match.start(), end, bool(unit))
    if group["two"]:
        size = 1_000_000 if group["two"].startswith("مليون") else 1_000
        return Amount(_whole((2 + _fraction(group["two_after"])) * size), match.start(), match.end(), True)
    if group["part"]:
        return Amount(_whole(_fraction(group["part"]) * 1_000_000), match.start(), match.end(), True)
    return Amount(_whole((1 + _fraction(group["one_after"])) * 1_000_000), match.start(), match.end(), True)


def find_amounts(text: str) -> list[Amount]:
    """Every number that can be an amount, in order. Areas are left out. The caller decides what each one is."""
    single: list[Amount] = []
    for match in _AMOUNT.finditer(text):
        amount = _read(match)
        if amount and (amount.has_unit or not _AREA_UNIT.match(text, amount.end)):
            single.append(amount)

    found: list[Amount] = []
    for amount in single:
        previous = found[-1] if found else None
        between = text[previous.end : amount.start] if previous else ""
        if previous and not isinstance(previous.value, dict):
            # "2 مليون و 500 الف" is one amount
            if (
                previous.has_unit and amount.has_unit and _PLUS_THOUSANDS.fullmatch(between)
                and previous.value >= 1_000_000 > amount.highest
                and not _RANGE_START.search(text[: previous.start])
            ):
                found[-1] = Amount(_whole(previous.value + amount.highest), previous.start, amount.end, True)
                continue
            opened = _RANGE_START.search(text[: previous.start])
            joined = _RANGE_JOIN.fullmatch(between)
            # "and" / "و" joins a range only after "between" / "بين"
            if joined and (opened or between.strip().lower() not in {"و", "and"}):
                low, high = previous.value, amount.highest
                if amount.has_unit and not previous.has_unit:
                    low = _whole(low * _scale(text[amount.start : amount.end]))
                if low < high:
                    found[-1] = Amount({"min": low, "max": high}, previous.start, amount.end, amount.has_unit)
                    continue
        found.append(amount)
    return found


def _scale(span: str) -> int:
    return 1_000_000 if re.search(rf"(?:{_MILLION})(?![^\W\d_])", span, re.I) else 1_000


def parse_amount(span: str) -> Value | None:
    """The amount a span states, or None when it holds no amount or more than one."""
    amounts = find_amounts(span)
    return amounts[0].value if len(amounts) == 1 else None
