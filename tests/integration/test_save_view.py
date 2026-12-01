"""Integration test for save → replay → view round-trip."""

from __future__ import annotations

from travel_assistant_speckit.models.conversation import Conversation
from travel_assistant_speckit.models.itinerary import Itinerary
from travel_assistant_speckit.storage.jsonl import JsonlStore


def test_save_replay_view_roundtrip(tmp_path):
    store = JsonlStore(tmp_path)
    conversation = Conversation()
    store.create_conversation(conversation)
    itinerary = Itinerary(
        destination="京都",
        start_date="2026-12-10",
        end_date="2026-12-12",
        travelers=1,
    )
    store.append_itinerary(conversation.id, itinerary)
    store.append_save(conversation.id, itinerary.id)

    replay = store.replay(conversation.id)

    assert replay.itinerary is not None
    assert replay.itinerary.status.value == "saved"
    assert replay.conversation.status.value == "saved"
