"""Shared fixtures for the test suite."""

from __future__ import annotations

from typing import Any

import pytest
from helpers import FakeChatModel, RecordingMap, RecordingWeather


@pytest.fixture
def make_planner():
    def _make(responses: dict[str, str] | None = None, weather: Any | None = None) -> tuple:
        from travel_assistant_speckit.agents.graph import TravelPlanner

        llm = FakeChatModel(responses or {})
        weather = weather or RecordingWeather()
        map_service = RecordingMap()
        return (
            TravelPlanner(llm=llm, weather=weather, map_service=map_service),
            llm,
            weather,
            map_service,
        )

    return _make


@pytest.fixture
def make_client(tmp_path):
    def _make(responses: dict[str, str] | None = None, weather: Any | None = None) -> tuple:
        from fastapi.testclient import TestClient

        from travel_assistant_speckit.api.app import create_app
        from travel_assistant_speckit.storage.jsonl import JsonlStore

        llm = FakeChatModel(responses or {})
        app = create_app(
            llm=llm,
            weather=weather or RecordingWeather(),
            map_service=RecordingMap(),
            store=JsonlStore(tmp_path / "conversations"),
        )
        return TestClient(app), llm

    return _make
