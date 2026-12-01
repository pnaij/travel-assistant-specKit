"""Itinerary text export formatting."""

from __future__ import annotations

from ..models.itinerary import Itinerary


def itinerary_to_text(itinerary: Itinerary) -> str:
    """Render an itinerary as a human-readable, copyable Markdown text block."""
    lines = [
        f"# {itinerary.destination} 行程",
        f"- 日期：{itinerary.start_date} 至 {itinerary.end_date}",
        f"- 同行人数：{itinerary.travelers}",
    ]
    if itinerary.budget is not None:
        lines.append(f"- 预算：{itinerary.budget}")
    for day in itinerary.days:
        lines.append(f"\n## {day.date}")
        if day.accommodation:
            lines.append(f"- 住宿：{day.accommodation}")
        for activity in day.activities:
            time_range = ""
            if activity.start_time:
                time_range = f"{activity.start_time}"
                if activity.end_time:
                    time_range += f"–{activity.end_time}"
                time_range += " "
            note = f"（{activity.notes}）" if activity.notes else ""
            lines.append(f"- {time_range}{activity.name}{note}")
    return "\n".join(lines) + "\n"
