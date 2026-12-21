"""Tests for xhs_client adapter helpers and vendored JS signing runtime."""

from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from xhs_client.adapter import (
    extract_xhs_urls,
    normalize_comment,
    normalize_note_card,
    parse_chinese_count,
    to_no_watermark_img_url,
)


def test_parse_chinese_count():
    assert parse_chinese_count("1.2万") == 12000
    assert parse_chinese_count("10万+") == 100000
    assert parse_chinese_count("3.5千") == 3500
    assert parse_chinese_count("458") == 458
    assert parse_chinese_count(99) == 99
    assert parse_chinese_count("") == 0
    assert parse_chinese_count(None) == 0


def test_extract_xhs_urls_from_share_text():
    messy = (
        "67 某博主发布了一篇小红书笔记，快来看吧！😆 "
        "http://xhslink.com/a/abc123XYZ 复制本条信息，打开【小红书】App查看精彩内容！"
        "还有一篇 https://www.xiaohongshu.com/explore/67a1b2c3d4e5f60708090a0b?xsec_token=tok123&xsec_source=pc_user。"
    )
    urls = extract_xhs_urls(messy)
    assert len(urls) == 2
    assert urls[0] == "http://xhslink.com/a/abc123XYZ"
    assert "67a1b2c3d4e5f60708090a0b" in urls[1]
    assert "xsec_token=tok123" in urls[1]


def test_to_no_watermark_img_url():
    raw = "https://sns-webpic-qc.xhscdn.com/20260101/hash/notes_pre_post/abc123!nd_dft_wlteh_webp_3"
    clean = to_no_watermark_img_url(raw)
    assert clean == "https://ci.xiaohongshu.com/notes_pre_post/abc123?imageView2/format/jpeg"


def test_normalize_note_card_with_live_photo_and_video():
    raw_normal = {
        "id": "note001",
        "xsec_token": "tok_abc",
        "note_card": {
            "type": "normal",
            "title": "秋季显白口红实测",
            "desc": "黄皮闭眼冲！#口红推荐[话题]# #平价彩妆[话题]#",
            "time": 1730000000000,
            "ip_location": "上海",
            "user": {"user_id": "u1", "nickname": "美妆小王", "avatar": "https://img/a.jpg"},
            "interact_info": {
                "liked_count": "1.5万",
                "collected_count": "2.1万",
                "comment_count": "320",
                "share_count": "88",
            },
            "tag_list": [{"name": "口红推荐"}],
            "image_list": [
                {
                    "width": 1080,
                    "height": 1440,
                    "live_photo": True,
                    "info_list": [
                        {"url": "https://sns-webpic-qc.xhscdn.com/a/b/notes_pre_post/p1!pre"},
                        {"url": "https://sns-webpic-qc.xhscdn.com/a/b/notes_pre_post/p1!hd"},
                    ],
                    "stream": {"h264": [{"master_url": "https://sns-video-bd.xhscdn.com/live1.mp4"}]},
                }
            ],
        },
    }
    norm = normalize_note_card(raw_normal, source_type="likes")
    assert norm["note_id"] == "note001"
    assert norm["liked_count"] == 15000
    assert norm["collected_count"] == 21000
    assert norm["has_live_photo"] is True
    assert "口红推荐" in norm["tags"]
    assert "平价彩妆" in norm["tags"]
    types = [m["media_type"] for m in norm["media_items"]]
    assert types == ["image", "live_photo"]
    assert norm["media_items"][0]["remote_url"].startswith("https://ci.xiaohongshu.com/notes_pre_post/p1")

    raw_video = {
        "id": "vid001",
        "note_card": {
            "type": "video",
            "title": "极简书桌改造",
            "desc": "一步步教你布置",
            "user": {"user_id": "u2", "nickname": "桌搭达人"},
            "interact_info": {"liked_count": "500", "collected_count": "800"},
            "image_list": [{"info_list": [{"url": "https://ci.xiaohongshu.com/cover1"}]}],
            "video": {
                "media": {"stream": {"EF4": [{"master_url": "https://sns-video-bd.xhscdn.com/v1.mp4"}]}}
            },
        },
    }
    vnorm = normalize_note_card(raw_video, source_type="manual")
    assert vnorm["note_type"] == "video"
    assert vnorm["video_url"] == "https://sns-video-bd.xhscdn.com/v1.mp4"
    assert any(m["media_type"] == "video" for m in vnorm["media_items"])


def test_normalize_comment():
    raw = {
        "id": "c1",
        "content": "求口红色号链接！",
        "like_count": "1.1千",
        "sub_comment_count": 3,
        "ip_location": "北京",
        "create_time": 1730000100000,
        "user_info": {"user_id": "u9", "nickname": "路人甲", "image": "https://img/u9.jpg"},
    }
    c = normalize_comment(raw, "note001")
    assert c["comment_id"] == "c1"
    assert c["like_count"] == 1100
    assert c["nickname"] == "路人甲"


def test_vendored_js_signing_runtime_works():
    """Verify the vendored Node.js signing core executes cleanly on this Windows host."""
    from xhs_utils.xhs_pc.runtime import generate_b1
    from xhs_utils.xhs_pc.params import generate_x_rap_param

    b1 = generate_b1()
    assert isinstance(b1, str) and len(b1) >= 500
    rap = generate_x_rap_param("/api/sns/web/v1/feed", '{"source_note_id":"123"}')
    assert isinstance(rap, str) and rap.startswith("ByQ")
