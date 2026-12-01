"""Contract tests for the JSONL event record schema."""

from __future__ import annotations

from travel_assistant_speckit.models.conversation import Conversation
from travel_assistant_speckit.storage.jsonl import (
    EVENT_ASSISTANT_MESSAGE,
    EVENT_CONVERSATION_CREATED,
    EVENT_ITINERARY_GENERATED,
    EVENT_ITINERARY_SAVED,
    EVENT_USER_MESSAGE,
    JsonlStore,
)


def test_event_record_schema(tmp_path):
    store = JsonlStore(tmp_path)
    conversation = Conversation()
    store.create_conversation(conversation)

    record = store.read_events(conversation.id)[0]

    assert set(record) == {"seq", "ts", "event", "payload"}
    assert record["event"] == EVENT_CONVERSATION_CREATED
    assert isinstance(record["seq"], int)
    assert isinstance(record["ts"], str)
    assert isinstance(record["payload"], dict)


def test_event_type_constants_are_distinct():
    events = {
        EVENT_CONVERSATION_CREATED,
        EVENT_USER_MESSAGE,
        EVENT_ASSISTANT_MESSAGE,
        EVENT_ITINERARY_GENERATED,
        EVENT_ITINERARY_SAVED,
    }
    assert len(events) == 5
