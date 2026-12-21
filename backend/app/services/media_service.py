"""Background rate-limited media download service (HD images, videos, Live Photos)."""

from __future__ import annotations

import random
import re
import threading
import time
from pathlib import Path
from typing import Any, Optional

import httpx
from loguru import logger

from app.config import SettingsManager
from app.database import Database


def _safe_folder_name(text: str, max_len: int = 32) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\r\n]+', "_", (text or "").strip())
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ._")
    return (cleaned or "untitled")[:max_len]


class MediaDownloadService:
    """Rate-limited background downloader storing media inside the user's custom media dir."""

    def __init__(self, db: Database, settings: SettingsManager) -> None:
        self.db = db
        self.settings = settings
        self._lock = threading.RLock()
        self._running = False
        self._stop_event = threading.Event()
        self._worker: Optional[threading.Thread] = None
        self._stats: dict[str, Any] = {
            "running": False,
            "completed_in_session": 0,
            "failed_in_session": 0,
            "current_note_id": "",
            "last_error": "",
        }

    def status(self) -> dict[str, Any]:
        lib_stats = self.db.get_library_stats()
        with self._lock:
            return {
                **self._stats,
                "pending_total": lib_stats["pending_media"],
                "downloaded_total": lib_stats["downloaded_media"],
                "total_media": lib_stats["total_media"],
                "total_media_bytes": lib_stats["total_media_bytes"],
                "media_dir": str(self.settings.media_dir),
            }

    def trigger_download(
        self,
        *,
        note_id: Optional[str] = None,
        include_images: Optional[bool] = None,
        include_videos: Optional[bool] = None,
        include_live_photos: Optional[bool] = None,
    ) -> dict[str, Any]:
        img_flag = (
            self.settings.get("auto_download_images", True)
            if include_images is None
            else include_images
        )
        vid_flag = (
            self.settings.get("auto_download_videos", False)
            if include_videos is None
            else include_videos
        )
        live_flag = (
            self.settings.get("auto_download_live_photos", True)
            if include_live_photos is None
            else include_live_photos
        )

        with self._lock:
            if self._running and note_id is None:
                already_running = True
            else:
                already_running = False
                self._stop_event.clear()
                self._running = True
                self._stats["running"] = True
                self._stats["last_error"] = ""
        if already_running:
            return self.status()

        thread = threading.Thread(
            target=self._run_queue,
            kwargs={
                "note_id": note_id,
                "include_images": bool(img_flag),
                "include_videos": bool(vid_flag),
                "include_live_photos": bool(live_flag),
            },
            daemon=True,
        )
        self._worker = thread
        thread.start()
        return self.status()

    def stop(self) -> None:
        self._stop_event.set()

    def _run_queue(
        self,
        *,
        note_id: Optional[str],
        include_images: bool,
        include_videos: bool,
        include_live_photos: bool,
    ) -> None:
        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/134.0.0.0 Safari/537.36"
            ),
            "Referer": "https://www.xiaohongshu.com/",
        }
        try:
            with httpx.Client(follow_redirects=True, timeout=60.0, headers=headers) as client:
                while not self._stop_event.is_set():
                    batch = self.db.get_pending_media(
                        include_images=include_images,
                        include_videos=include_videos,
                        include_live_photos=include_live_photos,
                        note_id=note_id,
                        limit=25,
                    )
                    if not batch:
                        break

                    for item in batch:
                        if self._stop_event.is_set():
                            break
                        self._download_single(client, item)
                        time.sleep(random.uniform(0.25, 0.7))

                    if note_id:
                        break
        except Exception as exc:
            logger.exception(f"Media download worker crashed: {exc}")
            with self._lock:
                self._stats["last_error"] = str(exc)
        finally:
            with self._lock:
                self._running = False
                self._stats["running"] = False
                self._stats["current_note_id"] = ""

    def _download_single(self, client: httpx.Client, item: dict[str, Any]) -> None:
        media_id = int(item["id"])
        note_id = str(item["note_id"])
        media_type = str(item["media_type"])
        order_idx = int(item["order_index"])
        remote_url = str(item["remote_url"])
        fallback_url = str(item.get("fallback_url") or "")

        with self._lock:
            self._stats["current_note_id"] = note_id

        folder = self.settings.media_dir / f"{_safe_folder_name(item.get('note_title', ''))}_{note_id}"
        folder.mkdir(parents=True, exist_ok=True)

        ext = "jpg" if media_type == "image" else "mp4"
        prefix = {
            "image": f"img_{order_idx:02d}",
            "live_photo": f"live_{order_idx:02d}",
            "video": "video",
        }.get(media_type, f"media_{order_idx:02d}")
        target = folder / f"{prefix}.{ext}"

        urls_to_try = [remote_url]
        if fallback_url and fallback_url != remote_url:
            urls_to_try.append(fallback_url)

        last_err = ""
        for url in urls_to_try:
            try:
                self.db.update_media_status(media_id, status="downloading")
                with client.stream("GET", url) as resp:
                    resp.raise_for_status()
                    content_type = (resp.headers.get("content-type") or "").lower()
                    actual_target = target
                    if media_type == "image":
                        if "png" in content_type:
                            actual_target = folder / f"{prefix}.png"
                        elif "webp" in content_type:
                            actual_target = folder / f"{prefix}.webp"
                    total_bytes = 0
                    tmp_path = actual_target.with_suffix(actual_target.suffix + ".part")
                    with open(tmp_path, "wb") as fh:
                        for chunk in resp.iter_bytes(chunk_size=128 * 1024):
                            fh.write(chunk)
                            total_bytes += len(chunk)
                    if total_bytes == 0:
                        tmp_path.unlink(missing_ok=True)
                        raise ValueError("Empty response body")
                    tmp_path.replace(actual_target)

                self.db.update_media_status(
                    media_id,
                    status="downloaded",
                    local_path=str(actual_target),
                    file_size=total_bytes,
                    error_msg="",
                )
                with self._lock:
                    self._stats["completed_in_session"] += 1
                return
            except Exception as exc:
                last_err = str(exc)
                logger.warning(f"Failed downloading {media_type} for {note_id} from {url}: {exc}")

        self.db.update_media_status(media_id, status="failed", error_msg=last_err[:300])
        with self._lock:
            self._stats["failed_in_session"] += 1
            self._stats["last_error"] = last_err[:200]
