import React, { useEffect, useState } from "react";
import {
  Bookmark,
  Download,
  FolderOpen,
  Heart,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  UserSearch,
} from "lucide-react";
import { api } from "../lib/api";
import { formatBytes, formatDateTime } from "../lib/format";
import type { BoardSummary, MediaDownloadStatus, SyncJob } from "../types/api";

interface SyncPageProps {
  boards: BoardSummary[];
  onDataSynced: () => void;
}

const JOB_LABELS: Record<string, string> = {
  likes: "红心点赞同步",
  collections: "我的收藏同步",
  creator: "博主主页抓取",
};

export const SyncPage: React.FC<SyncPageProps> = ({ boards, onDataSynced }) => {
  const [jobs, setJobs] = useState<SyncJob[]>([]);
  const [mediaStatus, setMediaStatus] = useState<MediaDownloadStatus | null>(null);
  const [incremental, setIncremental] = useState(true);
  const [maxPages, setMaxPages] = useState(5);
  const [fetchDetail, setFetchDetail] = useState(true);

  const [creatorUrl, setCreatorUrl] = useState("");
  const [creatorMax, setCreatorMax] = useState(20);
  const [creatorBoardId, setCreatorBoardId] = useState("");
  const [starting, setStarting] = useState("");
  const [error, setError] = useState("");

  const loadAll = async () => {
    const [jRes, mRes] = await Promise.all([api.listSyncJobs(), api.getMediaStatus()]);
    setJobs(jRes.jobs);
    setMediaStatus(mRes);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const hasActive =
    jobs.some((j) => j.status === "running") || Boolean(mediaStatus?.running);

  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(async () => {
      await loadAll();
      onDataSynced();
    }, 2500);
    return () => clearInterval(timer);
  }, [hasActive]);

  const handleStartSync = async (type: "likes" | "collections", cursor = "") => {
    setStarting(type);
    setError("");
    try {
      const fn = type === "likes" ? api.startLikesSync : api.startCollectionsSync;
      await fn({
        incremental: cursor ? false : incremental,
        max_pages: maxPages,
        fetch_detail: fetchDetail,
        cursor_checkpoint: cursor,
      });
      await loadAll();
    } catch (err: any) {
      setError(err.message || "启动同步失败");
    } finally {
      setStarting("");
    }
  };

  const handleStartCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatorUrl.trim()) return;
    setStarting("creator");
    setError("");
    try {
      await api.startCreatorSync({
        profile_url: creatorUrl.trim(),
        max_notes: creatorMax,
        fetch_detail: fetchDetail,
        board_id: creatorBoardId ? Number(creatorBoardId) : null,
      });
      setCreatorUrl("");
      await loadAll();
    } catch (err: any) {
      setError(err.message || "启动博主抓取失败");
    } finally {
      setStarting("");
    }
  };

  const handleMediaTrigger = async (includeVideos: boolean) => {
    const res = await api.triggerMediaDownload({
      include_images: true,
      include_live_photos: true,
      include_videos: includeVideos,
    });
    setMediaStatus(res);
  };

  const statusBadge = (status: SyncJob["status"]) => {
    const styles: Record<string, string> = {
      running: "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300",
      completed: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
      paused_risk: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
      failed: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300",
      cancelled: "bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400",
    };
    const labels: Record<string, string> = {
      running: "采集中",
      completed: "已完成",
      paused_risk: "风控已暂停",
      failed: "失败",
      cancelled: "已取消",
    };
    return (
      <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${styles[status] || ""}`}>
        {labels[status] || status}
      </span>
    );
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">同步中心与离线下载队列</h2>
        <p className="text-xs text-slate-500 mt-1">
          采用保守随机间隔限速（可在设置中调整），检测到风控或验证码时自动记录断点并暂停。
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs">
          {error}
        </div>
      )}

      {/* Sync Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Likes & Collections */}
        <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">个人点赞与收藏同步</h3>
            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-zinc-300">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={incremental}
                  onChange={(e) => setIncremental(e.target.checked)}
                  className="accent-xhs-500"
                />
                增量同步（遇已入库自动停止）
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fetchDetail}
                  onChange={(e) => setFetchDetail(e.target.checked)}
                  className="accent-xhs-500"
                />
                同步拉取正文与高赞评论
              </label>
              <select
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value))}
                className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-xs"
              >
                <option value={2}>最多 2 页 (~60篇)</option>
                <option value={5}>最多 5 页 (~150篇)</option>
                <option value={10}>最多 10 页 (~300篇)</option>
                <option value={25}>最多 25 页 (~750篇)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() => handleStartSync("likes")}
              disabled={starting !== ""}
              className="p-4 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/50 dark:bg-rose-500/10 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-left transition-colors flex items-center justify-between"
            >
              <div>
                <div className="text-sm font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                  <Heart className="w-4 h-4 fill-current" /> 同步我的点赞（红心）
                </div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                  获取已点红心的全部或新增竞品笔记
                </div>
              </div>
              {starting === "likes" ? (
                <Loader2 className="w-4 h-4 animate-spin text-rose-500" />
              ) : (
                <Play className="w-4 h-4 text-rose-500" />
              )}
            </button>

            <button
              onClick={() => handleStartSync("collections")}
              disabled={starting !== ""}
              className="p-4 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/10 hover:bg-amber-50 dark:hover:bg-amber-500/15 text-left transition-colors flex items-center justify-between"
            >
              <div>
                <div className="text-sm font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <Bookmark className="w-4 h-4 fill-current" /> 同步我的收藏
                </div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                  同步收藏夹内的精选对标素材
                </div>
              </div>
              {starting === "collections" ? (
                <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
              ) : (
                <Play className="w-4 h-4 text-amber-500" />
              )}
            </button>
          </div>
        </div>

        {/* Creator Profile Scrape */}
        <form
          onSubmit={handleStartCreator}
          className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-3"
        >
          <h3 className="text-sm font-semibold flex items-center gap-1.5">
            <UserSearch className="w-4 h-4 text-indigo-500" /> 抓取对标博主主页
          </h3>
          <input
            type="text"
            value={creatorUrl}
            onChange={(e) => setCreatorUrl(e.target.value)}
            placeholder="粘贴博主主页链接 (xiaohongshu.com/user/profile/...)"
            className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={creatorMax}
              onChange={(e) => setCreatorMax(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-xl text-xs bg-slate-100 dark:bg-zinc-800"
            >
              <option value={15}>近期 15 篇</option>
              <option value={30}>近期 30 篇</option>
              <option value={60}>近期 60 篇</option>
            </select>
            <select
              value={creatorBoardId}
              onChange={(e) => setCreatorBoardId(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl text-xs bg-slate-100 dark:bg-zinc-800"
            >
              <option value="">不归入选题</option>
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={starting === "creator" || !creatorUrl.trim()}
            className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50"
          >
            {starting === "creator" ? "启动中…" : "开始抓取博主笔记"}
          </button>
        </form>
      </div>

      {/* Media Download Queue */}
      {mediaStatus && (
        <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Download className="w-4 h-4 text-emerald-500" />
                本地离线媒体下载队列
                {mediaStatus.running && (
                  <span className="text-xs text-emerald-600 flex items-center gap-1 font-normal">
                    <Loader2 className="w-3 h-3 animate-spin" /> 下载中…
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                已离线 {mediaStatus.downloaded_total} / {mediaStatus.total_media} 个文件 · 待下载{" "}
                {mediaStatus.pending_total} 个 · 已占用 {formatBytes(mediaStatus.total_media_bytes)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {mediaStatus.running ? (
                <button
                  onClick={() => api.stopMediaDownload().then(setMediaStatus)}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-medium flex items-center gap-1"
                >
                  <Pause className="w-3.5 h-3.5" /> 暂停队列
                </button>
              ) : (
                <>
                  <button
                    onClick={() => handleMediaTrigger(false)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                  >
                    下载全部图文/实况
                  </button>
                  <button
                    onClick={() => handleMediaTrigger(true)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-medium"
                  >
                    连同原视频全部下载
                  </button>
                </>
              )}
              {window.xhsDesktop && (
                <button
                  onClick={() => window.xhsDesktop?.openPath(mediaStatus.media_dir)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs font-medium flex items-center gap-1"
                >
                  <FolderOpen className="w-3.5 h-3.5" /> 打开媒体目录
                </button>
              )}
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{
                width:
                  mediaStatus.total_media > 0
                    ? `${Math.round((mediaStatus.downloaded_total / mediaStatus.total_media) * 100)}%`
                    : "0%",
              }}
            />
          </div>
        </div>
      )}

      {/* Sync Jobs History */}
      <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">最近同步任务记录</h3>
          <button
            onClick={loadAll}
            className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-zinc-200 flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 刷新
          </button>
        </div>

        {jobs.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">暂无同步任务记录</p>
        ) : (
          <div className="space-y-2">
            {jobs.map((j) => (
              <div
                key={j.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/70 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                      {JOB_LABELS[j.job_type] || j.job_type}
                    </span>
                    {statusBadge(j.status)}
                    <span className="text-[11px] text-slate-400">
                      {formatDateTime(j.created_at)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-zinc-400">
                    已处理 {j.processed_count} · 新增 {j.added_count} · 跳过/更新 {j.skipped_count}
                    {j.message ? ` — ${j.message}` : ""}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {j.status === "running" && (
                    <button
                      onClick={() => api.cancelSyncJob(j.id).then(loadAll)}
                      className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-zinc-800 text-xs flex items-center gap-1"
                    >
                      <Square className="w-3 h-3" /> 停止
                    </button>
                  )}
                  {j.status === "paused_risk" &&
                    (j.job_type === "likes" || j.job_type === "collections") && (
                      <button
                        onClick={() =>
                          handleStartSync(j.job_type as "likes" | "collections", j.cursor_checkpoint)
                        }
                        className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-medium flex items-center gap-1"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" /> 从断点继续
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
