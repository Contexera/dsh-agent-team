# 160 个工具的请求、加载与旧会话实验

2026-12-30 在 Team `70425200`、相邻 DSH `a27af8b272`、Node 26.13.0 实测。两个脚本使用合成定义、内存存储与脚本模型。没有连接实际 MCP 服务，没有调用真实模型，没有读取或改动用户 profile。仅用于讨论的原型通过测试夹具传入预先算好的成员名单，不能证明持久化、Web、Manager、生产权限或端到端产品已落地。

在已安装依赖的仓库根目录重跑。脚本按当时的 Team 和 Harness 版本复跑。正式产物要在构建时处理原生加载器，不能依赖运行时 tsx。

```sh
TSX_DISABLE_CACHE=1 node --import tsx .scratch/active/member-extra-tools/materials/requests.mjs
TSX_DISABLE_CACHE=1 node --import tsx .scratch/active/member-extra-tools/materials/loading.mjs
```

## 2027-01-01 更新

用 `TSX_DISABLE_CACHE=1 node --import tsx .scratch/active/member-extra-tools/materials/stdio.mjs` 跑[本地 stdio 对照](stdio.mjs)。前提是开发环境已通过仓库脚本链接同版本 DSH，能读取其测试服务。仅使用该隔离夹具，不读用户设置。两种模式都由显式 probe 发现 6 项，`admin.reset` 由上游 publicToolName 转成 `mcp__localdemo__admin_reset_be8f6eae21ba`，核对注册与正向映射相同。eager 两步都是 6 个定义。原生 on-demand 第一步 1 个入口，加载 add 与 admin.reset 后当步调用 add 被拒，下一步有入口和两项。两种模式实际调用 add(2, 5) 均返回 7。只验证原生行为，产品验收还需走 Team 的发现、授权、过滤与调用路径。

[loading.mjs](loading.mjs) 的 `eagerNative` 是选定的复用路径。原生入口接收成员的两项映射。A 只看到 1 个入口，选两项后看到 3 个定义，注销一个全局注册后降为 2 个。旧步骤与新步骤都无法继续调用被注销的项。未分配成员为 0 项，普通对照仍有 160 项。旧的 `eager` 自定义入口只用于成本对照，不能把它的 72 token 当成原生入口成本。此处不覆盖动态目录刷新、生产构建或授权存储。

## 实际请求与调用

[requests.mjs](requests.mjs) 使用 [Team Host 夹具](../../../../packages/agent-team/tests/helpers/team-host-fixture.ts)、真实 Agent Loop 与 DSH 的 `createMcpToolDefinition` 构造 160 个工具，每个描述为 3,150 个 ASCII 字符，参数为空对象。每个测试实例使用临时 home，结束已验证清理。用脚本适配器读取提交给模型适配器的输入，`wire` 表示该边界的工具数，不代表真实 HTTP 或供应商计费。以下仅取额外工具的 `estimateToolsTokens`，不含基线、系统提示、工具调用和正文。

| 同一成员连续轮次 | 当前 header | 普通投影或移除时重建的适配器 | 定义估算 token | 保留历史的适配器 | 历史移除块 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 共享 160 项 | 160 | 160 | 129,805 | 160 | 0 |
| 只给 2 项 | 2 | 2 | 1,627 | 160 | 158 |
| 取消全部 | 0 | 0 | 0 | 160 | 160 |

- Host 采用 native 或 PTC 的常规投影都收窄，成员保持原来的 native preset 和 Session。只执行被分配的函数，未分配调用没有进入函数体。2 项与 160 项的定义估算相差约 98.75%，不能换算成整轮成本或报告者账号的节省比例。
- 改为在该 Agent 自身注册 160 项时，现有策略即使只准两项，仍向普通投影声明 160 项。加一个仅作用于这个成员的过滤视图后，适配器才得到 2 项，撤销后为 0。原目录查询同时缩到 2 项，独立注册视图还能看到 160 项。这证明 Human 发现与成员声明要分开。
- [projectToolUpdates](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/llm/llm/src/content.ts) 解释了模式差异。测试路由选择 `addition-only` 或 `in-history`，后者保留原始定义并发送移除块，已移除项仍不可执行。真实适配器能力看 [DeepSeek](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/llm/llm-deepseek/src/models.ts) 与 [pi-ai](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/llm/llm-pi-ai/src/models.ts) 的实际路由元数据。

## 复用原生 loader 与本地激活

[loading.mjs](loading.mjs) 在真实 DSH ToolRuntime、SystemPrompt、ToolStep、Team 策略及原生 loader 上用测试工具检验。原始名和公开名的对应关系来自固定夹具。此处分别统计工具定义与目录字符，目录没有换算成实测 token。

