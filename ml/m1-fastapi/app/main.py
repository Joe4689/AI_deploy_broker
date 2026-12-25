from __future__ import annotations

import hmac
import os

from fastapi import Depends, FastAPI, Header, HTTPException, status

from .analysis import analyze_message
from .providers import load_providers
from .schemas import AnalysisResult, AnalyzeRequest


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    """When M1_API_TOKEN is set, only callers presenting it (the BrokerIQ backend) may use the API."""
    expected = os.environ.get("M1_API_TOKEN")
    if expected and not hmac.compare_digest((x_internal_token or "").encode(), expected.encode()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_internal_token")


app = FastAPI(title="BrokerIQ M1 Feature 1", version="0.2.0", description="Message understanding: intents, slots, validation and abstention.")
intent_provider, slot_provider = load_providers()


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {
        "status": "ok", "service": "brokeriq-m1", "feature": "message-understanding",
        "intent_provider": intent_provider.version, "slot_provider": slot_provider.version,
    }


@app.post("/v1/analyze", response_model=AnalysisResult, dependencies=[Depends(require_internal_token)])
def analyze(request: AnalyzeRequest) -> AnalysisResult:
    return analyze_message(request, intent_provider, slot_provider)
