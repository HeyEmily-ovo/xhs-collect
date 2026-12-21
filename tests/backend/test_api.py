"""End-to-end FastAPI API tests using a deterministic mocked XhsAdapter."""

from __future__ import annotations

import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import create_app
from xhs_client import RateLimiter, XhsAuthExpiredError, XhsRiskControlError


class FakeAdapter:
    def __init__(self, cookie_str: str, *, min_delay: float = 0.0, max_delay: float = 0.0, proxies=None):
        self.cookie_str = cookie_str
        self.rate_limiter = RateLimiter(min_delay=0.0, max_delay=0.0)
        self.trigger_risk_on_likes = False

    def close(self):
        pass

    def validate_session(self):
        if "expired" in self.cookie_str:
            raise XhsAuthExpiredError("Cookie 已过期")
        return {
            "user_id": "user_emily",
            "nickname": "Emily测试号",
            "red_id": "emily123",
            "avatar": "https://ci.xiaohongshu.com/avatar.jpg",
            "desc": "",
        }

    def get_note_detail(self, note_id: str, xsec_token: str = "", xsec_source: str = "pc_search"):
        return {
            "id": note_id,
            "xsec_token": xsec_token or "tok_ok",
            "note_card": {
                "type": "normal",
                "title": f"爆款笔记_{note_id}",
                "desc": f"这是 {note_id} 的干货正文 #效率工具[话题]#",
                "time": 1730000000000,
                "ip_location": "浙江",
                "user": {"user_id": "auth1", "nickname": "博主A"},
                "interact_info": {
                    "liked_count": "2.4万",
                    "collected_count": "3.1万",
                    "comment_count": "410",
                    "share_count": "120",
                },
                "tag_list": [{"name": "效率工具"}],
                "image_list": [],
            },
        }

    def get_note_comments(self, note_id: str, xsec_token: str = "", limit: int = 20):
        return [
            {
                "comment_id": f"c_{note_id}_1",
                "note_id": note_id,
                "user_id": "u_fan",
                "nickname": "热心读者",
                "avatar": "",
                "content": "请问这个工具支持 Windows 吗？",
                "like_count": 128,
                "sub_comment_count": 2,
                "ip_location": "上海",
                "create_time": 1730000500000,
                "pictures": [],
            }
        ]

    def get_liked_notes_page(self, user_id: str, cursor: str = "", num: int = 30, **kwargs):
        if self.trigger_risk_on_likes:
            raise XhsRiskControlError("触发 461 验证码", status_code=461)
        return {
            "notes": [
                {
                    "note_id": "like_note_1",
                    "display_title": "红心笔记1",
                    "type": "normal",
                    "user": {"user_id": "auth2", "nickname": "博主B"},
                    "interact_info": {"liked_count": "800", "collected_count": "600"},
                }
            ],
            "cursor": "",
            "has_more": False,
        }

    def get_collected_notes_page(self, user_id: str, cursor: str = "", num: int = 30, **kwargs):
        return {
            "notes": [
                {
                    "note_id": "collect_note_1",
                    "display_title": "收藏笔记1",
                    "type": "video",
                    "user": {"user_id": "auth3", "nickname": "博主C"},
                    "interact_info": {"liked_count": "1500", "collected_count": "2000"},
                }
            ],
            "cursor": "",
            "has_more": False,
        }

    def search_notes(self, keyword: str, *, page: int = 1, sort: str = "general", note_type: int = 0, search_id=None):
        return {
            "items": [
                {
                    "id": f"trend_{page}_1",
                    "xsec_token": "tok_t1",
                    "note_card": {
                        "type": "normal",
                        "display_title": f"{keyword}保姆级攻略",
                        "user": {"user_id": "u1", "nickname": "达人1"},
                        "interact_info": {"liked_count": "3200", "collected_count": "4000", "comment_count": "90"},
                        "cover": {"url_default": "https://ci.xiaohongshu.com/c1.jpg"},
                    },
                },
                {
                    "id": f"trend_{page}_2",
                    "xsec_token": "tok_t2",
                    "note_card": {
                        "type": "video",
                        "display_title": f"{keyword}避坑实测",
                        "user": {"user_id": "u2", "nickname": "达人2"},
                        "interact_info": {"liked_count": "900", "collected_count": "400", "comment_count": "30"},
                        "cover": {"url_default": "https://ci.xiaohongshu.com/c2.jpg"},
                    },
                },
            ],
            "has_more": False,
            "search_id": "sid_1",
        }


