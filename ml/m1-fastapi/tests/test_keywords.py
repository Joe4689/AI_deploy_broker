import pytest

from app.analysis import tidy
from app.keywords import KeywordIntentProvider, RuleSlotProvider
from app.polarity import polarity
from app.schemas import INTENTS, SLOTS, Slot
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
    ("خلاص اشتريت", "not_interested"), ("متبعتليش تاني", "opt_out"), ("محدش رد عليا", "broker_complaint"),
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
    assert intents("متكلمنيش تاني") == {"opt_out"}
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
    ("المتر ب 40 ألف جنيه للمتر", {"currency": "EGP", "price_per_m2": 40_000}),
    ("budget 200k usd", {"total_price": 200_000, "currency": "USD"}),
    ("في hyde park بكرة الساعة 5", {"project": "Hyde Park", "meeting_datetime": "بكرة الساعة 5"}),
    ("استلام 2028 بسعر كام", {"delivery_date": "2028"}),
    ("دورين و 3 حمامات", {"levels": 2, "bathrooms": 3}),
    ("حمام سباحة", {"features": "pool"}),
    ("في الدور التاني على 8 سنين", {"floor": 2, "plan_years": 8}),
    ("بعد سنتين", {}),
    ("شقة للاستثمار", {"property_type": "apartment", "purpose": "invest"}),
    # Numbers said short, only next to a word about money
    ("ميزانيتي 9", {"total_price": 9_000_000}),
    ("budget 12, 14", {"total_price": {"min": 12_000_000, "max": 14_000_000}}),
    ("السعر 6 ونص", {"total_price": 6_500_000}),
    ("مقدم 4 800", {"down_payment": 4_800_000}),
    ("350 بس مقدم وقسط 45", {"down_payment": 350_000, "monthly_installment": 45_000}),
    ("villa 9 million down payment 2 million",
     {"property_type": "villa", "total_price": 9_000_000, "down_payment": 2_000_000}),
    ("السعر كام؟ عايز 3 غرف", {"bedrooms": 3}),
    ("السعر كام والدور 3", {}),
    ("قسط على 10 سنين", {"plan_years": 10}),
    ("أنا عندي 40 سنة", {}),
    ("سعر المتر 38 ألف", {"price_per_m2": 38_000}),
    ("4+ bedrooms", {"bedrooms": {"min": 4, "max": None}}),
    ("5 غرف أو أكتر", {"bedrooms": {"min": 5, "max": None}}),
    ("محل 90 متر وجنينة 20 متر", {"area_m2": 90, "outdoor_area_m2": 20, "features": "garden"}),
    ("فيلا دور واحد", {"property_type": "standalone_villa", "levels": 1}),
    ("خايف من الاستثمار", {}),
    ("في زايد الجديدة", {"location": "loc_new_zayed"}),
    ("رأس الحكمه", {"location": "loc_ras_el_hekma"}),
    ("استلام أكتوبر", {}),
    ("استلام 2028 وتوتال 7", {"delivery_date": "2028", "total_price": 7_000_000}),
    ("معايا 600 ألف مقدم والباقي 90 ألف ربع سنوي", {"down_payment": 600_000, "monthly_installment": 90_000}),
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


def test_a_refused_value_is_kept_as_excluded():
    text = normalize_text("مش عايز جنينة ولا أكتوبر، عايز زايد")[0]
    found = RuleSlotProvider().extract([], text, None).slots
    assert [(slot.name, slot.kind, slot.clean) for slot in found] == [
        ("excluded", "location", "loc_october"), ("location", None, "loc_sheikh_zayed"),
        ("excluded", "features", "garden"),
    ]


@pytest.mark.parametrize("text, words, expected", [
    ("مش عايز شقة", "شقة", "refused"), ("مش عايز شقة، عايز فيلا", "فيلا", None), ("بلاش الدور الأول", "الدور", "refused"),
    ("الدور الأرضي ما ينفعنيش", "الدور الأرضي", "refused"), ("زايد مش مناسبة", "زايد", "refused"),
    ("خايف من الاستثمار", "الاستثمار", "doubted"), ("مش عايز غير التجمع", "التجمع", None),
    ("مش عايز أقل من دوبلكس", "دوبلكس", None), ("not October", "October", "refused"),
    ("I don't want a studio", "studio", "refused"), ("عايز شقة مش غالية", "شقة", None),
    ("ده مش في أكتوبر", "أكتوبر", "doubted"), ("الوحدة مش واجهة؟", "واجهة", "doubted"), ("الشقة دي لأ", "الشقة", "refused"),
])
def test_polarity(text, words, expected):
    start = text.index(words)
    assert polarity(text, start, start + len(words)) == expected


def test_the_same_detail_counts_once_and_a_compound_gives_its_place():
    found = tidy([
        Slot(name="features", raw="جنينة", clean="garden", confidence=0.9),
        Slot(name="features", raw="garden", clean="garden", confidence=0.9),
        Slot(name="area_m2", raw="300", clean=300, confidence=0.9),
        Slot(name="area_m2", raw="300 ل 400", clean={"min": 300, "max": 400}, confidence=0.9),
        Slot(name="project", raw="mivida", clean="Mivida", confidence=0.9),
        Slot(name="project", raw="sodic", clean="SODIC", confidence=0.9),
    ])
    assert [(slot.name, slot.clean) for slot in found] == [
        ("features", "garden"), ("area_m2", {"min": 300, "max": 400}), ("project", "Mivida"), ("project", "SODIC"),
        ("location", "loc_new_cairo"),
    ]
    assert (found[-1].extraction_kind, found[-1].reason) == ("inferred", "location_of_project")
    # The client's own words about the place win
    stated = tidy([found[2], Slot(name="location", raw="زايد", clean="loc_sheikh_zayed", confidence=0.9)])
    assert [slot.clean for slot in stated] == ["Mivida", "loc_sheikh_zayed"]
