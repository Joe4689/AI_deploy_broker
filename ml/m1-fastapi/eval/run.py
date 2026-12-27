"""Measures the chosen providers on invented messages with known answers.

    python -m eval.run                 # the providers in the environment or .env settings
    python -m eval.run --out report.md

With hosted providers this calls OpenRouter and costs money, so it is run by hand and never in CI.
It stops at --max-cost. The messages are invented: no real client text is used.
"""
from __future__ import annotations

import argparse
import json
import logging
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from app.analysis import analyze_message
from app.providers import ProviderTimeout, ProviderUnavailable
from app.schemas import INTENTS, AnalyzeRequest
from app.settings import load_providers

MESSAGES = Path(__file__).with_name("messages.jsonl")
# "Tomorrow" in the messages is counted from here: a Friday, noon in Cairo
MESSAGE_TIME = "2026-12-25T12:00:00+02:00"
THRESHOLDS = (0.5, 0.6, 0.7, 0.8, 0.9)
# Counted for a call that reports no cost but may still be charged, such as one that timed out
UNKNOWN_COST = 0.001


class CallLog(logging.Handler):
    """Collects the cost and outcome that app/openrouter.py logs for each call."""

    def __init__(self) -> None:
        super().__init__()
        self.cost, self.outcomes = 0.0, Counter()

    def emit(self, record: logging.LogRecord) -> None:
        _, outcome, _, cost = record.args
        if cost is None and outcome in ("200", "timeout"):
            cost = UNKNOWN_COST
        self.cost += cost or 0
        self.outcomes[outcome] += 1


def rate(part: int, whole: int) -> str:
    return f"{part / whole:.0%}" if whole else "-"


def f1(right: int, extra: int, missed: int) -> float:
    return 2 * right / (2 * right + extra + missed) if right else 0.0


