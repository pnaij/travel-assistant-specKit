"""Integration test for the collect→clarify→generate agent flow."""

from __future__ import annotations

import json

from helpers import EXTRACT_COMPLETE, GENERATED_ITINERARY, RecordingWeather


def test_generate_itinerary_calls_weather_and_map(make_planner):
    responses = {
        "行程要素": json.dumps(GENERATED_ITINERARY, ensure_ascii=False),
        "我计划去东京玩": EXTRACT_COMPLETE,
    }
    weather = RecordingWeather({"temp_C": "20"})
    planner, _llm, weather_service, map_service = make_planner(responses, weather)

    result = planner.process({}, None, "我计划去东京玩")

    assert result["itinerary"] is not None
    assert result["itinerary"].destination == "东京"
    assert "20" in result["response"]
    assert weather_service.calls == ["东京"]
    assert map_service.calls == ["东京"]
