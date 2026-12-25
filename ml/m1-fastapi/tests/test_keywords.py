import pytest

from app.keywords import KeywordIntentProvider, RuleSlotProvider
from app.schemas import INTENTS, SLOTS
from app.text import normalize_text
from app.vocabulary import written_period


def intents(text):
    provider = KeywordIntentProvider()
    scores = provider.predict([], normalize_text(text)[0]).scores
    assert set(scores) == set(INTENTS)
    return {name for name, score in scores.items() if score >= provider.thresholds[name]}


def slots(text):
    normalized = normalize_text(text)[0]
    found = RuleSlotProvider().extract([], normalized, None).slots
    assert all(slot.name in SLOTS for slot in found)
    # Every span is really in the message
    assert all(slot.raw in normalized for slot in found)
    return {slot.name: slot.clean for slot in found}


@pytest.mark.parametrize("text, expected", [
    ("بكام؟", "price_inquiry"), ("لسه متاحة؟", "availability"), ("ممكن أعاين؟", "viewing_request"),
    ("looking for an apartment", "property_search"), ("في خصم؟", "negotiation"), ("ينفع تقسيط؟", "financing"),
    ("فين بالظبط؟", "location_question"), ("what about the other one", "follow_up"),
    ("الدور الكام؟", "unit_details_inquiry"), ("المطور ده كويس؟", "developer_or_roi_inquiry"),
    ("كلمني الساعة 5", "call_or_meeting_request"), ("عايز أحجزها", "buying_readiness"),
    ("غالي أوي", "price_objection"), ("المنطقة مش مناسبة", "product_or_location_mismatch"),
    ("هشوف مع مراتي", "decision_maker_blocker"), ("مش هقدر آجي المعاينة", "meeting_cancellation"),
    ("بعد العيد إن شاء الله", "timeline_postponement"), ("هفكر وأرد عليك", "passive_brush_off"),
    ("خلاص اشتريت", "not_interested"), ("متبعتليش تاني", "opt_out_or_complaint"),
    ("الرقم غلط", "wrong_number_or_invalid"), ("عندي شقة عايز أبيعها", "sell_or_trade_in"),
    ("<LINK>", "listing_forward"), ("تمام شكرا", "other"),
])
def test_every_intent_has_a_keyword(text, expected):
    assert expected in intents(text)


def test_keywords_do_not_match_inside_other_words_or_after_not():
    assert "other" not in intents("looking at it")
    assert "price_objection" not in intents("مش غالي")
    assert "availability" not in intents("not available")
    # "Do not call me" contains "call me" in Arabic
    assert intents("متكلمنيش تاني") == {"opt_out_or_complaint"}
    assert "viewing_request" not in intents("مش هقدر اجي المعاينة")


@pytest.mark.parametrize("text, expected", [
    ("villa price 2000000", {"property_type": "villa", "total_price": 2_000_000}),
    ("villa price 2 million 3 bedrooms down payment 1 million",
     {"property_type": "villa", "bedrooms": 3, "total_price": 2_000_000, "down_payment": 1_000_000}),
    ("مقدم 1 مليون والسعر 5 مليون", {"down_payment": 1_000_000, "total_price": 5_000_000}),
    ("معايا 2 مليون مقدم", {"down_payment": 2_000_000}),
    ("مقدم 10% على 7 سنين", {"down_payment": 10, "plan_years": 7}),
    ("قسط 20 ألف في الشهر", {"monthly_installment": 20_000}),
    ("ميزانيتي من 3 لـ 5 مليون", {"total_price": {"min": 3_000_000, "max": 5_000_000}}),
    ("شقة 150 متر ب 4 مليون", {"property_type": "apartment", "area_m2": 150, "total_price": 4_000_000}),
    ("المتر ب 40 ألف جنيه للمتر", {"currency": "EGP"}),
    ("budget 200k usd", {"total_price": 200_000, "currency": "USD"}),
    ("في hyde park بكرة الساعة 5", {"project": "Hyde Park", "meeting_datetime": "بكرة الساعة 5"}),
    ("استلام 2028 بسعر كام", {}),
    ("دورين و 3 حمامات", {"levels": 2, "bathrooms": 3}),
    ("حمام سباحة", {"features": "pool"}),
    ("في الدور التاني على 8 سنين", {"floor": 2, "plan_years": 8}),
    ("بعد سنتين", {}),
    ("شقة للاستثمار", {"property_type": "apartment", "purpose": "invest"}),
])
def test_slots(text, expected):
    assert slots(text) == expected


def test_a_foreign_amount_is_not_marked_as_egp():
    found = RuleSlotProvider().extract([], "budget 200k usd", None).slots
    assert [slot.unit for slot in found if slot.name == "total_price"] == ["USD"]


@pytest.mark.parametrize("text, period", [
    ("القسط 20 ألف في الشهر", "monthly"), ("قسط شهري 20 ألف", "monthly"), ("20k per month", "monthly"),
    ("القسط 45 ألف ربع سنوي", "quarterly"), ("45 ألف كل 3 شهور", "quarterly"), ("45k quarterly", "quarterly"),
    ("نص سنوي", "semi_annual"), ("كل ٦ شهور", "semi_annual"), ("every six months", "semi_annual"),
    ("قسط سنوي", "yearly"), ("400k a year", "yearly"), ("القسط 45 ألف", None), ("على 7 سنين", None),
])
def test_installment_period(text, period):
    assert written_period(normalize_text(text)[0]) == period


def test_the_period_is_kept_with_the_installment_only():
    found = RuleSlotProvider().extract([], "مقدم 600 ألف وقسط 90 ألف ربع سنوي", None).slots
    assert [(slot.name, slot.period) for slot in found] == [("down_payment", None), ("monthly_installment", "quarterly")]


def test_every_feature_and_floor_of_a_message_is_kept():
    text = normalize_text("عايز جنينة وبسين وروف، أرضي أو آخر دور")[0]
    found = RuleSlotProvider().extract([], text, None).slots
    assert [(slot.name, slot.clean) for slot in found] == [
        ("features", "garden"), ("features", "pool"), ("features", "roof"), ("floor", "ground"), ("floor", "last"),
    ]
