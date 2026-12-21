"""Optional BYOK LLM service (OpenAI-compatible / DeepSeek / Gemini) with optional multimodal vision."""

from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any, Optional

import httpx
from loguru import logger

from app.config import SettingsManager


class AiServiceError(Exception):
    """Raised when BYOK LLM is not configured or returns an error."""


def _detect_image_mime(data: bytes, header_ct: str = "") -> str:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    ct = (header_ct or "").split(";", 1)[0].strip().lower()
    if ct in ("image/jpeg", "image/png", "image/webp", "image/gif"):
        return ct
    return "image/jpeg"


def _load_cover_image(
    *,
    local_path: str = "",
    remote_url: str = "",
    max_bytes: int = 2_500_000,
) -> Optional[dict[str, str]]:
    """Load an image from local disk (preferred) or XHS CDN with Referer and encode as base64."""
    raw: Optional[bytes] = None
    header_ct = ""

    if local_path:
        p = Path(local_path)
        if p.is_file():
            try:
                data = p.read_bytes()
                if 0 < len(data) <= max_bytes:
                    raw = data
            except OSError:
                pass

    if raw is None and remote_url and remote_url.startswith(("http://", "https://")):
        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/134.0.0.0 Safari/537.36"
            ),
            "Referer": "https://www.xiaohongshu.com/",
        }
        try:
            with httpx.Client(follow_redirects=True, timeout=15.0, headers=headers) as client:
                resp = client.get(remote_url)
                resp.raise_for_status()
                header_ct = resp.headers.get("content-type", "")
                if 0 < len(resp.content) <= max_bytes:
                    raw = resp.content
        except Exception as exc:
            logger.warning(f"Vision cover fetch skipped ({remote_url}): {exc}")

    if not raw:
        return None

    mime = _detect_image_mime(raw, header_ct)
    return {
        "mime_type": mime,
        "b64": base64.b64encode(raw).decode("ascii"),
    }


