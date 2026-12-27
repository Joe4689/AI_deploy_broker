"""What the calls to paid models cost, for the developer.

    python -m app.costs                                  # the last 30 days, day by day
    python -m app.costs --days 1                         # today
    python -m app.costs --by month --days 365
    python -m app.costs --from 2026-12-01 --to 2026-12-15

M1 adds one line per paid call to costs.jsonl: the time, the model, and the cost and tokens that OpenRouter reported.
It never holds a message or the key. Days follow this computer's clock.
"""
from __future__ import annotations

import argparse
import json
import logging
import os
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from threading import Lock

DEFAULT_FILE = Path(__file__).resolve().parents[1] / "costs.jsonl"

TOKENS = ("tokens_in", "tokens_cached", "tokens_out")

logger = logging.getLogger("m1.costs")
_lock = Lock()


def cost_file() -> Path:
    return Path(os.environ.get("M1_COST_FILE") or DEFAULT_FILE)


def record(model: str, cost: float | None, tokens: dict[str, int] | None = None) -> None:
    """Adds one paid call. A file that cannot be written never stops a message from being read."""
    call = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "model": model, "cost_usd": cost, **(tokens or {})}
    try:
        with _lock, cost_file().open("a", encoding="utf-8") as file:
            file.write(json.dumps(call) + "\n")
    except OSError as error:
        logger.warning("cost not saved model=%s cost=%s reason=%s", model, cost, type(error).__name__)


def _start_of(day: date, by: str) -> date:
    if by == "month":
        return day.replace(day=1)
    if by == "week":
        return day - timedelta(days=(day.weekday() + 1) % 7)  # from Sunday
    return day


def report(first: date, last: date, by: str = "day") -> str:
    """A table with one row per day, week or month that has paid calls, and one column per model."""
    costs: dict[date, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    calls: dict[date, int] = defaultdict(int)
    tokens: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    unknown = damaged = 0
    path = cost_file()
    for line in path.read_text(encoding="utf-8").splitlines() if path.exists() else []:
        try:
            call = json.loads(line)
            day = datetime.fromisoformat(call["at"]).astimezone().date()
            model, cost = str(call["model"]).split("/")[-1], call["cost_usd"]
            amount = 0.0 if cost is None else float(cost)
        except (ValueError, KeyError, TypeError):
            damaged += 1
            continue
        if first <= day <= last:
            start = _start_of(day, by)
            costs[start][model] += amount
            calls[start] += 1
            unknown += cost is None
            for name in TOKENS:
                if isinstance(call.get(name), int):
                    tokens[model][name] += call[name]

    title = f"AI costs from {first} to {last}"
    notes = []
    if unknown:
        notes.append(f"Calls that did not report a cost, such as a timeout: {unknown}. They are not in the total.")
    if damaged:
        notes.append(f"Lines that could not be read in {path.name}: {damaged}.")
    if not calls:
        return "\n".join([title, "", "No paid calls.", *notes])

    models = sorted({model for row in costs.values() for model in row})
    rows = [[by.capitalize(), *models, "Total", "Calls"]]
    for start in sorted(costs):
        amounts = [costs[start][model] for model in models]
        label = f"{start:%Y-%m}" if by == "month" else str(start)
        rows.append([label, *(f"${amount:.5f}" for amount in (*amounts, sum(amounts))), str(calls[start])])
    totals = [sum(row[model] for row in costs.values()) for model in models]
    rows.append(["Total", *(f"${amount:.5f}" for amount in (*totals, sum(totals))), str(sum(calls.values()))])
    table = _align(rows)
    line = "-" * len(table[0])
    if tokens:
        # Cached tokens are part of the ones sent, at a lower price
        used = [[model, *(f"{tokens[model][name]:,}" for name in TOKENS)] for model in sorted(tokens)]
        notes = [*_align([["Tokens", "Sent", "Of them cached", "Received"], *used]), *([""] if notes else []), *notes]
    return "\n".join([title, "", table[0], line, *table[1:-1], line, table[-1], *([""] if notes else []), *notes])


def _align(rows: list[list[str]]) -> list[str]:
    widths = [max(len(row[column]) for row in rows) for column in range(len(rows[0]))]
    return ["  ".join([row[0].ljust(widths[0]), *(cell.rjust(width) for cell, width in zip(row[1:], widths[1:]))])
            for row in rows]


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--days", type=int, help="this many days up to the last one (default: 30)")
    parser.add_argument("--from", dest="first", type=date.fromisoformat, metavar="YYYY-MM-DD", help="first day")
    parser.add_argument("--to", dest="last", type=date.fromisoformat, metavar="YYYY-MM-DD", help="last day (default: today)")
    parser.add_argument("--by", choices=["day", "week", "month"], default="day", help="one row per day, week or month")
    options = parser.parse_args(arguments)
    if options.first and options.days is not None:
        parser.error("use --from or --days, not both")
    if options.days is not None and not 1 <= options.days <= 36500:
        parser.error("--days must be between 1 and 36500")
    last = options.last or date.today()
    first = options.first or last - timedelta(days=(options.days or 30) - 1)
    if first > last:
        parser.error("--from must not be after --to")
    print(report(first, last, options.by))


if __name__ == "__main__":
    main()
