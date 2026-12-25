import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.providers import load_providers
from app.schemas import INTENTS, SLOTS

client = TestClient(app)


@pytest.fixture(autouse=True)
def no_service_token(monkeypatch):
    # A developer's own M1_API_TOKEN must not turn every request into a 401
    monkeypatch.delenv("M1_API_TOKEN", raising=False)


def analyze(text, **extra):
    response = client.post("/v1/analyze", json={"text": text, **extra})
    assert response.status_code == 200
    return response.json()


def slot_values(body, name):
    return [slot["clean"] for slot in body["slots"] if slot["name"] == name]


def test_healthz():
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["feature"] == "message-understanding"


def test_there_are_24_intents_and_13_slots():
    assert len(INTENTS) == len(set(INTENTS)) == 24
    assert len(SLOTS) == len(set(SLOTS)) == 13


def test_analyze_extracts_multi_intent_and_slots():
    body = analyze(
        "طب ممكن فيلا في التجمع 2 مليون تقسيط؟",
        conversation_id="conv-1", context=[{"role": "broker", "text": "عندي فيلا"}],
    )
    assert "financing" in body["intents"]
    assert "property_search" in body["intents"]
    assert slot_values(body, "total_price") == [2000000]
    assert body["abstained"] is False


def test_the_result_says_that_no_ai_model_was_used():
    body = analyze("villa price 2 million")
    assert body["intent_provider"] == "keywords"
    assert body["intent_provider_version"].startswith("keywords-")
    assert body["model_version"].startswith("rules-")


def test_unknown_message_abstains():
    body = analyze("something completely unrelated")
    assert body["abstained"] is True
    assert body["abstain_reason"] == "no_intent_above_threshold"


@pytest.mark.parametrize("text", [
    "villa price 2 million down payment 3 million",
    "villa price 3 to 5 million down payment 6 million",
    "villa for 40 bedrooms",
])
def test_constraint_violation_abstains(text):
    body = analyze(text)
    assert body["abstained"] is True
    assert body["abstain_reason"] == "constraint_violation"


@pytest.mark.parametrize("text", ["3ayez sha2a fel tagamo3", "msh 3aref lessa", "bkam el metr"])
def test_arabizi_goes_to_review_without_calling_a_provider(text, monkeypatch):
    def fail(*_):
        raise AssertionError("a provider was called")

    monkeypatch.setattr("app.main.intent_provider.predict", fail, raising=False)
    monkeypatch.setattr("app.main.slot_provider.extract", fail, raising=False)
    body = analyze(text)
    assert body["abstained"] is True
    assert body["abstain_reason"] == "arabizi"
    assert body["intents"] == []
    assert body["slots"] == []


def test_providers_only_see_redacted_text(monkeypatch):
    seen = []

    class Spy:
        name = version = calibration_version = "spy"
        thresholds = dict.fromkeys(INTENTS, 0.5)

        def predict(self, context, current):
            from app.providers import IntentResult
            seen.append((context, current))
            return IntentResult({"price_inquiry": 0.9})

        def extract(self, context, current):
            seen.append((context, current))
            return []

    monkeypatch.setattr("app.main.intent_provider", Spy())
    monkeypatch.setattr("app.main.slot_provider", Spy())
    analyze(
        "I am Mona, call 01012345678",
        context=[{"role": "broker", "text": "Hi Mona, I am Karim, karim@example.com"}],
        redact_terms=["Mona", "Karim"],
    )
    expected = ([{"role": "broker", "text": "Hi <NAME>, I am <NAME>, <EMAIL>"}], "I am <NAME>, call <PHONE>")
    assert seen == [expected, expected]


@pytest.mark.parametrize("terms", [["x" * 201], ["a"] * 11])
def test_redact_terms_are_limited(terms):
    assert client.post("/v1/analyze", json={"text": "hello", "redact_terms": terms}).status_code == 422


def test_internal_token_required_when_configured(monkeypatch):
    monkeypatch.setenv("M1_API_TOKEN", "secret-token")
    body = {"conversation_id": "conv-4", "text": "villa price 2 million"}
    assert client.post("/v1/analyze", json=body).status_code == 401
    assert client.post("/v1/analyze", json=body, headers={"X-Internal-Token": "wrong"}).status_code == 401
    assert client.post("/v1/analyze", json=body, headers={"X-Internal-Token": "secret-token"}).status_code == 200
    assert client.get("/healthz").status_code == 200


def test_the_demo_webhook_is_gone():
    assert client.post("/v1/webhooks/whatsapp", json={"entry": []}).status_code == 404


def test_huge_bedroom_number_does_not_crash():
    analyze("villa " + "12" * 2200 + " bedrooms")


# --- settings ---


def test_providers_default_to_the_ones_that_need_no_key():
    intents, slots = load_providers({})
    assert (intents.name, slots.name) == ("keywords", "rules")
    # An empty setting is the same as a missing one
    assert load_providers({"M1_INTENT_PROVIDER": ""})[0].name == "keywords"


@pytest.mark.parametrize("env, message", [
    ({"M1_INTENT_PROVIDER": "jev"}, "planned but not built"),
    ({"M1_SLOT_PROVIDER": "gpt"}, "planned but not built"),
    ({"M1_INTENT_PROVIDER": "jve"}, "not a known provider"),
])
def test_a_provider_that_cannot_run_stops_the_service(env, message):
    with pytest.raises(RuntimeError, match=message):
        load_providers(env)
