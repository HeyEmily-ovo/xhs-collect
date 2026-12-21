# XHS Collect

一款面向内容创作者的 **Windows 桌面端小红书竞品素材与热门趋势工作台**（Electron + React + TypeScript + Python FastAPI + SQLite）。

> 支持一键获取自己点红心 / 收藏的灵感笔记、解析分享链接、调研任意主题热门趋势、离线永久归档无水印图文/视频/实况图，并可选接入自己的大模型（含多模态看图分析封面构图与配色）辅助竞品拆解与原创选题策划。

![XHS Collect 界面预览](./assets/title.png)

---

## 核心特性

### 1. 登录与只读数据采集
- **应用内嵌扫码自动抓 Cookie**：内置小红书登录窗口，扫码登录后自动提取包含 HttpOnly `web_session` 与 `a1` 的完整 Cookie，左下角实时展示账号头像与昵称；同时保留手动粘贴 Cookie 兜底、卡片内就地校验反馈与失效提醒。
- **五大采集入口**：
  1. **我的红心点赞**增量 / 全量同步
  2. **我的收藏**增量 / 全量同步
  3. **单条 / 批量链接解析**（自动提取小红书网页长链与 App 分享口令中的 `xhslink.com` 短链）
  4. **对标博主主页**近期笔记抓取
  5. **主题关键词搜索**热门趋势快照
- **完整内容与媒体维度**：标题、正文、话题标签、发布时间、作者信息、赞/藏/评/转发数据、**前排高赞评论（Top 20）**，以及**高清无水印原图、视频与实况图（Live Photo）**。

### 2. 智能存储、防风控与同步中心
- **分场景智能下载**：入库竞品笔记支持同步时自由勾选是否自动下载本地离线媒体；主题趋势搜索仅存元数据与封面预览，点「收入素材库」后再拉取完整媒体与评论，不浪费磁盘空间。
- **卡片内填充式进度条**：同步中心提供框内平滑填充进度条、百分比与底部进度强调线，实时展示处理数、新增数与跳过数。
- **保守防风控机制**：手动触发为主，默认 `1.5–3.0s` 随机间隔限速（可在设置中微调），触发 461/471 风控验证时自动暂停并记录断点游标，支持解除后从断点继续。
- **自定义存储路径与本地数据清理**：SQLite 数据库与离线媒体目录支持自由切换至任意盘符（不强占 C 盘），选择文件夹立即生效；设置页内置存储占用统计与细粒度本地数据清理（清理笔记/媒体/看板/快照/导出文件，绝不清除登录态与配置）。

### 3. 竞品素材库、选题看板与桌面体验
- **小红书风格纵向分块瀑布流**：响应式 2–6 列纵向分块网格，随窗口缩放实时重排；支持搜索、来源筛选、形式筛选、自定义标签与排序（含「最高藏赞比/干货度」）。
- **显式多选与批量操作**：顶部提供「多选」模式开关、「一键全选 / 取消全选 / 反选」，支持批量归入选题看板、批量导出与批量生成 AI 创作大纲。
- **沉浸式详情与竞品拆解**：原图/视频/实况图切换浏览、一键复制全文与话题、查看前排高赞评论、右侧记录封面构图/开头钩子/综合拆解批注、自定义标签与归属「待发选题看板」。
- **多格式本地导出**：支持导出**带本地高清图的 Markdown 文件夹**、**Excel (`.xlsx`)**（含笔记与高赞评论双工作表）和 **CSV**。
- **桌面端视觉与快捷体验**：定制珊瑚红圆角主题图标、无边框圆角主题窗口（最大化自动贴边）、浅色 / 深色双主题、**4 档全局字号调节（紧凑 / 标准 / 大号 / 超大）**，以及可选开启的**剪贴板小红书链接自动识别**。

### 4. 热门趋势看板与可选 AI 拆解（BYOK + 多模态看图）
- **开箱即用本地量化看板**：平均/中位点赞、藏赞比（干货指数）、爆款率、点赞量级分布柱状图、图文 vs 视频环形图、24 小时发布时段分布、高频词/话题榜，以及同主题历史快照横向对比。
- **可选接入自己的大模型（BYOK）**：支持 **OpenAI 兼容接口**（DeepSeek / OpenAI / 通义千问等）与 **Google Gemini REST API**（默认 `gemini-3.5-flash-lite`）。
- **可选开启 AI 多模态看图拆解封面**：
  - 热门趋势 AI 拆解：自动附带点赞 Top 6 爆款封面实图，新增封面构图、配色色值与大字排版拆解板块；
  - 素材库 / 选题看板 AI 创作大纲：结合选中竞品封面图输出差异化首图与配色方案；
  - 单篇笔记详情页：右侧一键「AI 看图拆解」，可把拆解结论直接填入封面批注。
