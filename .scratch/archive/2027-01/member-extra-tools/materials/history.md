# #163 的历史依据和现状

2026-12-30 核对。本页保留既有承诺、现状与反例，未来行为见[讨论规格](../spec.md)。Team 0.4.0 的本地 HEAD 与 GitHub master 都是 `70425200`。相邻 Harness 在 `dsh-v0.4.0-rc.1`（`a27af8b272`）。早期档案的 DSH 版本、工具数及更新方式已经变化。

## 需求与取舍

- [#163 原帖](https://github.com/Contexera/dsh-agent-team/issues/163)报告单个 MCP 服务约 160 个定义、约 13 万 token，全部服务约 16.5 万，压缩后仍报 `291395 >= 256000`。这些是报告者配置的描述和估算，缺少其注册作用域、真实 header 及 usage。目标同时覆盖声明体积、实际调用权、成员设置可见性和 Manager 的创建/更新。报告者把 MCP 名称塞进 `tools.allow` 的补丁说明了需求，未提供补丁或可复现实例。
- [9 月能力记录](../../../archive/2026-09/member-runtime-architecture/issues/01-member-capabilities-schema.md)把 `tools.allow`、`skills.allow` 定为两个独立意图。旧工具名失效要可重放，运行时告警。[10 月隔离规格](../../../archive/2026-10/member-tool-surface-control/spec.md)和 [#76](https://github.com/Contexera/dsh-agent-team/issues/76#issuecomment-6380374860)保留受控 preset。其他插件的提示文本可见性一直单独处理。早期经 prompt 中间件删 schema 的实现不能当作当前接口保证。
- [#82 交付答复](https://github.com/Contexera/dsh-agent-team/issues/82#issuecomment-6791307270)、[11 月定稿](../../../archive/2026-11/member-host-tools/spec.md)和[原型记录](../../../archive/2026-11/member-host-tools/materials/2026-11-10-name-grant.md)确认过按精确名称放行、同名以 DSH 当步准入为准、所有成员下一轮生效。限定全员是首版取舍，未承诺永远不能单独分配。人批准的是名字，插件可用性、资源权限和提示注入仍有各自条件。
- [#109 / #114 的处理](https://github.com/Contexera/dsh-agent-team/issues/109#issuecomment-6971342223)已把发现目录限制为全局和活跃成员可接入的注册。不得扫描普通 Session、开放自选 preset 或启用内置共享任务板来填充列表。[当前 Host 目录](../../../../packages/agent-team/src/index.ts)中查 `toolCatalogForClient`。它只报名称，无法证明某成员此刻可用。
- [11 月工具可用性验收](../../../archive/2026-11/implicit-state-machines-deep/issues/05-tool-availability-truth.md)要求提示和执行拒绝一致，`capabilityState` 不代表 profile 许可已生效。[管理会话契约](../../../archive/2026-11/team-management-agent/spec.md)保留管理与执行分离、重查当前 manager、复用 Host 串行写入和请求幂等。当前 [Manager 策略](../../../../packages/agent-team/src/manager-tool-policy.ts)仍然独立。
- [#118 处理](https://github.com/Contexera/dsh-agent-team/issues/118#issuecomment-7028464996)针对摘要暂停后重复收到上游溢出拒绝。#163 报错来自 [Member 请求前本地预算](../../../../packages/agent-team/src/member-compaction.ts)，在这一层就可能停止。单纯提高阈值、重做摘要或换代并不会从下次请求中删掉工具定义。

## 与兼容性直接相关的反例

1. [MemberToolPolicy](../../../../packages/agent-team/src/member-tool-policy.ts) 的基线来自 preset。只填 `tools.allow = ["mcp__demo__read"]`，未知名被丢弃，还会丢失可选的标准工具。随后 profile 名单整体叠加。改变该字段对旧数据的解释会把过去忽略的字符串激活为权限。
2. [策略测试](../../../../packages/agent-team/tests/member-tool-policy.spec.ts)的 `reopens a baseline name` 用例保护历史上显式配置基线同名项的行为。当前目录通常排除活跃 preset 的基线，但配置可先于首个成员存在。迁移不能假定旧数据全是 MCP，也不能让新的批量选取把 `bash` 等恢复。Team 必需工具、Manager 工具、`working_directory`、`run_code`、树内四个任务工具和 Worker 总开关继续按 Host 原规则处理。
3. [用户对长期成员职责的笔记](https://v.flomoapp.com/mine/?memo_id=MjU0NzkwMjgy)提供按职责分配的产品背景。它不授权任何模型自行扩权。

## 可借鉴的外部做法

[Claude Code 自定义子代理](https://code.claude.com/docs/en/sub-agents#restrict-which-tools-a-subagent-can-use)支持按 MCP 名称前缀选取。[OpenAI MCP 连接](https://developers.openai.com/api/docs/guides/tools-connectors-mcp#filter-available-tools)允许只导入指定工具。这里可借鉴批量选择和声明前筛选。Team 成员与会话长期存在，要单独裁定未来新增的工具是否能进入旧成员。

## 历史检索依据

Nowledge MCP 的 `memory_search` 检索词为 `dsh-agent-team #82 Extra tools MCP Member 额外工具 profile 授权 capabilities.tools.allow 设计决策`，模式 deep，范围 strict / default，无附加过滤，limit 5。返回顺序和原始分数如下。检索只用于定位意图，已按上文的原始决策与当前实现复核。图接口无法确认沿用相同的严格空间限制，未额外展开关系图。

| 排名 | 标题 | Memory ID | 分数 |
| --- | --- | --- | ---: |
| 1 | dsh-agent-team #82：用户自行配置成员的外部插件工具 | `a4236421-7d31-45d6-9574-555447904026` | 0.6705541437926407 |
| 2 | dsh-agent-team 的统一设计原则：判定与状态只留一个权威，界面/回执只做投影 | `crystal_73d71c385ecc` | 0.5233740609261783 |
| 3 | dsh-agent-team 工作区隔离与协作打磨已复核并分批提交 | `6bb5b759-eacf-4217-b7e0-d50d517a005d` | 0.5019509440493188 |
