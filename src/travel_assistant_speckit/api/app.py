"""FastAPI application factory for the travel assistant."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from ..agents.graph import TravelPlanner
from ..config import Settings, get_settings
from ..exceptions import ConflictError, ConversationNotFoundError, TravelAssistantError
from ..services.llm import ChatModel, build_llm
from ..services.map import AmapService, MapService
from ..services.weather import QWeatherWeather, WeatherService
from ..storage.jsonl import JsonlStore
from .routes import create_router


def _error_response(code: str, message: str, status: int) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={"error": {"code": code, "message": message}},
    )


def create_app(
    settings: Settings | None = None,
    llm: ChatModel | None = None,
    weather: WeatherService | None = None,
    map_service: MapService | None = None,
    store: JsonlStore | None = None,
) -> FastAPI:
    """Build the FastAPI app, injecting real or fake dependencies."""
    settings = settings or get_settings()
    store = store or JsonlStore(Path(settings.data_dir) / "conversations")
    llm = llm or build_llm(
        settings.deepseek_api_key,
        settings.deepseek_model,
        settings.deepseek_base_url,
    )
    weather = weather or QWeatherWeather(settings.qweather_api_key, settings.qweather_base_url)
    map_service = map_service or AmapService(settings.amap_key)
    planner = TravelPlanner(llm=llm, weather=weather, map_service=map_service)

    app = FastAPI(title="Travel Assistant")
    app.state.settings = settings
    app.state.store = store
    app.state.planner = planner
    app.state.facts = {}

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    _register_exception_handlers(app)
    app.include_router(create_router())
    return app


def _register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(ConversationNotFoundError)
    async def _not_found(_request: Request, exc: ConversationNotFoundError) -> JSONResponse:
        return _error_response("conversation_not_found", str(exc), 404)

    @app.exception_handler(ConflictError)
    async def _conflict(_request: Request, exc: ConflictError) -> JSONResponse:
        return _error_response("conflict", str(exc), 409)

    @app.exception_handler(TravelAssistantError)
    async def _domain(_request: Request, exc: TravelAssistantError) -> JSONResponse:
        return _error_response("domain_error", str(exc), 400)

    @app.exception_handler(RequestValidationError)
    async def _validation(_request: Request, exc: RequestValidationError) -> JSONResponse:
        return _error_response("validation_error", str(exc.errors()), 422)
