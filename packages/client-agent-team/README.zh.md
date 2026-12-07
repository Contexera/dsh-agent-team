# @contexera/dsh-agent-team/client

[English](README.md) | 中文

Agent Team 的可选 Web 客户端。通过公开 Harness slot 与类型化 Host Remote 提供团队模式（项目、Main stream、Thread、任务板、收件箱、Team manager 与团队设置），不持有并行 Team 数据或未读权威。

## 组合边界

- **入口：** `src/index.ts`（Node 加载器注册）、`src/client/index.ts`（浏览器插件，挂载 `@contexera/dsh-agent-team/remote` 与公开 slot）。
- **Slot 规则（由 `npm run check:guardrails` 强制检查）：** 所有 `ctx.slots.register(...)` 必须包裹在 `ctx.slots.inject(...)` 内；不得重声明 `sidebar.workspaces.directoryFlow`；不得导入 Host 内部子路径（仅通过 `@contexera/dsh-agent-team/remote` 与公共类型通信）。
- **权威约束：** 持久化 UI 变更保持非乐观更新，等待 Host 确认并回读投影（配合 `ctx.remote.$stream()` 的作用域 `changes` 失效流）。浏览器仅持久化视图导航位置。

## 权威文档

- [Client 与 Remote](../../docs/architecture/client-and-remote.zh.md) — 类型化 Remote 契约、slot 组合与数据/展示边界。
- [前端设计体系](../../docs/frontend-design/README.zh.md) — 设计语言、布局、组件契约、时间线滚动、侧边栏与无障碍规范。
- [E2E 浏览器通道](../../docs/development/e2e-lanes.zh.md) — 定向与全量 Chromium 验收通道。

## 开发命令

在仓库根目录执行检查：

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
npm run preview:ui
```

`test:browser` 运行确定性、无凭据的组装 Web 验收旅程；`preview:ui` 在禁用模型流式输出下加载隔离的 Host 夹具状态；仅在需要真实凭据的实时 Agent 交互时使用 `npm run preview`。
