"""Unit tests for off-topic input handling (FR-010)."""

from __future__ import annotations

from helpers import DECIDE_OFF_TOPIC


def test_off_topic_uses_model_reply(make_planner):
    planner, *_ = make_planner({"今天天气真好": DECIDE_OFF_TOPIC})

    result = planner.process({}, None, "今天天气真好")

    assert result["response"] == "我们先回到行程规划吧。"
    assert result["itinerary"] is None