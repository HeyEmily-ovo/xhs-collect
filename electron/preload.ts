import { contextBridge, ipcRenderer } from "electron";

export interface XhsElectronAPI {
  getBackendUrl: () => Promise<string>;
  openXhsLogin: (options?: { forceFresh?: boolean }) => Promise<{
    ok: boolean;
    cookie?: string;
    cancelled?: boolean;
    error?: string;
  }>;
  pickFolder: (defaultPath?: string) => Promise<string | null>;
  openPath: (targetPath: string) => Promise<string>;
  openExternal: (url: string) => Promise<void>;
  copyText: (text: string) => Promise<void>;
  setClipboardMonitor: (enabled: boolean) => Promise<boolean>;
  onClipboardDetected: (
    callback: (payload: { text: string; urls: string[] }) => void
  ) => () => void;
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;
  onWindowMaximizedChange: (callback: (maximized: boolean) => void) => () => void;
}

const api: XhsElectronAPI = {
  getBackendUrl: () => ipcRenderer.invoke("app:get-backend-url"),
  openXhsLogin: (options) => ipcRenderer.invoke("xhs:open-login", options ?? {}),
  pickFolder: (defaultPath) => ipcRenderer.invoke("dialog:pick-folder", defaultPath),
  openPath: (targetPath) => ipcRenderer.invoke("shell:open-path", targetPath),
  openExternal: (url) => ipcRenderer.invoke("shell:open-external", url),
  copyText: (text) => ipcRenderer.invoke("clipboard:write-text", text),
  setClipboardMonitor: (enabled) =>
    ipcRenderer.invoke("xhs:set-clipboard-monitor", enabled),
  onClipboardDetected: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { text: string; urls: string[] }
    ) => callback(payload);
    ipcRenderer.on("clipboard:xhs-detected", listener);
    return () => ipcRenderer.removeListener("clipboard:xhs-detected", listener);
  },
  minimizeWindow: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximizeWindow: () => ipcRenderer.invoke("window:toggle-maximize"),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  isWindowMaximized: () => ipcRenderer.invoke("window:is-maximized"),
  onWindowMaximizedChange: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) =>
      callback(maximized);
    ipcRenderer.on("window:maximized-change", listener);
    return () => ipcRenderer.removeListener("window:maximized-change", listener);
  },
};

contextBridge.exposeInMainWorld("xhsDesktop", api);
