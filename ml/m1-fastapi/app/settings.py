"""Chooses the providers from the environment."""
from __future__ import annotations

import os
from collections.abc import Callable, Mapping

from .gpt import GptSlotProvider
from .jev import JevIntentProvider
from .keywords import KeywordIntentProvider, RuleSlotProvider
from .openrouter import OpenRouter
from .providers import IntentProvider, SlotProvider
from .tags import GptTagMatcher, KeywordTagMatcher, TagMatcher


def _choose(setting: str, options: Mapping[str, Callable], default: str, env: Mapping[str, str]):
    value = env.get(setting, "").strip().lower() or default
    if value in options:
        return options[value]()
    if value == "marbert":
        raise RuntimeError(f"{setting}=marbert is planned but not built yet. Available now: {', '.join(options)}")
    raise RuntimeError(f"{setting}={value} is not a known provider. Available now: {', '.join(options)}")


def _openrouter(env: Mapping[str, str]) -> OpenRouter:
    # Without a token, anyone who reaches this service could spend the key's credit
    for name in ("OPENROUTER_API_KEY", "M1_API_TOKEN"):
        if not env.get(name, "").strip():
            raise RuntimeError(f"{name} must be set to use a hosted model")
    return OpenRouter(env["OPENROUTER_API_KEY"].strip())


def load_tag_matcher(env: Mapping[str, str] | None = None) -> TagMatcher:
    """GPT when it already reads the slots, and the free word list otherwise."""
    env = os.environ if env is None else env
    return GptTagMatcher(_openrouter(env)) if env.get("M1_SLOT_PROVIDER", "").strip().lower() == "gpt" else KeywordTagMatcher()


def load_providers(env: Mapping[str, str] | None = None) -> tuple[IntentProvider, SlotProvider]:
    """Any wrong or missing setting stops the service at start, so a typo never changes the model silently."""
    env = os.environ if env is None else env

    return (
        _choose(
            "M1_INTENT_PROVIDER",
            {"keywords": KeywordIntentProvider, "jev": lambda: JevIntentProvider(_openrouter(env))}, "keywords", env,
        ),
        _choose(
            "M1_SLOT_PROVIDER",
            {"rules": RuleSlotProvider, "gpt": lambda: GptSlotProvider(_openrouter(env))}, "rules", env,
        ),
    )
