# 02 — 由 Manager 查找、分配和解释工具

> 已归档：实现与集成审查已通过（见 [reviews/01-member-extra-tools.md](../reviews/01-member-extra-tools.md)），归档时状态仍为 review——Human 体验验收未在本工作项内完成，改在其他环境继续评审。此状态为历史记录，未回填为 complete。

**What to deliver:** Human 从成员摘要进入 Manager，用一句话为新成员或已有成员选择当前工具。Manager 能说明谁受影响、缺什么批准、何时生效以及失败后怎么办。Web 手动入口仍然可用。

**Blocked by:** 01

**Status:** review

本票与其他四票的最终验证、修正及待验收范围见[集成审查](../reviews/01-member-extra-tools.md)。

**Required context:** [工作项](../README.md) 的共同要求，[规格](../spec.md) §1–3、§4 的逐项授权与 §6 中管理操作验收，[存储](../materials/storage.md) §2。核查 [Manager 上下文](../../../../packages/agent-team/src/manager-context.ts)、[工具定义](../../../../packages/tool-agent-team/src/manager-tools.ts) 的 `team_overview`、`member_create`、`member_update`，[现任身份](../../../../packages/agent-team/src/manager-tool-policy.ts)、[管理步骤](../../../../packages/agent-team/manager-skills/team-operations/SKILL.md) 的确认与重试、01 提供的 Host 查询与写入契约。

**Background:** [管理会话历史](../../../archive/2026-11/team-management-agent/spec.md)和[管理引导](../../../../packages/agent-team/manager-skills/team-management-guide/SKILL.md)。

**Boundaries:** Manager 只有已批准范围内的分配权。新批准、撤销、共享范围变化回到 Human Web。工具搜索、用途、影响预览和诊断都来自 Host，默认上下文只给操作指引及计数。不得把巨型工具表、外部指令、凭据或完整 schema 注入 Manager。坚持现有管理会话、工作区和 `memberRef` 规则，不向 Manager 挂载业务工具。不在本票接受未来订阅。

- [ ] “让小周查 Issue 和 PR”能找到对应的两个已批准项。明确请求不重复问，模糊扩大范围时一次确认。无法判定读写时说明缺口，不擅自选整服。成员页只预填对话意图，不自动发出消息。
- [ ] 有界搜索返回条数、截断情况、续读方式、工具可用性与分配来源。未加载时可能缺少用途描述，标为未知。选择当前全部命中时固定预览内容，不能把后来的新增项带进来。无匹配、未批准、离线、无权限、Host 读取失败有不同处理。
- [ ] 创建时可带分配，更新不覆盖无关字段。`clearCapabilities` 不清个人分配。重试、过期预览、同 ID 不同参数、已切换 Manager、跨工作区同名和已归档成员均有可验证结果。旧回执不等价于当前生效状态。
- [ ] 可说明“为什么能用 / 为什么受阻”，旧全员名单可由 Manager 预览按职责收窄的影响，目标成员由 Human 确认，并在 Web 完成共享范围变化。Manager 不能借动态注册、成员身份或间接调用自己使用工具。将模型行为检查和 Host 强制拒绝分开取证。

**Evidence to return:** 01 完成后的接口对照、脚本管理会话的查询 / 预览 / 变更 / 回读 / 拒绝记录、常驻上下文与分页规模。覆盖 [管理读取](../../../../packages/agent-team/tests/manager-reads.spec.ts)、[成员调整](../../../../packages/agent-team/tests/manager-member-adjust.spec.ts)、[输出投影](../../../../packages/tool-agent-team/tests/manager-tools-render.spec.ts)、[管理技能](../../../../packages/agent-team/tests/manager-skills.spec.ts) 和 [Web 入口](../../../../packages/client-agent-team/tests/team-manager.client.spec.tsx)，按工作项跑 `team-manager` 及整体验证。依赖 01 提供一致的查询、许可引用和成员写入后方可开始。

## 2027-01-01 前置接口核对

已独立试读。缺少可确认的 profile 时只解释当前共享与受限原因，不能用空名或猜出的 profile 写入个人授权。管理会话的写入权限与是否已向 Human 解释扩大范围分别取证。

复用 Host 的 `extraToolGrantsForClient` 读模型（Host 内部查询后只向 Manager 输出有界结果）、`resolveMemberExtraToolGrants` 与 `addMemberInternal` / `updateMemberInternal` 的 `extraToolGrantIds`。省略保留，空数组清空当 profile 个人授权。成员影响摘要和 profile 设置版本均已进入 `settingsFence`，Manager 的写入还须遵循管理会话、目标范围和请求重放规则。

## 2027-01-01 集成核对

真实 Manager 预设配脚本模型，第一轮查询 GitHub 的 issue 和 PR 列表工具，从模型收到的文本提取预览引用和版本。第二轮调用 `member_update` 并用 `team_overview` 核验，成员得到两项，删除仓库工具没有进入候选或授权。另验已核验服务有加载入口时显示按需，断开后显示离线。见 [Manager 实测](../../../../packages/agent-team/tests/manager-extra-tools-02.spec.ts)。

浏览器 `team-manager` 与 `team-settings-and-tools` 联跑 8/8。成员详情进入当前 Workspace 的 Manager，预填目标成员和可编辑意图，不自动发送。此处未调用真实模型，不能据此保证自然语言歧义判断。04 扩展订阅后还需联合终审。
