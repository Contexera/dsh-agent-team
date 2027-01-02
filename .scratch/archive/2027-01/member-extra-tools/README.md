# #163 · 按成员分配额外工具

**状态**　已归档（2027-01-02）。五票实现与集成审查通过，完整浏览器验收 25/25；Human 体验验收未在本工作项内完成，改在其他环境继续评审。**最后核对**　2027-01-02。**默认验收人**　Human（仓库维护者）。

目标是让需要外部工具的成员拿到指定能力，让其他成员少付工具定义的上下文成本。问题来自 [#163](https://github.com/Contexera/dsh-agent-team/issues/163)，以 Team 0.4.0（`70425200`）与 DSH 0.4.0-rc.1（`a27af8b272`）为基线。

## 当前进度

[规格](spec.md) §1 是 Human 已确认的产品行为。§2–7 是建议的交互、实现和验收路径。依据见[历史](materials/history.md)、[存储核查](materials/storage.md)、[DSH 插件](materials/mcp.md)与[可复跑实验](materials/experiments.md)。优先复用 DSH 原生 loader，详见 [MCP 复用验证](materials/mcp.md)。未授权提交、推送或发布。

五张票按依赖编号，MCP 映射先于使用它的服务订阅。五张票均已实现，见[集成审查](reviews/01-member-extra-tools.md)。升级与回退、真实 stdio、浏览器和脚本模型的证据各有边界，见报告。完整浏览器验收 25/25 通过。全仓有 4 项与基线一致的日期断言失败。待 Human 在隔离的 web-dev 环境核对分配、订阅、撤销与真实会话恢复。

| 票 | 交付 | 依赖 |
| --- | --- | --- |
| [01](issues/01-member-grants.md) | Web 可按人分配，安全升级 | 无，review |
| [02](issues/02-manager.md) | Manager 完成分配和诊断 | 01，review |
| [03](issues/03-mcp-loading.md) | MCP 发现与成员按需加载 | 01，review |
| [04](issues/04-service-subscriptions.md) | 服务订阅、重批和转固定清单 | 02、03，review |
| [05](issues/05-existing-sessions.md) | 存量会话收窄与恢复 | 01、03，review |

## 共同要求

- 开始前核对[仓库约束](../../../AGENTS.md)、[工作项规则](../../../AGENTS.md)和该票必读小节。每票交付一个可观察结果。各票的 Status 只描述信息和依赖是否齐备，本轮已授权实施。前置票交付后须复核实际接口再转 ready。
- Host 持有 Team 事实，Web 等待确认。使用 DSH 的公开接口，03 的原生 loader 复用按该票的打包约束执行，不改相邻仓库、普通会话、已发布默认值或真实用户配置。真实连接与模型调用需要独立的安全试验环境。
- 复验按[检查指引](../../../../docs/development/start-and-checks.md)先跑定向测试，再跑 `npm run check:guardrails`、`npm test`、`npm run typecheck`。有 UI 或预设影响时遵循[浏览器流程](../../../../docs/development/e2e-lanes.md)，先相关路径再完整 `npm run test:browser`，检查桌面及 390×844、键盘与焦点、冲突及恢复。报告观察结果、未验证项、风险与偏差。
- 讨论交付条件是五个结果、依赖、关键反例与验证入口可查。产品完成需各票验证通过，Human 在隔离的 web-dev 环境核对常规分配、持续授权、撤销与真实会话恢复，并更新对应维护文档。

## 正式文档出口

本次变更已更新 [工具与预设](../../../../docs/architecture/tools-and-preset.zh.md)、[Host 权威](../../../../docs/architecture/host-authority.zh.md)、[Client 与 Remote](../../../../docs/architecture/client-and-remote.zh.md)、对应英文页及 [CHANGELOG](../../../../CHANGELOG.md)。当前工作项不替代代码、测试或正式文档。
