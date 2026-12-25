import os

# Tests never use a developer's own settings, so they can never call a paid model
for name in ("M1_INTENT_PROVIDER", "M1_SLOT_PROVIDER", "OPENROUTER_API_KEY", "M1_API_TOKEN"):
    os.environ.pop(name, None)