def value_text(slot) -> str:
    value = str(slot.clean)
    if isinstance(slot.clean, dict):
        low, high = slot.clean["min"], slot.clean["max"]
        value = f"{low}+" if high is None else f"{low}-{high}"
    if slot.kind:
        return f"{slot.kind}:{value}"
    return f"{value} {slot.period}" if slot.period else value


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, help="also write the report to this file")
    parser.add_argument("--from-row", type=int, default=0, help="skip the messages before this one, to try only new ones")
    parser.add_argument("--every", type=int, default=1, help="use only every Nth message, for a cheap first look")
    parser.add_argument("--max-cost", type=float, default=0.05, help="stop at about this many dollars")
    options = parser.parse_args()

    calls = CallLog()
    logger = logging.getLogger("m1.openrouter")
    logger.setLevel(logging.INFO)
    logger.addHandler(calls)
    logger.propagate = False

    intent_provider, slot_provider = load_providers()
    rows = [json.loads(line) for line in MESSAGES.read_text(encoding="utf-8").splitlines()][options.from_row :: options.every]

    def read(row):
        if calls.cost >= options.max_cost:
            return None
        started = time.perf_counter()
        request = AnalyzeRequest(text=row["text"], timestamp=MESSAGE_TIME)
        try:
            return analyze_message(request, intent_provider, slot_provider), time.perf_counter() - started
        except (ProviderTimeout, ProviderUnavailable) as error:
            return error, time.perf_counter() - started

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(read, rows))
    skipped = results.count(None)
    rows, results = zip(*((row, result) for row, result in zip(rows, results) if result))

    failed = [result for result, _ in results if isinstance(result, Exception)]
    read_rows = [(row, result) for row, (result, _) in zip(rows, results) if not isinstance(result, Exception)]
    times = sorted(seconds for _, seconds in results)

    tally = {intent: Counter() for intent in INTENTS}
    exact, wrong = 0, []
    slot_tally, slot_names, wrong_slots = Counter(), {}, []
    for row, result in read_rows:
        wanted, got = set(row["intents"]), set(result.intents)
        banned = got & set(row.get("not_intents", []))
        # A row with only "not" answers says nothing about the other intents
        if wanted:
            exact += wanted == got
            for intent in wanted | got:
                kind = "right" if intent in wanted & got else "missed" if intent in wanted else "extra"
                tally[intent][kind] += 1
        for intent in banned if not wanted else ():
            tally[intent]["extra"] += 1
        if banned or (wanted and wanted != got):
            wrong.append((row["text"], row["intents"] or [f"not {i}" for i in row["not_intents"]], result))

        expected = Counter((name, value) for name, value in row.get("slots", []))
        found = Counter((slot.name, value_text(slot)) for slot in result.slots)
        slots_before = slot_tally["missed"] + slot_tally["extra"]
        for name, value in expected:
            names = slot_names.setdefault(name, Counter())
            # "*" accepts any value, and "features:*" any refused feature
            hit = any(n == name and v.startswith(value[:-1]) for n, v in found) if value.endswith("*") else (name, value.rstrip("%")) in found
            names["right" if hit else "missed"] += 1
            slot_tally["right" if hit else "missed"] += 1
        wanted_names = {name for name, _ in expected}
        for name, _ in found:
            if name not in wanted_names:
                slot_names.setdefault(name, Counter())["extra"] += 1
                slot_tally["extra"] += 1
        if slot_tally["missed"] + slot_tally["extra"] > slots_before:
            wrong_slots.append((row["text"], expected, found))

    counted = sum(bool(row["intents"]) for row, _ in read_rows)
    scored = [(row, result) for row, result in read_rows if row["intents"] and result.intent_scores]
    total = sum(tally.values(), Counter())
    active = [i for i in INTENTS if sum(tally[i].values())]
    macro = sum(f1(*(tally[i][k] for k in ("right", "extra", "missed"))) for i in active) / len(active)

    lines = [
        "# M1 quality on invented messages", "",
        f"- Intents: `{intent_provider.version}`. Slots: `{slot_provider.version}`. Date: {time.strftime('%Y-%m-%d')}.",
        f"- {len(rows)} messages, {len(failed)} not read, {skipped} skipped at the cost limit. Failures: {dict(Counter(str(e) or 'timeout' for e in failed))}",
        f"- Exactly the right intents: **{rate(exact, counted)}** ({exact} of {counted})",
        f"- Intent F1: **{f1(total['right'], total['extra'], total['missed']):.2f}** over all, {macro:.2f} averaged per intent",
        f"- Slots found with the right value: **{rate(slot_tally['right'], slot_tally['right'] + slot_tally['missed'])}** "
        f"({slot_tally['right']} of {slot_tally['right'] + slot_tally['missed']}), plus {slot_tally['extra']} not expected",
        f"- Sent to review: {sum(result.abstained for _, result in read_rows)}",
        f"- Time per message: {times[len(times) // 2]:.2f} s typical, {times[int(len(times) * 0.95)]:.2f} s slowest 5%",
        f"- Cost: ${calls.cost:.4f}, or ${calls.cost / len(rows) * 1000:.3f} per 1,000 messages",
        "", "Invented messages are easier than real ones, so expect lower numbers on real chats.",
        "", "| Intent | Right | Missed | Extra | F1 |", "|---|---:|---:|---:|---:|",
        *(f"| `{i}` | {t['right']} | {t['missed']} | {t['extra']} | {f1(t['right'], t['extra'], t['missed']):.2f} |"
          for i, t in tally.items() if sum(t.values())),
        "", "| Slot | Right | Missed | Not expected |", "|---|---:|---:|---:|",
        *(f"| `{n}` | {t['right']} | {t['missed']} | {t['extra']} |" for n, t in sorted(slot_names.items())),
    ]
    if intent_provider.max_intents and scored:
        lines += ["", "| Threshold | F1 with this threshold, before keeping two at most |", "|---:|---:|"]
        for threshold in THRESHOLDS:
            t = Counter()
            for row, result in scored:
                got = {i for i, score in result.intent_scores.items() if score >= threshold}
                if len(got) > 1:
                    got.discard("other")
                wanted = set(row["intents"])
                t += Counter(right=len(wanted & got), extra=len(got - wanted), missed=len(wanted - got))
            lines.append(f"| {threshold} | {f1(t['right'], t['extra'], t['missed']):.3f} |")
    if wrong:
        lines += ["", "## Messages with a wrong intent", "", "| Message | Expected | Read as |", "|---|---|---|"]
        for text, wanted, result in wrong:
            lines.append(f"| {text} | {', '.join(wanted)} | {', '.join(result.intents) or result.abstain_reason} |")
    if wrong_slots:
        lines += ["", "## Messages with a wrong slot", "", "| Message | Expected | Read as |", "|---|---|---|"]
        for text, *sides in wrong_slots:
            lines.append(" | ".join([f"| {text}", *(", ".join(f"{n} {v}" for n, v in side) or "-" for side in sides)]) + " |")
    report = "\n".join(lines) + "\n"
    print(report)
    if options.out:
        options.out.write_text(report, encoding="utf-8")


if __name__ == "__main__":
    main()
