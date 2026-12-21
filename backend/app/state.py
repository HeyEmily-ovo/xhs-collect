"""Application state container wiring config, DB, and services."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional

from app.config import SettingsManager
from app.database import Database
from app.services.ai_service import AiService
from app.services.export_service import ExportService
from app.services.media_service import MediaDownloadService
from app.services.xhs_service import XhsService
from xhs_client import XhsAdapter


@dataclass
class AppContainer:
    settings: SettingsManager
    db: Database
    media_service: MediaDownloadService
    xhs_service: XhsService
    export_service: ExportService
    ai_service: AiService

    @classmethod
    def create(
        cls,
        *,
        config_root: Optional[Path] = None,
        adapter_factory: Optional[Callable[..., XhsAdapter]] = None,
    ) -> "AppContainer":
        settings = SettingsManager(config_root=config_root)
        db = Database(settings.db_path)
        media_service = MediaDownloadService(db=db, settings=settings)
        xhs_service = XhsService(
            db=db,
            settings=settings,
            media_service=media_service,
            adapter_factory=adapter_factory,
        )
        export_service = ExportService(settings=settings)
        ai_service = AiService(settings=settings)
        return cls(
            settings=settings,
            db=db,
            media_service=media_service,
            xhs_service=xhs_service,
            export_service=export_service,
            ai_service=ai_service,
        )
