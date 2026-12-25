"""Intents from Jev, a model that answers yes/no questions with a probability."""
from __future__ import annotations

from .openrouter import OpenRouter
from .providers import Context, IntentResult, InvalidOutput
from .schemas import INTENTS

MODEL = "typesafe/jev-1.16"
# Raise this when a question changes: stored readings keep the version that made them
QUESTIONS_VERSION = "q2"
THRESHOLD = 0.70

# What counts as yes, and what is often confused with it. From the project's labelling guide.
_QUESTIONS: dict[str, tuple[str, str]] = {
    "property_search": (
        "states what property they are looking for, such as its type, area, size or budget. Example: عايز شقة 3 غرف في التجمع",
        "only asks about a unit already being discussed, or wants to sell a property",
    ),
    "price_inquiry": (
        "asks for an amount: a price, rent, down payment or installment value. Example: بكام؟",
        "states their own budget, asks how payment works, asks for a discount, or reminds the broker of a promised price",
    ),
    "availability": (
        "asks if a unit is still available or already sold, or if a project still has units. Example: لسه متاحة؟",
        "describes the property they want, or asks about a unit's details",
    ),
    "unit_details_inquiry": (
        "asks about a unit's floor, view, size, finishing, delivery date, layout or photos. Example: الدور الكام؟",
        "asks about the price, the payment plan or the location",
    ),
    "location_question": (
        "asks where the property is or what is near it. Example: فين بالظبط؟",
        "only names the area they want",
    ),
    "financing": (
        "asks how payment works: installments, number of years, mortgage or cash. Example: ينفع تقسيط؟",
        "asks only for the total price, or asks for a discount",
    ),
    "negotiation": (
        "asks for a discount, the final price, or makes a counter-offer. Example: آخر سعر كام؟",
        "asks for the price for the first time, or says it is too expensive with no offer",
    ),
    "developer_or_roi_inquiry": (
        "asks about the developer's reputation, construction progress, management or investment return. "
        "Example: المطور ده بيسلم في ميعاده؟",
        "asks about the unit itself",
    ),
    "viewing_request": (
        "wants to visit or see a unit, site or compound in person, or gives a new time for a visit. Example: ممكن أعاين؟",
        "asks for photos, or cancels a visit with no new time",
    ),
    "call_or_meeting_request": (
        "wants a phone call, video call or office meeting, or gives a new time for one. Example: كلمني الساعة 5",
        "wants to visit a property, or cancels a call with no new time",
    ),
    "buying_readiness": (
        "is ready to commit: reserve, pay a deposit, submit an offer, or clearly approves a unit. Example: عايز أحجزها",
        "is interested but is still asking questions",
    ),
    "follow_up": (
        "asks again about, or is still waiting for, something they requested or were promised. "
        "Example: فين الصور اللي قلت عليها؟",
        "asks for something for the first time",
    ),
    "price_objection": (
        "says the price is too high, with no counter-offer. Example: غالي أوي",
        "says it is not expensive, or asks for a discount",
    ),
    "product_or_location_mismatch": (
        "dislikes or rejects something about the offer other than its price, such as the area, size, design or compound. "
        "Example: المنطقة مش مناسبة",
        "rejects only the price, or is not looking for any property",
    ),
    "decision_maker_blocker": (
        "says they must ask or agree with another person first. Example: هشوف مع مراتي",
        "delays without naming another person",
    ),
    "meeting_cancellation": (
        "cancels an arranged visit, call or meeting and gives no new time. Example: مش هقدر آجي المعاينة",
        "moves it to another time, or stops looking for a property",
    ),
    "timeline_postponement": (
        "delays buying to a later time, such as after a holiday or next year. Example: بعد العيد إن شاء الله",
        "moves only a visit or a call, or delays without any time",
    ),
    "passive_brush_off": (
        "politely avoids an answer or delays vaguely, with no person and no time. Example: هفكر وأرد عليك",
        "names a person to ask or a time to return, or clearly says no",
    ),
    "not_interested": (
        "ends the search: is no longer interested, or already bought elsewhere. Example: خلاص اشتريت",
        "rejects one unit or one meeting but is still looking",
    ),
    "opt_out_or_complaint": (
        "asks the broker to stop messaging or calling, or is angry with the broker. Example: متبعتليش تاني",
        "is only not interested, and politely says so",
    ),
    "wrong_number_or_invalid": (
        "says this is the wrong person or number, or that they never asked about property. Example: الرقم غلط",
        "is a real client who is no longer interested",
    ),
    "sell_or_trade_in": (
        "wants to sell, rent out or market a property they own. Example: عندي شقة عايز أبيعها",
        "wants to buy a property",
    ),
    "other": (
        "is only a greeting, thanks, an emoji, a bare ok, or a subject unrelated to property. Example: تمام شكرا",
        "asks, requests, rejects or postpones anything about property",
    ),
}
# listing_forward is not asked: a copied advert says nothing about what the client wants
assert set(_QUESTIONS) == set(INTENTS) - {"listing_forward"}

QUESTIONS = {
    intent: {
        "type": "noul",
        "instructions": (
            "In current_message, a client writes to a real-estate broker in Egypt, in Egyptian Arabic, English or both. "
            "Use previous_messages only to understand it. Judge the meaning, not single words. "
            f"Is it true that in current_message the client {yes.split(' Example: ')[0].rstrip('.')}?"
        ),
        "criteria": {"true": f"The client {yes}", "false": f"The client {no}, or does something else"},
    }
    for intent, (yes, no) in _QUESTIONS.items()
}


class JevIntentProvider:
    name = "jev"
    version = f"{MODEL.split('/')[1]}+{QUESTIONS_VERSION}"
    calibration_version = f"threshold-{THRESHOLD:.2f}"
    thresholds = dict.fromkeys(INTENTS, THRESHOLD)
    max_intents = 2

    def __init__(self, client: OpenRouter) -> None:
        self._client = client

    def predict(self, context: Context, current: str) -> IntentResult:
        data = self._client.post("/decisions", {
            "model": MODEL,
            "state": {"previous_messages": context, "current_message": current},
            "questions": QUESTIONS,
        })
        answers = data.get("answers")
        if not isinstance(answers, dict):
            raise InvalidOutput("no answers")
        scores: dict[str, float] = {}
        for intent in QUESTIONS:
            answer = answers.get(intent)
            value = answer.get("noul") if isinstance(answer, dict) else None
            # A refused or missing answer is not a "no"
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 1:
                raise InvalidOutput(f"no probability for {intent}")
            scores[intent] = float(value)
        return IntentResult(scores)
