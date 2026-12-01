"""LangGraph state machine for conversational itinerary planning."""

from __future__ import annotations

from typing import Any, TypedDict, cast

from langgraph.graph import END, START, StateGraph

from ..models.itinerary import Itinerary
from ..services.llm import ChatModel
from ..services.map import MapService
from ..services.weather import WeatherService
from ._encoding import extract_json_object
from .revise import build_revise_node
from .save import save_node

_REQUIRED_FIELDS = ("destination", "start_date", "end_date", "travelers")

_FIELD_LABELS = {
    "destination": "目的地",
    "start_date": "出发日期",
    "end_date": "结束日期",
    "travelers": "同行人数",
}

_EXTRACT_SYSTEM = (
    "你是行程规划助手。分析用户最新一条消息，输出一个 JSON 对象，"
    "包含字段：intent（取 plan/revise/save/off_topic 之一）、destination、"
    "start_date、end_date、travelers、interests、pace、budget。"
    "日期用 YYYY-MM-DD。若消息与行程规划无关（闲聊等），intent 置为 off_topic。"
)

_GENERATE_SYSTEM = (
    "你是行程规划助手。根据给定的行程要素，输出一个 JSON 对象作为行程，"
    "包含字段：destination、start_date、end_date、travelers、budget、"
    "preferences（含 interests、pace、budget、special_needs）、"
    "days（数组，每项含 date、accommodation、activities，"
    "activity 含 name、type、start_time、end_time、notes）。"
)


class PlannerState(TypedDict, total=False):
    """Working state of the planning graph."""

    facts: dict[str, Any]
    itinerary: Itinerary | None
    user_input: str
    response: str
    intent: str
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
        builder.add_node("extract", self._extract)
        builder.add_node("clarify", self._clarify)
        builder.add_node("generate", self._generate)
        builder.add_node("off_topic", self._off_topic)
        builder.add_node("revise", build_revise_node(self._llm))  # type: ignore[arg-type]
        builder.add_node("save", save_node)  # type: ignore[type-var]
        builder.add_edge(START, "extract")
        builder.add_conditional_edges(
            "extract",
            self._route,
            {
                "clarify": "clarify",
                "generate": "generate",
                "off_topic": "off_topic",
                "revise": "revise",
                "save": "save",
            },
        )
        for node in ("clarify", "generate", "off_topic", "revise", "save"):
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

    def _extract(self, state: PlannerState) -> dict[str, Any]:
        raw = self._llm.invoke(
            [
                {"role": "system", "content": _EXTRACT_SYSTEM},
                {"role": "user", "content": state["user_input"]},
            ]
        )
        data = extract_json_object(raw)
        intent = str(data.get("intent", "plan"))
        incoming = {
            key: data[key]
            for key in (
                "destination",
                "start_date",
                "end_date",
                "travelers",
                "interests",
                "pace",
                "budget",
            )
            if data.get(key) not in (None, "", [])
        }
        facts = dict(state.get("facts", {}))
        conflict: str | None = None
        for key in ("start_date", "end_date", "travelers"):
            if key in incoming and key in facts and str(incoming[key]) != str(facts[key]):
                conflict = f"{_FIELD_LABELS.get(key, key)}与之前提供的信息不一致"
                break
        facts.update(incoming)
        return {"facts": facts, "intent": intent, "conflict": conflict}

    def _route(self, state: PlannerState) -> str:
        intent = state.get("intent", "plan")
        if intent == "off_topic":
            return "off_topic"
        if intent == "save":
            return "save"
        if intent == "revise":
            return "revise"
        if state.get("conflict"):
            return "clarify"
        missing = [field for field in _REQUIRED_FIELDS if not state.get("facts", {}).get(field)]
        return "clarify" if missing else "generate"

    def _clarify(self, state: PlannerState) -> dict[str, Any]:
        conflict = state.get("conflict")
        if conflict:
            return {"response": f"检测到信息冲突：{conflict}，请再确认一下。"}
        missing = [field for field in _REQUIRED_FIELDS if not state.get("facts", {}).get(field)]
        field = missing[0] if missing else "destination"
        label = _FIELD_LABELS.get(field, field)
        return {"response": f"好的。请问您的{label}是什么？这能帮我安排合适的行程。"}

    def _generate(self, state: PlannerState) -> dict[str, Any]:
        facts = state.get("facts", {})
        raw = self._llm.invoke(
            [
                {"role": "system", "content": _GENERATE_SYSTEM},
                {"role": "user", "content": f"行程要素：{facts}"},
            ]
        )
        data = extract_json_object(raw)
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

        weather = self._weather.current(itinerary.destination)
        self._map.coordinates(itinerary.destination)
        summary = summarize_itinerary(itinerary)
        if weather and weather.get("temp_C") not in (None, ""):
            summary += f"当前{itinerary.destination}气温约 {weather.get('temp_C')}°C。"
        return {"itinerary": itinerary, "response": summary}

    def _off_topic(self, state: PlannerState) -> dict[str, Any]:
        del state  # not used
        return {
            "response": "这看起来和行程规划无关，我们先回到行程安排吧。"
            "请问您的目的地和出行日期是什么？"
        }


def summarize_itinerary(itinerary: Itinerary) -> str:
    """Produce a one-line summary of a generated itinerary."""
    day_count = len(itinerary.days) or (
        itinerary.end_date.toordinal() - itinerary.start_date.toordinal() + 1
    )
    return (
        f"已为您规划 {itinerary.destination} {day_count} 天行程"
        f"（{itinerary.start_date} 至 {itinerary.end_date}，{itinerary.travelers} 人）。"
    )
