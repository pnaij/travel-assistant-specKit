"""HTTP API routes for conversations and itineraries."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from ..exceptions import ConflictError
from ..models.conversation import Conversation, ConversationStatus, Role
from ..services.export import itinerary_to_text


class MessageIn(BaseModel):
    content: str


def _utcnow() -> str:
    return datetime.now(UTC).isoformat()


def _create_conversation(request: Request) -> dict[str, Any]:
    store = request.app.state.store
    conversation = Conversation()
    store.create_conversation(conversation)
    request.app.state.facts[conversation.id] = {}
    return {
        "conversation_id": str(conversation.id),
        "status": conversation.status.value,
        "created_at": conversation.created_at.isoformat(),
    }


def _send_message(conversation_id: UUID, body: MessageIn, request: Request) -> dict[str, Any]:
    store = request.app.state.store
    planner = request.app.state.planner
    replay = store.replay(conversation_id)
    facts = request.app.state.facts.get(conversation_id, {})

    store.append_message(conversation_id, Role.USER, uuid4(), body.content)
    result = planner.process(facts, replay.itinerary, body.content)

    assistant_id = uuid4()
    created_at = store.append_message(
        conversation_id, Role.ASSISTANT, assistant_id, result["response"]
    )

    itinerary = result.get("itinerary")
    if itinerary is not None:
        if result.get("action") == "save":
            store.append_save(conversation_id, itinerary.id)
        else:
            store.append_itinerary(conversation_id, itinerary)

    request.app.state.facts[conversation_id] = result.get("facts", facts)

    return {
        "message": {
            "id": str(assistant_id),
            "role": "assistant",
            "content": result["response"],
            "created_at": created_at,
        },
        "itinerary": itinerary.model_dump(mode="json") if itinerary else None,
    }


def _get_itinerary(conversation_id: UUID, request: Request) -> dict[str, Any]:
    replay = request.app.state.store.replay(conversation_id)
    return {"itinerary": replay.itinerary.model_dump(mode="json") if replay.itinerary else None}


def _save_itinerary(conversation_id: UUID, request: Request) -> dict[str, Any]:
    store = request.app.state.store
    replay = store.replay(conversation_id)
    if replay.itinerary is None:
        raise ConflictError("no itinerary to save")
    store.append_save(conversation_id, replay.itinerary.id)
    return {
        "itinerary_id": str(replay.itinerary.id),
        "status": ConversationStatus.SAVED.value,
        "saved_at": _utcnow(),
    }


def _get_conversation(conversation_id: UUID, request: Request) -> dict[str, Any]:
    replay = request.app.state.store.replay(conversation_id)
    return {
        "conversation_id": str(conversation_id),
        "status": replay.conversation.status.value,
        "messages": [
            {
                "role": message.role.value,
                "content": message.content,
                "created_at": message.created_at.isoformat(),
            }
            for message in replay.conversation.messages
        ],
        "itinerary": replay.itinerary.model_dump(mode="json") if replay.itinerary else None,
    }


def _export_itinerary(conversation_id: UUID, request: Request) -> Response:
    replay = request.app.state.store.replay(conversation_id)
    if replay.itinerary is None:
        raise ConflictError("no itinerary to export")
    return Response(content=itinerary_to_text(replay.itinerary), media_type="text/plain")


def create_router() -> APIRouter:
    router = APIRouter()
    router.post("/conversations", status_code=201)(_create_conversation)
    router.post("/conversations/{conversation_id}/messages")(_send_message)
    router.get("/conversations/{conversation_id}/itinerary")(_get_itinerary)
    router.post("/conversations/{conversation_id}/itinerary/save")(_save_itinerary)
    router.get("/conversations/{conversation_id}")(_get_conversation)
    router.get("/conversations/{conversation_id}/itinerary/export")(_export_itinerary)
    return router
