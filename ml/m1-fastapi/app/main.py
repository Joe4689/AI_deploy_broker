from __future__ import annotations

import hmac
import logging
import os
from collections.abc import Callable
from typing import TypeVar

from fastapi import Depends, FastAPI, Header, HTTPException, status

from .analysis import analyze_message
from .providers import ProviderTimeout, ProviderUnavailable
from .schemas import AnalysisResult, AnalyzeRequest
from .settings import load_providers, load_tag_matcher
from .tags import TagMatch, TagRequest, match_tag


logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(name)s %(message)s")
# Our own line per call says more
logging.getLogger("httpx").setLevel(logging.WARNING)


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    """When M1_API_TOKEN is set, only callers presenting it (the BrokerIQ backend) may use the API."""
    expected = os.environ.get("M1_API_TOKEN")
    if expected and not hmac.compare_digest((x_internal_token or "").encode(), expected.encode()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_internal_token")


app = FastAPI(title="BrokerIQ M1 Feature 1", version="0.4.0", description="Message understanding: intents, slots, validation and abstention.")
intent_provider, slot_provider = load_providers()
tag_matcher = load_tag_matcher()


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {
        "status": "ok", "service": "brokeriq-m1", "feature": "message-understanding",
        "intent_provider": intent_provider.version, "slot_provider": slot_provider.version,
    }


_HOSTED_ERRORS = {
    503: {"description": "The provider is down, busy, or refuses the key. Try later: this message was not read"},
    504: {"description": "The provider did not answer in time. This message was not read"},
}
Result = TypeVar("Result")


def ask(read: Callable[[], Result]) -> Result:
    """A failure is reported, never answered by another provider."""
    try:
        return read()
    except ProviderTimeout as error:
        raise HTTPException(status.HTTP_504_GATEWAY_TIMEOUT, detail="provider_timeout") from error
    except ProviderUnavailable as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=error.code) from error


@app.post(
    "/v1/analyze", response_model=AnalysisResult, dependencies=[Depends(require_internal_token)], responses=_HOSTED_ERRORS,
)
def analyze(request: AnalyzeRequest) -> AnalysisResult:
    return ask(lambda: analyze_message(request, intent_provider, slot_provider))


@app.post(
    "/v1/match-tag", response_model=TagMatch, dependencies=[Depends(require_internal_token)], responses=_HOSTED_ERRORS,
)
def match(request: TagRequest) -> TagMatch:
    return ask(lambda: match_tag(request, tag_matcher))
