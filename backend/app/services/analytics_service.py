"""Quantitative trend analytics engine for Xiaohongshu topic snapshots."""

from __future__ import annotations

import datetime
import re
import statistics
from collections import Counter
from typing import Any

import jieba

_STOPWORDS = {
    "的", "了", "是", "在", "我", "有", "和", "就", "不", "人", "都", "一", "一个",
    "上", "也", "很", "到", "说", "要", "去", "你", "会", "着", "没有", "看", "好",
    "自己", "这", "那", "吗", "啊", "呢", "吧", "呀", "啦", "哦", "真的", "太",
    "超级", "这个", "那个", "什么", "怎么", "为什么", "如何", "可以", "就是",
    "还是", "但是", "因为", "所以", "如果", "虽然", "以及", "或者", "分享", "笔记",
    "小红书", "推荐", "日常", "今天", "大家", "一下", "一点", "一些", "居然", "竟然",
    "直接", "已经", "终于", "开始", "觉得", "感觉", "知道", "出来", "起来", "下来",
    "话题", "无标题", "视频", "图文", "看看", "真的", "超", "最", "大", "小", "多",
}

_CLEAN_RE = re.compile(r"[^\u4e00-\u9fffA-Za-z0-9]+")


def compute_trend_analytics(items: list[dict[str, Any]], keyword: str = "") -> dict[str, Any]:
    """Compute quantitative trend metrics from a list of normalized note items."""
    total = len(items)
    if total == 0:
        return {
            "total_notes": 0,
            "summary": {
                "avg_liked": 0,
                "median_liked": 0,
                "avg_collected": 0,
                "median_collected": 0,
                "avg_comment": 0,
                "avg_collect_like_ratio": 0.0,
                "viral_count": 0,
                "viral_rate": 0.0,
                "video_ratio": 0.0,
                "image_ratio": 0.0,
            },
            "top_words": [],
            "top_hashtags": [],
            "engagement_buckets": [],
            "media_distribution": [],
            "publish_hour_distribution": [],
            "top_viral_notes": [],
            "high_save_ratio_notes": [],
        }

    likes = [int(i.get("liked_count") or 0) for i in items]
    collects = [int(i.get("collected_count") or 0) for i in items]
    comments = [int(i.get("comment_count") or 0) for i in items]

    ratios: list[float] = []
    video_cnt = 0
    word_counter: Counter[str] = Counter()
    tag_counter: Counter[str] = Counter()
    hour_counter: Counter[int] = Counter()

    kw_lower = keyword.strip().lower()

    for it in items:
        lk = int(it.get("liked_count") or 0)
        cl = int(it.get("collected_count") or 0)
        if lk > 0:
            ratios.append(cl / lk)
        if str(it.get("note_type") or "normal") == "video":
            video_cnt += 1

        # Hashtags
        for tag in it.get("tags") or []:
            t = str(tag).strip().lstrip("#")
            if t:
                tag_counter[t] += 1

        # Title tokenization (weighted 2x vs desc 1x)
        title = str(it.get("title") or "")
        desc = str(it.get("desc") or "")[:300]
        for text, weight in ((title, 2), (desc, 1)):
            cleaned = _CLEAN_RE.sub(" ", text)
            for token in jieba.cut(cleaned):
                w = token.strip().lower()
                if len(w) < 2 or w.isdigit() or w in _STOPWORDS or w == kw_lower:
                    continue
                word_counter[w] += weight

        ts = int(it.get("publish_time") or 0)
        if ts > 0:
            if ts > 10_000_000_000:
                ts = ts // 1000
            try:
                dt = datetime.datetime.fromtimestamp(ts)
                hour_counter[dt.hour] += 1
            except (OSError, ValueError):
                pass

    median_liked = int(statistics.median(likes))
    viral_threshold = max(1000, median_liked * 3)
    viral_items = [i for i in items if int(i.get("liked_count") or 0) >= viral_threshold]

    # Engagement buckets
    buckets = [
        ("0-100", 0, 100),
        ("100-500", 100, 500),
        ("500-2k", 500, 2000),
        ("2k-1万", 2000, 10000),
        ("1万+", 10000, 10**12),
    ]
    engagement_buckets = [
        {
            "label": label,
            "count": sum(1 for v in likes if low <= v < high),
        }
        for label, low, high in buckets
    ]

    image_cnt = total - video_cnt
    media_distribution = [
        {"name": "图文笔记", "value": image_cnt},
        {"name": "视频笔记", "value": video_cnt},
    ]

    publish_hours = [
        {"hour": f"{h:02d}:00", "count": hour_counter.get(h, 0)}
        for h in range(24)
    ]

    # Top viral notes & high collect/like ratio (干货) notes
    sorted_viral = sorted(items, key=lambda x: int(x.get("liked_count") or 0), reverse=True)[:8]
    high_ratio_candidates = [
        x for x in items if int(x.get("liked_count") or 0) >= 50
    ] or items
    sorted_ratio = sorted(
        high_ratio_candidates,
        key=lambda x: int(x.get("collected_count") or 0) / max(1, int(x.get("liked_count") or 0)),
        reverse=True,
    )[:8]

    def _brief(it: dict[str, Any]) -> dict[str, Any]:
        lk = int(it.get("liked_count") or 0)
        cl = int(it.get("collected_count") or 0)
        return {
            "note_id": it.get("note_id", ""),
            "title": it.get("title", ""),
            "author_name": it.get("author_name", ""),
            "liked_count": lk,
            "collected_count": cl,
            "comment_count": int(it.get("comment_count") or 0),
            "collect_like_ratio": round(cl / max(1, lk), 2) if lk > 0 else 0.0,
            "note_type": it.get("note_type", "normal"),
            "cover_url": it.get("cover_url", ""),
        }

    return {
        "total_notes": total,
        "summary": {
            "avg_liked": int(round(sum(likes) / total)),
            "median_liked": median_liked,
            "avg_collected": int(round(sum(collects) / total)),
            "median_collected": int(statistics.median(collects)),
            "avg_comment": int(round(sum(comments) / total)),
            "avg_collect_like_ratio": round(sum(ratios) / len(ratios), 2) if ratios else 0.0,
            "viral_threshold": viral_threshold,
            "viral_count": len(viral_items),
            "viral_rate": round(len(viral_items) / total * 100, 1),
            "video_ratio": round(video_cnt / total * 100, 1),
            "image_ratio": round(image_cnt / total * 100, 1),
        },
        "top_words": [{"word": w, "count": c} for w, c in word_counter.most_common(25)],
        "top_hashtags": [{"tag": t, "count": c} for t, c in tag_counter.most_common(20)],
        "engagement_buckets": engagement_buckets,
        "media_distribution": media_distribution,
        "publish_hour_distribution": publish_hours,
        "top_viral_notes": [_brief(i) for i in sorted_viral],
        "high_save_ratio_notes": [_brief(i) for i in sorted_ratio],
    }


