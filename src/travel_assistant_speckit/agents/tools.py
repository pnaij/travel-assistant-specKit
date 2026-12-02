"""Tool adapters for external services used by the agent."""

from __future__ import annotations

from typing import Any

from ..services.map import MapService
from ..services.weather import WeatherService


def get_coordinates(destination: str, map_service: MapService) -> tuple[float, float] | None:
    """Return (longitude, latitude) for a destination, or ``None``."""
    return map_service.coordinates(destination)


def get_weather(
    destination: str,
    map_service: MapService,
    weather_service: WeatherService,
) -> dict[str, Any] | None:
    """Resolve a destination to coordinates and return current weather, or ``None``."""
    coordinates = get_coordinates(destination, map_service)
    if coordinates is None:
        return None
    longitude, latitude = coordinates
    return weather_service.current((latitude, longitude))


def get_distance(
    origin: str,
    target: str,
    map_service: MapService,
) -> dict[str, Any] | None:
    """Return straight-line distance in kilometres, or ``None`` if unresolvable."""
    meters = map_service.distance_meters(origin, target)
    if meters is None:
        return None
    return {"km": round(meters / 1000, 1)}