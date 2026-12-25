"""The HTTP contract with the BrokerIQ backend. The backend keeps the same lists in m1.types.ts."""
from __future__ import annotations

from typing import Any, Literal, get_args

from pydantic import BaseModel, Field, field_validator

# Interest, then rejections, then the neutral ones
INTENTS = [
    "price_inquiry", "availability", "viewing_request", "property_search",
    "negotiation", "financing", "location_question", "follow_up",
    "unit_details_inquiry", "developer_or_roi_inquiry", "call_or_meeting_request", "buying_readiness",
    "price_objection", "product_or_location_mismatch", "decision_maker_blocker", "meeting_cancellation",
    "timeline_postponement", "passive_brush_off", "not_interested", "opt_out_or_complaint",
    "wrong_number_or_invalid",
    "sell_or_trade_in", "listing_forward", "other",
]
REJECTIONS = frozenset(INTENTS[INTENTS.index("price_objection") : INTENTS.index("sell_or_trade_in")])
SLOTS = [
    "location", "project", "property_type", "total_price", "down_payment",
    "monthly_installment", "bedrooms", "area_m2", "currency", "finishing",
    "payment_type", "delivery_date", "meeting_datetime",
    # Added after reading what clients say in the labelled chats: docs/adr/0008
    "features", "floor", "levels", "bathrooms", "plan_years", "purpose",
]
# How often a "monthly_installment" is paid. The slot keeps its thesis name
Period = Literal["monthly", "quarterly", "semi_annual", "yearly"]
PERIODS = get_args(Period)


class AnalyzeRequest(BaseModel):
    event_id: str | None = None
    conversation_id: str = Field(default="unknown", min_length=1)
    message_id: str | None = None
    timestamp: str | None = None
    sender: str = "client"
    text: str = Field(min_length=1, max_length=10000)
    context: list[dict[str, str]] = Field(default_factory=list, max_length=8)
    redact_terms: list[str] = Field(
        default_factory=list, max_length=10,
        description="Names to remove from the text and context before any model reads them",
    )
    mode: str | None = None

    @field_validator("sender")
    @classmethod
    def valid_sender(cls, value: str) -> str:
        if value not in {"client", "broker", "system"}:
            raise ValueError("sender must be client, broker, or system")
        return value

    @field_validator("redact_terms")
    @classmethod
    def short_terms(cls, value: list[str]) -> list[str]:
        if any(len(term) > 200 for term in value):
            raise ValueError("a redact term can have at most 200 characters")
        return value


class Slot(BaseModel):
    name: str
    raw: str
    clean: Any = Field(description='A single value, or a range: {"min": 3000000, "max": 5000000}')
    unit: str | None = None
    period: Period | None = Field(
        default=None, description="How often an installment is paid, when the client says it",
    )
    confidence: float = Field(ge=0, le=1)
    source: str = "model+rule"


class PaidCall(BaseModel):
    """One call to a hosted model."""
    model: str
    cost_usd: float | None = Field(description="What OpenRouter charged in US dollars, or null when it did not say")


class AnalysisResult(BaseModel):
    intents: list[str]
    intent_scores: dict[str, float]
    slots: list[Slot]
    abstained: bool
    abstain_reason: str | None = None
    warnings: list[str] = Field(default_factory=list)
    intent_provider: str
    intent_provider_version: str
    calibration_version: str
    model_version: str = Field(description="Version of the slot provider")
    normalizer_version: str
    trace_id: str
    paid_calls: list[PaidCall] = Field(default_factory=list)
