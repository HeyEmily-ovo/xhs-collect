import React from "react";
import {
  BookmarkCheck,
  FolderKanban,
  LayoutGrid,
  LogIn,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  TrendingUp,
} from "lucide-react";
import type { AuthStatus } from "../types/api";

export type NavTab = "library" | "boards" | "trends" | "sync" | "settings";

interface SidebarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  auth: AuthStatus | null;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenImport: () => void;
  onOpenQrLogin: () => void;
  totalNotes: number;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "library", label: "素材库", icon: LayoutGrid },
  { id: "boards", label: "选题看板", icon: FolderKanban },
  { id: "trends", label: "热门趋势", icon: TrendingUp },
  { id: "sync", label: "同步中心", icon: RefreshCw },
  { id: "settings", label: "设置", icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  auth,
  theme,
  onToggleTheme,
  onOpenImport,
  onOpenQrLogin,
  totalNotes,
}) => {
  return (
    <aside className="w-60 shrink-0 border-r border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col justify-between select-none">
      <div>
        {/* Brand */}
        <div className="px-5 pt-5 pb-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-xhs-500 to-rose-600 flex items-center justify-center text-white shadow-sm">
            <BookmarkCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-base tracking-tight text-slate-900 dark:text-white leading-tight">
              XHS Collect
            </div>
            <div className="text-[11px] text-slate-500 dark:text-zinc-400">
              竞品素材与趋势工作台
            </div>
          </div>
        </div>

        {/* Quick Import CTA */}
        <div className="px-4 pb-4">
          <button
            onClick={onOpenImport}
            className="w-full py-2.5 px-3 rounded-xl bg-xhs-500 hover:bg-xhs-600 text-white text-sm font-medium flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            粘贴链接快速采集
          </button>
        </div>

        {/* Navigation */}
        <nav className="px-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? "bg-xhs-50 text-xhs-600 dark:bg-xhs-500/15 dark:text-rose-400"
                    : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800/70"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.id === "library" && totalNotes > 0 && (
                  <span className="text-xs px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400">
                    {totalNotes}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Account + Theme */}
      <div className="p-3 border-t border-slate-200 dark:border-zinc-800 space-y-2">
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  auth?.authenticated
                    ? "bg-emerald-500"
                    : auth?.has_cookie
                    ? "bg-amber-500"
                    : "bg-slate-400"
                }`}
              />
              <span className="text-xs font-medium truncate text-slate-800 dark:text-zinc-200">
                {auth?.authenticated
                  ? auth.nickname || "已登录小红书"
                  : auth?.has_cookie
                  ? "登录态需验证"
                  : "未登录小红书"}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 dark:text-zinc-500 truncate mt-0.5">
              {auth?.authenticated ? `小红书号: ${auth.red_id || auth.user_id}` : "点击扫码自动获取 Cookie"}
            </div>
          </div>
          <button
            onClick={onOpenQrLogin}
            title={auth?.authenticated ? "重新扫码登录" : "扫码登录小红书"}
            className="p-1.5 rounded-lg text-slate-500 hover:text-xhs-500 hover:bg-white dark:hover:bg-zinc-700 transition-colors shrink-0"
          >
            <LogIn className="w-4 h-4" />
          </button>
        </div>

        <button
          onClick={onToggleTheme}
          className="w-full px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-between transition-colors"
        >
          <span>{theme === "dark" ? "深色模式" : "浅色模式"}</span>
          {theme === "dark" ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </aside>
  );
};
