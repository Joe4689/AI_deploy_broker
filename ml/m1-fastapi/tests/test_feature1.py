import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.providers import IntentResult, InvalidOutput, ProviderTimeout, ProviderUnavailable, SlotResult
from app.schemas import INTENTS, SLOTS
from app.settings import load_providers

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


def test_there_are_24_intents_and_19_slots():
    assert len(INTENTS) == len(set(INTENTS)) == 24
    assert len(SLOTS) == len(set(SLOTS)) == 19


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


class StubProvider:
    """Stands in for both providers and records what it was given."""

    name = version = calibration_version = "stub"
    thresholds = dict.fromkeys(INTENTS, 0.7)
    max_intents = 2

    def __init__(self, scores=None, error=None):
        self.scores, self.error, self.seen = scores or {"price_inquiry": 0.9}, error, []

    def predict(self, context, current):
        self.seen.append((context, current))
        if self.error:
            raise self.error
        return IntentResult(self.scores)

    def extract(self, context, current, timestamp):
        self.seen.append((context, current))
        return SlotResult([], ["ambiguous_value"])


@pytest.fixture
def stub(monkeypatch):
    def install(**options):
        provider = StubProvider(**options)
        monkeypatch.setattr("app.main.intent_provider", provider)
        monkeypatch.setattr("app.main.slot_provider", provider)
        return provider
    return install


def test_providers_only_see_redacted_text(stub):
    provider = stub()
    body = analyze(
        "I am Mona, call 01012345678",
        context=[{"role": "broker", "text": "Hi Mona, I am Karim, karim@example.com"}],
        redact_terms=["Mona", "Karim"],
    )
    expected = ([{"role": "broker", "text": "Hi <NAME>, I am <NAME>, <EMAIL>"}], "I am <NAME>, call <PHONE>")
    assert provider.seen == [expected, expected]
    assert "ambiguous_value" in body["warnings"]


@pytest.mark.parametrize("scores, expected", [
    ({"price_inquiry": 0.71, "financing": 0.69}, ["price_inquiry"]),
    # At most two: rejections first, then the clearest
    ({"property_search": 0.95, "financing": 0.9, "price_objection": 0.75}, ["property_search", "price_objection"]),
    ({"price_inquiry": 0.8, "financing": 0.9, "viewing_request": 0.99}, ["viewing_request", "financing"]),
    ({"other": 0.99, "price_inquiry": 0.8}, ["price_inquiry"]),
])
def test_which_intents_are_kept(stub, scores, expected):
    stub(scores=scores)
    assert analyze("hello")["intents"] == expected


@pytest.mark.parametrize("error, status, detail", [
    (ProviderUnavailable("provider_out_of_credit"), 503, "provider_out_of_credit"),
    (ProviderTimeout(), 504, "provider_timeout"),
])
def test_a_provider_failure_is_reported_and_not_answered_by_another(stub, error, status, detail):
    stub(error=error)
    response = client.post("/v1/analyze", json={"text": "villa price 2 million"})
    assert response.status_code == status
    assert response.json() == {"detail": detail, "paid_calls": []}


def test_an_unusable_answer_goes_to_review(stub):
    stub(error=InvalidOutput("bad"))
    body = analyze("villa price 2 million")
    assert body["abstained"] is True
    assert body["abstain_reason"] == "invalid_output"
    assert body["intents"] == body["slots"] == []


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


def test_hosted_providers_can_be_chosen():
    intents, slots = load_providers({
        "M1_INTENT_PROVIDER": "jev", "M1_SLOT_PROVIDER": "GPT", "OPENROUTER_API_KEY": "key", "M1_API_TOKEN": "token",
    })
    assert (intents.name, slots.name) == ("jev", "gpt")
    assert intents.version.startswith("jev-1.16")
    assert slots.version.startswith("gpt-6-luna")


@pytest.mark.parametrize("env, message", [
    ({"M1_INTENT_PROVIDER": "marbert"}, "planned but not built"),
    ({"M1_INTENT_PROVIDER": "jve"}, "not a known provider"),
    ({"M1_INTENT_PROVIDER": "jev", "M1_API_TOKEN": "token"}, "OPENROUTER_API_KEY must be set"),
    ({"M1_SLOT_PROVIDER": "gpt", "OPENROUTER_API_KEY": "key", "M1_API_TOKEN": " "}, "M1_API_TOKEN must be set"),
])
def test_a_provider_that_cannot_run_stops_the_service(env, message):
    with pytest.raises(RuntimeError, match=message):
        load_providers(env)
