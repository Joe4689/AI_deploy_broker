"""One small client for OpenRouter. It sends a request, and turns every failure into one of three errors."""
from __future__ import annotations

import logging
import time
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any

import httpx

from .providers import InvalidOutput, ProviderTimeout, ProviderUnavailable
from .schemas import PaidCall

# Fixed here on purpose: no setting or message can send client text or the key anywhere else
BASE_URL = "https://openrouter.ai/api/v1"
TIMEOUT_SECONDS = 12.0
# Only providers that do not keep or train on the text
PRIVACY = {"data_collection": "deny", "zdr": True}

_CODES = {401: "provider_key_rejected", 402: "provider_out_of_credit", 403: "provider_key_rejected", 429: "provider_busy"}
_TIMEOUTS = {408, 504, 524}

logger = logging.getLogger("m1.openrouter")
_paid_calls: ContextVar[list[PaidCall] | None] = ContextVar("paid_calls", default=None)


@contextmanager
def track_paid_calls() -> Iterator[list[PaidCall]]:
    """Collects the calls made inside the block that OpenRouter charges for, also when the block fails."""
    calls: list[PaidCall] = []
    token = _paid_calls.set(calls)
    try:
        yield calls
    finally:
        _paid_calls.reset(token)


class OpenRouter:
    def __init__(self, api_key: str, transport: httpx.BaseTransport | None = None) -> None:
        self._client = httpx.Client(
            base_url=BASE_URL, headers={"Authorization": f"Bearer {api_key}"}, timeout=TIMEOUT_SECONDS,
            transport=transport, follow_redirects=False,
        )

    def post(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
        """Logs the model, time, cost and status. Never the text, the answer or the provider's error message."""
        started = time.perf_counter()
        outcome, cost = "error", None
        try:
            response = self._client.post(path, json={**body, "provider": {**PRIVACY, **body.get("provider", {})}})
            outcome = str(response.status_code)
            try:
                data = response.json()
            except ValueError:
                data = None
            _raise_for_status(response.status_code, data)
            if not isinstance(data, dict):
                raise InvalidOutput("not a JSON object")
            cost = _reported_cost(data)
            # OpenRouter can report a failure inside a 200 answer
            if isinstance(data.get("error"), dict):
                code = data["error"].get("code")
                outcome = f"200/{code}"
                _raise_for_status(code if isinstance(code, int) and code >= 400 else 502, data)
            return data
        except httpx.TimeoutException as error:
            outcome = "timeout"
            raise ProviderTimeout from error
        except httpx.HTTPError as error:
            outcome = type(error).__name__
            raise ProviderUnavailable("provider_unreachable") from error
        finally:
            calls = _paid_calls.get()
            # A call with no answer in time may still be charged, and nobody says how much
            if calls is not None and (cost is not None or outcome in ("200", "timeout")):
                calls.append(PaidCall(model=str(body.get("model")), cost_usd=cost))
            logger.info(
                "openrouter model=%s outcome=%s ms=%d cost=%s",
                body.get("model"), outcome, (time.perf_counter() - started) * 1000, cost,
            )


def _reported_cost(data: dict[str, Any]) -> float | None:
    usage = data.get("usage")
    cost = usage.get("cost") if isinstance(usage, dict) else None
    return cost if isinstance(cost, (int, float)) and not isinstance(cost, bool) and cost >= 0 else None


def _raise_for_status(status: int, data: Any) -> None:
    if status == 200:
        return
    if status in _TIMEOUTS:
        raise ProviderTimeout
    if status == 413 or (status == 403 and _is_flagged(data)):
        # Only this message is refused, so a person reads it and the others go on
        raise InvalidOutput("message refused")
    if status in _CODES or status >= 500:
        raise ProviderUnavailable(_CODES.get(status, "provider_down"))
    # 400 and 404: the model or our request is wrong, for every message
    raise ProviderUnavailable("provider_rejected_request")


def _is_flagged(data: Any) -> bool:
    """A moderation refusal names its reasons. A refused key does not."""
    error = data.get("error") if isinstance(data, dict) else None
    metadata = error.get("metadata") if isinstance(error, dict) else None
    return isinstance(metadata, dict) and "reasons" in metadata
