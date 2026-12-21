<div align="center">

<p align="center">
  <a href="https://github.com/HeyEmily-ovo/xhs-collect" target="_blank">
    <picture>
      <img width="148" src="./assets/icon.svg" alt="XHS Collect logo">
    </picture>
  </a>
</p>

# XHS Collect

### 小红书竞品素材归档与热门趋势 Windows 桌面工作台

[![Release](https://img.shields.io/badge/release-v0.1.0-ff2442)](https://github.com/HeyEmily-ovo/xhs-collect/releases/tag/v0.1.0)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64-0078D6)](https://github.com/HeyEmily-ovo/xhs-collect/releases)
[![Electron](https://img.shields.io/badge/Electron-React%20%2B%20TS-61DAFB)](https://www.electronjs.org/)
[![Python](https://img.shields.io/badge/Python-3.10%2B%20FastAPI-3776AB)](https://www.python.org/)
[![AI](https://img.shields.io/badge/AI-BYOK%20%2B%20Vision-8B5CF6)](#-byok-ai-与多模态看图拆解)

<br />

<img src="./assets/title.png" alt="XHS Collect 界面预览" width="900" />

</div>

---

## 💡 为什么需要这个项目？

> **做好小红书内容创作，离不开高效的竞品拆解与趋势洞察。**
> 刷到好笔记随手点红心、复制分享链接、按主题搜爆款，往往散落在手机各处，既不方便横向复盘，原帖删除后图片和文案也会随之失效。

**⚠️ 本项目仅供个人学习、灵感归档与公开趋势研究，禁止任何违规商业化行为，请遵守小红书平台服务协议及相关法律法规。**

```text
红心点赞 / 我的收藏 / 分享短链 / 关键词搜索
                     │
                     ▼
              [ XHS Collect ] ──► 本地 SQLite + 无水印图/视频/实况离线归档
                     │
         ┌───────────┴───────────┐
         ▼                       ▼
  竞品素材库 & 选题看板      主题热门趋势量化看板
  (纵向瀑布流/拆解批注)     (藏赞比/爆款率/快照对比)
         │                       │
         └───────────┬───────────┘
                     ▼
     可选 BYOK AI 拆解（含多模态看图分析封面构图与配色）
                     │
                     ▼
       Markdown 渲染与导出 (.md) / Excel (.xlsx) / CSV
```

**XHS Collect** 将底层只读采集、离线媒体归档、竞品拆解工作流、量化趋势分析与可选多模态 AI 整合进一款开箱即用的 Windows 桌面应用中：

- **免手动扒 Cookie**：应用内嵌小红书扫码登录窗口，自动提取完整登录态并实时展示头像与昵称
- **纯本地离线掌控**：SQLite 与高清原图/视频/实况图全部存在你自定义的本地盘符，不强占 C 盘
- **零环境门槛分发**：独立打包的 Windows 安装版与绿色版已内置 Python 后端与签名运行时，双击即用

---

## ⭐ 已实现功能

| 模块 | 功能 | 状态 |
|---|---|---|
| **账号与鉴权** | 内嵌小红书登录窗口扫码自动捕获 Cookie（含 HttpOnly `web_session`） | ✅ |
| | 手动粘贴 Cookie 兜底、卡片内就地校验反馈与失效提醒重登 | ✅ |
| | 左下角实时展示已登录用户头像、昵称与小红书号 | ✅ |
| **只读数据采集** | 个人「红心点赞」增量 / 全量同步 | ✅ |
| | 个人「我的收藏」增量 / 全量同步 | ✅ |
| | 单条 / 批量笔记链接解析（自动识别 App 口令与 `xhslink.com` 短链） | ✅ |
| | 对标博主主页近期笔记批量抓取 | ✅ |
| | 关键词主题搜索（仅拉取元数据与封面预览，点入库后再下全量媒体） | ✅ |
| | 抓取前排高赞评论（Top 20）、无水印高清原图、视频与实况图（Live Photo） | ✅ |
| **同步与防风控** | 任务卡片框内填充式进度条 + 百分比展示 | ✅ |
| | 同步时自由勾选是否自动下载本地离线媒体 | ✅ |
| | 保守随机间隔限速（默认 1.5–3s 可调）、461/471 风控自动暂停与断点续传 | ✅ |
| **素材库与选题看板** | 小红书风格响应式 2–6 列纵向分块瀑布流（随窗口大小平滑重排） | ✅ |
| | 显式多选模式、一键全选 / 取消全选 / 反选、批量归入选题看板 | ✅ |
| | 沉浸式详情拆解（封面构图 / 开头钩子 / 综合批注 / 自定义标签 / 一键复制） | ✅ |
| | 可选开启 Windows 剪贴板小红书链接自动识别与右上角一键入库提示 | ✅ |
| | 一键导出带本地高清图的 Markdown 文件夹、Excel（双工作表）与 CSV | ✅ |
| **热门趋势与 AI** | 本地量化趋势看板（赞/藏分布、藏赞比干货度、爆款率、24h 时段、高频词/话题） | ✅ |
| | 同主题多次快照横向对比（指标涨跌与上升热词） | ✅ |
| | 可选 BYOK 大模型（OpenAI 兼容接口 / DeepSeek / Google Gemini） | ✅ |
| | 可选开启 **AI 多模态看图拆解封面构图与配色**（趋势 Top 6 / 创作大纲 / 单篇详情） | ✅ |
| | 所有 AI 报告支持 GFM Markdown 渲染 / 源码切换、复制与一键导出 `.md` | ✅ |
| **桌面端与存储管理** | 定制主题图标、无边框圆角主题窗口、浅色 / 深色双主题 | ✅ |
| | 4 档全局字体缩放（紧凑 / 标准 / 大号 / 超大） | ✅ |
| | 自定义数据库与媒体目录、存储空间统计与细粒度本地数据清理 | ✅ |

---

## 🤖 BYOK AI 与多模态看图拆解

本地量化趋势看板无需任何 API Key 即可开箱使用；在「设置 -> AI 深度拆解配置」中填入你自己的 Key 后，即可解锁 **AI 爆款趋势拆解**、**AI 竞品参考创作大纲** 与 **单篇封面视觉拆解**：

| 使用模式 | 推荐模型 | 说明 |
|---|---|---|
| **纯文本拆解（默认关闭看图）** | `deepseek-chat`、`qwen-plus`、`gpt-4o-mini` | 拆解标题公式、正文结构、评论痛点与大纲，速度快成本低 |
| **多模态看图拆解封面（可选开启）** | `gemini-3.5-flash-lite`、`gpt-4o`、`qwen-vl-max` | 由本地后端将封面图转 Base64 发送给模型，深度拆解构图、HEX 配色方案与大字排版 |

> 所有 AI 报告均内置右上角 **「渲染 / 源码」** 切换按钮与 **「导出 MD」** 按钮，支持 GFM 表格与完整排版预览。

---

## 📦 下载即用（Windows x64）

前往 **[GitHub Releases](https://github.com/HeyEmily-ovo/xhs-collect/releases/tag/v0.1.0)** 直接下载成品（已内置 Python 后端与签名环境，**无需额外安装 Python 或 Node.js**）：

| 版本 | 文件名 | 说明 |
|---|---|---|
| **安装向导版（Setup）** | `XHS-Collect-0.1.0-win-x64-setup.exe` | 标准 Windows 安装程序，支持自定义安装目录并创建桌面/开始菜单快捷方式 |
| **绿色免安装版（Portable）** | `XHS-Collect-0.1.0-win-x64-portable.exe` | 单文件双击直接运行，适合免安装或便携体验 |

---

## 🛠️ 开发与自行打包

### ⛳ 环境要求

- Windows 10 / 11 (x64)
- Python 3.10+（推荐 Python 3.13）
- Node.js 20+ 与 `pnpm`

### 🚀 一键启动开发模式

```powershell
# 自动创建 backend/.venv、安装前后端依赖并启动 Vite + Electron + FastAPI 本地引擎
.\scripts\dev.ps1
```

### ✅ 运行测试与构建检查

```powershell
# 运行后端 pytest 测试套件（11 项测试覆盖适配层、JS 签名、趋势分析、多模态与完整 API）
backend\.venv\Scripts\pytest.exe tests\backend -v

# TypeScript 类型检查与前端/Electron 生产构建
pnpm run typecheck
pnpm run build:app
```

### 📦 打包 Windows Setup & Portable 发布包

```powershell
# 一键构建 PyInstaller 后端 Sidecar + NSIS Setup 安装版 + Portable 绿色版（输出至 release/）
.\scripts\build-win.ps1

# 仅生成未压缩目录用于快速本地验证（输出至 release/win-unpacked/）
.\scripts\build-win.ps1 -DirOnly
```

---

## 📁 项目结构

```text
xhs-collect/
├── assets/                          # 主题图标（SVG / PNG / 多分辨率 ICO）与界面预览图
├── electron/
│   ├── main.ts                      # Electron 主进程（Python Sidecar 托管、圆角无边框窗口、扫码抓 Cookie、剪贴板监听）
│   └── preload.ts                   # 安全 IPC 桥接（窗口控制、登录、文件夹选择、剪贴板）
├── src/
│   ├── components/                  # TitleBar / Sidebar / MasonryGrid / NoteCard / NoteDetailModal / MarkdownViewer
│   ├── pages/                       # LibraryPage / BoardsPage / TrendsPage / SyncPage / SettingsPage
│   ├── lib/                         # 强类型后端 API 客户端与格式化工具
│   └── types/                       # 前后端共享 TypeScript 类型定义
├── backend/
│   ├── run_server.py                # 本地 FastAPI 入口（兼容开发 venv 与 PyInstaller 打包）
│   ├── xhs_collect.spec             # PyInstaller Windows Sidecar 打包配置
│   ├── app/
│   │   ├── config.py                # 本地配置与自定义存储路径管理
│   │   ├── database.py              # SQLite 数据层（笔记/媒体/评论/选题/标签/趋势/任务/清理）
│   │   ├── routers/                 # auth / notes / boards / sync / trends / media / settings
│   │   └── services/                # xhs_service / media_service / analytics_service / ai_service / export_service
│   └── xhs_client/
│       ├── adapter.py               # 独立解耦的只读小红书接口适配层（限速/短链/风控检测）
│       ├── vendor/                  # 精简 PC Web 签名与 Chrome 模拟传输核心
│       └── ATTRIBUTION.md           # 上游项目署名与变更说明
├── tests/backend/                   # pytest 后端自动化测试套件
└── scripts/
    ├── dev.ps1                      # Windows 一键开发启动脚本
    └── build-win.ps1                # Windows 一键打包脚本
```

---

## 🔒 隐私与致谢

- **数据完全本地化**：Cookie、API Key、SQLite 数据库、离线媒体和导出文件均仅存于本机（配置位于 `%APPDATA%\xhs-collect\`，数据与媒体位于你自定义的本地目录），绝不上传任何第三方服务器（仅在你主动触发 AI 功能时调用你自己配置的大模型接口）。
- **上游致谢**：底层只读签名适配参考了开源项目 [cv-cat/Spider_XHS](https://github.com/cv-cat/Spider_XHS) 的 PC Web 签名与传输协议实现，详见 [backend/xhs_client/ATTRIBUTION.md](backend/xhs_client/ATTRIBUTION.md)。
- **版本记录**：详见 [CHANGELOG.md](CHANGELOG.md)。
