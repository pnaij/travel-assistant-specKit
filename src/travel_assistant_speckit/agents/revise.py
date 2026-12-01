"""Itinerary revision node."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from ..models.itinerary import Itinerary
from ..services.llm import ChatModel
from ._encoding import extract_json_object

_REVISE_SYSTEM = (
    "你是行程规划助手。根据用户对当前行程的修改要求，输出一个 JSON 对象，"
    "包含字段：itinerary（修改后的完整行程，结构与当前行程一致）、"
    "diff（用一句话说明本次改动）。"
)


def build_revise_node(llm: ChatModel) -> Callable[[dict[str, Any]], dict[str, Any]]:
    """Return a LangGraph node function that revises an existing itinerary."""

    def _revise(state: dict[str, Any]) -> dict[str, Any]:
        itinerary = state.get("itinerary")
        if itinerary is None:
            return {"response": "还没有可修改的行程，请先描述您的出行计划。"}
        raw = llm.invoke(
            [
                {"role": "system", "content": _REVISE_SYSTEM},
                {
                    "role": "user",
                    "content": (
                        f"当前行程：{itinerary.model_dump_json()}\n用户要求：{state['user_input']}"
                    ),
                },
            ]
        )
        data = extract_json_object(raw)
        new_itinerary = Itinerary.model_validate(data["itinerary"])
        return {"itinerary": new_itinerary, "response": str(data.get("diff", "已更新行程。"))}

    return _revise
