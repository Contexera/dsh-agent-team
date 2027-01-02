# 审查 02 — member-extra-tools 复审

**结论：** Changes needed
**工作项：** [.scratch/archive/2027-01/member-extra-tools](../README.md)
**票据：** 整个工作项（[01](../issues/01-member-grants.md)–[05](../issues/05-existing-sessions.md)）
**对比范围：** `70425200..ad3fdc85`（基线 `70425200f74f9f002a5d1e29b41c45a69d50a6a9` → 交付提交 `ad3fdc85d5db2fa9a62c76c6b359000da1903b24`，108 个文件；当前 `HEAD` 为 `448a7554c6e638907c87ba05a4f1253f76e9bf5e`，含 1 笔与本工作项无关的后续提交，工作区干净）
**提交记录：**
- `ad3fdc85 feat: assign extra tools per member with on-demand MCP loading`（本次审查目标；89 个非 `.scratch/` 文件的 SHA-256 指纹为 `1ac3d375b97d2a166788a142ee0ac3bee6f12dd56828dac488adcff52b72d44e`，与[审查 01](01-member-extra-tools.md) 一致）
- `448a7554 refactor: drop cross-workspace count badge from agent rows`（`HEAD` 上的无关后续提交，已从对比范围排除；测试在当前 `HEAD` 执行）
**审查日期：** 2027-01-02

## 发现的问题

### High — `syncLoaders()` 在步前刷新时触发同步 `tools/change`，将当前 `ToolStep` 中未变更的活跃 MCP 工具与加载入口误标为 `withdrawn`

