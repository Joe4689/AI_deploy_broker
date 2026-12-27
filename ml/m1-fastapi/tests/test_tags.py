import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.openrouter import OpenRouter
from app.schemas import INTENTS
from app.tags import TAG_INTENTS, GptTagMatcher, KeywordTagMatcher, TagRequest, match_tag


def gpt(answer, requests=None):
    def reply(request):
        if requests is not None:
            requests.append(json.loads(request.content))
        return httpx.Response(200, json={
            "choices": [{"finish_reason": "stop", "message": {"content": json.dumps(answer)}}],
        })

    return GptTagMatcher(OpenRouter("test-key", transport=httpx.MockTransport(reply)))


def match(matcher, name="Waiting for a bonus", description=""):
    found = match_tag(TagRequest(name=name, description=description), matcher)
    return found.intent, found.sure


def test_a_tag_never_stops_all_contact():
    assert set(TAG_INTENTS) == set(INTENTS) - {"opt_out", "wrong_number_or_invalid", "listing_forward", "other"}


@pytest.mark.parametrize("answer, expected", [
    ({"meaning": "timeline_postponement", "sure": True}, ("timeline_postponement", True)),
    ({"meaning": "timeline_postponement", "sure": False}, ("timeline_postponement", False)),
    ({"meaning": "none", "sure": True}, (None, False)),
    # An answer outside the list counts as no match
    ({"meaning": "opt_out", "sure": True}, (None, False)),
    ({"meaning": "timeline_postponement"}, (None, False)),
])
def test_gpt_answers(answer, expected):
    assert match(gpt(answer)) == expected


def test_contact_details_are_removed_before_gpt():
    requests = []
    match(gpt({"meaning": "none", "sure": False}, requests), "Call back", "on 01012345678 or a@b.com")
    sent = json.loads(requests[0]["messages"][1]["content"])
    assert sent == {"name": "Call back", "description": "on <PHONE> or <EMAIL>"}
    assert requests[0]["provider"]["zdr"] is True


def test_the_word_list_is_never_sure():
    assert match(KeywordTagMatcher(), "هيسأل مراتي") == ("decision_maker_blocker", False)
    assert match(KeywordTagMatcher(), "Tall") == (None, False)


def test_the_endpoint():
    client = TestClient(app)
    answer = client.post("/v1/match-tag", json={"name": "Next year", "description": "will buy next year"})
    assert answer.status_code == 200
    assert answer.json()["intent"] == "timeline_postponement"
    assert client.post("/v1/match-tag", json={"name": ""}).status_code == 422
