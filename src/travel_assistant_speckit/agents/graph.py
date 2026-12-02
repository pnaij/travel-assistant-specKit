"""LangGraph state machine: a model-centered agent with deterministic guardrails."""

from __future__ import annotations

from typing import Any, TypedDict, cast

from langgraph.graph import END, START, StateGraph

from ..models.itinerary import Itinerary
from ..services.llm import ChatModel
from ..services.map import MapService
from ..services.weather import WeatherService
from ._encoding import extract_json_object
from .decide import build_decide_node
from .revise import build_revise_node
from .save import save_node
from .tools import get_weather
from .validate import build_validate_node

_GENERATE_SYSTEM = (
    "你是行程规划助手。根据给定的行程要素，输出一个 JSON 对象，"
    "包含行程字段（destination、start_date、end_date、travelers、budget、preferences、days）"
    "以及 reply（给用户的自然中文行程摘要）。"
)


class PlannerState(TypedDict, total=False):
    """Working state of the planning graph."""

    facts: dict[str, Any]
    itinerary: Itinerary | None
    user_input: str
    action: str
    response: str
    slots: dict[str, Any]
    conflict: str | None


class TravelPlanner:
    """Compiled LangGraph planner; injectable LLM/weather/map for testing."""

    def __init__(
        self,
        llm: ChatModel,
        weather: WeatherService,
        map_service: MapService,
    ) -> None:
        self._llm = llm
        self._weather = weather
        self._map = map_service
        self._graph = self._build()

    def _build(self) -> Any:
        builder = StateGraph(PlannerState)
        builder.add_node("decide", build_decide_node(self._llm))  # type: ignore[call-overload]
        builder.add_node("validate", build_validate_node())  # type: ignore[call-overload]
        builder.add_node("generate", self._generate)
        builder.add_node("revise", build_revise_node(self._llm))  # type: ignore[arg-type]
        builder.add_node("save", save_node)  # type: ignore[type-var]
        builder.add_edge(START, "decide")
        builder.add_edge("decide", "validate")
        builder.add_conditional_edges(
            "validate",
            self._route,
            {
                "ask": END,
                "off_topic": END,
                "generate": "generate",
                "revise": "revise",
                "save": "save",
            },
        )
        for node in ("generate", "revise", "save"):
            builder.add_edge(node, END)
        return builder.compile()

    def process(
        self,
        facts: dict[str, Any],
        itinerary: Itinerary | None,
        user_input: str,
    ) -> dict[str, Any]:
        """Run one conversation turn and return the updated state."""
        return cast(
            dict[str, Any],
            self._graph.invoke({"facts": facts, "itinerary": itinerary, "user_input": user_input}),
        )

    def _route(self, state: PlannerState) -> str:
        return state.get("action", "ask")

    def _generate(self, state: PlannerState) -> dict[str, Any]:
        facts = state.get("facts", {})
        raw = self._llm.invoke(
            [
                {"role": "system", "content": _GENERATE_SYSTEM},
                {"role": "user", "content": f"行程要素：{facts}"},
            ]
        )
        data = extract_json_object(raw)
        reply = str(data.pop("reply", "") or "").strip()

        data["destination"] = data.get("destination", facts["destination"])
        data["start_date"] = data.get("start_date", facts["start_date"])
        data["end_date"] = data.get("end_date", facts["end_date"])
        data["travelers"] = data.get("travelers", facts["travelers"])
        if "budget" not in data and facts.get("budget") is not None:
            data["budget"] = facts["budget"]
        preferences = data.setdefault("preferences", {})
        preferences.setdefault("interests", facts.get("interests", []))
        preferences.setdefault("pace", facts.get("pace"))
        preferences.setdefault("budget", facts.get("budget"))
        itinerary = Itinerary.model_validate(data)

        weather = get_weather(itinerary.destination, self._map, self._weather)
        if weather and weather.get("temp_C") not in (None, ""):
            note = f"当前{itinerary.destination}气温约 {weather.get('temp_C')}°C。"
            reply = f"{reply} {note}".strip() if reply else note
        if not reply:
            reply = f"已为您规划 {itinerary.destination} 的行程。"
        return {"itinerary": itinerary, "response": reply}