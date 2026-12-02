"""Unit tests for the QWeather weather service."""

from __future__ import annotations

import httpx

from travel_assistant_speckit.services.weather import QWeatherWeather

OK_PAYLOAD = {
    "temperature": {"value": 7.17, "unit": "°C"},
    "condition": {"text": "晴", "code": "100"},
}


def test_current_returns_normalized_fields(monkeypatch):
    captured = {}

    def fake_get(url, **kwargs):
        captured["url"] = url
        captured["headers"] = kwargs["headers"]
        return httpx.Response(200, json=OK_PAYLOAD, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx, "get", fake_get)

    service = QWeatherWeather(api_key="secret", base_url="https://host.qweatherapi.com")
    result = service.current((39.9042, 116.4074))

    assert result == {"temp_C": 7.17, "text": "晴", "code": "100"}
    assert captured["url"] == "https://host.qweatherapi.com/weather/v1/current/39.90/116.41"
    assert captured["headers"] == {"X-QW-Api-Key": "secret"}


def test_current_normalizes_base_url_scheme(monkeypatch):
    captured = {}

    def fake_get(url, **kwargs):
        captured["url"] = url
        return httpx.Response(200, json=OK_PAYLOAD, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx, "get", fake_get)

    QWeatherWeather(api_key="secret", base_url="host.qweatherapi.com").current((39.9, 116.4))

    assert captured["url"].startswith("https://host.qweatherapi.com/")


def test_current_without_credentials_returns_none(monkeypatch):
    called = []

    def fake_get(*args, **kwargs):
        called.append(True)
        return httpx.Response(200, json=OK_PAYLOAD, request=httpx.Request("GET", "x"))

    monkeypatch.setattr(httpx, "get", fake_get)

    no_key = QWeatherWeather(api_key="", base_url="https://host.qweatherapi.com")
    no_host = QWeatherWeather(api_key="secret", base_url="")

    assert no_key.current((1.0, 2.0)) is None
    assert no_host.current((1.0, 2.0)) is None
    assert called == []


def test_current_returns_none_on_http_error(monkeypatch):
    def raise_error(*args, **kwargs):
        raise httpx.ConnectError("boom")

    monkeypatch.setattr(httpx, "get", raise_error)

    assert QWeatherWeather(api_key="secret", base_url="https://host").current((1.0, 2.0)) is None