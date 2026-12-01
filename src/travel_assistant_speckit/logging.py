"""Structured JSON logging helpers.

Logs emit a single JSON line per event and MUST NOT carry message bodies,
credentials, or any personally identifiable information (FR-011). Only safe
fields (conversation_id, event type, timestamps) should be passed here.
"""

from __future__ import annotations

import json
import sys
from datetime import UTC, datetime
from typing import Any


def emit(event: str, **fields: Any) -> None:
    """Write one structured event as a JSON line to stderr.

    Args:
        event: A short event-type identifier (e.g. ``"unknown_event_skipped"``).
        **fields: Additional safe, non-PII fields to attach to the record.
    """
    record: dict[str, Any] = {
        "ts": datetime.now(UTC).isoformat(),
        "event": event,
        **fields,
    }
    sys.stderr.write(json.dumps(record, ensure_ascii=False, default=str) + "\n")
