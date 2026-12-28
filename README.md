<div align="center">

<img src="./public/shijing-logo-horizontal.svg" alt="诗境 Shijing Scroll" height="56" />

### 一诗一境 · 古诗词多智能体声画互动课堂与沉浸式导读平台

[![Next.js](https://img.shields.io/badge/Next.js-16-26211C?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-2F5E47?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-2F5E47?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-8C3B2B?style=flat-square&logo=postgresql)](https://www.postgresql.org/)
[![License](https://img.shields.io/badge/License-MIT-8C3B2B?style=flat-square)](./LICENSE)

</div>

---

## 项目简介

**诗境（Shijing Scroll）** 是一个面向中国古诗词学习的**多智能体声画互动课堂与沉浸式人文导读平台**。项目围绕「选诗 → 策划分镜 → 声画成片 → 沉浸朗诵 → 逐句精讲 → 诗人对话 → 舆图溯源 → 书斋沉淀」完整闭环，将大语言模型、图生视频、指令驱动语音合成与 38 万+ 篇中华古诗词库融合在统一的宋代宣纸松烟绿视觉体系中。

---

## 核心功能

| 模块 | 路由 | 功能说明 |
| --- | --- | --- |
| **山水长卷首页** | `/` | 宣纸山水长卷入口，内置全局古风雅乐播放与语音自动避让（Ducking） |
| **选诗与生成预览** | `/poems`、`/generation-preview` | 接入 38 万+ 篇 PostgreSQL 诗词库与手动录诗；实时流式预览课程策划、分镜首帧图（Seedream）与动态镜头视频（Seedance / Wan），支持单镜重试 |
| **双模态诗词课堂** | `/classroom/[id]` | 支持 **「完整朗诵」**（指令驱动情感韵律配音、格律停连、入画留白、MP4/SRT 导出）与 **「课件讲解」** 无缝切换；右侧集成宣纸风「笔记 / 对话」栏 |
| **多智能体伴学** | 课堂内 | **云间先生**（女声苏瑶 / 男声月白双音色伴读精讲）、**墨团**（无课件隐私读取的轻陪伴助手）、**圆桌讨论**（多角色实时互动） |
| **诗人对话与列传** | `/poets/chat`、`/poets` | 十位历代诗人多轮深聊，结合 `poetry_library` 轻量 RAG 检索与「回答依据」抽屉，减少史实与诗句幻觉 |
| **飞花令** | `/feihualing` | 经典诗库 + 30 万+ 全库兜底校验，支持规范标点与常见异体字判定 |
| **诗境舆图** | `/map` | 交互式水墨中国舆图，支持诗句地理意象解析、古今地名对照、风物图集浏览及课堂一键直达 |
| **我的书斋与广场** | `/mine`、`/plaza` | 个人作品与札记管理、进行中任务删除、未完成分镜素材一键「补齐素材」、作品公开发布与广场浏览 |
| **管理后台** | `/admin/*` | 严格管理员 RBAC 鉴权：AI 对话可观测日志（`/admin/ai-logs`）、用户管理（`/admin/users`）、作品管理（`/admin/publications`）、舆图风物图审核（`/admin/geography`） |

---

## 多智能体分工与边界

| 角色 | 职责定位 | 知识依据与权限边界 |
| --- | --- | --- |
| **云间先生** | 课堂主讲与伴读导师 | 读取当前课堂课件、原诗原文与分镜语境，提供逐句精讲、背景梳理与舆图跳转 |
| **墨团** | 轻量陪伴小书童 | 严格隔离课件与用户隐私（Zod `.strict()` 校验），仅做轻答疑与启发引导，深讲转交云间先生 |
| **圆桌讨论** | 课堂多角色互动讨论 | 围绕当前课件页面开展多轮问答与思辨，由后端多智能体运行时统一编排 |
| **十位诗人** | 跨时空人物深聊 | 基于 `poetry_library` 数据库实时检索原诗与人物档案，输出带「回答依据」的可追溯回复 |

详见 [docs/agent-boundaries.md](./docs/agent-boundaries.md)。

---

## 本地快速启动

### 1. 环境准备
- **Node.js** `>= 20` 与 **pnpm**
- **PostgreSQL** `>= 16`（推荐 18）
- **FFmpeg**（用于「完整朗诵」MP4 合成导出，可选）

### 2. 安装依赖
```bash
pnpm install
```

### 3. 配置环境变量
在项目根目录创建 `.env.local`（已被 `.gitignore` 忽略，请勿提交真实密钥）：

```env
OPENMAIC_POETRY_HOME=true
DATABASE_URL=postgres://postgres:YOUR_PASSWORD@127.0.0.1:55433/postgres
OPENMAIC_CONFIG=./poetry-model-config.yml

# 模型服务 API Keys（按需填写）
DEEPSEEK_API_KEY=your_deepseek_key
IMAGE_SEEDREAM_API_KEY=your_volcengine_ark_key
VIDEO_SEEDANCE_API_KEY=your_volcengine_ark_key
VIDEO_WAN_API_KEY=your_dashscope_key
AMAP_WEB_KEY=your_amap_key
```

示例模型槽位配置（`OPENMAIC_CONFIG` 指向的 YAML 文件）：

```yaml
providers:
  deepseek:
    preset: deepseek
    apiKey: ${DEEPSEEK_API_KEY}
    baseUrl: https://api.deepseek.com/v1
    models: [deepseek-flash]
  seedream:
    preset: seedream
    apiKey: ${IMAGE_SEEDREAM_API_KEY}
    baseUrl: https://ark.cn-beijing.volces.com
    models: [doubao-seedream-4-0-250828]
  seedance:
    preset: seedance
    apiKey: ${VIDEO_SEEDANCE_API_KEY}
    baseUrl: https://ark.cn-beijing.volces.com
    models: [doubao-seedance-1-0-pro-fast-251015]
  qwen-tts:
    preset: qwen-tts
    apiKey: ${VIDEO_WAN_API_KEY}
    baseUrl: https://dashscope.aliyuncs.com/api/v1
    models: [qwen3-tts-flash]
slots:
  course.outline: deepseek:deepseek-flash
  course.content: deepseek:deepseek-flash
  course.actions: deepseek:deepseek-flash
  classroom: deepseek:deepseek-flash
  image: seedream:doubao-seedream-4-0-250828
  video: seedance:doubao-seedance-1-0-pro-fast-251015
  tts: qwen-tts:qwen3-tts-flash
```

### 4. 启动服务
先启动 PostgreSQL，再启动 Next.js 开发服务：

```bash
pnpm dev
```

启动后访问 `http://localhost:3000`。

Windows 本机日常体验可以使用预编译的用户版，复用现有 PostgreSQL 数据库：

```powershell
.\start-shijing-user.ps1 -Rebuild
```

首次构建需要等待完成；之后直接运行 `.\start-shijing-user.ps1` 复用构建，修改代码后加 `-Rebuild` 更新。用户版与开发版的编译产物分开存放。若开发服务仍占用 3000，可用 `-Port 3001` 同时预览；用户版运行时修改源代码不会自动更新页面。

### 5. 常用校验命令
```bash
# 运行诗境模块单元测试
pnpm vitest run tests/poetry/

# 运行 ESLint
pnpm lint
```

---

## 目录结构（核心模块）

```text
├── app/
│   ├── poetry-home.tsx            # 诗境长卷首页
│   ├── poems/                     # 选诗与 38 万+ 诗库检索
│   ├── generation-preview/        # 流式课程策划与分镜生图/生视频预览
│   ├── classroom/[id]/            # 双模态诗词课堂（完整朗诵 + 课件讲解）
│   ├── poets/                     # 诗人列传与十位诗人 AI 对话
│   ├── feihualing/                # 飞花令对诗
│   ├── map/                       # 诗境舆图
│   ├── mine/ & plaza/             # 我的书斋与作品广场
│   └── admin/                     # AI 日志、用户、作品与风物图管理后台
├── components/
│   ├── poetry/                    # 朗诵舞台、墨团、舆图、导航、雅乐、札记等组件
│   ├── roundtable/                # 云间先生伴读与圆桌讨论组件
│   └── chat/                      # 课堂右侧宣纸风「笔记 / 对话」面板
├── lib/
│   ├── poetry/                    # 策划 Schema、成片清单、韵律指令引擎、飞花令等
│   ├── media/                     # Seedream / Seedance / Wan 等音视频适配器
│   ├── audio/                     # Qwen3-TTS 指令合成与音色解析
│   └── server/                    # 生成引擎、RAG 检索、AI 日志与权限鉴权
└── tests/poetry/                  # 诗境核心单元测试套件
```

---

## 致谢与开源协议

本项目基于开源多智能体互动课堂框架 **OpenMAIC** 进行深度定制与二次开发，遵循 [MIT License](./LICENSE) 开源协议。
