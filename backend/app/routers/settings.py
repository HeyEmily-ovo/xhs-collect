"""Settings, local storage cleanup & BYOK LLM connection test routes."""

from __future__ import annotations

import shutil
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

from app.models import ClearLocalDataRequest, LlmTestRequest, SettingsUpdateRequest
from app.services.ai_service import AiServiceError

router = APIRouter(prefix="/api/settings", tags=["settings"])


def _dir_stats(directory: Path) -> tuple[int, int]:
    """Return (file_count, total_bytes) recursively for a directory."""
    if not directory.exists():
        return 0, 0
    count = 0
    total_bytes = 0
    for item in directory.rglob("*"):
        if item.is_file():
            count += 1
            try:
                total_bytes += item.stat().st_size
            except OSError:
                pass
    return count, total_bytes


def _clear_directory_contents(directory: Path) -> tuple[int, int]:
    """Delete all children inside a directory without deleting the root directory itself."""
    if not directory.exists():
        return 0, 0
    files_removed, bytes_freed = _dir_stats(directory)
    for child in list(directory.iterdir()):
        try:
            if child.is_dir():
                shutil.rmtree(child, ignore_errors=True)
            else:
                child.unlink(missing_ok=True)
        except OSError:
            pass
    return files_removed, bytes_freed


@router.get("")
def get_settings(request: Request):
    return request.app.state.container.settings.get_all(mask_secrets=True)


@router.patch("")
def update_settings(body: SettingsUpdateRequest, request: Request):
    c = request.app.state.container
    patch = body.model_dump(exclude_none=True)
    old_db_path = c.settings.db_path
    updated = c.settings.update(patch)
    if c.settings.db_path != old_db_path:
        c.db.switch_path(c.settings.db_path)
    return updated


@router.get("/storage-summary")
def storage_summary(request: Request):
    c = request.app.state.container
    counts = c.db.get_storage_counts()
    media_files, media_bytes = _dir_stats(c.settings.media_dir)
    export_files, export_bytes = _dir_stats(c.settings.export_dir)
    db_bytes = c.settings.db_path.stat().st_size if c.settings.db_path.is_file() else 0
    return {
        "counts": counts,
        "media_files": media_files,
        "media_bytes": media_bytes,
        "export_files": export_files,
        "export_bytes": export_bytes,
        "db_bytes": db_bytes,
        "total_bytes": media_bytes + export_bytes + db_bytes,
    }


@router.post("/clear-data")
def clear_local_data(body: ClearLocalDataRequest, request: Request):
    c = request.app.state.container
    if not any([
        body.clear_notes,
        body.clear_media_files,
        body.clear_boards,
        body.clear_trends,
        body.clear_sync_jobs,
        body.clear_exports,
    ]):
        raise HTTPException(status_code=400, detail="请至少勾选一项要清理的本地数据。")

    c.media_service.stop()

    media_files_removed = 0
    media_bytes_freed = 0
    if body.clear_media_files:
        media_files_removed, media_bytes_freed = _clear_directory_contents(c.settings.media_dir)

    export_files_removed = 0
    export_bytes_freed = 0
    if body.clear_exports:
        export_files_removed, export_bytes_freed = _clear_directory_contents(c.settings.export_dir)

    db_deleted = c.db.clear_data(
        clear_notes=body.clear_notes,
        clear_media_records_status=body.clear_media_files,
        clear_boards=body.clear_boards,
        clear_trends=body.clear_trends,
        clear_sync_jobs=body.clear_sync_jobs,
    )

    return {
        "ok": True,
        "deleted": db_deleted,
        "media_files_removed": media_files_removed,
        "export_files_removed": export_files_removed,
        "freed_bytes": media_bytes_freed + export_bytes_freed,
    }


@router.post("/test-llm")
def test_llm_connection(body: LlmTestRequest, request: Request):
    try:
        return request.app.state.container.ai_service.test_connection(
            overrides=body.model_dump(exclude_none=True)
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
