"""Domain exception hierarchy for the travel assistant."""

from __future__ import annotations


class TravelAssistantError(Exception):
    """Base class for all domain errors."""


class ConfigurationError(TravelAssistantError):
    """Raised when required environment configuration is missing."""


class ConversationNotFoundError(TravelAssistantError):
    """Raised when a conversation does not exist."""


class ConflictError(TravelAssistantError):
    """Raised when an operation conflicts with the current state."""


class ExternalServiceError(TravelAssistantError):
    """Raised when an external dependency (weather/map/LLM) is unavailable."""
