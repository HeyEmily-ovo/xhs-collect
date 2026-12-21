import React, { useEffect, useState } from "react";
import {
  FolderKanban,
  LayoutGrid,
  LogIn,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  TrendingUp,
  User,
} from "lucide-react";
import { getProxyImageUrl } from "../lib/api";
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
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [auth?.avatar]);

  const avatarSrc = auth?.avatar ? getProxyImageUrl(auth.avatar) : "";

  return (
    <aside className="w-60 shrink-0 border-r border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col justify-between select-none">
      <div>
        {/* Quick Import CTA */}
        <div className="px-4 pt-4 pb-3">
          <button
            onClick={onOpenImport}
            className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-xhs-500 to-rose-500 hover:from-xhs-600 hover:to-rose-600 text-white text-sm font-medium flex items-center justify-center gap-2 shadow-sm shadow-rose-500/20 transition-all"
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

      {/* Bottom Account (with User Avatar) + Theme */}
      <div className="p-3 border-t border-slate-200 dark:border-zinc-800 space-y-2">
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              {auth?.authenticated && avatarSrc && !avatarError ? (
                <img
                  src={avatarSrc}
                  alt={auth.nickname || "用户头像"}
                  onError={() => setAvatarError(true)}
                  className="w-9 h-9 rounded-full object-cover ring-2 ring-xhs-500/25 bg-slate-200 dark:bg-zinc-700"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-rose-100 to-rose-200 dark:from-zinc-700 dark:to-zinc-800 text-xhs-600 dark:text-rose-300 flex items-center justify-center font-semibold text-xs ring-1 ring-rose-200 dark:ring-zinc-700">
                  {auth?.authenticated && auth.nickname ? (
                    auth.nickname.slice(0, 1)
                  ) : (
                    <User className="w-4 h-4" />
                  )}
                </div>
              )}
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-zinc-900 ${
                  auth?.authenticated
                    ? "bg-emerald-500"
                    : auth?.has_cookie
                    ? "bg-amber-500"
                    : "bg-slate-400"
                }`}
              />
            </div>

            <div className="min-w-0">
              <div className="text-xs font-semibold truncate text-slate-900 dark:text-zinc-100">
                {auth?.authenticated
                  ? auth.nickname || "已登录小红书"
                  : auth?.has_cookie
                  ? "登录态需验证"
                  : "未登录小红书"}
              </div>
              <div className="text-[11px] text-slate-400 dark:text-zinc-500 truncate mt-0.5">
                {auth?.authenticated
                  ? auth.red_id
                    ? `小红书号 ${auth.red_id}`
                    : `ID ${auth.user_id.slice(0, 10)}`
                  : "点击扫码自动获取"}
              </div>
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
          {theme === "dark" ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>
      </div>
    </aside>
  );
};
