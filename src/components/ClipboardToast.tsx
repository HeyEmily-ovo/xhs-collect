import React, { useState } from "react";
import { ClipboardCheck, Loader2, X } from "lucide-react";

interface ClipboardToastProps {
  urls: string[];
  onImport: () => Promise<void>;
  onDismiss: () => void;
}

export const ClipboardToast: React.FC<ClipboardToastProps> = ({
  urls,
  onImport,
  onDismiss,
}) => {
  const [importing, setImporting] = useState(false);

  if (urls.length === 0) return null;

  const handleImport = async () => {
    setImporting(true);
    try {
      await onImport();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed top-4 right-4 z-50 w-80 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 shadow-xl p-3.5 animate-in fade-in">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
          <ClipboardCheck className="w-4 h-4 text-xhs-500 shrink-0" />
          检测到剪贴板小红书链接（{urls.length} 条）
        </div>
        <button
          onClick={onDismiss}
          className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate mt-1.5">
        {urls[0]}
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <button
          onClick={onDismiss}
          className="px-2.5 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
        >
          忽略
        </button>
        <button
          onClick={handleImport}
          disabled={importing}
          className="px-3 py-1 rounded-lg text-xs font-medium bg-xhs-500 hover:bg-xhs-600 text-white flex items-center gap-1 disabled:opacity-60"
        >
          {importing && <Loader2 className="w-3 h-3 animate-spin" />}
          {importing ? "采集中…" : "一键入库"}
        </button>
      </div>
    </div>
  );
};
