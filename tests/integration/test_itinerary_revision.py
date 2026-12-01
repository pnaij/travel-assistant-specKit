"""Integration test for the itinerary revision flow."""

from __future__ import annotations

import json

from helpers import EXTRACT_REVISE, GENERATED_ITINERARY

from travel_assistant_speckit.models.itinerary import Itinerary


def test_revise_flow_updates_itinerary(make_planner):
    revised = json.loads(json.dumps(GENERATED_ITINERARY))
    revised["days"] = revised["days"][:1]
    responses = {
        "修改要求": json.dumps(
            {"itinerary": revised, "diff": "已减少行程天数。"}, ensure_ascii=False
        ),
        "第二天太赶了": EXTRACT_REVISE,
    }
    planner, *_ = make_planner(responses)
    existing = Itinerary.model_validate(GENERATED_ITINERARY)

    result = planner.process({}, existing, "第二天太赶了，减少一个景点")

    assert result["itinerary"] is not None
    assert len(result["itinerary"].days) == 1
    assert "已减少行程天数" in result["response"]
