import React, { useEffect, useState } from "react";
import { ClipboardToast } from "./components/ClipboardToast";
import { ImportModal } from "./components/ImportModal";
import { NoteDetailModal } from "./components/NoteDetailModal";
import { RiskControlBanner } from "./components/RiskControlBanner";
import { NavTab, Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { api, initApiBaseUrl } from "./lib/api";
import { BoardsPage } from "./pages/BoardsPage";
import { LibraryPage } from "./pages/LibraryPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SyncPage } from "./pages/SyncPage";
import { TrendsPage } from "./pages/TrendsPage";
import type { AppSettings, AuthStatus, BoardSummary } from "./types/api";

const FONT_SCALE_PX: Record<AppSettings["font_scale"], string> = {
  compact: "15px",
  normal: "17px",
  large: "18.5px",
  xlarge: "20px",
};

function applyFontScale(scale?: string) {
  const key = (scale || "normal") as AppSettings["font_scale"];
  document.documentElement.style.fontSize = FONT_SCALE_PX[key] || "17px";
}

export const App: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>("library");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [totalNotes, setTotalNotes] = useState(0);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importInitialText, setImportInitialText] = useState("");
  const [clipboardUrls, setClipboardUrls] = useState<string[]>([]);
  const [clipboardText, setClipboardText] = useState("");
  const [globalNotice, setGlobalNotice] = useState("");

  const bumpRefresh = () => setRefreshSignal((v) => v + 1);

  const refreshBoardsAndStats = async () => {
    const [bRes, sRes] = await Promise.all([api.listBoards(), api.getLibraryStats()]);
    setBoards(bRes.boards);
    setTotalNotes(sRes.total_notes);
  };

  useEffect(() => {
    let cleanupClipboard: (() => void) | undefined;
    let cleanupMaximized: (() => void) | undefined;

    (async () => {
      await initApiBaseUrl();
      if (window.xhsDesktop) {
        setMaximized(await window.xhsDesktop.isWindowMaximized());
        cleanupMaximized = window.xhsDesktop.onWindowMaximizedChange(setMaximized);
      }

      try {
        const [authRes, settingsRes, boardsRes, statsRes] = await Promise.all([
          api.getAuthStatus(),
          api.getSettings(),
          api.listBoards(),
          api.getLibraryStats(),
        ]);
        setAuth(authRes);
        setBoards(boardsRes.boards);
        setTotalNotes(statsRes.total_notes);

        const initialTheme = settingsRes.theme === "dark" ? "dark" : "light";
        setTheme(initialTheme);
        document.documentElement.classList.toggle("dark", initialTheme === "dark");
        applyFontScale(settingsRes.font_scale);

        if (window.xhsDesktop) {
          await window.xhsDesktop.setClipboardMonitor(settingsRes.clipboard_monitor_enabled);
          cleanupClipboard = window.xhsDesktop.onClipboardDetected((payload) => {
            setClipboardText(payload.text);
            setClipboardUrls(payload.urls);
          });
        }
      } catch (err) {
        console.error("Bootstrap error:", err);
      } finally {
        setReady(true);
      }
    })();

    return () => {
      cleanupClipboard?.();
      cleanupMaximized?.();
    };
  }, []);

  const handleToggleTheme = async () => {
    const next: "light" | "dark" = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      await api.updateSettings({ theme: next });
    } catch {
      // ignore
    }
  };

  const handleOpenQrLogin = async (forceFresh = false) => {
    if (!window.xhsDesktop) {
      setActiveTab("settings");
      setGlobalNotice("浏览器预览模式不支持内嵌扫码窗口，请在设置页手动粘贴 Cookie 或通过桌面端打开。");
      return;
    }
    const res = await window.xhsDesktop.openXhsLogin({ forceFresh });
    if (res.ok && res.cookie) {
      setGlobalNotice("已捕获小红书 Cookie，正在校验账号登录态…");
      try {
        const status = await api.setCookie(res.cookie, "qr_window", true);
        setAuth(status);
        setGlobalNotice(`小红书登录成功：${status.nickname || status.user_id}`);
        setTimeout(() => setGlobalNotice(""), 4000);
      } catch (err: any) {
        setGlobalNotice(`捕获 Cookie 后校验失败：${err.message || "请点击切换账号重登"}`);
      }
    } else if (res.error) {
      setGlobalNotice(`打开登录窗口失败：${res.error}`);
    }
  };

  const handleClipboardImport = async () => {
    try {
      await api.importUrls({ text: clipboardText || clipboardUrls.join("\n") });
      setClipboardUrls([]);
      setClipboardText("");
      bumpRefresh();
      await refreshBoardsAndStats();
      setGlobalNotice("剪贴板链接已成功采集入库！");
      setTimeout(() => setGlobalNotice(""), 3000);
    } catch (err: any) {
      setImportInitialText(clipboardText || clipboardUrls.join("\n"));
      setClipboardUrls([]);
      setImportOpen(true);
      setGlobalNotice(err.message || "");
    }
  };

  const handleSettingsChanged = (updated: AppSettings) => {
    if (updated.theme === "dark" || updated.theme === "light") {
      setTheme(updated.theme);
      document.documentElement.classList.toggle("dark", updated.theme === "dark");
    }
    if (updated.font_scale) {
      applyFontScale(updated.font_scale);
    }
    bumpRefresh();
  };

  const shellClass = maximized
    ? "h-screen w-screen flex flex-col overflow-hidden bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
    : "h-screen w-screen p-1 bg-transparent flex flex-col";

  const frameClass = maximized
    ? "flex-1 min-h-0 flex flex-col overflow-hidden bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100"
    : "flex-1 min-h-0 flex flex-col overflow-hidden rounded-[18px] border border-rose-200/90 dark:border-zinc-700/80 shadow-2xl bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100";

  return (
    <div className={shellClass}>
      <div className={frameClass}>
        <TitleBar
          maximized={maximized}
          onMinimize={() => window.xhsDesktop?.minimizeWindow()}
          onToggleMaximize={async () => {
            if (window.xhsDesktop) {
              setMaximized(await window.xhsDesktop.toggleMaximizeWindow());
            }
          }}
          onClose={() => window.xhsDesktop?.closeWindow()}
        />

        {!ready ? (
          <div className="flex-1 flex items-center justify-center text-slate-500 text-sm">
            正在连接本地 XHS Collect 引擎…
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <Sidebar
              activeTab={activeTab}
              onTabChange={setActiveTab}
              auth={auth}
              theme={theme}
              onToggleTheme={handleToggleTheme}
              onOpenImport={() => {
                setImportInitialText("");
                setImportOpen(true);
              }}
              onOpenQrLogin={() => handleOpenQrLogin(false)}
              totalNotes={totalNotes}
            />

            <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
              <RiskControlBanner
                alert={auth?.alert}
                onRelogin={() => handleOpenQrLogin(true)}
                onDismiss={async () => {
                  const fresh = await api.clearAlert();
                  setAuth(fresh);
                }}
              />

              {globalNotice && (
                <div className="px-5 py-2 bg-slate-900 dark:bg-zinc-800 text-white text-xs flex items-center justify-between">
                  <span>{globalNotice}</span>
                  <button
                    onClick={() => setGlobalNotice("")}
                    className="text-slate-300 hover:text-white"
                  >
                    关闭
                  </button>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-hidden">
                {activeTab === "library" && (
                  <LibraryPage
                    boards={boards}
                    refreshSignal={refreshSignal}
                    onSelectNote={(id) => setSelectedNoteId(id)}
                    onOpenImport={() => {
                      setImportInitialText("");
                      setImportOpen(true);
                    }}
                    onNavigateSync={() => setActiveTab("sync")}
                    onTotalChange={setTotalNotes}
                  />
                )}
                {activeTab === "boards" && (
                  <BoardsPage
                    boards={boards}
                    onBoardsChanged={refreshBoardsAndStats}
                    onSelectNote={(id) => setSelectedNoteId(id)}
                  />
                )}
                {activeTab === "trends" && (
                  <TrendsPage
                    boards={boards}
                    onSavedToLibrary={() => {
                      bumpRefresh();
                      refreshBoardsAndStats();
                    }}
                  />
                )}
                {activeTab === "sync" && (
                  <SyncPage
                    boards={boards}
                    onDataSynced={() => {
                      bumpRefresh();
                      refreshBoardsAndStats();
                    }}
                  />
                )}
                {activeTab === "settings" && (
                  <SettingsPage
                    auth={auth}
                    onAuthChanged={setAuth}
                    onSettingsChanged={handleSettingsChanged}
                    onDataCleared={() => {
                      bumpRefresh();
                      refreshBoardsAndStats();
                    }}
                    onOpenQrLogin={handleOpenQrLogin}
                  />
                )}
              </div>
            </main>
          </div>
        )}
      </div>

      <NoteDetailModal
        noteId={selectedNoteId}
        boards={boards}
        onClose={() => setSelectedNoteId(null)}
        onUpdated={() => {
          bumpRefresh();
          refreshBoardsAndStats();
        }}
        onDeleted={() => {
          bumpRefresh();
          refreshBoardsAndStats();
        }}
      />

      <ImportModal
        open={importOpen}
        initialText={importInitialText}
        boards={boards}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          bumpRefresh();
          refreshBoardsAndStats();
        }}
      />

      <ClipboardToast
        urls={clipboardUrls}
        onImport={handleClipboardImport}
        onDismiss={() => {
          setClipboardUrls([]);
          setClipboardText("");
        }}
      />
    </div>
  );
};
