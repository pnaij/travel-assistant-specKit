"""Unit tests for itinerary revision (FR-005, FR-009 hard constraints)."""

from __future__ import annotations

import json

import pytest
from helpers import EXTRACT_REVISE, GENERATED_ITINERARY
from pydantic import ValidationError

from travel_assistant_speckit.models.itinerary import Itinerary


def test_revise_node_reports_diff(make_planner):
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

    result = planner.process({}, existing, "第二天太赶了")

    assert result["itinerary"] is not None
    assert len(result["itinerary"].days) == 1
    assert "已减少行程天数" in result["response"]


def test_hard_constraint_violation_rejected():
    bad = dict(GENERATED_ITINERARY, start_date="2026-12-12", end_date="2026-12-10")

    with pytest.raises(ValidationError):
        Itinerary.model_validate(bad)
