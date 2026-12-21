"""Local downloaded media file serving and safe XHS CDN image proxy."""

from __future__ import annotations

import mimetypes
import urllib.parse
from pathlib import Path

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse, Response

router = APIRouter(prefix="/api/media", tags=["media"])

_ALLOWED_PROXY_SUFFIXES = (
    "xhscdn.com",
    "xiaohongshu.com",
)


@router.get("/file/{media_id}")
def serve_local_media(media_id: int, request: Request):
    c = request.app.state.container
    item = c.db.get_media(media_id)
    if item is None:
        raise HTTPException(status_code=404, detail="媒体记录不存在")
    local_path = item.get("local_path") or ""
    if not local_path or not Path(local_path).is_file():
        raise HTTPException(status_code=404, detail="本地文件尚未下载")
    p = Path(local_path)
    media_type, _ = mimetypes.guess_type(str(p))
    return FileResponse(str(p), media_type=media_type or "application/octet-stream")


@router.get("/proxy")
def proxy_xhs_image(url: str = Query(..., min_length=10)):
    """Proxy XHS CDN images with Referer header to prevent 403 hotlink failures."""
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in ("http", "https") or not any(
        host == suf or host.endswith(f".{suf}") for suf in _ALLOWED_PROXY_SUFFIXES
    ):
        raise HTTPException(status_code=400, detail="仅支持代理小红书官方图片域名")

    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/134.0.0.0 Safari/537.36"
        ),
        "Referer": "https://www.xiaohongshu.com/",
    }
    try:
        with httpx.Client(follow_redirects=True, timeout=20.0, headers=headers) as client:
            resp = client.get(url)
            resp.raise_for_status()
            ctype = resp.headers.get("content-type", "image/jpeg")
            return Response(
                content=resp.content,
                media_type=ctype,
                headers={"Cache-Control": "public, max-age=86400"},
            )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"图片加载失败：{exc}") from exc
