"""Shared fakes and canned LLM outputs for tests."""

from __future__ import annotations

import json
from typing import Any


class FakeChatModel:
    """Canned LLM replies keyed by a marker in the system or user message.

    Keys are matched against the system prompt first (distinguishing
    extract / generate / revise), then against the latest user message.
    Longest keys win within each pass.
    """

    def __init__(self, responses: dict[str, str], default: str = "{}") -> None:
        self._responses = responses
        self._default = default
        self.calls: list[list[dict[str, str]]] = []

    def invoke(self, messages: list[dict[str, str]]) -> str:
        self.calls.append(messages)
        system = messages[0]["content"] if messages and messages[0].get("role") == "system" else ""
        last = messages[-1]["content"]
        keys = sorted(self._responses, key=len, reverse=True)
        for key in keys:
            if key in system:
                return self._responses[key]
        for key in keys:
            if key in last:
                return self._responses[key]
        return self._default


class RecordingWeather:
    def __init__(self, result: dict[str, Any] | None = None) -> None:
        self.result = result
        self.calls: list[str] = []

    def current(self, location: str) -> dict[str, Any] | None:
        self.calls.append(location)
        return self.result


class RecordingMap:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def coordinates(self, address: str) -> tuple[float, float] | None:
        self.calls.append(address)
        return (139.7, 35.7)

    def distance_meters(self, origin: str, destination: str) -> float | None:
        return None


def _json(obj: dict[str, Any]) -> str:
    return json.dumps(obj, ensure_ascii=False)


EXTRACT_COMPLETE = _json(
    {
        "intent": "plan",
        "destination": "东京",
        "start_date": "2026-12-10",
        "end_date": "2026-12-12",
        "travelers": 2,
        "interests": ["美食"],
        "pace": "balanced",
        "budget": None,
    }
)

EXTRACT_INCOMPLETE = _json({"intent": "plan", "destination": "东京", "travelers": 2})

EXTRACT_OFF_TOPIC = _json({"intent": "off_topic"})

EXTRACT_REVISE = _json({"intent": "revise"})

EXTRACT_SAVE = _json({"intent": "save"})

GENERATED_ITINERARY: dict[str, Any] = {
    "destination": "东京",
    "start_date": "2026-12-10",
    "end_date": "2026-12-12",
    "travelers": 2,
    "budget": None,
    "preferences": {
        "interests": ["美食"],
        "pace": "balanced",
        "budget": None,
        "special_needs": [],
    },
    "days": [
        {
            "date": "2026-12-10",
            "accommodation": "银座酒店",
            "activities": [
                {
                    "name": "浅草寺",
                    "type": "attraction",
                    "start_time": "09:00",
                    "end_time": "11:00",
                    "notes": None,
                }
            ],
        },
        {"date": "2026-12-11", "accommodation": None, "activities": []},
        {"date": "2026-12-12", "accommodation": None, "activities": []},
    ],
    "status": "draft",
}

GENERATED_ITINERARY_JSON = _json(GENERATED_ITINERARY)
