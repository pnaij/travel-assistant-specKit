"""Contract tests for save / view / export endpoints."""

from __future__ import annotations

import json

from helpers import EXTRACT_COMPLETE, GENERATED_ITINERARY


def test_save_view_export_flow(make_client):
    responses = {
        "行程要素": json.dumps(GENERATED_ITINERARY, ensure_ascii=False),
        "我计划去东京玩": EXTRACT_COMPLETE,
    }
    client, _ = make_client(responses)
    conversation = client.post("/conversations").json()
    conversation_id = conversation["conversation_id"]

    client.post(
        f"/conversations/{conversation_id}/messages",
        json={"content": "我计划去东京玩"},
    )

    itinerary_response = client.get(f"/conversations/{conversation_id}/itinerary").json()
    assert itinerary_response["itinerary"] is not None

    saved = client.post(f"/conversations/{conversation_id}/itinerary/save").json()
    assert saved["status"] == "saved"

    view = client.get(f"/conversations/{conversation_id}").json()
    assert view["status"] == "saved"
    assert len(view["messages"]) == 2

    exported = client.get(f"/conversations/{conversation_id}/itinerary/export")
    assert exported.status_code == 200
    assert "东京" in exported.text
