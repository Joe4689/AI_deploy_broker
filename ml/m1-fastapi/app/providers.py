"""What M1 needs from a model. One provider reads intents and one reads slots, each chosen by a setting."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

from .schemas import Slot

Context = list[dict[str, str]]


@dataclass(frozen=True)
class IntentResult:
    scores: dict[str, float]
    warnings: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class SlotResult:
    slots: list[Slot]
    warnings: list[str] = field(default_factory=list)


class IntentProvider(Protocol):
    name: str
    version: str
    calibration_version: str
    # An intent passes when its score reaches its threshold
    thresholds: dict[str, float]
    # Most intents kept for one message, or None for no limit
    max_intents: int | None

    def predict(self, context: Context, current: str) -> IntentResult: ...


class SlotProvider(Protocol):
    name: str
    version: str

    def extract(self, context: Context, current: str, timestamp: str | None) -> SlotResult: ...


class ProviderUnavailable(Exception):
    """The provider cannot answer anyone right now: down, busy, wrong key or no credit. `code` is safe to show."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class ProviderTimeout(Exception):
    """The provider did not answer this message in time."""


class InvalidOutput(Exception):
    """The provider answered with something that cannot be used. The message goes to review."""
