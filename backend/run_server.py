"""Local FastAPI server entrypoint for dev venv and PyInstaller sidecar builds."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

# Ensure backend directory is on sys.path (dev + PyInstaller frozen)
_BASE_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
if str(_BASE_DIR) not in sys.path:
    sys.path.insert(0, str(_BASE_DIR))

import uvicorn
from app.main import app


def _ensure_stdio() -> None:
    """Prevent uvicorn logging crashes when launched without console handles on Windows."""
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")


def main() -> None:
    _ensure_stdio()
    parser = argparse.ArgumentParser(description="xhs-collect local backend server")
    parser.add_argument("--host", default=os.environ.get("XHS_BACKEND_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("XHS_BACKEND_PORT", "18421")))
    args = parser.parse_args()

    uvicorn.run(app, host=args.host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
