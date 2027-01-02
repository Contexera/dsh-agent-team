# 03 — 从已批准的 MCP 工具中按需加载

> 已归档：实现与集成审查已通过（见 [reviews/01-member-extra-tools.md](../reviews/01-member-extra-tools.md)），归档时状态仍为 review——Human 体验验收未在本工作项内完成，改在其他环境继续评审。此状态为历史记录，未回填为 complete。

**What to deliver:** 对原生 on-demand 和普通 eager 两种服务，获分配的成员用到时才给模型相应定义。未获分配的成员没有对应目录或入口。Human 不需要为此改普通会话配置。向 04 提供经确认的服务归属与工具标识。

**Blocked by:** 01

**Status:** review

本票与其他四票的最终验证、修正及待验收范围见[集成审查](../reviews/01-member-extra-tools.md)。

**Required context:** [工作项](../README.md) 的共同要求，[规格](../spec.md) §1、§4 首项、§5 前五项、§6 运行时验收，[MCP 接入依据](../materials/mcp.md) 的“2027-01-01 实施选择与反例”、三类来源、原生行为与限制，[实验](../materials/experiments.md)“复用原生 loader 与本地激活”和[脚本](../materials/loading.mjs) 的 `scopedLoader`、`eagerNative`（`eager` 仅作历史成本对照）、[真实 stdio 基线](../materials/stdio.mjs)。核查 [成员策略](../../../../packages/agent-team/src/member-tool-policy.ts)、[独立注册视图](../../../../packages/agent-team/src/preset-tools.ts)、[目录与成员装配](../../../../packages/agent-team/src/index.ts)、[预算使用的 assembly](../../../../packages/agent-team/src/member-compaction.ts)。以 01 的精确授权和成员根注册表为基础。

**Background:** DSH [按需加载](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-client/README.zh.md#on-demand-tool-loading) 与 [MCP 管理器](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-manager/README.zh.md)。

**Boundaries:** 可选接入 DSH。使用公开工具、系统提示与执行事件接口，eager 通过已发布包的源码子路径和隔离的构建边界复用原生 McpToolLoader。禁用第二套加载协议，禁止运行时直接导入上游 TypeScript，禁止从相邻仓库打包，不改动 Harness、普通会话、宿主服务配置或已安装插件。禁止解析提示文本或按前缀直接授权，禁止克隆定义、另建 MCP 执行器或绕过 DSH 审批。工具过滤不代理第三方说明、资源、shell 或网络权限。

- [ ] 提供 Human 已确认的服务归属、原始名和精确公开名。区分已知来源、未知来源、离线、同名歧义、特殊字符和长名。未知来源可选已注册具体项，不冒充可订阅服务。`list` 缺字段时不编造模式，`probe` 只在 Human 明确要求后执行，截断和失败不得撤销旧许可。探测只有原始名时接受空描述。首版先验收可正向组成且加载后核实的无歧义映射，不依赖不可用的私有导出。
- [ ] 原生加载器只向分到子项的成员派生。只批准入口不扩大授权。目录只展示已核验且已分配的原始名或有界摘要，混合非法请求整批拒绝，失败不得激活。只在下一步看到成功加载的项目。覆盖重连、已加载响应、撤销后底层仍注册、恢复和第三方同名替换。
- [ ] eager 的 160 项中即便获配 159 项，第一步只有轻量入口。选 2 项后只发入口和 2 个业务定义。另一个成员为 0 个。普通会话始终为原来的 160 项。检查同轮并行加载、累计大小限制、跨轮复用、下轮撤销、换代重置和缺失注册。搜索与加载都不能枚举其他人的权限。核查继承面限制和 `guidance`，对已确认来源的无授权成员检查目录和服务说明段，对第三方独立提示单独记录。
- [ ] 验证 Host native / PTC、无 manager、独立挂载、插件管理及非 MCP 环境。试验不能只依赖模拟目录。用本地可控服务测至少一条完整发现到调用的路径，未知来源清楚告知可用的降级方式。旧的精确共享不丢，不自动给出整服许可。
- [ ] 正式打包后用纯 Node 验证入口。实测 eager 全局工具注销、同名替换和旧步骤失效，不得有额外业务注册残留。验证超大目录和加载预算不会改变授权边界。
- [ ] 给出选定入口、查询页、累计定义预算及其选择依据。按普通、addition-only 和 in-history 三种投影验证重复使用和不再使用两类工作负载。下轮重新验证授权，不得仅凭缓存放行。分别报告上下文、额外模型步骤、首个调用耗时和失败提示。单项本身过大时拒绝并提示缩小范围，不走重复压缩。

**Evidence to return:** 01 的授予与激活接口、给 04 的服务标识及来源验证样例、可控 MCP 服务的原始名与公开名对照、初次与后续 adapter 请求、拒绝记录及无关会话对照。补 [工具策略](../../../../packages/agent-team/tests/member-tool-policy.spec.ts) 与 [设置](../../../../packages/client-agent-team/tests/team-extra-tool-grants.client.spec.tsx) 测试，按工作项跑 `team-settings-and-tools` 和整体验证。待 01 完成后核准其发现及过滤接口。

## 2027-01-01 前置接口核对

已独立试读。上游 `publicToolName` 可正向生成长名和特殊字符的公开名，不能反向从公开名证明归属。可选 `mcpManager` 缺失时保持精确注册项的路径。未加载的映射必须有单独的来源核验证据。

已提供 `native-mcp-loader.ts` 构建边界。成员策略 `mountMemberToolBindings` 使用常驻根视图和步骤 guard，`shouldDeclareTool` 只控制当前已获准项的可见性，派生入口和加载参数仍需专门校验。Host 的 `toolCatalogForClient`、`mutateExtraToolGrants` 当前只接受已注册的精确名。新路径需用已核验来源覆盖未加载项，不得放开任意名。

## 2027-01-01 交付与复验

原生与 eager 路径共用 DSH 的 `McpToolLoader`。只给有子项的成员派生入口，初始目录最多 6000 字符、160 名，24 项以内显示短描述。目录截断时才提供只读的 `team_mcp_catalog`，每页默认 40、最多 50，范围限当轮已获配项。单次加载最多 8 项，同时保留最多 24 项且定义估算合计不超过 24000 token。超过预算、缺少实际注册或混入未授权项时整批拒绝。缓存以成员、服务、批准标识和真实定义复核。

[集成测试](../../../../packages/agent-team/tests/mcp-loading-03.spec.ts) 覆盖真实本地 stdio 两种模式、native/PTC、同名冲突、按需激活与撤权。路由由 `resolveModel().toolUpdate` 控制，检查 adapter 实收的 `tool-addition` / `tool-removal` 及真实执行次数。普通与 addition-only 撤权后不再携带定义，in-history 保留旧定义和移除记录，三者均拒绝执行。包内 JS 的独立检查见[实验](../materials/experiments.md)。

限制：DSH 给出的服务名和 guidance 不构成插件身份认证。服务来源须 Human 核对，同名实例更换应显式停用旧归属并重新探测确认。第三方独立说明、资源权限和其他通道不受工具目录控制。终审仍需基于所有票的最终构建重跑。
