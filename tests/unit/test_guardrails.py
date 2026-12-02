"""Unit tests for the deterministic validate guardrail (contracts/agent.md)."""

from __future__ import annotations

from travel_assistant_speckit.agents.validate import build_validate_node

node = build_validate_node()


def test_generate_with_missing_fields_is_forced_to_ask():
    result = node({"facts": {}, "slots": {"destination": "东京"}, "action": "generate"})

    assert result["action"] == "ask"
    assert "出发日期" in result["response"]


def test_contradictory_slot_is_forced_to_ask():
    result = node(
        {
            "facts": {"start_date": "2026-12-20", "travelers": 2},
            "slots": {"start_date": "2026-12-10"},
            "action": "ask",
        }
    )

    assert result["action"] == "ask"
    assert "出发日期" in result["response"]
    assert "不一致" in result["response"]
    assert result["facts"]["start_date"] == "2026-12-20"


def test_end_before_start_is_forced_to_ask():
    result = node(
        {
            "facts": {},
            "slots": {"start_date": "2026-12-12", "end_date": "2026-12-10"},
            "action": "generate",
        }
    )

    assert result["action"] == "ask"
    assert "结束日期早于出发日期" in result["response"]


def test_valid_decision_passes_through_untouched():
    result = node(
        {
            "facts": {"destination": "东京"},
            "slots": {"travelers": 2},
            "action": "ask",
        }
    )

    assert "action" not in result
    assert "response" not in result
    assert result["facts"] == {"destination": "东京", "travelers": 2}


def test_revise_without_itinerary_is_forced_to_ask():
    result = node({"facts": {}, "slots": {}, "action": "revise", "itinerary": None})

    assert result["action"] == "ask"
    assert "还没有可保存或修改的日程" in result["response"]