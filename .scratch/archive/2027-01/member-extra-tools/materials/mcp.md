# DSH 的 MCP 能力与 Team 接入边界

2026-12-30 核对，DSH [dsh-v0.4.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.4.0-rc.1/packages/mcp)，相邻仓库 `a27af8b272`。事实依据是这个版本的实现和[隔离实验](experiments.md)。以下不要求改动 Harness。

## 可以逐台配置，无法通过一个开关接管所有服务

| 来源 | 现有能力 | 对 Team 的意义 |
| --- | --- | --- |
| [mcp-manager 的 servers 字典](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-manager/README.zh.md) | 在每个已有条目设 `toolLoading: on-demand`，默认 `eager`。Settings 可局部编辑。直接在 profile patch 覆盖 `servers` 会替换整张表 | 同 profile 的普通会话也受影响，重配可能重建实例。Team 只读可确认的模式 |
| [独立 server 行及 register()](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-manager/src/index.ts) | 行或注册插件拥有配置。与字典同名会拒绝，Settings 不能用字典覆盖这些注册 | 不能靠新挂同名 server 改掉其模式。[Notion](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/connector/notion/src/index.ts)、[Linear](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/connector/linear/src/index.ts) 和[腾讯文档](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/connector/tencent-docs/src/index.ts)各自默认按需 |
| [直接挂 mcp-client](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-client/src/config.ts) 或 [McpClientHost.mount](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/experimental/browser-use-runtime/src/mcp.ts) | 两种传输默认 eager。允许独立和 scoped 挂载 | manager 可能根本看不到这个实例。Team 核心不应硬依赖 manager |

[管理器](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-manager/src/index.ts)的 `list/watch` 给出服务器名、配置状态和连接状态等，不提供每台的加载模式、全部定义和授权映射。`probe` 会另起连接、列工具、再关闭，禁用的 server 也能被探测。默认 16 页、512 个名称，有截断标记。不能把打开成员页或询问 Manager 变成自动连接、进程启动、OAuth 或读取凭据的操作。仅在 Human 已要求刷新该来源且明示影响时作为补充发现手段。[探测结果](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-client/src/types.ts)有原始名和截断标记，没有用途描述。未加载时允许用途为空，Manager 不能据此自称已验证读写范围。失败或截断不推断其他项已被撤销。

## 原生按需做了什么

[连接](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-client/src/connection.ts)仍会建立并执行 `tools/list`。[McpToolLoader](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-client/src/tool-loading.ts)发布一个 `mcp__<server>__load_tools`，同时用 `mcp:<server>:tools` 提示段列出全服原始名和首行摘要，默认每项最多 160 字符。调用参数用原始名，已加载定义挂在发起 Agent 自己的作用域，后一步才能调用。断开时撤下，重连时恢复仍提供的项，Agent 销毁后释放，无逐项 unload。连接按需、权限和模型声明是三个不同问题。

- [公开名映射](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-client/src/tools.ts)对特殊字符、长度超过 64 的名字会规范化并加摘要。server 名允许 `__`，例如 `mcp__a__b__read` 可对应 `a` 的 `b__read` 或 `a__b` 的 `read`。普通插件也可以注册相似名称。`publicToolName` 和 `McpToolLoader.offered` 均不在[包的公开导出](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-client/src/index.ts)里。[状态句柄](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-client/src/status.ts)能按定义身份检查本实例，前提是持有该实例句柄。
- `mcp__github__*` 可以用于筛选。自动跟随只看 Human 在批准时确认的服务归属和逐项批准记录。不要用通配符匹配实时注册来授权。解析提示文案不能成为授权或订阅的依据。
- [系统提示](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/core/system-prompt/src/index.ts)支持相同 section 名以最近 scope 为准。可从已经批准且已分配的映射重建小目录，大集合显示服务摘要和查询入口。撤销或离线要明确给空文本。依靠忽略一个 section 可能保留上次准入文本。该接口不控制工具声明。
- [ToolsService](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/core/tools/src/index.ts) 的 `guidanceText` 查询 `getRegistration`，不经过根注册表。`restrict` 遮住继承项，成员独立的 `setRoot` 过滤 `get/getAll`，`guard` 检查当步真实定义以及 loader 的整批原始参数。三处共用同一份当轮策略。根在 Agent 存活期间只安装一次，卸载后无法依靠父根回退。独立读取注册用 [teamRegistrations](../../../../packages/agent-team/src/preset-tools.ts)，保留 preset 身份检查和其他限制。不能在根注册表内部递归读 `ctx.tools`。
- [server-context](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-client/src/server-context.ts) 单独贡献 server 说明和资源服务。授权 `read_mcp_resource` 等通用工具可能跨服务，不能把它们当作订阅附赠。系统提示的历史记录、插件自发的文本、shell、网络和 MCP 资源权限须单独评估。获配为零时，优先在成员 scope 置空归属明确的 `mcp:<server>:tools` 和该服务专属的 `mcp:<server>` 说明。独立授权的资源工具仍需要说明时保留相应信息。普通会话和未知来源的第三方说明不动。工具过滤不构成安全沙箱。

