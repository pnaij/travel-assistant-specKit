"""JSON parsing helper shared by agent nodes."""

from __future__ import annotations

import json
from typing import Any, cast


def extract_json_object(text: str) -> dict[str, Any]:
    """Extract the first JSON object from LLM output, tolerating fences/prose."""
    trimmed = text.strip()
    if trimmed.startswith("```"):
        trimmed = trimmed.strip("`")
    start = trimmed.find("{")
    end = trimmed.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError("No JSON object found in model output")
    return cast(dict[str, Any], json.loads(trimmed[start : end + 1]))
