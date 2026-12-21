"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import List

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


@dataclass(frozen=True)
class Settings:
    app_name: str = "InstaReach X API"
    app_version: str = "1.0.0"
    environment: str = os.getenv("ENVIRONMENT", "development")

    # Server
    host: str = os.getenv("HOST", "0.0.0.0")
    port: int = int(os.getenv("PORT", "8000"))
    public_base_url: str = os.getenv("PUBLIC_BASE_URL", "http://127.0.0.1:8000")

    # CORS
    allowed_origins: List[str] = field(
        default_factory=lambda: [
            origin.strip()
            for origin in os.getenv(
                "ALLOWED_ORIGINS",
                "http://localhost:3000,http://127.0.0.1:3000",
            ).split(",")
            if origin.strip()
        ]
    )

    # Security
    jwt_secret: str = os.getenv("JWT_SECRET", "dev-change-this-secret-in-production-irx-2026")
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = int(os.getenv("JWT_EXPIRE_MINUTES", "1440"))
    api_key: str = os.getenv("INSTAREACH_API_KEY", "")
    require_api_key: bool = os.getenv("REQUIRE_API_KEY", "false").lower() == "true"

    # Rate Limiting
    rate_limit_default: str = os.getenv("RATE_LIMIT_DEFAULT", "120/minute")
    rate_limit_campaigns: str = os.getenv("RATE_LIMIT_CAMPAIGNS", "20/minute")
    rate_limit_browser: str = os.getenv("RATE_LIMIT_BROWSER", "15/minute")

    # Database: Supabase PostgreSQL (preferred when configured) or local SQLite fallback
    supabase_url: str = os.getenv("SUPABASE_URL", "")
    supabase_service_role_key: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    database_url: str = os.getenv("DATABASE_URL", "")
    sqlite_path: str = os.getenv(
        "SQLITE_PATH",
        str(BASE_DIR / "data" / "instareach.db"),
    )

    # Campaign Rules
    min_target_views: int = 10_000
    max_target_views: int = 10_000_000
    simulation_tick_seconds: float = float(os.getenv("SIMULATION_TICK_SECONDS", "1.5"))

    # Browser Orchestration Guardrails
    max_browser_instances: int = int(os.getenv("MAX_BROWSER_INSTANCES", "5"))
    browser_headless: bool = os.getenv("BROWSER_HEADLESS", "true").lower() == "true"
    browser_executable_path: str = os.getenv("BROWSER_EXECUTABLE_PATH", "")

    @property
    def supabase_enabled(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)

    @property
    def local_test_page_url(self) -> str:
        return f"http://127.0.0.1:{self.port}/test-lab/reel-player"


settings = Settings()