def compare_trend_snapshots(
    current: dict[str, Any], previous: dict[str, Any]
) -> dict[str, Any]:
    """Compare two snapshots for the same keyword to highlight trend shifts."""
    cur_s = (current.get("analytics") or {}).get("summary") or {}
    prev_s = (previous.get("analytics") or {}).get("summary") or {}

    def _delta(key: str) -> dict[str, Any]:
        c_val = float(cur_s.get(key) or 0)
        p_val = float(prev_s.get(key) or 0)
        diff = round(c_val - p_val, 2)
        pct = round((diff / p_val) * 100, 1) if p_val else None
        return {"current": c_val, "previous": p_val, "diff": diff, "pct": pct}

    cur_words = {
        w["word"]: w["count"]
        for w in ((current.get("analytics") or {}).get("top_words") or [])
    }
    prev_words = {
        w["word"]: w["count"]
        for w in ((previous.get("analytics") or {}).get("top_words") or [])
    }
    rising_words = sorted(
        [
            {"word": w, "current": c, "previous": prev_words.get(w, 0), "delta": c - prev_words.get(w, 0)}
            for w, c in cur_words.items()
            if c > prev_words.get(w, 0)
        ],
        key=lambda x: x["delta"],
        reverse=True,
    )[:10]

    cur_ids = {i["note_id"] for i in (current.get("items") or [])}
    prev_ids = {i["note_id"] for i in (previous.get("items") or [])}

    return {
        "current_snapshot_id": current["id"],
        "previous_snapshot_id": previous["id"],
        "current_created_at": current["created_at"],
        "previous_created_at": previous["created_at"],
        "metrics": {
            "avg_liked": _delta("avg_liked"),
            "median_liked": _delta("median_liked"),
            "avg_collect_like_ratio": _delta("avg_collect_like_ratio"),
            "video_ratio": _delta("video_ratio"),
            "viral_rate": _delta("viral_rate"),
        },
        "new_entries_count": len(cur_ids - prev_ids),
        "retained_count": len(cur_ids & prev_ids),
        "rising_words": rising_words,
    }
