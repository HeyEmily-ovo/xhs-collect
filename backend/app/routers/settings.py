"""Settings & BYOK LLM connection test routes."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from app.models import LlmTestRequest, SettingsUpdateRequest
from app.services.ai_service import AiServiceError

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("")
def get_settings(request: Request):
    return request.app.state.container.settings.get_all(mask_secrets=True)


@router.patch("")
def update_settings(body: SettingsUpdateRequest, request: Request):
    c = request.app.state.container
    patch = body.model_dump(exclude_none=True)
    old_db_path = c.settings.db_path
    updated = c.settings.update(patch)
    if c.settings.db_path != old_db_path:
        c.db.switch_path(c.settings.db_path)
    return updated


@router.post("/test-llm")
def test_llm_connection(body: LlmTestRequest, request: Request):
    try:
        return request.app.state.container.ai_service.test_connection(
            overrides=body.model_dump(exclude_none=True)
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
