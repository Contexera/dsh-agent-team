# DSH 0.4.0-rc.1 适配方案与决策边界

**基线与目标**
- 上次认证基线：DSH `0.3.0-rc.1`（认证至 `0.3.0-rc.2`，声明范围 `>=0.3.0-rc.1 <0.3.1`，Team `0.3.1`）。
- 目标版本：DSH `0.4.0-rc.1`（tag `dsh-v0.4.0-rc.1`，commit `a27af8b272`；npm `latest` 和 `next` 均指向 `0.4.0-rc.1`）。
- 兼容策略：按 §4 原子移动 `engines.dsh` 与全部 `@deepseek-ai/dsh-*` peers 至 `>=0.4.0-rc.1 <0.4.1`，不维护跨代兼容分支；DSH `0.3.0` 用户留在 Team `0.3.1`。

## 1. 必须适配的上游破坏性变更

1. **Typert 生成器入口重构**：`packages/typert/generator/src/{analyzer,emitter}.ts` 移至 `compiler/analyzer.ts` 与 `emit/emitter.ts`，改从公共入口 `packages/typert/generator/src/index.ts` 导入 `{ WorkspaceAnalyzer, FaceModelEmitter }`。
2. **Workspace v3 多目录环境模型**：`Workspace.path` 与 `Workspace.status()` 移除，改为 `workspace.defaultEnvironmentId` + `ctx.workspaceRegistry.environments`（`mainDirectory()`、`get()`、`unavailable()`）。
   - Host 统一经由辅助函数读取主目录与全部目录列表；`deepestWorkspaceForPath` 匹配 Workspace 环境的全部目录（兼容多目录工作区下的 live cwd 识别）。
   - `ManagerSessionRuntime` 用 `environments.unavailable([mainResource])` 替换 `workspace.status()`，与上游可用性语义完全一致。
3. **压缩引擎接口与事件迁移**：
   - `agent/request-error` 移除，改为 `agent/request-finish` 并检查 `reason.kind === 'error' || reason.kind === 'aborted'`。
   - `BasicCompactionEngine.summarize` 入参改为 `SummarizationInput`（`messages: readonly RequestMessage[]` + `inputTokens: number`）。
   - `MemberCompactionEngine` 适配 `SummarizationInput`，传递与 `maxTokens` 匹配的 `minSummaryTokens`，并仅在外层压缩事务真正因摘要失败而中止时才打开 `degradedRoutes` 熔断，以免阻断上游 `region.ts` 新增的工具结果截断与最旧消息省略重试闭环。
4. **`MessageSourceMap` 声明目标迁移**：全部 5 处 `declare module '@deepseek-ai/dsh-llm'` 迁移至 `declare module '@deepseek-ai/dsh-llm/types'`，避免与 0.4.0 内部声明冲突导致类型静默丢失。
5. **Cordis 4.3.0 关联服务键名**：Client `inject` / `ctx.inject` 及测试中 `remote.models` / `remote.settings` / `remote.agentTeam` 迁移为 `:` 分隔符，不依赖临时 P19 兼容层。
6. **Subagent 移除 `outputSchema`**：移除 `worker-runtime.ts` 与 `worker-composition.spec.ts` 中已废弃的 `capabilities.outputSchema`。
7. **`Agent` 接口新增 `wake`**：同步测试桩（4 处测试文件）。

## 2. 顺手落地的上游驱动简化

1. **删除手动输出上限夹紧与粘性 header 恢复绕行（`member-compaction.ts`）**：
   - DSH `0.4.0-rc.1` 的 `LlmService.stream()` 已内置 `fitOutputCap`（仅作用于适配器发出的请求，不污染 `request/header`，留出 1/4 剩余空间上限 32,768 tokens），且 `BasicCompactionEngine` 的 `agent/request-finish` 会对在调低上限处被截断的回复自动压缩重发。
   - 删除 `loggedClamp`、`preparedClamp`、`OutputClamp` 与手动 `memberOutputTokens` 夹紧逻辑，消除双重夹紧、header 污染、取消泄漏与无上限路由死锁风险。
2. **复用 `SummarizationInput.inputTokens` 与上游 `fittedOutputCap` 规则（`member-compaction-engine.ts`）**：
   - `canHoldSummary` 与 `BasicCompactionEngine` 的真实输出空间规则对齐，避免 `canHoldSummary` 误判后被 `summarizeWithLlm` 的 `SummaryTooLargeError` 立刻拒绝。
3. **清理失效的 `dsh-client-ui-input-trigger` 注入与 peer**：
   - Team Client 自移除自研成员输入框后已不再消费该包，且 0.4.0 将其拆分为 `dsh-client-input-trigger` + `dsh-client-ui-input-trigger`，从 `package.json` 的 `dsh.client.inject` 与 `peerDependencies` 中移除死依赖。

## 3. 留待后续独立推进的机会

- **侧边栏未读角标**：0.4.0 `ui-sidebar` 新增 `sidebar.panellist.trailing` 插槽，后续可用于在普通模式侧栏的 Team 入口行直接展示未读数/待办标记。
- **多目录 Workspace 深度支持**：目前 `team_switch_workspace` 切至目标 Workspace 主目录，会话创建 Workspace 的附加目录由 DSH `dsh-session-environment` 自动授权；跨 Workspace 切换时同步切换目标 Workspace 附加目录及在 `team_view` / `team_overview` 展示全部附加目录可作为独立需求评估。
- **Cordis 4.3.0 `Fiber.signal` / `Fiber.task()`**：Host 与 `ManagerSessionRuntime` 当前维护手动 `AbortController` 与在途任务集合，可作为独立重构项逐步切换至 Fiber 原生任务跟踪。
- **永久删除会话联动（`workspace/session-stop`）**：0.4.0 新增永久删除工作区全部会话 API，后续可评估 Team 是否在 `workspace/session-stop` 释放归属句柄或明确拒绝删除活跃成员会话。
