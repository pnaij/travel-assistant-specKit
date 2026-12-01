"""Append-only JSONL conversation persistence.

Each conversation lives in ``data/conversations/{id}.jsonl`` as one JSON event
per line. Events are replayed in ``seq`` order to rebuild messages and the
current itinerary (see ``contracts/events.md``).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID

from ..exceptions import ConflictError, ConversationNotFoundError
from ..logging import emit
from ..models.conversation import Conversation, ConversationStatus, Message, Role
from ..models.itinerary import Itinerary, ItineraryStatus

EVENT_CONVERSATION_CREATED = "conversation.created"
EVENT_USER_MESSAGE = "user.message"
EVENT_ASSISTANT_MESSAGE = "assistant.message"
EVENT_ITINERARY_GENERATED = "itinerary.generated"
EVENT_ITINERARY_SAVED = "itinerary.saved"

_KNOWN_EVENTS = {
    EVENT_CONVERSATION_CREATED,
    EVENT_USER_MESSAGE,
    EVENT_ASSISTANT_MESSAGE,
    EVENT_ITINERARY_GENERATED,
    EVENT_ITINERARY_SAVED,
}


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


@dataclass
class ReplayResult:
    """The reconstructed state of a conversation."""

    conversation: Conversation
    itinerary: Itinerary | None = None


class JsonlStore:
    """Append-only JSONL storage for conversations."""

    def __init__(self, data_dir: str | Path) -> None:
        self._dir = Path(data_dir)
        self._dir.mkdir(parents=True, exist_ok=True)

    def _path(self, conversation_id: UUID) -> Path:
        return self._dir / f"{conversation_id}.jsonl"

    def create_conversation(self, conversation: Conversation) -> None:
        self._append(
            conversation.id,
            EVENT_CONVERSATION_CREATED,
            {"conversation_id": str(conversation.id)},
            1,
        )

    def append_message(
        self, conversation_id: UUID, role: Role, message_id: UUID, content: str
    ) -> str:
        event = EVENT_USER_MESSAGE if role is Role.USER else EVENT_ASSISTANT_MESSAGE
        return self._append(
            conversation_id,
            event,
            {"message_id": str(message_id), "content": content},
            self._next_seq(conversation_id),
        )

    def append_itinerary(self, conversation_id: UUID, itinerary: Itinerary) -> None:
        self.append_event(
            conversation_id,
            EVENT_ITINERARY_GENERATED,
            {"itinerary": itinerary.model_dump(mode="json")},
        )

    def append_save(self, conversation_id: UUID, itinerary_id: UUID) -> None:
        self.append_event(
            conversation_id,
            EVENT_ITINERARY_SAVED,
            {"itinerary_id": str(itinerary_id)},
        )

    def append_event(self, conversation_id: UUID, event: str, payload: dict[str, Any]) -> None:
        self._append(conversation_id, event, payload, self._next_seq(conversation_id))

    def _next_seq(self, conversation_id: UUID) -> int:
        events = self.read_events(conversation_id)
        return int(events[-1]["seq"]) + 1 if events else 1

    def _append(self, conversation_id: UUID, event: str, payload: dict[str, Any], seq: int) -> str:
        record: dict[str, Any] = {"seq": seq, "ts": _now_iso(), "event": event, "payload": payload}
        with self._path(conversation_id).open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, ensure_ascii=False, default=str) + "\n")
        return str(record["ts"])

    def read_events(self, conversation_id: UUID) -> list[dict[str, Any]]:
        path = self._path(conversation_id)
        if not path.exists():
            raise ConversationNotFoundError(f"conversation {conversation_id} not found")
        events: list[dict[str, Any]] = []
        previous_seq = 0
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            record = json.loads(line)
            if record.get("event") not in _KNOWN_EVENTS:
                emit(
                    "unknown_event_skipped",
                    conversation_id=str(conversation_id),
                    event_type=record.get("event"),
                )
                continue
            seq = record.get("seq")
            if not isinstance(seq, int) or seq <= previous_seq:
                emit("sequence_corrupted", conversation_id=str(conversation_id), seq=seq)
                raise ConflictError("conversation event sequence is corrupted")
            previous_seq = seq
            events.append(record)
        return events

    def replay(self, conversation_id: UUID) -> ReplayResult:
        events = self.read_events(conversation_id)
        messages: list[Message] = []
        status = ConversationStatus.ACTIVE
        itinerary: Itinerary | None = None
        for record in events:
            event = record["event"]
            payload = record.get("payload", {})
            if event == EVENT_USER_MESSAGE:
                messages.append(self._to_message(conversation_id, record, payload, Role.USER))
            elif event == EVENT_ASSISTANT_MESSAGE:
                messages.append(self._to_message(conversation_id, record, payload, Role.ASSISTANT))
            elif event == EVENT_ITINERARY_GENERATED:
                itinerary = Itinerary.model_validate(payload["itinerary"])
            elif event == EVENT_ITINERARY_SAVED:
                status = ConversationStatus.SAVED
                if itinerary is not None:
                    itinerary = itinerary.model_copy(update={"status": ItineraryStatus.SAVED})
        conversation = Conversation(
            id=conversation_id,
            status=status,
            created_at=datetime.now(UTC),
            updated_at=datetime.now(UTC),
            messages=messages,
        )
        return ReplayResult(conversation=conversation, itinerary=itinerary)

    @staticmethod
    def _to_message(
        conversation_id: UUID, record: dict[str, Any], payload: dict[str, Any], role: Role
    ) -> Message:
        return Message(
            id=UUID(str(payload["message_id"])),
            conversation_id=conversation_id,
            role=role,
            content=str(payload["content"]),
            created_at=datetime.fromisoformat(record["ts"]),
        )
