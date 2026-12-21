# Upstream Attribution

`backend/xhs_client/vendor/` contains a minimal, read-only subset of the PC Web signing and HTTP transport modules derived from [cv-cat/Spider_XHS](https://github.com/cv-cat/Spider_XHS) (`xhs_utils/xhs_core` and `xhs_utils/xhs_pc`).

## Scope & Modifications
- Only read-only PC Web request signing, fingerprint/b1 state, and Chrome-impersonating transport helpers are included; creator posting, DM, live-streaming, and commercial modules are intentionally omitted.
- `runtime.py` is extended to support configurable Node runtime resolution (`XHS_NODE_BIN` / `ELECTRON_RUN_AS_NODE=1`) for standalone Windows packaging without requiring a global Node.js installation.
- All business logic and rate-limiting / risk-control handling live in `backend/xhs_client/adapter.py`, decoupled from the vendored signing core so upstream signature updates can be synced independently.
