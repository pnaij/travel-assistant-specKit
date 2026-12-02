"""Itinerary save node (persists only; confirmation text comes from ``decide``)."""

from __future__ import annotations

from typing import Any

from ..models.itinerary import ItineraryStatus


def save_node(state: dict[str, Any]) -> dict[str, Any]:
    """Mark the current itinerary as saved.

    The confirmation reply is produced by the ``decide`` node; this node only
    performs the persistence side effect.
    """
    itinerary = state.get("itinerary")
    if itinerary is None:
        return {"response": "还没有可保存的日程，请先完成规划。"}
    saved = itinerary.model_copy(update={"status": ItineraryStatus.SAVED})
    return {"itinerary": saved}