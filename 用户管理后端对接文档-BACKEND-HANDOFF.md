# 诗境 (Shijing) · 用户管理后端对接与架构说明

这份文档面向负责**用户管理后端 / 鉴权中心 / 管理后台**的同事，说明当前项目已经打通的身份层架构、数据库表结构、前端依赖的 API 契约，以及如何直接扩展或替换为独立后端服务。

---

## 一、核心架构：为什么前端和业务代码不用你大改

整个「诗境」应用（首页书斋、选诗生成、分镜生图/生视频、课堂主舞台、完整朗诵 MP4 导出、云间先生问答）已经统一接入了底层的 **多租户归属层（`lib/server/identity/`）**：

- 每个请求在服务端都会被解析为一个标准身份 `OwnerPrincipal`：
  - **已登录用户**：`kind = 'user'`，`ownerId = "user:<userId>"`
  - **游客访问**：`kind = 'anonymous'`，`ownerId = "anon:<uuid>"`（由内置游客 Cookie 自动维护）
- 所有核心业务接口（`/api/stages/*`、`/api/persistence/*`、`/api/generation-runs/*`、`/api/poetry/film/export`、`/api/chat/*` 等）都已经自动按 `ownerId` 做了严格数据隔离。
- 身份插件注册点在 `instrumentation.ts`（服务启动时注册 `shijingSessionAuthMethod`，开启 `anonymousFallback: true` 允许游客免登录体验）。

> **结论**：你负责用户管理后端时，无论是**直接在当前 Next.js + PostgreSQL 中扩展**，还是**用独立服务（Java / Go / Python / Node）实现用户中心**，只要保持下面的接口契约与 `ownerId` 规则，整套前端与视频生成业务即可无缝运行。

---

## 二、当前已落地的核心代码位置

| 模块 | 文件路径 | 说明 |
| --- | --- | --- |
| 服务端认证核心 & `OwnerAuthMethod` | `lib/server/shijing-auth.ts` | 建表、密码哈希（`scrypt` 随机盐）、会话签发/校验/撤销、作品统计 |
| 启动注册点 | `instrumentation.ts` | 启动时注册 `shijingSessionAuthMethod` + 游客回落模式 |
| 当前身份查询 | `app/api/auth/me/route.ts` | 返回当前是游客还是已登录用户、作品数、待认领游客作品数 |
| 注册接口 | `app/api/auth/register/route.ts` | 用户名 + 密码 + 可选昵称注册，签发 `shijing_session` Cookie |
| 登录接口 | `app/api/auth/login/route.ts` | 校验凭证并签发 `shijing_session` Cookie |
| 登出接口 | `app/api/auth/logout/route.ts` | 删除服务端会话并清除 Cookie，回落游客模式 |
| 游客作品一键并入 | `app/api/identity/claim/route.ts` | 内置接口，把当前浏览器的 `anon:<uuid>` 创作全部原子迁移到 `user:<id>` |
| 前端状态管理 | `lib/store/shijing-auth.ts` | Zustand 全局登录态（`useShijingAuth`） |
| 前端登录/注册/切换弹窗 | `components/poetry/auth-menu.tsx` | 挂载在首页、选诗页、课堂顶栏的国风账号入口 |

---

## 三、PostgreSQL 数据库表结构

### 1. 用户与会话表（当前自动创建于 `lib/server/shijing-auth.ts`）

```sql
CREATE TABLE IF NOT EXISTS shijing_users (
  id            TEXT PRIMARY KEY,              -- 例如 usr_xxxxxxxxxxxx
  username      TEXT NOT NULL UNIQUE,          -- 规范化小写用户名
  display_name  TEXT NOT NULL,                 -- 展示昵称
  password_hash TEXT NOT NULL,                 -- scrypt$<saltHex>$<hashHex>
  avatar        TEXT NOT NULL DEFAULT '/poetry/characters/learner/scholar-avatar-left.png',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shijing_sessions (
  token_hash    TEXT PRIMARY KEY,              -- SHA-256(shijing_session cookie)
  user_id       TEXT NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at    TIMESTAMPTZ NOT NULL           -- 默认 30 天
);

CREATE INDEX IF NOT EXISTS idx_shijing_sessions_user_id ON shijing_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_shijing_sessions_expires_at ON shijing_sessions(expires_at);
```

### 2. 业务数据归属关系（写管理后台统计/查询时可直接关联）

业务表的归属字段统一为 `owner_id`：
- 正式用户：`owner_id = 'user:' || shijing_users.id`
- 游客：`owner_id LIKE 'anon:%'`

