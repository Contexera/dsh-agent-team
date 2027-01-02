# Tools and preset

[English](tools-and-preset.md) | 中文

本页定义工具清单、preset 组合与模型指引分层。[Host authority](host-authority.zh.md) 负责运行时权限与生命周期；[协作工具](../team-collaboration/tools.zh.md) 负责单个工具调用契约。

## Member preset

- `cordis.patch.yml` 中的 `team-member` 是唯一 Member 组合（隔离于 `isolate: { agentPresets: true }`），挂载编码能力、Team 工具/指引、Workspace 说明、有界私有记忆与 [Workspace 规则](../team-collaboration/memory-and-context.zh.md#workspace-规则)。普通 Session 绝不接收 Team 提示、工具或记忆。
- Member 在必要检查尚未做完时保留未结 Task。若只有 Human 能完成验收，负责人应附上证据并转交。若只差生效操作，在原请求下简短说明。此指引不改变 Host 权限。
- 工具 schema（`tools`）、系统提示分段与按需技能（`<available_skills>` → `skill` 工具）分属三层；嵌套 preset 组隔离 Team 技能注册表与路由器（见 [Host authority](host-authority.zh.md#member-capabilities-与-skills)）。
- `tool-fs` 显式固定 `applyPatch: false`（由 `shipping.spec.ts` 断言），确保 `edit` 始终是唯一文件修改工具。

### 执行基线与额外许可

- 每个 Member 启动即由 `member-tool-policy.ts` 限制为 包含 `team_switch_workspace` 的 preset 基线；`capabilities.tools.allow` 仅可收窄基线。
- 旧 `extraToolGrants`（`member-tool-grants.ts`）保留 `#82` 全员共享；`extraToolGrantPool` 按 `(profileName, configId)` 隔离存按成员/共享许可及已核验服务订阅（`previewSubscription` 与订阅写入模式），排除受保护与基线工具。
- Host 在 `turn/start` 冻结授权并在 `agent/pre-step` 刷新声明，经 `tools.restrict()` 与执行守卫隔离；安装失败收紧回无额外授权基线，基线失败则拒绝对话。
- MCP 按需加载（`mcp-discovery.ts`、`member-mcp-loader.ts`）：`probeMcpServer` 核验 `publicToolName`/`serviceId`；原生与 eager 经 `McpToolLoader` 按成员就地激活，受 `tools/post-execute` 原子校验、LRU 预算与 `serviceId`/`grantId` 缓存失效约束。
- 无对应已分配子工具时仅靠 loader 名不产生入口；提示目录截断时才挂载只读保留工具 `team_mcp_catalog` 分页检索剩余已授权 `rawName`，加载仍走原生 `load_tools`。

### 公开扩展接口的限制

- 公开 Harness 钩子无法彻底过滤其他插件注入的提示（如 subagent-control 必需的 `subagent:identity`，以及根 Session 启用官方 Agent Teams 时的 `team:policy`），也无法阻止后续装配中间件修改结果。详见[兼容性限制](../dsh-release-compatibility.zh.md#37-并存的另一套-team-实现)。

### 工具名单与注册

`cordis.patch.yml` 的 `only` 白名单（由 `check:guardrails` 与 `shipping.spec.ts` 强制检查）及 `member-tool-policy.ts`/`manager-tool-policy.ts` 锁定精确子集：

| preset | Team 工具 |
| --- | --- |
| `team-member` | `team_view`、`team_inbox`、`team_thread`、`team_message`、`team_task`、`team_attention`、`team_dm`、`team_subscription`、`team_reminder`、`team_switch_workspace`、`team_worker`（仅在 Host Worker 开关开启时声明） |
| `team-manager` | `team_overview`、`team_models`、`member_create`、`member_update`、`member_state`、`member_workspace`、`project_create`、`project_owner`、`project_update` |

- `cordis.patch.yml` 中每行 `name:` 必须为宿主包名或本 bundle 自有导出子路径，绝不引用嵌套依赖（否则外部安装无法启动）。
- 工具源码位于 `packages/tool-agent-team/src/`（`index.ts`、`member-tools.ts`、`manager-tools.ts`、`subscription.ts`、`worker-tool.ts`）。显式 `only` 防止隐藏工具泄露到模型 schema，未知名称直接拒绝。
- Web Client 是唯一 Human 控制面（不恢复斜杠命令适配）。Member 无上下文工具：`member-compaction-engine.ts` 复用 Harness `BasicCompactionEngine`，[换代](host-authority.zh.md#换代与输入重放)归 Host 决策。

## Team manager preset

- `team-manager`（`cordis.patch.yml`）为 [Team manager](../domain-model.zh.md#team-manager) Session 提供独立隔离的编码面，刻意排除 Member 上下文/时钟/记忆/压缩适配、Worker/换代策略与 `extraToolGrants`。
- 运行于 `danger-full-access`，persona 携带数据红线：`$DSH_HOME` 下仅读写当前 Workspace 的 `agent-team/workspaces/<sanitizedId>/manager/` 目录、共享 `agent-team/manager/skills/` 目录、维护的 `agent-team/workspaces/` 规则及已确认的 Member 私有资产，绝不直读 Host SQLite 文件，读取 Member Session 仅经官方只读 reader。

### 目录读取与管理写入

- 暂停或归档前，用 `team_overview` 按 Member ref 查看所有 Workspace 的影响。撤回参与时只看目标 Workspace。`impact` 标出即将失去最后一位已启用 Agent 负责人的 Project，以及将失去最后一位可响应 Agent 的活跃订阅，并区分仍有 Human、其余收件人均暂停、没有其他收件人。
- 每个 Project 的 `returningTaskNumbers` 列出归档或退出时将交还 Human 负责的未结 Task 编号。编号属于该 Project，即使还有其他负责人也会列出。暂停保留原有任务责任。
- 暂停保留投递标记。对已暂停的 Member，预览标出最后一份 Agent 授权或收件地址。已暂停的订阅和刻意留空的收件人列表不参与。预览不写入，也不改派。
- **读取：** `team_overview`（有界目录，按 `memberRef` 附加 `sessionEvidence` 定位器和 `impact`，不含消息正文或凭据）与 `team_models`（直读 Session 控制器目录；`memberPresets` 排除 `team-manager`）。
- **写入：** `member_create`、`member_update`（账本锁内局部合并；回执附 `applied`/`deferred:*`/`failed:*`）、`member_state`（`suspend`/`resume`/`archive`/`recover`）、`member_workspace`（非默认 Workspace 的 `join`/`leave`）、`project_create`、`project_owner`（`add`/`update`/`remove` 职责）、`project_update`（局部编辑或带清理告警的 `archive`）。
- 所有写入走 Host 串行账本路径并支持 `requestId` 幂等（同 id 改参按冲突拒绝）。隔离注册表默认仍为 `team-member`。

### 当前 manager 授权

- 9 个工具全部校验当前 manager Agent 精确身份（绝不用 `ownsSession`，因旧代仍满足血缘）。写入双重鉴权：工具入口与账本串行 `authorize` 钩子（`recover` 在 Member 生命周期临界区内复检）。
- `manager-tool-policy.ts` 仅放行 `team-manager` preset 定义，不提供目录切换；`addMember` 仅接受 `team-member`。Client 隐藏 preset 选择器仅为展示层（见 [Client 边界](client-and-remote.zh.md#client-插件与-slot-组合)）。

## Persona 与 core skills

- 常驻 persona（`cordis.patch.yml` `persona.prefix`，由 `shipping.spec.ts` 预算检查）仅放跨工具行为规范；参数形态归工具 schema；即时恢复归 `recovery-hints.ts`；深度参考归内置 skills。
- 动态段落 `team:project-owner`（`project-owner-guidance.ts`，挂载于 `TEAM_POLICY`）仅在 Member 拥有 ≥ 1 个活跃 Project 时注入，并随 Host Worker 开关切换 Worker 段落，跨压缩保留。
- **Member 核心技能（`packages/agent-team/core-skills/`）：** `team-domain-model`、`member-memory-manager`、`member-skill-manager`、`project-subscriptions`。
- **Manager 技能（`packages/agent-team/manager-skills/`，与 Member 目录严格隔离）：** `team-management-guide`、`team-operations`、`team-event-loops`、`manager-domain-model`、`manager-memory`、`manager-session-evidence`（内置 `team_overview` `sessionEvidence` 指向的官方只读 Session reader）。
- `npm run check:core-skills` 对两套技能根强制校验 front matter、描述、7,850 字符预算与内部链接。
