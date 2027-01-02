# 04 — 明确订阅服务，撤销后重批不自动恢复

> 已归档：实现与集成审查已通过（见 [reviews/01-member-extra-tools.md](../reviews/01-member-extra-tools.md)），归档时状态仍为 review——Human 体验验收未在本工作项内完成，改在其他环境继续评审。此状态为历史记录，未回填为 complete。

**What to deliver:** Human 或经确认的 Manager 能让一个成员持续获得特定服务后续首次获批的可分配工具，也能明确改为只保留当前清单。Human 批准新项时能看见哪些成员会获得权限。

**Blocked by:** 02, 03

**Status:** review

本票与其他四票的最终验证、修正及待验收范围见[集成审查](../reviews/01-member-extra-tools.md)。

**Required context:** [工作项](../README.md) 的共同要求，[规格](../spec.md) §1–4，尤其 20 项与第 21 项的例子及 §6 的管理验收，[MCP 依据](../materials/mcp.md) 的“公开名映射”与“可行选择与限制”。核查 [成员写入与重放](../../../../packages/agent-team/src/ledger.ts)、[工具查询和写入](../../../../packages/tool-agent-team/src/manager-tools.ts)、[管理规程](../../../../packages/agent-team/manager-skills/team-operations/SKILL.md)、[Human 设置](../../../../packages/client-agent-team/src/client/ExtraToolGrantsSettings.tsx)。复用 02 的预览、确认和回读，以及 03 的服务映射。

**Background:** [旧实现的写入边界](../materials/storage.md) §1–2。这里的服务订阅只影响工具授权，不改变 Team 事件订阅或消息路由。

**Boundaries:** 批量选当前与持续跟随必须是两个明确意图。订阅不能授予未批准工具，不得存裸通配符并匹配运行时所有注册。不引入长期排除名单或自动按名称猜测读写。加载、授权、在线状态分别判定。成员不能拒绝全员共享项。Manager 无权更改 Human 的批准和共享范围。

- [ ] 按规格复现小周订阅、阿林固定。初始 20 / 20，仅注册后不变，首次批准第 21 项后 21 / 20，撤销第 1 项后 20 / 19，重批后仍为 20 / 19，小周重新确认当前订阅后 21 / 19。另测单独重给一项，不恢复其余重批项。第二次撤销、重批再次失效。
- [ ] Manager 预览并确认“未来也接收获批的写操作”。Human 在批准一项时看见订阅带来的成员变化。订阅人数或已批准项在预览后变化，写入不得默默扩大范围。重放、并发取消与旧 Manager 均不能恢复已经撤销的授权。
- [ ] 说“别给删除工具”时先核对是否共享。若已共享，说明 Human 需先改范围。若来自订阅，展示改成固定清单的具体增减和未来不再跟随的后果，确认后一次写入。拒绝确认时保持原样。区分“停止跟随，保留当前”和“移除整组”。
- [ ] 离线、重连与名称变化不会误作撤销或首次批准。服务重建、同名不同来源、不同 profile、归属变更和未知来源均不能继承旧订阅。已分配但离线的项在转清单时按授权保留，不能只复制当前在线页。

**Evidence to return:** 02、03 的接口与验收证据，20 项样例的真实操作回执、订阅人数预览、过期拒绝、重放和当轮执行记录。用 [Manager 调整](../../../../packages/agent-team/tests/manager-member-adjust.spec.ts)、[Host 授权](../../../../packages/agent-team/tests/member-tool-grants.spec.ts) 与 [Web 编辑器](../../../../packages/client-agent-team/tests/team-member-editor.client.spec.tsx) 补回归。按工作项跑 `team-manager`、`team-settings-and-tools` 和整体验证。缺 02 的管理操作或 03 的经核实服务标识时不可开始。

## 2027-01-01 前置接口核对

02 已提供带 previewVersion 的 Manager 查询、确认写入和重放，03 已提供 serviceId、rawName 与正向公开名核验。需补首次批准历史与撤销重批的区分，并联动订阅成员影响预览。

## 2027-01-02 集成复验

[订阅验收](../../../../packages/agent-team/tests/service-subscriptions-04.spec.ts)通过 Host 接口实测订阅和固定两名成员。初始 20 / 20，仅注册不变，首次批准后 21 / 20，撤销后 20 / 19，同名重批仍 20 / 19，重新确认后 21 / 19。测试还覆盖单项重给、再次撤销、离线保留和旧 Manager 拒绝。

Human 批准与成员授权的账本提交共用一个 Host 写入队列，在落盘前复核预览。延迟 settings 写入时新增订阅会因预览过期被拒绝。服务退役使旧探测和在途探测失效，旧 ID 不能新分配。Manager 转固定清单显示保留与移除的具体项，拒绝范围外的排除请求。相同服务名背后的实例变化仍由 Human 先停用、再探测确认。
