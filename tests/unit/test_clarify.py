"""Unit tests for the model-driven clarify→generate path (FR-003, FR-004)."""

from __future__ import annotations

from helpers import DECIDE_GENERATE, DECIDE_INCOMPLETE, GENERATED_RESPONSE_JSON


def test_incomplete_info_uses_model_clarify_reply(make_planner):
    planner, *_ = make_planner({"我想去东京": DECIDE_INCOMPLETE})

    result = planner.process({}, None, "我想去东京")

    assert result["itinerary"] is None
    assert result["response"] == "请问您的出发日期是什么？"
    assert result["facts"]["destination"] == "东京"
    assert result["facts"]["travelers"] == 2


def test_complete_facts_generate_itinerary(make_planner):
    planner, *_ = make_planner(
        {"行程要素": GENERATED_RESPONSE_JSON, "我计划去东京玩": DECIDE_GENERATE}
    )

    result = planner.process({}, None, "我计划去东京玩")

    assert result["itinerary"] is not None
    assert "东京" in result["response"]