"""Authentication & Cookie session routes."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from app.models import CookieUpdateRequest
from xhs_client import XhsAdapterError, XhsAuthExpiredError, XhsRiskControlError

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/status")
def get_auth_status(request: Request):
    return request.app.state.container.xhs_service.get_auth_status()


@router.post("/cookie")
def set_cookie(body: CookieUpdateRequest, request: Request):
    svc = request.app.state.container.xhs_service
    try:
        return svc.set_cookie(
            body.cookie,
            source=body.source,
            validate_remote=body.validate_remote,
        )
    except XhsAuthExpiredError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except XhsRiskControlError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except XhsAdapterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/verify")
def verify_session(request: Request):
    svc = request.app.state.container.xhs_service
    try:
        return svc.verify_current_session()
    except XhsAuthExpiredError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except XhsRiskControlError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except XhsAdapterError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/clear-alert")
def clear_alert(request: Request):
    svc = request.app.state.container.xhs_service
    svc.clear_alert()
    return svc.get_auth_status()


@router.delete("/cookie")
def clear_cookie(request: Request):
    return request.app.state.container.xhs_service.clear_cookie()
