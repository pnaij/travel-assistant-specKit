"""Unit tests proving the reply text comes from the model, not a template."""

from __future__ import annotations

from helpers import DECIDE_INCOMPLETE, DECIDE_OFF_TOPIC


def test_clarify_reply_is_the_models_text(make_planner):
    planner, *_ = make_planner({"我想去东京": DECIDE_INCOMPLETE})

    result = planner.process({}, None, "我想去东京")

    assert result["response"] == "请问您的出发日期是什么？"
    assert result["itinerary"] is None
    assert result["facts"]["destination"] == "东京"


def test_off_topic_reply_is_the_models_text(make_planner):
    planner, *_ = make_planner({"今天天气真好": DECIDE_OFF_TOPIC})

    result = planner.process({}, None, "今天天气真好")

    assert result["response"] == "我们先回到行程规划吧。"
    assert result["itinerary"] is None