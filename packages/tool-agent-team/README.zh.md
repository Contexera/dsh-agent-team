# @contexera/dsh-agent-team/tools

[English](README.md) | 中文

面向模型的 Agent Team 工具层，包含 Member 协作工具与 Host 持有的 Team manager 工具。本包仅在调用方 Agent 的 preset 作用域中注册工具，并在执行时动态解析 `ctx.agentTeam`；不提供或替换 Host 服务，也不暴露面向模型的上下文/压缩工具。

## 工具清单

| Preset | 通过 `only` 声明的工具 | 源码 |
| --- | --- | --- |
| `team-member` | `team_view`、`team_inbox`、`team_thread`、`team_message`、`team_task`、`team_attention`、`team_dm`、`team_subscription`、`team_reminder`、`team_switch_workspace`、`team_worker`（仅在 Host Worker 开关开启时声明） | `src/member-tools.ts`、`src/subscription.ts`、`src/worker-tool.ts` |
| `team-manager` | `team_overview`、`team_models`、`member_create`、`member_update`、`member_state`、`member_workspace`、`project_create`、`project_owner`、`project_update` | `src/manager-tools.ts` |

## 组合约束

- 必须挂载在隔离 preset 内（`cordis.patch.yml` 的 `isolate: { agentPresets: true }`）、位于 `dsh-tools` 之后，并显式声明 `only` 白名单（由 `npm run check:guardrails` 与 `shipping.spec.ts` 强制检查）。
- 仅静态注入 `tools`；从实时 Agent 上下文解析 `agentTeam`，避免 Host 启动恢复阶段出现依赖环。
- `only` 中的未知工具名会直接拒绝而不会静默跳过；manager 工具在工具入口与账本串行段内双重校验当前 manager Agent 身份。

## 权威文档

- [工具与 preset](../../docs/architecture/tools-and-preset.zh.md) — preset 组合、工具策略/授权与 manager 隔离。
- [协作工具契约](../../docs/team-collaboration/tools.zh.md) — 各工具调用契约、可选参数槽位与渲染规则。
- [边界与变更围栏](../../docs/team-collaboration/boundaries.zh.md) — 写令牌、未读校验与拒绝恢复。
