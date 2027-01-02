# #163 存储、并发与兼容核查

基线为 `70425200`（Team 0.4.0）。下文的现状用于核查原实现。早期备选已经结合两轮复核收敛，未来契约以[规格](../spec.md) §4–6 为准。

## 1. Profile 设置、迁移与身份边界

**现状**
- `extraToolGrants` 存于 profile 级 Host 行命名空间 `contexera-agent-team-host`，是无 transform 的 volatile `string[]`（[human-settings.ts](../../../../packages/agent-team/src/human-settings.ts)、[host-row-settings.ts](../../../../packages/agent-team/src/host-row-settings.ts)、[member-tool-grants.ts](../../../../packages/agent-team/src/member-tool-grants.ts)）。Web 端以 `settings.mutate` 带 `expectedRevision` 单次 `set` 写入完整数组，不用 `unset` 以保留显式 `[]`（[extra-tool-grants.ts](../../../../packages/client-agent-team/src/client/extra-tool-grants.ts)）。
- 启动迁移 `migrateLegacyHostRow` / `planHostRowWrite` 仅补写当前 user 层未设字段，显式 `[]` 不被旧值覆盖（[index.ts](../../../../packages/agent-team/src/index.ts)、[host-row-settings.ts](../../../../packages/agent-team/src/host-row-settings.ts)）。
- **作用域不对称**：Host 行随 profile 隔离，但账本 `$DSH_HOME/storages/agent_team.sqlite` 由同 `$DSH_HOME` 下所有 profile（如 `web` / `web-dev`）共享（[environments-and-install.zh.md](../../../../docs/development/environments-and-install.zh.md)、[workspace-session-storage.zh.md](../../../../docs/architecture/workspace-session-storage.zh.md)）。
- Member 在账本内以全局不可变 `memberId` 标识，锚定创建 `workspaceId` 并可跨 Workspace 参与（`workspaceIds`），同 handle 在不同 Workspace 为不同 Member，无 profile 维度（[entities.ts](../../../../packages/agent-team/src/types/entities.ts)、[manager-tools.ts](../../../../packages/tool-agent-team/src/manager-tools.ts)）。

**推断与建议**
- 旧 `extraToolGrants: string[]` 表达历史共享。新 Host 行字段独立记录新共享与可分配项的范围、标识和版本。这样不会将 #82 允许基线同名重开的旧规则传给新共享。核对 `HOST_ROW_FIELDS` 和 [shipping.spec.ts](../../../../packages/agent-team/tests/shipping.spec.ts)。
- 选择在账本保存成员分配，按 profile 名、授权配置标识和 `memberId` 隔离。授权设置经 Host Remote 写入，参考 [mutateHumanProfile](../../../../packages/agent-team/src/index.ts) 的版本检查。若把分配也放进 profile 行，切换共享可以原子完成，但成员创建与个人分配无法一次落账。

## 2. 写入、复制、`requestId` 重放与并发

**现状**
- 创建路径（`member_create`/Web/模板）共用 `addMemberInternal`→`ledger.addMember`；编辑路径（`member_update`/Web 资料/`request/header` 模型写回）共用 `updateMemberInternal`→`ledger.updateMember`（[index.ts](../../../../packages/agent-team/src/index.ts)、[ledger.ts](../../../../packages/agent-team/src/ledger.ts)）。
- `ledger.updateMember` 按顶层字段串行局部合并，但 `capabilities` 是**整对象替换**，且 `member_update` 的 `clearCapabilities: true` 发 `capabilities: null` 清空整块（[manager-tools.ts](../../../../packages/tool-agent-team/src/manager-tools.ts)、[ledger.ts](../../../../packages/agent-team/src/ledger.ts)）。
- Web 编辑资料只发 `handle`/`description`/`model`，不碰 `capabilities`（[TeamMemberEditor.tsx](../../../../packages/client-agent-team/src/client/TeamMemberEditor.tsx)）；但「复制配置」（`copySetupFrom`）默认把源成员 `capabilities` 带入 `addMember`（[TeamAgentsPanel.tsx](../../../../packages/client-agent-team/src/client/TeamAgentsPanel.tsx)）。
- `assertSameMemberUpdate` 仅比对请求显式声明的字段，允许其他字段并发改写后安全重放；重放后实时生效读取账本当前 `current` 而非历史快照（[ledger.ts](../../../../packages/agent-team/src/ledger.ts)、[manager-member-adjust.spec.ts](../../../../packages/agent-team/tests/manager-member-adjust.spec.ts)）。
- 成员编辑走 `enqueueLifecycle` 与回合边界（`awaitTurnBoundary`），profile 设置不入该队列而在 `turn/start` 同步冻结（[member-tool-policy.ts](../../../../packages/agent-team/src/member-tool-policy.ts)）。

**推断与建议**
- 独立更新个人分配，省略保留，显式清空只影响当前 profile 的个人分配，数组去重规范化后落账与比对 `requestId`。`clearCapabilities` 不触及额外工具。当前 `appliedCapabilitiesMatch` 只检查标准能力，故只改个人分配也要独立刷新。
- 当前设计建议复制不默认继承。Human 已确认现任 Manager 可读写分配，不能改 profile 授权。

## 3. 旧构建兼容、`rules version` 与回退风险

**现状**
- 账本打开时对全部记录做 Zod `.strict()` 与封闭 `kind` 校验（[spec.ts](../../../../packages/agent-team/src/spec.ts)）；写入任何新字段或新 op 都会让 0.4.0 旧构建打开共享账本直接失败。
- `AGENT_TEAM_RULES_VERSION = 12`，`initialize()` 启动即自动写入 `team/rules-version-adopted`，旧构建遇更高版本立即拒载并提示升级（[ledger.ts](../../../../packages/agent-team/src/ledger.ts)）。
- 实测旧构建 `TEAM_HOST_ROW_SETTINGS_SCHEMA` 容忍未知 Host 行字段，但改 `extraToolGrants` 类型（如改为对象）会直接报错（[member-tool-grants.spec.ts](../../../../packages/agent-team/tests/member-tool-grants.spec.ts)）。同库私有 domain（如 `agent_team_manager`）不为旧构建打开（[host-authority.zh.md](../../../../docs/architecture/host-authority.zh.md)）。

**推断与建议**
- 保持旧字段类型能避免配置读取报错，不代表能用旧构建回退新账本。
- 沿用[同 home 升级流程](../../../../docs/development/environments-and-install.zh.md)，先停写备份并协调升级，再由新版采纳更高的 `rules version`。旧版预期明确拒读。若改为独立私有 domain，旧版能够打开主账本，但仍需协调两个提交，且旧版并不理解新授权范围。
