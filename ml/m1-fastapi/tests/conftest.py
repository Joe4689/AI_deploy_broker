import os

import pytest

# Tests never use a developer's own settings, so they can never call a paid model
for name in ("M1_INTENT_PROVIDER", "M1_SLOT_PROVIDER", "OPENROUTER_API_KEY", "M1_API_TOKEN"):
    os.environ.pop(name, None)


@pytest.fixture(autouse=True)
def cost_file(monkeypatch, tmp_path):
    """Invented costs never reach the developer's own history."""
    monkeypatch.setenv("M1_COST_FILE", str(tmp_path / "costs.jsonl"))
