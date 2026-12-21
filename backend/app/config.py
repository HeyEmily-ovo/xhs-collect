"""Application configuration, paths, and persistent settings."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from loguru import logger

APP_NAME = "xhs-collect"


def _default_config_root() -> Path:
    env_dir = os.environ.get("XHS_COLLECT_CONFIG_DIR")
    if env_dir:
        return Path(env_dir)
    appdata = os.environ.get("APPDATA")
    if appdata:
        return Path(appdata) / APP_NAME
    return Path.home() / f".{APP_NAME}"


def _default_data_dir() -> Path:
    env_dir = os.environ.get("XHS_COLLECT_DATA_DIR")
    if env_dir:
        return Path(env_dir)
    docs = Path.home() / "Documents"
    if docs.exists():
        return docs / APP_NAME
    return _default_config_root() / "data"


DEFAULT_SETTINGS: dict[str, Any] = {
    "data_dir": "",
    "media_dir": "",
    "auto_download_images": True,
    "auto_download_videos": False,
    "auto_download_live_photos": True,
    "fetch_comments_on_save": True,
    "comment_limit": 20,
    "rate_limit_min_sec": 1.5,
    "rate_limit_max_sec": 3.0,
    "clipboard_monitor_enabled": False,
    "theme": "light",
    "font_scale": "normal",
    "llm_provider": "openai_compatible",
    "llm_base_url": "https://api.deepseek.com/v1",
    "llm_model": "deepseek-chat",
    "llm_api_key": "",
    "llm_vision_enabled": False,
}


class SettingsManager:
    """Manages local JSON configuration and resolves SQLite / media paths."""

    def __init__(self, config_root: Path | None = None) -> None:
        self.config_root = config_root or _default_config_root()
        self.config_root.mkdir(parents=True, exist_ok=True)
        self.settings_file = self.config_root / "settings.json"
        self.cookie_file = self.config_root / "session.json"
        self._settings = self._load_settings()

    def _load_settings(self) -> dict[str, Any]:
        merged = dict(DEFAULT_SETTINGS)
        if self.settings_file.exists():
            try:
                raw = json.loads(self.settings_file.read_text(encoding="utf-8-sig"))
                if isinstance(raw, dict):
                    merged.update(raw)
            except Exception as exc:
                logger.warning(f"Failed to read settings.json, using defaults: {exc}")
        if not merged.get("data_dir"):
            merged["data_dir"] = str(_default_data_dir())
        if not merged.get("media_dir"):
            merged["media_dir"] = str(Path(merged["data_dir"]) / "media")
        return merged

    def save(self) -> None:
        self.config_root.mkdir(parents=True, exist_ok=True)
        self.settings_file.write_text(
            json.dumps(self._settings, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def get_all(self, *, mask_secrets: bool = False) -> dict[str, Any]:
        data = dict(self._settings)
        if mask_secrets:
            key = str(data.get("llm_api_key") or "")
            data["llm_api_key_configured"] = bool(key)
            if len(key) > 8:
                data["llm_api_key"] = f"{key[:4]}****{key[-4:]}"
            elif key:
                data["llm_api_key"] = "****"
        return data

    def get(self, key: str, default: Any = None) -> Any:
        return self._settings.get(key, default)

    def update(self, patch: dict[str, Any]) -> dict[str, Any]:
        old_data_dir = self._settings.get("data_dir")
        old_media_dir = self._settings.get("media_dir")
        for key, value in patch.items():
            if key not in DEFAULT_SETTINGS:
                continue
            # Do not overwrite stored API key with masked placeholder
            if key == "llm_api_key" and isinstance(value, str) and "****" in value:
                continue
            self._settings[key] = value

        # Keep media_dir synced if user changed data_dir without specifying custom media_dir
        new_data_dir = self._settings.get("data_dir")
        if (
            "data_dir" in patch
            and "media_dir" not in patch
            and old_data_dir
            and old_media_dir == str(Path(old_data_dir) / "media")
        ):
            self._settings["media_dir"] = str(Path(new_data_dir) / "media")

        Path(self.data_dir).mkdir(parents=True, exist_ok=True)
        Path(self.media_dir).mkdir(parents=True, exist_ok=True)
        self.save()
        return self.get_all(mask_secrets=True)

    @property
    def data_dir(self) -> Path:
        p = Path(self._settings["data_dir"])
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def media_dir(self) -> Path:
        p = Path(self._settings["media_dir"])
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def export_dir(self) -> Path:
        p = self.data_dir / "exports"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def db_path(self) -> Path:
        return self.data_dir / "xhs_collect.db"

    def load_session(self) -> dict[str, Any]:
        if not self.cookie_file.exists():
            return {}
        try:
            data = json.loads(self.cookie_file.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    def save_session(self, session_data: dict[str, Any]) -> None:
        self.config_root.mkdir(parents=True, exist_ok=True)
        self.cookie_file.write_text(
            json.dumps(session_data, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def clear_session(self) -> None:
        if self.cookie_file.exists():
            self.cookie_file.unlink(missing_ok=True)
