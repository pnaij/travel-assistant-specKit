"""Model-centered ``decide`` node: one LLM call decides the whole turn."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from ..services.llm import ChatModel
from .decision import parse_decision

_DECIDE_SYSTEM = (
    "你是行程规划助手。根据当前已收集的信息与用户最新消息，输出一个 JSON 对象："
    '{"action": "...", "reply": "...", "slots": {...}}。'
    "action 取 ask / generate / revise / save / off_topic 之一：ask 表示需继续追问缺失信息；"
    "generate 表示信息已齐全、可以生成日程；revise 表示修改已有日程；save 表示保存已有日程；"
    "off_topic 表示与行程无关。reply 是给用户的自然中文回复。"
    "slots 仅含本轮新确认的字段，可选 destination / start_date / end_date / travelers / "
    "interests / pace / budget；日期用 YYYY-MM-DD。"
)


def build_decide_node(llm: ChatModel) -> Callable[[dict[str, Any]], dict[str, Any]]:
    """Return a LangGraph node that produces a single-turn decision."""

    def _decide(state: dict[str, Any]) -> dict[str, Any]:
        facts = state.get("facts", {})
        itinerary = state.get("itinerary")
        lines = [f"当前已收集信息：{facts or '无'}"]
        if itinerary is not None:
            lines.append(f"当前已有日程：{itinerary.model_dump_json()}")
        lines.append(f"用户消息：{state.get('user_input', '')}")

        raw = llm.invoke(
            [
                {"role": "system", "content": _DECIDE_SYSTEM},
                {"role": "user", "content": "\n".join(lines)},
            ]
        )
        decision = parse_decision(raw)
        return {
            "action": decision.action,
            "response": decision.reply,
            "slots": decision.as_slots_dict(),
        }

    return _decide