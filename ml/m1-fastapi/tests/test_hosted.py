"""Jev and GPT against a fake OpenRouter. No request leaves the test."""
import json
import logging

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main
from app.gpt import CONFIRMED, UNCONFIRMED, GptSlotProvider
from app.jev import QUESTIONS, JevIntentProvider
from app.openrouter import OpenRouter
from app.providers import InvalidOutput, ProviderTimeout, ProviderUnavailable
from app.schemas import SLOTS

CONTEXT = [{"role": "broker", "text": "عندي فيلا"}]


def fake(reply):
    """An OpenRouter client whose answers come from `reply(request)`. Requests are kept in `client.requests`."""
    requests = []

    def handle(request):
        requests.append(request)
        return reply(request)

    client = OpenRouter("test-key", transport=httpx.MockTransport(handle))
    client.requests = requests
    return client


def jev_answers(**scores):
    answers = {intent: {"type": "noul", "noul": scores.get(intent, 0.02)} for intent in QUESTIONS}
    return {"answers": answers, "usage": {"input_tokens": 10, "cost": 0.00001}}


def gpt_content(text):
    return {"choices": [{"finish_reason": "stop", "message": {"content": text}}]}


def gpt_answer(*slots, ambiguous=(), finish="stop", **fields):
    content = json.dumps({
        **{name: [{"span": span, "value": value, **fields} for slot, span, value in slots if slot == name]
           for name in SLOTS},
        "ambiguous": list(ambiguous),
    })
    return {"choices": [{"finish_reason": finish, "message": {"content": content}}]}


def ask_jev(body, status=200):
    client = fake(lambda _: httpx.Response(status, json=body))
    return JevIntentProvider(client).predict(CONTEXT, "بكام؟"), client


def ask_gpt(text, *slots, **options):
    client = fake(lambda _: httpx.Response(200, json=gpt_answer(*slots, **options)))
    return GptSlotProvider(client).extract(CONTEXT, text, "2026-12-25T10:00:00Z"), client


# --- requests ---


def test_jev_request():
    result, client = ask_jev(jev_answers(price_inquiry=0.93))
    assert result.scores["price_inquiry"] == 0.93
    request = client.requests[0]
    body = json.loads(request.content)
    assert str(request.url) == "https://openrouter.ai/api/v1/decisions"
    assert request.headers["authorization"] == "Bearer test-key"
    assert body["model"] == "typesafe/jev-1.16"
    assert body["state"] == {"previous_messages": CONTEXT, "current_message": "بكام؟"}
    assert body["provider"] == {"data_collection": "deny", "zdr": True}
    assert len(body["questions"]) == 23
    # Questions are constants: client text only travels as data
    assert "عندي فيلا" not in json.dumps(body["questions"], ensure_ascii=False)


def test_gpt_request():
    _, client = ask_gpt("بكام؟")
    request = client.requests[0]
    body = json.loads(request.content)
    assert str(request.url) == "https://openrouter.ai/api/v1/chat/completions"
    assert body["model"] == "openai/gpt-6-luna"
    assert body["provider"] == {"data_collection": "deny", "zdr": True, "require_parameters": True}
    assert body["response_format"]["json_schema"]["strict"] is True
    system, user = body["messages"]
    assert "عندي فيلا" not in system["content"]
    assert json.loads(user["content"]) == {
        "message_time": "2026-12-25T10:00:00Z", "previous_messages": CONTEXT, "current_message": "بكام؟",
    }
    assert all(f"- {slot}:" in system["content"] for slot in SLOTS)


# --- failures ---


@pytest.mark.parametrize("status, code", [
    (401, "provider_key_rejected"), (402, "provider_out_of_credit"), (403, "provider_key_rejected"),
    (429, "provider_busy"), (500, "provider_down"), (502, "provider_down"), (503, "provider_down"),
    (529, "provider_down"), (400, "provider_rejected_request"), (404, "provider_rejected_request"),
    (302, "provider_rejected_request"),
])
def test_unavailable(status, code):
    with pytest.raises(ProviderUnavailable) as error:
        ask_jev({"error": {"code": status, "message": "secret detail"}}, status)
    assert error.value.code == code
    assert "secret" not in str(error.value)


