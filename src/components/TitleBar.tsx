import React from "react";
import { Copy, Minus, Square, X } from "lucide-react";

interface TitleBarProps {
  maximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  maximized,
  onMinimize,
  onToggleMaximize,
  onClose,
}) => {
  return (
    <header
      onDoubleClick={onToggleMaximize}
      className="app-drag h-10 shrink-0 px-3.5 flex items-center justify-between bg-gradient-to-r from-rose-50/90 via-white to-white dark:from-zinc-900 dark:via-zinc-900 dark:to-zinc-900 border-b border-rose-100/90 dark:border-zinc-800 select-none"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src="./icon.svg"
          alt="XHS Collect"
          className="w-5 h-5 rounded-md shadow-sm shrink-0"
        />
        <span className="text-xs font-bold tracking-tight text-slate-900 dark:text-white">
          XHS Collect
        </span>
        <span className="hidden sm:inline text-xs text-slate-400 dark:text-zinc-500 truncate">
          · 小红书竞品素材与趋势工作台
        </span>
      </div>

      <div className="app-no-drag flex items-center gap-1">
        <button
          type="button"
          onClick={onMinimize}
          title="最小化"
          className="w-8 h-7 rounded-lg flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-slate-200/70 dark:hover:bg-zinc-800 transition-colors"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleMaximize}
          title={maximized ? "还原窗口" : "最大化"}
          className="w-8 h-7 rounded-lg flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-slate-200/70 dark:hover:bg-zinc-800 transition-colors"
        >
          {maximized ? (
            <Copy className="w-3 h-3 rotate-90" />
          ) : (
            <Square className="w-3 h-3" />
          )}
        </button>
        <button
          type="button"
          onClick={onClose}
          title="关闭"
          className="w-8 h-7 rounded-lg flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-xhs-500 hover:text-white transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
