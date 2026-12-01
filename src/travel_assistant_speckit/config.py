"""Environment configuration loaded from environment variables / ``.env``."""

from __future__ import annotations

import os
from dataclasses import dataclass

from dotenv import load_dotenv

load_dotenv()


@dataclass(frozen=True)
class Settings:
    """Application settings sourced exclusively from the environment."""

    deepseek_api_key: str
    deepseek_model: str
    deepseek_base_url: str
    amap_key: str
    data_dir: str

    @classmethod
    def from_env(cls) -> Settings:
        return cls(
            deepseek_api_key=os.getenv("DEEPSEEK_API_KEY", ""),
            deepseek_model=os.getenv("DEEPSEEK_MODEL", "deepseek-chat"),
            deepseek_base_url=os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com"),
            amap_key=os.getenv("AMAP_KEY", ""),
            data_dir=os.getenv("DATA_DIR", "data"),
        )


def get_settings() -> Settings:
    """Build settings from the current environment."""
    return Settings.from_env()
