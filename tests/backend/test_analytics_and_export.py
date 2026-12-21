"""Tests for trend analytics, snapshot comparison, and Markdown/Excel/CSV export."""

from __future__ import annotations

import sys
from pathlib import Path

import openpyxl

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import SettingsManager
from app.services.analytics_service import compare_trend_snapshots, compute_trend_analytics
from app.services.export_service import ExportService


def _sample_items():
    return [
        {
            "note_id": "n1",
            "title": "早八通勤穿搭合集，显瘦又高级",
            "desc": "分享五套职场穿搭公式",
            "note_type": "normal",
            "author_name": "穿搭A",
            "liked_count": 5000,
            "collected_count": 4500,
            "comment_count": 200,
            "tags": ["早八穿搭", "显瘦"],
            "publish_time": 1730000000000,
        },
        {
            "note_id": "n2",
            "title": "微胖梨形显瘦穿搭避雷指南",
            "desc": "实测显瘦裤子推荐",
            "note_type": "video",
            "author_name": "穿搭B",
            "liked_count": 1200,
            "collected_count": 1800,
            "comment_count": 60,
            "tags": ["早八穿搭", "梨形身材"],
            "publish_time": 1730010000000,
        },
        {
            "note_id": "n3",
            "title": "极简衣橱胶囊搭配思路",
            "desc": "十件单品穿一个月",
            "note_type": "normal",
            "author_name": "穿搭C",
            "liked_count": 300,
            "collected_count": 420,
            "comment_count": 15,
            "tags": ["极简穿搭"],
            "publish_time": 1730020000000,
        },
    ]


def test_trend_analytics_and_compare():
    items = _sample_items()
    analytics = compute_trend_analytics(items, keyword="穿搭")
    assert analytics["total_notes"] == 3
    assert analytics["summary"]["avg_liked"] == 2167
    assert analytics["summary"]["median_liked"] == 1200
    assert analytics["summary"]["video_ratio"] == 33.3
    assert analytics["summary"]["image_ratio"] == 66.7
    assert any(t["tag"] == "早八穿搭" and t["count"] == 2 for t in analytics["top_hashtags"])
    assert len(analytics["top_words"]) > 0

    prev_snap = {"id": 1, "created_at": 1000, "analytics": analytics, "items": items[:2]}
    cur_items = items + [{**items[0], "note_id": "n4", "liked_count": 12000}]
    cur_analytics = compute_trend_analytics(cur_items, keyword="穿搭")
    cur_snap = {"id": 2, "created_at": 2000, "analytics": cur_analytics, "items": cur_items}

    diff = compare_trend_snapshots(cur_snap, prev_snap)
    assert diff["new_entries_count"] == 2
    assert diff["retained_count"] == 2
    assert diff["metrics"]["avg_liked"]["diff"] > 0


def test_export_markdown_excel_csv(tmp_path: Path):
    settings = SettingsManager(config_root=tmp_path / "cfg")
    settings.update({"data_dir": str(tmp_path / "data")})
    exporter = ExportService(settings)

    img_file = tmp_path / "sample.jpg"
    img_file.write_bytes(b"\xff\xd8\xff\xe0testjpeg")

    notes = [
        {
            "note_id": "n100",
            "title": "测试导出笔记",
            "desc": "正文内容测试",
            "note_type": "normal",
            "has_live_photo": False,
            "author_name": "作者甲",
            "liked_count": 880,
            "collected_count": 990,
            "comment_count": 45,
            "share_count": 12,
            "collect_like_ratio": 1.13,
            "xhs_tags": ["干货", "测试"],
            "custom_tags": [{"id": 1, "name": "封面好看"}],
            "boards": [{"id": 1, "name": "秋季选题"}],
            "cover_note": "大字标题清晰",
            "hook_note": "痛点提问开头",
            "annotation": "值得仿写结构",
            "publish_time": 1730000000000,
            "note_url": "https://www.xiaohongshu.com/explore/n100",
            "media": [
                {
                    "media_type": "image",
                    "order_index": 0,
                    "local_path": str(img_file),
                    "remote_url": "https://ci.xiaohongshu.com/x",
                }
            ],
            "comments": [
                {"nickname": "粉丝1", "like_count": 50, "content": "太实用了！", "ip_location": "广东", "create_time": 1730000200000}
            ],
        }
    ]

    md_res = exporter.export_notes(notes, fmt="markdown", bundle_name="demo")
    md_dir = Path(md_res["path"])
    assert (md_dir / "README.md").is_file()
    assert (md_dir / "assets" / "n100_image_00.jpg").is_file()
    md_files = [p for p in md_dir.glob("*.md") if p.name != "README.md"]
    assert len(md_files) == 1
    content = md_files[0].read_text(encoding="utf-8")
    assert "大字标题清晰" in content
    assert "太实用了！" in content

    xlsx_res = exporter.export_notes(notes, fmt="excel", bundle_name="demo")
    wb = openpyxl.load_workbook(xlsx_res["path"])
    assert "竞品笔记" in wb.sheetnames
    assert "高赞评论" in wb.sheetnames
    assert wb["竞品笔记"].cell(2, 2).value == "测试导出笔记"

    csv_res = exporter.export_notes(notes, fmt="csv", bundle_name="demo")
    assert Path(csv_res["path"]).is_file()
    assert "测试导出笔记" in Path(csv_res["path"]).read_text(encoding="utf-8-sig")