| 条件 | 初次组装 | 加载之后 | 观察 |
| --- | --- | --- | --- |
| 只放行原生 loader | 1 个入口，约 93 token，目录 27,817 字符 | 返回 Loaded，声明入口和 4 个子项 | 4 个子项都被策略判为不可用，逐项调用全部被拒，函数体调用为 0 |
| 原生 loader + 两个精确授权 + 成员局部目录与守卫 | 同一入口，示例目录 62 字符 | 入口和 2 个子项，约 1,716 token | 合法和非法混合的批次全拒。合法请求在下一步执行。普通对照 scope 仍为 27,817 字符 |
| 上一组撤销或离线 | 0 个入口，0 个子项，0 目录字符 | 重连保留有效许可，主动撤销后底层还注册 2 项也无法执行 | 模拟清空本轮激活集合后，重新选 1 项即使收到 Already loaded 也只展示该项 |
| eager 160 项，成员获配 159 项 | 仅演示用查找入口，约 72 token | 激活 2 个，含入口约 1,695 token | 未分配的另一成员 0 个。普通会话仍有 160 项。只执行获配且已激活的函数 |

[requests.mjs](requests.mjs) 还把这个受控原生 loader 接入真实 Team Host 与 Agent Loop。native 和 PTC 两组的脚本适配器均观察到相同序列。混合非法批次为 1 → 1，未执行子工具。选择两项后调用一项为 1 → 3 → 3。新一轮重选一项为 1 → 2 → 2。撤销后尝试旧调用为 0 → 0，累计业务执行数仍是 2。这里每个数字都包含 loader 本身。检查请求中不含未授权目录尾项 `tool_159`。两个脚本均使用同一套固定的原始名映射。

模拟激活使用即时刷新授权集合与动态视图验证 DSH 接口是否可行。真实实现需区分整轮授权与单步声明，不能把测试里的名称前缀、固定映射、演示入口大小或分页数当作产品契约。真实目录短描述、未加载项的可靠发现和高频任务的额外模型步骤需要后续验证。

## 让同一成员连续五轮用一项工具

[requests.mjs](requests.mjs) 用脚本在每轮都调用同一项，调用后模型再回复一次。第一轮都先加载。每轮清空的对照组在后四轮需要重新加载，保留的对照组在下一轮先核对许可，允许时可直接调用。三种投影下都是 15 次和 11 次模型请求。第六轮单独撤销并尝试调用，两组业务函数都没有再执行。

| 最后一次请求中的工具历史变更 | 每轮清空 | 有效期内复用 |
| --- | --- | --- |
| 普通投影 | 0 | 0 |
| addition-only | 1 次添加 | 1 次添加 |
| in-history | 5 次添加、4 次移除 | 1 次添加、0 次移除 |

这解释了为何推荐同一 Agent 内限量复用。每轮只使用一次并且之后不再使用的工具没有此收益，仍应限制累计定义规模。模型响应由脚本给定，不能据此宣称供应商缓存命中率或真实延迟改善。

## 为何收窄后旧会话仍可能超限

[measureMemberInput](../../../../packages/agent-team/src/member-compaction.ts) 用最近已结算的 usage 作锚点，在同模型路由只计新增定义，不给缩减抵扣。模拟上次 input 250,000、output 4，正文约 11 万、待处理新输入约 1 万。三次当前判定均为 260,012。全量重估在两项时为 121,966，零项时为 120,344。用“新输入完整估算”与“保留原偏差的工具差量估计”取较大者，在本合成例中分别为 131,834 和 130,212。这是待验证的估算候选，不能据此保证低估风险为零。对照实验把先前 usage 降到 10,000，meter 转为 estimated，此时已能随定义收窄。

只在确证真实投影回收了旧定义、计量锚点可信时考虑调整。保留历史、模型变更、摘要重放、失败请求留下无 usage 的 header 都要逐条覆盖。还要验证 [摘要区域构造](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/compaction/compaction-basic/src/region.ts) 与摘要请求实际带入的 header。#163 的 `291395 >= 256000` 来自报告者，无法用本实验替换其真实输入分解。

## 2027-01-01 Team 发布包复验

仓库根目录执行 `npm run build` 后运行 `node .scratch/active/member-extra-tools/materials/packed-loader.mjs`。脚本解压本地 npm pack 的 Team，使用本地的 Harness 依赖，纯 Node 加载包内 JS，经过真实 Member 策略、注册表、系统提示、ToolStep、工具执行与步骤失效检查。未访问外部服务。

| 合成 eager 样本 | MCP 定义数 | 仅工具定义估算 token | 成员目录字符 |
| --- | ---: | ---: | ---: |
| 普通会话 | 160 | 129805 | 0 |
| A 获配 159 项的第一步 | 1 | 93 | 1778 |
| A 加载其中两项后的下一步 | 3 | 1716 | 1778 |
| B 未分配 | 0 | 0 | 0 |

同一批请求只执行 1 次实际业务函数。加载的当步、注销后和同名替换后的旧步骤均拒绝，替换的新定义不自动激活。加载多占一次模型交互。这里使用每项 3150 字符的合成描述，估算不含系统提示或历史，不能外推为真实服务的端到端时间或账单。真实 stdio 另由 [本地服务](../../../../packages/agent-team/tests/helpers/member-mcp-stdio.mjs) 与 [集成测试](../../../../packages/agent-team/tests/mcp-loading-03.spec.ts) 对两种模式验证。
