"""Integration tests for JSONL append + replay."""

from __future__ import annotations

import json
from uuid import uuid4

from travel_assistant_speckit.models.conversation import Conversation, Role
from travel_assistant_speckit.models.itinerary import Itinerary
from travel_assistant_speckit.storage.jsonl import JsonlStore


def _itinerary() -> Itinerary:
    return Itinerary(
        destination="东京",
        start_date="2026-12-10",
        end_date="2026-12-12",
        travelers=2,
    )


def test_append_and_replay_roundtrip(tmp_path):
    store = JsonlStore(tmp_path)
    conversation = Conversation()
    store.create_conversation(conversation)
    store.append_message(conversation.id, Role.USER, uuid4(), "hello")
    store.append_message(conversation.id, Role.ASSISTANT, uuid4(), "hi there")
    store.append_itinerary(conversation.id, _itinerary())

    replay = store.replay(conversation.id)

    assert len(replay.conversation.messages) == 2
    assert replay.itinerary is not None
    assert replay.itinerary.destination == "东京"


def test_sequence_monotonic(tmp_path):
    store = JsonlStore(tmp_path)
    conversation = Conversation()
    store.create_conversation(conversation)
    store.append_message(conversation.id, Role.USER, uuid4(), "a")
    store.append_message(conversation.id, Role.USER, uuid4(), "b")

    sequences = [record["seq"] for record in store.read_events(conversation.id)]

    assert sequences == sorted(sequences)
    assert sequences == [1, 2, 3]


def test_unknown_event_skipped(tmp_path):
    store = JsonlStore(tmp_path)
    conversation = Conversation()
    store.create_conversation(conversation)
    weird = {"seq": 2, "ts": "2026-12-01T00:00:00+00:00", "event": "weird.event", "payload": {}}
    with store._path(conversation.id).open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(weird) + "\n")

    events = store.read_events(conversation.id)

    assert len(events) == 1
