# 05 — 让收窄工具后的存量会话安全恢复

> 已归档：实现与集成审查已通过（见 [reviews/01-member-extra-tools.md](../reviews/01-member-extra-tools.md)），归档时状态仍为 review——Human 体验验收未在本工作项内完成，改在其他环境继续评审。此状态为历史记录，未回填为 complete。

**What to deliver:** 成员已经因工具过多被拦截时，在实际请求确实缩小且预算允许的情况下，下一次请求能在原会话通过。仍超限时能解释原因和可用的恢复路径，避免反复压缩或误报已恢复。

**Blocked by:** 01, 03

**Status:** review

本票与其他四票的最终验证、修正及待验收范围见[集成审查](../reviews/01-member-extra-tools.md)。

**Required context:** [工作项](../README.md) 的共同要求，[规格](../spec.md) §5 最后一项与 §6 的预算验收，[实验](../materials/experiments.md)“实际请求与调用”“为何收窄后旧会话仍可能超限”，[路由脚本](../materials/requests.mjs) 和[预算脚本](../materials/loading.mjs) 的 `budget`。核对 [measureMemberInput 与预检](../../../../packages/agent-team/src/member-compaction.ts)、[压缩引擎](../../../../packages/agent-team/src/member-compaction-engine.ts)、[DSH 请求投影](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/llm/llm/src/content.ts)、[摘要区域](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/compaction/compaction-basic/src/region.ts) 与[摘要请求](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/compaction/compaction-basic/src/summarizer.ts)。使用 01 和 03 的真实成员声明和目录。

**Background:** [原始问题](https://github.com/Contexera/dsh-agent-team/issues/163)和 [#118](https://github.com/Contexera/dsh-agent-team/issues/118#issuecomment-7028464996) 报错发生在不同阶段。不能把报告者的估算拿来抵扣实际请求。

**Boundaries:** 不改变 Harness、路由或压缩阈值，不删除历史，不自动换代，不在请求已准备后改写声明。当前授权判定独立于历史上下文成本。任何差额估算都需结合实际路由投影、既有 usage 和保守边界验证，不能仅按删除名称数减 token。没有可信回收证据时保持原保护。

- [ ] 在同一 Session 先形成 160 项的大请求并结算 usage，让下一步达到预算限制，再从 Web 或 Manager 收窄至 2 / 0 项。确认没有自动唤醒，正常下一轮可在确有空间时发出请求。验证原历史和未处理消息均保留。测量从新旧 header 到真实 adapter 输入的完整链路。
- [ ] 覆盖普通、`addition-only`、`in-history`、未知路由和模型切换。历史定义仍被发送时不做虚假抵扣。撤权后原始工具函数不可达。看不到完整路由时不得因缺失元数据推断旧定义已回收。
- [ ] 覆盖无 usage 的失败 header、同名 schema 变化、系统提示替换、当轮刚加载的工具、工具结果、摘要请求携带旧 header 和重试。明确区分收窄后能直接发送、仍需摘要且摘要能装入、旧 header 导致摘要也装不下三种结果。报告重复加载对历史变更和投影体积的影响。分别验证估算和 usage 两种起点，不漏算已知增量或突破上下文预留。
- [ ] 如果正文、历史定义或单个工具仍过大，Host 和 Manager 能区分已确定原因与估计，提示可收窄的来源和已有的人工恢复选项。不得把重复压缩或自动清历史作为兜底。验证压缩与上游错误的现有保护不退化。

**Evidence to return:** 同一会话收窄前后的 header、适配器工具数和移除块数、目录成本、计量依据、请求是否发出、拒绝和恢复记录。先跑 [budget](../../../../packages/agent-team/tests/member-compaction-budget.spec.ts)、[flow](../../../../packages/agent-team/tests/member-compaction-flow.spec.ts)、[compaction](../../../../packages/agent-team/tests/member-compaction.spec.ts) 与新增真实 Agent Loop 路径。按工作项跑整体验证，若改 UI 则覆盖 `team-inbox-and-recovery`。前置票尚未交付前不能用夹具替代最终验收。

## 2027-01-01 前置接口核对

01 的按人收窄与 03 的 memberMcpActiveSnapshot 接口已落地。前置试读确认，只有可证明旧工具已退出实际投影时才能抵扣用量，摘要仍读旧 header，需单独判断。

## 2027-01-02 集成复验

[存量会话验收](../../../../packages/agent-team/tests/member-existing-sessions-05.spec.ts)在真实 Host 与 Agent Loop 上使用脚本模型。经 Web 同一组 Remote 逐项批准 160 个大定义并分给成员，首轮提供 250000 输入 token 的模拟 usage。用 updateMember 在原会话分别收窄至 2 和 0。普通与 addition-only 路由验证模型请求、落盘 header、历史标识、撤权和无自动唤醒。in-history 仍传旧定义，不能以撤权为由抵扣，执行仍受阻。

预算和压缩回归覆盖旧 header 阻塞摘要、可摘要时的恢复、估算和已有 usage。Host 与 Manager 共用 compaction 诊断。没有真实供应商的计费、网络时延或原报告者会话数据。
