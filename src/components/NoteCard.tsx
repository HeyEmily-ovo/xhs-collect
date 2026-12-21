import React from "react";
import {
  Bookmark,
  CheckSquare,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Play,
  Sparkles,
  Square,
} from "lucide-react";
import { getNoteCoverUrl } from "../lib/api";
import { formatCount } from "../lib/format";
import type { NoteItem } from "../types/api";

interface NoteCardProps {
  note: NoteItem;
  selected?: boolean;
  selectionMode?: boolean;
  onToggleSelect?: (noteId: string) => void;
  onClick: (note: NoteItem) => void;
}

export const NoteCard: React.FC<NoteCardProps> = ({
  note,
  selected = false,
  selectionMode = false,
  onToggleSelect,
  onClick,
}) => {
  const coverUrl = getNoteCoverUrl(note);
  const imageCount = (note.media || []).filter((m) => m.media_type === "image").length;
  const hasAnnotation = Boolean(note.annotation || note.cover_note || note.hook_note);

  return (
    <div
      onClick={() => {
        if (selectionMode && onToggleSelect) {
          onToggleSelect(note.note_id);
        } else {
          onClick(note);
        }
      }}
      className={`masonry-item group relative rounded-2xl overflow-hidden bg-white dark:bg-zinc-900 border transition-all cursor-pointer ${
        selected
          ? "border-xhs-500 ring-2 ring-xhs-500/30"
          : "border-slate-200/80 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700 hover:shadow-md"
      }`}
    >
      {/* Cover */}
      <div className="relative bg-slate-100 dark:bg-zinc-800 overflow-hidden min-h-[140px]">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={note.title}
            loading="lazy"
            className="w-full h-auto object-cover block group-hover:scale-[1.02] transition-transform duration-300"
          />
        ) : (
          <div className="h-44 flex items-center justify-center text-slate-400">
            <ImageIcon className="w-8 h-8" />
          </div>
        )}

        {/* Badges top-right */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          {note.note_type === "video" && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-black/65 text-white backdrop-blur-sm flex items-center gap-1">
              <Play className="w-3 h-3 fill-current" /> 视频
            </span>
          )}
          {note.has_live_photo && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/90 text-white backdrop-blur-sm">
              实况
            </span>
          )}
          {note.note_type !== "video" && imageCount > 1 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-black/55 text-white backdrop-blur-sm">
              {imageCount} 图
            </span>
          )}
        </div>

        {/* Selection checkbox top-left */}
        {onToggleSelect && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(note.note_id);
            }}
            className={`absolute top-2.5 left-2.5 p-1 rounded-lg transition-opacity ${
              selected || selectionMode
                ? "opacity-100 bg-white/95 dark:bg-zinc-900/95 text-xhs-500 shadow"
                : "opacity-0 group-hover:opacity-100 bg-black/45 text-white"
            }`}
          >
            {selected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
          </button>
        )}

        {/* Collect/Like ratio badge bottom-left */}
        {note.collect_like_ratio >= 0.6 && (
          <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/90 text-white shadow-sm">
            高干货 · 藏赞比 {note.collect_like_ratio}
          </span>
        )}
      </div>

      {/* Body */}
      <div className="p-3 space-y-2">
        <h3 className="text-sm font-medium text-slate-900 dark:text-zinc-100 line-clamp-2 leading-snug">
          {note.title || "无标题"}
        </h3>

        {/* Author + engagement */}
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
          <span className="truncate max-w-[110px]">{note.author_name || "未知作者"}</span>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="flex items-center gap-0.5">
              <Heart className="w-3.5 h-3.5 text-rose-500" />
              {formatCount(note.liked_count)}
            </span>
            <span className="flex items-center gap-0.5">
              <Bookmark className="w-3.5 h-3.5 text-amber-500" />
              {formatCount(note.collected_count)}
            </span>
            {note.comment_count > 0 && (
              <span className="flex items-center gap-0.5">
                <MessageCircle className="w-3.5 h-3.5" />
                {formatCount(note.comment_count)}
              </span>
            )}
          </div>
        </div>

        {/* Boards / custom tags / annotation badge */}
        {(note.boards.length > 0 || note.custom_tags.length > 0 || hasAnnotation) && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {hasAnnotation && (
              <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300 font-medium">
                <Sparkles className="w-2.5 h-2.5" /> 已拆解
              </span>
            )}
            {note.boards.slice(0, 2).map((b) => (
              <span
                key={b.id}
                className="text-[10px] px-1.5 py-0.5 rounded font-medium text-white"
                style={{ backgroundColor: b.color || "#ff2442" }}
              >
                {b.name}
              </span>
            ))}
            {note.custom_tags.slice(0, 2).map((t) => (
              <span
                key={t.id}
                className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300"
              >
                #{t.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