@pytest.mark.parametrize("status", [408, 504, 524])
def test_timeout_status(status):
    with pytest.raises(ProviderTimeout):
        ask_jev({}, status)


@pytest.mark.parametrize("raised, expected", [
    (httpx.ReadTimeout("slow"), ProviderTimeout), (httpx.ConnectTimeout("slow"), ProviderTimeout),
    (httpx.ConnectError("refused"), ProviderUnavailable), (httpx.RemoteProtocolError("cut"), ProviderUnavailable),
])
def test_network_failures(raised, expected):
    def fail(_):
        raise raised

    with pytest.raises(expected):
        JevIntentProvider(fake(fail)).predict([], "بكام؟")


@pytest.mark.parametrize("code, expected", [(402, ProviderUnavailable), (408, ProviderTimeout), ("odd", ProviderUnavailable)])
def test_an_error_inside_a_200_answer(code, expected):
    with pytest.raises(expected):
        ask_jev({"error": {"code": code, "message": "failed"}})


@pytest.mark.parametrize("body", [
    [], {}, {"answers": []}, {"answers": {}},
    {"answers": {**jev_answers()["answers"], "other": {"type": "refusal"}}},
    {"answers": {**jev_answers()["answers"], "other": {"type": "noul", "noul": 1.2}}},
    {"answers": {**jev_answers()["answers"], "other": {"type": "noul", "noul": True}}},
])
def test_unusable_jev_answers(body):
    with pytest.raises(InvalidOutput):
        ask_jev(body)


@pytest.mark.parametrize("body", [
    {}, {"choices": []}, {"choices": [None]}, gpt_answer(finish="length"), gpt_answer(finish="content_filter"),
    gpt_content(None), gpt_content("Sure! Here are the slots"), gpt_content("[]"),
    gpt_content('{"location": []}'),
    gpt_content(json.dumps({**dict.fromkeys(SLOTS, []), "location": "none"})),
    gpt_content(json.dumps({**dict.fromkeys(SLOTS, []), "location": [{"span": "a"}]})),
    gpt_answer(*[("location", "a", "a")] * 31),
])
def test_unusable_gpt_answers(body):
    client = fake(lambda _: httpx.Response(200, json=body))
    with pytest.raises(InvalidOutput):
        GptSlotProvider(client).extract([], "a 20", None)


@pytest.mark.parametrize("status, metadata", [(413, {}), (403, {"reasons": ["harassment"], "flagged_input": "..."})])
def test_a_refused_message_goes_to_review(status, metadata):
    with pytest.raises(InvalidOutput):
        ask_jev({"error": {"code": status, "message": "refused", "metadata": metadata}}, status)


def test_not_json():
    client = fake(lambda _: httpx.Response(200, text="<html>"))
    with pytest.raises(InvalidOutput):
        JevIntentProvider(client).predict([], "بكام؟")


def test_logs_never_hold_text_or_the_key(caplog):
    with caplog.at_level(logging.DEBUG, logger="m1.openrouter"):
        ask_gpt("ميزانيتي 5 مليون", ("total_price", "5 مليون", "5000000"))
        with pytest.raises(ProviderUnavailable):
            ask_jev({"error": {"code": 401, "message": "bad key test-key for بكام؟"}}, 401)
    logged = "\n".join(record.getMessage() for record in caplog.records)
    assert "outcome=200" in logged and "outcome=401" in logged
    assert not any(word in logged for word in ("مليون", "بكام", "test-key"))


# --- checks on GPT's slots ---


