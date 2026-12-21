# Changelog

All notable changes to **XHS Collect** will be documented in this file.

## [0.1.0] - 2026-12-21

### Added
- **Desktop Architecture**: Electron + React + TypeScript + Vite frontend paired with a local Python FastAPI + SQLite backend, packaged into standalone Windows Setup (NSIS) and Portable executables with zero Python/Node prerequisites.
- **Custom Theme & Window Frame**: Custom coral-red layered-card app icon (`icon.ico` / `icon.png` / `icon.svg`), frameless rounded themed window with custom draggable title bar, Light/Dark theme switch, 4-level global font scaling (`compact` / `normal` / `large` / `xlarge`), and bottom-left user avatar display.
- **Embedded QR Login & Read-Only XHS Adapter**: In-app Xiaohongshu login window with automatic multi-subdomain Cookie capture + manual Cookie fallback, backed by a decoupled read-only adapter referencing `cv-cat/Spider_XHS` PC Web signing (using Electron's bundled Node runtime in packaged builds).
- **Full Competitor Collection & Sync Center**: Incremental/full sync for Likes & Collections, single/batch URL import (`xhslink.com` & web links), Creator profile scraping, Top 20 hot comments, watermark-free HD images / videos / Live Photos, card-interior progress fill bars, optional auto-download media toggle, conservative jitter rate limiting, and risk-control auto-pause with checkpoint resume.
- **Library, Topic Boards & Export**: Xiaohongshu-style responsive vertical column masonry (`MasonryGrid`), explicit multi-select / select-all / invert-selection, batch board assignment, immersive detail modal with dissection annotations, optional Windows clipboard XHS link detection, and export to Markdown bundles (with local images), Excel (`.xlsx`), and CSV.
- **Trend Analytics & Optional Multimodal BYOK AI**: Quantitative trend dashboard (engagement metrics, collect/like ratio, viral rate, Recharts charts, top words & hashtags, historical snapshot comparison) + optional BYOK LLM integration (OpenAI-compatible & Google Gemini `gemini-3.5-flash-lite`) with optional multimodal cover vision dissection (composition, color palette, typography), rendered/source Markdown viewer, and one-click `.md` export.
- **Local Storage Management**: Custom data & media directory pickers with instant save, live storage summary, and granular local data cleanup (preserving login session and preferences).
