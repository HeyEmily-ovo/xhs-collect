"""Topic trend search snapshots, comparison, save-to-library, and BYOK AI breakdown routes."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from app.models import AiAnalyzeTrendRequest, SaveTrendItemRequest, TrendSearchRequest
from app.services.ai_service import AiServiceError
from app.services.analytics_service import compare_trend_snapshots
from xhs_client import XhsAdapterError, XhsAuthExpiredError, XhsRiskControlError

router = APIRouter(prefix="/api/trends", tags=["trends"])


@router.get("/snapshots")
def list_snapshots(request: Request, keyword: str = ""):
    return {"snapshots": request.app.state.container.db.list_trend_snapshots(keyword=keyword)}


@router.post("/search")
def search_trend_snapshot(body: TrendSearchRequest, request: Request):
    try:
        return request.app.state.container.xhs_service.create_trend_search_snapshot(
            keyword=body.keyword,
            limit=body.limit,
            sort_type=body.sort_type,
            note_type=body.note_type,
        )
    except XhsAuthExpiredError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except XhsRiskControlError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except XhsAdapterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/snapshots/{snapshot_id}")
def get_snapshot(snapshot_id: int, request: Request):
    snap = request.app.state.container.db.get_trend_snapshot(snapshot_id)
    if snap is None:
        raise HTTPException(status_code=404, detail="快照不存在")
    return snap


@router.get("/compare")
def compare_snapshots(current_id: int, previous_id: int, request: Request):
    db = request.app.state.container.db
    cur = db.get_trend_snapshot(current_id)
    prev = db.get_trend_snapshot(previous_id)
    if cur is None or prev is None:
        raise HTTPException(status_code=404, detail="对比的快照不存在")
    return compare_trend_snapshots(cur, prev)


@router.post("/save-item")
def save_trend_item_to_library(body: SaveTrendItemRequest, request: Request):
    try:
        return request.app.state.container.xhs_service.fetch_and_save_note(
            note_id=body.note_id,
            xsec_token=body.xsec_token,
            xsec_source=body.xsec_source,
            note_url=body.note_url,
            source_type="search",
            board_id=body.board_id,
            download_video=body.download_video,
        )
    except XhsAuthExpiredError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except XhsRiskControlError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except XhsAdapterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/ai-analyze")
def ai_analyze_snapshot(body: AiAnalyzeTrendRequest, request: Request):
    c = request.app.state.container
    snap = c.db.get_trend_snapshot(body.snapshot_id)
    if snap is None:
        raise HTTPException(status_code=404, detail="快照不存在")
    try:
        result = c.ai_service.analyze_trend_snapshot(
            snap,
            custom_focus=body.custom_focus,
            include_vision=body.include_vision,
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    c.db.update_trend_ai_summary(body.snapshot_id, result)
    return result


@router.delete("/snapshots/{snapshot_id}")
def delete_snapshot(snapshot_id: int, request: Request):
    ok = request.app.state.container.db.delete_trend_snapshot(snapshot_id)
    if not ok:
        raise HTTPException(status_code=404, detail="快照不存在")
    return {"deleted": True, "snapshot_id": snapshot_id}
