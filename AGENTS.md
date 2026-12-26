# AGENTS.md

笔记应用前端。Vue 3 + Vite + Pinia + Vue Router（hash 模式）+ Less，图标用 FontAwesome。前后端分离，后端仓库在 `../notes`（Slim 4 + PHP 8.5，2026-12-19 重写）。

## 常用命令

```sh
npm install       # 安装依赖
npm run dev       # 启动开发服务器
npm run build     # 生产构建
npm run lint      # ESLint 检查并自动修复
npm run format    # Prettier 格式化 src/
```

## 环境配置

- `.env`（参考 `.env.example`）中 `VITE_API_URL` 指向后端地址，默认 `http://localhost:8000`，仅本地开发用。
- `.env.production` 是 `npm run build` 自动加载的生产 API 地址（`https://note-api.moeyuan.com`，阿里云服务器）。
- `vite.config.js` 没有配置代理，`src/lib/api.js` 直接用绝对地址拼接请求，跨域靠后端 CORS 白名单放行（后端 `CORS_ORIGINS` 需包含本站域名）。

## 部署（Cloudflare Pages，直传）

```sh
npm run deploy    # = npm run build + wrangler pages deploy dist --project-name=frontend
```

- Pages 项目名 `frontend`，线上域名 `note.oklapzlj.com` / `note-cf0.pages.dev`；wrangler 需已登录（`npx wrangler whoami` 检查）。
- 路由是 hash 模式，静态托管无需 SPA 回退配置。
- **顺序警告**：前端包与后端接口契约强绑定。后端大版本升级时，必须先部署后端再 `npm run deploy`，否则线上前端会大面积报错。
- 后端新版的 `CORS_ORIGINS` 生产值需包含 `https://note.oklapzlj.com,https://note-cf0.pages.dev`。

## 目录结构

- `src/lib/api.js` — 全部后端调用集中在此，新接口必须先在这里加方法，组件里通过 `API.xxx.yyy()` 调用
- `src/lib/verify.js` — 表单校验辅助函数
- `src/lib/otpUri.js` — otpauth:// 链接解析与 Base32 归一化（验证器录入用，纯函数）
- `src/views/` — `HomeView`（登录）、`NotesView`、`CategoriesView`、`ChangePasswordView`、`OtpView`（验证器）
- `src/components/` — `CategoryTree`、`TreeItem`、`FormEditor` 及脚手架 icons
- `src/router/index.js` — hash 模式路由，新页面用 `() => import(...)` 懒加载
- `src/stores/` — Pinia（目前仅有脚手架示例 `counter.js`）

## API 封装约定

- `api.js` 的 `request()` 基于 XMLHttpRequest，默认 POST + JSON，`{ method: 'GET' }` 时自动拼 query string（后端 `/note/search`、`/otp/list`、`/otp/secret` 是 GET）。
- **认证**：登录成功后 token 自动存 localStorage（key `token`），后续请求带 `Authorization: Bearer <token>`；`user.changePassword` 成功后会自动清 token（后端吊销了全部 token，必须重新登录）。
- **统一响应契约**：后端返回 `{code, msg, data}`。`code !== 0` 即 reject `Error(msg)`（`err.code` 可用）；`code === 401` 时自动清 token 并跳回登录页（`#/`）。
- 新接口先在 `api.js` 的 `API` 对象里加方法，组件里通过 `API.xxx.yyy()` 调用。

## 代码风格

- 无分号、单引号、2 空格缩进。
- 单文件组件：`<template>` / `<script setup>` 或 `<script>` / `<style lang="less" scoped>`；全局样式放 `src/assets/main.css`。

## 安全约定（XSS，2026-12-19 起强制）

- 任何用户内容进 `v-html` 前必须先过 `escapeHtml()`（NotesView 内有实现）或 `DOMPurify.sanitize()`（markdown 渲染用它）。搜索高亮 `highlightText` 已内置转义，勿改回直接拼接。
- `window.confirm`/`alert` 在 ZCode 内嵌浏览器里会被吞掉或阻塞——自动化测试时用 `window.confirm = () => true` 跳过。

## 注意事项 / 已知状态

- 后端已于 2026-12-19 重写为 Slim 4（见 `../notes/AGENTS.md`），旧 `/change_password`、client-id 机制已废弃；改密码前后端字段是 `old_password` / `new_password` / `confirm_password`。
- 搜索已接入后端 GET `/note/search`（防抖 300ms 保留），旧的纯客户端搜索已删除。
- 分类移动后端已支持（`/category/move`，含防环），前端 CategoryTree 菜单尚未挂「移动到…」入口，属待办。
- 验证器（2026-12-26）：NotesView 左栏「验证器」按钮进 `OtpView`（路由 `/otp`）。TOTP 验证码由后端算好下发（`API.otp.list()` 返回 code + expires_in），前端只做本地每秒倒计时、归零整表重拉；secret 不下发前端，查看走 `API.otp.secret(id)`。粘贴 otpauth:// 链接在前端 `otpUri.js` 解析。二维码展示属二期（需引 npm QR 库）。
- 未登录访问任何页面会被 `api.js` 的 401 处理拉回登录页，属预期行为。
