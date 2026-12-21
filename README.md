# XHS Collect

一款面向内容创作者的 **Windows 桌面端小红书竞品素材与热门趋势工作台**（Electron + React + TypeScript + Python FastAPI + SQLite）。

## 核心功能

- **内嵌扫码自动捕获 Cookie**：应用内置小红书登录窗口，扫码登录后自动提取包含 `a1` 与 `web_session` 的完整 Cookie（同时保留手动粘贴兜底与失效自动提醒）。
- **多维度只读采集**：
  - 个人**红心点赞**列表增量同步
  - 个人**我的收藏**同步
  - **单条 / 批量笔记链接**解析（自动识别 App 分享口令与 `xhslink.com` 短链）
  - **对标博主主页**近期作品抓取
  - **主题关键词搜索**热门趋势快照
  - 完整抓取标题、正文、话题标签、赞/藏/评/转发数据、**前排高赞评论（Top 20）**，以及**高清无水印图片、视频与实况图（Live Photo）**。
- **分场景智能离线存储**：
  - 入库竞品笔记后台限速下载高清图文与实况图（视频可设自动或按需下载），防止原帖删除失效。
  - 主题搜索趋势结果默认仅拉取元数据与封面缩略图，点「收入素材库」后再拉取完整媒体与评论。
  - 本地 SQLite 数据库与媒体目录均支持在设置中自定义盘符和路径（不强占 C 盘）。
- **竞品素材库与选题看板**：
  - Eagle / 小红书创作台风格瀑布流浏览（支持浅色 / 深色双主题）。
  - 沉浸式详情拆解：原图/视频/实况图查看、一键复制全文与话题、前排高赞评论洞察、右侧自定义标签 + 封面构图/开头钩子拆解批注 + 归入待发「选题看板」。
  - 支持一键导出**带本地高清图的 Markdown 文件夹**以及 **Excel (.xlsx) / CSV**。
  - 可选开启 **Windows 剪贴板小红书链接自动识别**，复制分享链接后右上角轻提示一键入库。
- **主题热门趋势洞察与可选 AI 拆解（BYOK）**：
  - **开箱即用本地量化看板**：平均/中位点赞、藏赞比（干货指数）、爆款率、点赞量级分布、图文 vs 视频占比、24 小时发布时段分布、高频词/话题排行，以及同主题历史快照对比。
  - **可选大模型深度拆解**：支持用户自填 OpenAI 兼容接口（DeepSeek / OpenAI / Qwen 等）或 Google Gemini API Key，一键提炼爆款标题公式、受众痛点并基于选中竞品生成原创创作大纲。
- **防风控设计**：手动触发同步为主，内置保守随机间隔限速（默认 1.5–3s）、断点续传、触发风控/验证码自动暂停并支持从断点继续。

## 目录结构

```text
xhs-collect/
├── electron/          # Electron 主进程（Python sidecar 调度、扫码抓 Cookie、剪贴板监听）
├── src/               # React + Vite + Tailwind + Recharts 桌面前端
├── backend/
│   ├── app/           # FastAPI 路由、SQLite 数据层、媒体下载、趋势分析、AI 拆解、导出服务
│   ├── xhs_client/    # 独立封装的只读小红书适配层与精简签名核心
│   ├── run_server.py  # 后端入口（支持开发期 venv 与 PyInstaller 打包）
│   └── xhs_collect.spec
├── tests/backend/     # pytest 后端自动化测试套件
└── scripts/           # Windows 一键开发与打包脚本
```

## 快速开始（Windows 开发环境）

前置环境：Python 3.10+、Node.js 20+、pnpm。

```powershell
# 一键初始化 Python venv、安装依赖并启动桌面端
.\scripts\dev.ps1
```

或分步执行：

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
pnpm install
pnpm dev
```

## 运行测试与构建检查

```powershell
# 运行后端 pytest 测试套件
backend\.venv\Scripts\pytest.exe tests\backend -v

# 前端与 Electron TypeScript 类型检查 + 生产构建
pnpm run typecheck
pnpm run build:app
```

## 打包 Windows 独立安装包

内置的 `scripts/build-win.ps1` 会先用 PyInstaller 将 FastAPI 后端打成独立 Sidecar，再用 `electron-builder` 生成 Windows NSIS 安装包和绿色免装版（运行时直接复用 Electron 内置 Node 运行签名算法，目标电脑无需单独安装 Python 或 Node.js）：

```powershell
.\scripts\build-win.ps1
# 如仅需快速生成未压缩目录用于本地测试：
.\scripts\build-win.ps1 -DirOnly
```

## 致谢与合规声明

- 本项目底层只读签名适配参考了开源项目 [cv-cat/Spider_XHS](https://github.com/cv-cat/Spider_XHS) 的 PC Web 签名与传输协议实现，详见 `backend/xhs_client/ATTRIBUTION.md`。
- 本工具仅用于个人灵感收集、竞品学习与公开趋势研究，请遵守小红书平台服务协议与相关法律法规，切勿高频滥用或用于违规商业用途。
