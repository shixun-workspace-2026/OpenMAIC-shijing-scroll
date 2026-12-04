# 诗境 (Shijing) · 完整可复现代码包

> **写用户管理后端请先看**：根目录下的 [`用户管理后端对接文档-BACKEND-HANDOFF.md`](./用户管理后端对接文档-BACKEND-HANDOFF.md) 已完整列出数据库表结构、前端 5 个标准鉴权接口契约、多租户 `owner_id` 关联方式以及独立后端接入点。
>
> **安全提示**：本压缩包已按要求内含可直接运行的 `.env.local` 与 `poetry-model-config.yml`（含已配置的 LLM / 生图 / 生视频 API Key），**请仅限内部点对点分享，切勿上传到公开仓库或外网**。

---

## 一、包内已为你准备好的全部内容

1. **完整诗境源码**（基于 OpenMAIC）：
   - 账号登录 / 注册 / 游客宽松体验模式 / 游客作品一键并入账号（多账号严格数据隔离）
   - 诗词选篇（`/poems`）与导演级分镜生图 / 图生视频流水线（`/generation-preview`）
   - 双主舞台课堂（`完整朗诵` ⇄ `课件讲解`）、古风字幕、FFmpeg 完整 MP4 合成下载
   - 云间先生原生 `wan2.2-kf2v-flash` 闭环动态伴学人物 + 墨团自主桌宠
2. **已配置好的模型路由与密钥**：
   - `.env.local`（已自动转为相对路径 `OPENMAIC_CONFIG=./poetry-model-config.yml`，并开启多用户登录模式 `OWNER_SINGLE_USER=false`）
   - `poetry-model-config.yml`（已配好 DeepSeek 文本、GPT-Image-2 生图、DashScope Wan2.6 视频、浏览器朗诵 TTS）
3. **离线诗词全量语料**（`./poetry-library/`）：无需翻墙下载 GitHub，直接本地导入全量唐诗/宋词/诗经等诗词库。
4. **Windows 免安装 FFmpeg**（`./data/tools/ffmpeg-pkg/`）：Windows 电脑解压即可直接「下载完整 MP4」，无需额外配置环境变量（macOS/Linux 若需导出 MP4 请安装系统 `ffmpeg`）。

---

## 二、运行环境要求

- **Node.js**：`>= 22.19.0`（推荐 Node 22 LTS）
- **pnpm**：`10.x`（已安装 Node 22 时可直接 `corepack enable` 启用）
- **PostgreSQL 16**：安装 **Docker Desktop**（最简单，脚本自动 `pnpm db:up`）或本机安装 PostgreSQL

---

## 三、一键启动（推荐）

### Windows（PowerShell）
解压后进入 `OpenMAIC-shijing` 目录，右键或终端运行：
```powershell
powershell -ExecutionPolicy Bypass -File .\start-shijing.ps1
```

### macOS / Linux
```bash
chmod +x ./start-shijing.sh
./start-shijing.sh
```

启动成功后，浏览器打开：**http://127.0.0.1:3000**

---

## 四、手动分步启动（如果你不用一键脚本）

```bash
# 1. 安装依赖并自动构建内部 workspace 包
pnpm install

# 2. 启动本地 PostgreSQL 16（Docker）
pnpm db:up
# 如果使用你本机已有的 PostgreSQL，请直接修改 .env.local 里的 DATABASE_URL

# 3. 导入本地离线诗词库（只需执行一次，约 15-30 秒）
# Windows PowerShell:
$env:DATABASE_URL="postgres://openmaic:openmaic-dev@127.0.0.1:5432/openmaic"
node scripts/import-poetry-library.mjs ./poetry-library

# 4. 启动服务
pnpm dev
```

---

## 五、推荐体验路径

1. **游客体验**：打开 `http://127.0.0.1:3000`，右上角显示「游客 · 登录」，无需登录即可点击「选一首诗」体验搜索/创作。
2. **注册 & 一键并入**：点击右上角「游客 · 登录」→ 注册新账号（用户名 + 密码 + 可选昵称）；若此前游客状态下已创作过诗，会弹出提示一键并入个人账号。
3. **多账号隔离测试**：点击右上角头像 →「切换其他账号」再注册第二个账号，可验证两人的诗境作品、生成记录与问先生问答记录完全隔离。
4. **完整朗诵 & 导出 MP4**：进入已生成的古诗课堂，默认展示「完整朗诵」主舞台，可一键切换「课件讲解」，右下角可随时点击「问先生」发起当前诗句上下文答疑，并支持点击「下载完整 MP4」导出成片。
