import pytest
from fastapi.testclient import TestClient

from app.main import app, normalize_text, redact_pii

client = TestClient(app)


@pytest.fixture(autouse=True)
def no_service_token(monkeypatch):
    # A developer's own M1_API_TOKEN must not turn every request into a 401
    monkeypatch.delenv("M1_API_TOKEN", raising=False)


def test_healthz():
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["feature"] == "message-understanding"


def test_analyze_extracts_multi_intent_and_slots():
    response = client.post("/v1/analyze", json={
        "conversation_id": "conv-1",
        "text": "طب ممكن فيلا في التجمع 2 مليون تقسيط؟",
        "context": [{"role": "broker", "text": "عندي فيلا"}],
    })
    assert response.status_code == 200
    body = response.json()
    assert "financing" in body["intents"]
    assert "property_search" in body["intents"]
    assert any(slot["name"] == "total_price" and slot["clean"] == 2000000 for slot in body["slots"])
    assert body["intent_provider"] == "marbert"
    assert body["abstained"] is False


def test_unknown_message_abstains():
    response = client.post("/v1/analyze", json={"conversation_id": "conv-2", "text": "something completely unrelated"})
    assert response.status_code == 200
    assert response.json()["abstained"] is True
    assert response.json()["abstain_reason"] == "no_intent_above_threshold"


def test_constraint_violation_abstains():
    response = client.post("/v1/analyze", json={"conversation_id": "conv-3", "text": "villa price 2 million down payment 3 million"})
    assert response.status_code == 200
    assert response.json()["abstained"] is True
    assert response.json()["abstain_reason"] == "constraint_violation"


def test_normalization_and_redaction():
    normalized, flags = normalize_text("عايز فيلا ٣ مليون جداااا")
    assert "3" in normalized
    assert flags["stretch_collapsed"] is True
    assert redact_pii("call 01012345678 or a@b.com") == "call <PHONE> or <EMAIL>"


def test_whatsapp_adapter():
    payload = {"entry": [{"changes": [{"value": {"messages": [{"id": "wamid.1", "from": "201012345678", "type": "text", "text": {"body": "تمام"}}]}}]}]}
    response = client.post("/v1/webhooks/whatsapp", json=payload)
    assert response.status_code == 202
    assert response.json()["accepted"] == 1


def test_internal_token_required_when_configured(monkeypatch):
    monkeypatch.setenv("M1_API_TOKEN", "secret-token")
    body = {"conversation_id": "conv-4", "text": "villa price 2 million"}
    assert client.post("/v1/analyze", json=body).status_code == 401
    assert client.post("/v1/analyze", json=body, headers={"X-Internal-Token": "wrong"}).status_code == 401
    assert client.post("/v1/analyze", json=body, headers={"X-Internal-Token": "secret-token"}).status_code == 200
    assert client.get("/healthz").status_code == 200


def test_digits_are_not_collapsed_as_stretched_text():
    response = client.post("/v1/analyze", json={"text": "villa price 2000000"})
    assert any(s["name"] == "total_price" and s["clean"] == 2000000 for s in response.json()["slots"])


def test_bedroom_count_is_not_a_price():
    response = client.post("/v1/analyze", json={"text": "villa price 2 million 3 bedrooms down payment 1 million"})
    body = response.json()
    prices = [s["clean"] for s in body["slots"] if s["name"] == "total_price"]
    assert prices == [2000000]
    assert body["abstained"] is False


def test_huge_bedroom_number_does_not_crash():
    response = client.post("/v1/analyze", json={"text": "villa " + "12" * 2200 + " bedrooms"})
    assert response.status_code == 200


def test_webhook_skips_oversized_message():
    payload = {"entry": [{"changes": [{"value": {"messages": [
        {"id": "wamid.2", "from": "201012345678", "type": "text", "text": {"body": "x" * 10001}},
    ]}}]}]}
    response = client.post("/v1/webhooks/whatsapp", json=payload)
    assert response.status_code == 202
    assert response.json()["accepted"] == 0
    assert response.json()["ignored"] == 1
