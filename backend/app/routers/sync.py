"""Sync jobs (likes, collections, creator) & media download queue routes."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from app.models import CreatorSyncRequest, MediaDownloadTriggerRequest, SyncUserNotesRequest
from xhs_client import XhsAdapterError, XhsAuthExpiredError, XhsRiskControlError

router = APIRouter(prefix="/api/sync", tags=["sync"])


@router.get("/jobs")
def list_sync_jobs(request: Request, limit: int = 30):
    return {"jobs": request.app.state.container.db.list_sync_jobs(limit=limit)}


@router.get("/jobs/{job_id}")
def get_sync_job(job_id: str, request: Request):
    job = request.app.state.container.db.get_sync_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="任务不存在")
    return job


@router.post("/likes")
def start_likes_sync(body: SyncUserNotesRequest, request: Request):
    try:
        return request.app.state.container.xhs_service.start_user_sync_job(
            "likes",
            incremental=body.incremental,
            max_pages=body.max_pages,
            fetch_detail=body.fetch_detail,
            fetch_comments=body.fetch_comments,
            auto_download_media=body.auto_download_media,
            cursor_checkpoint=body.cursor_checkpoint,
        )
    except XhsAuthExpiredError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except XhsRiskControlError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except XhsAdapterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/collections")
def start_collections_sync(body: SyncUserNotesRequest, request: Request):
    try:
        return request.app.state.container.xhs_service.start_user_sync_job(
            "collections",
            incremental=body.incremental,
            max_pages=body.max_pages,
            fetch_detail=body.fetch_detail,
            fetch_comments=body.fetch_comments,
            auto_download_media=body.auto_download_media,
            cursor_checkpoint=body.cursor_checkpoint,
        )
    except XhsAuthExpiredError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except XhsRiskControlError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except XhsAdapterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/xhs-boards")
def list_xhs_boards(request: Request):
    try:
        return {"boards": request.app.state.container.xhs_service.list_xhs_boards()}
    except XhsAuthExpiredError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except XhsRiskControlError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except XhsAdapterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/creator")
def start_creator_sync(body: CreatorSyncRequest, request: Request):
    try:
        return request.app.state.container.xhs_service.start_creator_sync_job(
            body.profile_url,
            max_notes=body.max_notes,
            fetch_detail=body.fetch_detail,
            auto_download_media=body.auto_download_media,
            board_id=body.board_id,
        )
    except XhsAuthExpiredError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except XhsRiskControlError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except XhsAdapterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/jobs/{job_id}/cancel")
def cancel_sync_job(job_id: str, request: Request):
    job = request.app.state.container.xhs_service.cancel_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="任务不存在")
    return job


@router.get("/media-status")
def media_status(request: Request):
    return request.app.state.container.media_service.status()


@router.post("/media-download")
def trigger_media_download(body: MediaDownloadTriggerRequest, request: Request):
    return request.app.state.container.media_service.trigger_download(
        note_id=body.note_id,
        include_images=body.include_images,
        include_videos=body.include_videos,
        include_live_photos=body.include_live_photos,
    )


@router.post("/media-stop")
def stop_media_download(request: Request):
    svc = request.app.state.container.media_service
    svc.stop()
    return svc.status()
