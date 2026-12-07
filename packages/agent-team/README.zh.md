# @contexera/dsh-agent-team

[English](README.md) | 中文

每个 DSH home 下单宿主机 Agent Team 的 Host 权威实现。`ctx.agentTeam` 负责只追加 SQLite 操作账本、协作投影、Member 与 Team manager 生命周期、Attention/Inbox 推导，以及通过安全边界下发的有界 Agent 通知。

## 入口与边界

- **源码入口：** `src/index.ts`（Host 服务、生命周期、`@Remote(...)` 适配）、`src/ledger.ts`（持久化提交、回放校验、投影）、`src/spec.ts`（操作 schema）、`src/invariant.ts`（提交后回放校验伴随插件）、`src/types.ts`（公共类型）。
- **发布子路径：** 根 `package.json` 的 `exports` 暴露 `/host`、`/invariant`、`/remote`、`/types`、`/sqlite-backend`、`/webhook`、`/webhook-ingress` 及共享辅助子路径（`/mentions`、`/human-settings`、`/member-tool-grants`、`/worker-settings`、`/member-skills`、`/recovery-hints`）。
- **运行时技能：** 内置只读 Member 技能位于 `core-skills/`，manager 技能位于 `manager-skills/`（由 `npm run check:core-skills` 门禁校验）。
- **组合约束：** 复用 Host 既有单例提供者（`workspaceRegistry`、`agents`、`agentDefaultModel`、`agentPresets`、`tools`、`tokenMeter`、`sessionProjections`、`sessionPersistence`），不替换它们；preset 行必须在执行时动态解析 `ctx.agentTeam`，不得静态注入。

## 权威文档

一项事实只在一处维护，完整契约请查阅：

- [Host 权威](../../docs/architecture/host-authority.zh.md) — 账本规则版本、回放、生命周期、通知、恢复、投影与变更流。
- [包归属](../../docs/architecture/package-ownership.zh.md) — 模块地图与包边界。
- [工具与 preset](../../docs/architecture/tools-and-preset.zh.md) — `team-member` / `team-manager` preset 隔离、工具授权与技能根。
- [Workspace 与 Session 存储](../../docs/architecture/workspace-session-storage.zh.md) — 存储复用与 Team manager Session 生命周期。
- [协作契约](../../docs/team-collaboration/README.zh.md) — Thread/Task/Claim 规则、变更围栏、Attention 与记忆预算。

## 已知限制

- **单 Host 写入者：** 不支持多进程并发写入同一 DSH home，提交串行化仅在进程内有效。
- **永久账本：** M1 不提供快照或账本压缩路径，存储随已提交操作增长。
- **无远端 Provider 接缝：** 能力定义与唯一实现保持合一，直到出现第二个真实 Provider。
- **无自定义 Session 迁移：** Member Session 复用 Harness Session 持久化及其已发布格式迁移链。
