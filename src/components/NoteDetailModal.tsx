import React, { useEffect, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Heart,
  Loader2,
  MessageCircle,
  RefreshCw,
  Save,
  Share2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { MarkdownViewer } from "./MarkdownViewer";
import { api, getLocalMediaUrl } from "../lib/api";
import { copyToClipboard, formatCount, formatDateTime } from "../lib/format";
import type { BoardSummary, NoteItem } from "../types/api";

interface NoteDetailModalProps {
  noteId: string | null;
  boards: BoardSummary[];
  onClose: () => void;
  onUpdated: (note: NoteItem) => void;
  onDeleted: (noteId: string) => void;
}

export const NoteDetailModal: React.FC<NoteDetailModalProps> = ({
  noteId,
  boards,
  onClose,
  onUpdated,
  onDeleted,
}) => {
  const [note, setNote] = useState<NoteItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [mediaIdx, setMediaIdx] = useState(0);
  const [copiedKey, setCopiedKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [analyzingCover, setAnalyzingCover] = useState(false);
  const [coverAnalysisMd, setCoverAnalysisMd] = useState("");
  const [error, setError] = useState("");

  // Annotation form state
  const [coverNote, setCoverNote] = useState("");
  const [hookNote, setHookNote] = useState("");
  const [annotation, setAnnotation] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [selectedBoardIds, setSelectedBoardIds] = useState<number[]>([]);

  useEffect(() => {
    if (!noteId) {
      setNote(null);
      return;
    }
    setLoading(true);
    setError("");
    setCoverAnalysisMd("");
    setMediaIdx(0);
    api
      .getNote(noteId)
      .then((data) => {
        setNote(data);
        setCoverNote(data.cover_note || "");
        setHookNote(data.hook_note || "");
        setAnnotation(data.annotation || "");
        setTagInput((data.custom_tags || []).map((t) => t.name).join(", "));
        setSelectedBoardIds((data.boards || []).map((b) => b.id));
      })
      .catch((err) => setError(String(err.message || err)))
      .finally(() => setLoading(false));
  }, [noteId]);

  if (!noteId) return null;

  const mediaList = note?.media || [];
  const currentMedia = mediaList[mediaIdx];

  const handleCopy = async (key: string, text: string) => {
    await copyToClipboard(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1600);
  };

  const handleSaveDissection = async () => {
    if (!note) return;
    setSaving(true);
    setError("");
    try {
      const tags = tagInput
        .split(/[,，\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await api.updateNoteAnnotations(note.note_id, {
        cover_note: coverNote,
        hook_note: hookNote,
        annotation,
        custom_tags: tags,
        board_ids: selectedBoardIds,
      });
      setNote(updated);
      onUpdated(updated);
    } catch (err: any) {
      setError(err.message || "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadMedia = async () => {
    if (!note) return;
    await api.triggerMediaDownload({
      note_id: note.note_id,
      include_images: true,
      include_videos: true,
      include_live_photos: true,
    });
    setTimeout(async () => {
      const fresh = await api.getNote(note.note_id);
      setNote(fresh);
      onUpdated(fresh);
    }, 1800);
  };

  const handleRefresh = async () => {
    if (!note) return;
    setRefreshing(true);
    setError("");
    try {
      const fresh = await api.refreshNote(note.note_id);
      setNote(fresh);
      onUpdated(fresh);
    } catch (err: any) {
      setError(err.message || "刷新失败");
    } finally {
      setRefreshing(false);
    }
  };

  const handleDelete = async () => {
    if (!note) return;
    await api.deleteNote(note.note_id);
    onDeleted(note.note_id);
    onClose();
  };

  const handleAiAnalyzeCover = async () => {
    if (!note) return;
    setAnalyzingCover(true);
    setError("");
    try {
      const res = await api.aiAnalyzeNoteCover(note.note_id);
      setCoverAnalysisMd(res.markdown);
    } catch (err: any) {
      setError(err.message || "AI 看图拆解失败，请检查设置中的多模态模型配置。");
    } finally {
      setAnalyzingCover(false);
    }
  };

  const toggleBoard = (id: number) => {
    setSelectedBoardIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl h-[88vh] rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {note?.title || "加载笔记详情…"}
            </span>
            {note?.ip_location && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-500">
                IP: {note.ip_location}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {note && (
              <>
                <button
                  onClick={handleDownloadMedia}
                  title="立即离线下载本篇所有图/视频/实况图"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> 离线存媒体
                </button>
                <button
                  onClick={handleRefresh}
                  disabled={refreshing}
                  title="重新拉取最新互动数据与高赞评论"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 flex items-center gap-1 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} /> 刷新
                </button>
                {note.note_url && (
                  <button
                    onClick={() =>
                      window.xhsDesktop
                        ? window.xhsDesktop.openExternal(note.note_url)
                        : window.open(note.note_url, "_blank")
                    }
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
                    title="在浏览器打开小红书原帖"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={handleDelete}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                  title="从素材库删除"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loading || !note ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
            {error || "正在加载笔记详情…"}
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-12">
            {/* Left: Media gallery (5 cols) */}
            <div className="col-span-5 bg-zinc-950 flex flex-col relative min-h-0">
              <div className="flex-1 relative flex items-center justify-center overflow-hidden p-3">
                {currentMedia ? (
                  currentMedia.media_type === "image" ? (
                    <img
                      src={getLocalMediaUrl(currentMedia)}
                      alt=""
                      className="max-h-full max-w-full object-contain rounded-lg"
                    />
                  ) : (
                    <video
                      key={currentMedia.id}
                      src={getLocalMediaUrl(currentMedia)}
                      controls
                      playsInline
                      className="max-h-full max-w-full rounded-lg"
                    />
                  )
                ) : (
                  <div className="text-zinc-500 text-sm">暂无媒体文件</div>
                )}

                {mediaList.length > 1 && (
                  <>
                    <button
                      onClick={() => setMediaIdx((i) => (i - 1 + mediaList.length) % mediaList.length)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/55 hover:bg-black/80 text-white"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      onClick={() => setMediaIdx((i) => (i + 1) % mediaList.length)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/55 hover:bg-black/80 text-white"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>

              {/* Media strip & local status */}
              <div className="px-3 py-2.5 bg-zinc-900/90 border-t border-zinc-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {mediaList.map((m, idx) => (
                    <button
                      key={m.id}
                      onClick={() => setMediaIdx(idx)}
                      className={`px-2 py-1 rounded text-[11px] font-medium shrink-0 ${
                        idx === mediaIdx
                          ? "bg-xhs-500 text-white"
                          : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                      }`}
                    >
                      {m.media_type === "video"
                        ? "视频"
                        : m.media_type === "live_photo"
                        ? `实况 ${m.order_index + 1}`
                        : `图 ${m.order_index + 1}`}
                    </button>
                  ))}
                </div>
                {currentMedia?.local_path && window.xhsDesktop && (
                  <button
                    onClick={() => window.xhsDesktop?.openPath(currentMedia.local_path)}
                    className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1 shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" /> 已离线
                  </button>
                )}
              </div>
            </div>

            {/* Middle: Original copy, metrics & hot comments (4 cols) */}
            <div className="col-span-4 border-r border-slate-200 dark:border-zinc-800 overflow-y-auto p-5 space-y-5">
              {/* Author & stats */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                  <span className="font-medium text-slate-800 dark:text-zinc-200">
                    @{note.author_name || "未知作者"}
                  </span>
                  <span>发布于 {formatDateTime(note.publish_time)}</span>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-zinc-800/70">
                    <div className="text-xs text-slate-400 flex items-center justify-center gap-1">
                      <Heart className="w-3 h-3 text-rose-500" /> 点赞
                    </div>
                    <div className="text-sm font-semibold mt-0.5">{formatCount(note.liked_count)}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-zinc-800/70">
                    <div className="text-xs text-slate-400 flex items-center justify-center gap-1">
                      <Bookmark className="w-3 h-3 text-amber-500" /> 收藏
                    </div>
                    <div className="text-sm font-semibold mt-0.5">{formatCount(note.collected_count)}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-zinc-800/70">
                    <div className="text-xs text-slate-400 flex items-center justify-center gap-1">
                      <MessageCircle className="w-3 h-3 text-sky-500" /> 评论
                    </div>
                    <div className="text-sm font-semibold mt-0.5">{formatCount(note.comment_count)}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-zinc-800/70">
                    <div className="text-xs text-slate-400 flex items-center justify-center gap-1">
                      <Share2 className="w-3 h-3 text-emerald-500" /> 藏赞比
                    </div>
                    <div className="text-sm font-semibold mt-0.5">{note.collect_like_ratio}</div>
                  </div>
                </div>
              </div>

              {/* Copyable text */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    标题与正文文案
                  </h4>
                  <button
                    onClick={() =>
                      handleCopy(
                        "copy",
                        `${note.title}\n\n${note.desc}\n\n${(note.xhs_tags || [])
                          .map((t) => `#${t}`)
                          .join(" ")}`
                      )
                    }
                    className="text-xs text-xhs-500 hover:underline flex items-center gap-1"
                  >
                    {copiedKey === "copy" ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> 已复制
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> 一键复制全文
                      </>
                    )}
                  </button>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {note.title}
                </div>
                <div className="text-sm text-slate-700 dark:text-zinc-300 whitespace-pre-wrap leading-relaxed bg-slate-50 dark:bg-zinc-800/50 p-3 rounded-xl">
                  {note.desc || "（暂无正文文案，点击顶部「刷新」可补拉完整详情）"}
                </div>
              </div>

              {/* Hashtags */}
              {note.xhs_tags && note.xhs_tags.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      原始话题标签
                    </h4>
                    <button
                      onClick={() =>
                        handleCopy(
                          "tags",
                          note.xhs_tags.map((t) => `#${t}`).join(" ")
                        )
                      }
                      className="text-xs text-slate-500 hover:text-xhs-500"
                    >
                      {copiedKey === "tags" ? "已复制标签" : "复制全部标签"}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {note.xhs_tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-xs px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/15 text-xhs-600 dark:text-rose-300"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Top comments */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  前排高赞评论（{note.comments?.length || 0}）
                </h4>
                {note.comments && note.comments.length > 0 ? (
                  <div className="space-y-2">
                    {note.comments.map((c) => (
                      <div
                        key={c.comment_id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/50 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between text-slate-500">
                          <span className="font-medium text-slate-700 dark:text-zinc-200">
                            {c.nickname}
                          </span>
                          <span className="flex items-center gap-1">
                            <Heart className="w-3 h-3 text-rose-400" />
                            {formatCount(c.like_count)}
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-zinc-300 leading-relaxed">
                          {c.content}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">暂无评论数据，可点击「刷新」抓取前排高赞评论。</p>
                )}
              </div>
            </div>

            {/* Right: Dissection & Topic Boards panel (3 cols) */}
            <div className="col-span-3 overflow-y-auto p-5 bg-slate-50/70 dark:bg-zinc-950/40 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  竞品拆解与归档
                </h4>
                <button
                  onClick={handleSaveDissection}
                  disabled={saving}
                  className="px-3 py-1.5 rounded-lg bg-xhs-500 hover:bg-xhs-600 text-white text-xs font-medium flex items-center gap-1 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? "保存中…" : "保存"}
                </button>
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs">
                  {error}
                </div>
              )}

              {/* Topic Boards */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  归属选题看板
                </label>
                {boards.length === 0 ? (
                  <p className="text-xs text-slate-400">尚未创建选题分组，可前往「选题看板」新建。</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {boards.map((b) => {
                      const active = selectedBoardIds.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => toggleBoard(b.id)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                            active
                              ? "text-white border-transparent"
                              : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300"
                          }`}
                          style={active ? { backgroundColor: b.color || "#ff2442" } : undefined}
                        >
                          {b.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Custom Tags */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  自定义标签（逗号分隔）
                </label>
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder="如：封面好看, 痛点开头, 准备仿写"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-xhs-500/40"
                />
              </div>

              {/* Cover breakdown + AI Vision dissection */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    封面构图与视觉拆解
                  </label>
                  <button
                    type="button"
                    onClick={handleAiAnalyzeCover}
                    disabled={analyzingCover}
                    className="px-2 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[11px] font-medium flex items-center gap-1 disabled:opacity-50"
                  >
                    {analyzingCover ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    {analyzingCover ? "看图拆解中…" : "AI 看图拆解"}
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={coverNote}
                  onChange={(e) => setCoverNote(e.target.value)}
                  placeholder="记录首图构图、配色、大字卖点为什么吸引点击…"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-xhs-500/40 resize-none"
                />
                {coverAnalysisMd && (
                  <div className="space-y-1.5 pt-1">
                    <MarkdownViewer
                      content={coverAnalysisMd}
                      exportFilename={`AI封面拆解_${note.title || note.note_id}`}
                      title={<span className="text-violet-700 dark:text-violet-300">AI 封面视觉拆解</span>}
                      onClose={() => setCoverAnalysisMd("")}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCoverNote((prev) =>
                          prev ? `${prev}\n\n${coverAnalysisMd}` : coverAnalysisMd
                        )
                      }
                      className="text-[11px] text-xhs-600 dark:text-rose-400 hover:underline font-medium"
                    >
                      + 一键填入上方「封面构图与视觉拆解」并待保存
                    </button>
                  </div>
                )}
              </div>

              {/* Hook breakdown */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  标题公式 / 开头钩子
                </label>
                <textarea
                  rows={3}
                  value={hookNote}
                  onChange={(e) => setHookNote(e.target.value)}
                  placeholder="记录标题套路、前 3 句留存钩子或结尾互动引导…"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-xhs-500/40 resize-none"
                />
              </div>

              {/* General annotation */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  综合拆解与仿写灵感
                </label>
                <textarea
                  rows={5}
                  value={annotation}
                  onChange={(e) => setAnnotation(e.target.value)}
                  placeholder="写下你的差异化改编想法、读者痛点记录…"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-xhs-500/40 resize-none"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
