"""Export service producing Markdown bundles (with local images) and Excel/CSV tables."""

from __future__ import annotations

import csv
import datetime
import re
import shutil
from pathlib import Path
from typing import Any

import openpyxl

from app.config import SettingsManager


def _safe_name(text: str, max_len: int = 36) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\r\n]+', "_", (text or "").strip())
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ._")
    return (cleaned or "note")[:max_len]


def _clean_excel_text(text: Any) -> str:
    return re.sub(r"[\000-\010]|[\013-\014]|[\016-\037]", "", str(text or ""))


def _fmt_ts(ts: int) -> str:
    if not ts:
        return ""
    if ts > 10_000_000_000:
        ts = ts // 1000
    try:
        return datetime.datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M:%S")
    except (OSError, ValueError):
        return ""


class ExportService:
    """Exports competitor notes into Markdown folders, Excel workbooks, or CSV files."""

    def __init__(self, settings: SettingsManager) -> None:
        self.settings = settings

    def export_notes(
        self,
        notes: list[dict[str, Any]],
        *,
        fmt: str = "markdown",
        bundle_name: str = "xhs_export",
        include_comments: bool = True,
        output_dir: str = "",
    ) -> dict[str, Any]:
        base_dir = Path(output_dir) if output_dir else self.settings.export_dir
        base_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        safe_bundle = _safe_name(bundle_name, 30)

        if fmt == "excel":
            target = base_dir / f"{safe_bundle}_{stamp}.xlsx"
            self._write_excel(notes, target, include_comments=include_comments)
            return {"format": "excel", "path": str(target), "count": len(notes)}
        if fmt == "csv":
            target = base_dir / f"{safe_bundle}_{stamp}.csv"
            self._write_csv(notes, target)
            return {"format": "csv", "path": str(target), "count": len(notes)}

        # Default: Markdown bundle with copied local assets + index.md
        target_dir = base_dir / f"{safe_bundle}_{stamp}"
        self._write_markdown_bundle(notes, target_dir, include_comments=include_comments)
        return {"format": "markdown", "path": str(target_dir), "count": len(notes)}

    def export_markdown_document(
        self,
        *,
        filename: str,
        content: str,
        output_dir: str = "",
    ) -> dict[str, Any]:
        base_dir = Path(output_dir) if output_dir else self.settings.export_dir
        base_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        stem = _safe_name(filename.removesuffix(".md"), 48)
        target = base_dir / f"{stem}_{stamp}.md"
        target.write_text(content, encoding="utf-8")
        return {
            "format": "markdown",
            "filename": target.name,
            "path": str(target),
            "dir": str(base_dir),
        }

    def _write_markdown_bundle(
        self,
        notes: list[dict[str, Any]],
        target_dir: Path,
        *,
        include_comments: bool,
    ) -> None:
        target_dir.mkdir(parents=True, exist_ok=True)
        assets_dir = target_dir / "assets"
        assets_dir.mkdir(exist_ok=True)

        index_lines = [
            f"# 小红书竞品参考合集（共 {len(notes)} 篇）",
            "",
            f"导出时间：{datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
            "",
            "| # | 标题 | 作者 | 类型 | 点赞 | 收藏 | 评论 | 藏赞比 | 链接 |",
            "|---|---|---|---|---:|---:|---:|---:|---|",
        ]

        for idx, note in enumerate(notes, 1):
            note_id = note["note_id"]
            fname = f"{idx:02d}_{_safe_name(note.get('title', ''), 28)}_{note_id[:8]}.md"
            md_path = target_dir / fname

            ratio = note.get("collect_like_ratio", 0.0)
            index_lines.append(
                f"| {idx} | [{note.get('title', '无标题').replace('|', ' ')}](./{fname}) "
                f"| {note.get('author_name', '')} | {note.get('note_type', 'normal')} "
                f"| {note.get('liked_count', 0)} | {note.get('collected_count', 0)} "
                f"| {note.get('comment_count', 0)} | {ratio} | [原帖]({note.get('note_url', '')}) |"
            )

            lines = [
                f"# {note.get('title', '无标题')}",
                "",
                f"- **作者**：{note.get('author_name', '')}",
                f"- **类型**：{'视频' if note.get('note_type') == 'video' else '图文'}"
                + ("（含实况图）" if note.get("has_live_photo") else ""),
                f"- **互动数据**：点赞 {note.get('liked_count', 0)} · 收藏 {note.get('collected_count', 0)} · 评论 {note.get('comment_count', 0)} · 分享 {note.get('share_count', 0)}（藏赞比 {ratio}）",
                f"- **发布时间**：{_fmt_ts(int(note.get('publish_time') or 0))}",
                f"- **原帖链接**：{note.get('note_url', '')}",
            ]
            xhs_tags = note.get("xhs_tags") or []
            if xhs_tags:
                lines.append("- **原始话题**：" + " ".join(f"#{t}" for t in xhs_tags))
            custom_tags = [t["name"] for t in (note.get("custom_tags") or [])]
            if custom_tags:
                lines.append("- **自定义标签**：" + "、".join(custom_tags))

            if note.get("cover_note") or note.get("hook_note") or note.get("annotation"):
                lines.extend(["", "## 我的拆解批注"])
                if note.get("cover_note"):
                    lines.append(f"- **封面拆解**：{note['cover_note']}")
                if note.get("hook_note"):
                    lines.append(f"- **开头钩子**：{note['hook_note']}")
                if note.get("annotation"):
                    lines.extend(["", note["annotation"]])

            lines.extend(["", "## 正文文案", "", note.get("desc") or "（无正文）", ""])

            media_list = note.get("media") or []
            if media_list:
                lines.append("## 媒体素材")
                lines.append("")
                for m in media_list:
                    mtype = m.get("media_type", "image")
                    local_path = m.get("local_path") or ""
                    rel_ref = ""
                    if local_path and Path(local_path).is_file():
                        src = Path(local_path)
                        dst_name = f"{note_id}_{mtype}_{m.get('order_index', 0):02d}{src.suffix}"
                        shutil.copy2(src, assets_dir / dst_name)
                        rel_ref = f"./assets/{dst_name}"
                    if mtype == "image":
                        img_src = rel_ref or m.get("remote_url", "")
                        if img_src:
                            lines.append(f"![图片 {m.get('order_index', 0) + 1}]({img_src})")
                    else:
                        ref = rel_ref or m.get("remote_url", "")
                        if ref:
                            label = "实况视频" if mtype == "live_photo" else "视频文件"
                            lines.append(f"- [{label}]({ref})")
                lines.append("")

            if include_comments and note.get("comments"):
                lines.append("## 高赞评论精选")
                lines.append("")
                for c in note["comments"]:
                    lines.append(
                        f"- **{c.get('nickname', '用户')}**（赞 {c.get('like_count', 0)}）：{c.get('content', '')}"
                    )
                lines.append("")

            md_path.write_text("\n".join(lines), encoding="utf-8")

        (target_dir / "README.md").write_text("\n".join(index_lines), encoding="utf-8")

    def _write_excel(
        self, notes: list[dict[str, Any]], target: Path, *, include_comments: bool
    ) -> None:
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "竞品笔记"
        headers = [
            "笔记ID", "标题", "正文文案", "类型", "作者", "点赞数", "收藏数", "评论数",
            "分享数", "藏赞比", "原始话题", "自定义标签", "所属选题", "封面拆解",
            "开头钩子", "个人批注", "发布时间", "原帖链接",
        ]
        ws.append(headers)
        for n in notes:
            ws.append([
                _clean_excel_text(n.get("note_id")),
                _clean_excel_text(n.get("title")),
                _clean_excel_text(n.get("desc")),
                "视频" if n.get("note_type") == "video" else "图文",
                _clean_excel_text(n.get("author_name")),
                int(n.get("liked_count") or 0),
                int(n.get("collected_count") or 0),
                int(n.get("comment_count") or 0),
                int(n.get("share_count") or 0),
                float(n.get("collect_like_ratio") or 0.0),
                _clean_excel_text(", ".join(n.get("xhs_tags") or [])),
                _clean_excel_text(", ".join(t["name"] for t in (n.get("custom_tags") or []))),
                _clean_excel_text(", ".join(b["name"] for b in (n.get("boards") or []))),
                _clean_excel_text(n.get("cover_note")),
                _clean_excel_text(n.get("hook_note")),
                _clean_excel_text(n.get("annotation")),
                _fmt_ts(int(n.get("publish_time") or 0)),
                _clean_excel_text(n.get("note_url")),
            ])

        if include_comments:
            cws = wb.create_sheet(title="高赞评论")
            cws.append(["笔记ID", "笔记标题", "评论者", "点赞数", "评论内容", "IP属地", "评论时间"])
            for n in notes:
                for c in n.get("comments") or []:
                    cws.append([
                        _clean_excel_text(n.get("note_id")),
                        _clean_excel_text(n.get("title")),
                        _clean_excel_text(c.get("nickname")),
                        int(c.get("like_count") or 0),
                        _clean_excel_text(c.get("content")),
                        _clean_excel_text(c.get("ip_location")),
                        _fmt_ts(int(c.get("create_time") or 0)),
                    ])

        wb.save(str(target))

    def _write_csv(self, notes: list[dict[str, Any]], target: Path) -> None:
        headers = [
            "note_id", "title", "desc", "note_type", "author_name", "liked_count",
            "collected_count", "comment_count", "share_count", "collect_like_ratio",
            "xhs_tags", "custom_tags", "annotation", "publish_time", "note_url",
        ]
        with open(target, "w", encoding="utf-8-sig", newline="") as fh:
            writer = csv.writer(fh)
            writer.writerow(headers)
            for n in notes:
                writer.writerow([
                    n.get("note_id", ""),
                    n.get("title", ""),
                    n.get("desc", ""),
                    n.get("note_type", "normal"),
                    n.get("author_name", ""),
                    int(n.get("liked_count") or 0),
                    int(n.get("collected_count") or 0),
                    int(n.get("comment_count") or 0),
                    int(n.get("share_count") or 0),
                    float(n.get("collect_like_ratio") or 0.0),
                    "|".join(n.get("xhs_tags") or []),
                    "|".join(t["name"] for t in (n.get("custom_tags") or [])),
                    n.get("annotation", ""),
                    _fmt_ts(int(n.get("publish_time") or 0)),
                    n.get("note_url", ""),
                ])