**位置：** [member-mcp-loader.ts:206-214](../../../../../packages/agent-team/src/member-mcp-loader.ts#L206-L214)、[member-mcp-loader.ts:248-252](../../../../../packages/agent-team/src/member-mcp-loader.ts#L248-L252)、[member-mcp-loader.ts:707-715](../../../../../packages/agent-team/src/member-mcp-loader.ts#L707-L715)、[member-mcp-loader.ts:780-787](../../../../../packages/agent-team/src/member-mcp-loader.ts#L780-L787)、[member-mcp-loader.ts:1020-1035](../../../../../packages/agent-team/src/member-mcp-loader.ts#L1020-L1035)、[member-tool-policy.ts:340-360](../../../../../packages/agent-team/src/member-tool-policy.ts#L340-L360)、[member-tool-policy.ts:520-565](../../../../../packages/agent-team/src/member-tool-policy.ts#L520-L565)、[index.ts:5518](../../../../../packages/agent-team/src/index.ts#L5518)
**证据：** 代码走查确认：
1. 每步进入时 `system-prompt/assemble` 先将 `current = context.toolStep`、`withdrawn.clear()`，随后 `agent/pre-step` 调用 `refreshMemberToolPolicyForStep` → `installMemberToolPolicy(..., refresh = true)` → `syncMemberTurn` → `syncLoaders`。
2. `syncLoaders()` 在遍历 `allServers` 之前先清空 `state.nativeLoaders.clear()` 与 `state.loaderNameToServer.clear()`；若某 eager 服务的 `offered` 发生变动（例如同服务另一工具注册或注销），`ensureEagerLoader` 调用 `unmountEagerLoader` 先 `state.eagerLoaders.delete(serverName)` 再 `existing.withdraw()`，同步发出 `tools/change`（挂载/卸载 `team_mcp_catalog` 同样同步发出 `tools/change`）。
3. `MemberToolPolicy` 的 `tools/change` 监听器立即遍历 `current.declarations` 调用 `ctx.tools.get(entry.name, scope)`。此时 `state.eagerLoaders` / `state.nativeLoaders` / `state.loaderNameToServer` 处于清空或切换中间态，`shouldDeclareTool` 返回 `false`，监听器将未变更的已加载工具和加载入口全部写入 `withdrawn`。`state.syncingLoaders = true` 仅阻止 `state.active.delete(...)`，未拦截 `withdrawn`。
4. 同理，`refresh = true` 时重建 eager loader 也会把已声明于 `current` 的旧 `loaderDef` 换掉，导致本步无法调用 `load_tools`。
**影响：** 成员已加载 MCP 工具 `tool_0`（或同时拥有原生服务 `nat` 工具），只要同 eager 服务的无关兄弟工具变化或截断目录开关 `team_mcp_catalog`，当步模型调用未变更的已声明工具或 `load_tools` 会被 `MemberToolPolicy` 的 guard 拒绝（`Tool "..." is not admitted for this Team Member`）。
**依据：** [spec.md](../spec.md) §5 第 3–4 项（底层变更时同步更新目录与激活状态、同活跃 Agent 内跨轮复用已核验活跃工具）及 [03-mcp-loading.md](../issues/03-mcp-loading.md)。
**最小修复建议：** 在 `syncLoaders()` 中先构建新的 `nativeLoaders` / `loaderNameToServer` 映射再原子替换；切换 eager loader 时在 `MemberToolPolicy` 中挂起 `syncMemberTurn` 期间的中间 `withdrawn` 判定，待 `syncMemberTurn` 与 `reverifyActive` 完成后统一重核一次 `current.declarations`；在 `refresh === true` 时避免替换仍被 `current` 声明且非空的 eager loader，并补充 `refreshMemberToolPolicyForStep` 针对既有 `ToolStep` 的回归测试。

### High — Manager `extraTools` 跨模式冲突字段被静默忽略，`subscribe` / `add` / `replace` 携带 `excludeToolNames` 会静默授予本应排除的工具

**位置：** [manager-extra-tools.ts:690-790](../../../../../packages/agent-team/src/manager-extra-tools.ts#L690-L790)、[manager-extra-tools.ts:990-1215](../../../../../packages/agent-team/src/manager-extra-tools.ts#L990-L1215)、[manager-tools.ts:436-449](../../../../../packages/tool-agent-team/src/manager-tools.ts#L436-L449)、[manager-tools.ts:550-565](../../../../../packages/tool-agent-team/src/manager-tools.ts#L550-L565)
**证据：** 代码走查确认：`member_create` 与 `member_update` 的 `extraTools` 使用扁平 schema，将 `grantRefs`、`previewRef`、`serviceId`、`excludeToolNames` 放在同一对象下，而后端未按 `mode` 拒绝无关字段：
- `resolveManagerExtraToolsWrite` 中 `clear` 未拒绝 `excludeToolNames`；`subscribe` / `reconfirm-subscription` / `unsubscribe-remove` 未拒绝 `grantRefs`、`previewRef`、`excludeToolNames`；`unsubscribe-keep-current` 未拒绝 `grantRefs`；`add` / `remove` / `replace` 未拒绝 `serviceId`、`excludeToolNames`。
- `buildSubscriptionPreview` 中 `subscribe` / `reconfirm` / `remove-group` 未拒绝 `excludeToolNames`。
**影响：** 当 Manager 试图执行“订阅 GitHub 但排除 `delete_repo`”而传入 `{ mode: 'subscribe', serviceId, excludeToolNames: ['mcp__github__delete_repo'], previewVersion }`（或在 `replace` / `previewSubscription(subscribe)` 中传 `excludeToolNames`）时，Host 不会拒绝参数冲突，而是静默丢弃 `excludeToolNames`，直接授予 `delete_repo` 及后续全部写操作。
**依据：** [spec.md](../spec.md) §1（“没有持续订阅减例外名单的第三种模式”）、§3 第 4 项（“参数冲突拒绝”）、[04-service-subscriptions.md](../issues/04-service-subscriptions.md) Boundaries。
**最小修复建议：** 在 `resolveManagerExtraToolsWrite` 入口和 `buildSubscriptionPreview` 中按 `mode` / `action` 显式校验允许字段集，任何不兼容字段非 `undefined` 时立即抛错拒绝，并补充跨模式冲突单测。

### Medium — `extraToolGrantPool` 损坏或 `syncMemberTurn` 抛错时，无额外工具基线回退失效

**位置：** [member-tool-policy.ts:272-310](../../../../../packages/agent-team/src/member-tool-policy.ts#L272-L310)、[member-tool-policy.ts:395-455](../../../../../packages/agent-team/src/member-tool-policy.ts#L395-L455)、[index.ts:1106-1135](../../../../../packages/agent-team/src/index.ts#L1106-L1135)
**证据：** 代码走查确认：`freezeMemberToolPolicyForTurn` 捕获 `readPolicy()`（即 `extraToolGrantPool()`）异常后，构造 `{ legacyShared: [], scoped: [] }` 并调用 `installMemberToolPolicy` 试图建立无额外工具基线。但 `installMemberToolPolicy` 在 `member.state === 'enabled'` 时仍无条件调用位于回退 `try/catch` 之外的 `this.deps.syncMemberTurn(...)`，而 `syncMemberMcpTurn`（`index.ts:1111`）再次调用 `this.extraToolGrantPool()` 并抛出同样异常，最终落入 `failTurn()` 在 `agent/pre-step` 拒绝整轮。此外，`syncMemberTurn` 自身抛出任何异常也会绕过 `member-tool-policy.ts:428-455` 的基线收窄兜底。
**影响：** profile 中 `extraToolGrantPool` 读取失败或损坏时，成员无法按规格退回无额外工具基线，而是整轮被阻断；实时 `reapplyMemberToolPolicy` 遇 `syncMemberTurn` 失败时也不会拆除旧的含授权限制。
**依据：** [spec.md](../spec.md) §4（“读不到有效授权时按历史规则收窄”）、§5 第 1 项（“应用失败先收窄至无额外工具的基线，连基线都无法建立时在请求前拒绝”）。
**最小修复建议：** 在 `syncMemberMcpTurn` 中当 `legacyNames` 与 `scopedNames` 均为空时跳过读取 `extraToolGrantPool()`（或捕获损坏并清理活跃 MCP 状态后返回空数组）；在 `installMemberToolPolicy` 中将 `syncMemberTurn` 纳入含额外工具应用的 `try/catch` 回退路径，失败时拆除旧限制、调用 `onMemberReleased` 并回退至 `baseline`。

### Medium — 省略 `extraToolSettingsFence` 时，`addMemberInternal` / `updateMemberInternal` 存在 TOCTOU，可将并发撤销、退役或转共享的 `grantId` 写入账本

**位置：** [index.ts:1174-1187](../../../../../packages/agent-team/src/index.ts#L1174-L1187)、[index.ts:2301-2348](../../../../../packages/agent-team/src/index.ts#L2301-L2348)、[index.ts:2852-2879](../../../../../packages/agent-team/src/index.ts#L2852-L2879)
**证据：** 代码走查确认：`addMember` 与 `updateMember` 的 `extraToolSettingsFence` 为可选字段。当调用方省略该字段提交 `extraToolGrantIds` 时，`resolveGrantWrite` 在进入 `serializeExtraToolWrite` 之前即针对旧池校验通过；`authorizeExtraToolWrite` 因 `fence === undefined && !changesSubscriptions` 未挂载提交期复核回调。若此时并发的 `mutateExtraToolGrants` 正在等待 `mutateHumanProfile` 完成撤销/退役/转共享，随后进入队列的成员写入仍会将已失效 `grantId` 落盘到账本（虽然运行时读模型会过滤，不会立即扩权）。
**影响：** 违反规格对串行写入时校验当前 profile 有效可分配标识的不变量，并在账本中留下已失效或已转共享的无效授权引用。
**依据：** [spec.md](../spec.md) §4（“新分配在串行写入时只接受当前 profile 下仍然有效的可分配批准标识”）、[01-member-grants.md](../issues/01-member-grants.md)。
**最小修复建议：** 在 `serializeExtraToolWrite` 内的提交前鉴权回调中，对所有非重放的 `extraToolGrantIds` 始终对照实时 `extraToolGrantPool()` 与 `baselineToolNames()` 复核，无论是否提供 `extraToolSettingsFence`。

### Medium — 动态基线冲突在成员装配处静默丢弃且未报告，并与回读及 Manager 批量选择脱节

**位置：** [member-tool-policy.ts:390-415](../../../../../packages/agent-team/src/member-tool-policy.ts#L390-L415)、[index.ts:1140-1161](../../../../../packages/agent-team/src/index.ts#L1140-L1161)、[manager-extra-tools.ts:302-366](../../../../../packages/agent-team/src/manager-extra-tools.ts#L302-L366)、[manager-extra-tools.ts:1179](../../../../../packages/agent-team/src/manager-extra-tools.ts#L1179)
**证据：** 代码走查确认：零活跃成员时若批准了自定义 preset 的动态基线工具，随后该成员激活时：
1. `installMemberToolPolicy` 虽通过 `isScopedExtraToolGrantCandidate(name, knownSet)` 排除该项，但未记录或输出任何冲突告警（`state.warnings` 仅记录 `capabilities.tools.allow` 的未知项）。
2. `resolveMemberExtraToolGrants` 未过滤 `baselineToolNames()`，导致 `buildManagerExtraToolsWriteReadback` 仍将该项报告为 `effectiveToolNames`，与运行时屏蔽及 `team_overview` 的 `blocked-by-baseline` 矛盾。
3. `queryManagerExtraTools` 对 `grant.isBaseline === true` 的 `pool-member` 项仍输出 `grantRef` 并纳入 `matchedSelectionRef`，提交该批量预览会在 `resolveGrantWrite` 整体失败。
**影响：** 动态基线冲突无诊断可见，Manager 写入回读误报已生效，批量选择整批失败。
**依据：** [spec.md](../spec.md) §5 第 2 项（“动态基线尚未确定时在成员装配处按真实绑定再排除并报告冲突”）、§3 第 4 项。
**最小修复建议：** 在 `installMemberToolPolicy` 中记录/告警被 `knownSet` 排除的 scoped 名称；在 `resolveMemberExtraToolGrants` 过滤 `baselineToolNames()`；在 `queryManagerExtraTools` 与 `resolveManagerExtraToolsWrite` 中对 `grant.isBaseline` 不输出 `grantRef` 并排除出 `assignableIds`。

### Medium — `in-history` 路由在 provider `usage` 锚点下压缩后未计入序列重置的工具缩减，导致误报 `post-compaction-over-budget` 死锁

**位置：** [member-compaction.ts:144](../../../../../packages/agent-team/src/member-compaction.ts#L144)、[member-compaction.ts:233-242](../../../../../packages/agent-team/src/member-compaction.ts#L233-L242)、[member-compaction.ts:503-517](../../../../../packages/agent-team/src/member-compaction.ts#L503-L517)
**证据：** 代码走查确认：`projectedToolsForStep`（L144）在 `startsSeries === true`（压缩或裁剪使 `surface.contentGeneration !== baselineSurfaceGeneration`）时已正确按 DSH 序列重置逻辑仅计 `stepTools`；但 `canCreditShrinkage`（L236–237）仅判断 `toolProjection === 'replace' || toolProjection === 'addition-only'`，忽略了 `toolProjection === 'in-history' && startsSeries`。
**影响：** 在 `in-history` 路由上，成员首轮携带 200 个大工具（约 162K token）+ 88K 正文并结算 `usage = 250,000`，收窄至 2 个工具后收到 95K 待处理输入触发压缩。压缩成功把正文压到 ~1K（实际下步请求仅 ~97.6K），但压缩后复查因 `anchored` 仍含 162K 旧工具且未抵扣缩减，算出 `163K + 95K = 258K >= 256K`，误抛 `post-compaction-over-budget` 并阻断恢复；后续重试因无可再压历史持续失败。
**依据：** [05-existing-sessions.md](../issues/05-existing-sessions.md)（区分收窄后直发、压缩后可发、旧 header 阻塞摘要三种结果，覆盖 `usage` 与 `estimated` 两种起点）。
**最小修复建议：** 将 `canCreditShrinkage` 扩展为 `declaredTools !== undefined && (toolProjection === 'replace' || toolProjection === 'addition-only' || (toolProjection === 'in-history' && startsSeries))`（保持 `'unknown'` 永不抵扣、`in-history` 未重置序列时不抵扣），并补充 `usage` 锚点的 `in-history` 压缩后恢复用例。

### Medium — `Host.onAgentError` 立即覆盖 `failures.compaction`，导致 Host 状态与 Manager `team_overview` 丢失预算诊断的 `source` 与 `occurredAt`

**位置：** [member-compaction.ts:488-490](../../../../../packages/agent-team/src/member-compaction.ts#L488-L490)、[member-compaction.ts:514-516](../../../../../packages/agent-team/src/member-compaction.ts#L514-L516)、[index.ts:1583-1594](../../../../../packages/agent-team/src/index.ts#L1583-L1594)、[index.ts:5721-5722](../../../../../packages/agent-team/src/index.ts#L5721-L5722)、[index.ts:8531-8544](../../../../../packages/agent-team/src/index.ts#L8531-L8544)
**证据：** 代码走查确认：`compactMemberInput` 先通过 `onBudgetBlocked` 调用 `reportMemberBudgetDiagnostic` 写入带 `source` 与 `occurredAt` 的 `failures.compaction`，紧接着下一行抛出 `new Error('agent-team: ' + diagnostic.detail)`。DSH 触发 `agent/error` 后，`onAgentError` 将同一异常写入无 `source`/`occurredAt` 的 `failures.runtime`，而 `memberStatus`（L5721–5722）优先返回 `failures.runtime`。且两者清理时机不同（下一轮进入 `running` 清 `runtime`，而 `compaction` 等 `assistant/message` 才清），若新轮在回复前失败，旧 `compaction` 会带着过期时间戳重新浮出。
**影响：** `old-header-blocks-summary` 与 `post-compaction-over-budget` 场景下，Host 状态与 Manager `team_overview` 永远只暴露降级的 `failures.runtime`，丢失 `source` 与 `occurredAt` 字段。
**依据：** [05-existing-sessions.md](../issues/05-existing-sessions.md)（Host 与 Manager 一致输出结构化诊断）。
**最小修复建议：** 对预算拦截抛出的错误打上专用标记，在 `onAgentError` 中跳过重复写入 `failures.runtime`（或由 `memberStatus` 优先展示已记录的结构化 `failures.compaction`），并在 `member-existing-sessions-05.spec.ts` 断言 `diagnostic.source` 与 `occurredAt`。

### Medium — `clearMemberActive()` 未在基线回退或释放时重新置空 `mcp:<server>` 服务上下文段

**位置：** [member-mcp-loader.ts:380-391](../../../../../packages/agent-team/src/member-mcp-loader.ts#L380-L391)、[member-mcp-loader.ts:807-826](../../../../../packages/agent-team/src/member-mcp-loader.ts#L807-L826)
**证据：** 代码走查确认：当成员此前分配过服务 `demo` 的工具时，`syncServerContextBlanker(state, 'demo', true)` 移除了 `mcp:demo` 置空段。之后若该成员在 `installMemberToolPolicy` 异常回退基线或 `release()` 时调用 `clearMemberActive()`，方法清除了 `assignedByServer`、`eagerLoaders` 等，但未将 `hasMcpResourceTool` 归零，也未为已移除服务重新安装 `mcp:<server>` 置空段。
**影响：** 回退到无额外工具基线的成员在 0 获配状态下，系统提示中仍保留原 MCP 服务的 `mcp:<server>` 说明段。
**依据：** [materials/mcp.md](../materials/mcp.md)（“获配为零时，优先在成员 scope 置空归属明确的 `mcp:<server>:tools` 和该服务专属的 `mcp:<server>` 说明”）。
**最小修复建议：** 在 `clearMemberActive()` 清空 `assignedByServer` 前将 `state.hasMcpResourceTool = false`，并对 `new Set([...state.assignedByServer.keys(), ...state.catalogSections.keys()])` 逐一调用 `syncServerContextBlanker(state, serverName, false)`。

### Medium — `toolCatalogForClient()` 与 `mutateExtraToolGrants(approve)` 暴露独立挂载或连接器的原生 `load_tools` 供单独批准

**位置：** [index.ts:3287-3296](../../../../../packages/agent-team/src/index.ts#L3287-L3296)、[index.ts:3550-3585](../../../../../packages/agent-team/src/index.ts#L3550-L3585)
**证据：** 代码走查确认：`toolCatalogForClient` 仅基于 `mcpDiscovery.knownServerNames(pool)` 构造 `loaders` 集合来排除 `load_tools`，未使用 `isMcpLoaderNameOrDefinition(tool.name, tool)`。对于未接入 `mcpManager` 的独立 `mcp-client` 或内置连接器（如 Notion / Linear / 腾讯文档）挂载的原生按需服务，其 `mcp__<server>__load_tools` 会出现在目录中，且可通过 `mutateExtraToolGrants({ action: { kind: 'approve', name } })` 写入 `pool.grants`（运行时 guard 仍拒绝执行，不会扩权，但产生无法使用的无效批准记录）。
**影响：** 违反 `load_tools` 不得作为普通业务工具批准的契约，造成设置页与授权池出现死记录。
**依据：** [materials/mcp.md](../materials/mcp.md)（“不要把 `load_tools` 当作普通可订阅的业务工具”）、[03-mcp-loading.md](../issues/03-mcp-loading.md) 第 2、4 项。
**最小修复建议：** 在 `toolCatalogForClient` 中按 `isMcpLoaderNameOrDefinition(tool.name, tool)` 过滤，并在 `mutateExtraToolGrants(approve)` 未带 `action.mcp` 时同样拒绝 `isMcpLoaderNameOrDefinition(name, registrations.get(name))`。

### Medium — `TeamAgentsPanel` 创建 Agent 弹窗重开且读取失败时保留旧 `extraGrantsCatalog` 并隐藏错误提示与重试入口

**位置：** [TeamAgentsPanel.tsx:190-209](../../../../../packages/client-agent-team/src/client/TeamAgentsPanel.tsx#L190-L209)、[TeamAgentsPanel.tsx:380-405](../../../../../packages/client-agent-team/src/client/TeamAgentsPanel.tsx#L380-L405)
**证据：** 代码走查确认：与卸载重建的 `AgentEditorDialog` 不同，`TeamAgentsPanel` 保持 `<TeamEditorDialog open={formOpen}>` 挂载。首次打开加载成功后，`extraGrantsCatalog` 保留在组件状态中；再次打开若 `loadExtraToolGrants({})` 返回失败或抛错，仅设置 `extraGrantsError` 而未清空 `extraGrantsCatalog`。L380 仅在 `extraGrantsError !== undefined && extraGrantsCatalog === undefined` 时显示错误与重试按钮，导致错误被完全吞掉并继续展示过期列表。
**影响：** 重开创建弹窗时遇 Host 读取失败，用户看不到错误与重试按钮，反而看到上一次的过期工具目录与过期 `settingsFence`。
**依据：** [spec.md](../spec.md) §2、[01-member-grants.md](../issues/01-member-grants.md) 第 3 项（读取失败或过期预览不得掩盖当前状态）。
**最小修复建议：** 在 `loadExtraToolGrants` 失败分支（及弹窗重新打开开始加载时）调用 `setExtraGrantsCatalog(undefined)`，使失败时始终展示错误提示与重试按钮。

### Medium — `buildManagerExtraToolsWriteReadback` 在成员处于 `suspended` / `archived` 时未说明未生效原因

**位置：** [manager-extra-tools.ts:166-196](../../../../../packages/agent-team/src/manager-extra-tools.ts#L166-L196)、[index.ts:1140-1143](../../../../../packages/agent-team/src/index.ts#L1140-L1143)、[index.ts:2827-2829](../../../../../packages/agent-team/src/index.ts#L2827-L2829)
**证据：** 代码走查确认：Manager 允许对 `suspended` 成员执行 `member_update(extraTools)`，或在成员停用/归档后重放旧 `requestId`。`resolveMemberExtraToolGrants` 对非 `enabled` 成员返回空列表，但 `buildManagerExtraToolsWriteReadback` 仅根据 `profileScopeAvailable` 和 `unavailableNames` 生成 `note`，未检查 `member.state !== 'enabled'`，导致回读输出 `2 personal · 1 shared · 0 currently offline` 与 `Current effective extra tools: none.` 却不说明原因。
**影响：** Manager 收到前后矛盾的回读结果，缺少“成员当前停用/已归档故未生效”的解释。
**依据：** [spec.md](../spec.md) §3 第 4 项（“回读当前有效项，报告未生效原因”）。
**最小修复建议：** 在 `buildManagerExtraToolsWriteReadback` 中优先判断 `member.state !== 'enabled'` 并填充明确 `note`。

### Medium — `.scratch/archive/2027-01/member-extra-tools/` 归档移动未更新相对层级，留下 119 处断链、1 处 README 误指、7 条旧 `active/` 命令与 4 个无法直接执行的脚本

**位置：** [README.md:23](../README.md#L23)、[spec.md](../spec.md)、`issues/*.md`、`materials/*.md`、`materials/{loading,requests,stdio,upgrade-acceptance}.mjs`、[01-member-extra-tools.md](01-member-extra-tools.md)
**证据：** 实测执行：
- 运行 `node --import tsx .scratch/archive/2027-01/member-extra-tools/materials/upgrade-acceptance.mjs` 以退出码 1 失败：`ERR_MODULE_NOT_FOUND: Cannot find module '.../.scratch/packages/agent-team/tests/helpers/member-harness.ts'`（`loading.mjs`、`requests.mjs`、`stdio.mjs`、`upgrade-acceptance.mjs` 仍按 `active/` 的 4 层相对路径导入，搬到 `archive/2027-01/` 后需 5 层）。
- 扫描归档目录下所有 Markdown 链接：12 个文件共 119 条指向仓库源码/测试/文档或旧归档的链接因少一级 `../` 或 `../../../archive/2026-...` 失效；`README.md:23` 的 `` `[仓库约束](../../../AGENTS.md)` `` 与 `` `[工作项规则](../../../AGENTS.md)` `` 均指向 `.scratch/AGENTS.md`（因此绕过了只检查 `README.md` 存在性的 `check:scratch`）；`reviews/01-member-extra-tools.md:56-60` 还有 10 条指向未入库本地 `artifacts/` 的断链；另有 7 条文档命令仍写 `.scratch/active/member-extra-tools/...`。
**影响：** 归档中记录的“可复跑升级验收脚本”和实验脚本无法按文档直接复跑，且大量追溯链接在仓库内无法跳转。
**依据：** [.scratch/AGENTS.md](../../../../AGENTS.md)（归档前清理与维护可读证据；`ad3fdc85` 尚未推送至 `origin/master`）。
**最小修复建议：** 若在推送前修正未发布提交（或按维护者意愿以跟进提交修复），补齐 `README.md:23` 的 `../../../../AGENTS.md`、119 条相对路径、4 个 `.mjs` 脚本的 5 层路径及 7 处 `active/` 命令，并将 `reviews/01-member-extra-tools.md` 中 10 处未入库 `artifacts/` 改为纯代码路径出处（不重写历史结论）。

### Low — `McpDiscoveryController` 保留已从 `mcpManager.list()` 移除服务器的探测快照，导致永久误报同名歧义

**位置：** [mcp-discovery.ts:178-190](../../../../../packages/agent-team/src/mcp-discovery.ts#L178-L190)、[mcp-discovery.ts:253-263](../../../../../packages/agent-team/src/mcp-discovery.ts#L253-L263)、[mcp-discovery.ts:340-366](../../../../../packages/agent-team/src/mcp-discovery.ts#L340-L366)
**证据：** 代码走查确认：`invalidateServer()` 仅在 `retire-service` 时调用。若用户探测过服务 `a`（未批准因而无 `serviceId`）后从 `mcpManager` 移除 `a`，`this.probes` 一直保留 `a` 的快照，`publicNameOwners()` 与 `knownServerNames()` 会持续将其计入碰撞检查。
**影响：** 存在公开名碰撞（如 `a` 的 `b__read` 与 `a__b` 的 `read`）时，移除 `a` 后 `a__b` 直到重启 Host 前始终被判为 `ambiguous: true, eligible: false`。
**依据：** [03-mcp-loading.md](../issues/03-mcp-loading.md) 第 1 项。
**最小修复建议：** 在 `listServers()` / `publicNameOwners()` / `verifyHumanAttribution()` 中剔除已不在 `optionalMcpManager(ctx)?.list()` 中的探测快照。

### Low — 原生按需模式 `guardLoaderExecution()` 与 `buildMemberCatalog()` 会误读同名无关全局工具

**位置：** [member-mcp-loader.ts:606](../../../../../packages/agent-team/src/member-mcp-loader.ts#L606)、[member-mcp-loader.ts:871](../../../../../packages/agent-team/src/member-mcp-loader.ts#L871)（对照 [member-mcp-loader.ts:650](../../../../../packages/agent-team/src/member-mcp-loader.ts#L650)）
**证据：** `commitLoaderResult`（L650）正确排除了原生按需工具回落到全局同名注册的情况，但 `guardLoaderExecution`（L606）与 `buildMemberCatalog`（L871）对未加载的原生工具调用 `registrations.get(item.publicName, state.scope)` 时未排除 `def === registrations.get(item.publicName)`。
**影响：** 若存在同名无关全局工具，原生目录会展示无关描述，且当该全局定义超出 token 预算时会在加载前误拦原生 `load_tools`。
**依据：** [03-mcp-loading.md](../issues/03-mcp-loading.md) 第 2 项。
**最小修复建议：** 在两处原生分支复现 L650 的判断，当 `def === registrations.get(item.publicName)` 时视为未加载。

### Low — 代理对不安全的描述截断可能生成孤立 UTF-16 高代理字符

**位置：** [member-mcp-loader.ts:163-168](../../../../../packages/agent-team/src/member-mcp-loader.ts#L163-L168)、[mcp-discovery.ts:84-90](../../../../../packages/agent-team/src/mcp-discovery.ts#L84-L90)
**证据：** `summarizeDescription` 与 `firstLineSummary` 直接 `line.slice(0, maxChars - 3)`，未像上游 `McpToolLoader` 或 `manager-extra-tools.ts:51` 那样剥离尾部孤立高代理 `[\uD800-\uDBFF]`。
**影响：** 描述在截断边界含 emoji/扩展汉字时会生成非法代理对，可能被严格 UTF-8/JSON 接口拒绝。
**依据：** 正确性边界（参照同仓库 `manager-extra-tools.ts:51` 与 `native-mcp-loader.spec.ts:75-85`）。
**最小修复建议：** 在两处截断处追加 `.replace(/[\uD800-\uDBFF]$/, '')`。

### Low — `toolProjectionModeFor` 对未来未知 `toolUpdate` 值默认回落为 `'replace'`

**位置：** [member-compaction.ts:69-74](../../../../../packages/agent-team/src/member-compaction.ts#L69-L74)
**证据：** 当 `info !== undefined` 且 `info.toolUpdate` 既不是 `'in-history'` 也不是 `'addition-only'` 时一律返回 `'replace'`。
**影响：** 若未来 DSH 引入新的非回收型 `toolUpdate` 枚举值，会被误判为 `'replace'` 并计入缩减抵扣，未能 fail-closed。
**依据：** [05-existing-sessions.md](../issues/05-existing-sessions.md)（未知路由不得推断旧定义已回收）。
**最小修复建议：** 仅在 `info.toolUpdate === undefined` 时返回 `'replace'`，其余未识别值返回 `'unknown'`。

### Low — `team_overview(memberRef)` 将服务订阅数渲染为 `N subscribed`，与工具计数并列易误读

**位置：** [manager-output.ts:496](../../../../../packages/tool-agent-team/src/manager-output.ts#L496)（对照 [manager-output.ts:274](../../../../../packages/tool-agent-team/src/manager-output.ts#L274)）
**证据：** L496 输出 `Extra tools: 0 direct · 0 shared · 1 subscribed · 0 pending re-approval · 5 unavailable`，其中 `subscriptionCount` 是服务数量而非工具数量（L274 正确写作 `subscribed service(s)`）。
**影响：** 易让 Manager 将服务订阅数误读为通过订阅获得的工具数。
**依据：** 清晰可读的调用方接口语义。
**最小修复建议：** 将 L496 的 `subscribed` 改为 `subscribed service(s)`。

### Low — `ExtraToolGrantsSettings.tsx` 对已退役服务仍显示共享转换按钮；同名区分区分大小写且碰撞时隐藏跨工作区数量

**位置：** [ExtraToolGrantsSettings.tsx:43-55](../../../../../packages/client-agent-team/src/client/ExtraToolGrantsSettings.tsx#L43-L55)、[ExtraToolGrantsSettings.tsx:154](../../../../../packages/client-agent-team/src/client/ExtraToolGrantsSettings.tsx#L154)、[ExtraToolGrantsSettings.tsx:179](../../../../../packages/client-agent-team/src/client/ExtraToolGrantsSettings.tsx#L179)
**证据：** `canConvert`（L154）与 `Share with all`（L179）未排除 `grant.serviceRetired`；`handleCounts`（L43–44）按原始 `handle` 计数而非仓库统一的 `NFKC + toLowerCase()`；`formatSubscriberList`（L48–53）在重名时用三元表达式丢弃了跨工作区数量徽章。
**影响：** 对已退役服务展示无意义的共享范围按钮；大小写不同的同名成员（`@Alice` vs `@alice`）未区分工作区，重名且跨区成员在订阅预览中丢失跨区提示。
**依据：** [01-member-grants.md](../issues/01-member-grants.md) 与 [spec.md](../spec.md) §2（跨工作区与同名区分）。
**最小修复建议：** 按钮门控增加 `!grant.serviceRetired`；`handleCounts` 规范化 handle；`formatSubscriberList` 同时显示 `workspaceId` 与跨区计数。

### Low — `TeamNavigation.forward()` 未剥离仅运行时有效的 `managerDraftPrompt`

**位置：** [navigation.ts:206-216](../../../../../packages/client-agent-team/src/client/navigation.ts#L206-L216)
**证据：** `forward()` 剥离了 `memberSessionId`、`managerSessionId`、`returnToSessionId`，但保留了 `managerDraftPrompt`。
**影响：** 用户点击“让 Manager 调整”后在消费草稿前点后退再点前进，旧草稿会被再次灌入 Manager 输入框。
**依据：** Client 导航状态边界（运行期瞬态字段不跨历史前进重放）。
**最小修复建议：** 在 `navigation.ts:209-211` 的解构排除中加入 `managerDraftPrompt: _managerDraftPrompt`。

### Low — `docs/architecture/client-and-remote.zh.md` 残留已从英文版删除的旧段落

**位置：** [client-and-remote.zh.md:115](../../../../../docs/architecture/client-and-remote.zh.md#L115)（对照 [client-and-remote.md:101-106](../../../../../docs/architecture/client-and-remote.md#L101-L106)）
**证据：** 英文版改写为 Host Remote 后已移除旧的 `remote.settings` 共享表单适配器说明，中文版 L115 仍保留“编辑器不使用共享表单将失败压成 boolean 的适配器……”孤立段落。
**影响：** 中英文双语规则不一致，误导维护者以为设置页仍直写 `remote.settings`。
**依据：** [docs/AGENTS.md](../../../../../docs/AGENTS.md)（双语配对陈述相同规则）。
**最小修复建议：** 删除 `docs/architecture/client-and-remote.zh.md:115`。

### Low — Host 停机未等待 `extraToolWriteTail`；Client 残留 6 条无用文案键与 2 条无用 CSS 规则

**位置：** [index.ts:1756-1778](../../../../../packages/agent-team/src/index.ts#L1756-L1778)、[locales.ts:335,443-444,466-468,1102,1195-1196,1218-1220](../../../../../packages/client-agent-team/src/client/locales.ts#L335)、[team-settings.module.css:524-528,591-593](../../../../../packages/client-agent-team/src/client/team-settings.module.css#L524-L528)
**证据：** `disposeHost` 等待 `memberLifecycleTails` 与 `additionLifecycleTails`，未 `await this.extraToolWriteTail`；全仓检索确认 6 个 `extraTools*` 文案键和 `.unavailableTools` / `.actionSpacer` 均无引用。
**影响：** 关停期间进行中的 `convert-to-member` 可能与 `domain.close()` 竞态；旧直写路径残留死代码。
**依据：** 正确性与代码简洁性。
**最小修复建议：** 在 `disposeHost` 关闭 `domain` 前 `await this.extraToolWriteTail`，并删除无用文案键与 CSS 规则。

## 验收标准核对

| 验收项 | 结果 | 证据 |
| --- | --- | --- |
| 01-1：0.4.0 四种样本顺序升级、v12 拒读 v13、0.4.0 严格 schema 拒读新记录、备份可恢复 | Partial | `member-extra-tool-grants-01.spec.ts` 与 `rules-version.spec.ts` 通过；但归档脚本 `materials/upgrade-acceptance.mjs` 因层级未更新直接运行报 `ERR_MODULE_NOT_FOUND`（见 Medium 归档断链问题） |
| 01-2：新批准默认可分配、共享只读、共享转按人两阶段提交与冲突缩小重试 | Met | `index.ts:3499,3683-3745`、`ExtraToolGrantsSettings.tsx`、`member-extra-tool-grants-01.spec.ts`、`team-extra-tool-grants.client.spec.tsx` 通过（次要：退役服务按钮见 Low） |
| 01-3：Web 创建/编辑/清空回读、复制不带个人权限、离线/重连、撤权防复活、冲突/读错不覆盖 | Partial | 核心路径与重放通过；存在 `addMember`/`updateMember` 省略 fence 时的 TOCTOU（Medium）与 `TeamAgentsPanel` 重开读错隐藏错误保留旧目录（Medium） |
| 01-4：双 profile 隔离、跨区同人、同名不同人、恢复/换代/改模型/能力/Worker 开关保留授权、停用/归档禁调 | Met | 实现与 `isMemberEnabled`、`sameMemberFacts` 一致，部分跨区/换代/停用调用组合缺少 Host 单测 |
| 01-5：零成员基线过滤、旧共享保留 #82 重开而新授权禁重开、单 profile 隔离 | Partial | 已知基线与旧共享隔离正确；存在 `extraToolGrantPool` 损坏基线回退失败（Medium）及动态基线未报告/脱节（Medium） |
| 01-6：继承及自身注册 160 项验证 A=2 / B=0、声明/执行/目录/适配器与失效基线处理 | Partial | 160 项隔离、替换、嵌套、跨 Agent、旧步骤通过；存在损坏池基线回退缺陷（Medium） |
| 02-1：“查 Issue 和 PR”找到两项、明确不重问、模糊一次确认、未知说明缺口、成员页只预填不发送 | Partial | 有界搜索、技能规则、脚本模型测试与成员页预填草稿通过；未用真实模型验证自然语言歧义判断（同审查 01 限制） |
| 02-2：有界搜索/截断/续读/可用性/来源、未加载标未核实、固定预览、多类诊断 | Met | `manager-extra-tools.ts`、`manager-extra-tools-02.spec.ts` 通过（次要：动态基线 `grantRef` 与 `N subscribed` 措辞） |
| 02-3：创建带分配、局部更新、`clearCapabilities` 不清额外工具、重放/冲突/旧 Manager/已归档处理 | Partial | 持久化请求摘要重放、旧 Manager 与归档拦截通过；存在跨模式冲突字段静默忽略（High）及停用/归档回读缺原因（Medium） |
| 02-4：解释可用/受阻、预览收窄旧共享并在 Web 改范围、Manager 不可调用成员工具 | Met | `diagnoseManagerExtraTool`、`buildNarrowSharedPreview`、`manager-tool-policy.ts` 与 `manager-extra-tools-02.spec.ts` 通过 |
| 03-1：确认服务归属/原始名/公开名、已知/未知/离线/歧义/长名、显式 `probe`、失败不撤权 | Partial | `mcp-discovery.ts` 与 `mcp-loading-03.spec.ts` 通过；移除服务器后旧探测快照滞留导致假歧义（Low） |
| 03-2：原生按需按子项派生、单批 loader 不扩权、混合非法全拒、下一步激活、重连/撤权/替换 | Partial | 核心逻辑通过；存在步前刷新 `tools/change` 误标 `withdrawn`（High）、未管原生 loader 暴露可批准（Medium）、原生回落无关全局工具（Low） |
| 03-3：eager 160 项首步 1 入口、选 2 发 3、B=0、普通 160、并行/预算/复用/换代、置空目录与说明 | Partial | 核心路径通过；存在步前刷新 `tools/change` 误标 `withdrawn`（High）与 `clearMemberActive` 未重臵 `mcp:<server>`（Medium） |
| 03-4：native/PTC、无 manager/独立挂载/非 MCP、本地 stdio 端到端、旧 #82 保留 | Partial | 本地 stdio 两种模式与 native/PTC 通过；独立挂载按需 loader 泄漏至目录与批准入口（Medium） |
| 03-5：正式打包纯 Node 验证、无二次业务注册残留、预算不改授权边界 | Met | `npm run check:artifact` 通过，`native-mcp-loader.spec.ts` 纯 Node 验证通过；未在本次审查重跑 `npm pack` + `packed-loader.mjs` |
| 03-6：预算选型依据、三种投影验证复用与撤权、下轮复核授权、单项超大拒载提示 | Met | 默认预算与三种投影在 `mcp-loading-03.spec.ts` 通过 |
| 04-1：20/20 → 21/20 → 20/19 → 20/19 → 21/19、单项重给与二次撤销重批 | Met | `service-subscriptions-04.spec.ts` 完整覆盖通过 |
| 04-2：Manager 预览写操作提醒、Human 见订阅影响、并发防扩权、重放/旧 Manager 防复活 | Met | `serializeExtraToolWrite` + `settingsFence` 与 `service-subscriptions-04.spec.ts` 通过 |
| 04-3：排除项先查共享、订阅转固定清单展示增减与停跟后果、区分保留当前与移除整组 | Partial | 正向路径与测试通过；但通过 `subscribe` / `replace` 传 `excludeToolNames` 未拒绝而是静默忽略（High） |
| 04-4：离线/重连不误撤、服务重建/退役/跨 profile 不继承、转清单保留离线项 | Met | `service-subscriptions-04.spec.ts` 覆盖通过 |
| 05-1：同 Session 160 项高 usage → 收窄 2/0 → 不自动唤醒 → 下轮通过、保留历史与待处理输入 | Met | `member-existing-sessions-05.spec.ts` 与 `member-compaction-flow.spec.ts` 通过 |
| 05-2：覆盖普通、`addition-only`、`in-history`、未知路由与切模型、不虚假抵扣、撤权不可达 | Partial | 基础矩阵通过；存在 `in-history` 压缩后 `usage` 锚点未计序列重置（Medium）与 `toolProjectionModeFor` 未知值未 fail-closed（Low） |
| 05-3：无 usage header、同名 schema 变化、系统提示替换、三类结果区分、重复加载、`estimated`/`usage` | Partial | 多数场景通过；`in-history` 下 `usage` 锚点的“压缩后可发”结果被误判为超限（Medium） |
| 05-4：正文/旧 header/单工具超大时 Host 与 Manager 区分确定原因与估计、不循环压缩、原保护不退化 | Partial | `formatBudgetDiagnostic` 文案与防循环逻辑通过；但 `Host.onAgentError` 覆盖 `failures.compaction` 丢失 `source`/`occurredAt`（Medium） |

## 已执行的检查

| 命令或检查 | 结果 |
| --- | --- |
| `npm run check:guardrails` | 通过（220 源文件、2 个隔离工具 preset、3 份 AGENTS.md 与 8 份参考文档预算合规） |
| `npm run check:docs` | 通过（30 份维护文档、30 对双语、607 相对链接、152 锚点） |
| `npm run check:scratch` | 通过（80 个归档工作项；注：仅校验各归档 `README.md` 链接存在性） |
| `npm run typecheck` | 通过（`generate:typert` + 3 包及 scripts `tsc` 均 0 错误） |
| `npm run check:artifact && npm run check:public-baseline` | 通过（695 条产物、197 条相对导入、公开基线一致） |
| `git diff --check 70425200..ad3fdc85` | 通过（无空白格式错误） |
| 15 组 `#163` 定向 Vitest（01–05、loader、grants、policy、compaction、rules、render、client） | 通过（15 文件，249/249 用例通过，耗时 3.57s） |
| `npm test`（含全部静态检查与全仓 Vitest） | 全部静态检查通过；Vitest 3343 通过、1 跳过、4 失败（4 项均为与基线 `70425200` 一致的 2026→2027 跨年日期断言：`team-separators.spec.ts` ×2、`team-inbox.client.spec.tsx` ×1、`team-mode-conversation.client.spec.tsx` ×1） |
| `node --import tsx .scratch/archive/2027-01/member-extra-tools/materials/upgrade-acceptance.mjs` | 失败（退出码 1，`ERR_MODULE_NOT_FOUND`：归档后相对路径少一级 `../`） |
| 只读脚本核对 `ad3fdc85` 89 个非 `.scratch/` 文件 SHA-256 指纹 | 通过（`1ac3d375b97d2a166788a142ee0ac3bee6f12dd56828dac488adcff52b72d44e`，与审查 01 完全一致） |
| 只读脚本扫描 `.scratch/archive/2027-01/member-extra-tools/**/*.md` 相对链接 | 发现 119 处仓库/归档断链 + 10 处本地 `artifacts/` 断链（另人工核出 `README.md:23` 误指） |

## 未验证范围与剩余风险

- **真实浏览器 E2E（`npm run test:browser`）与视觉截图验收：** 本次未在 Chrome/Harness 中重跑浏览器链路或重新抽查桌面 / 390×844 截图（审查 01 记录曾跑通 25/25，本次仅复核代码与 Vitest Client 单测）。
- **重新打包后的纯 Node 端到端冒烟（`npm pack` + `packed-loader.mjs`）：** 未在本次复审重跑，现有 `check:artifact` 检验的是本地已有 `lib/` 产物。
- **真实 0.4.0 顺序升级与回退脚本：** 因 `materials/upgrade-acceptance.mjs` 归档路径断裂未在本次复审跑通。
- **真实 LLM 供应商与真实生产 MCP 服务：** 与审查 01 相同，自然语言歧义判断、真实供应商计费/缓存命中及真实外部 MCP 实例未被自动化验证。
- **Human 隔离 `web-dev` 体验验收：** 仍为待 Human 完成项；本审查不勾选验收项、不修改票据状态或关闭工作项。
- **全仓 4 项跨年日期断言失败：** 为基线 `70425200` 既有限制，非 `ad3fdc85` 引入。

## 审查记录

- 规格来源：`.scratch/archive/2027-01/member-extra-tools/README.md`、`spec.md` §1–7、`issues/01-member-grants.md`–`05-existing-sessions.md`、`materials/{history,storage,mcp,experiments,upgrade-acceptance}.md`、`reviews/01-member-extra-tools.md`
- 规范来源：`AGENTS.md`、`docs/AGENTS.md`、`.scratch/AGENTS.md`、`docs/release-runbook.md`
- 是否包含未提交或未跟踪改动：否（对比提交区间 `70425200..ad3fdc85`；审查开始时工作区干净，审查仅新增本报告文件）
