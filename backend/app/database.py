"""SQLite database layer for notes, media, comments, boards, tags, trends, and sync jobs."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator, Optional


SCHEMA_SQL = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS notes (
    note_id TEXT PRIMARY KEY,
    note_url TEXT NOT NULL DEFAULT '',
    xsec_token TEXT NOT NULL DEFAULT '',
    xsec_source TEXT NOT NULL DEFAULT '',
    note_type TEXT NOT NULL DEFAULT 'normal',
    has_live_photo INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL DEFAULT '',
    desc TEXT NOT NULL DEFAULT '',
    author_id TEXT NOT NULL DEFAULT '',
    author_name TEXT NOT NULL DEFAULT '',
    author_avatar TEXT NOT NULL DEFAULT '',
    author_fans INTEGER NOT NULL DEFAULT 0,
    liked_count INTEGER NOT NULL DEFAULT 0,
    collected_count INTEGER NOT NULL DEFAULT 0,
    comment_count INTEGER NOT NULL DEFAULT 0,
    share_count INTEGER NOT NULL DEFAULT 0,
    cover_url TEXT NOT NULL DEFAULT '',
    video_url TEXT NOT NULL DEFAULT '',
    xhs_tags_json TEXT NOT NULL DEFAULT '[]',
    publish_time INTEGER NOT NULL DEFAULT 0,
    ip_location TEXT NOT NULL DEFAULT '',
    source_type TEXT NOT NULL DEFAULT 'manual',
    source_ref TEXT NOT NULL DEFAULT '',
    is_liked INTEGER NOT NULL DEFAULT 0,
    is_collected INTEGER NOT NULL DEFAULT 0,
    in_library INTEGER NOT NULL DEFAULT 1,
    detail_fetched INTEGER NOT NULL DEFAULT 0,
    annotation TEXT NOT NULL DEFAULT '',
    cover_note TEXT NOT NULL DEFAULT '',
    hook_note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS note_media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    note_id TEXT NOT NULL REFERENCES notes(note_id) ON DELETE CASCADE,
    media_type TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    remote_url TEXT NOT NULL,
    fallback_url TEXT NOT NULL DEFAULT '',
    local_path TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    file_size INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    error_msg TEXT NOT NULL DEFAULT '',
    UNIQUE(note_id, media_type, order_index)
);

CREATE TABLE IF NOT EXISTS note_comments (
    comment_id TEXT PRIMARY KEY,
    note_id TEXT NOT NULL REFERENCES notes(note_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL DEFAULT '',
    nickname TEXT NOT NULL DEFAULT '',
    avatar TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    like_count INTEGER NOT NULL DEFAULT 0,
    sub_comment_count INTEGER NOT NULL DEFAULT 0,
    ip_location TEXT NOT NULL DEFAULT '',
    create_time INTEGER NOT NULL DEFAULT 0,
    pictures_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS boards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#ff2442',
    status TEXT NOT NULL DEFAULT 'planning',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS board_notes (
    board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    note_id TEXT NOT NULL REFERENCES notes(note_id) ON DELETE CASCADE,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (board_id, note_id)
);

CREATE TABLE IF NOT EXISTS custom_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    color TEXT NOT NULL DEFAULT '#6366f1'
);

CREATE TABLE IF NOT EXISTS note_custom_tags (
    note_id TEXT NOT NULL REFERENCES notes(note_id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES custom_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (note_id, tag_id)
);

CREATE TABLE IF NOT EXISTS trend_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    keyword TEXT NOT NULL,
    sort_type TEXT NOT NULL DEFAULT 'general',
    note_type_filter INTEGER NOT NULL DEFAULT 0,
    total_notes INTEGER NOT NULL DEFAULT 0,
    analytics_json TEXT NOT NULL DEFAULT '{}',
    ai_summary_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS trend_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    snapshot_id INTEGER NOT NULL REFERENCES trend_snapshots(id) ON DELETE CASCADE,
    note_id TEXT NOT NULL,
    rank_index INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL DEFAULT '',
    desc TEXT NOT NULL DEFAULT '',
    note_type TEXT NOT NULL DEFAULT 'normal',
    author_id TEXT NOT NULL DEFAULT '',
    author_name TEXT NOT NULL DEFAULT '',
    author_avatar TEXT NOT NULL DEFAULT '',
    author_fans INTEGER NOT NULL DEFAULT 0,
    liked_count INTEGER NOT NULL DEFAULT 0,
    collected_count INTEGER NOT NULL DEFAULT 0,
    comment_count INTEGER NOT NULL DEFAULT 0,
    share_count INTEGER NOT NULL DEFAULT 0,
    cover_url TEXT NOT NULL DEFAULT '',
    note_url TEXT NOT NULL DEFAULT '',
    xsec_token TEXT NOT NULL DEFAULT '',
    xsec_source TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    publish_time INTEGER NOT NULL DEFAULT 0,
    saved_to_library INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sync_jobs (
    id TEXT PRIMARY KEY,
    job_type TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    total_count INTEGER NOT NULL DEFAULT 0,
    processed_count INTEGER NOT NULL DEFAULT 0,
    added_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    cursor_checkpoint TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    error_code TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notes_in_library ON notes(in_library, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notes_source ON notes(source_type, is_liked, is_collected);
CREATE INDEX IF NOT EXISTS idx_notes_author ON notes(author_id);
CREATE INDEX IF NOT EXISTS idx_media_note ON note_media(note_id, status);
CREATE INDEX IF NOT EXISTS idx_comments_note ON note_comments(note_id, like_count DESC);
CREATE INDEX IF NOT EXISTS idx_trend_items_snap ON trend_items(snapshot_id, rank_index);
"""


