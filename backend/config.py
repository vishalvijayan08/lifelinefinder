"""Validated settings for the LifelineFinder API."""
from functools import lru_cache
import os
from pathlib import Path

from dotenv import load_dotenv
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env", encoding="utf-8-sig")


def _env_value(name: str, default: str = "") -> str:
    """Read environment text without accidental wrapping quotes or padding."""
    value = os.getenv(name, default).strip()
    while len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
        value = value[1:-1].strip()
    return value


class Settings(BaseModel):
    app_name: str = Field(default="LifelineFinder API", min_length=1)
    frontend_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173", min_length=1
    )
    firebase_service_account_path: str = Field(default="backend/serviceAccountKey.json")
    public_app_url: str = Field(default="https://lifelinefinder.firebaseapp.com")

    @property
    def service_account_file(self) -> Path:
        path = Path(self.firebase_service_account_path).expanduser()
        if path.is_absolute():
            return path.resolve()
        if path.parts and path.parts[0].lower() == "backend":
            return (BASE_DIR.parent / path).resolve()

        backend_relative = (BASE_DIR / path).resolve()
        project_relative = (BASE_DIR.parent / path).resolve()
        if backend_relative.is_file():
            return backend_relative
        if project_relative.is_file():
            return project_relative
        if path.name == "serviceAccountKey.json":
            return (BASE_DIR / path.name).resolve()
        return project_relative

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.frontend_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings(
        app_name=_env_value("APP_NAME", "LifelineFinder API"),
        frontend_origins=_env_value(
            "FRONTEND_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ),
        firebase_service_account_path=_env_value(
            "FIREBASE_SERVICE_ACCOUNT_PATH", "backend/serviceAccountKey.json"
        ),
        public_app_url=_env_value("PUBLIC_APP_URL", "https://lifelinefinder.firebaseapp.com").rstrip("/"),
    )
