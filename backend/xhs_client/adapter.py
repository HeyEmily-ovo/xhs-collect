"""Clean, decoupled read-only Xiaohongshu API adapter.

Wraps the vendored PC Web signing core (derived from cv-cat/Spider_XHS) behind
a stable, read-only interface with conservative rate limiting, short-link
resolution, Live Photo/video/no-watermark media extraction, and risk-control
error detection.
"""

from __future__ import annotations

import os
import random
import re
import sys
import threading
import time
import urllib.parse
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

import httpx
from loguru import logger

# Ensure vendored xhs_utils is importable in both dev and PyInstaller bundles.
_VENDOR_DIR = str(Path(__file__).resolve().parent / "vendor")
if _VENDOR_DIR not in sys.path:
    sys.path.insert(0, _VENDOR_DIR)


class XhsAdapterError(Exception):
    """Base error raised by the XHS read-only adapter."""


class XhsAuthExpiredError(XhsAdapterError):
    """Raised when the stored XHS Cookie is missing, guest-only, or expired."""


class XhsRiskControlError(XhsAdapterError):
    """Raised when XHS returns a 461/471 captcha or anti-bot verification gate."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int = 0,
        verify_uuid: str = "",
        verify_type: str = "",
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.verify_uuid = verify_uuid
        self.verify_type = verify_type


_RAP_PATH_MARKERS = (
    "api/sns/web/v1/homefeed",
    "api/sns/web/v1/search/notes",
    "api/sns/web/v2/search/notes",
    "api/sns/web/v1/user_posted",
    "api/sns/web/v1/feed",
)
_XY_PATH_MARKERS = (
    "api/sns/web/v1/homefeed",
    "api/sns/web/v1/feed",
)

_URL_REGEX = re.compile(
    r"https?://(?:www\.)?(?:xiaohongshu\.com|xhslink\.com)/[^\s\"'<>，。！？、；）】》]+",
    re.IGNORECASE,
)

_AUTH_ERROR_CODES = {-100, -101, 104, 10002}
_RISK_ERROR_CODES = {300011, 300012, 300013, 300015, 461, 471}


def parse_chinese_count(value: Any) -> int:
    """Parse XHS count representations like '1.2万', '10万+', '356', or ints."""
    if value is None:
        return 0
    if isinstance(value, (int, float)):
        return max(0, int(value))
    text = str(value).strip().replace(",", "").replace("+", "")
    if not text:
        return 0
    try:
        if "亿" in text:
            return max(0, int(float(text.replace("亿", "")) * 100_000_000))
        if "万" in text or "w" in text.lower():
            cleaned = text.lower().replace("万", "").replace("w", "")
            return max(0, int(float(cleaned) * 10_000))
        if "千" in text or "k" in text.lower():
            cleaned = text.lower().replace("千", "").replace("k", "")
            return max(0, int(float(cleaned) * 1_000))
        return max(0, int(float(text)))
    except ValueError:
        return 0


def extract_xhs_urls(text: str) -> list[str]:
    """Extract deduplicated Xiaohongshu / xhslink URLs from arbitrary share text."""
    if not text:
        return []
    seen: set[str] = set()
    urls: list[str] = []
    for match in _URL_REGEX.findall(text):
        cleaned = match.rstrip(".,;:!?)\"'")
        if cleaned not in seen:
            seen.add(cleaned)
            urls.append(cleaned)
    return urls


def resolve_short_url(url: str, timeout: float = 15.0) -> str:
    """Resolve an xhslink.com short link to its canonical xiaohongshu.com URL."""
    parsed = urllib.parse.urlparse(url.strip())
    if "xhslink.com" not in (parsed.netloc or "").lower():
        return url.strip()
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/134.0.0.0 Safari/537.36"
        )
    }
    try:
        with httpx.Client(follow_redirects=True, timeout=timeout, headers=headers) as client:
            resp = client.get(url.strip())
            return str(resp.url)
    except Exception as exc:
        logger.warning(f"Failed to resolve short link {url}: {exc}")
        return url.strip()


def parse_note_url(url: str) -> tuple[str, str, str]:
    """Extract (note_id, xsec_token, xsec_source) from a canonical XHS note URL."""
    resolved = resolve_short_url(url)
    parsed = urllib.parse.urlparse(resolved)
    qs = {
        k: v[-1] if v else ""
        for k, v in urllib.parse.parse_qs(parsed.query, keep_blank_values=True).items()
    }
    path_parts = [p for p in parsed.path.split("/") if p]
    note_id = ""
    for marker in ("explore", "item", "note"):
        if marker in path_parts:
            idx = path_parts.index(marker)
            if idx + 1 < len(path_parts):
                note_id = path_parts[idx + 1]
                break
    if not note_id and path_parts:
        note_id = path_parts[-1]
    note_id = re.sub(r"[^0-9a-fA-F]", "", note_id) if len(note_id) >= 20 else note_id
    xsec_token = qs.get("xsec_token", "")
    xsec_source = qs.get("xsec_source", "") or "pc_share"
    return note_id, xsec_token, xsec_source


def parse_user_url(url: str) -> tuple[str, str, str]:
    """Extract (user_id, xsec_token, xsec_source) from a XHS user profile URL."""
    resolved = resolve_short_url(url)
    parsed = urllib.parse.urlparse(resolved)
    qs = {
        k: v[-1] if v else ""
        for k, v in urllib.parse.parse_qs(parsed.query, keep_blank_values=True).items()
    }
    path_parts = [p for p in parsed.path.split("/") if p]
    user_id = ""
    if "profile" in path_parts:
        idx = path_parts.index("profile")
        if idx + 1 < len(path_parts):
            user_id = path_parts[idx + 1]
    elif path_parts:
        user_id = path_parts[-1]
    return user_id, qs.get("xsec_token", ""), qs.get("xsec_source", "") or "pc_user"


def to_no_watermark_img_url(img_url: str) -> str:
    """Convert an XHS CDN image URL to a clean watermark-free JPEG URL."""
    if not img_url:
        return ""
    try:
        if "notes_pre_post/" in img_url:
            token = (
                "notes_pre_post/"
                + img_url.split("notes_pre_post/", 1)[1].split("!", 1)[0].split("?", 1)[0]
            )
            return f"https://ci.xiaohongshu.com/{token}?imageView2/format/jpeg"
        if "spectrum" in img_url:
            token = "/".join(img_url.split("/")[-2:]).split("!", 1)[0].split("?", 1)[0]
            return f"https://ci.xiaohongshu.com/{token}?imageView2/format/jpeg"
        if "ci.xiaohongshu.com" in img_url:
            base = img_url.split("?", 1)[0].split("!", 1)[0]
            return f"{base}?imageView2/format/jpeg"
        return img_url
    except Exception:
        return img_url


def _extract_stream_url(stream_map: dict[str, Any]) -> str:
    if not isinstance(stream_map, dict):
        return ""
    preferred = ["h264", "EF4", "h265", "EF5"]
    codecs = preferred + [k for k in stream_map if k not in preferred]
    for codec in codecs:
        streams = stream_map.get(codec) or []
        if not isinstance(streams, list):
            continue
        for stream in streams:
            if not isinstance(stream, dict):
                continue
            url = (
                stream.get("master_url")
                or stream.get("url")
                or next(iter(stream.get("backup_urls") or []), "")
            )
            if url:
                return str(url)
    return ""


def normalize_note_card(
    raw: dict[str, Any],
    *,
    source_type: str = "manual",
    note_url: str = "",
) -> dict[str, Any]:
    """Normalize any XHS note payload (feed detail, like/collect list, search item)."""
    card = raw.get("note_card") if isinstance(raw.get("note_card"), dict) else raw
    note_id = str(
        raw.get("id")
        or raw.get("note_id")
        or card.get("note_id")
        or card.get("id")
        or ""
    )
    xsec_token = str(raw.get("xsec_token") or card.get("xsec_token") or "")
    xsec_source = str(raw.get("xsec_source") or card.get("xsec_source") or "pc_user")

    raw_type = str(card.get("type") or raw.get("type") or "normal").lower()
    note_type = "video" if raw_type == "video" else "normal"

    user = card.get("user") or raw.get("user") or {}
    author_id = str(user.get("user_id") or user.get("userid") or "")
    author_name = str(user.get("nickname") or user.get("nick_name") or "")
    author_avatar = str(user.get("avatar") or user.get("image") or "")

    title = str(card.get("title") or card.get("display_title") or raw.get("display_title") or "").strip()
    desc = str(card.get("desc") or "").strip()

    interact = card.get("interact_info") or raw.get("interact_info") or {}
    liked_count = parse_chinese_count(interact.get("liked_count"))
    collected_count = parse_chinese_count(interact.get("collected_count"))
    comment_count = parse_chinese_count(interact.get("comment_count"))
    share_count = parse_chinese_count(interact.get("share_count"))

    media_items: list[dict[str, Any]] = []
    image_list = card.get("image_list") or []
    for idx, img in enumerate(image_list):
        if not isinstance(img, dict):
            continue
        info_list = img.get("info_list") or []
        raw_img_url = ""
        if len(info_list) >= 2 and isinstance(info_list[1], dict):
            raw_img_url = str(info_list[1].get("url") or "")
        if not raw_img_url and info_list and isinstance(info_list[0], dict):
            raw_img_url = str(info_list[0].get("url") or "")
        if not raw_img_url:
            raw_img_url = str(img.get("url_default") or img.get("url") or "")
        if raw_img_url:
            clean_url = to_no_watermark_img_url(raw_img_url)
            media_items.append(
                {
                    "media_type": "image",
                    "order_index": idx,
                    "remote_url": clean_url,
                    "fallback_url": raw_img_url,
                    "width": int(img.get("width") or 0),
                    "height": int(img.get("height") or 0),
                }
            )
        if img.get("live_photo"):
            live_url = _extract_stream_url(img.get("stream") or {})
            if live_url:
                media_items.append(
                    {
                        "media_type": "live_photo",
                        "order_index": idx,
                        "remote_url": live_url,
                        "fallback_url": "",
                        "width": int(img.get("width") or 0),
                        "height": int(img.get("height") or 0),
                    }
                )

    cover_obj = card.get("cover") or raw.get("cover") or {}
    cover_url = ""
    if media_items:
        cover_url = media_items[0]["remote_url"]
    elif isinstance(cover_obj, dict):
        cover_url = str(
            cover_obj.get("url_default")
            or cover_obj.get("url_pre")
            or cover_obj.get("url")
            or ""
        )
        if not cover_url and isinstance(cover_obj.get("info_list"), list) and cover_obj["info_list"]:
            cover_url = str(cover_obj["info_list"][-1].get("url") or "")

    video_url = ""
    if note_type == "video":
        video_info = card.get("video") or {}
        video_url = _extract_stream_url((video_info.get("media") or {}).get("stream") or {})
        if not video_url and isinstance(video_info.get("consumer"), dict):
            origin_key = video_info["consumer"].get("origin_video_key")
            if origin_key:
                video_url = f"https://sns-video-bd.xhscdn.com/{origin_key}"
        if video_url:
            media_items.append(
                {
                    "media_type": "video",
                    "order_index": len(media_items),
                    "remote_url": video_url,
                    "fallback_url": "",
                    "width": 0,
                    "height": 0,
                }
            )

    tags: list[str] = []
    for tag in card.get("tag_list") or []:
        if isinstance(tag, dict) and tag.get("name"):
            name = str(tag["name"]).strip()
            if name and name not in tags:
                tags.append(name)
    # Also extract inline #话题[话题]# markers from desc if tag_list was absent (e.g. search summary)
    for m in re.findall(r"#([^#\[]+?)(?:\[话题\])?#", desc):
        cleaned = m.strip()
        if cleaned and cleaned not in tags:
            tags.append(cleaned)

    publish_ts = int(card.get("time") or card.get("last_update_time") or 0)
    ip_location = str(card.get("ip_location") or "")

    canonical_url = note_url
    if not canonical_url and note_id:
        canonical_url = f"https://www.xiaohongshu.com/explore/{note_id}"
        if xsec_token:
            canonical_url += (
                f"?xsec_token={urllib.parse.quote(xsec_token)}&xsec_source={urllib.parse.quote(xsec_source)}"
            )

    has_live_photo = any(m["media_type"] == "live_photo" for m in media_items)
    return {
        "note_id": note_id,
        "note_url": canonical_url,
        "xsec_token": xsec_token,
        "xsec_source": xsec_source,
        "note_type": note_type,
        "has_live_photo": has_live_photo,
        "title": title or (desc[:40] if desc else "无标题"),
        "desc": desc,
        "author_id": author_id,
        "author_name": author_name,
        "author_avatar": author_avatar,
        "liked_count": liked_count,
        "collected_count": collected_count,
        "comment_count": comment_count,
        "share_count": share_count,
        "cover_url": cover_url,
        "video_url": video_url,
        "tags": tags,
        "publish_time": publish_ts,
        "ip_location": ip_location,
        "source_type": source_type,
        "media_items": media_items,
        "detail_fetched": bool(desc or image_list or video_url),
    }


def normalize_comment(raw: dict[str, Any], note_id: str) -> dict[str, Any]:
    """Normalize a top-level XHS comment payload."""
    user = raw.get("user_info") or {}
    pictures: list[str] = []
    for pic in raw.get("pictures") or []:
        if not isinstance(pic, dict):
            continue
        info_list = pic.get("info_list") or []
        url = ""
        if len(info_list) >= 2 and isinstance(info_list[1], dict):
            url = str(info_list[1].get("url") or "")
        elif info_list and isinstance(info_list[0], dict):
            url = str(info_list[0].get("url") or "")
        if url:
            pictures.append(to_no_watermark_img_url(url))

    return {
        "comment_id": str(raw.get("id") or ""),
        "note_id": note_id,
        "user_id": str(user.get("user_id") or ""),
        "nickname": str(user.get("nickname") or ""),
        "avatar": str(user.get("image") or user.get("avatar") or ""),
        "content": str(raw.get("content") or ""),
        "like_count": parse_chinese_count(raw.get("like_count")),
        "sub_comment_count": parse_chinese_count(raw.get("sub_comment_count")),
        "ip_location": str(raw.get("ip_location") or ""),
        "create_time": int(raw.get("create_time") or 0),
        "pictures": pictures,
    }


@dataclass
class RateLimiter:
    """Thread-safe conservative rate limiter with random jitter."""

    min_delay: float = 1.5
    max_delay: float = 3.0

    def __post_init__(self) -> None:
        self._lock = threading.Lock()
        self._last_ts: float = 0.0

    def configure(self, min_delay: float, max_delay: float) -> None:
        with self._lock:
            self.min_delay = max(0.2, float(min_delay))
            self.max_delay = max(self.min_delay, float(max_delay))

    def wait(self) -> None:
        with self._lock:
            now = time.monotonic()
            if self._last_ts > 0:
                target_gap = random.uniform(self.min_delay, self.max_delay)
                elapsed = now - self._last_ts
                if elapsed < target_gap:
                    time.sleep(target_gap - elapsed)
            self._last_ts = time.monotonic()


class XhsAdapter:
    """Read-only Xiaohongshu API adapter using vendored Spider_XHS PC signing."""

    def __init__(
        self,
        cookie_str: str,
        *,
        min_delay: float = 1.5,
        max_delay: float = 3.0,
        proxies: Optional[dict[str, str]] = None,
    ) -> None:
        self.cookie_str = cookie_str.strip()
        self.proxies = proxies
        self.rate_limiter = RateLimiter(min_delay=min_delay, max_delay=max_delay)
        self._auth: Any = None
        self._http: Any = None
        self._base_url = "https://edith.xiaohongshu.com"
        self._so_base_url = "https://so.xiaohongshu.com"
        self._init_auth()

    def _init_auth(self) -> None:
        from xhs_utils.xhs_pc import XHSPcAuth

        if not self.cookie_str:
            raise XhsAuthExpiredError("尚未配置小红书 Cookie，请先扫码登录或粘贴 Cookie。")
        try:
            self._auth = XHSPcAuth.from_cookie(
                self.cookie_str,
                auto_bootstrap=False,
                proxies=self.proxies,
            )
        except ValueError as exc:
            raise XhsAuthExpiredError(f"Cookie 缺少关键登录字段（需要 a1 和 web_session）：{exc}") from exc
        self._http = self._auth.http_client
        self._base_url = self._auth.origin("api")
        self._so_base_url = self._auth.origin("search")

    def close(self) -> None:
        if self._auth is not None:
            try:
                self._auth.close()
            except Exception:
                pass

    @staticmethod
    def _needs_rap(api: str) -> bool:
        path = (api or "").split("?", 1)[0].rstrip("/").lstrip("/")
        for marker in _RAP_PATH_MARKERS:
            if "user_posted" in marker:
                if marker in path:
                    return True
            elif path == marker:
                return True
        return False

    @staticmethod
    def _needs_xy(api: str) -> bool:
        path = (api or "").split("?", 1)[0].rstrip("/").lstrip("/")
        return path in _XY_PATH_MARKERS

    def _build_signed_request(
        self,
        api: str,
        data: Any = "",
        method: str = "GET",
        *,
        target_origin: Optional[str] = None,
    ) -> tuple[dict[str, Any], dict[str, Any], str]:
        from xhs_utils.xhs_pc.params import (
            PC_CURRENT_BROWSER_UA,
            build_pc_business_headers,
            generate_request_params,
            generate_x_rap_param,
        )

        self._auth.validate(require_user_id=False)
        if self._needs_xy(api) and not self._auth.user_id:
            self.validate_session()

        sign_context = self._auth.next_sign_context(api)
        b1 = self._auth.current_b1(sign_context["now"])
        headers, cookies, body = generate_request_params(
            self._auth.cookies,
            api,
            data,
            method,
            user_id=self._auth.user_id,
            b1=b1,
            dsl_pair=self._auth.dsl_pair,
            doc_cookie=self._auth.sign_cookie,
            with_xy_direction=self._needs_xy(api),
            tier=sign_context["tier"],
            sign_context=sign_context,
            include_client_hints=False,
        )
        headers.pop("x-mns", None)
        if api.split("?", 1)[0] == "/api/sns/web/v2/user/me":
            headers["cache-control"] = "no-cache"
            headers["pragma"] = "no-cache"
        if self._needs_rap(api):
            headers["x-rap-param"] = generate_x_rap_param(
                api,
                body or "",
                app_id=self._auth.profile.release["appId"],
                fingerprint_hex=self._auth.profile.rap_fingerprint_hex,
            )
        else:
            headers.pop("x-rap-param", None)

        origin = target_origin or self._base_url
        wire_cookies = self._auth.cookies_for_url(origin + api, cookies)
        headers = build_pc_business_headers(headers, wire_cookies, api=api, method=method)
        headers["user-agent"] = sign_context.get("userAgent", PC_CURRENT_BROWSER_UA)
        return headers, wire_cookies, body

    def _merge_response_cookies(self, response: Any, url: str) -> None:
        values = getattr(response, "cookies", None)
        if values is not None and hasattr(values, "items"):
            updates = dict(values.items())
            if updates:
                self._auth.update_cookies(updates, source_url=url)

    def _check_response(self, response: Any, res_json: Any) -> dict[str, Any]:
        status = int(getattr(response, "status_code", 200))
        headers = getattr(response, "headers", {}) or {}
        verify_uuid = headers.get("verifyuuid") or headers.get("Verifyuuid") or ""
        verify_type = headers.get("verifytype") or headers.get("Verifytype") or ""

        if status in (461, 471) or verify_uuid:
            raise XhsRiskControlError(
                f"触发小红书安全验证（HTTP {status}），已自动暂停同步，请在应用内重新登录或稍后再试。",
                status_code=status,
                verify_uuid=str(verify_uuid),
                verify_type=str(verify_type),
            )
        if status in (401, 403):
            raise XhsAuthExpiredError(f"小红书登录态已失效（HTTP {status}），请重新扫码登录。")

        if not isinstance(res_json, dict):
            raise XhsAdapterError(f"小红书接口返回非 JSON 响应（HTTP {status}）")

        code = res_json.get("code")
        msg = str(res_json.get("msg") or "")
        success = res_json.get("success")

        if code in _RISK_ERROR_CODES or any(k in msg for k in ("验证", "安全", "频繁", "滑块", "风控")):
            raise XhsRiskControlError(
                f"触发小红书风控限流（code={code}：{msg}），已自动暂停采集。",
                status_code=status,
            )
        if code in _AUTH_ERROR_CODES or any(k in msg for k in ("未登录", "登录已过期", "会话失效")):
            raise XhsAuthExpiredError(f"小红书登录态已过期（code={code}：{msg}），请重新登录。")

        if success is False:
            raise XhsAdapterError(f"小红书接口请求失败（code={code}）：{msg or '未知错误'}")

        return res_json

    def _request(
        self,
        method: str,
        api: str,
        data: Any = "",
        *,
        target_origin: Optional[str] = None,
        skip_rate_limit: bool = False,
    ) -> dict[str, Any]:
        from xhs_utils.http_util import REQUEST_TIMEOUT

        if not skip_rate_limit:
            self.rate_limiter.wait()

        origin = target_origin or self._base_url
        headers, cookies, body = self._build_signed_request(
            api, data, method, target_origin=origin
        )
        url = origin + api
        if method.upper() == "GET":
            response = self._http.get(
                url,
                headers=headers,
                cookies=cookies,
                proxies=self.proxies,
                timeout=REQUEST_TIMEOUT,
            )
        else:
            payload = body.encode("utf-8") if isinstance(body, str) else body
            response = self._http.post(
                url,
                headers=headers,
                data=payload,
                cookies=cookies,
                proxies=self.proxies,
                timeout=REQUEST_TIMEOUT,
            )
        self._merge_response_cookies(response, url)
        try:
            res_json = response.json()
        except Exception:
            res_json = None
        return self._check_response(response, res_json)

    def validate_session(self) -> dict[str, Any]:
        """Verify the Cookie against /api/sns/web/v2/user/me and populate user_id."""
        res = self._request("GET", "/api/sns/web/v2/user/me", skip_rate_limit=True)
        data = res.get("data") or {}
        if data.get("guest") is True or not data.get("user_id"):
            raise XhsAuthExpiredError("当前 Cookie 处于游客状态或已失效，请重新扫码登录。")
        user_id = str(data["user_id"])
        self._auth.set_user_id(user_id)
        return {
            "user_id": user_id,
            "nickname": str(data.get("nickname") or ""),
            "red_id": str(data.get("red_id") or ""),
            "avatar": str(data.get("images") or data.get("imageb") or ""),
            "desc": str(data.get("desc") or ""),
        }

    def get_liked_notes_page(
        self,
        user_id: str,
        cursor: str = "",
        num: int = 30,
        xsec_token: str = "",
        xsec_source: str = "pc_user",
    ) -> dict[str, Any]:
        from xhs_utils.xhs_pc.params import splice_str

        api = splice_str(
            "/api/sns/web/v1/note/like/page",
            {
                "num": str(num),
                "cursor": cursor,
                "user_id": user_id,
                "image_formats": "jpg,webp,avif",
                "xsec_token": xsec_token,
                "xsec_source": xsec_source,
            },
        )
        res = self._request("GET", api)
        data = res.get("data") or {}
        return {
            "notes": data.get("notes") or [],
            "cursor": str(data.get("cursor") or ""),
            "has_more": bool(data.get("has_more")),
        }

    def get_collected_notes_page(
        self,
        user_id: str,
        cursor: str = "",
        num: int = 30,
        xsec_token: str = "",
        xsec_source: str = "pc_user",
    ) -> dict[str, Any]:
        from xhs_utils.xhs_pc.params import splice_str

        api = splice_str(
            "/api/sns/web/v2/note/collect/page",
            {
                "num": str(num),
                "cursor": cursor,
                "user_id": user_id,
                "image_formats": "jpg,webp,avif",
                "xsec_token": xsec_token,
                "xsec_source": xsec_source,
            },
        )
        res = self._request("GET", api)
        data = res.get("data") or {}
        return {
            "notes": data.get("notes") or [],
            "cursor": str(data.get("cursor") or ""),
            "has_more": bool(data.get("has_more")),
        }

    def get_user_boards(self, user_id: str, page: int = 1, num: int = 30) -> list[dict[str, Any]]:
        from xhs_utils.xhs_pc.params import splice_str

        api = splice_str(
            "/api/sns/web/v1/board/user",
            {"user_id": str(user_id), "num": num, "page": page},
        )
        res = self._request("GET", api)
        data = res.get("data") or {}
        return data.get("boards") or data.get("board_list") or []

    def get_user_posted_page(
        self,
        user_id: str,
        cursor: str = "",
        num: int = 30,
        xsec_token: str = "",
        xsec_source: str = "pc_user",
    ) -> dict[str, Any]:
        from xhs_utils.xhs_pc.params import splice_str

        api = splice_str(
            "/api/sns/web/v1/user_posted",
            {
                "num": str(num),
                "cursor": cursor,
                "user_id": user_id,
                "image_formats": "jpg,webp,avif",
                "xsec_token": xsec_token,
                "xsec_source": xsec_source,
            },
        )
        res = self._request("GET", api)
        data = res.get("data") or {}
        return {
            "notes": data.get("notes") or [],
            "cursor": str(data.get("cursor") or ""),
            "has_more": bool(data.get("has_more")),
        }

    def get_user_info(self, user_id: str) -> dict[str, Any]:
        from xhs_utils.xhs_pc.params import splice_str

        api = splice_str("/api/sns/web/v1/user/otherinfo", {"target_user_id": user_id})
        res = self._request("GET", api)
        data = res.get("data") or {}
        basic = data.get("basic_info") or {}
        interactions = data.get("interactions") or []
        fans = 0
        follows = 0
        likes_collects = 0
        for item in interactions:
            itype = str(item.get("type") or "")
            cnt = parse_chinese_count(item.get("count"))
            if itype == "fans":
                fans = cnt
            elif itype == "follows":
                follows = cnt
            elif itype == "interaction":
                likes_collects = cnt
        return {
            "user_id": user_id,
            "nickname": str(basic.get("nickname") or ""),
            "avatar": str(basic.get("imageb") or basic.get("images") or ""),
            "red_id": str(basic.get("red_id") or ""),
            "desc": str(basic.get("desc") or ""),
            "ip_location": str(basic.get("ip_location") or ""),
            "fans": fans,
            "follows": follows,
            "interaction": likes_collects,
        }

    def get_note_detail(
        self,
        note_id: str,
        xsec_token: str = "",
        xsec_source: str = "pc_search",
    ) -> dict[str, Any]:
        api = "/api/sns/web/v1/feed"
        data = {
            "source_note_id": note_id,
            "image_formats": ["jpg", "webp", "avif"],
            "extra": {"need_body_topic": "1"},
            "xsec_source": xsec_source or "pc_search",
            "xsec_token": xsec_token or "",
        }
        res = self._request("POST", api, data)
        items = (res.get("data") or {}).get("items") or []
        if not items:
            raise XhsAdapterError(f"未能获取到笔记详情（note_id={note_id}），可能已被删除或需要有效 xsec_token。")
        item = items[0]
        if xsec_token and not item.get("xsec_token"):
            item["xsec_token"] = xsec_token
        if xsec_source and not item.get("xsec_source"):
            item["xsec_source"] = xsec_source
        return item

    def get_note_comments(
        self,
        note_id: str,
        xsec_token: str = "",
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        from xhs_utils.xhs_pc.params import splice_str

        cursor = ""
        collected: list[dict[str, Any]] = []
        max_pages = max(1, (limit + 9) // 10)
        for _ in range(max_pages):
            api = splice_str(
                "/api/sns/web/v2/comment/page",
                {
                    "note_id": note_id,
                    "cursor": cursor,
                    "top_comment_id": "",
                    "image_formats": "jpg,webp,avif",
                    "xsec_token": xsec_token or "",
                },
            )
            res = self._request("GET", api)
            data = res.get("data") or {}
            comments = data.get("comments") or []
            collected.extend(comments)
            cursor = str(data.get("cursor") or "")
            if len(collected) >= limit or not data.get("has_more") or not comments or not cursor:
                break
        normalized = [normalize_comment(c, note_id) for c in collected]
        normalized.sort(key=lambda c: c["like_count"], reverse=True)
        return normalized[:limit]

    def search_notes(
        self,
        keyword: str,
        *,
        page: int = 1,
        sort: str = "general",
        note_type: int = 0,
        search_id: Optional[str] = None,
    ) -> dict[str, Any]:
        from xhs_utils.xhs_pc.params import generate_search_id, generate_search_session_id

        api = "/api/sns/web/v2/search/notes"
        data = {
            "keyword": keyword,
            "page": int(page),
            "page_size": 20,
            "search_id": search_id or generate_search_id(),
            "sort": sort,
            "note_type": int(note_type),
            "ext_flags": [],
            "geo": "",
            "image_formats": ["jpg", "webp", "avif"],
            "session_id": generate_search_session_id(),
        }
        res = self._request("POST", api, data, target_origin=self._so_base_url)
        body = res.get("data") or {}
        items = [
            it
            for it in (body.get("items") or [])
            if isinstance(it, dict) and it.get("model_type", "note") == "note" and it.get("note_card")
        ]
        return {
            "items": items,
            "has_more": bool(body.get("has_more")),
            "search_id": data["search_id"],
        }
