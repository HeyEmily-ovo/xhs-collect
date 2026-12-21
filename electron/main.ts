import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  session,
  shell,
} from "electron";
import { ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";

const isDev = !app.isPackaged;
const XHS_URL_RE =
  /https?:\/\/(?:www\.)?(?:xiaohongshu\.com|xhslink\.com)\/[^\s"'<>，。！？、；）】》]+/gi;

let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;
let backendPort = 18421;
let backendUrl = `http://127.0.0.1:${backendPort}`;

let clipboardTimer: NodeJS.Timeout | null = null;
let lastClipboardText = "";

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, "..", "assets", "icon.ico"),
    path.join(__dirname, "..", "assets", "icon.png"),
    path.join(process.resourcesPath || "", "assets", "icon.ico"),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return undefined;
}

function findFreePort(preferred: number): Promise<number> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on("error", () => {
      const fallback = net.createServer();
      fallback.unref();
      fallback.listen(0, "127.0.0.1", () => {
        const addr = fallback.address();
        const port = typeof addr === "object" && addr ? addr.port : 18422;
        fallback.close(() => resolve(port));
      });
    });
    server.listen(preferred, "127.0.0.1", () => {
      server.close(() => resolve(preferred));
    });
  });
}

function checkHealth(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`${url}/api/health`, { timeout: 1500 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForBackend(url: string, timeoutMs = 25000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkHealth(url)) {
      return;
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`本地后端服务启动超时（${url}）`);
}

async function startBackend(): Promise<void> {
  // Reuse already running dev backend if developer started it manually
  if (isDev && (await checkHealth("http://127.0.0.1:18421"))) {
    backendPort = 18421;
    backendUrl = "http://127.0.0.1:18421";
    return;
  }

  backendPort = await findFreePort(18421);
  backendUrl = `http://127.0.0.1:${backendPort}`;

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    XHS_BACKEND_HOST: "127.0.0.1",
    XHS_BACKEND_PORT: String(backendPort),
    PYTHONIOENCODING: "utf-8",
  };

  if (app.isPackaged) {
    const sidecarExe = path.join(
      process.resourcesPath,
      "backend",
      "xhs-collect-backend.exe"
    );
    if (!fs.existsSync(sidecarExe)) {
      throw new Error(`未找到打包后的后端程序：${sidecarExe}`);
    }
    // Use Electron's bundled Node.js runtime for XHS JS signing scripts!
    env.XHS_NODE_BIN = process.execPath;
    env.XHS_NODE_ELECTRON = "1";
    backendProcess = spawn(sidecarExe, ["--host", "127.0.0.1", "--port", String(backendPort)], {
      cwd: path.dirname(sidecarExe),
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } else {
    const projectRoot = path.resolve(__dirname, "..");
    const venvPython = path.join(projectRoot, "backend", ".venv", "Scripts", "python.exe");
    const pythonBin = fs.existsSync(venvPython) ? venvPython : "python";
    const entryScript = path.join(projectRoot, "backend", "run_server.py");
    backendProcess = spawn(
      pythonBin,
      [entryScript, "--host", "127.0.0.1", "--port", String(backendPort)],
      {
        cwd: path.join(projectRoot, "backend"),
        env,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      }
    );
  }

  backendProcess.stdout?.on("data", (chunk) => {
    if (isDev) process.stdout.write(`[backend] ${chunk}`);
  });
  backendProcess.stderr?.on("data", (chunk) => {
    if (isDev) process.stderr.write(`[backend] ${chunk}`);
  });
  backendProcess.on("exit", (code) => {
    if (isDev) console.log(`[backend] exited with code ${code}`);
    backendProcess = null;
  });

  await waitForBackend(backendUrl);
}

function stopBackend(): void {
  if (!backendProcess || backendProcess.killed) return;
  const pid = backendProcess.pid;
  backendProcess = null;
  if (!pid) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true });
  } else {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // ignore
    }
  }
}

