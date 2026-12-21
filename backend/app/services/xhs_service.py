"""High-level XHS orchestration service: session, sync jobs, URL import, creator & trend scraping."""

from __future__ import annotations

import threading
import time
import uuid
from typing import Any, Callable, Optional

from loguru import logger

from app.config import SettingsManager
from app.database import Database
from app.services.analytics_service import compute_trend_analytics
from app.services.media_service import MediaDownloadService
from xhs_client import (
    XhsAdapter,
    XhsAdapterError,
    XhsAuthExpiredError,
    XhsRiskControlError,
    extract_xhs_urls,
    normalize_note_card,
    parse_note_url,
    parse_user_url,
)


class XhsService:
    """Coordinates authenticated XHS scraping, background sync jobs, and risk-control state."""

    def __init__(
        self,
        db: Database,
        settings: SettingsManager,
        media_service: MediaDownloadService,
        adapter_factory: Optional[Callable[..., XhsAdapter]] = None,
    ) -> None:
        self.db = db
        self.settings = settings
        self.media_service = media_service
        self._adapter_factory = adapter_factory or XhsAdapter
        self._lock = threading.RLock()
        self._adapter: Optional[XhsAdapter] = None
        self._cancel_flags: dict[str, threading.Event] = {}
        self._alert_state: dict[str, Any] = {
            "kind": "none",  # none | auth_expired | risk_control
            "message": "",
            "updated_at": 0,
        }

    # ------------------------------------------------------------------
    # Session & Alert State
    # ------------------------------------------------------------------
    def _set_alert(self, kind: str, message: str) -> None:
        with self._lock:
            self._alert_state = {
                "kind": kind,
                "message": message,
                "updated_at": int(time.time() * 1000),
            }

    def clear_alert(self) -> None:
        self._set_alert("none", "")

    def get_auth_status(self) -> dict[str, Any]:
        session = self.settings.load_session()
        cookie = str(session.get("cookie") or "")
        with self._lock:
            alert = dict(self._alert_state)
        return {
            "authenticated": bool(cookie) and alert["kind"] != "auth_expired",
            "has_cookie": bool(cookie),
            "source": session.get("source", ""),
            "user_id": session.get("user_id", ""),
            "nickname": session.get("nickname", ""),
            "red_id": session.get("red_id", ""),
            "avatar": session.get("avatar", ""),
            "updated_at": session.get("updated_at", 0),
            "alert": alert,
        }

    def _get_adapter(self) -> XhsAdapter:
        with self._lock:
            session = self.settings.load_session()
            cookie = str(session.get("cookie") or "").strip()
            if not cookie:
                self._set_alert("auth_expired", "尚未登录小红书账号，请点击右上角扫码登录或粘贴 Cookie。")
                raise XhsAuthExpiredError("尚未配置小红书 Cookie。")
            min_d = float(self.settings.get("rate_limit_min_sec", 1.5))
            max_d = float(self.settings.get("rate_limit_max_sec", 3.0))
            if self._adapter is None or self._adapter.cookie_str != cookie:
                if self._adapter is not None:
                    self._adapter.close()
                self._adapter = self._adapter_factory(cookie, min_delay=min_d, max_delay=max_d)
            else:
                self._adapter.rate_limiter.configure(min_d, max_d)
            return self._adapter

    def set_cookie(
        self, cookie: str, *, source: str = "manual", validate_remote: bool = True
    ) -> dict[str, Any]:
        cleaned = cookie.strip()
        if not cleaned:
            raise XhsAuthExpiredError("Cookie 不能为空。")

        with self._lock:
            if self._adapter is not None:
                self._adapter.close()
                self._adapter = None

        min_d = float(self.settings.get("rate_limit_min_sec", 1.5))
        max_d = float(self.settings.get("rate_limit_max_sec", 3.0))
        adapter = self._adapter_factory(cleaned, min_delay=min_d, max_delay=max_d)

        profile: dict[str, Any] = {}
        if validate_remote:
            try:
                profile = adapter.validate_session()
            except XhsAuthExpiredError as exc:
                adapter.close()
                self._set_alert("auth_expired", str(exc))
                raise
            except XhsRiskControlError as exc:
                adapter.close()
                self._set_alert("risk_control", str(exc))
                raise

        with self._lock:
            self._adapter = adapter

        session_data = {
            "cookie": cleaned,
            "source": source,
            "user_id": profile.get("user_id", ""),
            "nickname": profile.get("nickname", ""),
            "red_id": profile.get("red_id", ""),
            "avatar": profile.get("avatar", ""),
            "updated_at": int(time.time() * 1000),
        }
        self.settings.save_session(session_data)
        self.clear_alert()
        return self.get_auth_status()

    def verify_current_session(self) -> dict[str, Any]:
        adapter = self._get_adapter()
        try:
            profile = adapter.validate_session()
        except XhsAuthExpiredError as exc:
            self._set_alert("auth_expired", str(exc))
            raise
        except XhsRiskControlError as exc:
            self._set_alert("risk_control", str(exc))
            raise

        session = self.settings.load_session()
        session.update(
            {
                "user_id": profile.get("user_id", ""),
                "nickname": profile.get("nickname", ""),
                "red_id": profile.get("red_id", ""),
                "avatar": profile.get("avatar", ""),
                "updated_at": int(time.time() * 1000),
            }
        )
        self.settings.save_session(session)
        self.clear_alert()
        return self.get_auth_status()

    def clear_cookie(self) -> dict[str, Any]:
        with self._lock:
            if self._adapter is not None:
                self._adapter.close()
                self._adapter = None
        self.settings.clear_session()
        self.clear_alert()
        return self.get_auth_status()

    # ------------------------------------------------------------------
    # Single / Batch URL Import & Save From Trend
    # ------------------------------------------------------------------
    def fetch_and_save_note(
        self,
        *,
        note_id: str,
        xsec_token: str = "",
        xsec_source: str = "pc_share",
        note_url: str = "",
        source_type: str = "manual",
        source_ref: str = "",
        is_liked: Optional[bool] = None,
        is_collected: Optional[bool] = None,
        board_id: Optional[int] = None,
        fetch_comments: Optional[bool] = None,
        download_video: Optional[bool] = None,
    ) -> dict[str, Any]:
        adapter = self._get_adapter()
        try:
            raw_detail = adapter.get_note_detail(note_id, xsec_token, xsec_source)
        except XhsAuthExpiredError as exc:
            self._set_alert("auth_expired", str(exc))
            raise
        except XhsRiskControlError as exc:
            self._set_alert("risk_control", str(exc))
            raise

        normalized = normalize_note_card(raw_detail, source_type=source_type, note_url=note_url)
        _, saved = self.db.upsert_note(
            normalized,
            is_liked=is_liked,
            is_collected=is_collected,
            in_library=True,
            source_ref=source_ref,
        )
        self.db.mark_trend_item_saved(normalized["note_id"])

        if board_id is not None:
            self.db.add_note_to_board(board_id, normalized["note_id"])

        should_comments = (
            self.settings.get("fetch_comments_on_save", True)
            if fetch_comments is None
            else fetch_comments
        )
        if should_comments:
            limit = int(self.settings.get("comment_limit", 20))
            if limit > 0:
                try:
                    comments = adapter.get_note_comments(
                        normalized["note_id"],
                        normalized.get("xsec_token", ""),
                        limit=limit,
                    )
                    self.db.replace_comments(normalized["note_id"], comments)
                except XhsRiskControlError:
                    raise
                except Exception as exc:
                    logger.warning(f"Comment fetch skipped for {note_id}: {exc}")

        self.media_service.trigger_download(
            note_id=normalized["note_id"],
            include_images=bool(self.settings.get("auto_download_images", True)),
            include_videos=(
                bool(self.settings.get("auto_download_videos", False))
                if download_video is None
                else bool(download_video)
            ),
            include_live_photos=bool(self.settings.get("auto_download_live_photos", True)),
        )
        return self.db.get_note(normalized["note_id"]) or saved

    def import_from_text(
        self,
        text: str,
        *,
        board_id: Optional[int] = None,
        fetch_comments: Optional[bool] = None,
        download_video: Optional[bool] = None,
    ) -> dict[str, Any]:
        urls = extract_xhs_urls(text)
        if not urls:
            raise XhsAdapterError("未在输入内容中识别到有效的小红书或 xhslink.com 链接。")

        imported: list[dict[str, Any]] = []
        failed: list[dict[str, str]] = []
        for url in urls:
            try:
                note_id, xsec_token, xsec_source = parse_note_url(url)
                if not note_id:
                    failed.append({"url": url, "error": "无法解析笔记 ID"})
                    continue
                note = self.fetch_and_save_note(
                    note_id=note_id,
                    xsec_token=xsec_token,
                    xsec_source=xsec_source,
                    note_url=url if "xiaohongshu.com" in url else "",
                    source_type="manual",
                    board_id=board_id,
                    fetch_comments=fetch_comments,
                    download_video=download_video,
                )
                imported.append(note)
            except (XhsAuthExpiredError, XhsRiskControlError):
                raise
            except Exception as exc:
                failed.append({"url": url, "error": str(exc)})

        return {
            "total_urls": len(urls),
            "imported_count": len(imported),
            "failed_count": len(failed),
            "imported": imported,
            "failed": failed,
        }

    # ------------------------------------------------------------------
    # Background Sync Jobs (Likes, Collections, Creator)
    # ------------------------------------------------------------------
    def start_user_sync_job(
        self,
        job_type: str,
        *,
        incremental: bool = True,
        max_pages: int = 10,
        fetch_detail: bool = True,
        fetch_comments: Optional[bool] = None,
        auto_download_media: bool = True,
        cursor_checkpoint: str = "",
    ) -> dict[str, Any]:
        if job_type not in ("likes", "collections"):
            raise ValueError(f"Unsupported sync job type: {job_type}")

        # Ensure session has user_id before spawning worker
        auth = self.get_auth_status()
        if not auth["has_cookie"]:
            raise XhsAuthExpiredError("请先扫码登录或粘贴小红书 Cookie。")
        if not auth.get("user_id"):
            auth = self.verify_current_session()
        user_id = auth["user_id"]

        job_id = str(uuid.uuid4())[:12]
        cancel_ev = threading.Event()
        self._cancel_flags[job_id] = cancel_ev
        job = self.db.create_sync_job(job_id, job_type, target=user_id)

        thread = threading.Thread(
            target=self._run_user_list_sync,
            kwargs={
                "job_id": job_id,
                "job_type": job_type,
                "user_id": user_id,
                "incremental": incremental,
                "max_pages": max_pages,
                "fetch_detail": fetch_detail,
                "fetch_comments": fetch_comments,
                "auto_download_media": auto_download_media,
                "cursor_checkpoint": cursor_checkpoint,
                "cancel_ev": cancel_ev,
            },
            daemon=True,
        )
        thread.start()
        return job

    def start_creator_sync_job(
        self,
        profile_url: str,
        *,
        max_notes: int = 30,
        fetch_detail: bool = True,
        auto_download_media: bool = True,
        board_id: Optional[int] = None,
    ) -> dict[str, Any]:
        user_id, xsec_token, xsec_source = parse_user_url(profile_url)
        if not user_id:
            raise XhsAdapterError("无法从该链接中解析出博主 ID，请粘贴小红书博主主页链接。")

        job_id = str(uuid.uuid4())[:12]
        cancel_ev = threading.Event()
        self._cancel_flags[job_id] = cancel_ev
        job = self.db.create_sync_job(job_id, "creator", target=user_id)

        thread = threading.Thread(
            target=self._run_creator_sync,
            kwargs={
                "job_id": job_id,
                "user_id": user_id,
                "xsec_token": xsec_token,
                "xsec_source": xsec_source,
                "max_notes": max_notes,
                "fetch_detail": fetch_detail,
                "auto_download_media": auto_download_media,
                "board_id": board_id,
                "cancel_ev": cancel_ev,
            },
            daemon=True,
        )
        thread.start()
        return job

    def cancel_job(self, job_id: str) -> Optional[dict[str, Any]]:
        ev = self._cancel_flags.get(job_id)
        if ev:
            ev.set()
        return self.db.update_sync_job(job_id, status="cancelled", message="用户已手动取消任务")

    def _run_user_list_sync(
        self,
        *,
        job_id: str,
        job_type: str,
        user_id: str,
        incremental: bool,
        max_pages: int,
        fetch_detail: bool,
        fetch_comments: Optional[bool],
        auto_download_media: bool,
        cursor_checkpoint: str,
        cancel_ev: threading.Event,
    ) -> None:
        cursor = cursor_checkpoint
        processed = 0
        added = 0
        skipped = 0
        consecutive_existing = 0
        is_liked = True if job_type == "likes" else None
        is_collected = True if job_type == "collections" else None

        try:
            adapter = self._get_adapter()
            self.db.update_sync_job(job_id, message="正在连接小红书拉取笔记列表…")

            for page_idx in range(max_pages):
                if cancel_ev.is_set():
                    self.db.update_sync_job(job_id, status="cancelled", message="任务已取消")
                    return

                if job_type == "likes":
                    page_data = adapter.get_liked_notes_page(user_id, cursor=cursor)
                else:
                    page_data = adapter.get_collected_notes_page(user_id, cursor=cursor)

                notes = page_data["notes"]
                next_cursor = page_data["cursor"]
                has_more = page_data["has_more"]

                if not notes:
                    break

                self.db.update_sync_job(
                    job_id,
                    total_count=processed + len(notes),
                    cursor_checkpoint=cursor,
                    message=f"正在处理第 {page_idx + 1} 页（本页 {len(notes)} 篇）…",
                )

                for raw_item in notes:
                    if cancel_ev.is_set():
                        self.db.update_sync_job(job_id, status="cancelled", message="任务已取消")
                        return

                    summary = normalize_note_card(raw_item, source_type=job_type)
                    nid = summary["note_id"]
                    if not nid:
                        continue
                    processed += 1

                    already_exists = self.db.note_exists(nid)
                    if already_exists and incremental:
                        # Refresh liked/collected flag without re-fetching detail
                        self.db.upsert_note(
                            summary, is_liked=is_liked, is_collected=is_collected, in_library=True
                        )
                        skipped += 1
                        consecutive_existing += 1
                        self.db.update_sync_job(
                            job_id,
                            processed_count=processed,
                            added_count=added,
                            skipped_count=skipped,
                        )
                        if consecutive_existing >= 5:
                            self.db.update_sync_job(
                                job_id,
                                status="completed",
                                total_count=processed,
                                message=f"增量同步完成：新增 {added} 篇，跳过已入库 {skipped} 篇。",
                            )
                            if auto_download_media and added > 0:
                                self.media_service.trigger_download()
                            return
                        continue

                    consecutive_existing = 0
                    if fetch_detail:
                        try:
                            detail = adapter.get_note_detail(
                                nid, summary.get("xsec_token", ""), summary.get("xsec_source", "pc_user")
                            )
                            full_note = normalize_note_card(detail, source_type=job_type)
                        except (XhsAuthExpiredError, XhsRiskControlError):
                            raise
                        except Exception as exc:
                            logger.warning(f"Detail fetch fallback to summary for {nid}: {exc}")
                            full_note = summary
                    else:
                        full_note = summary

                    is_new, _ = self.db.upsert_note(
                        full_note,
                        is_liked=is_liked,
                        is_collected=is_collected,
                        in_library=True,
                    )
                    if is_new:
                        added += 1
                    else:
                        skipped += 1

                    should_comments = (
                        self.settings.get("fetch_comments_on_save", True)
                        if fetch_comments is None
                        else fetch_comments
                    )
                    if fetch_detail and should_comments:
                        limit = int(self.settings.get("comment_limit", 20))
                        if limit > 0:
                            try:
                                comments = adapter.get_note_comments(
                                    nid, full_note.get("xsec_token", ""), limit=limit
                                )
                                self.db.replace_comments(nid, comments)
                            except (XhsAuthExpiredError, XhsRiskControlError):
                                raise
                            except Exception as exc:
                                logger.warning(f"Skip comments for {nid}: {exc}")

                    self.db.update_sync_job(
                        job_id,
                        processed_count=processed,
                        added_count=added,
                        skipped_count=skipped,
                        cursor_checkpoint=next_cursor,
                    )

                cursor = next_cursor
                if not has_more or not cursor:
                    break

            self.db.update_sync_job(
                job_id,
                status="completed",
                total_count=processed,
                processed_count=processed,
                added_count=added,
                skipped_count=skipped,
                cursor_checkpoint=cursor,
                message=f"同步完成：共处理 {processed} 篇，新增 {added} 篇，跳过/更新 {skipped} 篇。",
            )
            if auto_download_media and added > 0:
                self.media_service.trigger_download()

        except XhsRiskControlError as exc:
            self._set_alert("risk_control", str(exc))
            self.db.update_sync_job(
                job_id,
                status="paused_risk",
                processed_count=processed,
                added_count=added,
                skipped_count=skipped,
                cursor_checkpoint=cursor,
                error_code="RISK_CONTROL",
                message=str(exc),
            )
        except XhsAuthExpiredError as exc:
            self._set_alert("auth_expired", str(exc))
            self.db.update_sync_job(
                job_id,
                status="failed",
                processed_count=processed,
                added_count=added,
                skipped_count=skipped,
                cursor_checkpoint=cursor,
                error_code="AUTH_EXPIRED",
                message=str(exc),
            )
        except Exception as exc:
            logger.exception(f"Sync job {job_id} failed: {exc}")
            self.db.update_sync_job(
                job_id,
                status="failed",
                processed_count=processed,
                added_count=added,
                skipped_count=skipped,
                cursor_checkpoint=cursor,
                error_code="ERROR",
                message=str(exc),
            )

    def _run_creator_sync(
        self,
        *,
        job_id: str,
        user_id: str,
        xsec_token: str,
        xsec_source: str,
        max_notes: int,
        fetch_detail: bool,
        auto_download_media: bool,
        board_id: Optional[int],
        cancel_ev: threading.Event,
    ) -> None:
        cursor = ""
        processed = 0
        added = 0
        skipped = 0
        author_fans = 0

        try:
            adapter = self._get_adapter()
            try:
                info = adapter.get_user_info(user_id)
                author_fans = int(info.get("fans") or 0)
                self.db.update_sync_job(
                    job_id,
                    message=f"正在抓取博主「{info.get('nickname') or user_id}」的近期笔记…",
                )
            except (XhsAuthExpiredError, XhsRiskControlError):
                raise
            except Exception:
                pass

            while processed < max_notes:
                if cancel_ev.is_set():
                    self.db.update_sync_job(job_id, status="cancelled", message="任务已取消")
                    return

                page_data = adapter.get_user_posted_page(
                    user_id, cursor=cursor, xsec_token=xsec_token, xsec_source=xsec_source
                )
                notes = page_data["notes"]
                if not notes:
                    break

                for raw_item in notes:
                    if cancel_ev.is_set() or processed >= max_notes:
                        break
                    summary = normalize_note_card(raw_item, source_type="creator")
                    nid = summary["note_id"]
                    if not nid:
                        continue
                    processed += 1

                    if fetch_detail:
                        try:
                            detail = adapter.get_note_detail(
                                nid, summary.get("xsec_token", ""), summary.get("xsec_source", "pc_user")
                            )
                            full_note = normalize_note_card(detail, source_type="creator")
                        except (XhsAuthExpiredError, XhsRiskControlError):
                            raise
                        except Exception:
                            full_note = summary
                    else:
                        full_note = summary

                    if author_fans > 0:
                        full_note["author_fans"] = author_fans

                    is_new, _ = self.db.upsert_note(
                        full_note, in_library=True, source_ref=f"creator:{user_id}"
                    )
                    if board_id is not None:
                        self.db.add_note_to_board(board_id, nid)
                    if is_new:
                        added += 1
                    else:
                        skipped += 1

                    self.db.update_sync_job(
                        job_id,
                        total_count=max_notes,
                        processed_count=processed,
                        added_count=added,
                        skipped_count=skipped,
                        cursor_checkpoint=page_data["cursor"],
                    )

                cursor = page_data["cursor"]
                if not page_data["has_more"] or not cursor:
                    break

            self.db.update_sync_job(
                job_id,
                status="completed",
                total_count=processed,
                processed_count=processed,
                added_count=added,
                skipped_count=skipped,
                message=f"博主抓取完成：共 {processed} 篇，新增 {added} 篇。",
            )
            if auto_download_media and added > 0:
                self.media_service.trigger_download()

        except XhsRiskControlError as exc:
            self._set_alert("risk_control", str(exc))
            self.db.update_sync_job(
                job_id,
                status="paused_risk",
                error_code="RISK_CONTROL",
                message=str(exc),
                cursor_checkpoint=cursor,
            )
        except XhsAuthExpiredError as exc:
            self._set_alert("auth_expired", str(exc))
            self.db.update_sync_job(
                job_id,
                status="failed",
                error_code="AUTH_EXPIRED",
                message=str(exc),
            )
        except Exception as exc:
            logger.exception(f"Creator sync {job_id} failed: {exc}")
            self.db.update_sync_job(
                job_id,
                status="failed",
                error_code="ERROR",
                message=str(exc),
            )

    # ------------------------------------------------------------------
    # Topic Trend Search Snapshot (Metadata & Cover Only)
    # ------------------------------------------------------------------
    def create_trend_search_snapshot(
        self,
        *,
        keyword: str,
        limit: int = 40,
        sort_type: str = "general",
        note_type: int = 0,
    ) -> dict[str, Any]:
        adapter = self._get_adapter()
        collected: list[dict[str, Any]] = []
        seen_ids: set[str] = set()
        page = 1
        search_id: Optional[str] = None
        max_pages = max(1, (limit + 19) // 20)

        try:
            while len(collected) < limit and page <= max_pages:
                res = adapter.search_notes(
                    keyword,
                    page=page,
                    sort=sort_type,
                    note_type=note_type,
                    search_id=search_id,
                )
                search_id = res.get("search_id") or search_id
                raw_items = res.get("items") or []
                if not raw_items:
                    break
                for raw in raw_items:
                    norm = normalize_note_card(raw, source_type="search")
                    nid = norm["note_id"]
                    if nid and nid not in seen_ids:
                        seen_ids.add(nid)
                        collected.append(norm)
                        if len(collected) >= limit:
                            break
                if not res.get("has_more"):
                    break
                page += 1
        except XhsAuthExpiredError as exc:
            self._set_alert("auth_expired", str(exc))
            raise
        except XhsRiskControlError as exc:
            self._set_alert("risk_control", str(exc))
            if not collected:
                raise

        analytics = compute_trend_analytics(collected, keyword=keyword)
        return self.db.create_trend_snapshot(
            keyword=keyword.strip(),
            sort_type=sort_type,
            note_type_filter=note_type,
            items=collected,
            analytics=analytics,
        )

    def list_xhs_boards(self) -> list[dict[str, Any]]:
        auth = self.get_auth_status()
        if not auth["has_cookie"]:
            raise XhsAuthExpiredError("请先登录小红书。")
        if not auth.get("user_id"):
            auth = self.verify_current_session()
        adapter = self._get_adapter()
        return adapter.get_user_boards(auth["user_id"])
