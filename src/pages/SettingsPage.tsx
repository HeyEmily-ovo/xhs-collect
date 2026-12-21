import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  HardDrive,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { formatBytes } from "../lib/format";
import type {
  AppSettings,
  AuthStatus,
  ClearLocalDataPayload,
  StorageSummary,
} from "../types/api";

interface SettingsPageProps {
  auth: AuthStatus | null;
  onAuthChanged: (auth: AuthStatus) => void;
  onSettingsChanged: (settings: AppSettings) => void;
  onDataCleared: () => void;
  onOpenQrLogin: (forceFresh?: boolean) => Promise<void>;
}

const FONT_SCALE_OPTIONS: {
  id: AppSettings["font_scale"];
  label: string;
  desc: string;
  px: string;
}[] = [
  { id: "compact", label: "紧凑", desc: "信息密度更高", px: "15px" },
  { id: "normal", label: "标准（默认）", desc: "均衡清晰易读", px: "17px" },
  { id: "large", label: "大号", desc: "更轻松不费眼", px: "18.5px" },
  { id: "xlarge", label: "超大", desc: "高分屏推荐", px: "20px" },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  auth,
  onAuthChanged,
  onSettingsChanged,
  onDataCleared,
  onOpenQrLogin,
}) => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [manualCookie, setManualCookie] = useState("");
  const [saving, setSaving] = useState(false);
  const [cookieBusy, setCookieBusy] = useState(false);
  const [testingLlm, setTestingLlm] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [authFeedback, setAuthFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [llmFeedback, setLlmFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [cleanupFeedback, setCleanupFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Local data cleanup state
  const [cleanupForm, setCleanupForm] = useState<ClearLocalDataPayload>({
    clear_notes: true,
    clear_media_files: true,
    clear_boards: false,
    clear_trends: false,
    clear_sync_jobs: true,
    clear_exports: false,
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const loadStorage = async () => {
    try {
      const res = await api.getStorageSummary();
      setStorage(res);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    api.getSettings().then(setSettings).catch(console.error);
    loadStorage();
  }, []);

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    setMsg("");
    setError("");
    try {
      const updated = await api.updateSettings(settings);
      setSettings(updated);
      onSettingsChanged(updated);
      if (window.xhsDesktop) {
        await window.xhsDesktop.setClipboardMonitor(updated.clipboard_monitor_enabled);
      }
      await loadStorage();
      setMsg("设置已保存并生效。");
    } catch (err: any) {
      setError(err.message || "保存设置失败");
    } finally {
      setSaving(false);
    }
  };

  const handleFontScaleChange = async (scale: AppSettings["font_scale"]) => {
    if (!settings) return;
    const next = { ...settings, font_scale: scale };
    setSettings(next);
    onSettingsChanged(next);
    try {
      const updated = await api.updateSettings({ font_scale: scale });
      setSettings(updated);
      onSettingsChanged(updated);
    } catch (err: any) {
      setError(err.message || "字体设置保存失败");
    }
  };

  const handlePickFolder = async (field: "data_dir" | "media_dir") => {
    if (!window.xhsDesktop || !settings) return;
    const picked = await window.xhsDesktop.pickFolder(settings[field]);
    if (picked) {
      const next = { ...settings, [field]: picked };
      setSettings(next);
      setMsg("");
      setError("");
      try {
        const updated = await api.updateSettings({ [field]: picked });
        setSettings(updated);
        onSettingsChanged(updated);
        await loadStorage();
        setMsg(`存储路径已更新并保存：${picked}`);
      } catch (err: any) {
        setError(err.message || "保存路径失败");
      }
    }
  };

  const handleSaveManualCookie = async () => {
    if (!manualCookie.trim()) return;
    setCookieBusy(true);
    setAuthFeedback(null);
    try {
      const status = await api.setCookie(manualCookie.trim(), "manual", true);
      onAuthChanged(status);
      setManualCookie("");
      setAuthFeedback({
        kind: "success",
        text: `Cookie 验证成功，当前账号：${status.nickname || status.user_id}`,
      });
    } catch (err: any) {
      setAuthFeedback({
        kind: "error",
        text: err.message || "Cookie 无效或已过期",
      });
    } finally {
      setCookieBusy(false);
    }
  };

  const handleVerifySession = async () => {
    setCookieBusy(true);
    setAuthFeedback(null);
    try {
      const status = await api.verifySession();
      onAuthChanged(status);
      setAuthFeedback({
        kind: "success",
        text: `登录态有效：${status.nickname || status.user_id}`,
      });
    } catch (err: any) {
      setAuthFeedback({
        kind: "error",
        text: err.message || "登录态已失效，请重新扫码登录",
      });
    } finally {
      setCookieBusy(false);
    }
  };

  const handleClearCookie = async () => {
    const status = await api.clearCookie();
    onAuthChanged(status);
    setAuthFeedback({ kind: "success", text: "已清空本地保存的 Cookie。" });
  };

  const handleTestLlm = async () => {
    if (!settings) return;
    setTestingLlm(true);
    setLlmFeedback(null);
    try {
      const res = await api.testLlm({
        llm_provider: settings.llm_provider,
        llm_base_url: settings.llm_base_url,
        llm_model: settings.llm_model,
        llm_api_key: settings.llm_api_key,
      });
      setLlmFeedback({ kind: "success", text: `大模型连接成功！返回：${res.reply}` });
    } catch (err: any) {
      setLlmFeedback({ kind: "error", text: err.message || "大模型测试连接失败" });
    } finally {
      setTestingLlm(false);
    }
  };

  const anyCleanupSelected = Object.values(cleanupForm).some(Boolean);

  const handleExecuteCleanup = async () => {
    setClearing(true);
    setCleanupFeedback(null);
    try {
      const res = await api.clearLocalData(cleanupForm);
      setConfirmOpen(false);
      await loadStorage();
      onDataCleared();
      const parts: string[] = [];
      if (res.deleted.notes) parts.push(`笔记 ${res.deleted.notes} 篇`);
      if (res.media_files_removed) parts.push(`媒体文件 ${res.media_files_removed} 个`);
      if (res.deleted.boards) parts.push(`选题看板 ${res.deleted.boards} 个`);
      if (res.deleted.trend_snapshots) parts.push(`趋势快照 ${res.deleted.trend_snapshots} 份`);
      if (res.deleted.sync_jobs) parts.push(`同步记录 ${res.deleted.sync_jobs} 条`);
      if (res.export_files_removed) parts.push(`导出文件 ${res.export_files_removed} 个`);
      const detail = parts.length > 0 ? parts.join("、") : "所选项目";
      setCleanupFeedback({
        kind: "success",
        text: `本地数据清理完成：已清理 ${detail}，释放空间 ${formatBytes(res.freed_bytes)}。`,
      });
    } catch (err: any) {
      setCleanupFeedback({ kind: "error", text: err.message || "清理本地数据失败" });
    } finally {
      setClearing(false);
    }
  };

  if (!settings) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-slate-400">
        加载设置…
      </div>
    );
  }

  return (
    <div className="h-full w-full overflow-y-auto p-5 lg:p-7 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">应用设置</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            管理小红书登录态、字体显示、存储路径、本地数据清理、防风控速率与可选 AI 接口
          </p>
        </div>
        <button
          onClick={handleSaveSettings}
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-xhs-500 hover:bg-xhs-600 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50 shadow-sm"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          保存所有设置
        </button>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs">
          {error}
        </div>
      )}

      {/* Responsive full-width grid that scales with window size */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        {/* Section 1: XHS Account & Cookie */}
        <section className="xl:col-span-2 p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-xhs-500" /> 小红书账号登录态
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {auth?.authenticated
                  ? `当前已登录：${auth.nickname}（ID: ${auth.user_id}）`
                  : "尚未登录或 Cookie 已过期，推荐使用内嵌窗口扫码自动捕获。"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onOpenQrLogin(false)}
                className="px-3.5 py-1.5 rounded-xl bg-xhs-500 hover:bg-xhs-600 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <LogIn className="w-3.5 h-3.5" /> 扫码登录自动抓 Cookie
              </button>
              <button
                onClick={() => onOpenQrLogin(true)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs font-medium"
              >
                切换账号重登
              </button>
              {auth?.has_cookie && (
                <>
                  <button
                    onClick={handleVerifySession}
                    disabled={cookieBusy}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs font-medium"
                  >
                    校验登录态
                  </button>
                  <button
                    onClick={handleClearCookie}
                    className="px-3 py-1.5 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-xs font-medium flex items-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" /> 清除
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-2">
            <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
              手动粘贴 Cookie 兜底（需包含 `a1` 和 `web_session`）
            </label>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="password"
                value={manualCookie}
                onChange={(e) => setManualCookie(e.target.value)}
                placeholder="从浏览器 DevTools 复制请求头中的完整 Cookie 粘贴于此…"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              />
              <button
                onClick={handleSaveManualCookie}
                disabled={cookieBusy || !manualCookie.trim()}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium disabled:opacity-40 shrink-0"
              >
                {cookieBusy ? "校验中…" : "保存并校验"}
              </button>
            </div>
          </div>

          {authFeedback && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 ${
                authFeedback.kind === "success"
                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300"
              }`}
            >
              <span className="flex items-center gap-2">
                {authFeedback.kind === "success" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                {authFeedback.text}
              </span>
              <button onClick={() => setAuthFeedback(null)} className="opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>

        {/* Section 2: Font Size & Appearance */}
        <section className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-4">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Type className="w-4 h-4 text-xhs-500" /> 界面字体与显示缩放
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              切换档位后全局界面立即缩放生效并自动保存。
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {FONT_SCALE_OPTIONS.map((opt) => {
              const active = (settings.font_scale || "normal") === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleFontScaleChange(opt.id)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    active
                      ? "border-xhs-500 bg-xhs-50 dark:bg-xhs-500/15 ring-1 ring-xhs-500/30"
                      : "border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {opt.label}
                    </span>
                    <span className="text-[11px] text-slate-400">{opt.px}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 3: Storage Directories */}
        <section className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-4">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-sky-500" /> 本地数据与媒体存储路径
          </h3>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">
                数据库与导出根目录（SQLite）
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={settings.data_dir}
                  onChange={(e) => setSettings({ ...settings, data_dir: e.target.value })}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
                />
                {window.xhsDesktop && (
                  <>
                    <button
                      onClick={() => handlePickFolder("data_dir")}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs shrink-0"
                    >
                      选择文件夹
                    </button>
                    <button
                      onClick={() => window.xhsDesktop?.openPath(settings.data_dir)}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs shrink-0"
                    >
                      打开
                    </button>
                  </>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                离线高清图片 / 视频 / 实况图目录（可放到 D 盘等非系统盘）
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={settings.media_dir}
                  onChange={(e) => setSettings({ ...settings, media_dir: e.target.value })}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
                />
                {window.xhsDesktop && (
                  <>
                    <button
                      onClick={() => handlePickFolder("media_dir")}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs shrink-0"
                    >
                      选择文件夹
                    </button>
                    <button
                      onClick={() => window.xhsDesktop?.openPath(settings.media_dir)}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs shrink-0"
                    >
                      打开
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Download, Clipboard & Rate Limit */}
        <section className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-4">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" /> 采集策略、防风控与桌面快捷
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700 dark:text-zinc-300">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.auto_download_images}
                onChange={(e) => setSettings({ ...settings, auto_download_images: e.target.checked })}
                className="accent-xhs-500"
              />
              入库竞品自动后台下载高清无水印图片
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.auto_download_live_photos}
                onChange={(e) =>
                  setSettings({ ...settings, auto_download_live_photos: e.target.checked })
                }
                className="accent-xhs-500"
              />
              同步下载实况图（Live Photo）动态视频
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.auto_download_videos}
                onChange={(e) => setSettings({ ...settings, auto_download_videos: e.target.checked })}
                className="accent-xhs-500"
              />
              视频笔记自动下载原视频（关闭则按需下载）
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.fetch_comments_on_save}
                onChange={(e) =>
                  setSettings({ ...settings, fetch_comments_on_save: e.target.checked })
                }
                className="accent-xhs-500"
              />
              入库时抓取前排高赞评论（洞察用户痛点）
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer sm:col-span-2 p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/70 dark:border-zinc-800">
              <input
                type="checkbox"
                checked={settings.clipboard_monitor_enabled}
                onChange={(e) =>
                  setSettings({ ...settings, clipboard_monitor_enabled: e.target.checked })
                }
                className="accent-xhs-500"
              />
              <span>
                <strong className="font-medium">开启剪贴板小红书链接自动识别</strong>
                <span className="text-slate-500 ml-1.5">
                  （复制小红书链接或分享口令后，右上角弹出轻提示一键入库）
                </span>
              </span>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-xs text-slate-500 mb-1">最小间隔（秒）</label>
              <input
                type="number"
                step="0.1"
                min={0.5}
                max={15}
                value={settings.rate_limit_min_sec}
                onChange={(e) =>
                  setSettings({ ...settings, rate_limit_min_sec: Number(e.target.value) })
                }
                className="w-full px-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">最大随机间隔（秒）</label>
              <input
                type="number"
                step="0.1"
                min={1.0}
                max={30}
                value={settings.rate_limit_max_sec}
                onChange={(e) =>
                  setSettings({ ...settings, rate_limit_max_sec: Number(e.target.value) })
                }
                className="w-full px-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">高赞评论条数</label>
              <input
                type="number"
                min={0}
                max={50}
                value={settings.comment_limit}
                onChange={(e) => setSettings({ ...settings, comment_limit: Number(e.target.value) })}
                className="w-full px-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              />
            </div>
          </div>
        </section>

        {/* Section 5: Optional BYOK LLM */}
        <section className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-500" /> AI 深度拆解配置（BYOK 可选）
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                留空不影响本地量化图表；填写自己的 API Key 后解锁 AI 拆解与大纲生成。
              </p>
            </div>
            <button
              onClick={handleTestLlm}
              disabled={testingLlm}
              className="px-3 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 text-xs font-medium shrink-0"
            >
              {testingLlm ? "测试中…" : "测试连接"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">接口类型</label>
              <select
                value={settings.llm_provider}
                onChange={(e) => {
                  const provider = e.target.value as AppSettings["llm_provider"];
                  setSettings({
                    ...settings,
                    llm_provider: provider,
                    llm_base_url:
                      provider === "gemini"
                        ? "https://generativelanguage.googleapis.com/v1beta"
                        : "https://api.deepseek.com/v1",
                    llm_model: provider === "gemini" ? "gemini-3.5-flash-lite" : "deepseek-chat",
                  });
                }}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              >
                <option value="openai_compatible">OpenAI 兼容（DeepSeek / OpenAI / Qwen）</option>
                <option value="gemini">Google Gemini REST API</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">模型名称</label>
              <input
                type="text"
                value={settings.llm_model}
                onChange={(e) => setSettings({ ...settings, llm_model: e.target.value })}
                placeholder="如 deepseek-chat / gpt-4o-mini"
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Base URL</label>
              <input
                type="text"
                value={settings.llm_base_url}
                onChange={(e) => setSettings({ ...settings, llm_base_url: e.target.value })}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">API Key（仅保存在本机）</label>
              <input
                type="password"
                value={settings.llm_api_key}
                onChange={(e) => setSettings({ ...settings, llm_api_key: e.target.value })}
                placeholder="sk-..."
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-violet-50/60 dark:bg-violet-500/10 border border-violet-200/70 dark:border-violet-500/20 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={Boolean(settings.llm_vision_enabled)}
              onChange={async (e) => {
                const enabled = e.target.checked;
                const next = { ...settings, llm_vision_enabled: enabled };
                setSettings(next);
                try {
                  const updated = await api.updateSettings({ llm_vision_enabled: enabled });
                  setSettings(updated);
                  onSettingsChanged(updated);
                } catch {
                  // keep local state until save
                }
              }}
              className="accent-violet-600 mt-0.5"
            />
            <span className="leading-relaxed">
              <strong className="font-semibold text-violet-900 dark:text-violet-200">
                默认开启 AI 看图拆解封面构图与配色（多模态）
              </strong>
              <span className="block text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                开启后，趋势拆解与创作大纲将附带爆款封面实图，分析构图、配色色值与大字排版。需选用视觉模型（如 gemini-3.5-flash-lite / gpt-4o / qwen-vl-max），纯文本模型（如 deepseek-chat）请保持关闭。
              </span>
            </span>
          </label>

          {llmFeedback && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 ${
                llmFeedback.kind === "success"
                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300"
              }`}
            >
              <span className="flex items-center gap-2">
                {llmFeedback.kind === "success" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                {llmFeedback.text}
              </span>
              <button onClick={() => setLlmFeedback(null)} className="opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>

        {/* Section 6: Local Data Storage & Cleanup */}
        <section className="xl:col-span-2 p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-rose-200/70 dark:border-rose-500/25 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2 text-rose-600 dark:text-rose-400">
                <HardDrive className="w-4 h-4" /> 本地数据统计与清理
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                按需清理素材库记录、离线媒体缓存、趋势快照或导出文件（不会清除你的小红书登录 Cookie 与偏好设置）。
              </p>
            </div>
            <button
              onClick={loadStorage}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" /> 刷新统计
            </button>
          </div>

          {storage && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {[
                { label: "素材库笔记", value: `${storage.counts.notes} 篇` },
                { label: "离线媒体文件", value: `${storage.media_files} 个 · ${formatBytes(storage.media_bytes)}` },
                { label: "选题看板", value: `${storage.counts.boards} 个` },
                { label: "趋势快照", value: `${storage.counts.trend_snapshots} 份` },
                { label: "导出目录占用", value: `${storage.export_files} 个 · ${formatBytes(storage.export_bytes)}` },
                { label: "本地总占用", value: formatBytes(storage.total_bytes) },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/70 dark:border-zinc-800"
                >
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400">{stat.label}</div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white mt-1 truncate">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs text-slate-700 dark:text-zinc-300">
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950/50 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanupForm.clear_notes}
                onChange={(e) => setCleanupForm({ ...cleanupForm, clear_notes: e.target.checked })}
                className="accent-xhs-500"
              />
              清空素材库笔记、评论与自定义标签
            </label>
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950/50 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanupForm.clear_media_files}
                onChange={(e) =>
                  setCleanupForm({ ...cleanupForm, clear_media_files: e.target.checked })
                }
                className="accent-xhs-500"
              />
              删除本地离线图片 / 视频 / 实况图文件
            </label>
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950/50 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanupForm.clear_boards}
                onChange={(e) => setCleanupForm({ ...cleanupForm, clear_boards: e.target.checked })}
                className="accent-xhs-500"
              />
              清空所有选题看板分组
            </label>
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950/50 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanupForm.clear_trends}
                onChange={(e) => setCleanupForm({ ...cleanupForm, clear_trends: e.target.checked })}
                className="accent-xhs-500"
              />
              清空全部热门趋势快照
            </label>
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950/50 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanupForm.clear_sync_jobs}
                onChange={(e) =>
                  setCleanupForm({ ...cleanupForm, clear_sync_jobs: e.target.checked })
                }
                className="accent-xhs-500"
              />
              清空同步任务历史记录
            </label>
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-950/50 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanupForm.clear_exports}
                onChange={(e) => setCleanupForm({ ...cleanupForm, clear_exports: e.target.checked })}
                className="accent-xhs-500"
              />
              清空导出目录（Markdown / Excel）
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                setCleanupForm({
                  clear_notes: true,
                  clear_media_files: true,
                  clear_boards: true,
                  clear_trends: true,
                  clear_sync_jobs: true,
                  clear_exports: true,
                })
              }
              className="text-xs text-slate-500 hover:text-xhs-500 underline"
            >
              一键全选全部本地数据
            </button>

            <button
              type="button"
              disabled={!anyCleanupSelected}
              onClick={() => setConfirmOpen(true)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              清理所选本地数据
            </button>
          </div>

          {cleanupFeedback && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 ${
                cleanupFeedback.kind === "success"
                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300"
              }`}
            >
              <span className="flex items-center gap-2">
                {cleanupFeedback.kind === "success" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                {cleanupFeedback.text}
              </span>
              <button
                onClick={() => setCleanupFeedback(null)}
                className="opacity-70 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !clearing && setConfirmOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400 font-semibold text-sm">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                确认清理本地数据？
              </div>
              <button
                onClick={() => !clearing && setConfirmOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
              此操作将永久删除勾选的本地数据库记录或离线文件，且无法撤销（不会影响你的小红书线上账号数据，也不会删除登录 Cookie 与路径配置）。
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={clearing}
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                取消
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={handleExecuteCleanup}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
              >
                {clearing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {clearing ? "清理中…" : "确认永久清理"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
