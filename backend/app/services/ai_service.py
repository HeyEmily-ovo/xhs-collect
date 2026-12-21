"""Optional BYOK LLM service (OpenAI-compatible / DeepSeek / Gemini) for viral breakdown & outlines."""

from __future__ import annotations

import json
from typing import Any, Optional

import httpx

from app.config import SettingsManager


class AiServiceError(Exception):
    """Raised when BYOK LLM is not configured or returns an error."""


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
            model = "gemini-2.5-flash" if provider == "gemini" else "deepseek-chat"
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
        overrides: Optional[dict[str, Any]] = None,
        temperature: float = 0.5,
    ) -> str:
        cfg = self._resolve_config(overrides)
        provider = cfg["provider"]
        base_url = cfg["base_url"]
        model = cfg["model"]
        api_key = cfg["api_key"]

        try:
            with httpx.Client(timeout=90.0) as client:
                if provider == "gemini":
                    url = f"{base_url}/models/{model}:generateContent?key={api_key}"
                    payload = {
                        "system_instruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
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
                    payload = {
                        "model": model,
                        "temperature": temperature,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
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
            detail = exc.response.text[:300]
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
        self, snapshot: dict[str, Any], *, custom_focus: str = ""
    ) -> dict[str, Any]:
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

        system_prompt = (
            "你是资深小红书内容策略与爆款拆解分析师。请基于真实采集的样本数据，"
            "输出结构清晰、可直接用于小红书创作复用的中文 Markdown 分析报告，拒绝空泛套话。"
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
            + "\n\n请按以下 5 个板块输出：\n"
            "1. **当前热门趋势与内容风向**（图文 vs 视频机会、受众偏好）\n"
            "2. **高赞爆款标题公式（附 3~5 个可套用模板）**\n"
            "3. **高收藏/干货型笔记的内容结构规律**\n"
            "4. **受众核心痛点与情绪钩子**\n"
            "5. **可直接开写的 3 个差异化切入选题建议（含推荐标题与封面思路）**"
        )
        markdown = self.chat(system_prompt=system_prompt, user_prompt=user_prompt, temperature=0.55)
        return {
            "markdown": markdown,
            "model": self.settings.get("llm_model", ""),
            "provider": self.settings.get("llm_provider", ""),
        }

    def generate_creation_outline(
        self,
        *,
        topic: str,
        notes: list[dict[str, Any]],
        extra_instructions: str = "",
    ) -> dict[str, Any]:
        ref_blocks = []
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

        system_prompt = (
            "你是小红书爆款内容策划助手。请参考用户挑选的竞品笔记与评论区真实痛点，"
            "帮用户产出一份原创、差异化、可直接执行的小红书图文/视频创作大纲（严禁照搬原句）。"
        )
        user_prompt = (
            f"我的目标选题：{topic}\n"
            + (f"补充要求：{extra_instructions}\n" if extra_instructions else "")
            + "\n参考竞品素材：\n"
            + ("\n".join(ref_blocks) if ref_blocks else "（暂未指定具体竞品，请基于主题给出小红书通用高转化结构）")
            + "\n\n请输出：\n"
            "1. **5 个高点击备选标题**（覆盖痛点型/数字干货型/反差悬念型）\n"
            "2. **封面与首图排版建议**（视觉主体、大字卖点、配色建议）\n"
            "3. **正文/分页结构大纲**（P1 痛点钩子 -> 中间核心干货 -> 结尾互动引导）\n"
            "4. **评论区埋点与互动问题**（结合竞品评论痛点）\n"
            "5. **推荐话题标签（8~10 个）**"
        )
        markdown = self.chat(system_prompt=system_prompt, user_prompt=user_prompt, temperature=0.65)
        return {
            "markdown": markdown,
            "topic": topic,
            "ref_count": len(notes),
        }
