"""Unit tests for off-topic input routing (FR-010)."""

from __future__ import annotations

from helpers import EXTRACT_OFF_TOPIC


def test_off_topic_redirects_to_planning(make_planner):
    planner, *_ = make_planner({"今天天气真好": EXTRACT_OFF_TOPIC})

    result = planner.process({}, None, "今天天气真好")

    assert "行程规划无关" in result["response"]
    assert result["itinerary"] is None