def test_full_api_workflow(tmp_path: Path):
    app = create_app(config_root=tmp_path / "cfg", adapter_factory=FakeAdapter)
    app.state.container.settings.update({"data_dir": str(tmp_path / "data")})
    app.state.container.db.switch_path(app.state.container.settings.db_path)

    client = TestClient(app)

    # 1. Health & initial unauthenticated state
    assert client.get("/api/health").status_code == 200
    auth0 = client.get("/api/auth/status").json()
    assert auth0["authenticated"] is False

    # 2. Invalid/expired cookie rejected cleanly
    bad = client.post("/api/auth/cookie", json={"cookie": "a1=1; web_session=expired", "source": "manual"})
    assert bad.status_code == 401

    # 3. Valid cookie succeeds
    ok = client.post("/api/auth/cookie", json={"cookie": "a1=abc; web_session=valid_session_token", "source": "qr_window"})
    assert ok.status_code == 200
    assert ok.json()["authenticated"] is True
    assert ok.json()["nickname"] == "Emily测试号"

    # 4. Create topic board
    board = client.post("/api/boards", json={"name": "效率工具选题", "description": "准备本周发"}).json()
    board_id = board["id"]

    # 5. Import via URL & assign to board
    imp = client.post(
        "/api/notes/import-urls",
        json={
            "text": "快看这篇 https://www.xiaohongshu.com/explore/67a1b2c3d4e5f60708090a0b?xsec_token=t1",
            "board_id": board_id,
        },
    )
    assert imp.status_code == 200
    assert imp.json()["imported_count"] == 1
    nid = imp.json()["imported"][0]["note_id"]

    # 6. Annotate & tag note
    patched = client.patch(
        f"/api/notes/{nid}",
        json={
            "cover_note": "对比图很直观",
            "hook_note": "开头直接抛痛点",
            "annotation": "打算做一版 Windows 实测",
            "custom_tags": ["封面优秀", "干货"],
            "board_ids": [board_id],
        },
    )
    assert patched.status_code == 200
    detail = client.get(f"/api/notes/{nid}").json()
    assert detail["cover_note"] == "对比图很直观"
    assert len(detail["comments"]) == 1
    assert len(detail["custom_tags"]) == 2

    # 7. Sync likes & collections background jobs
    likes_job = client.post("/api/sync/likes", json={"incremental": False, "max_pages": 1}).json()
    col_job = client.post("/api/sync/collections", json={"incremental": False, "max_pages": 1}).json()
    for _ in range(30):
        j1 = client.get(f"/api/sync/jobs/{likes_job['id']}").json()
        j2 = client.get(f"/api/sync/jobs/{col_job['id']}").json()
        if j1["status"] == "completed" and j2["status"] == "completed":
            break
        time.sleep(0.05)
    assert j1["status"] == "completed"
    assert j1["added_count"] == 1
    assert j2["status"] == "completed"

    # Verify library filtering by source & board
    all_notes = client.get("/api/notes").json()
    assert all_notes["total"] == 3
    liked_only = client.get("/api/notes?source=liked").json()
    assert liked_only["total"] == 1
    board_only = client.get(f"/api/notes?board_id={board_id}").json()
    assert board_only["total"] == 1

    # 8. Trend search snapshot & save-to-library
    snap = client.post("/api/trends/search", json={"keyword": "效率工具", "limit": 20}).json()
    assert snap["total_notes"] == 2
    assert snap["analytics"]["summary"]["avg_liked"] == 2050

    saved_from_trend = client.post(
        "/api/trends/save-item",
        json={"note_id": "trend_1_1", "xsec_token": "tok_t1", "board_id": board_id},
    )
    assert saved_from_trend.status_code == 200
    snap_after = client.get(f"/api/trends/snapshots/{snap['id']}").json()
    assert any(it["note_id"] == "trend_1_1" and it["saved_to_library"] for it in snap_after["items"])

    # 9. Export board to Markdown & Excel, plus standalone AI Markdown doc export
    exp_md = client.post("/api/notes/export", json={"format": "markdown", "board_id": board_id})
    assert exp_md.status_code == 200
    assert exp_md.json()["count"] == 2

    exp_doc = client.post(
        "/api/notes/export-markdown-doc",
        json={"filename": "AI趋势拆解_测试", "content": "# 标题\n\n| A | B |\n|---|---|\n| 1 | 2 |"},
    )
    assert exp_doc.status_code == 200
    assert Path(exp_doc.json()["path"]).is_file()

    # 10. Media proxy blocks non-XHS domains (SSRF protection)
    blocked = client.get("/api/media/proxy?url=http://127.0.0.1:8000/secret")
    assert blocked.status_code == 400

    # 11. Settings update masks LLM API key
    upd = client.patch(
        "/api/settings",
        json={"clipboard_monitor_enabled": True, "llm_api_key": "sk-1234567890abcdef"},
    ).json()
    assert upd["clipboard_monitor_enabled"] is True
    assert upd["llm_api_key_configured"] is True
    assert "****" in upd["llm_api_key"]

    # 12. Risk control pauses sync job cleanly and raises global alert
    app.state.container.xhs_service._get_adapter().trigger_risk_on_likes = True
    risk_job = client.post("/api/sync/likes", json={"incremental": False, "max_pages": 1}).json()
    for _ in range(30):
        jr = client.get(f"/api/sync/jobs/{risk_job['id']}").json()
        if jr["status"] == "paused_risk":
            break
        time.sleep(0.05)
    assert jr["status"] == "paused_risk"
    assert jr["error_code"] == "RISK_CONTROL"
    auth_alert = client.get("/api/auth/status").json()["alert"]
    assert auth_alert["kind"] == "risk_control"

    # 13. Font scale setting, storage summary & granular local data cleanup
    fs_upd = client.patch("/api/settings", json={"font_scale": "large"}).json()
    assert fs_upd["font_scale"] == "large"

    dummy_media = app.state.container.settings.media_dir / "dummy.jpg"
    dummy_media.write_bytes(b"1234567890")
    summary_before = client.get("/api/settings/storage-summary").json()
    assert summary_before["counts"]["notes"] >= 3
    assert summary_before["media_files"] >= 1
    assert summary_before["export_files"] >= 1

    cleared = client.post(
        "/api/settings/clear-data",
        json={
            "clear_notes": True,
            "clear_media_files": True,
            "clear_boards": True,
            "clear_trends": True,
            "clear_sync_jobs": True,
            "clear_exports": True,
        },
    ).json()
    assert cleared["ok"] is True
    assert cleared["deleted"]["notes"] >= 3
    assert cleared["media_files_removed"] >= 1
    assert not dummy_media.exists()

    summary_after = client.get("/api/settings/storage-summary").json()
    assert summary_after["counts"]["notes"] == 0
    assert summary_after["counts"]["boards"] == 0
    assert summary_after["counts"]["trend_snapshots"] == 0
    # Cookie session must survive local data cleanup
    assert client.get("/api/auth/status").json()["has_cookie"] is True

