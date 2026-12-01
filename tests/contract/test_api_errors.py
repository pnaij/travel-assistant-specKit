"""Contract tests for the API error response format."""

from __future__ import annotations

from uuid import uuid4


def _assert_error_shape(response, status: int, code: str) -> None:
    assert response.status_code == status
    body = response.json()
    assert "error" in body
    assert "code" in body["error"] and "message" in body["error"]
    assert body["error"]["code"] == code


def test_not_found_returns_404_shape(make_client):
    client, _ = make_client()
    response = client.post(f"/conversations/{uuid4()}/messages", json={"content": "hi"})
    _assert_error_shape(response, 404, "conversation_not_found")


def test_validation_returns_422_shape(make_client):
    client, _ = make_client()
    conversation = client.post("/conversations").json()
    response = client.post(f"/conversations/{conversation['conversation_id']}/messages", json={})
    _assert_error_shape(response, 422, "validation_error")


def test_conflict_returns_409_shape(make_client):
    client, _ = make_client()
    conversation = client.post("/conversations").json()
    response = client.post(f"/conversations/{conversation['conversation_id']}/itinerary/save")
    _assert_error_shape(response, 409, "conflict")
