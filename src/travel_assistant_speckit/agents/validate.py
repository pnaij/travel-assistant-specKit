"""Deterministic guardrails that override invalid model decisions."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date
from typing import Any

REQUIRED_FIELDS = ("destination", "start_date", "end_date", "travelers")

FIELD_LABELS = {
    "destination": "目的地",
    "start_date": "出发日期",
    "end_date": "结束日期",
    "travelers": "同行人数",
    "budget": "预算",
}


def _end_before_start(facts: dict[str, Any]) -> bool:
    start = facts.get("start_date")
    end = facts.get("end_date")
    if not start or not end:
        return False
    try:
        return date.fromisoformat(str(end)) < date.fromisoformat(str(start))
    except ValueError:
        return False


def build_validate_node() -> Callable[[dict[str, Any]], dict[str, Any]]:
    """Return the deterministic guardrail node.

    This is the only place allowed to override the model's action and reply,
    and it does so only when a hard requirement would otherwise be violated.
    """

    def _validate(state: dict[str, Any]) -> dict[str, Any]:
        facts = dict(state.get("facts", {}))
        slots = state.get("slots", {}) or {}
        action = state.get("action", "ask")
        itinerary = state.get("itinerary")

        # FR-004: a new slot disagrees with a known fact.
        for key in ("destination", "start_date", "end_date", "travelers", "budget"):
            if key in slots and key in facts and str(slots[key]) != str(facts[key]):
                return _refuse(facts, f"{FIELD_LABELS.get(key, key)}与之前提供的信息不一致")

        merged = dict(facts)
        merged.update(slots)

        # FR-009: hard date/budget constraints.
        if _end_before_start(merged):
            return _refuse(facts, "结束日期早于出发日期")
        budget = slots.get("budget")
        if isinstance(budget, (int, float)) and budget < 0:
            return _refuse(facts, "预算不能为负数")

        # revise / save require an existing itinerary.
        if action in ("revise", "save") and itinerary is None:
            return _ask(merged, "还没有可保存或修改的日程，请先描述您的出行计划。")

        # FR-003: generate requires all required fields.
        if action == "generate":
            missing = [field for field in REQUIRED_FIELDS if not merged.get(field)]
            if missing:
                label = FIELD_LABELS[missing[0]]
                return _ask(merged, f"还缺少{label}，请补充后再生成。")

        return {"facts": merged}

    return _validate


def _refuse(facts: dict[str, Any], conflict: str) -> dict[str, Any]:
    return {
        "facts": facts,
        "action": "ask",
        "conflict": conflict,
        "response": f"检测到信息冲突：{conflict}，请再确认。",
    }


def _ask(facts: dict[str, Any], response: str) -> dict[str, Any]:
    return {"facts": facts, "action": "ask", "response": response}