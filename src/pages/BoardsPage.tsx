import React, { useEffect, useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  FolderKanban,
  FolderOpen,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { MarkdownViewer } from "../components/MarkdownViewer";
import { MasonryGrid } from "../components/MasonryGrid";
import { NoteCard } from "../components/NoteCard";
import { api } from "../lib/api";
import type { BoardSummary, NoteItem } from "../types/api";

interface BoardsPageProps {
  boards: BoardSummary[];
  onBoardsChanged: () => void;
  onSelectNote: (noteId: string) => void;
}

const COLORS = ["#ff2442", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899"];
const STATUS_LABELS: Record<string, string> = {
  planning: "选题策划中",
  drafting: "文案撰写中",
  published: "已发布归档",
};

export const BoardsPage: React.FC<BoardsPageProps> = ({
  boards,
  onBoardsChanged,
  onSelectNote,
}) => {
  const [activeBoardId, setActiveBoardId] = useState<number | null>(null);
  const [boardNotes, setBoardNotes] = useState<NoteItem[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newColor, setNewColor] = useState(COLORS[0]);
  const [error, setError] = useState("");

  // Export / AI state
  const [exportInfo, setExportInfo] = useState<{ text: string; path?: string } | null>(null);
  const [aiOutline, setAiOutline] = useState("");
  const [aiVision, setAiVision] = useState(false);
  const [aiVisionCount, setAiVisionCount] = useState(0);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => setAiVision(Boolean(s.llm_vision_enabled)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (boards.length > 0 && !boards.some((b) => b.id === activeBoardId)) {
      setActiveBoardId(boards[0].id);
    } else if (boards.length === 0) {
      setActiveBoardId(null);
      setBoardNotes([]);
    }
  }, [boards]);

  const activeBoard = boards.find((b) => b.id === activeBoardId) || null;

  useEffect(() => {
    if (!activeBoardId) return;
    setLoadingNotes(true);
    setAiOutline("");
    api
      .listNotes({ board_id: activeBoardId, page: 1, page_size: 200 })
      .then((res) => setBoardNotes(res.items))
      .finally(() => setLoadingNotes(false));
  }, [activeBoardId, boards]);

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setError("");
    try {
      const created = await api.createBoard({
        name: newName.trim(),
        description: newDesc.trim(),
        color: newColor,
      });
      setNewName("");
      setNewDesc("");
      setShowCreate(false);
      setActiveBoardId(created.id);
      onBoardsChanged();
    } catch (err: any) {
      setError(err.message || "创建失败");
    }
  };

  const handleStatusChange = async (status: string) => {
    if (!activeBoard) return;
    await api.updateBoard(activeBoard.id, { status });
    onBoardsChanged();
  };

  const handleDeleteBoard = async (boardId: number) => {
    await api.deleteBoard(boardId);
    onBoardsChanged();
  };

  const handleExportBoard = async (format: "markdown" | "excel") => {
    if (!activeBoard) return;
    setExportInfo(null);
    try {
      const res = await api.exportNotes({ format, board_id: activeBoard.id, include_comments: true });
      setExportInfo({
        text: `选题「${activeBoard.name}」已导出 ${res.count} 篇竞品`,
        path: res.path,
      });
    } catch (err: any) {
      setExportInfo({ text: err.message || "导出失败" });
    }
  };

  const handleGenerateBoardOutline = async () => {
    if (!activeBoard) return;
    setAiLoading(true);
    setError("");
    try {
      const res = await api.generateAiOutline({
        topic: `${activeBoard.name}${activeBoard.description ? `（${activeBoard.description}）` : ""}`,
        note_ids: boardNotes.map((n) => n.note_id),
        include_vision: aiVision,
      });
      setAiOutline(res.markdown);
      setAiVisionCount(res.vision_images_used || 0);
    } catch (err: any) {
      setError(err.message || "AI 生成失败，请先在设置中配置 API Key。");
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="h-full flex">
      {/* Left board list */}
      <div className="w-64 lg:w-72 shrink-0 border-r border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
          <h2 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-xhs-500" />
            待发选题分组
          </h2>
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="p-1.5 rounded-lg bg-xhs-50 text-xhs-600 dark:bg-xhs-500/15 dark:text-rose-400 hover:opacity-85"
            title="新建选题"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreateBoard} className="p-3.5 border-b border-slate-200 dark:border-zinc-800 space-y-2.5 bg-slate-50 dark:bg-zinc-950/60">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="选题名称，如：春季穿搭合集"
              className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
              autoFocus
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="切入角度或备忘（可选）"
              className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
            />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewColor(c)}
                    className={`w-4 h-4 rounded-full ${newColor === c ? "ring-2 ring-offset-1 ring-slate-400" : ""}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="px-3 py-1 rounded-lg bg-xhs-500 text-white text-xs font-medium"
              >
                创建
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {boards.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              点击右上角「+」新建你的第一个待发选题，把相关竞品笔记归集到一起拆解。
            </div>
          ) : (
            boards.map((b) => {
              const active = b.id === activeBoardId;
              return (
                <button
                  key={b.id}
                  onClick={() => setActiveBoardId(b.id)}
                  className={`w-full text-left p-3 rounded-xl transition-colors ${
                    active
                      ? "bg-xhs-50 dark:bg-xhs-500/15 border border-xhs-500/20"
                      : "hover:bg-slate-100 dark:hover:bg-zinc-800/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-medium text-xs text-slate-900 dark:text-zinc-100 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: b.color || "#ff2442" }}
                      />
                      <span className="truncate">{b.name}</span>
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-500">
                      {b.note_count || 0}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="truncate">{b.description || "暂无描述"}</span>
                    <span className="shrink-0 ml-2">{STATUS_LABELS[b.status] || b.status}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right board detail */}
      <div className="flex-1 flex flex-col min-w-0">
        {!activeBoard ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
            在左侧选择或创建一个选题看板
          </div>
        ) : (
          <>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: activeBoard.color || "#ff2442" }}
                  />
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {activeBoard.name}
                  </h2>
                  <select
                    value={activeBoard.status}
                    onChange={(e) => handleStatusChange(e.target.value)}
                    className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 border-0"
                  >
                    <option value="planning">选题策划中</option>
                    <option value="drafting">文案撰写中</option>
                    <option value="published">已发布归档</option>
                  </select>
                </div>
                {activeBoard.description && (
                  <p className="text-xs text-slate-500 mt-1">{activeBoard.description}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-300 cursor-pointer select-none px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800">
                  <input
                    type="checkbox"
                    checked={aiVision}
                    onChange={(e) => setAiVision(e.target.checked)}
                    className="accent-violet-600"
                  />
                  看图分析封面
                </label>
                <button
                  onClick={handleGenerateBoardOutline}
                  disabled={aiLoading || boardNotes.length === 0}
                  className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-40"
                >
                  {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  AI 生成创作大纲
                </button>
                <button
                  onClick={() => handleExportBoard("markdown")}
                  disabled={boardNotes.length === 0}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1 disabled:opacity-40"
                >
                  <FileText className="w-3.5 h-3.5" /> 导出 MD
                </button>
                <button
                  onClick={() => handleExportBoard("excel")}
                  disabled={boardNotes.length === 0}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1 disabled:opacity-40"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                </button>
                <button
                  onClick={() => handleDeleteBoard(activeBoard.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                  title="删除该选题分组（不会删除素材库笔记）"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs">
                  {error}
                </div>
              )}
              {exportInfo && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between">
                  <span>{exportInfo.text}</span>
                  <div className="flex items-center gap-2">
                    {exportInfo.path && window.xhsDesktop && (
                      <button
                        onClick={() => window.xhsDesktop?.openPath(exportInfo.path!)}
                        className="underline flex items-center gap-1"
                      >
                        <FolderOpen className="w-3.5 h-3.5" /> 打开文件夹
                      </button>
                    )}
                    <button onClick={() => setExportInfo(null)}>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {aiOutline && (
                <MarkdownViewer
                  content={aiOutline}
                  exportFilename={`AI创作大纲_${activeBoard.name}`}
                  title={
                    <span className="text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" /> AI 创作大纲（基于本选题 {boardNotes.length} 篇竞品）
                      {aiVisionCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-[11px]">
                          含 {aiVisionCount} 张封面视觉分析
                        </span>
                      )}
                    </span>
                  }
                  onClose={() => setAiOutline("")}
                />
              )}

              {loadingNotes ? (
                <div className="h-40 flex items-center justify-center text-xs text-slate-400">
                  加载中…
                </div>
              ) : boardNotes.length === 0 ? (
                <div className="h-56 flex flex-col items-center justify-center text-xs text-slate-400 text-center">
                  <p>该选题下还没有参考笔记</p>
                  <p className="mt-1">在「素材库」点开任意笔记，即可在右侧拆解栏勾选归入本选题。</p>
                </div>
              ) : (
                <MasonryGrid
                  items={boardNotes}
                  getKey={(n) => n.note_id}
                  minColumnWidth={220}
                  maxColumns={5}
                  renderItem={(n) => (
                    <NoteCard note={n} onClick={(item) => onSelectNote(item.note_id)} />
                  )}
                />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
