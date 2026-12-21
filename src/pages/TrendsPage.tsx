import React, { useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  BookmarkPlus,
  Check,
  Flame,
  GitCompare,
  Heart,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MarkdownViewer } from "../components/MarkdownViewer";
import { api, getProxyImageUrl } from "../lib/api";
import { formatCount, formatDateTime } from "../lib/format";
import type { BoardSummary, TrendItem, TrendSnapshot } from "../types/api";

interface TrendsPageProps {
  boards: BoardSummary[];
  onSavedToLibrary: () => void;
}

const PIE_COLORS = ["#ff2442", "#6366f1"];

export const TrendsPage: React.FC<TrendsPageProps> = ({ boards, onSavedToLibrary }) => {
  const [keyword, setKeyword] = useState("");
  const [limit, setLimit] = useState(40);
  const [sortType, setSortType] = useState("general");
  const [noteType, setNoteType] = useState(0);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  const [snapshots, setSnapshots] = useState<TrendSnapshot[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [activeSnap, setActiveSnap] = useState<TrendSnapshot | null>(null);
  const [compareId, setCompareId] = useState<string>("");
  const [compareData, setCompareData] = useState<any>(null);

  const [itemTab, setItemTab] = useState<"all" | "viral" | "ratio">("all");
  const [savingNoteId, setSavingNoteId] = useState("");
  const [targetBoardId, setTargetBoardId] = useState<string>("");

  // AI analysis
  const [aiFocus, setAiFocus] = useState("");
  const [aiVision, setAiVision] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  const loadSnapshots = async (selectId?: number) => {
    const res = await api.listTrendSnapshots();
    setSnapshots(res.snapshots);
    const nextId = selectId ?? activeId ?? res.snapshots[0]?.id ?? null;
    setActiveId(nextId);
  };

  useEffect(() => {
    loadSnapshots();
    api
      .getSettings()
      .then((s) => setAiVision(Boolean(s.llm_vision_enabled)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeId) {
      setActiveSnap(null);
      return;
    }
    setCompareId("");
    setCompareData(null);
    api.getTrendSnapshot(activeId).then(setActiveSnap).catch(console.error);
  }, [activeId]);

  const sameKeywordSnapshots = useMemo(() => {
    if (!activeSnap) return [];
    return snapshots.filter(
      (s) => s.keyword === activeSnap.keyword && s.id !== activeSnap.id
    );
  }, [snapshots, activeSnap]);

  useEffect(() => {
    if (!activeSnap || !compareId) {
      setCompareData(null);
      return;
    }
    api
      .compareSnapshots(activeSnap.id, Number(compareId))
      .then(setCompareData)
      .catch(console.error);
  }, [activeSnap, compareId]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyword.trim()) return;
    setSearching(true);
    setError("");
    try {
      const snap = await api.searchTrend({
        keyword: keyword.trim(),
        limit,
        sort_type: sortType,
        note_type: noteType,
      });
      await loadSnapshots(snap.id);
      setActiveSnap(snap);
    } catch (err: any) {
      setError(err.message || "搜索采集失败，请检查登录状态。");
    } finally {
      setSearching(false);
    }
  };

  const handleSaveItem = async (item: TrendItem) => {
    setSavingNoteId(item.note_id);
    setError("");
    try {
      await api.saveTrendItem({
        note_id: item.note_id,
        note_url: item.note_url,
        xsec_token: item.xsec_token,
        xsec_source: item.xsec_source || "pc_search",
        board_id: targetBoardId ? Number(targetBoardId) : null,
      });
      if (activeId) {
        const fresh = await api.getTrendSnapshot(activeId);
        setActiveSnap(fresh);
      }
      onSavedToLibrary();
    } catch (err: any) {
      setError(err.message || "收入素材库失败");
    } finally {
      setSavingNoteId("");
    }
  };

  const handleAiAnalyze = async () => {
    if (!activeSnap) return;
    setAiLoading(true);
    setError("");
    try {
      const res = await api.aiAnalyzeTrend(activeSnap.id, aiFocus, aiVision);
      setActiveSnap({ ...activeSnap, ai_summary: res });
    } catch (err: any) {
      setError(err.message || "AI 拆解失败，请先在「设置」中配置大模型 API Key。");
    } finally {
      setAiLoading(false);
    }
  };

  const handleDeleteSnap = async (id: number) => {
    await api.deleteTrendSnapshot(id);
    const remaining = snapshots.filter((s) => s.id !== id);
    setSnapshots(remaining);
    if (activeId === id) {
      setActiveId(remaining[0]?.id ?? null);
    }
  };

  const displayedItems = useMemo(() => {
    const list = activeSnap?.items || [];
    if (itemTab === "viral") {
      return [...list].sort((a, b) => b.liked_count - a.liked_count);
    }
    if (itemTab === "ratio") {
      return [...list]
        .filter((i) => i.liked_count >= 30)
        .sort((a, b) => b.collect_like_ratio - a.collect_like_ratio);
    }
    return list;
  }, [activeSnap, itemTab]);

  const summary = activeSnap?.analytics?.summary;

  return (
    <div className="h-full flex">
      {/* Left history sidebar */}
      <div className="w-64 shrink-0 border-r border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-zinc-800">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-xhs-500" />
            趋势快照历史
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">同主题可多次采集并横向对比变化</p>
        </div>
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {snapshots.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-400">
              在右侧输入主题关键词，采集第一份热门趋势快照。
            </div>
          ) : (
            snapshots.map((s) => (
              <div
                key={s.id}
                onClick={() => setActiveId(s.id)}
                className={`group p-2.5 rounded-xl cursor-pointer transition-colors ${
                  s.id === activeId
                    ? "bg-xhs-50 dark:bg-xhs-500/15 border border-xhs-500/20"
                    : "hover:bg-slate-100 dark:hover:bg-zinc-800/60"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold truncate text-slate-900 dark:text-zinc-100">
                    {s.keyword}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteSnap(s.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span>{s.total_notes} 篇样本</span>
                  <span>{formatDateTime(s.created_at).slice(5, 16)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Main Analytics Panel */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Search Bar */}
        <form
          onSubmit={handleSearch}
          className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 flex flex-wrap items-center gap-2.5"
        >
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="输入想调研的热门主题关键词，如：早八穿搭、极简书桌、AI效率工具…"
              className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-slate-100 dark:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-xhs-500/40"
            />
          </div>
          <select
            value={sortType}
            onChange={(e) => setSortType(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-zinc-800 border-0"
          >
            <option value="general">综合排序</option>
            <option value="popularity_descending">最多点赞</option>
            <option value="collect_descending">最多收藏</option>
            <option value="time_descending">最新发布</option>
          </select>
          <select
            value={noteType}
            onChange={(e) => setNoteType(Number(e.target.value))}
            className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-zinc-800 border-0"
          >
            <option value={0}>全部类型</option>
            <option value={2}>仅图文</option>
            <option value={1}>仅视频</option>
          </select>
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-zinc-800 border-0"
          >
            <option value={20}>采集 20 篇</option>
            <option value={40}>采集 40 篇</option>
            <option value={60}>采集 60 篇</option>
          </select>
          <button
            type="submit"
            disabled={searching || !keyword.trim()}
            className="px-4 py-2 rounded-xl bg-xhs-500 hover:bg-xhs-600 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flame className="w-3.5 h-3.5" />}
            {searching ? "正在采集分析…" : "采集趋势快照"}
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs">
              {error}
            </div>
          )}

          {!activeSnap ? (
            <div className="h-80 flex flex-col items-center justify-center text-slate-400 text-sm">
              <TrendingUp className="w-10 h-10 mb-3 opacity-50" />
              输入主题关键词开始洞察小红书热门趋势（仅拉取元数据与封面，不占磁盘空间）
            </div>
          ) : (
            <>
              {/* Snapshot Header + Compare */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    「{activeSnap.keyword}」热门趋势报告
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    样本 {activeSnap.total_notes} 篇 · 采集于 {formatDateTime(activeSnap.created_at)}
                  </p>
                </div>

                {sameKeywordSnapshots.length > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <GitCompare className="w-4 h-4 text-slate-400" />
                    <select
                      value={compareId}
                      onChange={(e) => setCompareId(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
                    >
                      <option value="">对比历史快照…</option>
                      {sameKeywordSnapshots.map((s) => (
                        <option key={s.id} value={s.id}>
                          对比 {formatDateTime(s.created_at)}（{s.total_notes} 篇）
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* KPI Cards */}
              {summary && (
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  {[
                    { label: "平均点赞", val: formatCount(summary.avg_liked), key: "avg_liked" },
                    { label: "点赞中位数", val: formatCount(summary.median_liked), key: "median_liked" },
                    { label: "平均藏赞比 (干货度)", val: String(summary.avg_collect_like_ratio), key: "avg_collect_like_ratio" },
                    { label: `爆款率 (≥${formatCount(summary.viral_threshold || 1000)}赞)`, val: `${summary.viral_rate}%`, key: "viral_rate" },
                    { label: "图文 / 视频占比", val: `${summary.image_ratio}% / ${summary.video_ratio}%`, key: "video_ratio" },
                  ].map((card) => {
                    const delta = compareData?.metrics?.[card.key];
                    return (
                      <div
                        key={card.label}
                        className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800"
                      >
                        <div className="text-xs text-slate-500 dark:text-zinc-400">{card.label}</div>
                        <div className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                          {card.val}
                        </div>
                        {delta && (
                          <div
                            className={`text-[11px] mt-1 font-medium ${
                              delta.diff >= 0 ? "text-emerald-600" : "text-rose-500"
                            }`}
                          >
                            较上次 {delta.diff >= 0 ? "+" : ""}
                            {delta.diff}
                            {delta.pct !== null ? ` (${delta.pct >= 0 ? "+" : ""}${delta.pct}%)` : ""}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Charts Row */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-3">
                    点赞量级分布
                  </h4>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={activeSnap.analytics.engagement_buckets}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                        <Tooltip />
                        <Bar dataKey="count" name="笔记数" fill="#ff2442" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-3">
                    内容形式占比（图文 vs 视频）
                  </h4>
                  <div className="h-48 flex items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={activeSnap.analytics.media_distribution}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={42}
                          outerRadius={70}
                          paddingAngle={3}
                        >
                          {activeSnap.analytics.media_distribution.map((_, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-3">
                    发布时段活跃分布
                  </h4>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={activeSnap.analytics.publish_hour_distribution}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                        <XAxis dataKey="hour" tick={{ fontSize: 10 }} interval={3} />
                        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="count"
                          name="发布数"
                          stroke="#6366f1"
                          fill="#6366f1"
                          fillOpacity={0.2}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Words & Hashtags */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    高频标题 / 正文热词 Top 20
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {(activeSnap.analytics.top_words || []).slice(0, 20).map((w) => (
                      <span
                        key={w.word}
                        className="px-2.5 py-1 rounded-full text-xs bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200"
                      >
                        {w.word} <span className="text-slate-400 ml-0.5">{w.count}</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    高频话题标签 Top 15
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {(activeSnap.analytics.top_hashtags || []).length > 0 ? (
                      activeSnap.analytics.top_hashtags.slice(0, 15).map((t) => (
                        <span
                          key={t.tag}
                          className="px-2.5 py-1 rounded-full text-xs bg-rose-50 dark:bg-rose-500/15 text-xhs-600 dark:text-rose-300"
                        >
                          #{t.tag} <span className="opacity-70 ml-0.5">{t.count}</span>
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400">本批搜索摘要未返回话题标签</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Optional BYOK AI Analysis Panel */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-violet-50/80 to-white dark:from-violet-950/25 dark:to-zinc-900 border border-violet-200/80 dark:border-violet-500/25 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-violet-800 dark:text-violet-200">
                    <Sparkles className="w-4 h-4" />
                    AI 爆款趋势拆解（BYOK 可选）
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="flex items-center gap-1.5 text-xs text-violet-800 dark:text-violet-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={aiVision}
                        onChange={(e) => setAiVision(e.target.checked)}
                        className="accent-violet-600"
                      />
                      看图拆解封面构图与配色
                    </label>
                    <input
                      type="text"
                      value={aiFocus}
                      onChange={(e) => setAiFocus(e.target.value)}
                      placeholder="可选侧重点：如新手账号切入点"
                      className="px-3 py-1.5 rounded-xl text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 w-52"
                    />
                    <button
                      onClick={handleAiAnalyze}
                      disabled={aiLoading}
                      className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {aiLoading ? "AI 分析中…" : activeSnap.ai_summary?.markdown ? "重新拆解" : "一键 AI 拆解"}
                    </button>
                  </div>
                </div>
                {activeSnap.ai_summary?.markdown ? (
                  <MarkdownViewer
                    content={activeSnap.ai_summary.markdown}
                    exportFilename={`AI趋势拆解_${activeSnap.keyword}`}
                    title={
                      <span className="flex items-center gap-2">
                        <span>「{activeSnap.keyword}」AI 趋势拆解报告</span>
                        {Boolean(activeSnap.ai_summary.vision_images_used) && (
                          <span className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-[11px]">
                            含 {activeSnap.ai_summary.vision_images_used} 张封面视觉拆解
                          </span>
                        )}
                      </span>
                    }
                  />
                ) : (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    配置自己的 DeepSeek / OpenAI / Gemini Key 后，可基于当前 {activeSnap.total_notes} 篇真实样本自动总结爆款标题公式、痛点与差异化选题建议。
                  </p>
                )}
              </div>

              {/* Sample Notes with one-click Save to Library */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {[
                      { id: "all", label: `全部样本 (${activeSnap.items?.length || 0})` },
                      { id: "viral", label: "按点赞爆款排序" },
                      { id: "ratio", label: "按高藏赞比（干货）排序" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setItemTab(t.id as any)}
                        className={`px-3 py-1 rounded-full text-xs font-medium ${
                          itemTab === t.id
                            ? "bg-xhs-500 text-white"
                            : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  {boards.length > 0 && (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>收入时归入选题：</span>
                      <select
                        value={targetBoardId}
                        onChange={(e) => setTargetBoardId(e.target.value)}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
                      >
                        <option value="">不指定</option>
                        {boards.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {displayedItems.map((it) => (
                    <div
                      key={it.id}
                      className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex gap-3"
                    >
                      <img
                        src={getProxyImageUrl(it.cover_url)}
                        alt=""
                        loading="lazy"
                        className="w-20 h-24 rounded-xl object-cover bg-slate-100 dark:bg-zinc-800 shrink-0"
                      />
                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                            {it.title || "无标题"}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1 truncate">
                            @{it.author_name} · {it.note_type === "video" ? "视频" : "图文"}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2">
                          <div className="flex items-center gap-2 text-[11px] text-slate-500">
                            <span className="flex items-center gap-0.5">
                              <Heart className="w-3 h-3 text-rose-500" />
                              {formatCount(it.liked_count)}
                            </span>
                            <span className="flex items-center gap-0.5">
                              <Bookmark className="w-3 h-3 text-amber-500" />
                              {formatCount(it.collected_count)}
                            </span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              比 {it.collect_like_ratio}
                            </span>
                          </div>
                          {it.saved_to_library ? (
                            <span className="text-[11px] text-emerald-600 flex items-center gap-0.5 font-medium">
                              <Check className="w-3.5 h-3.5" /> 已入库
                            </span>
                          ) : (
                            <button
                              onClick={() => handleSaveItem(it)}
                              disabled={savingNoteId === it.note_id}
                              className="px-2.5 py-1 rounded-lg bg-xhs-50 hover:bg-xhs-500 text-xhs-600 hover:text-white dark:bg-xhs-500/15 dark:text-rose-300 dark:hover:bg-xhs-500 dark:hover:text-white text-[11px] font-medium flex items-center gap-1 transition-colors disabled:opacity-50"
                            >
                              {savingNoteId === it.note_id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <BookmarkPlus className="w-3 h-3" />
                              )}
                              收入素材库
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
