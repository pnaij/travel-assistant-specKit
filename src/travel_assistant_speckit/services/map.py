"""Map service backed by the Amap (高德) Web Service API."""

from __future__ import annotations

import math
from typing import Protocol

import httpx


class MapService(Protocol):
    """Map abstraction; every method degrades to ``None`` on failure."""

    def coordinates(self, address: str) -> tuple[float, float] | None:
        """Return (lng, lat) for an address, or ``None`` if unknown."""
        ...

    def distance_meters(self, origin: str, destination: str) -> float | None:
        """Return great-circle distance in meters, or ``None`` if unresolvable."""
        ...


class AmapService:
    """Amap geocoding backed by the Web Service ``geocode/geo`` endpoint."""

    def __init__(self, api_key: str, timeout: float = 5.0) -> None:
        self._api_key = api_key
        self._timeout = timeout

    def coordinates(self, address: str) -> tuple[float, float] | None:
        if not self._api_key:
            return None
        try:
            response = httpx.get(
                "https://restapi.amap.com/v3/geocode/geo",
                params={"address": address, "key": self._api_key},
                timeout=self._timeout,
            )
            response.raise_for_status()
            geocodes = response.json().get("geocodes", [])
            if not geocodes:
                return None
            location = geocodes[0].get("location")
            if not location:
                return None
            lng, lat = location.split(",")
            return float(lng), float(lat)
        except (httpx.HTTPError, ValueError, AttributeError):
            return None

    def distance_meters(self, origin: str, destination: str) -> float | None:
        origin_coords = self.coordinates(origin)
        destination_coords = self.coordinates(destination)
        if origin_coords is None or destination_coords is None:
            return None
        return _haversine_meters(origin_coords, destination_coords)


def _haversine_meters(a: tuple[float, float], b: tuple[float, float]) -> float:
    lng1, lat1 = a
    lng2, lat2 = b
    radius = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    inner = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlng / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(inner))
