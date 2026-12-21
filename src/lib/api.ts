import type {
  AppSettings,
  AuthStatus,
  BoardSummary,
  ClearLocalDataPayload,
  CustomTag,
  LibraryStats,
  MediaDownloadStatus,
  NoteItem,
  NoteMedia,
  StorageSummary,
  SyncJob,
  TrendSnapshot,
} from "../types/api";

let baseUrl = "http://127.0.0.1:18421";

export async function initApiBaseUrl(): Promise<string> {
  if (window.xhsDesktop) {
    baseUrl = await window.xhsDesktop.getBackendUrl();
  }
  return baseUrl;
}

export function getApiBaseUrl(): string {
  return baseUrl;
}

export function getProxyImageUrl(url: string): string {
  if (!url) return "";
  if (url.startsWith("http://127.0.0.1") || url.startsWith("data:")) return url;
  return `${baseUrl}/api/media/proxy?url=${encodeURIComponent(url)}`;
}

export function getLocalMediaUrl(media: NoteMedia): string {
  if (media.status === "downloaded" && media.local_path) {
    return `${baseUrl}/api/media/file/${media.id}`;
  }
  if (media.media_type === "image") {
    return getProxyImageUrl(media.remote_url || media.fallback_url);
  }
  return media.remote_url;
}

