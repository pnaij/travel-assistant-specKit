"""Travel assistant package."""

from __future__ import annotations


def main() -> None:
    """Run the FastAPI backend via uvicorn (from ``.env`` configuration)."""
    import uvicorn

    uvicorn.run(
        "travel_assistant_speckit.api.app:create_app",
        host="127.0.0.1",
        port=8000,
        factory=True,
    )