@pytest.mark.parametrize("text, slot, clean, unit, confidence", [
    ("ميزانيتي 5 مليون", ("total_price", "5 مليون", "5000000"), 5_000_000, "EGP", CONFIRMED),
    # The words state the whole amount, so the rule wins over the model
    ("ميزانيتي مليون ونص", ("total_price", "مليون ونص", "1050000"), 1_500_000, "EGP", UNCONFIRMED),
    # "5" alone needs the context, which only the model reads
    ("في حدود 5", ("total_price", "5", "5000000"), 5_000_000, "EGP", UNCONFIRMED),
    ("من 3 ل 5 مليون", ("total_price", "3 ل 5 مليون", "3000000-5000000"),
     {"min": 3_000_000, "max": 5_000_000}, "EGP", CONFIRMED),
    ("budget 200k usd", ("total_price", "200k", "200000"), 200_000, "USD", CONFIRMED),
    ("القسط 250 الف كل 3 شهور", ("monthly_installment", "250 الف كل 3 شهور", "250000"), 250_000, "EGP", CONFIRMED),
    ("20k per month", ("monthly_installment", "20k per month", "20000"), 20_000, "EGP", CONFIRMED),
    ("مقدم 10%", ("down_payment", "10%", "10%"), 10, "%", CONFIRMED),
    ("مقدم 10 في المية", ("down_payment", "10 في المية", "10%"), 10, "%", UNCONFIRMED),
    ("3 غرف", ("bedrooms", "3 غرف", "3"), 3, None, CONFIRMED),
    ("أوضتين", ("bedrooms", "أوضتين", "2"), 2, None, CONFIRMED),
    ("حمامين", ("bathrooms", "حمامين", "2"), 2, None, CONFIRMED),
    ("دورين", ("levels", "دورين", "2"), 2, None, CONFIRMED),
    ("على 7 سنين", ("plan_years", "7 سنين", "7"), 7, "years", CONFIRMED),
    ("على كام سنين", ("plan_years", "سنين", "2"), 2, "years", UNCONFIRMED),
    ("في الدور التاني", ("floor", "الدور التاني", "2"), 2, None, CONFIRMED),
    ("في الدور ال 7", ("floor", "الدور ال 7", "7"), 7, None, CONFIRMED),
    ("دور أرضي", ("floor", "دور أرضي", "Ground"), "ground", None, CONFIRMED),
    ("بجنينة", ("features", "بجنينة", "garden"), "garden", None, CONFIRMED),
    ("على البحري", ("features", "البحري", "north_facing"), "north_facing", None, CONFIRMED),
    ("هفتح عيادة", ("purpose", "هفتح عيادة", "business"), "business", None, CONFIRMED),
    ("تلات غرف", ("bedrooms", "تلات غرف", "3"), 3, None, UNCONFIRMED),
    ("150 متر", ("area_m2", "150 متر", "150"), 150, "m2", CONFIRMED),
    ("60 sqm max", ("area_m2", "60 sqm max", "0-60"), 60, "m2", CONFIRMED),
    ("عايز Villa", ("property_type", "villa", "villa"), "villa", None, CONFIRMED),
    ("عايز مكتب", ("property_type", "مكتب", "office"), "office", None, UNCONFIRMED),
    ("في التجمع", ("location", "التجمع", "Fifth Settlement"), "loc_tagamoa", None, CONFIRMED),
    ("في الرحاب", ("location", "الرحاب", "Al Rehab"), "Al Rehab", None, UNCONFIRMED),
    ("بكرة 5", ("meeting_datetime", "بكرة 5", "2026-12-26T17:00"), "2026-12-26T17:00", None, UNCONFIRMED),
])
def test_gpt_values(text, slot, clean, unit, confidence):
    result, _ = ask_gpt(text, slot)
    assert [(s.name, s.clean, s.unit, s.confidence) for s in result.slots] == [(slot[0], clean, unit, confidence)]
    assert result.slots[0].raw in text


@pytest.mark.parametrize("text, slot, warning", [
    ("بكام؟", ("total_price", "5 مليون", "5000000"), "span_not_in_message"),
    ("بكام؟", ("location", "", "Cairo"), "span_not_in_message"),
    ("عايز قصر", ("property_type", "قصر", "palace"), "value_not_allowed"),
    ("فيها مطبخ", ("features", "مطبخ", "kitchen"), "value_not_allowed"),
    ("الدور العالي", ("floor", "الدور العالي", "high"), "value_not_allowed"),
    ("سعر 10%", ("total_price", "10%", "10%"), "value_not_allowed"),
    ("غرف كتير", ("bedrooms", "غرف كتير", "many"), "value_not_allowed"),
    ("from 5 to 3", ("area_m2", "5 to 3", "5-3"), "value_not_allowed"),
    ("في مكان", ("location", "مكان", "x" * 201), "value_not_allowed"),
])
def test_gpt_slots_that_are_dropped(text, slot, warning):
    result, _ = ask_gpt(text, slot)
    assert result.slots == []
    assert result.warnings == [warning]


