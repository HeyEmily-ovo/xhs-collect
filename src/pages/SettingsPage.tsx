import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  FolderOpen,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Save,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api } from "../lib/api";
import type { AppSettings, AuthStatus } from "../types/api";

interface SettingsPageProps {
  auth: AuthStatus | null;
  onAuthChanged: (auth: AuthStatus) => void;
  onSettingsChanged: (settings: AppSettings) => void;
  onOpenQrLogin: (forceFresh?: boolean) => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  auth,
  onAuthChanged,
  onSettingsChanged,
  onOpenQrLogin,
}) => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [manualCookie, setManualCookie] = useState("");
  const [saving, setSaving] = useState(false);
  const [cookieBusy, setCookieBusy] = useState(false);
  const [testingLlm, setTestingLlm] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api.getSettings().then(setSettings).catch(console.error);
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
      setMsg("设置已保存并生效。");
    } catch (err: any) {
      setError(err.message || "保存设置失败");
    } finally {
      setSaving(false);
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
        setMsg(`存储路径已更新并保存：${picked}`);
      } catch (err: any) {
        setError(err.message || "保存路径失败");
      }
    }
  };

  const handleSaveManualCookie = async () => {
    if (!manualCookie.trim()) return;
    setCookieBusy(true);
    setMsg("");
    setError("");
    try {
      const status = await api.setCookie(manualCookie.trim(), "manual", true);
      onAuthChanged(status);
      setManualCookie("");
      setMsg(`Cookie 验证成功，当前账号：${status.nickname || status.user_id}`);
    } catch (err: any) {
      setError(err.message || "Cookie 无效或已过期");
    } finally {
      setCookieBusy(false);
    }
  };

  const handleVerifySession = async () => {
    setCookieBusy(true);
    setMsg("");
    setError("");
    try {
      const status = await api.verifySession();
      onAuthChanged(status);
      setMsg(`登录态有效：${status.nickname || status.user_id}`);
    } catch (err: any) {
      setError(err.message || "登录态已失效，请重新扫码登录");
    } finally {
      setCookieBusy(false);
    }
  };

  const handleClearCookie = async () => {
    const status = await api.clearCookie();
    onAuthChanged(status);
    setMsg("已清空本地保存的 Cookie。");
  };

  const handleTestLlm = async () => {
    if (!settings) return;
    setTestingLlm(true);
    setMsg("");
    setError("");
    try {
      const res = await api.testLlm({
        llm_provider: settings.llm_provider,
        llm_base_url: settings.llm_base_url,
        llm_model: settings.llm_model,
        llm_api_key: settings.llm_api_key,
      });
      setMsg(`大模型连接成功！返回：${res.reply}`);
    } catch (err: any) {
      setError(err.message || "大模型测试连接失败");
    } finally {
      setTestingLlm(false);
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
    <div className="h-full overflow-y-auto p-6 max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">应用设置</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            管理小红书登录态、自定义存储路径、防风控速率、剪贴板识别与可选 AI 接口
          </p>
        </div>
        <button
          onClick={handleSaveSettings}
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-xhs-500 hover:bg-xhs-600 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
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

      {/* Section 1: XHS Account & Cookie */}
      <section className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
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
          <div className="flex gap-2">
            <input
              type="password"
              value={manualCookie}
              onChange={(e) => setManualCookie(e.target.value)}
              placeholder="从浏览器 DevTools 复制请求头中的完整 Cookie 粘贴于此…"
              className="flex-1 px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
            />
            <button
              onClick={handleSaveManualCookie}
              disabled={cookieBusy || !manualCookie.trim()}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium disabled:opacity-40"
            >
              {cookieBusy ? "校验中…" : "保存并校验"}
            </button>
          </div>
        </div>
      </section>

      {/* Section 2: Storage Directories */}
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
                className="flex-1 px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              />
              {window.xhsDesktop && (
                <>
                  <button
                    onClick={() => handlePickFolder("data_dir")}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs"
                  >
                    选择文件夹
                  </button>
                  <button
                    onClick={() => window.xhsDesktop?.openPath(settings.data_dir)}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs"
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
                className="flex-1 px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
              />
              {window.xhsDesktop && (
                <>
                  <button
                    onClick={() => handlePickFolder("media_dir")}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs"
                  >
                    选择文件夹
                  </button>
                  <button
                    onClick={() => window.xhsDesktop?.openPath(settings.media_dir)}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 text-xs"
                  >
                    打开
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Download, Clipboard & Rate Limit */}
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
            视频笔记自动下载原视频（关闭则按需点击下载）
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
            入库时抓取前排高赞评论（用于洞察用户痛点）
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
                （复制小红书链接或 App 分享口令后，右上角弹出轻提示一键入库）
              </span>
            </span>
          </label>
        </div>

        <div className="grid grid-cols-3 gap-3 pt-2">
          <div>
            <label className="block text-xs text-slate-500 mb-1">最小请求间隔（秒）</label>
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
            <label className="block text-xs text-slate-500 mb-1">高赞评论抓取条数</label>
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

      {/* Section 4: Optional BYOK LLM */}
      <section className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-500" /> AI 深度拆解配置（BYOK 可选）
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              留空不影响本地量化趋势图表；填写自己的 API Key 后解锁 AI 爆款拆解与创作大纲生成。
            </p>
          </div>
          <button
            onClick={handleTestLlm}
            disabled={testingLlm}
            className="px-3 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 text-xs font-medium"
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
                  llm_model: provider === "gemini" ? "gemini-2.5-flash" : "deepseek-chat",
                });
              }}
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"
            >
              <option value="openai_compatible">OpenAI 兼容（DeepSeek / OpenAI / Qwen 等）</option>
              <option value="gemini">Google Gemini REST API</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">模型名称</label>
            <input
              type="text"
              value={settings.llm_model}
              onChange={(e) => setSettings({ ...settings, llm_model: e.target.value })}
              placeholder="如 deepseek-chat / gpt-4o-mini / gemini-2.5-flash"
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
      </section>
    </div>
  );
};