function setClipboardMonitor(enabled: boolean): boolean {
  if (clipboardTimer) {
    clearInterval(clipboardTimer);
    clipboardTimer = null;
  }
  if (!enabled) return false;

  lastClipboardText = clipboard.readText() || "";
  clipboardTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const text = clipboard.readText() || "";
    if (!text || text === lastClipboardText) return;
    lastClipboardText = text;
    const matches = text.match(XHS_URL_RE);
    if (matches && matches.length > 0) {
      const unique = Array.from(
        new Set(matches.map((u) => u.replace(/[.,;:!?)"']+$/, "")))
      );
      mainWindow.webContents.send("clipboard:xhs-detected", {
        text,
        urls: unique,
      });
    }
  }, 1200);
  return true;
}

async function readXhsCookies(
  loginSession: Electron.Session
): Promise<{ map: Map<string, string>; cookieStr: string }> {
  const allCookies = await loginSession.cookies.get({});
  const xhsCookies = allCookies.filter((c) =>
    (c.domain || "").toLowerCase().includes("xiaohongshu.com")
  );
  // Prioritize .xiaohongshu.com / edith.xiaohongshu.com over other subdomains
  const domainRank = (domain: string) => {
    const d = domain.toLowerCase();
    if (d === "edith.xiaohongshu.com") return 3;
    if (d === ".xiaohongshu.com" || d === "xiaohongshu.com") return 2;
    if (d === "www.xiaohongshu.com") return 1;
    return 0;
  };
  xhsCookies.sort((a, b) => domainRank(a.domain || "") - domainRank(b.domain || ""));

  const map = new Map<string, string>();
  for (const c of xhsCookies) {
    if (c.name && c.value) {
      map.set(c.name, c.value);
    }
  }
  const cookieStr = Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  return { map, cookieStr };
}

async function openXhsLoginWindow(forceFresh: boolean): Promise<{
  ok: boolean;
  cookie?: string;
  cancelled?: boolean;
  error?: string;
}> {
  const partition = "persist:xhs-login";
  const loginSession = session.fromPartition(partition);

  if (forceFresh) {
    await loginSession.clearStorageData({ storages: ["cookies", "localstorage"] });
  }

  // Snapshot any pre-existing web_session before login starts
  const initialCookies = await readXhsCookies(loginSession);
  let baselineWebSession = initialCookies.map.get("web_session") || "";

  return new Promise((resolve) => {
    let settled = false;
    let pollTimer: NodeJS.Timeout | null = null;
    let checking = false;

    const finish = (result: {
      ok: boolean;
      cookie?: string;
      cancelled?: boolean;
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (!loginWin.isDestroyed()) {
        loginWin.close();
      }
      resolve(result);
    };

    const loginWin = new BrowserWindow({
      width: 1060,
      height: 760,
      parent: mainWindow ?? undefined,
      modal: false,
      icon: resolveAppIconPath(),
      title: "小红书扫码登录 — 登录成功后将自动捕获 Cookie 并关闭",
      autoHideMenuBar: true,
      webPreferences: {
        partition,
        nodeIntegration: false,
        contextIsolation: true,
      },
    });

    const chromeUA =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";
    loginWin.webContents.setUserAgent(chromeUA);

    const checkCookies = async () => {
      if (settled || checking || loginWin.isDestroyed()) return;
      checking = true;
      try {
        const { map, cookieStr } = await readXhsCookies(loginSession);
        const a1 = map.get("a1") || "";
        const webSession = map.get("web_session") || "";
        const idToken = map.get("id_token") || "";

        if (a1 && webSession && webSession.length > 10) {
          // Detect authenticated state from the live Xiaohongshu Web DOM (no unsigned API fetch)
          const domLoggedIn = await loginWin.webContents
            .executeJavaScript(
              `(() => {
                try {
                  if (location.pathname.startsWith('/user/profile/')) return true;
                  const sideProfile = document.querySelector(
                    '.side-bar a[href*="/user/profile/"], nav a[href*="/user/profile/"], aside a[href*="/user/profile/"], [class*="side"] a[href*="/user/profile/"]'
                  );
                  if (sideProfile) return true;
                  const state = window.__INITIAL_STATE__;
                  if (state && state.user && (state.user.loggedIn === true || (state.user.userInfo && state.user.userInfo.userId))) {
                    return true;
                  }
                  return false;
                } catch {
                  return false;
                }
              })()`
            )
            .catch(() => false);

          // On cold start as guest, record the guest web_session as baseline instead of closing early
          if (!domLoggedIn && !idToken && !baselineWebSession) {
            baselineWebSession = webSession;
            return;
          }

          const webSessionChanged =
            Boolean(baselineWebSession) && webSession !== baselineWebSession;

          if (domLoggedIn || Boolean(idToken) || webSessionChanged) {
            finish({ ok: true, cookie: cookieStr });
          }
        }
      } catch {
        // ignore transient poll errors
      } finally {
        checking = false;
      }
    };

    pollTimer = setInterval(checkCookies, 1200);
    loginWin.webContents.on("did-finish-load", () => {
      setTimeout(checkCookies, 600);
    });
    loginWin.webContents.on("did-navigate-in-page", () => {
      setTimeout(checkCookies, 400);
    });

    loginWin.on("closed", async () => {
      if (settled) return;
      // Fallback: if the user already logged in and closed the window manually, still try capturing cookies
      try {
        const { map, cookieStr } = await readXhsCookies(loginSession);
        if (map.get("a1") && (map.get("web_session") || "").length > 10) {
          finish({ ok: true, cookie: cookieStr });
          return;
        }
      } catch {
        // ignore
      }
      finish({ ok: false, cancelled: true });
    });

    loginWin.loadURL("https://www.xiaohongshu.com/explore").catch((err) => {
      finish({ ok: false, error: String(err) });
    });
  });
}

async function createMainWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: "XHS Collect · 小红书竞品素材与趋势工作台",
    icon: resolveAppIconPath(),
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    resizable: true,
    hasShadow: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.on("maximize", () => {
    mainWindow?.webContents.send("window:maximized-change", true);
  });
  mainWindow.on("unmaximize", () => {
    mainWindow?.webContents.send("window:maximized-change", false);
  });

  if (isDev) {
    await mainWindow.loadURL("http://127.0.0.1:5173");
  } else {
    await mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle("app:get-backend-url", () => backendUrl);

  ipcMain.handle("xhs:open-login", async (_event, options: { forceFresh?: boolean }) => {
    return openXhsLoginWindow(Boolean(options?.forceFresh));
  });

  ipcMain.handle("dialog:pick-folder", async (_event, defaultPath?: string) => {
    const res = await dialog.showOpenDialog(mainWindow ?? undefined!, {
      defaultPath: defaultPath || undefined,
      properties: ["openDirectory", "createDirectory"],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle("shell:open-path", async (_event, targetPath: string) => {
    return shell.openPath(targetPath);
  });

  ipcMain.handle("shell:open-external", async (_event, url: string) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle("clipboard:write-text", (_event, text: string) => {
    clipboard.writeText(text || "");
  });

  ipcMain.handle("xhs:set-clipboard-monitor", (_event, enabled: boolean) => {
    return setClipboardMonitor(Boolean(enabled));
  });

  ipcMain.handle("window:minimize", () => {
    mainWindow?.minimize();
  });

  ipcMain.handle("window:toggle-maximize", () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });

  ipcMain.handle("window:close", () => {
    mainWindow?.close();
  });

  ipcMain.handle("window:is-maximized", () => {
    return mainWindow?.isMaximized() ?? false;
  });
}

app.whenReady().then(async () => {
  registerIpcHandlers();
  try {
    await startBackend();
  } catch (err) {
    dialog.showErrorBox("本地后端启动失败", String(err));
    app.quit();
    return;
  }
  await createMainWindow();
});

app.on("before-quit", () => {
  setClipboardMonitor(false);
  stopBackend();
});

app.on("window-all-closed", () => {
  setClipboardMonitor(false);
  stopBackend();
  if (process.platform !== "darwin") {
    app.quit();
  }
});