def _now_ms() -> int:
    return int(time.time() * 1000)


class Database:
    """Thread-safe SQLite repository supporting dynamic DB path changes."""

    def __init__(self, db_path: Path) -> None:
        self._db_path = Path(db_path)
        self._lock = threading.RLock()
        self.init_schema()

    @property
    def db_path(self) -> Path:
        return self._db_path

    def switch_path(self, new_path: Path) -> None:
        with self._lock:
            self._db_path = Path(new_path)
            self.init_schema()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self._db_path), timeout=30.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def init_schema(self) -> None:
        with self._lock, self.connect() as conn:
            conn.executescript(SCHEMA_SQL)

    # ------------------------------------------------------------------
    # Notes
    # ------------------------------------------------------------------
    def upsert_note(
        self,
        note: dict[str, Any],
        *,
        is_liked: Optional[bool] = None,
        is_collected: Optional[bool] = None,
        in_library: bool = True,
        source_ref: str = "",
    ) -> tuple[bool, dict[str, Any]]:
        """Insert or update a note; returns (is_new, full_note_dict)."""
        now = _now_ms()
        note_id = str(note["note_id"])
        with self._lock, self.connect() as conn:
            existing = conn.execute(
                "SELECT * FROM notes WHERE note_id = ?", (note_id,)
            ).fetchone()
            tags_json = json.dumps(note.get("tags") or [], ensure_ascii=False)

            if existing is None:
                conn.execute(
                    """
                    INSERT INTO notes (
                        note_id, note_url, xsec_token, xsec_source, note_type, has_live_photo,
                        title, desc, author_id, author_name, author_avatar, author_fans,
                        liked_count, collected_count, comment_count, share_count,
                        cover_url, video_url, xhs_tags_json, publish_time, ip_location,
                        source_type, source_ref, is_liked, is_collected, in_library,
                        detail_fetched, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        note_id,
                        note.get("note_url", ""),
                        note.get("xsec_token", ""),
                        note.get("xsec_source", ""),
                        note.get("note_type", "normal"),
                        1 if note.get("has_live_photo") else 0,
                        note.get("title", ""),
                        note.get("desc", ""),
                        note.get("author_id", ""),
                        note.get("author_name", ""),
                        note.get("author_avatar", ""),
                        int(note.get("author_fans") or 0),
                        int(note.get("liked_count") or 0),
                        int(note.get("collected_count") or 0),
                        int(note.get("comment_count") or 0),
                        int(note.get("share_count") or 0),
                        note.get("cover_url", ""),
                        note.get("video_url", ""),
                        tags_json,
                        int(note.get("publish_time") or 0),
                        note.get("ip_location", ""),
                        note.get("source_type", "manual"),
                        source_ref,
                        1 if is_liked else 0,
                        1 if is_collected else 0,
                        1 if in_library else 0,
                        1 if note.get("detail_fetched") else 0,
                        now,
                        now,
                    ),
                )
                is_new = True
            else:
                merged_liked = int(existing["is_liked"]) if is_liked is None else (1 if is_liked else 0)
                merged_collected = (
                    int(existing["is_collected"]) if is_collected is None else (1 if is_collected else 0)
                )
                merged_in_library = 1 if (in_library or existing["in_library"]) else 0
                conn.execute(
                    """
                    UPDATE notes SET
                        note_url = COALESCE(NULLIF(?, ''), note_url),
                        xsec_token = COALESCE(NULLIF(?, ''), xsec_token),
                        xsec_source = COALESCE(NULLIF(?, ''), xsec_source),
                        note_type = COALESCE(NULLIF(?, ''), note_type),
                        has_live_photo = MAX(has_live_photo, ?),
                        title = COALESCE(NULLIF(?, ''), title),
                        desc = CASE WHEN ? != '' THEN ? ELSE desc END,
                        author_id = COALESCE(NULLIF(?, ''), author_id),
                        author_name = COALESCE(NULLIF(?, ''), author_name),
                        author_avatar = COALESCE(NULLIF(?, ''), author_avatar),
                        author_fans = CASE WHEN ? > 0 THEN ? ELSE author_fans END,
                        liked_count = CASE WHEN ? > 0 THEN ? ELSE liked_count END,
                        collected_count = CASE WHEN ? > 0 THEN ? ELSE collected_count END,
                        comment_count = CASE WHEN ? > 0 THEN ? ELSE comment_count END,
                        share_count = CASE WHEN ? > 0 THEN ? ELSE share_count END,
                        cover_url = COALESCE(NULLIF(?, ''), cover_url),
                        video_url = COALESCE(NULLIF(?, ''), video_url),
                        xhs_tags_json = CASE WHEN ? != '[]' THEN ? ELSE xhs_tags_json END,
                        publish_time = CASE WHEN ? > 0 THEN ? ELSE publish_time END,
                        ip_location = COALESCE(NULLIF(?, ''), ip_location),
                        source_ref = COALESCE(NULLIF(?, ''), source_ref),
                        is_liked = ?,
                        is_collected = ?,
                        in_library = ?,
                        detail_fetched = MAX(detail_fetched, ?),
                        updated_at = ?
                    WHERE note_id = ?
                    """,
                    (
                        note.get("note_url", ""),
                        note.get("xsec_token", ""),
                        note.get("xsec_source", ""),
                        note.get("note_type", ""),
                        1 if note.get("has_live_photo") else 0,
                        note.get("title", ""),
                        note.get("desc", ""),
                        note.get("desc", ""),
                        note.get("author_id", ""),
                        note.get("author_name", ""),
                        note.get("author_avatar", ""),
                        int(note.get("author_fans") or 0),
                        int(note.get("author_fans") or 0),
                        int(note.get("liked_count") or 0),
                        int(note.get("liked_count") or 0),
                        int(note.get("collected_count") or 0),
                        int(note.get("collected_count") or 0),
                        int(note.get("comment_count") or 0),
                        int(note.get("comment_count") or 0),
                        int(note.get("share_count") or 0),
                        int(note.get("share_count") or 0),
                        note.get("cover_url", ""),
                        note.get("video_url", ""),
                        tags_json,
                        tags_json,
                        int(note.get("publish_time") or 0),
                        int(note.get("publish_time") or 0),
                        note.get("ip_location", ""),
                        source_ref,
                        merged_liked,
                        merged_collected,
                        merged_in_library,
                        1 if note.get("detail_fetched") else 0,
                        now,
                        note_id,
                    ),
                )
                is_new = False

            for m in note.get("media_items") or []:
                conn.execute(
                    """
                    INSERT INTO note_media (
                        note_id, media_type, order_index, remote_url, fallback_url, width, height
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(note_id, media_type, order_index) DO UPDATE SET
                        remote_url = excluded.remote_url,
                        fallback_url = COALESCE(NULLIF(excluded.fallback_url, ''), note_media.fallback_url),
                        width = CASE WHEN excluded.width > 0 THEN excluded.width ELSE note_media.width END,
                        height = CASE WHEN excluded.height > 0 THEN excluded.height ELSE note_media.height END
                    """,
                    (
                        note_id,
                        m["media_type"],
                        int(m.get("order_index") or 0),
                        m["remote_url"],
                        m.get("fallback_url", ""),
                        int(m.get("width") or 0),
                        int(m.get("height") or 0),
                    ),
                )

        return is_new, self.get_note(note_id) or {}

    def note_exists(self, note_id: str) -> bool:
        with self._lock, self.connect() as conn:
            row = conn.execute(
                "SELECT 1 FROM notes WHERE note_id = ?", (note_id,)
            ).fetchone()
            return row is not None

    def replace_comments(self, note_id: str, comments: list[dict[str, Any]]) -> None:
        with self._lock, self.connect() as conn:
            conn.execute("DELETE FROM note_comments WHERE note_id = ?", (note_id,))
            for c in comments:
                if not c.get("comment_id"):
                    continue
                conn.execute(
                    """
                    INSERT OR REPLACE INTO note_comments (
                        comment_id, note_id, user_id, nickname, avatar, content,
                        like_count, sub_comment_count, ip_location, create_time, pictures_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        c["comment_id"],
                        note_id,
                        c.get("user_id", ""),
                        c.get("nickname", ""),
                        c.get("avatar", ""),
                        c.get("content", ""),
                        int(c.get("like_count") or 0),
                        int(c.get("sub_comment_count") or 0),
                        c.get("ip_location", ""),
                        int(c.get("create_time") or 0),
                        json.dumps(c.get("pictures") or [], ensure_ascii=False),
                    ),
                )

    def _hydrate_note_row(self, conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
        note = dict(row)
        note["xhs_tags"] = json.loads(note.pop("xhs_tags_json", "[]") or "[]")
        note["has_live_photo"] = bool(note["has_live_photo"])
        note["is_liked"] = bool(note["is_liked"])
        note["is_collected"] = bool(note["is_collected"])
        note["in_library"] = bool(note["in_library"])
        note["detail_fetched"] = bool(note["detail_fetched"])
        liked = max(1, note["liked_count"])
        note["collect_like_ratio"] = round(note["collected_count"] / liked, 2) if note["liked_count"] > 0 else 0.0

        media_rows = conn.execute(
            "SELECT * FROM note_media WHERE note_id = ? ORDER BY order_index ASC, id ASC",
            (note["note_id"],),
        ).fetchall()
        note["media"] = [dict(r) for r in media_rows]

        tag_rows = conn.execute(
            """
            SELECT ct.id, ct.name, ct.color
            FROM custom_tags ct
            JOIN note_custom_tags nct ON nct.tag_id = ct.id
            WHERE nct.note_id = ?
            ORDER BY ct.name ASC
            """,
            (note["note_id"],),
        ).fetchall()
        note["custom_tags"] = [dict(r) for r in tag_rows]

        board_rows = conn.execute(
            """
            SELECT b.id, b.name, b.color, b.status
            FROM boards b
            JOIN board_notes bn ON bn.board_id = b.id
            WHERE bn.note_id = ?
            ORDER BY bn.added_at DESC
            """,
            (note["note_id"],),
        ).fetchall()
        note["boards"] = [dict(r) for r in board_rows]
        return note

    def get_note(self, note_id: str, *, include_comments: bool = True) -> Optional[dict[str, Any]]:
        with self._lock, self.connect() as conn:
            row = conn.execute("SELECT * FROM notes WHERE note_id = ?", (note_id,)).fetchone()
            if row is None:
                return None
            note = self._hydrate_note_row(conn, row)
            if include_comments:
                c_rows = conn.execute(
                    "SELECT * FROM note_comments WHERE note_id = ? ORDER BY like_count DESC",
                    (note_id,),
                ).fetchall()
                comments = []
                for r in c_rows:
                    item = dict(r)
                    item["pictures"] = json.loads(item.pop("pictures_json", "[]") or "[]")
                    comments.append(item)
                note["comments"] = comments
            return note

    def list_notes(
        self,
        *,
        search: str = "",
        source: str = "all",
        note_type: str = "all",
        board_id: Optional[int] = None,
        tag_id: Optional[int] = None,
        sort: str = "created_desc",
        page: int = 1,
        page_size: int = 40,
    ) -> dict[str, Any]:
        where = ["n.in_library = 1"]
        params: list[Any] = []
        joins: list[str] = []

        if search.strip():
            q = f"%{search.strip()}%"
            where.append(
                "(n.title LIKE ? OR n.desc LIKE ? OR n.author_name LIKE ? OR n.xhs_tags_json LIKE ? OR n.annotation LIKE ?)"
            )
            params.extend([q, q, q, q, q])

        if source == "liked":
            where.append("n.is_liked = 1")
        elif source == "collected":
            where.append("n.is_collected = 1")
        elif source in ("manual", "creator", "search"):
            where.append("n.source_type = ?")
            params.append(source)

        if note_type in ("normal", "video"):
            where.append("n.note_type = ?")
            params.append(note_type)
        elif note_type == "live_photo":
            where.append("n.has_live_photo = 1")

        if board_id is not None:
            joins.append("JOIN board_notes bn ON bn.note_id = n.note_id")
            where.append("bn.board_id = ?")
            params.append(board_id)

        if tag_id is not None:
            joins.append("JOIN note_custom_tags nct ON nct.note_id = n.note_id")
            where.append("nct.tag_id = ?")
            params.append(tag_id)

        sort_map = {
            "created_desc": "n.created_at DESC",
            "publish_desc": "n.publish_time DESC, n.created_at DESC",
            "liked_desc": "n.liked_count DESC",
            "collected_desc": "n.collected_count DESC",
            "ratio_desc": "(CASE WHEN n.liked_count > 0 THEN CAST(n.collected_count AS REAL) / n.liked_count ELSE 0 END) DESC",
        }
        order_by = sort_map.get(sort, "n.created_at DESC")
        join_sql = " ".join(joins)
        where_sql = " AND ".join(where)

        offset = max(0, (page - 1) * page_size)
        with self._lock, self.connect() as conn:
            total = conn.execute(
                f"SELECT COUNT(DISTINCT n.note_id) AS cnt FROM notes n {join_sql} WHERE {where_sql}",
                params,
            ).fetchone()["cnt"]
            rows = conn.execute(
                f"""
                SELECT DISTINCT n.*
                FROM notes n
                {join_sql}
                WHERE {where_sql}
                ORDER BY {order_by}
                LIMIT ? OFFSET ?
                """,
                [*params, page_size, offset],
            ).fetchall()
            items = [self._hydrate_note_row(conn, r) for r in rows]
        return {"items": items, "total": total, "page": page, "page_size": page_size}

    def update_note_annotations(
        self,
        note_id: str,
        *,
        annotation: Optional[str] = None,
        cover_note: Optional[str] = None,
        hook_note: Optional[str] = None,
        custom_tags: Optional[list[str]] = None,
        board_ids: Optional[list[int]] = None,
    ) -> Optional[dict[str, Any]]:
        now = _now_ms()
        with self._lock, self.connect() as conn:
            row = conn.execute("SELECT 1 FROM notes WHERE note_id = ?", (note_id,)).fetchone()
            if row is None:
                return None

            updates = ["updated_at = ?"]
            params: list[Any] = [now]
            if annotation is not None:
                updates.append("annotation = ?")
                params.append(annotation)
            if cover_note is not None:
                updates.append("cover_note = ?")
                params.append(cover_note)
            if hook_note is not None:
                updates.append("hook_note = ?")
                params.append(hook_note)
            params.append(note_id)
            conn.execute(f"UPDATE notes SET {', '.join(updates)} WHERE note_id = ?", params)

            if custom_tags is not None:
                conn.execute("DELETE FROM note_custom_tags WHERE note_id = ?", (note_id,))
                for raw_name in custom_tags:
                    name = raw_name.strip()
                    if not name:
                        continue
                    conn.execute(
                        "INSERT OR IGNORE INTO custom_tags (name) VALUES (?)", (name,)
                    )
                    tag_id = conn.execute(
                        "SELECT id FROM custom_tags WHERE name = ?", (name,)
                    ).fetchone()["id"]
                    conn.execute(
                        "INSERT OR IGNORE INTO note_custom_tags (note_id, tag_id) VALUES (?, ?)",
                        (note_id, tag_id),
                    )

            if board_ids is not None:
                conn.execute("DELETE FROM board_notes WHERE note_id = ?", (note_id,))
                for bid in board_ids:
                    conn.execute(
                        "INSERT OR IGNORE INTO board_notes (board_id, note_id, added_at) VALUES (?, ?, ?)",
                        (int(bid), note_id, now),
                    )

        return self.get_note(note_id)

    def delete_note(self, note_id: str) -> bool:
        with self._lock, self.connect() as conn:
            cur = conn.execute("DELETE FROM notes WHERE note_id = ?", (note_id,))
            return cur.rowcount > 0

    def get_library_stats(self) -> dict[str, Any]:
        with self._lock, self.connect() as conn:
            row = conn.execute(
                """
                SELECT
                    COUNT(*) AS total,
                    SUM(CASE WHEN is_liked = 1 THEN 1 ELSE 0 END) AS liked,
                    SUM(CASE WHEN is_collected = 1 THEN 1 ELSE 0 END) AS collected,
                    SUM(CASE WHEN note_type = 'video' THEN 1 ELSE 0 END) AS video,
                    SUM(CASE WHEN has_live_photo = 1 THEN 1 ELSE 0 END) AS live_photo
                FROM notes WHERE in_library = 1
                """
            ).fetchone()
            media_row = conn.execute(
                """
                SELECT
                    COUNT(*) AS total_media,
                    SUM(CASE WHEN status = 'downloaded' THEN 1 ELSE 0 END) AS downloaded_media,
                    SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_media,
                    COALESCE(SUM(file_size), 0) AS total_bytes
                FROM note_media
                """
            ).fetchone()
            return {
                "total_notes": int(row["total"] or 0),
                "liked_notes": int(row["liked"] or 0),
                "collected_notes": int(row["collected"] or 0),
                "video_notes": int(row["video"] or 0),
                "live_photo_notes": int(row["live_photo"] or 0),
                "total_media": int(media_row["total_media"] or 0),
                "downloaded_media": int(media_row["downloaded_media"] or 0),
                "pending_media": int(media_row["pending_media"] or 0),
                "total_media_bytes": int(media_row["total_bytes"] or 0),
            }

    # ------------------------------------------------------------------
    # Media
    # ------------------------------------------------------------------
    def get_media(self, media_id: int) -> Optional[dict[str, Any]]:
        with self._lock, self.connect() as conn:
            row = conn.execute("SELECT * FROM note_media WHERE id = ?", (media_id,)).fetchone()
            return dict(row) if row else None

    def get_pending_media(
        self,
        *,
        include_images: bool = True,
        include_videos: bool = False,
        include_live_photos: bool = True,
        note_id: Optional[str] = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        types: list[str] = []
        if include_images:
            types.append("image")
        if include_videos:
            types.append("video")
        if include_live_photos:
            types.append("live_photo")
        if not types:
            return []

        placeholders = ",".join("?" for _ in types)
        params: list[Any] = list(types)
        note_clause = ""
        if note_id:
            note_clause = "AND m.note_id = ?"
            params.append(note_id)
        params.append(limit)

        with self._lock, self.connect() as conn:
            rows = conn.execute(
                f"""
                SELECT m.*, n.title AS note_title, n.author_name AS author_name
                FROM note_media m
                JOIN notes n ON n.note_id = m.note_id
                WHERE m.status IN ('pending', 'failed')
                  AND m.media_type IN ({placeholders})
                  AND n.in_library = 1
                  {note_clause}
                ORDER BY m.id ASC
                LIMIT ?
                """,
                params,
            ).fetchall()
            return [dict(r) for r in rows]

    def update_media_status(
        self,
        media_id: int,
        *,
        status: str,
        local_path: str = "",
        file_size: int = 0,
        error_msg: str = "",
    ) -> None:
        with self._lock, self.connect() as conn:
            conn.execute(
                """
                UPDATE note_media
                SET status = ?, local_path = COALESCE(NULLIF(?, ''), local_path),
                    file_size = CASE WHEN ? > 0 THEN ? ELSE file_size END,
                    error_msg = ?
                WHERE id = ?
                """,
                (status, local_path, file_size, file_size, error_msg, media_id),
            )

    # ------------------------------------------------------------------
    # Custom Tags & Topic Boards
    # ------------------------------------------------------------------
    def list_custom_tags(self) -> list[dict[str, Any]]:
        with self._lock, self.connect() as conn:
            rows = conn.execute(
                """
                SELECT ct.id, ct.name, ct.color, COUNT(nct.note_id) AS note_count
                FROM custom_tags ct
                LEFT JOIN note_custom_tags nct ON nct.tag_id = ct.id
                GROUP BY ct.id
                ORDER BY note_count DESC, ct.name ASC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def list_boards(self) -> list[dict[str, Any]]:
        with self._lock, self.connect() as conn:
            rows = conn.execute(
                """
                SELECT b.*, COUNT(bn.note_id) AS note_count
                FROM boards b
                LEFT JOIN board_notes bn ON bn.board_id = b.id
                GROUP BY b.id
                ORDER BY b.updated_at DESC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def create_board(
        self,
        name: str,
        description: str = "",
        color: str = "#ff2442",
        status: str = "planning",
    ) -> dict[str, Any]:
        now = _now_ms()
        with self._lock, self.connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO boards (name, description, color, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (name.strip(), description.strip(), color, status, now, now),
            )
            board_id = cur.lastrowid
            row = conn.execute(
                "SELECT b.*, 0 AS note_count FROM boards b WHERE b.id = ?", (board_id,)
            ).fetchone()
            return dict(row)

    def update_board(
        self,
        board_id: int,
        *,
        name: Optional[str] = None,
        description: Optional[str] = None,
        color: Optional[str] = None,
        status: Optional[str] = None,
    ) -> Optional[dict[str, Any]]:
        now = _now_ms()
        with self._lock, self.connect() as conn:
            row = conn.execute("SELECT 1 FROM boards WHERE id = ?", (board_id,)).fetchone()
            if row is None:
                return None
            updates = ["updated_at = ?"]
            params: list[Any] = [now]
            if name is not None:
                updates.append("name = ?")
                params.append(name.strip())
            if description is not None:
                updates.append("description = ?")
                params.append(description.strip())
            if color is not None:
                updates.append("color = ?")
                params.append(color)
            if status is not None:
                updates.append("status = ?")
                params.append(status)
            params.append(board_id)
            conn.execute(f"UPDATE boards SET {', '.join(updates)} WHERE id = ?", params)
            out = conn.execute(
                """
                SELECT b.*, COUNT(bn.note_id) AS note_count
                FROM boards b
                LEFT JOIN board_notes bn ON bn.board_id = b.id
                WHERE b.id = ?
                GROUP BY b.id
                """,
                (board_id,),
            ).fetchone()
            return dict(out)

    def delete_board(self, board_id: int) -> bool:
        with self._lock, self.connect() as conn:
            cur = conn.execute("DELETE FROM boards WHERE id = ?", (board_id,))
            return cur.rowcount > 0

    def add_note_to_board(self, board_id: int, note_id: str) -> None:
        now = _now_ms()
        with self._lock, self.connect() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO board_notes (board_id, note_id, added_at) VALUES (?, ?, ?)",
                (board_id, note_id, now),
            )
            conn.execute("UPDATE boards SET updated_at = ? WHERE id = ?", (now, board_id))

    def remove_note_from_board(self, board_id: int, note_id: str) -> None:
        with self._lock, self.connect() as conn:
            conn.execute(
                "DELETE FROM board_notes WHERE board_id = ? AND note_id = ?",
                (board_id, note_id),
            )

    # ------------------------------------------------------------------
    # Trends
    # ------------------------------------------------------------------
    def create_trend_snapshot(
        self,
        *,
        keyword: str,
        sort_type: str,
        note_type_filter: int,
        items: list[dict[str, Any]],
        analytics: dict[str, Any],
    ) -> dict[str, Any]:
        now = _now_ms()
        with self._lock, self.connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO trend_snapshots (
                    keyword, sort_type, note_type_filter, total_notes, analytics_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    keyword,
                    sort_type,
                    int(note_type_filter),
                    len(items),
                    json.dumps(analytics, ensure_ascii=False),
                    now,
                ),
            )
            snapshot_id = int(cur.lastrowid)
            for idx, item in enumerate(items):
                in_lib = (
                    conn.execute(
                        "SELECT 1 FROM notes WHERE note_id = ? AND in_library = 1",
                        (item["note_id"],),
                    ).fetchone()
                    is not None
                )
                conn.execute(
                    """
                    INSERT INTO trend_items (
                        snapshot_id, note_id, rank_index, title, desc, note_type,
                        author_id, author_name, author_avatar, author_fans,
                        liked_count, collected_count, comment_count, share_count,
                        cover_url, note_url, xsec_token, xsec_source, tags_json,
                        publish_time, saved_to_library
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        snapshot_id,
                        item["note_id"],
                        idx,
                        item.get("title", ""),
                        item.get("desc", ""),
                        item.get("note_type", "normal"),
                        item.get("author_id", ""),
                        item.get("author_name", ""),
                        item.get("author_avatar", ""),
                        int(item.get("author_fans") or 0),
                        int(item.get("liked_count") or 0),
                        int(item.get("collected_count") or 0),
                        int(item.get("comment_count") or 0),
                        int(item.get("share_count") or 0),
                        item.get("cover_url", ""),
                        item.get("note_url", ""),
                        item.get("xsec_token", ""),
                        item.get("xsec_source", ""),
                        json.dumps(item.get("tags") or [], ensure_ascii=False),
                        int(item.get("publish_time") or 0),
                        1 if in_lib else 0,
                    ),
                )
        return self.get_trend_snapshot(snapshot_id) or {}

    def list_trend_snapshots(self, keyword: str = "") -> list[dict[str, Any]]:
        with self._lock, self.connect() as conn:
            if keyword.strip():
                rows = conn.execute(
                    "SELECT * FROM trend_snapshots WHERE keyword = ? ORDER BY created_at DESC",
                    (keyword.strip(),),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM trend_snapshots ORDER BY created_at DESC LIMIT 100"
                ).fetchall()
            result = []
            for r in rows:
                d = dict(r)
                d["analytics"] = json.loads(d.pop("analytics_json", "{}") or "{}")
                d["ai_summary"] = json.loads(d.pop("ai_summary_json", "{}") or "{}")
                result.append(d)
            return result

    def get_trend_snapshot(self, snapshot_id: int) -> Optional[dict[str, Any]]:
        with self._lock, self.connect() as conn:
            row = conn.execute(
                "SELECT * FROM trend_snapshots WHERE id = ?", (snapshot_id,)
            ).fetchone()
            if row is None:
                return None
            snap = dict(row)
            snap["analytics"] = json.loads(snap.pop("analytics_json", "{}") or "{}")
            snap["ai_summary"] = json.loads(snap.pop("ai_summary_json", "{}") or "{}")
            item_rows = conn.execute(
                "SELECT * FROM trend_items WHERE snapshot_id = ? ORDER BY rank_index ASC",
                (snapshot_id,),
            ).fetchall()
            items = []
            for r in item_rows:
                it = dict(r)
                it["tags"] = json.loads(it.pop("tags_json", "[]") or "[]")
                it["saved_to_library"] = bool(it["saved_to_library"])
                liked = max(1, it["liked_count"])
                it["collect_like_ratio"] = round(it["collected_count"] / liked, 2) if it["liked_count"] > 0 else 0.0
                items.append(it)
            snap["items"] = items
            return snap

    def update_trend_ai_summary(self, snapshot_id: int, ai_summary: dict[str, Any]) -> None:
        with self._lock, self.connect() as conn:
            conn.execute(
                "UPDATE trend_snapshots SET ai_summary_json = ? WHERE id = ?",
                (json.dumps(ai_summary, ensure_ascii=False), snapshot_id),
            )

    def mark_trend_item_saved(self, note_id: str) -> None:
        with self._lock, self.connect() as conn:
            conn.execute(
                "UPDATE trend_items SET saved_to_library = 1 WHERE note_id = ?",
                (note_id,),
            )

    def delete_trend_snapshot(self, snapshot_id: int) -> bool:
        with self._lock, self.connect() as conn:
            cur = conn.execute("DELETE FROM trend_snapshots WHERE id = ?", (snapshot_id,))
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Sync Jobs
    # ------------------------------------------------------------------
    def create_sync_job(self, job_id: str, job_type: str, target: str = "") -> dict[str, Any]:
        now = _now_ms()
        with self._lock, self.connect() as conn:
            conn.execute(
                """
                INSERT INTO sync_jobs (
                    id, job_type, target, status, created_at, updated_at
                ) VALUES (?, ?, ?, 'running', ?, ?)
                """,
                (job_id, job_type, target, now, now),
            )
            return dict(conn.execute("SELECT * FROM sync_jobs WHERE id = ?", (job_id,)).fetchone())

    def update_sync_job(self, job_id: str, **fields: Any) -> Optional[dict[str, Any]]:
        allowed = {
            "status",
            "total_count",
            "processed_count",
            "added_count",
            "skipped_count",
            "cursor_checkpoint",
            "message",
            "error_code",
        }
        updates = ["updated_at = ?"]
        params: list[Any] = [_now_ms()]
        for k, v in fields.items():
            if k in allowed:
                updates.append(f"{k} = ?")
                params.append(v)
        params.append(job_id)
        with self._lock, self.connect() as conn:
            conn.execute(f"UPDATE sync_jobs SET {', '.join(updates)} WHERE id = ?", params)
            row = conn.execute("SELECT * FROM sync_jobs WHERE id = ?", (job_id,)).fetchone()
            return dict(row) if row else None

    def get_sync_job(self, job_id: str) -> Optional[dict[str, Any]]:
        with self._lock, self.connect() as conn:
            row = conn.execute("SELECT * FROM sync_jobs WHERE id = ?", (job_id,)).fetchone()
            return dict(row) if row else None

    def list_sync_jobs(self, limit: int = 30) -> list[dict[str, Any]]:
        with self._lock, self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM sync_jobs ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    # ------------------------------------------------------------------
    # Storage Summary & Cleanup
    # ------------------------------------------------------------------
    def get_storage_counts(self) -> dict[str, int]:
        with self._lock, self.connect() as conn:
            def _cnt(table: str) -> int:
                return int(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] or 0)

            return {
                "notes": _cnt("notes"),
                "comments": _cnt("note_comments"),
                "media_records": _cnt("note_media"),
                "boards": _cnt("boards"),
                "custom_tags": _cnt("custom_tags"),
                "trend_snapshots": _cnt("trend_snapshots"),
                "sync_jobs": _cnt("sync_jobs"),
            }

    def clear_data(
        self,
        *,
        clear_notes: bool = False,
        clear_media_records_status: bool = False,
        clear_boards: bool = False,
        clear_trends: bool = False,
        clear_sync_jobs: bool = False,
    ) -> dict[str, int]:
        deleted: dict[str, int] = {
            "notes": 0,
            "boards": 0,
            "trend_snapshots": 0,
            "sync_jobs": 0,
        }
        with self._lock:
            with self.connect() as conn:
                if clear_notes:
                    deleted["notes"] = int(conn.execute("DELETE FROM notes").rowcount or 0)
                    conn.execute("DELETE FROM custom_tags")
                    conn.execute("UPDATE trend_items SET saved_to_library = 0")
                elif clear_media_records_status:
                    conn.execute(
                        "UPDATE note_media SET status = 'pending', local_path = '', file_size = 0, error_msg = ''"
                    )
                if clear_boards:
                    deleted["boards"] = int(conn.execute("DELETE FROM boards").rowcount or 0)
                if clear_trends:
                    deleted["trend_snapshots"] = int(
                        conn.execute("DELETE FROM trend_snapshots").rowcount or 0
                    )
                if clear_sync_jobs:
                    deleted["sync_jobs"] = int(conn.execute("DELETE FROM sync_jobs").rowcount or 0)

            # Reclaim disk space cleanly outside transaction
            conn = sqlite3.connect(str(self._db_path), timeout=30.0)
            try:
                conn.execute("VACUUM")
            finally:
                conn.close()
        return deleted
