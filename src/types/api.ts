export interface XhsDesktopBridge {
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

declare global {
  interface Window {
    xhsDesktop?: XhsDesktopBridge;
  }
}

export interface AlertState {
  kind: "none" | "auth_expired" | "risk_control";
  message: string;
  updated_at: number;
}

export interface AuthStatus {
  authenticated: boolean;
  has_cookie: boolean;
  source: string;
  user_id: string;
  nickname: string;
  red_id: string;
  avatar: string;
  updated_at: number;
  alert: AlertState;
}

export interface NoteMedia {
  id: number;
  note_id: string;
  media_type: "image" | "video" | "live_photo";
  order_index: number;
  remote_url: string;
  fallback_url: string;
  local_path: string;
  status: "pending" | "downloading" | "downloaded" | "failed";
  file_size: number;
  width: number;
  height: number;
  error_msg: string;
}

export interface NoteComment {
  comment_id: string;
  note_id: string;
  user_id: string;
  nickname: string;
  avatar: string;
  content: string;
  like_count: number;
  sub_comment_count: number;
  ip_location: string;
  create_time: number;
  pictures: string[];
}

export interface CustomTag {
  id: number;
  name: string;
  color: string;
  note_count?: number;
}

export interface BoardSummary {
  id: number;
  name: string;
  description?: string;
  color: string;
  status: string;
  note_count?: number;
  created_at?: number;
  updated_at?: number;
}

export interface NoteItem {
  note_id: string;
  note_url: string;
  xsec_token: string;
  xsec_source: string;
  note_type: "normal" | "video";
  has_live_photo: boolean;
  title: string;
  desc: string;
  author_id: string;
  author_name: string;
  author_avatar: string;
  author_fans: number;
  liked_count: number;
  collected_count: number;
  comment_count: number;
  share_count: number;
  collect_like_ratio: number;
  cover_url: string;
  video_url: string;
  xhs_tags: string[];
  publish_time: number;
  ip_location: string;
  source_type: string;
  source_ref: string;
  is_liked: boolean;
  is_collected: boolean;
  in_library: boolean;
  detail_fetched: boolean;
  annotation: string;
  cover_note: string;
  hook_note: string;
  created_at: number;
  updated_at: number;
  media: NoteMedia[];
  custom_tags: CustomTag[];
  boards: BoardSummary[];
  comments?: NoteComment[];
}

export interface LibraryStats {
  total_notes: number;
  liked_notes: number;
  collected_notes: number;
  video_notes: number;
  live_photo_notes: number;
  total_media: number;
  downloaded_media: number;
  pending_media: number;
  total_media_bytes: number;
}

export interface SyncJob {
  id: string;
  job_type: string;
  target: string;
  status: "pending" | "running" | "completed" | "paused_risk" | "failed" | "cancelled";
  total_count: number;
  processed_count: number;
  added_count: number;
  skipped_count: number;
  cursor_checkpoint: string;
  message: string;
  error_code: string;
  created_at: number;
  updated_at: number;
}

export interface MediaDownloadStatus {
  running: boolean;
  completed_in_session: number;
  failed_in_session: number;
  current_note_id: string;
  last_error: string;
  pending_total: number;
  downloaded_total: number;
  total_media: number;
  total_media_bytes: number;
  media_dir: string;
}

export interface TrendItem {
  id: number;
  snapshot_id: number;
  note_id: string;
  rank_index: number;
  title: string;
  desc: string;
  note_type: "normal" | "video";
  author_id: string;
  author_name: string;
  author_avatar: string;
  author_fans: number;
  liked_count: number;
  collected_count: number;
  comment_count: number;
  share_count: number;
  collect_like_ratio: number;
  cover_url: string;
  note_url: string;
  xsec_token: string;
  xsec_source: string;
  tags: string[];
  publish_time: number;
  saved_to_library: boolean;
}

export interface TrendAnalytics {
  total_notes: number;
  summary: {
    avg_liked: number;
    median_liked: number;
    avg_collected: number;
    median_collected: number;
    avg_comment: number;
    avg_collect_like_ratio: number;
    viral_threshold?: number;
    viral_count: number;
    viral_rate: number;
    video_ratio: number;
    image_ratio: number;
  };
  top_words: { word: string; count: number }[];
  top_hashtags: { tag: string; count: number }[];
  engagement_buckets: { label: string; count: number }[];
  media_distribution: { name: string; value: number }[];
  publish_hour_distribution: { hour: string; count: number }[];
  top_viral_notes: {
    note_id: string;
    title: string;
    author_name: string;
    liked_count: number;
    collected_count: number;
    comment_count: number;
    collect_like_ratio: number;
    note_type: string;
    cover_url: string;
  }[];
  high_save_ratio_notes: {
    note_id: string;
    title: string;
    author_name: string;
    liked_count: number;
    collected_count: number;
    comment_count: number;
    collect_like_ratio: number;
    note_type: string;
    cover_url: string;
  }[];
}

export interface TrendSnapshot {
  id: number;
  keyword: string;
  sort_type: string;
  note_type_filter: number;
  total_notes: number;
  analytics: TrendAnalytics;
  ai_summary: { markdown?: string; model?: string; provider?: string; vision_images_used?: number };
  created_at: number;
  items?: TrendItem[];
}

export interface AppSettings {
  data_dir: string;
  media_dir: string;
  auto_download_images: boolean;
  auto_download_videos: boolean;
  auto_download_live_photos: boolean;
  fetch_comments_on_save: boolean;
  comment_limit: number;
  rate_limit_min_sec: number;
  rate_limit_max_sec: number;
  clipboard_monitor_enabled: boolean;
  theme: "light" | "dark";
  font_scale: "compact" | "normal" | "large" | "xlarge";
  llm_provider: "openai_compatible" | "gemini";
  llm_base_url: string;
  llm_model: string;
  llm_api_key: string;
  llm_api_key_configured?: boolean;
  llm_vision_enabled: boolean;
}

export interface StorageSummary {
  counts: {
    notes: number;
    comments: number;
    media_records: number;
    boards: number;
    custom_tags: number;
    trend_snapshots: number;
    sync_jobs: number;
  };
  media_files: number;
  media_bytes: number;
  export_files: number;
  export_bytes: number;
  db_bytes: number;
  total_bytes: number;
}

export interface ClearLocalDataPayload {
  clear_notes: boolean;
  clear_media_files: boolean;
  clear_boards: boolean;
  clear_trends: boolean;
  clear_sync_jobs: boolean;
  clear_exports: boolean;
}
