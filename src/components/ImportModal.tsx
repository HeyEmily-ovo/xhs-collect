import React, { useState } from "react";
import { Link2, Loader2, X } from "lucide-react";
import { api } from "../lib/api";
import type { BoardSummary } from "../types/api";

interface ImportModalProps {
  open: boolean;
  initialText?: string;
  boards: BoardSummary[];
  onClose: () => void;
  onImported: () => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  initialText = "",
  boards,
  onClose,
  onImported,
}) => {
  const [text, setText] = useState(initialText);
  const [boardId, setBoardId] = useState<string>("");
  const [fetchComments, setFetchComments] = useState(true);
  const [downloadVideo, setDownloadVideo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resultMsg, setResultMsg] = useState("");
  const [error, setError] = useState("");

  React.useEffect(() => {
    if (open && initialText) setText(initialText);
  }, [open, initialText]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setLoading(true);
    setError("");
    setResultMsg("");
    try {
      const res = await api.importUrls({
        text,
        board_id: boardId ? Number(boardId) : null,
        fetch_comments: fetchComments,
        download_video: downloadVideo,
      });
      setResultMsg(
        `共识别 ${res.total_urls} 个链接，成功入库 ${res.imported_count} 篇${
          res.failed_count > 0 ? `，失败 ${res.failed_count} 篇` : ""
        }。高清图片已在后台开始限速离线保存。`
      );
      onImported();
      if (res.failed_count === 0) {
        setText("");
      }
    } catch (err: any) {
      setError(err.message || "采集失败，请检查登录状态或链接格式。");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
            <Link2 className="w-4 h-4 text-xhs-500" />
            粘贴链接采集小红书笔记
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
              支持单条/多条小红书网页链接，或直接粘贴 App 分享口令（自动提取 `xhslink.com` 短链）
            </label>
            <textarea
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={"例如：\nhttps://www.xiaohongshu.com/explore/67...\n或直接粘贴手机复制的整段分享口令"}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-xhs-500/40"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
                直接归入选题分组（可选）
              </label>
              <select
                value={boardId}
                onChange={(e) => setBoardId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              >
                <option value="">暂不分组</option>
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col justify-end gap-1.5 text-xs text-slate-600 dark:text-zinc-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fetchComments}
                  onChange={(e) => setFetchComments(e.target.checked)}
                  className="rounded accent-xhs-500"
                />
                同时抓取前排高赞评论
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={downloadVideo}
                  onChange={(e) => setDownloadVideo(e.target.checked)}
                  className="rounded accent-xhs-500"
                />
                视频笔记同步下载原视频
              </label>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs">
              {error}
            </div>
          )}
          {resultMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs">
              {resultMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              关闭
            </button>
            <button
              type="submit"
              disabled={loading || !text.trim()}
              className="px-5 py-2 rounded-xl bg-xhs-500 hover:bg-xhs-600 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {loading ? "正在解析与采集…" : "开始采集入库"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