- **Markdown 渲染 / 源码切换与导出 `.md`**：所有 AI 报告均支持 GFM 表格与排版渲染、右上角一键切换渲染/源码视图、一键复制与导出本地 `.md` 文件。

---

## 下载与安装（Windows x64）

前往本仓库的 **[GitHub Releases](https://github.com/HeyEmily-ovo/xhs-collect/releases)** 下载以下任一版本（均已内置 Python 后端与签名运行环境，**无需在目标电脑额外安装 Python 或 Node.js**）：

- **安装版（Setup）**：`XHS-Collect-<version>-win-x64-setup.exe` —— 标准 Windows 安装向导，支持自定义安装目录并创建桌面/开始菜单快捷方式。
- **免安装绿色版（Portable）**：`XHS-Collect-<version>-win-x64-portable.exe` —— 单文件双击直接运行，适合随身携带或免安装体验。

---

## 本地开发与自行打包

### 前置环境
- Windows 10 / 11 (x64)
- Python 3.10+（开发验证使用 Python 3.13）
- Node.js 20+ 与 `pnpm`

### 开发态一键启动

```powershell
# 自动创建 backend/.venv、安装依赖并启动 Vite + Electron + FastAPI 本地服务
.\scripts\dev.ps1
```

### 运行测试与类型检查

```powershell
# 运行后端 pytest 自动化测试套件（11 项测试覆盖适配层、JS 签名、趋势、导出、多模态与完整 API）
backend\.venv\Scripts\pytest.exe tests\backend -v

# TypeScript 类型检查与前端/Electron 生产编译
pnpm run typecheck
pnpm run build:app
```

### 构建 Windows Setup 与 Portable 发布包

```powershell
# 完整打包：PyInstaller Sidecar + Vite/Electron + NSIS Setup 安装包 + Portable 绿色版
.\scripts\build-win.ps1

# 仅生成未压缩目录用于快速本地调试（输出至 release/win-unpacked/）
.\scripts\build-win.ps1 -DirOnly
```

构建完成后可在 `release/` 目录找到：
- `XHS-Collect-<version>-win-x64-setup.exe`
- `XHS-Collect-<version>-win-x64-portable.exe`

---

## 项目目录结构

```text
xhs-collect/
├── assets/            # 主题应用图标（SVG / PNG / 多分辨率 Windows ICO）
├── electron/          # Electron 主进程（Python sidecar 托管、无边框圆角窗口、扫码抓 Cookie、剪贴板监听）
├── src/               # React + Vite + TypeScript + Tailwind + Recharts 桌面前端
│   ├── components/    # TitleBar、Sidebar、MasonryGrid、NoteCard、NoteDetailModal、MarkdownViewer 等
│   └── pages/         # LibraryPage、BoardsPage、TrendsPage、SyncPage、SettingsPage
├── backend/
│   ├── app/           # FastAPI 路由、SQLite 数据层、媒体下载队列、趋势统计、多模态 AI、导出服务
│   ├── xhs_client/    # 独立解耦的只读小红书适配层与精简 PC 签名核心
│   ├── run_server.py  # 后端入口（同时支持 dev venv 与 PyInstaller 独立可执行文件）
│   └── xhs_collect.spec
├── tests/backend/     # pytest 后端自动化测试
└── scripts/           # Windows 一键开发与打包脚本
```

---

## 隐私、安全与合规说明

- **纯本地运行**：你的小红书 Cookie、大模型 API Key、SQLite 数据库、下载的媒体与导出文件全部仅保存在你的本机目录（配置位于 `%APPDATA%\xhs-collect\`，数据与媒体位于你自定义的目录），不会上传至任何第三方服务器（仅在你主动触发 AI 功能时向你自己配置的大模型接口发送请求）。
- **上游致谢**：底层只读签名适配参考了开源项目 [cv-cat/Spider_XHS](https://github.com/cv-cat/Spider_XHS) 的 PC Web 签名与传输协议实现，详见 [backend/xhs_client/ATTRIBUTION.md](backend/xhs_client/ATTRIBUTION.md)。
- **合规使用**：本工具仅用于个人灵感整理、竞品学习与公开趋势研究，请遵守小红书平台服务协议及相关法律法规，合理控制采集频率，切勿用于违规商业用途。
