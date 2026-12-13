# DSH 从 0.2.2-rc.5 到 0.3.0-alpha.1 的兼容性预查

2026-12-12 · Team [2fb98557](https://github.com/Contexera/dsh-agent-team/tree/2fb98557b0f5f1ee895d6921996453663ea7af17) · 仅作下一版 RC 的核对依据。

**结论**　如果 RC 沿用当前 alpha 接口，单改版本范围会留下成员启动、工具授权、上下文计量和模型选择故障。建议先验证工具权限与会话恢复，再处理 Web。下文区分已确认的接口变化和需要运行才能确定的行为。

## 查到了哪一版

[兼容记录](../../../../docs/dsh-release-compatibility.zh.md)最后通过的是 [0.2.2-rc.5](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.2-rc.5)（`9c2670d3bc`，11 月 18 日）。[CI](../../../../.github/workflows/ci.yml) 和日常检出仍用 `rc.2`。[上游比较](https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.2.2-rc.5...dsh-v0.3.0-alpha.1)显示最新 alpha 包含 rc.5，后续有 4,979 个提交。按两个 tag 的 Git 树逐路径比对，新增、删除或内容变化共 13,552 个文件路径，重命名按删、增分别计。下表按发布说明归类，升级指南目录用的是变更前版本。

| 发布日期 | DSH 版本及发布说明 | 与 Team 有关的变化 |
| --- | --- | --- |
| 11-22 | [0.2.3-alpha.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.1) | 移除 working_directory，系统指令按来源增量更新，调整 Cordis 加载和配置校验。 |
| 11-22 | [0.2.3-alpha.2](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.2) | 提高 Node.js 最低版本。 |
| 11-28 | [0.2.3-alpha.3](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.3) | Native 和 PTC 工具注册表、React 19、动态 UI 插件、可选的 SQLite 会话库升级。 |
| 12-05 | [0.2.3-alpha.4](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.4) | SessionStore 和 SessionData 拆分，模型目录迁移，Cordis 事件异常处理变化。 |
| 12-11 | [0.3.0-alpha.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-alpha.1) | 移除 AgentLoop 工厂公开入口和声明式 agents 配置，SessionData 管理投影状态。 |

## 优先复查的故障

### 1. 成员和 Manager 的工具权限

[成员策略](../../../../packages/agent-team/src/member-tool-policy.ts)的 `mountMemberToolBindings`、[Manager 策略](../../../../packages/agent-team/src/manager-tool-policy.ts)和 [Host](../../../../packages/agent-team/src/index.ts) 的 `validateMemberPreset` 都用已移除的 `tools.schemas()`。额外授权还读取已移除的 `execution.toolSet.view()`。这些调用直接参与成员启动、工具清单和执行前检查。

[工具迁移指南][tools]和[工具服务源码][toolsrc]说明 `getAll(scope)` 只列当前根注册表对模型公开的工具。PTC 下可能只有 `run_code`。把所有 `schemas` 换成 `getAll` 会把“本次模型能直接调用什么”和“预设注册了什么”混在一起。尤其要查成员和 Manager 通过全局 `tools.get(name)` 对比定义、判断工具来源的逻辑。执行时以 [execution.definition][exec] 和 [toolStep.declares][step] 核对该次调用。两个预设的 [tool-presentation][presentation] 在此版仍可选 native，已标记废弃。

**验证**　在普通 Host 分别使用 Native 和 PTC 时，成员和 Manager 仍只获得各自预设工具，普通会话没有 Team 工具。覆盖额外许可增删在下一回合生效、同名重新注册后的逐步检查和额外工具列表。先看 `member-tool-policy.spec.ts`、`manager-session.spec.ts` 和浏览器 `team-settings-and-tools`。

### 2. 冷启动计量和上下文压缩

- [Host 的 measureStoredContext](../../../../packages/agent-team/src/index.ts) 用 `Session.create` 从历史日志临时构造会话。[新版 dsh-session][session] 仅导出 Session 类型。实际构造移到 [Session.fromData][store]，恢复时可能追加标记。冷启动估算必须保持只读。可先验证 `checkSessionLog` 返回的独立数组配合 [ArraySessionData][array] 和当前 `sessionData` 服务，确认不会写回原日志、重复登记会话或改变继承边界。
- [member-compaction.ts](../../../../packages/agent-team/src/member-compaction.ts) 的 `measureMemberInput` 把首条系统消息当旧成本，临时拼出的对象缺少 [PromptAssembly.systemUpdates][prompt]。上游现在[按每次请求和重试提交系统消息][loop]。还要改用本步的工具声明计算成本。复查首轮、提示变化、压缩后重试和无输出上限的模型切换，比较真实请求和估算，防止重复计费或漏算。
- [sessionProjections.register 和 handle.stateOf][projection] 仍可用。Team 的 [contextContinuity](../../../../packages/agent-team/src/context-projection.ts) 先验证恢复结果。[状态迁移指南][state]要求先有 SessionData 服务。检查旧会话、已换代成员、待处理输入、检查点和日志缺失，确保不重复投递、不丢输入。优先跑 `member-wake-swap.spec.ts`、`member-compaction-budget.spec.ts`、`member-context-integration.spec.ts`。

### 3. 模型目录同时影响 Web 和 Manager

[成员编辑器入口](../../../../packages/client-agent-team/src/client/index.ts) 注入 `remote.session` 并读 `remote.session.modelCatalog()`。[Host](../../../../packages/agent-team/src/index.ts) 的 `managerModelsForAgent` 和 `assertManagerModelRoute` 都读 `sessionController.modelCatalog()`，[Manager 请求类型](../../../../packages/agent-team/src/types/manager-requests.ts) 也从旧包导入。

对照[迁移指南][models]和[新控制器][controller]，客户端需要 `remote.models` 和 `remote.models.catalog()`，Host 对应 `modelController.catalog()`，类型由 `dsh-api-settings-controller/types` 提供。检查自定义测试环境是否挂载该控制器。验证成员选模型、Manager 列表及新建和修改成员时的模型校验，保留单个提供方读取失败和重试的语义。

### 4. 工作目录提示、权限和 Worker

后续已确定保留成员自主切换能力，见[跨 Workspace 工作目录](../spec.md#跨-workspace-工作目录)。以下是首次预查时的判断。

[预设](../../../../cordis.patch.yml) 和 [member-context.ts](../../../../packages/agent-team/src/member-context.ts) 仍指导成员用 `working_directory({cd})`，两套工具策略还对它放行。alpha.1 已移除该工具。RC 时确认 Team 预设实际能用哪些目录操作，再更新提示和权限。不要默认给成员新增工作树权限。

[Worker](../../../../packages/agent-team/src/worker-service.ts) 调用的是 `startActivation`。最新 alpha 的 [SubagentStartRequest][subagent] 和 [resolveDirectory][cwd] 仍接收 `cwd`。分别验证指定目录和继承目录，并检查旧会话恢复后的附件、订阅脚本边界。发布说明中委派工具的变化不足以证明 Worker 参数失效。

### 5. Web 加载、React 19 和 CI

- [React 19 迁移说明][react]要求同步运行时和类型。Team 仍用 React 18。源码检查发现 10 个文件共 14 处无参 `useRef`，如 [timeline-scroll.ts](../../../../packages/client-agent-team/src/client/timeline-scroll.ts)。同时检查可空 DOM 引用和会重置为 `undefined` 的状态。
- [客户端插件指南][client]保留包根在浏览器和已发布类型中的兼容性，但 Node 直接加载包根只得到 Host 入口。源码测试应核对 `/client` 映射。[UI 检查脚本](../../../../scripts/audit-ui-parity.mjs) 固定读 `ui-primitives/src/index.ts`，新入口为 [src/client/index.ts][primitives]。使用新导入路径时同步检查脚本的导入匹配规则。
- 真实浏览器复查 Team 入口、设置保存、Manager 预设隔离、普通会话恢复和窄屏侧栏。上游 [hoc 插槽][hoc] 增加了 DOM 包装元素，重点看依赖直接子元素的布局与定位。此处尚无浏览器失败证据。

## RC 验证准备

1. **环境与安装**　2026-12-12 查询 [npm 元数据](https://registry.npmjs.org/@deepseek-ai%2fdsh)，`latest`、`next` 都是 `0.2.2-rc.5`，`alpha` 是 `0.3.0-alpha.1`。[Team 清单](../../../../package.json) 的 engines.dsh 和 51 个 DSH peer 均为 `>=0.2.2-rc.2 <0.2.3`，不接纳这五个 alpha。当前 Node 26.13.0 低于[上游要求][manifest] `^24.22.3 || >=26.13.1`。本次 alpha 的 [Cordis][cordis] `4.2.0-alpha.4` 和 [React][sidebar] `^19.3.1` 也超出 Team 现有声明。按实际 RC 的版本重新验证，含清洁安装、单套依赖和发布渠道。
2. **测试环境**　[成员](../../../../packages/agent-team/tests/helpers/member-harness.ts)和 [Host](../../../../packages/agent-team/tests/helpers/team-host-fixture.ts) 测试还引用旧 SessionStore、tool-executor、`agents: []`，后者还加载已移除的目录工具。[session-trace](../../../../scripts/session-trace.ts) 也导入旧 Store。先修测试环境，再判断业务回归。生产的 [Member](../../../../packages/agent-team/src/index.ts) 和 [Manager](../../../../packages/agent-team/src/manager-session.ts) 已用 [ctx.agents.create/resume][agents]。
3. **升级数据**　只在隔离副本验证旧历史。若启用了 [DSH SQLite 会话存储][sqlite]，首次打开会升级数据库，旧版无法打开新版库。停用后连同 WAL 和 SHM 备份。此变化仅针对该可选会话后端，Team 自己的账本和默认 JSONL 另测。
4. **交付**　按[兼容流程](../../../../docs/dsh-release-compatibility.zh.md)及[浏览器用例](../../../../docs/development/e2e-lanes.md)执行完整验证，记录实际 RC、测试结果和未验证项。

## 第一轮证据范围

以下记录保留首次静态预查时的环境。后续已在独立副本安装并运行 alpha，见[第二轮实验](alpha-rehearsal.md)。

- 用 GitHub Releases、Compare、两个 tag 的递归树和 `741a7ae1a5` 源码核对。用 npm 查询 dist-tag、版本和 Node 要求，用 semver 检查范围。
- 用 TypeScript 编译器 API 对 Team 三个包的 `src` 做只读对照。日常 `rc.2` 源码无诊断。alpha 使用其源码映射、React 类型 19.3.3 和 React DOM 类型 19.3.0，再按指南将三个动态 UI 包根映射至 `/client`，仍可复现工具、Session、模型目录、提示组装和 React 引用类型错误。沿用 Team 本地生成声明，未重新生成 Typert。此检查用于定位调用点，无法证明全部接口或运行时兼容。
- 实跑 `node scripts/audit-ui-parity.mjs`。日常 `rc.2` 退出 0，切到 alpha 源码退出 1，唯一错误是旧组件入口不存在。两次都有相同的 4 条颜色警告。
- 未安装或运行 alpha，未做全量构建、测试、浏览器和数据升级。当前没有新 RC 的兼容结论。

[tools]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/docs/upgrade-guide/v0.2.3-alpha.2/tool-registry-roots/guide.zh.md
[models]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/docs/upgrade-guide/v0.2.3-alpha.3/models-remote/guide.zh.md
[react]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/docs/upgrade-guide/v0.2.3-alpha.2/react-19-client-runtime/guide.zh.md
[state]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/docs/upgrade-guide/v0.2.3-alpha.4/session-state-map/guide.zh.md
[client]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/docs/upgrade-guide/v0.2.3-alpha.2/client-packages-dynamic-plugins/guide.zh.md
[hoc]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/docs/upgrade-guide/v0.2.3-alpha.2/hoc-slot-children-outlet/guide.zh.md
[agents]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/docs/upgrade-guide/v0.2.3-alpha.4/agent-creation-registry/guide.zh.md
[sqlite]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/docs/upgrade-guide/v0.2.3-alpha.2/sqlite-event-rows/guide.zh.md
[toolsrc]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/tools/src/index.ts#L365-L389
[exec]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/tools/src/contracts.ts#L311-L326
[step]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/tools/src/step.ts
[presentation]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/agent-tool-presentation/src/index.ts
[session]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/session/src/index.ts#L20-L26
[store]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/session-store/src/index.ts#L239-L282
[array]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/session-data/src/data-array.ts#L211-L215
[prompt]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/system-prompt/src/index.ts#L180-L190
[loop]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/agent-loop/src/agent.ts#L439-L449
[projection]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/session/session-projection/src/index.ts#L449-L479
[controller]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/api/settings-controller/src/models.ts#L101-L146
[subagent]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/subagent/subagent/src/types.ts#L152-L168
[cwd]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/subagent/subagent/src/manager.ts#L510-L516
[primitives]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/client/ui-primitives/src/client/index.ts
[manifest]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/package.json
[cordis]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/vendor/cordis/package.json
[sidebar]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/client/ui-sidebar/package.json#L63