常见可关联查询的业务表：
- `stage_meta`：用户创作的古诗课堂列表（字段含 `id`, `owner_id`, `title`, `created_at`, `deleted_at`）
- `generation_runs`：古诗/视频生成任务记录（含状态、耗时、失败原因，可用于配额/成本统计）
- `assets`：生图、生视频、音频等媒体资产（可用于存储空间统计）

---

## 四、前端依赖的标准 HTTP 接口契约

前端 `lib/store/shijing-auth.ts` 与 `components/poetry/auth-menu.tsx` 依赖以下 5 个接口：

### 1. `GET /api/auth/me`
查询当前浏览器的登录状态与待认领游客作品数。
- **Response `200`**:
```json
{
  "mode": "user",
  "ownerId": "user:usr_xxxx",
  "user": {
    "id": "usr_xxxx",
    "username": "qingshanke",
    "displayName": "青衫客",
    "avatar": "/poetry/characters/learner/scholar-avatar-left.png",
    "createdAt": "2026-11-25T08:00:00.000Z"
  },
  "courseCount": 3,
  "pendingClaim": {
    "fromOwnerId": "anon:4f5f3923-...",
    "courseCount": 1
  }
}
```
> 未登录游客时返回：`mode: "guest"`、`ownerId: "anon:..."`、`user: null`、`pendingClaim: null`。

### 2. `POST /api/auth/register`
- **Request Body**:
```json
{
  "username": "qingshanke",
  "password": "password123",
  "displayName": "青衫客"
}
```
- **Response `201`**: 返回同 `GET /api/auth/me` 结构，同时通过 `Set-Cookie` 写入 `shijing_session=<64位hex>; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`。
- **错误响应**: `409`（用户名已存在）/ `400`（格式不合法），格式 `{ "error": "中文错误提示" }`。

### 3. `POST /api/auth/login`
- **Request Body**: `{ "username": "qingshanke", "password": "password123" }`
- **Response `200`**: 返回同 `GET /api/auth/me` 结构，同时写入 `shijing_session` Cookie。
- **错误响应**: `401` `{ "error": "用户名或密码不正确。" }`。

### 4. `POST /api/auth/logout`
- **Response `200`**: `{ "ok": true }`，撤销服务端会话并通过 `Set-Cookie` 清除 `shijing_session`（`Max-Age=0`）。

### 5. `POST /api/identity/claim`（内置）
- **Request Body**: `{}`（由当前请求的 `shijing_session` + 游客 Cookie 自动确定源和目标）
- **作用**：把当前浏览器游客名下的所有古诗课堂、生成记录、素材、问答记录一次性迁移至当前登录用户，并清除游客 Cookie。

---

## 五、如果你要用独立后端（Java / Go / Python / Node）接管

完全支持，且只需改 **2 个地方**：
1. **代理或重写 `app/api/auth/{me,register,login,logout}/route.ts`**：转发到你的用户中心接口，保持上述 JSON 结构与 `HttpOnly` Cookie 不变。
2. **修改 `lib/server/shijing-auth.ts` 里的 `shijingSessionAuthMethod`**：
   - `authenticate(req)` 和 `authenticateFromContext()` 改为校验你的 JWT 或调用你的会话内省接口；
   - 校验通过返回 `{ status: 'authenticated', principal: { ownerId: 'user:' + user.id, kind: 'user', roles: new Set(['course:publish']), assurance: 'verified', channel: 'web' } }`；
   - 未带登录态返回 `{ status: 'not-applicable' }`（系统自动回落游客模式）。

---

## 六、推荐后端同事优先扩展的管理能力

1. **用户表扩展字段**：`role`（`user` / `admin`）、`status`（`active` / `disabled`）、`daily_generation_quota`（每日可生成古诗/视频次数）、`last_login_at`。
2. **账号封禁与踢下线**：将用户 `status` 设为 `disabled` 并删除 `shijing_sessions` 中对应 `user_id` 的所有记录即可立即失效。
3. **管理后台接口（`/api/admin/users/*`）**：
   - 分页查询用户列表（关联 `stage_meta` 统计作品数、关联 `generation_runs` 统计调用次数）
   - 重置密码 / 修改昵称与配额 / 启用与禁用账号
   - 清理过期游客数据与过期 `shijing_sessions`
4. **安全合规注意点**：
   - 请勿在 `lib/server/identity/` 之外直接读取游客 Cookie 名（仓库有自动化边界守卫测试 `tests/server/identity/cookie-guard.test.ts`）。
   - 改完后可运行 `pnpm test tests/server/identity/cookie-guard.test.ts tests/poetry/shijing-auth.test.ts` 验证安全边界不破坏。
