import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Code2, Copy, Download, Eye, FolderOpen, Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { copyToClipboard } from "../lib/format";

interface MarkdownViewerProps {
  content: string;
  exportFilename: string;
  title?: React.ReactNode;
  onClose?: () => void;
  className?: string;
}

export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({
  content,
  exportFilename,
  title,
  onClose,
  className = "",
}) => {
  const [mode, setMode] = useState<"rendered" | "source">("rendered");
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportedPath, setExportedPath] = useState("");
  const [exportErr, setExportErr] = useState("");

  const handleCopy = async () => {
    await copyToClipboard(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExportMd = async () => {
    setExporting(true);
    setExportErr("");
    try {
      const res = await api.exportMarkdownDoc({
        filename: exportFilename || "ai_report",
        content,
      });
      setExportedPath(res.path);
    } catch (err: any) {
      setExportErr(err.message || "导出失败");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className={`rounded-xl bg-white/95 dark:bg-zinc-950/80 border border-slate-200 dark:border-zinc-800 overflow-hidden ${className}`}
    >
      {/* Top toolbar with right-aligned Render / Source switch + Export MD + Copy */}
      <div className="px-3.5 py-2 border-b border-slate-200/80 dark:border-zinc-800 bg-slate-50/90 dark:bg-zinc-900/70 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-medium text-slate-600 dark:text-zinc-300 flex items-center gap-1.5 min-w-0">
          {title || <span>Markdown 报告</span>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
          {/* Render / Source Segmented Toggle */}
          <div className="inline-flex rounded-lg bg-slate-200/75 dark:bg-zinc-800 p-0.5 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setMode("rendered")}
              className={`px-2 py-1 rounded-md flex items-center gap-1 transition-colors ${
                mode === "rendered"
                  ? "bg-white dark:bg-zinc-700 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-500 dark:text-zinc-400 hover:text-slate-700"
              }`}
            >
              <Eye className="w-3 h-3" /> 渲染
            </button>
            <button
              type="button"
              onClick={() => setMode("source")}
              className={`px-2 py-1 rounded-md flex items-center gap-1 transition-colors ${
                mode === "source"
                  ? "bg-white dark:bg-zinc-700 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-500 dark:text-zinc-400 hover:text-slate-700"
              }`}
            >
              <Code2 className="w-3 h-3" /> 源码
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-[11px] font-medium flex items-center gap-1 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-500" /> 已复制
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" /> 复制
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportMd}
            disabled={exporting}
            className="px-2.5 py-1 rounded-lg bg-xhs-50 hover:bg-xhs-500 text-xhs-600 hover:text-white dark:bg-xhs-500/15 dark:text-rose-300 dark:hover:bg-xhs-500 dark:hover:text-white text-[11px] font-medium flex items-center gap-1 transition-colors disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Download className="w-3 h-3" />
            )}
            导出 MD
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-1.5 py-1 rounded-lg text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200"
            >
              收起
            </button>
          )}
        </div>
      </div>

      {exportedPath && (
        <div className="px-3.5 py-2 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between gap-2 border-b border-emerald-200/70 dark:border-emerald-500/20">
          <span className="truncate">已导出至：{exportedPath}</span>
          {window.xhsDesktop && (
            <button
              type="button"
              onClick={() => window.xhsDesktop?.openPath(exportedPath)}
              className="shrink-0 font-medium underline flex items-center gap-1"
            >
              <FolderOpen className="w-3.5 h-3.5" /> 打开文件
            </button>
          )}
        </div>
      )}

      {exportErr && (
        <div className="px-3.5 py-2 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs border-b border-rose-200/70">
          {exportErr}
        </div>
      )}

      {/* Body */}
      <div className="p-4 sm:p-5 overflow-x-auto">
        {mode === "source" ? (
          <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words text-slate-800 dark:text-zinc-200">
            {content}
          </pre>
        ) : (
          <div className="text-sm leading-relaxed text-slate-800 dark:text-zinc-200 space-y-3">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children }) => (
                  <h1 className="text-lg font-bold text-slate-900 dark:text-white pb-1.5 border-b border-slate-200 dark:border-zinc-800 mt-2 mb-3">
                    {children}
                  </h1>
                ),
                h2: ({ children }) => (
                  <h2 className="text-base font-bold text-slate-900 dark:text-white mt-5 mb-2 flex items-center gap-2">
                    <span className="w-1 h-4 rounded-full bg-xhs-500 inline-block shrink-0" />
                    <span>{children}</span>
                  </h2>
                ),
                h3: ({ children }) => (
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mt-3.5 mb-1.5">
                    {children}
                  </h3>
                ),
                p: ({ children }) => <p className="leading-relaxed my-2">{children}</p>,
                ul: ({ children }) => (
                  <ul className="list-disc pl-5 space-y-1.5 my-2">{children}</ul>
                ),
                ol: ({ children }) => (
                  <ol className="list-decimal pl-5 space-y-1.5 my-2">{children}</ol>
                ),
                li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                blockquote: ({ children }) => (
                  <blockquote className="border-l-4 border-xhs-500/60 bg-rose-50/60 dark:bg-rose-500/10 px-3.5 py-2 rounded-r-xl text-slate-700 dark:text-zinc-300 my-3">
                    {children}
                  </blockquote>
                ),
                hr: () => <hr className="my-4 border-slate-200 dark:border-zinc-800" />,
                strong: ({ children }) => (
                  <strong className="font-semibold text-slate-950 dark:text-white">
                    {children}
                  </strong>
                ),
                code: ({ children, className: codeClass }) => {
                  const isBlock = Boolean(codeClass);
                  if (isBlock) {
                    return (
                      <code className="block p-3 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto my-2">
                        {children}
                      </code>
                    );
                  }
                  return (
                    <code className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-zinc-800 text-xhs-600 dark:text-rose-300 font-mono text-xs">
                      {children}
                    </code>
                  );
                },
                table: ({ children }) => (
                  <div className="overflow-x-auto my-3 rounded-xl border border-slate-200 dark:border-zinc-800">
                    <table className="w-full text-xs border-collapse text-left">
                      {children}
                    </table>
                  </div>
                ),
                thead: ({ children }) => (
                  <thead className="bg-slate-100/90 dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-200">
                    {children}
                  </thead>
                ),
                th: ({ children }) => (
                  <th className="px-3 py-2 font-semibold border-b border-slate-200 dark:border-zinc-700">
                    {children}
                  </th>
                ),
                td: ({ children }) => (
                  <td className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800/80 align-top">
                    {children}
                  </td>
                ),
              }}
            >
              {content}
            </ReactMarkdown>
          </div>
        )}
      </div>
    </div>
  );
};
