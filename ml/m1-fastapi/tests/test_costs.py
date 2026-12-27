import json
from datetime import date, datetime, timezone

import httpx
import pytest

from app import costs
from app.openrouter import OpenRouter
from app.providers import ProviderTimeout, ProviderUnavailable


def call(reply):
    client = OpenRouter("secret-key", transport=httpx.MockTransport(reply))
    return client.post("/decisions", {"model": "typesafe/jev-1.16", "state": "عايز فيلا"})


def saved():
    path = costs.cost_file()
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []


def write(*calls):
    """Each call is (local time, model, cost)."""
    lines = [
        json.dumps({"at": datetime.fromisoformat(at).astimezone(timezone.utc).isoformat(), "model": model, "cost_usd": cost})
        for at, model, cost in calls
    ]
    costs.cost_file().write_text("\n".join(lines) + "\n", encoding="utf-8")


def test_a_paid_call_is_saved_without_its_text_or_the_key():
    call(lambda _: httpx.Response(200, json={"usage": {"cost": 0.00004}}))
    [row] = saved()
    assert (row["model"], row["cost_usd"]) == ("typesafe/jev-1.16", 0.00004)
    assert set(row) == {"at", "model", "cost_usd"}


@pytest.mark.parametrize("usage, expected", [
    ({"prompt_tokens": 4000, "completion_tokens": 90, "prompt_tokens_details": {"cached_tokens": 3800}}, (4000, 3800, 90)),
    ({"input_tokens": 900, "output_tokens": 24}, (900, None, 24)),
    ({"input_tokens": "900", "output_tokens": True, "prompt_tokens_details": 3}, (None, None, None)),
])
def test_tokens_are_saved_under_one_name(usage, expected):
    call(lambda _: httpx.Response(200, json={"usage": {"cost": 0.001, **usage}}))
    [row] = saved()
    assert tuple(row.get(name) for name in costs.TOKENS) == expected


def test_the_report_adds_up_the_tokens():
    costs.record("openai/gpt-6-luna", 0.1, {"tokens_in": 4000, "tokens_cached": 3800, "tokens_out": 90})
    costs.record("openai/gpt-6-luna", 0.1, {"tokens_in": 1000, "tokens_out": 10})
    today = date.today()
    assert costs.report(today, today).splitlines()[-2:] == [
        "Tokens       Sent  Of them cached  Received",
        "gpt-6-luna  5,000           3,800       100",
    ]


@pytest.mark.parametrize("usage", [None, {}, {"cost": None}, {"cost": "0.1"}, {"cost": -1}, {"cost": True}])
def test_a_cost_that_is_not_reported_is_saved_as_unknown(usage):
    call(lambda _: httpx.Response(200, json={"usage": usage}))
    assert [row["cost_usd"] for row in saved()] == [None]


def test_a_timeout_may_have_been_charged():
    def slow(_):
        raise httpx.ReadTimeout("slow")

    with pytest.raises(ProviderTimeout):
        call(slow)
    assert [row["cost_usd"] for row in saved()] == [None]


def test_a_refused_call_costs_nothing():
    with pytest.raises(ProviderUnavailable):
        call(lambda _: httpx.Response(402, json={}))
    assert saved() == []


def test_a_file_that_cannot_be_written_does_not_stop_the_reading(monkeypatch, tmp_path):
    monkeypatch.setenv("M1_COST_FILE", str(tmp_path / "missing" / "costs.jsonl"))
    assert call(lambda _: httpx.Response(200, json={"usage": {"cost": 1}}))


def test_the_report_adds_up_the_chosen_days():
    write(
        ("2026-12-19T23:59:59", "typesafe/jev-1.16", 9),
        ("2026-12-20T00:00:00", "typesafe/jev-1.16", 0.00004),
        ("2026-12-20T09:00:00", "openai/gpt-6-luna", 0.00014),
        ("2026-12-22T23:59:59", "openai/gpt-6-luna", None),
        ("2026-12-23T00:00:00", "openai/gpt-6-luna", 9),
    )
    assert costs.report(date(2026, 12, 20), date(2026, 12, 22)).splitlines() == [
        "AI costs from 2026-12-20 to 2026-12-22",
        "",
        "Day         gpt-6-luna  jev-1.16     Total  Calls",
        "-------------------------------------------------",
        "2026-12-20    $0.00014  $0.00004  $0.00018      2",
        "2026-12-22    $0.00000  $0.00000  $0.00000      1",
        "-------------------------------------------------",
        "Total         $0.00014  $0.00004  $0.00018      3",
        "",
        "Calls that did not report a cost, such as a timeout: 1. They are not in the total.",
    ]


@pytest.mark.parametrize("by, labels", [
    ("week", ["2026-11-29", "2026-12-20"]),  # Sundays
    ("month", ["2026-11", "2026-12"]),
])
def test_the_report_by_week_or_month(by, labels):
    write(*((f"{day}T12:00:00", "typesafe/jev-1.16", 1) for day in ("2026-11-30", "2026-12-20", "2026-12-26")))
    rows = costs.report(date(2026, 11, 1), date(2026, 12, 31), by).splitlines()[4:-2]
    assert [row.split()[0] for row in rows] == labels
    assert [row.split()[-1] for row in rows] == ["1", "2"]


def test_a_damaged_line_is_counted_and_skipped():
    write(("2026-12-20T12:00:00", "typesafe/jev-1.16", 1))
    with costs.cost_file().open("a", encoding="utf-8") as file:
        file.write('{"at": "2026-12\n')
    text = costs.report(date(2026, 12, 1), date(2026, 12, 31))
    assert "$1.00000" in text
    assert text.endswith("Lines that could not be read in costs.jsonl: 1.")


def test_the_command(capsys):
    costs.main([])
    assert "No paid calls." in capsys.readouterr().out
    call(lambda _: httpx.Response(200, json={"usage": {"cost": 0.5}}))
    costs.main(["--days", "1"])
    assert "$0.50000" in capsys.readouterr().out


@pytest.mark.parametrize("arguments", [
    ["--from", "2026-12-20", "--to", "2026-12-19"], ["--from", "2026-12-20", "--days", "3"], ["--days", "0"],
    ["--from", "yesterday"], ["--by", "hour"],
])
def test_the_command_refuses_a_period_that_makes_no_sense(arguments):
    with pytest.raises(SystemExit):
        costs.main(arguments)