class AiService:
    """Thin HTTP client supporting OpenAI-compatible (DeepSeek/OpenAI/Qwen) and Gemini REST APIs."""

    def __init__(self, settings: SettingsManager) -> None:
        self.settings = settings

    def _resolve_config(self, overrides: Optional[dict[str, Any]] = None) -> dict[str, str]:
        ov = overrides or {}
        provider = str(ov.get("llm_provider") or self.settings.get("llm_provider") or "openai_compatible")
        base_url = str(ov.get("llm_base_url") or self.settings.get("llm_base_url") or "").rstrip("/")
        model = str(ov.get("llm_model") or self.settings.get("llm_model") or "")
        api_key = str(ov.get("llm_api_key") or "")
        if not api_key or "****" in api_key:
            api_key = str(self.settings.get("llm_api_key") or "")
        if not api_key:
            raise AiServiceError("尚未配置大模型 API Key，请先在「设置 -> AI 分析配置」中填写你自己的 Key。")
        if not model:
            model = "gemini-3.5-flash-lite" if provider == "gemini" else "deepseek-chat"
        if not base_url:
            base_url = (
                "https://generativelanguage.googleapis.com/v1beta"
                if provider == "gemini"
                else "https://api.deepseek.com/v1"
            )
        return {
            "provider": provider,
            "base_url": base_url,
            "model": model,
            "api_key": api_key,
        }

    def chat(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        images: Optional[list[dict[str, str]]] = None,
        overrides: Optional[dict[str, Any]] = None,
        temperature: float = 0.5,
    ) -> str:
        cfg = self._resolve_config(overrides)
        provider = cfg["provider"]
        base_url = cfg["base_url"]
        model = cfg["model"]
        api_key = cfg["api_key"]
        img_list = images or []

        try:
            with httpx.Client(timeout=120.0) as client:
                if provider == "gemini":
                    url = f"{base_url}/models/{model}:generateContent?key={api_key}"
                    user_parts: list[dict[str, Any]] = [{"text": user_prompt}]
                    for img in img_list:
                        if img.get("label"):
                            user_parts.append({"text": img["label"]})
                        user_parts.append(
                            {
                                "inline_data": {
                                    "mime_type": img["mime_type"],
                                    "data": img["b64"],
                                }
                            }
                        )
                    payload = {
                        "system_instruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"role": "user", "parts": user_parts}],
                        "generationConfig": {"temperature": temperature},
                    }
                    resp = client.post(url, json=payload)
                    resp.raise_for_status()
                    data = resp.json()
                    candidates = data.get("candidates") or []
                    if not candidates:
                        raise AiServiceError("Gemini 未返回内容。")
                    parts = (candidates[0].get("content") or {}).get("parts") or []
                    return "".join(str(p.get("text") or "") for p in parts).strip()
                else:
                    url = f"{base_url}/chat/completions"
                    headers = {
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    }
                    if img_list:
                        user_content: Any = [{"type": "text", "text": user_prompt}]
                        for img in img_list:
                            if img.get("label"):
                                user_content.append({"type": "text", "text": img["label"]})
                            user_content.append(
                                {
                                    "type": "image_url",
                                    "image_url": {
                                        "url": f"data:{img['mime_type']};base64,{img['b64']}",
                                        "detail": "low",
                                    },
                                }
                            )
                    else:
                        user_content = user_prompt

                    payload = {
                        "model": model,
                        "temperature": temperature,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_content},
                        ],
                    }
                    resp = client.post(url, headers=headers, json=payload)
                    resp.raise_for_status()
                    data = resp.json()
                    choices = data.get("choices") or []
                    if not choices:
                        raise AiServiceError("模型接口未返回 choices。")
                    return str((choices[0].get("message") or {}).get("content") or "").strip()
        except AiServiceError:
            raise
        except httpx.HTTPStatusError as exc:
            detail = exc.response.text[:350]
            if img_list and exc.response.status_code in (400, 422):
                lower = detail.lower()
                if any(k in lower for k in ("image", "vision", "multimodal", "content", "unsupported")):
                    raise AiServiceError(
                        f"当前模型「{model}」可能不支持多模态看图输入（HTTP {exc.response.status_code}）。"
                        f"请关闭「看图分析封面」选项，或切换至支持视觉的模型（如 gemini-3.5-flash-lite / gpt-4o / qwen-vl-max）。"
                        f"\n原始返回：{detail}"
                    ) from exc
            raise AiServiceError(f"大模型接口调用失败（HTTP {exc.response.status_code}）：{detail}") from exc
        except Exception as exc:
            raise AiServiceError(f"大模型接口连接异常：{exc}") from exc

    def test_connection(self, overrides: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        reply = self.chat(
            system_prompt="You are a concise assistant.",
            user_prompt="请仅回复：OK",
            overrides=overrides,
            temperature=0.0,
        )
        return {"ok": True, "reply": reply[:100]}

    def analyze_trend_snapshot(
        self,
        snapshot: dict[str, Any],
        *,
        custom_focus: str = "",
        include_vision: Optional[bool] = None,
    ) -> dict[str, Any]:
        use_vision = (
            bool(self.settings.get("llm_vision_enabled", False))
            if include_vision is None
            else bool(include_vision)
        )
        keyword = snapshot.get("keyword", "")
        analytics = snapshot.get("analytics") or {}
        items = (snapshot.get("items") or [])[:25]

        sample_lines = []
        for idx, it in enumerate(items, 1):
            sample_lines.append(
                f"{idx}. [{it.get('note_type')}] 标题：{it.get('title')} | "
                f"赞:{it.get('liked_count')} 藏:{it.get('collected_count')} 评:{it.get('comment_count')} | "
                f"标签:{','.join((it.get('tags') or [])[:6])} | 摘要:{str(it.get('desc') or '')[:120]}"
            )

        vision_images: list[dict[str, str]] = []
        if use_vision:
            top_by_likes = sorted(
                items, key=lambda x: int(x.get("liked_count") or 0), reverse=True
            )[:6]
            for idx, it in enumerate(top_by_likes, 1):
                loaded = _load_cover_image(remote_url=str(it.get("cover_url") or ""))
                if loaded:
                    loaded["label"] = (
                        f"【爆款封面 {idx}】《{it.get('title') or '无标题'}》"
                        f"（赞 {it.get('liked_count', 0)} / 藏 {it.get('collected_count', 0)}）"
                    )
                    vision_images.append(loaded)

        system_prompt = (
            "你是资深小红书内容策略、爆款拆解与视觉封面设计分析师。请基于真实采集的样本数据"
            + ("及附带的头部爆款真实封面图片，" if vision_images else "，")
            + "输出结构清晰、可直接用于小红书创作复用的中文 Markdown 分析报告，拒绝空泛套话。"
        )
        vision_section = (
            "6. **爆款封面视觉构图、配色与大字排版拆解**（基于附带的真实封面图，总结构图景别、主色调/配色组合及建议色值、花字/大字卖点位置与可直接套用的封面拍摄/排版模板）\n"
            if vision_images
            else ""
        )
        user_prompt = (
            f"主题关键词：{keyword}\n"
            f"样本量：{snapshot.get('total_notes', len(items))} 篇\n"
            f"量化概览：{json.dumps(analytics.get('summary') or {}, ensure_ascii=False)}\n"
            f"高频标题词：{[w['word'] for w in (analytics.get('top_words') or [])[:15]]}\n"
            f"高频话题：{[t['tag'] for t in (analytics.get('top_hashtags') or [])[:12]]}\n"
            + (f"用户额外关注点：{custom_focus}\n" if custom_focus else "")
            + "\n前排代表笔记样本：\n"
            + "\n".join(sample_lines)
            + "\n\n请按以下板块输出：\n"
            "1. **当前热门趋势与内容风向**（图文 vs 视频机会、受众偏好）\n"
            "2. **高赞爆款标题公式（附 3~5 个可套用模板）**\n"
            "3. **高收藏/干货型笔记的内容结构规律**\n"
            "4. **受众核心痛点与情绪钩子**\n"
            "5. **可直接开写的 3 个差异化切入选题建议（含推荐标题与封面思路）**\n"
            + vision_section
        )
        markdown = self.chat(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            images=vision_images,
            temperature=0.55,
        )
        return {
            "markdown": markdown,
            "model": self.settings.get("llm_model", ""),
            "provider": self.settings.get("llm_provider", ""),
            "vision_images_used": len(vision_images),
        }

    def generate_creation_outline(
        self,
        *,
        topic: str,
        notes: list[dict[str, Any]],
        extra_instructions: str = "",
        include_vision: Optional[bool] = None,
    ) -> dict[str, Any]:
        use_vision = (
            bool(self.settings.get("llm_vision_enabled", False))
            if include_vision is None
            else bool(include_vision)
        )
        ref_blocks = []
        vision_images: list[dict[str, str]] = []

        for idx, n in enumerate(notes[:10], 1):
            top_comments = [
                f"- {c.get('content', '')[:80]} (赞{c.get('like_count', 0)})"
                for c in (n.get("comments") or [])[:5]
            ]
            ref_blocks.append(
                f"### 竞品 {idx}：{n.get('title')}\n"
                f"- 类型：{n.get('note_type')} | 赞 {n.get('liked_count')} / 藏 {n.get('collected_count')} / 评 {n.get('comment_count')}\n"
                f"- 话题：{', '.join(n.get('xhs_tags') or [])}\n"
                f"- 正文节选：{str(n.get('desc') or '')[:400]}\n"
                + (f"- 个人批注：{n.get('annotation')}\n" if n.get("annotation") else "")
                + (f"- 封面笔记：{n.get('cover_note')}\n" if n.get("cover_note") else "")
                + (f"- 钩子笔记：{n.get('hook_note')}\n" if n.get("hook_note") else "")
                + ("- 评论区高赞反馈：\n" + "\n".join(top_comments) + "\n" if top_comments else "")
            )

            if use_vision and len(vision_images) < 6:
                first_img = next(
                    (m for m in (n.get("media") or []) if m.get("media_type") == "image"),
                    None,
                )
                loaded = _load_cover_image(
                    local_path=str(first_img.get("local_path") or "") if first_img else "",
                    remote_url=str(
                        (first_img.get("remote_url") if first_img else "")
                        or n.get("cover_url")
                        or ""
                    ),
                )
                if loaded:
                    loaded["label"] = (
                        f"【竞品 {idx} 真实封面】《{n.get('title') or '无标题'}》"
                        f"（赞 {n.get('liked_count', 0)} / 藏 {n.get('collected_count', 0)}）"
                    )
                    vision_images.append(loaded)

        system_prompt = (
            "你是小红书爆款内容策划与视觉封面指导助手。请参考用户挑选的竞品笔记、评论区真实痛点"
            + ("以及附带的竞品真实封面图，" if vision_images else "，")
            + "帮用户产出一份原创、差异化、可直接执行的小红书图文/视频创作大纲（严禁照搬原句）。"
        )
        cover_requirement = (
            "2. **封面构图、配色与首图排版方案（结合附带的竞品真实封面对比拆解）**：指出竞品封面的构图/配色亮点与同质化点，给出你的差异化主体构图、具体配色方案（附推荐 HEX 色值）、大字卖点文案与文字排版层级\n"
            if vision_images
            else "2. **封面与首图排版建议**（视觉主体、大字卖点、配色建议）\n"
        )
        user_prompt = (
            f"我的目标选题：{topic}\n"
            + (f"补充要求：{extra_instructions}\n" if extra_instructions else "")
            + "\n参考竞品素材：\n"
            + ("\n".join(ref_blocks) if ref_blocks else "（暂未指定具体竞品，请基于主题给出小红书通用高转化结构）")
            + "\n\n请输出：\n"
            "1. **5 个高点击备选标题**（覆盖痛点型/数字干货型/反差悬念型）\n"
            + cover_requirement
            + "3. **正文/分页结构大纲**（P1 痛点钩子 -> 中间核心干货 -> 结尾互动引导）\n"
            "4. **评论区埋点与互动问题**（结合竞品评论痛点）\n"
            "5. **推荐话题标签（8~10 个）**"
        )
        markdown = self.chat(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            images=vision_images,
            temperature=0.65,
        )
        return {
            "markdown": markdown,
            "topic": topic,
            "ref_count": len(notes),
            "vision_images_used": len(vision_images),
        }

    def analyze_note_cover(self, note: dict[str, Any]) -> dict[str, Any]:
        """Use multimodal vision to dissect a single competitor note's cover image."""
        first_img = next(
            (m for m in (note.get("media") or []) if m.get("media_type") == "image"),
            None,
        )
        loaded = _load_cover_image(
            local_path=str(first_img.get("local_path") or "") if first_img else "",
            remote_url=str(
                (first_img.get("remote_url") if first_img else "")
                or note.get("cover_url")
                or ""
            ),
        )
        if not loaded:
            raise AiServiceError("未能加载该笔记的封面图片，请先离线下载图片或检查网络后重试。")
        loaded["label"] = f"【待拆解封面】《{note.get('title') or '无标题'}》"

        system_prompt = (
            "你是资深小红书视觉设计与爆款封面拆解专家。请直接观察这张真实封面图片，"
            "用简洁、精准、可落地的中文 Markdown 拆解它的视觉吸引力，方便创作者直接复用到自己的封面设计中。"
        )
        user_prompt = (
            f"笔记标题：{note.get('title') or '无标题'}\n"
            f"互动数据：点赞 {note.get('liked_count', 0)} / 收藏 {note.get('collected_count', 0)} / 评论 {note.get('comment_count', 0)}\n"
            f"话题标签：{', '.join(note.get('xhs_tags') or [])}\n\n"
            "请从以下 5 个维度拆解这张封面：\n"
            "1. **构图与视觉焦点**（景别、主体占比、视线引导、留白/拼图结构）\n"
            "2. **配色方案与氛围**（主色、辅助色、点缀色及近似 HEX 色值、光线质感）\n"
            "3. **大字卖点与字体排版**（如有文字：位置、字号层级、描边/底色处理；如无文字：纯图点击逻辑）\n"
            "4. **高点击率心理学钩子**（第一眼 0.5 秒为什么让人停下来点开）\n"
            "5. **可复用仿拍/作图清单（3 条实操要点）**"
        )
        markdown = self.chat(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            images=[loaded],
            temperature=0.5,
        )
        return {
            "markdown": markdown,
            "vision_images_used": 1,
            "model": self.settings.get("llm_model", ""),
            "provider": self.settings.get("llm_provider", ""),
        }
