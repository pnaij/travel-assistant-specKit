"""Unit tests for clarification logic (FR-003, FR-004)."""

from __future__ import annotations

from helpers import EXTRACT_COMPLETE, EXTRACT_INCOMPLETE


def test_missing_fields_trigger_clarify(make_planner):
    planner, *_ = make_planner({"我想去东京": EXTRACT_INCOMPLETE})

    result = planner.process({}, None, "我想去东京")

    assert result["itinerary"] is None
    assert result["response"].startswith("好的")
    assert "日期" in result["response"]


def test_contradictory_dates_trigger_clarify(make_planner):
    planner, *_ = make_planner({"我计划去东京玩": EXTRACT_COMPLETE})
    facts = {"start_date": "2026-12-20", "travelers": 3}

    result = planner.process(facts, None, "我计划去东京玩")

    assert "不一致" in result["response"]


def test_complete_facts_generate(make_planner):
    from helpers import GENERATED_ITINERARY_JSON

    planner, *_ = make_planner(
        {"行程要素": GENERATED_ITINERARY_JSON, "我计划去东京玩": EXTRACT_COMPLETE}
    )

    result = planner.process({}, None, "我计划去东京玩")

    assert result["itinerary"] is not None
