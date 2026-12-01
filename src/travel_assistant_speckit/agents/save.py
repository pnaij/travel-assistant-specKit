"""Itinerary save node (deterministic; no LLM call)."""

from __future__ import annotations

from typing import Any

from ..models.itinerary import ItineraryStatus


def save_node(state: dict[str, Any]) -> dict[str, Any]:
    """Mark the current itinerary as saved and confirm to the user."""
    itinerary = state.get("itinerary")
    if itinerary is None:
        return {"response": "还没有可保存的行程，请先完成规划。"}
    saved = itinerary.model_copy(update={"status": ItineraryStatus.SAVED})
    return {"itinerary": saved, "response": "行程已保存。"}
