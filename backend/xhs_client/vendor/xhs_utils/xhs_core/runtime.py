"""Shared Node bridges for the single-source XHS Web algorithms."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from typing import Any, Mapping


_JS_DIR = os.path.join(os.path.dirname(__file__), 'js')
_WEBSECTIGA_CLI = os.path.join(_JS_DIR, 'websectiga_cli.js')
_WEBSECTIGA_RE = re.compile(r'^[0-9a-f]{64}$', re.I)


def get_node_executable() -> str:
    """Resolve Node.js executable (supports Electron bundled Node in packaged builds)."""
    return os.environ.get('XHS_NODE_BIN') or 'node'


def get_node_subprocess_kwargs() -> dict[str, Any]:
    """Subprocess kwargs ensuring silent execution on Windows and Electron Node mode."""
    kwargs: dict[str, Any] = {}
    env = os.environ.copy()
    node_bin = get_node_executable()
    if (
        env.get('XHS_NODE_ELECTRON') == '1'
        or 'electron' in os.path.basename(node_bin).lower()
        or 'xhs-collect' in os.path.basename(node_bin).lower()
    ):
        env['ELECTRON_RUN_AS_NODE'] = '1'
    kwargs['env'] = env
    if sys.platform == 'win32':
        kwargs['creationflags'] = getattr(subprocess, 'CREATE_NO_WINDOW', 0x08000000)
    return kwargs


def run_node_json(
    argv: list[str],
    *,
    stdin_payload: Any = None,
    timeout: int = 30,
) -> dict:
    input_text = None
    if stdin_payload is not None:
        input_text = json.dumps(stdin_payload, ensure_ascii=False)
    resolved_argv = list(argv)
    if resolved_argv and resolved_argv[0] == 'node':
        resolved_argv[0] = get_node_executable()
    try:
        proc = subprocess.run(
            resolved_argv,
            input=input_text,
            capture_output=True,
            text=True,
            cwd=os.path.dirname(resolved_argv[1]) if len(resolved_argv) > 1 else None,
            timeout=timeout,
            encoding='utf-8',
            errors='replace',
            **get_node_subprocess_kwargs(),
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise RuntimeError(f'Node runtime failed to start: {exc}') from exc
    if proc.returncode != 0:
        message = (proc.stderr or proc.stdout or '').strip()
        # vm prints the entire one-line JSVMP source before the useful stack.
        # Keep the tail so callers see the actual first runtime failure.
        lines = message.splitlines()
        if len(lines) > 12:
            message = '\n'.join(lines[-12:])
        raise RuntimeError(f'Node runtime failed: {message[-2000:]}')
    output = (proc.stdout or '').strip().splitlines()
    if not output:
        raise RuntimeError('Node runtime returned no output')
    try:
        return json.loads(output[-1])
    except json.JSONDecodeError as exc:
        raise RuntimeError(f'Node runtime returned invalid JSON: {output[-1][:300]}') from exc


def generate_websectiga(
    scripting_code: str,
    *,
    profile: Mapping[str, Any] | None = None,
) -> str:
    """Execute the server-issued scripting program in the minimal local host.

    This is browser-independent but is not a zero-host pure algorithm: XHS
    supplies the program at runtime.  The returned 64-hex Cookie is therefore
    classified separately from locally generated request parameters.
    """
    if not os.path.isfile(_WEBSECTIGA_CLI):
        raise RuntimeError(f'websectiga runtime missing: {_WEBSECTIGA_CLI}')
    config = dict(profile or {})
    result = run_node_json(
        ['node', _WEBSECTIGA_CLI],
        stdin_payload={
            'code': str(scripting_code or ''),
            'userAgent': str(config.get('userAgent') or ''),
            'platform': str(config.get('platform') or 'Win32'),
            'pageUrl': str(
                config.get('pageUrl')
                or 'https://creator.xiaohongshu.com/login'
            ),
        },
        timeout=30,
    )
    token = str(result.get('websectiga') or '')
    if not _WEBSECTIGA_RE.fullmatch(token):
        raise RuntimeError('websectiga runtime output invalid')
    return token.lower()


__all__ = ['run_node_json', 'generate_websectiga']
