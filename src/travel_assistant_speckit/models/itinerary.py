"""Itinerary domain models."""

from __future__ import annotations

from datetime import date, time
from enum import StrEnum
from uuid import UUID, uuid4

from pydantic import BaseModel, Field, field_validator, model_validator


class ActivityType(StrEnum):
    ATTRACTION = "attraction"
    DINING = "dining"
    TRANSPORT = "transport"
    ACCOMMODATION = "accommodation"


class Pace(StrEnum):
    RELAXED = "relaxed"
    BALANCED = "balanced"
    TIGHT = "tight"


class ItineraryStatus(StrEnum):
    DRAFT = "draft"
    SAVED = "saved"


class Activity(BaseModel):
    """A single attraction or activity within a day plan."""

    name: str
    type: ActivityType
    start_time: time | None = None
    end_time: time | None = None
    notes: str | None = None

    @field_validator("name")
    @classmethod
    def _name_non_empty(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Activity name must be non-empty")
        return value

    @model_validator(mode="after")
    def _end_after_start(self) -> Activity:
        if self.start_time is not None and self.end_time is not None:
            if self.end_time <= self.start_time:
                raise ValueError("Activity end_time must be after start_time")
        return self


class DayPlan(BaseModel):
    """The plan for a single day of a trip."""

    date: date
    activities: list[Activity] = Field(default_factory=list)
    accommodation: str | None = None


class Preference(BaseModel):
    """User-expressed trip constraints."""

    interests: list[str] = Field(default_factory=list)
    pace: Pace | None = None
    budget: float | None = None
    special_needs: list[str] = Field(default_factory=list)

    @field_validator("budget")
    @classmethod
    def _budget_non_negative(cls, value: float | None) -> float | None:
        if value is not None and value < 0:
            raise ValueError("Budget must be non-negative")
        return value


class Itinerary(BaseModel):
    """A complete trip itinerary."""

    id: UUID = Field(default_factory=uuid4, frozen=True)
    destination: str
    start_date: date
    end_date: date
    travelers: int
    budget: float | None = None
    preferences: Preference = Field(default_factory=Preference)
    days: list[DayPlan] = Field(default_factory=list)
    status: ItineraryStatus = ItineraryStatus.DRAFT

    @field_validator("destination")
    @classmethod
    def _destination_non_empty(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Destination must be non-empty")
        return value

    @field_validator("travelers")
    @classmethod
    def _travelers_positive(cls, value: int) -> int:
        if value < 1:
            raise ValueError("Travelers must be at least 1")
        return value

    @field_validator("budget")
    @classmethod
    def _budget_non_negative(cls, value: float | None) -> float | None:
        if value is not None and value < 0:
            raise ValueError("Budget must be non-negative")
        return value

    @model_validator(mode="after")
    def _end_after_start(self) -> Itinerary:
        if self.end_date < self.start_date:
            raise ValueError("Itinerary end_date must be >= start_date")
        return self

    @model_validator(mode="after")
    def _days_in_range(self) -> Itinerary:
        for day in self.days:
            if day.date < self.start_date or day.date > self.end_date:
                raise ValueError("DayPlan date must fall within the itinerary date range")
        return self
