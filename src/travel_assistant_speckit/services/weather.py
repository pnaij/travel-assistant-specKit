"""Weather service backed by wttr.in (no API key required)."""

from __future__ import annotations

from typing import Any, Protocol
from urllib.parse import quote

import httpx


class WeatherService(Protocol):
    """Weather lookup abstraction; never raises, returns ``None`` on failure."""

    def current(self, location: str) -> dict[str, Any] | None:
        """Return current conditions for a location, or ``None`` if unavailable."""
        ...


class WttrInWeather:
    """Fetches current conditions from wttr.in's JSON endpoint."""

    def __init__(self, timeout: float = 5.0) -> None:
        self._timeout = timeout

    def current(self, location: str) -> dict[str, Any] | None:
        try:
            response = httpx.get(
                f"https://wttr.in/{quote(location)}",
                params={"format": "j1"},
                timeout=self._timeout,
            )
            response.raise_for_status()
            data = response.json()
            conditions = data.get("current_condition", [])
            return conditions[0] if conditions else None
        except (httpx.HTTPError, ValueError):
            return None
