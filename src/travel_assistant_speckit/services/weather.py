"""Weather service backed by the QWeather (和风天气) Web API."""

from __future__ import annotations

from typing import Any, Protocol

import httpx


class WeatherService(Protocol):
    """Weather lookup abstraction; never raises, returns ``None`` on failure."""

    def current(self, coordinates: tuple[float, float]) -> dict[str, Any] | None:
        """Return current conditions at ``(latitude, longitude)``, or ``None``."""
        ...


class QWeatherWeather:
    """Fetches current conditions from QWeather's realtime weather endpoint."""

    def __init__(
        self,
        api_key: str,
        base_url: str = "",
        timeout: float = 5.0,
    ) -> None:
        self._api_key = api_key
        self._base_url = _normalize_base_url(base_url)
        self._timeout = timeout

    def current(self, coordinates: tuple[float, float]) -> dict[str, Any] | None:
        if not self._api_key or not self._base_url:
            return None
        latitude, longitude = coordinates
        try:
            response = httpx.get(
                f"{self._base_url}/weather/v1/current/{latitude:.2f}/{longitude:.2f}",
                headers={"X-QW-Api-Key": self._api_key},
                timeout=self._timeout,
            )
            response.raise_for_status()
            payload = response.json()
            temperature = payload.get("temperature") or {}
            condition = payload.get("condition") or {}
            return {
                "temp_C": temperature.get("value"),
                "text": condition.get("text"),
                "code": condition.get("code"),
            }
        except (httpx.HTTPError, ValueError, AttributeError):
            return None


def _normalize_base_url(base_url: str) -> str:
    base_url = base_url.strip().rstrip("/")
    if not base_url:
        return ""
    if base_url.startswith(("http://", "https://")):
        return base_url
    return f"https://{base_url}"