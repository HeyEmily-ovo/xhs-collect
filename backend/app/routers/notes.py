"""Competitor library notes, tags, annotations, and export routes."""

from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, HTTPException, Query, Request

from app.models import (
    AiOutlineRequest,
    ExportMarkdownTextRequest,
    ExportRequest,
    NoteAnnotationsUpdate,
    UrlImportRequest,
)
from app.services.ai_service import AiServiceError
from xhs_client import XhsAdapterError, XhsAuthExpiredError, XhsRiskControlError

router = APIRouter(prefix="/api/notes", tags=["notes"])


@router.get("")
def list_notes(
    request: Request,
    search: str = "",
    source: str = "all",
    note_type: str = "all",
    board_id: Optional[int] = None,
    tag_id: Optional[int] = None,
    sort: str = "created_desc",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=40, ge=1, le=200),
):
    return request.app.state.container.db.list_notes(
        search=search,
        source=source,
        note_type=note_type,
        board_id=board_id,
        tag_id=tag_id,
        sort=sort,
        page=page,
        page_size=page_size,
    )


@router.get("/stats")
def library_stats(request: Request):
    return request.app.state.container.db.get_library_stats()


@router.get("/tags")
def list_tags(request: Request):
    return {"tags": request.app.state.container.db.list_custom_tags()}


@router.post("/import-urls")
def import_urls(body: UrlImportRequest, request: Request):
    svc = request.app.state.container.xhs_service
    try:
        return svc.import_from_text(
            body.text,
            board_id=body.board_id,
            fetch_comments=body.fetch_comments,
            download_video=body.download_video,
        )
    except XhsAuthExpiredError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except XhsRiskControlError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except XhsAdapterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/export")
def export_notes(body: ExportRequest, request: Request):
    c = request.app.state.container
    notes = []
    if body.note_ids:
        for nid in body.note_ids:
            note = c.db.get_note(nid, include_comments=body.include_comments)
            if note:
                notes.append(note)
        bundle_name = "selected_notes"
    elif body.board_id is not None:
        listed = c.db.list_notes(board_id=body.board_id, page=1, page_size=500)
        for item in listed["items"]:
            full = c.db.get_note(item["note_id"], include_comments=body.include_comments)
            if full:
                notes.append(full)
        boards = {b["id"]: b["name"] for b in c.db.list_boards()}
        bundle_name = f"board_{boards.get(body.board_id, body.board_id)}"
    else:
        listed = c.db.list_notes(page=1, page_size=500)
        for item in listed["items"]:
            full = c.db.get_note(item["note_id"], include_comments=body.include_comments)
            if full:
                notes.append(full)
        bundle_name = "library_all"

    if not notes:
        raise HTTPException(status_code=400, detail="没有可导出的笔记。")

    return c.export_service.export_notes(
        notes,
        fmt=body.format,
        bundle_name=bundle_name,
        include_comments=body.include_comments,
        output_dir=body.output_dir,
    )


@router.post("/export-markdown-doc")
def export_markdown_doc(body: ExportMarkdownTextRequest, request: Request):
    return request.app.state.container.export_service.export_markdown_document(
        filename=body.filename,
        content=body.content,
        output_dir=body.output_dir,
    )


@router.post("/ai-outline")
def generate_ai_outline(body: AiOutlineRequest, request: Request):
    c = request.app.state.container
    notes = []
    for nid in body.note_ids:
        n = c.db.get_note(nid, include_comments=True)
        if n:
            notes.append(n)
    try:
        return c.ai_service.generate_creation_outline(
            topic=body.topic,
            notes=notes,
            extra_instructions=body.extra_instructions,
            include_vision=body.include_vision,
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{note_id}")
def get_note_detail(note_id: str, request: Request):
    note = request.app.state.container.db.get_note(note_id, include_comments=True)
    if note is None:
        raise HTTPException(status_code=404, detail="未找到该笔记")
    return note


@router.patch("/{note_id}")
def update_note_annotations(note_id: str, body: NoteAnnotationsUpdate, request: Request):
    updated = request.app.state.container.db.update_note_annotations(
        note_id,
        annotation=body.annotation,
        cover_note=body.cover_note,
        hook_note=body.hook_note,
        custom_tags=body.custom_tags,
        board_ids=body.board_ids,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="未找到该笔记")
    return updated


@router.post("/{note_id}/refresh")
def refresh_note_detail(note_id: str, request: Request):
    c = request.app.state.container
    existing = c.db.get_note(note_id, include_comments=False)
    if existing is None:
        raise HTTPException(status_code=404, detail="未找到该笔记")
    try:
        return c.xhs_service.fetch_and_save_note(
            note_id=note_id,
            xsec_token=existing.get("xsec_token", ""),
            xsec_source=existing.get("xsec_source", "pc_user"),
            note_url=existing.get("note_url", ""),
            source_type=existing.get("source_type", "manual"),
            fetch_comments=True,
        )
    except XhsAuthExpiredError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except XhsRiskControlError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except XhsAdapterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{note_id}/ai-cover-analyze")
def ai_analyze_note_cover(note_id: str, request: Request):
    c = request.app.state.container
    note = c.db.get_note(note_id, include_comments=False)
    if note is None:
        raise HTTPException(status_code=404, detail="未找到该笔记")
    try:
        return c.ai_service.analyze_note_cover(note)
    except AiServiceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{note_id}")
def delete_note(note_id: str, request: Request):
    deleted = request.app.state.container.db.delete_note(note_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="未找到该笔记")
    return {"deleted": True, "note_id": note_id}
