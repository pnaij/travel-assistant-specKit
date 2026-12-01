"""Conversation and message domain models."""

from __future__ import annotations

from datetime import UTC, datetime
from enum import StrEnum
from uuid import UUID, uuid4

from pydantic import BaseModel, Field, field_validator


def _utcnow() -> datetime:
    return datetime.now(UTC)


class ConversationStatus(StrEnum):
    ACTIVE = "active"
    SAVED = "saved"


class Role(StrEnum):
    USER = "user"
    ASSISTANT = "assistant"
    SYSTEM = "system"


class Message(BaseModel):
    """A single message within a conversation."""

    id: UUID = Field(default_factory=uuid4, frozen=True)
    conversation_id: UUID
    role: Role
    content: str
    created_at: datetime = Field(default_factory=_utcnow)

    @field_validator("content")
    @classmethod
    def _content_non_empty(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Message content must be non-empty")
        return value


class Conversation(BaseModel):
    """A multi-turn conversation and its accumulated messages."""

    id: UUID = Field(default_factory=uuid4, frozen=True)
    status: ConversationStatus = ConversationStatus.ACTIVE
    created_at: datetime = Field(default_factory=_utcnow)
    updated_at: datetime = Field(default_factory=_utcnow)
    messages: list[Message] = Field(default_factory=list)
