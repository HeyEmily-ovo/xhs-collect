"""Tests for optional multimodal vision cover loading and OpenAI/Gemini payload builders."""

from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import SettingsManager
from app.services.ai_service import AiService, _detect_image_mime, _load_cover_image


def test_detect_image_mime_and_load_local_cover(tmp_path: Path):
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    assert _detect_image_mime(png_bytes) == "image/png"
    assert _detect_image_mime(b"\xff\xd8\xff\xe0abc") == "image/jpeg"
    assert _detect_image_mime(b"RIFF\x00\x00\x00\x00WEBP123") == "image/webp"

    img_file = tmp_path / "cover.png"
    img_file.write_bytes(png_bytes)
    loaded = _load_cover_image(local_path=str(img_file))
    assert loaded is not None
    assert loaded["mime_type"] == "image/png"
    assert len(loaded["b64"]) > 10


def test_analyze_note_cover_passes_multimodal_image_to_chat(tmp_path: Path, monkeypatch):
    settings = SettingsManager(config_root=tmp_path / "cfg")
    settings.update({"llm_api_key": "sk-test", "llm_model": "gpt-4o", "llm_vision_enabled": True})
    svc = AiService(settings)

    img_file = tmp_path / "cover.jpg"
    img_file.write_bytes(b"\xff\xd8\xff\xe0samplejpeg")

    captured = {}

    def fake_chat(*, system_prompt, user_prompt, images=None, overrides=None, temperature=0.5):
        captured["images"] = images
        captured["user_prompt"] = user_prompt
        return "## 构图拆解\n主体居中 + 奶油暖白底色"

    monkeypatch.setattr(svc, "chat", fake_chat)

    note = {
        "note_id": "n_vis",
        "title": "极简奶油风书桌",
        "liked_count": 3200,
        "collected_count": 4100,
        "comment_count": 88,
        "xhs_tags": ["桌搭"],
        "media": [{"media_type": "image", "local_path": str(img_file), "remote_url": ""}],
    }
    res = svc.analyze_note_cover(note)
    assert res["vision_images_used"] == 1
    assert "构图拆解" in res["markdown"]
    assert len(captured["images"]) == 1
    assert captured["images"][0]["mime_type"] == "image/jpeg"
