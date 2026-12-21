"""Read-only Xiaohongshu API adapter layer."""

from .adapter import (
    RateLimiter,
    XhsAdapter,
    XhsAdapterError,
    XhsAuthExpiredError,
    XhsRiskControlError,
    extract_xhs_urls,
    normalize_comment,
    normalize_note_card,
    parse_chinese_count,
    parse_note_url,
    parse_user_url,
    resolve_short_url,
    to_no_watermark_img_url,
)

__all__ = [
    "RateLimiter",
    "XhsAdapter",
    "XhsAdapterError",
    "XhsAuthExpiredError",
    "XhsRiskControlError",
    "extract_xhs_urls",
    "normalize_comment",
    "normalize_note_card",
    "parse_chinese_count",
    "parse_note_url",
    "parse_user_url",
    "resolve_short_url",
    "to_no_watermark_img_url",
]
