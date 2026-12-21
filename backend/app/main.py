"""FastAPI application factory."""

from __future__ import annotations

from pathlib import Path
from typing import Callable, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import auth, boards, media, notes, settings, sync, trends
from app.state import AppContainer
from xhs_client import XhsAdapter


def create_app(
    *,
    config_root: Optional[Path] = None,
    adapter_factory: Optional[Callable[..., XhsAdapter]] = None,
) -> FastAPI:
    app = FastAPI(title="xhs-collect Backend", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.state.container = AppContainer.create(
        config_root=config_root,
        adapter_factory=adapter_factory,
    )

    @app.get("/api/health")
    def health():
        return {
            "status": "ok",
            "version": "0.1.0",
            "data_dir": str(app.state.container.settings.data_dir),
            "media_dir": str(app.state.container.settings.media_dir),
        }

    app.include_router(auth.router)
    app.include_router(notes.router)
    app.include_router(boards.router)
    app.include_router(sync.router)
    app.include_router(trends.router)
    app.include_router(settings.router)
    app.include_router(media.router)
    return app


app = create_app()
