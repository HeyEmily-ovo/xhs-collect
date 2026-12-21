"""Topic Boards ("选题看板") CRUD and membership routes."""

from __future__ import annotations

import sqlite3
from fastapi import APIRouter, HTTPException, Request

from app.models import BoardCreateRequest, BoardNoteLinkRequest, BoardUpdateRequest

router = APIRouter(prefix="/api/boards", tags=["boards"])


@router.get("")
def list_boards(request: Request):
    return {"boards": request.app.state.container.db.list_boards()}


@router.post("")
def create_board(body: BoardCreateRequest, request: Request):
    try:
        return request.app.state.container.db.create_board(
            name=body.name,
            description=body.description,
            color=body.color,
            status=body.status,
        )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="已存在同名选题分组") from exc


@router.patch("/{board_id}")
def update_board(board_id: int, body: BoardUpdateRequest, request: Request):
    try:
        updated = request.app.state.container.db.update_board(
            board_id,
            name=body.name,
            description=body.description,
            color=body.color,
            status=body.status,
        )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="已存在同名选题分组") from exc
    if updated is None:
        raise HTTPException(status_code=404, detail="未找到该选题分组")
    return updated


@router.delete("/{board_id}")
def delete_board(board_id: int, request: Request):
    ok = request.app.state.container.db.delete_board(board_id)
    if not ok:
        raise HTTPException(status_code=404, detail="未找到该选题分组")
    return {"deleted": True, "board_id": board_id}


@router.post("/{board_id}/notes")
def add_note_to_board(board_id: int, body: BoardNoteLinkRequest, request: Request):
    request.app.state.container.db.add_note_to_board(board_id, body.note_id)
    return {"ok": True}


@router.delete("/{board_id}/notes/{note_id}")
def remove_note_from_board(board_id: int, note_id: str, request: Request):
    request.app.state.container.db.remove_note_from_board(board_id, note_id)
    return {"ok": True}