export function getNoteCoverUrl(note: NoteItem): string {
  const firstImg = (note.media || []).find((m) => m.media_type === "image");
  if (firstImg && firstImg.status === "downloaded" && firstImg.local_path) {
    return `${baseUrl}/api/media/file/${firstImg.id}`;
  }
  const remote = firstImg?.remote_url || note.cover_url;
  return getProxyImageUrl(remote);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let detail = `请求失败 (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) detail = String(data.detail);
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export const api = {
  // Auth
  getAuthStatus: () => request<AuthStatus>("/api/auth/status"),
  setCookie: (cookie: string, source: "qr_window" | "manual", validateRemote = true) =>
    request<AuthStatus>("/api/auth/cookie", {
      method: "POST",
      body: JSON.stringify({ cookie, source, validate_remote: validateRemote }),
    }),
  verifySession: () => request<AuthStatus>("/api/auth/verify", { method: "POST" }),
  clearAlert: () => request<AuthStatus>("/api/auth/clear-alert", { method: "POST" }),
  clearCookie: () => request<AuthStatus>("/api/auth/cookie", { method: "DELETE" }),

  // Notes & Library
  listNotes: (params: {
    search?: string;
    source?: string;
    note_type?: string;
    board_id?: number | null;
    tag_id?: number | null;
    sort?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.source && params.source !== "all") qs.set("source", params.source);
    if (params.note_type && params.note_type !== "all") qs.set("note_type", params.note_type);
    if (params.board_id) qs.set("board_id", String(params.board_id));
    if (params.tag_id) qs.set("tag_id", String(params.tag_id));
    if (params.sort) qs.set("sort", params.sort);
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    return request<{ items: NoteItem[]; total: number; page: number; page_size: number }>(
      `/api/notes?${qs.toString()}`
    );
  },
  getLibraryStats: () => request<LibraryStats>("/api/notes/stats"),
  listCustomTags: () => request<{ tags: CustomTag[] }>("/api/notes/tags"),
  getNote: (noteId: string) => request<NoteItem>(`/api/notes/${noteId}`),
  updateNoteAnnotations: (
    noteId: string,
    body: {
      annotation?: string;
      cover_note?: string;
      hook_note?: string;
      custom_tags?: string[];
      board_ids?: number[];
    }
  ) =>
    request<NoteItem>(`/api/notes/${noteId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  refreshNote: (noteId: string) =>
    request<NoteItem>(`/api/notes/${noteId}/refresh`, { method: "POST" }),
  deleteNote: (noteId: string) =>
    request<{ deleted: boolean }>(`/api/notes/${noteId}`, { method: "DELETE" }),
  importUrls: (body: {
    text: string;
    board_id?: number | null;
    fetch_comments?: boolean;
    download_video?: boolean;
  }) =>
    request<{
      total_urls: number;
      imported_count: number;
      failed_count: number;
      imported: NoteItem[];
      failed: { url: string; error: string }[];
    }>("/api/notes/import-urls", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  exportNotes: (body: {
    format: "markdown" | "excel" | "csv";
    note_ids?: string[];
    board_id?: number | null;
    include_comments?: boolean;
    output_dir?: string;
  }) =>
    request<{ format: string; path: string; count: number }>("/api/notes/export", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  exportMarkdownDoc: (body: { filename: string; content: string; output_dir?: string }) =>
    request<{ format: string; filename: string; path: string; dir: string }>(
      "/api/notes/export-markdown-doc",
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    ),
  generateAiOutline: (body: {
    topic: string;
    note_ids: string[];
    extra_instructions?: string;
    include_vision?: boolean;
  }) =>
    request<{ markdown: string; topic: string; ref_count: number; vision_images_used?: number }>(
      "/api/notes/ai-outline",
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    ),
  aiAnalyzeNoteCover: (noteId: string) =>
    request<{ markdown: string; vision_images_used: number; model: string; provider: string }>(
      `/api/notes/${noteId}/ai-cover-analyze`,
      { method: "POST" }
    ),

  // Topic Boards
  listBoards: () => request<{ boards: BoardSummary[] }>("/api/boards"),
  createBoard: (body: { name: string; description?: string; color?: string; status?: string }) =>
    request<BoardSummary>("/api/boards", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateBoard: (
    boardId: number,
    body: { name?: string; description?: string; color?: string; status?: string }
  ) =>
    request<BoardSummary>(`/api/boards/${boardId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteBoard: (boardId: number) =>
    request<{ deleted: boolean }>(`/api/boards/${boardId}`, { method: "DELETE" }),
  addNoteToBoard: (boardId: number, noteId: string) =>
    request<{ ok: boolean }>(`/api/boards/${boardId}/notes`, {
      method: "POST",
      body: JSON.stringify({ note_id: noteId }),
    }),
  removeNoteFromBoard: (boardId: number, noteId: string) =>
    request<{ ok: boolean }>(`/api/boards/${boardId}/notes/${noteId}`, { method: "DELETE" }),

  // Sync & Media Queue
  listSyncJobs: () => request<{ jobs: SyncJob[] }>("/api/sync/jobs"),
  startLikesSync: (body: {
    incremental?: boolean;
    max_pages?: number;
    fetch_detail?: boolean;
    auto_download_media?: boolean;
    cursor_checkpoint?: string;
  }) =>
    request<SyncJob>("/api/sync/likes", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  startCollectionsSync: (body: {
    incremental?: boolean;
    max_pages?: number;
    fetch_detail?: boolean;
    auto_download_media?: boolean;
    cursor_checkpoint?: string;
  }) =>
    request<SyncJob>("/api/sync/collections", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  startCreatorSync: (body: {
    profile_url: string;
    max_notes?: number;
    fetch_detail?: boolean;
    auto_download_media?: boolean;
    board_id?: number | null;
  }) =>
    request<SyncJob>("/api/sync/creator", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  cancelSyncJob: (jobId: string) =>
    request<SyncJob>(`/api/sync/jobs/${jobId}/cancel`, { method: "POST" }),
  getMediaStatus: () => request<MediaDownloadStatus>("/api/sync/media-status"),
  triggerMediaDownload: (body: {
    note_id?: string | null;
    include_images?: boolean;
    include_videos?: boolean;
    include_live_photos?: boolean;
  }) =>
    request<MediaDownloadStatus>("/api/sync/media-download", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  stopMediaDownload: () =>
    request<MediaDownloadStatus>("/api/sync/media-stop", { method: "POST" }),

  // Trends
  listTrendSnapshots: (keyword = "") =>
    request<{ snapshots: TrendSnapshot[] }>(
      `/api/trends/snapshots${keyword ? `?keyword=${encodeURIComponent(keyword)}` : ""}`
    ),
  searchTrend: (body: {
    keyword: string;
    limit?: number;
    sort_type?: string;
    note_type?: number;
  }) =>
    request<TrendSnapshot>("/api/trends/search", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getTrendSnapshot: (id: number) => request<TrendSnapshot>(`/api/trends/snapshots/${id}`),
  compareSnapshots: (currentId: number, previousId: number) =>
    request<{
      current_snapshot_id: number;
      previous_snapshot_id: number;
      new_entries_count: number;
      retained_count: number;
      metrics: Record<string, { current: number; previous: number; diff: number; pct: number | null }>;
      rising_words: { word: string; current: number; previous: number; delta: number }[];
    }>(`/api/trends/compare?current_id=${currentId}&previous_id=${previousId}`),
  saveTrendItem: (body: {
    note_id: string;
    note_url?: string;
    xsec_token?: string;
    xsec_source?: string;
    board_id?: number | null;
  }) =>
    request<NoteItem>("/api/trends/save-item", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  aiAnalyzeTrend: (snapshotId: number, customFocus = "", includeVision?: boolean) =>
    request<{ markdown: string; model: string; provider: string; vision_images_used?: number }>(
      "/api/trends/ai-analyze",
      {
        method: "POST",
        body: JSON.stringify({
          snapshot_id: snapshotId,
          custom_focus: customFocus,
          ...(includeVision !== undefined ? { include_vision: includeVision } : {}),
        }),
      }
    ),
  deleteTrendSnapshot: (id: number) =>
    request<{ deleted: boolean }>(`/api/trends/snapshots/${id}`, { method: "DELETE" }),

  // Settings & Local Storage
  getSettings: () => request<AppSettings>("/api/settings"),
  updateSettings: (patch: Partial<AppSettings>) =>
    request<AppSettings>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  getStorageSummary: () => request<StorageSummary>("/api/settings/storage-summary"),
  clearLocalData: (body: ClearLocalDataPayload) =>
    request<{
      ok: boolean;
      deleted: Record<string, number>;
      media_files_removed: number;
      export_files_removed: number;
      freed_bytes: number;
    }>("/api/settings/clear-data", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  testLlm: (overrides: Partial<AppSettings>) =>
    request<{ ok: boolean; reply: string }>("/api/settings/test-llm", {
      method: "POST",
      body: JSON.stringify(overrides),
    }),
};
