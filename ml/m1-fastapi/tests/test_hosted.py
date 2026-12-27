"""Jev and GPT against a fake OpenRouter. No request leaves the test."""
import json
import logging

import httpx
import pytest

from app.gpt import CONFIRMED, DOUBTFUL, UNCONFIRMED, GptSlotProvider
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


def gpt_answer(*slots, ambiguous=(), implied=(), finish="stop", **fields):
    content = json.dumps({
        **{name: [{"span": span, "value": value, **fields} for slot, span, value in slots if slot == name]
           for name in SLOTS},
        "implied": [{"span": span, "meaning": meaning} for span, meaning in implied],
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
    assert len(body["questions"]) == 24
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
    gpt_content(json.dumps({**dict.fromkeys([*SLOTS, "implied"], []), "location": "none"})),
    gpt_content(json.dumps({**dict.fromkeys([*SLOTS, "implied"], []), "location": [{"span": "a"}]})),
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
    ("عندكم وحدة؟", ("property_type", "وحدة", "apartment"), "not_a_slot"),
    ("هاجيلك المكتب بكرة", ("property_type", "المكتب", "office"), "not_a_slot"),
    ("شفتها على ناوي", ("project", "ناوي", "Nawy"), "not_a_slot"),
    ("saw it on OLX", ("project", "OLX", "OLX"), "not_a_slot"),
    ("في المنطقة دي", ("location", "المنطقة دي", "this area"), "not_a_slot"),
    ("خايف من الاستثمار", ("purpose", "الاستثمار", "invest"), "doubted_value"),
    ("مش عايز أدفع كاش", ("payment_type", "كاش", "cash"), "refused_value"),
    ("الاستلام؟", ("delivery_date", "الاستلام", "immediate"), "value_not_allowed"),
    ("استلام امتى", ("delivery_date", "استلام امتى", "near"), "value_not_allowed"),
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


@pytest.mark.parametrize("text, slot, clean, kind, reason, confidence", [
    # The client leaves out "million" or "thousand": the rule fills it in and the broker confirms it
    ("budget around 9", ("total_price", "9", "9"), 9_000_000, "inferred", "shorthand", UNCONFIRMED),
    ("في حدود 6 ونص", ("total_price", "6 ونص", "6500000"), 6_500_000, "inferred", "shorthand", UNCONFIRMED),
    ("budget 12, 14", ("total_price", "budget 12, 14", "12-14"),
     {"min": 12_000_000, "max": 14_000_000}, "inferred", "shorthand", UNCONFIRMED),
    ("المقدم 4 800", ("down_payment", "4 800", "4800"), 4_800_000, "inferred", "shorthand", UNCONFIRMED),
    ("مطلوب 5 مليون و 300", ("total_price", "5 مليون و 300", "5300000"),
     5_300_000, "inferred", "shorthand", UNCONFIRMED),
    ("مقدم 2", ("down_payment", "2", "2"), 2_000_000, "inferred", "shorthand", UNCONFIRMED),
    ("350 بس مقدم", ("down_payment", "350", "350"), 350_000, "inferred", "shorthand", UNCONFIRMED),
    ("قسط 45 كل 3 شهور", ("monthly_installment", "45 كل 3 شهور", "45"),
     45_000, "inferred", "shorthand", UNCONFIRMED),
    # The unit is there, so nothing is added, and an amount that small is not trusted
    ("السعر 5 الاف", ("total_price", "5 الاف", "5000"), 5_000, "explicit", None, DOUBTFUL),
    ("ميزانيتي 5 مليون", ("total_price", "5", "5000000"), 5_000_000, "explicit", None, UNCONFIRMED),
    ("القسط 3", ("monthly_installment", "3", "3"), 3, "explicit", None, DOUBTFUL),
    ("budget 7 usd", ("total_price", "7", "7"), 7, "explicit", None, CONFIRMED),
    # Time
    ("استلام فوري", ("delivery_date", "استلام فوري", "immediate"), "immediate", "explicit", None, CONFIRMED),
    ("استلام 2028", ("delivery_date", "استلام 2028", "2028"), "2028", "explicit", None, CONFIRMED),
    ("كمان سنتين", ("delivery_date", "كمان سنتين", "2 years"), "2028", "calculated", "relative_date", CONFIRMED),
    ("خلال 6 شهور", ("delivery_date", "6 شهور", "2027"), "2027-06", "calculated", "relative_date", CONFIRMED),
    ("مش بعد 3 سنين", ("delivery_date", "مش بعد 3 سنين", "near"), "2029", "calculated", "relative_date", CONFIRMED),
    ("مش عايز أستنى", ("delivery_date", "مش عايز أستنى", "immediate"),
     "near", "inferred", "implied_wish", UNCONFIRMED),
    ("على 48 شهر", ("plan_years", "48 شهر", "4"), 4, "calculated", "months_to_years", CONFIRMED),
    # Values that had no name before
    ("عايز قصر", ("property_type", "قصر", "palace"), "other", "explicit", None, UNCONFIRMED),
    ("كافيه", ("property_type", "كافيه", "fnb"), "fnb", "explicit", None, CONFIRMED),
    ("محتاج 4 غرف", ("bedrooms", "4 غرف", "4+"), 4, "explicit", None, CONFIRMED),
    ("60 sqm max", ("area_m2", "60 sqm", "max 60"), 60, "explicit", None, CONFIRMED),
    ("4+ bedrooms", ("bedrooms", "4+ bedrooms", "4+"), {"min": 4, "max": None}, "explicit", None, CONFIRMED),
    ("دور واحد", ("levels", "دور واحد", "1"), 1, "explicit", None, CONFIRMED),
])
def test_how_a_value_was_found(text, slot, clean, kind, reason, confidence):
    result, _ = ask_gpt(text, slot)
    assert [(s.clean, s.extraction_kind, s.reason, s.confidence) for s in result.slots] == [
        (clean, kind, reason, confidence)
    ]


@pytest.mark.parametrize("text, slot, expected", [
    ("سعر المتر 38 ألف", ("area_m2", "38", "38"), ("price_per_m2", 38_000)),
    ("سعر المتر 38 ألف", ("total_price", "38 ألف", "38000"), ("price_per_m2", 38_000)),
    ("سعر المتر ال 38", ("monthly_installment", "سعر المتر ال 38", "38"), ("price_per_m2", 38_000)),
    ("سعر المتر 38 ألف في 150 متر", ("area_m2", "150 متر", "150"), ("area_m2", 150)),
    ("في مدينتي", ("project", "مدينتي", "Madinaty"), ("location", "loc_madinaty")),
    ("near Mivida", ("location", "Mivida", "Mivida"), ("project", "Mivida")),
])
def test_a_value_in_the_wrong_slot_is_moved(text, slot, expected):
    result, _ = ask_gpt(text, slot)
    assert [(s.name, s.clean) for s in result.slots] == [expected]


@pytest.mark.parametrize("text, slot, kind, clean", [
    ("مش عايز جنينة", ("features", "جنينة", "garden"), "features", "garden"),
    ("مش حدائق أكتوبر", ("excluded", "حدائق أكتوبر", "October Gardens"), "location", "loc_october_gardens"),
    ("مش عايز مطبخ", ("excluded", "مطبخ", "kitchen"), "features", "مطبخ"),
    ("بلاش الدور الأول", ("excluded", "الدور الأول", "1"), "floor", 1),
])
def test_refused_values(text, slot, kind, clean):
    result, _ = ask_gpt(text, slot, kind=kind)
    assert [(s.name, s.kind, s.clean) for s in result.slots] == [("excluded", kind, clean)]


def test_a_wish_needs_a_quote_and_gives_way_to_a_stated_value():
    wish = ("مفيش عندي صبر", "wants_near_delivery")
    result, _ = ask_gpt("مفيش عندي صبر للانتظار", implied=[wish])
    [slot] = result.slots
    assert (slot.name, slot.clean, slot.raw, slot.extraction_kind, slot.confidence) == (
        "delivery_date", "near", wish[0], "inferred", UNCONFIRMED,
    )
    assert ask_gpt("الاستلام امتى؟", implied=[wish])[0].slots == []
    assert ask_gpt("استلام", implied=[("استلام", "wants_near_delivery")])[0].slots == []
    assert ask_gpt("خايف من دخل الإيجار", implied=[("دخل الإيجار", "buying_to_invest")])[0].slots == []
    stated, _ = ask_gpt("استلام 2028، مفيش عندي صبر", ("delivery_date", "استلام 2028", "2028"), implied=[wish])
    assert [slot.clean for slot in stated.slots] == ["2028"]