def test_gpt_keeps_two_places_and_drops_repeats():
    result, _ = ask_gpt(
        "التجمع أو الرحاب",
        ("location", "التجمع", "New Cairo"), ("location", "الرحاب", "Al Rehab"), ("location", "الرحاب", "Al Rehab"),
        ambiguous=["5"],
    )
    assert [slot.clean for slot in result.slots] == ["loc_tagamoa", "Al Rehab"]
    assert result.warnings == ["ambiguous_value"]


@pytest.mark.parametrize("period, kept", [
    ("quarterly", "quarterly"), ("semi_annual", "semi_annual"), ("not_stated", None), ("weekly", None), (3, None),
])
def test_gpt_installment_period(period, kept):
    result, _ = ask_gpt("القسط 45 ألف", ("monthly_installment", "45 ألف", "45000"), period=period)
    assert [(slot.clean, slot.period) for slot in result.slots] == [(45_000, kept)]


def test_only_an_installment_has_a_period():
    result, client = ask_gpt("مقدم 45 ألف", ("down_payment", "45 ألف", "45000"), period="monthly")
    assert result.slots[0].period is None
    lists = json.loads(client.requests[0].content)["response_format"]["json_schema"]["schema"]["properties"]
    assert [name for name in SLOTS if "period" in lists[name]["items"]["required"]] == ["monthly_installment"]


# --- costs ---


def analyze(monkeypatch, jev, gpt):
    """POST /v1/analyze with fake answers from both models."""
    monkeypatch.setattr(main, "intent_provider", JevIntentProvider(fake(lambda _: jev)))
    monkeypatch.setattr(main, "slot_provider", GptSlotProvider(fake(lambda _: gpt)))
    return TestClient(main.app).post("/v1/analyze", json={"text": "بكام؟"})


def costs(response):
    return sorted((call["model"], call["cost_usd"]) for call in response.json()["paid_calls"])


JEV_OK = httpx.Response(200, json=jev_answers(price_inquiry=0.9))
GPT_OK = httpx.Response(200, json={**gpt_answer(), "usage": {"cost": 0.0002}})


def test_the_cost_of_both_models_is_returned(monkeypatch):
    response = analyze(monkeypatch, JEV_OK, GPT_OK)
    assert response.status_code == 200
    assert costs(response) == [("openai/gpt-6-luna", 0.0002), ("typesafe/jev-1.16", 0.00001)]


def test_a_failure_still_returns_what_the_other_model_cost(monkeypatch):
    response = analyze(monkeypatch, httpx.Response(503, json={}), GPT_OK)
    assert (response.status_code, response.json()["detail"]) == (503, "provider_down")
    assert costs(response) == [("openai/gpt-6-luna", 0.0002)]


def test_an_answer_that_cannot_be_used_still_costs(monkeypatch):
    broken = httpx.Response(200, json={**gpt_content("not JSON"), "usage": {"cost": 0.0002}})
    response = analyze(monkeypatch, JEV_OK, broken)
    assert response.json()["abstain_reason"] == "invalid_output"
    assert len(costs(response)) == 2


@pytest.mark.parametrize("usage", [None, {}, {"cost": None}, {"cost": "0.1"}, {"cost": -1}, {"cost": True}])
def test_a_cost_that_is_not_reported_is_null(monkeypatch, usage):
    response = analyze(monkeypatch, JEV_OK, httpx.Response(200, json={**gpt_answer(), "usage": usage}))
    assert costs(response)[0] == ("openai/gpt-6-luna", None)


def test_a_timeout_may_have_cost_something(monkeypatch):
    def slow(_):
        raise httpx.ReadTimeout("slow")

    monkeypatch.setattr(main, "intent_provider", JevIntentProvider(fake(slow)))
    monkeypatch.setattr(main, "slot_provider", GptSlotProvider(fake(lambda _: GPT_OK)))
    response = TestClient(main.app).post("/v1/analyze", json={"text": "بكام؟"})
    assert (response.status_code, response.json()["detail"]) == (504, "provider_timeout")
    assert costs(response) == [("openai/gpt-6-luna", 0.0002), ("typesafe/jev-1.16", None)]