## 2027-01-01 实施选择与反例

已有 on-demand 服务沿用它自己的 loader。对 eager，直接复用同版本 [McpToolLoader](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/mcp/mcp-client/src/tool-loading.ts)，按成员和已确认的服务分别管理实例。仅向 publish 提供获配且由当前注册提供的原始名和定义。loader 的名字若与真实工具冲突，拒绝覆盖。入口只能调用自己的许可映射。成员可见目录要有上限，查询仅用于发现。激活仍走原生 load_tools，避免引入第二套加载命令。

本地合成验证用已安装的 `@deepseek-ai/dsh-mcp-client/src/tool-loading.ts`。160 项全局注册，A 获配 2 项，B 未分配。A 从 1 个入口变为入口和 2 项，B 始终 0，普通 Agent 仍为 160。混入第 3 项时整批拒绝。**反例**是把全局定义注册到成员本地，原始注册注销后副本依然能执行。改为 registrar 只登记加载入口，对子项仅更新激活集合并重算成员视图后，注销的测试项不再可调用。必须另外验证旧步骤、同名替换、底层变化后的目录撤回与 Agent 销毁。不要在根视图中递归访问 ctx.tools。

该版 npm 包公开了 `./src/*` 子路径并附源码，包主入口未导出此类。tsx 能运行，直接 Node 导入实测报 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`。需要隔离版本依赖，在构建期处理该子路径并验证正式产物在无 tsx、无相邻检出的环境可用，保留上游许可声明。不得依赖开发机文件或复制维护源码。如版本不匹配，不可静默扩大权限或另写兼容 loader。

### 2027-01-01 构建复核

03 可从 [native-mcp-loader.ts](../../../../packages/agent-team/src/native-mcp-loader.ts) 相对导入 `McpToolLoader`、`publicToolName` 和 `type McpToolRegistrar`。运行 `npm run build:native-mcp-loader` 时，[构建脚本](../../../../scripts/build-native-mcp-loader.mjs) 只内联 mcp-client 与 output-retention 中用到的实现，保留 MIT 声明。安装的这两个包必须与 dsh-tools 同版本。用临时目录从 npm 的 0.4.0-rc.1 发布包重新构建，产物与开发树构建逐字节相同（SHA-256 `a88c9eac916ade4c8197eb6b72e73f9715e847175b7b1d01e0fe7c88d426166c`）。不需要相邻仓库的源码路径。单独模拟错误版本和缺少许可声明，两次均拒绝构建。[定向测试](../../../../packages/agent-team/tests/native-mcp-loader.spec.ts) 三项通过，隔离的 Node 进程只在项目层链接 cordis、dsh-scope、dsh-tools，加载、混合参数拒绝与撤回均符合预期。此证据只覆盖构建边界，03 集成后还要用完整发布产物验收。

## 可行选择与限制

1. 已注册的明确工具直接使用 Host 名单过滤。大量 eager 定义也可在 Team 成员内延迟声明，只改变下一步允许进入的定义，不创建第二条 MCP 连接，调用仍走原 ToolRuntime。若只做逐项裁剪，订阅 160 项的成员自己仍会承担 160 个定义的代价。
2. 已有原生 on-demand 时，复用 DSH loader。成员有匹配的子工具许可且已知对应关系时才派生加载入口。按映射裁剪目录、拦截混入未分配名的整批加载、核对真实注册后再允许子调用。加载器可见性不赋予任何子工具权限。不要把 `load_tools` 当作普通可订阅的业务工具。
3. 当前缺口是可靠发现。受管来源由 Human 明确触发结构化探测取得原始名。已验证的构建边界提供上游 `publicToolName`，普通、长名和特殊字符均用同一函数从服务名和原始名正向生成候选。经 Human 确认后按三元组授权，加载后再比对实际注册，失败则不允许执行。归属不明或命名冲突时报告“待确认来源”，保留传统按公开名选择已注册项的路径，不允许推断服务订阅。理想上游能力是只读的当前代工具目录、原始名和公开名映射及实例归属。
4. 模型级 `deferLoading` 受[路由投影](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/llm/llm/src/content.ts)限制，不能解决 DSH 前置预算、未批准的目录和执行授权。不能代替成员授权。

**复核记录**　独立复核（Antigravity Gemini 4 Neon high）指出可用 scoped section、参数 guard 与 scoped root 复用原生 loader，并提醒处理 guidance、资源和压缩顺序。随后用真实 loader 及固定映射验证了这条路径。没有采纳从提示文本反向解析授权的建议。
