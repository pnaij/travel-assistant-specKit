"""Integration test for the decide→generate agent flow with tools."""

from __future__ import annotations

from helpers import DECIDE_GENERATE, GENERATED_RESPONSE_JSON, RecordingWeather


def test_generate_itinerary_calls_weather_and_map(make_planner):
    responses = {
        "行程要素": GENERATED_RESPONSE_JSON,
        "我计划去东京玩": DECIDE_GENERATE,
    }
    weather = RecordingWeather({"temp_C": "20"})
    planner, _llm, weather_service, map_service = make_planner(responses, weather)

    result = planner.process({}, None, "我计划去东京玩")

    assert result["itinerary"] is not None
    assert result["itinerary"].destination == "东京"
    assert "20" in result["response"]
    assert weather_service.calls == [(35.7, 139.7)]
    assert map_service.calls == ["东京"]