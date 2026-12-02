"""LLM access via LangChain (DeepSeek), provider-agnostic through a protocol."""

from __future__ import annotations

from typing import Any, Protocol


class ChatModel(Protocol):
    """A minimal chat-model contract that the agent depends on."""

    def invoke(self, messages: list[dict[str, str]]) -> str:
        """Return assistant text for the given chat messages."""
        ...


class DeepSeekChatModel:
    """LangChain ``ChatDeepSeek``-backed model (lazily imported)."""

    def __init__(
        self,
        api_key: str,
        model: str = "deepseek-chat",
        api_base: str | None = None,
    ) -> None:
        if not api_key:
            raise ValueError("DEEPSEEK_API_KEY is required")
        self._api_key = api_key
        self._model = model
        self._api_base = api_base or None
        self._client: Any | None = None  # external LangChain client; typed loosely at the boundary

    def invoke(self, messages: list[dict[str, str]]) -> str:
        if self._client is None:
            from langchain_deepseek import ChatDeepSeek

            kwargs: dict[str, Any] = {"model": self._model, "api_key": self._api_key}
            if self._api_base:
                kwargs["api_base"] = self._api_base
            self._client = ChatDeepSeek(**kwargs)
        reply = self._client.invoke(messages)
        return str(reply.content)


def build_llm(api_key: str, model: str, api_base: str | None = None) -> ChatModel:
    """Return the configured chat model, if credentials are present.

    Returns a real DeepSeek model when ``api_key`` is configured, otherwise
    raises so the caller can supply a fake in tests.
    """
    return DeepSeekChatModel(api_key=api_key, model=model, api_base=api_base)