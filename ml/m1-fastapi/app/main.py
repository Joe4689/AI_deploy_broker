from __future__ import annotations

import hmac
import logging
import os

from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.responses import JSONResponse

from .analysis import analyze_message
from .openrouter import track_paid_calls
from .providers import ProviderTimeout, ProviderUnavailable
from .schemas import AnalysisResult, AnalyzeRequest, PaidCall
from .settings import load_providers


logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(name)s %(message)s")
# Our own line per call says more
logging.getLogger("httpx").setLevel(logging.WARNING)


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    """When M1_API_TOKEN is set, only callers presenting it (the BrokerIQ backend) may use the API."""
    expected = os.environ.get("M1_API_TOKEN")
    if expected and not hmac.compare_digest((x_internal_token or "").encode(), expected.encode()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_internal_token")


app = FastAPI(title="BrokerIQ M1 Feature 1", version="0.3.0", description="Message understanding: intents, slots, validation and abstention.")
intent_provider, slot_provider = load_providers()


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {
        "status": "ok", "service": "brokeriq-m1", "feature": "message-understanding",
        "intent_provider": intent_provider.version, "slot_provider": slot_provider.version,
    }


@app.post(
    "/v1/analyze", response_model=AnalysisResult, dependencies=[Depends(require_internal_token)],
    responses={
        503: {"description": "The provider is down, busy, or refuses the key. Try later: this message was not read"},
        504: {"description": "The provider did not answer in time. This message was not read"},
    },
)
def analyze(request: AnalyzeRequest) -> AnalysisResult | JSONResponse:
    # A failure is reported, never answered by another provider
    with track_paid_calls() as paid_calls:
        try:
            result = analyze_message(request, intent_provider, slot_provider)
        except ProviderTimeout:
            return _failure(status.HTTP_504_GATEWAY_TIMEOUT, "provider_timeout", paid_calls)
        except ProviderUnavailable as error:
            return _failure(status.HTTP_503_SERVICE_UNAVAILABLE, error.code, paid_calls)
        return result.model_copy(update={"paid_calls": paid_calls})


def _failure(code: int, detail: str, paid_calls: list[PaidCall]) -> JSONResponse:
    """One model can fail after the other one was paid for."""
    return JSONResponse({"detail": detail, "paid_calls": [call.model_dump() for call in paid_calls]}, code)
