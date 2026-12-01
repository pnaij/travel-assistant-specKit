"""Contract tests for the message endpoints."""

from __future__ import annotations

from helpers import EXTRACT_COMPLETE, GENERATED_ITINERARY


def test_send_message_generates_itinerary(make_client):
    import json

    responses = {
        "行程要素": json.dumps(GENERATED_ITINERARY, ensure_ascii=False),
        "我计划去东京玩": EXTRACT_COMPLETE,
    }
    client, _ = make_client(responses)

    conversation = client.post("/conversations").json()
    response = client.post(
        f"/conversations/{conversation['conversation_id']}/messages",
        json={"content": "我计划去东京玩"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["message"]["role"] == "assistant"
    assert body["itinerary"] is not None
    assert body["itinerary"]["destination"] == "东京"
