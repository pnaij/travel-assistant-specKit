"""Structured decision models for the model-centered agent."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from ._encoding import extract_json_object

Action = Literal["ask", "generate", "revise", "save", "off_topic"]

_ACTIONS = ("ask", "generate", "revise", "save", "off_topic")

SLOT_KEYS = (
    "destination",
    "start_date",
    "end_date",
    "travelers",
    "interests",
    "pace",
    "budget",
)

_FALLBACK_REPLY = "请问您还希望补充哪些信息？"


class Slots(BaseModel):
    """Newly-confirmed fields extracted from the latest user message."""

    destination: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    travelers: int | None = None
    interests: list[str] | None = None
    pace: str | None = None
    budget: float | None = None


class Decision(BaseModel):
    """A single-turn decision produced by the LLM.

    ``action`` routes the turn, ``reply`` is the natural-language text shown to
    the user, and ``slots`` are the fields to merge into the working facts.
    """

    action: Action
    reply: str
    slots: Slots = Field(default_factory=Slots)

    @field_validator("reply")
    @classmethod
    def _reply_non_empty(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Decision reply must be non-empty")
        return value

    def as_slots_dict(self) -> dict[str, Any]:
        return {key: value for key, value in self.slots.model_dump().items() if value is not None}


def parse_decision(raw: str) -> Decision:
    """Parse the LLM's decision JSON, degrading safely on bad output."""
    try:
        data = extract_json_object(raw)
    except ValueError:
        return Decision(action="ask", reply=_FALLBACK_REPLY)

    action = data.get("action", "ask")
    if action not in _ACTIONS:
        action = "ask"

    reply = str(data.get("reply", "") or "").strip() or _FALLBACK_REPLY

    raw_slots = data.get("slots") or {}
    slots = {
        key: raw_slots[key]
        for key in SLOT_KEYS
        if key in raw_slots and raw_slots[key] not in (None, "", [])
    }
    try:
        return Decision(action=action, reply=reply, slots=Slots(**slots))
    except ValueError:
        return Decision(action="ask", reply=_FALLBACK_REPLY)