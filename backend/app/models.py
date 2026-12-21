"""Pydantic request and response models for the FastAPI backend."""

from __future__ import annotations

from typing import Any, Optional
from pydantic import BaseModel, Field


class CookieUpdateRequest(BaseModel):
    cookie: str = Field(..., min_length=5)
    source: str = Field(default="manual")
    validate_remote: bool = Field(default=True)


class NoteAnnotationsUpdate(BaseModel):
    annotation: Optional[str] = None
    cover_note: Optional[str] = None
    hook_note: Optional[str] = None
    custom_tags: Optional[list[str]] = None
    board_ids: Optional[list[int]] = None


class BoardCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    description: str = Field(default="", max_length=500)
    color: str = Field(default="#ff2442", max_length=20)
    status: str = Field(default="planning", max_length=30)


class BoardUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    description: Optional[str] = Field(default=None, max_length=500)
    color: Optional[str] = Field(default=None, max_length=20)
    status: Optional[str] = Field(default=None, max_length=30)


class BoardNoteLinkRequest(BaseModel):
    note_id: str


class UrlImportRequest(BaseModel):
    text: str = Field(..., min_length=1)
    board_id: Optional[int] = None
    fetch_comments: Optional[bool] = None
    download_video: Optional[bool] = None


class SyncUserNotesRequest(BaseModel):
    incremental: bool = Field(default=True)
    max_pages: int = Field(default=10, ge=1, le=50)
    fetch_detail: bool = Field(default=True)
    fetch_comments: Optional[bool] = None
    auto_download_media: bool = Field(default=True)
    cursor_checkpoint: str = Field(default="")


class CreatorSyncRequest(BaseModel):
    profile_url: str = Field(..., min_length=5)
    max_notes: int = Field(default=30, ge=1, le=200)
    fetch_detail: bool = Field(default=True)
    auto_download_media: bool = Field(default=True)
    board_id: Optional[int] = None


class TrendSearchRequest(BaseModel):
    keyword: str = Field(..., min_length=1, max_length=100)
    limit: int = Field(default=40, ge=10, le=100)
    sort_type: str = Field(default="general")
    note_type: int = Field(default=0, ge=0, le=2)


class SaveTrendItemRequest(BaseModel):
    note_id: str
    note_url: str = ""
    xsec_token: str = ""
    xsec_source: str = "pc_search"
    board_id: Optional[int] = None
    download_video: Optional[bool] = None


class AiAnalyzeTrendRequest(BaseModel):
    snapshot_id: int
    custom_focus: str = ""
    include_vision: Optional[bool] = None


class AiOutlineRequest(BaseModel):
    topic: str = Field(..., min_length=1, max_length=200)
    note_ids: list[str] = Field(default_factory=list)
    extra_instructions: str = ""
    include_vision: Optional[bool] = None


class ExportRequest(BaseModel):
    format: str = Field(default="markdown")  # markdown | excel | csv
    note_ids: list[str] = Field(default_factory=list)
    board_id: Optional[int] = None
    include_comments: bool = True
    output_dir: str = ""


class ExportMarkdownTextRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=120)
    content: str = Field(..., min_length=1)
    output_dir: str = ""


class SettingsUpdateRequest(BaseModel):
    data_dir: Optional[str] = None
    media_dir: Optional[str] = None
    auto_download_images: Optional[bool] = None
    auto_download_videos: Optional[bool] = None
    auto_download_live_photos: Optional[bool] = None
    fetch_comments_on_save: Optional[bool] = None
    comment_limit: Optional[int] = Field(default=None, ge=0, le=100)
    rate_limit_min_sec: Optional[float] = Field(default=None, ge=0.3, le=30.0)
    rate_limit_max_sec: Optional[float] = Field(default=None, ge=0.5, le=60.0)
    clipboard_monitor_enabled: Optional[bool] = None
    theme: Optional[str] = None
    font_scale: Optional[str] = None
    llm_provider: Optional[str] = None
    llm_base_url: Optional[str] = None
    llm_model: Optional[str] = None
    llm_api_key: Optional[str] = None
    llm_vision_enabled: Optional[bool] = None


class MediaDownloadTriggerRequest(BaseModel):
    note_id: Optional[str] = None
    include_images: bool = True
    include_videos: bool = True
    include_live_photos: bool = True


class LlmTestRequest(BaseModel):
    llm_provider: Optional[str] = None
    llm_base_url: Optional[str] = None
    llm_model: Optional[str] = None
    llm_api_key: Optional[str] = None
    llm_vision_enabled: Optional[bool] = None


class ClearLocalDataRequest(BaseModel):
    clear_notes: bool = False
    clear_media_files: bool = False
    clear_boards: bool = False
    clear_trends: bool = False
    clear_sync_jobs: bool = False
    clear_exports: bool = False
