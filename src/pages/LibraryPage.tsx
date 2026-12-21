import React, { useEffect, useState } from "react";
import {
  CheckSquare,
  Download,
  FileSpreadsheet,
  FileText,
  FolderInput,
  FolderOpen,
  Link2,
  ListChecks,
  Loader2,
  Search,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { MarkdownViewer } from "../components/MarkdownViewer";
import { MasonryGrid } from "../components/MasonryGrid";
import { NoteCard } from "../components/NoteCard";
import { api } from "../lib/api";
import type { BoardSummary, CustomTag, NoteItem } from "../types/api";

interface LibraryPageProps {
  boards: BoardSummary[];
  refreshSignal: number;
  onSelectNote: (noteId: string) => void;
  onOpenImport: () => void;
  onNavigateSync: () => void;
  onTotalChange: (total: number) => void;
}

const SOURCE_FILTERS = [
  { id: "all", label: "全部素材" },
  { id: "liked", label: "红心点赞" },
  { id: "collected", label: "我的收藏" },
  { id: "manual", label: "链接导入" },
  { id: "creator", label: "博主主页" },
  { id: "search", label: "趋势收录" },
];

export const LibraryPage: React.FC<LibraryPageProps> = ({
  boards,
  refreshSignal,
  onSelectNote,
  onOpenImport,
  onNavigateSync,
  onTotalChange,
}) => {
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [tags, setTags] = useState<CustomTag[]>([]);

  const [search, setSearch] = useState("");
  const [source, setSource] = useState("all");
  const [noteType, setNoteType] = useState("all");
  const [tagId, setTagId] = useState<string>("");
  const [sort, setSort] = useState("created_desc");

  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchBoardId, setBatchBoardId] = useState("");
  const [batchAssigning, setBatchAssigning] = useState(false);

  const [exportMsg, setExportMsg] = useState<{ text: string; path?: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  // AI outline modal
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [outlineTopic, setOutlineTopic] = useState("");
  const [outlineExtra, setOutlineExtra] = useState("");
  const [outlineVision, setOutlineVision] = useState(false);
  const [outlineVisionCount, setOutlineVisionCount] = useState(0);
  const [outlineLoading, setOutlineLoading] = useState(false);
  const [outlineResult, setOutlineResult] = useState("");
  const [outlineError, setOutlineError] = useState("");

  useEffect(() => {
    api
      .getSettings()
      .then((s) => setOutlineVision(Boolean(s.llm_vision_enabled)))
      .catch(() => {});
  }, []);

  const loadNotes = async () => {
    setLoading(true);
    try {
      const [res, tagRes] = await Promise.all([
        api.listNotes({
          search,
          source,
          note_type: noteType,
          tag_id: tagId ? Number(tagId) : null,
          sort,
          page: 1,
          page_size: 200,
        }),
        api.listCustomTags(),
      ]);
      setNotes(res.items);
      setTotal(res.total);
      setTags(tagRes.tags);
      if (source === "all" && !search && noteType === "all" && !tagId) {
        onTotalChange(res.total);
      }
      // Keep only selections still present in current view
      const validSet = new Set(res.items.map((n) => n.note_id));
      setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(loadNotes, 150);
    return () => clearTimeout(timer);
  }, [search, source, noteType, tagId, sort, refreshSignal]);

  const inSelectionMode = multiSelectMode || selectedIds.length > 0;
  const allSelected = notes.length > 0 && selectedIds.length === notes.length;

  const toggleSelect = (noteId: string) => {
    setSelectedIds((prev) => {
      const exists = prev.includes(noteId);
      const next = exists ? prev.filter((x) => x !== noteId) : [...prev, noteId];
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setMultiSelectMode(true);
      setSelectedIds(notes.map((n) => n.note_id));
    }
  };

  const handleInvertSelection = () => {
    setMultiSelectMode(true);
    const current = new Set(selectedIds);
    setSelectedIds(notes.filter((n) => !current.has(n.note_id)).map((n) => n.note_id));
  };

  const handleExitMultiSelect = () => {
    setMultiSelectMode(false);
    setSelectedIds([]);
  };

  const handleBatchAssignBoard = async () => {
    if (!batchBoardId || selectedIds.length === 0) return;
    setBatchAssigning(true);
    try {
      const bid = Number(batchBoardId);
      await Promise.all(selectedIds.map((nid) => api.addNoteToBoard(bid, nid)));
      const boardName = boards.find((b) => b.id === bid)?.name || "选题看板";
      setExportMsg({ text: `已将 ${selectedIds.length} 篇笔记归入「${boardName}」` });
      setBatchBoardId("");
      await loadNotes();
    } catch (err: any) {
      setExportMsg({ text: err.message || "批量归入选题失败" });
    } finally {
      setBatchAssigning(false);
    }
  };

  const handleExport = async (format: "markdown" | "excel") => {
    setExporting(true);
    setExportMsg(null);
    try {
      const res = await api.exportNotes({
        format,
        note_ids: selectedIds.length > 0 ? selectedIds : undefined,
        include_comments: true,
      });
      setExportMsg({
        text: `已导出 ${res.count} 篇笔记（${format === "markdown" ? "Markdown 图文包" : "Excel 表格"}）`,
        path: res.path,
      });
    } catch (err: any) {
      setExportMsg({ text: err.message || "导出失败" });
    } finally {
      setExporting(false);
    }
  };

  const handleGenerateOutline = async () => {
    if (!outlineTopic.trim()) return;
    setOutlineLoading(true);
    setOutlineError("");
    try {
      const res = await api.generateAiOutline({
        topic: outlineTopic.trim(),
        note_ids: selectedIds,
        extra_instructions: outlineExtra.trim(),
        include_vision: outlineVision,
      });
      setOutlineResult(res.markdown);
      setOutlineVisionCount(res.vision_images_used || 0);
    } catch (err: any) {
      setOutlineError(err.message || "生成失败，请检查设置中的大模型 API Key。");
    } finally {
      setOutlineLoading(false);
    }
  };

  return (
    <div className="h-full flex flex-col">
      {/* Header & Filter bar */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索标题、正文、作者、话题或个人批注…"
              className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-slate-100/80 dark:bg-zinc-800/80 border border-transparent focus:border-xhs-500/40 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={noteType}
              onChange={(e) => setNoteType(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-0 focus:outline-none"
            >
              <option value="all">全部形式</option>
              <option value="normal">仅图文</option>
              <option value="video">仅视频</option>
              <option value="live_photo">含实况图</option>
            </select>

            {tags.length > 0 && (
              <select
                value={tagId}
                onChange={(e) => setTagId(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-0 focus:outline-none"
              >
                <option value="">全部自定义标签</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    #{t.name} ({t.note_count})
                  </option>
                ))}
              </select>
            )}

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-0 focus:outline-none"
            >
              <option value="created_desc">最新入库</option>
              <option value="publish_desc">最新发布</option>
              <option value="liked_desc">最多点赞</option>
              <option value="collected_desc">最多收藏</option>
              <option value="ratio_desc">最高藏赞比（干货）</option>
            </select>

            {/* Explicit Multi-Select & Select-All controls */}
            <button
              type="button"
              disabled={notes.length === 0}
              onClick={() => {
                if (inSelectionMode) {
                  handleExitMultiSelect();
                } else {
                  setMultiSelectMode(true);
                }
              }}
              className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-40 ${
                inSelectionMode
                  ? "bg-xhs-500 text-white shadow-sm"
                  : "bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200"
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              {inSelectionMode ? "退出多选" : "多选"}
            </button>

            <button
              type="button"
              disabled={notes.length === 0}
              onClick={handleToggleSelectAll}
              className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 flex items-center gap-1.5 disabled:opacity-40"
            >
              {allSelected ? (
                <>
                  <CheckSquare className="w-3.5 h-3.5 text-xhs-500" /> 取消全选
                </>
              ) : (
                <>
                  <Square className="w-3.5 h-3.5" /> 一键全选
                </>
              )}
            </button>

            <button
              onClick={() => handleExport("markdown")}
              disabled={exporting || total === 0}
              className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 flex items-center gap-1.5 disabled:opacity-40"
              title="导出带本地高清图的 Markdown 文件夹"
            >
              <FileText className="w-3.5 h-3.5" />
              导出 MD {selectedIds.length > 0 ? `(${selectedIds.length})` : ""}
            </button>
            <button
              onClick={() => handleExport("excel")}
              disabled={exporting || total === 0}
              className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 flex items-center gap-1.5 disabled:opacity-40"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              导出 Excel
            </button>
          </div>
        </div>

        {/* Source filter pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {SOURCE_FILTERS.map((sf) => (
              <button
                key={sf.id}
                onClick={() => setSource(sf.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  source === sf.id
                    ? "bg-xhs-500 text-white"
                    : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700"
                }`}
              >
                {sf.label}
              </button>
            ))}
            <span className="text-xs text-slate-400 ml-2">共 {total} 篇</span>
          </div>
        </div>

        {/* Multi-select batch action bar */}
        {inSelectionMode && (
          <div className="px-3.5 py-2.5 rounded-xl bg-rose-50/80 dark:bg-xhs-500/10 border border-rose-200/80 dark:border-xhs-500/30 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xhs-600 dark:text-rose-300 font-semibold flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4" />
                已选 {selectedIds.length} / {notes.length} 篇
              </span>
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="px-2 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 hover:border-xhs-500/50"
              >
                {allSelected ? "取消全选" : "全选当前"}
              </button>
              <button
                type="button"
                onClick={handleInvertSelection}
                className="px-2 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 hover:border-xhs-500/50"
              >
                反选
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {boards.length > 0 && selectedIds.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={batchBoardId}
                    onChange={(e) => setBatchBoardId(e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs"
                  >
                    <option value="">批量归入选题…</option>
                    {boards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!batchBoardId || batchAssigning}
                    onClick={handleBatchAssignBoard}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-medium flex items-center gap-1 disabled:opacity-40"
                  >
                    <FolderInput className="w-3.5 h-3.5" /> 归入
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => {
                  setOutlineOpen(true);
                  setOutlineResult("");
                  setOutlineError("");
                }}
                className="px-3 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-medium flex items-center gap-1 disabled:opacity-40"
              >
                <Sparkles className="w-3.5 h-3.5" /> AI 基于选中竞品生成大纲
              </button>

              <button
                type="button"
                onClick={handleExitMultiSelect}
                className="px-2 py-1 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-zinc-200"
              >
                完成
              </button>
            </div>
          </div>
        )}

        {exportMsg && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between">
            <span>{exportMsg.text}</span>
            <div className="flex items-center gap-2">
              {exportMsg.path && window.xhsDesktop && (
                <button
                  onClick={() => window.xhsDesktop?.openPath(exportMsg.path!)}
                  className="font-medium underline flex items-center gap-1"
                >
                  <FolderOpen className="w-3.5 h-3.5" /> 打开导出位置
                </button>
              )}
              <button onClick={() => setExportMsg(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Masonry Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {loading ? (
          <div className="h-64 flex items-center justify-center text-slate-400 text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> 加载素材库…
          </div>
        ) : notes.length === 0 ? (
          <div className="h-80 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-400">
              <Download className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-800 dark:text-zinc-100">
                竞品素材库还是空的
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-sm">
                你可以直接粘贴小红书分享链接，或前往「同步中心」一键同步你已点红心和收藏夹里的灵感笔记。
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={onOpenImport}
                className="px-4 py-2 rounded-xl bg-xhs-500 hover:bg-xhs-600 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" /> 粘贴链接采集
              </button>
              <button
                onClick={onNavigateSync}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs font-medium"
              >
                同步点赞与收藏
              </button>
            </div>
          </div>
        ) : (
          <MasonryGrid
            items={notes}
            getKey={(n) => n.note_id}
            minColumnWidth={225}
            maxColumns={6}
            renderItem={(note) => (
              <NoteCard
                note={note}
                selected={selectedIds.includes(note.note_id)}
                selectionMode={inSelectionMode}
                onToggleSelect={toggleSelect}
                onClick={(n) => onSelectNote(n.note_id)}
              />
            )}
          />
        )}
      </div>

      {/* AI Outline Modal with Rendered / Source Markdown Viewer & Export MD */}
      {outlineOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setOutlineOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="font-semibold text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-500" />
                AI 竞品参考创作大纲（参考 {selectedIds.length} 篇竞品）
              </div>
              <button onClick={() => setOutlineOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div className="space-y-2">
                <input
                  type="text"
                  value={outlineTopic}
                  onChange={(e) => setOutlineTopic(e.target.value)}
                  placeholder="输入你准备发布的选题方向，如：秋季显白平价口红实测"
                  className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
                />
                <input
                  type="text"
                  value={outlineExtra}
                  onChange={(e) => setOutlineExtra(e.target.value)}
                  placeholder="可选补充要求：如目标受众为学生党、走干货测评图文风…"
                  className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={outlineVision}
                      onChange={(e) => setOutlineVision(e.target.checked)}
                      className="accent-violet-600"
                    />
                    看图拆解竞品封面构图与配色（最多 6 张，需多模态模型）
                  </label>
                  <button
                    onClick={handleGenerateOutline}
                    disabled={outlineLoading || !outlineTopic.trim()}
                    className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {outlineLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {outlineLoading ? "大模型拆解生成中…" : "生成原创创作大纲"}
                  </button>
                </div>
              </div>
              {outlineError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs">
                  {outlineError}
                </div>
              )}
              {outlineResult && (
                <MarkdownViewer
                  content={outlineResult}
                  exportFilename={`AI创作大纲_${outlineTopic.trim() || "未命名"}`}
                  title={
                    <span className="flex items-center gap-2">
                      <span>「{outlineTopic.trim() || "选题"}」原创创作大纲</span>
                      {outlineVisionCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-[11px]">
                          含 {outlineVisionCount} 张封面视觉分析
                        </span>
                      )}
                    </span>
                  }
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
