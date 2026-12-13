# 0.3.0-alpha.1 隔离试跑

2026-12-12 · macOS arm64 · [Team 2fb98557](https://github.com/Contexera/dsh-agent-team/tree/2fb98557b0f5f1ee895d6921996453663ea7af17) · [DSH 741a7ae1](https://github.com/deepseek-ai/deepseek-harness/tree/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90) · Node 26.15.0 · Harness pnpm 11.28.5 · Team pnpm 11.7.0。

**下一步先跑原版。** 再按需要加单份补丁，最终比较组合结果。遇到新的 RC 先验证接口和依赖是否仍然相同。所有补丁以本次 Team 提交为起点，只在一次性副本使用。

## 复跑

在 Team 根目录选择符合目标版要求的 Node 和支持按 packageManager 切换版本的 pnpm。以下例子使用官方 GitHub 源码快照。正式认证按[兼容流程](../../../../docs/dsh-release-compatibility.zh.md)使用独立 tag checkout。

```bash
M="$PWD/.scratch/active/dsh-next-rc/materials"
tag=dsh-v0.3.0-alpha.1
sha=$(gh api "repos/deepseek-ai/deepseek-harness/commits/$tag" --jq .sha)
echo "$sha"
lab=$(mktemp -d)
H="$lab/deepseek-harness"
mkdir "$H"
gh api "repos/deepseek-ai/deepseek-harness/tarball/$sha" > "$lab/harness.tar.gz"
tar -xzf "$lab/harness.tar.gz" --strip-components=1 -C "$H"
(
  set -e
  cd "$H"
  export DSH_CLIENT_COMMIT_HASH="$sha"
  pnpm install --frozen-lockfile
  pnpm run build:lib
  pnpm run build:native-system
)
```

源码压缩包没有 Git 元数据。上次 Host 编译结束时 Desktop 打包读不到 HEAD，指定上述提交后单独补跑了 `pnpm --filter @deepseek-ai/dsh-desktop run bundle` 和 `pnpm run build:lib:client`，随后完成 native 构建。未构建浏览器认证需要的 Web 应用。

[试跑脚本](rehearse.sh)每次从 Team 已提交版本创建一份全新副本，放在隔离 Harness 旁边。默认取当前 HEAD。复现本次结果时指定下列提交。脚本拒绝日常 Harness。切勿用日常 profile 或现有 Team 安装目录。

```bash
export TEAM_REF=2fb98557b0f5f1ee895d6921996453663ea7af17
bash "$M/rehearse.sh" "$H"
bash "$M/rehearse.sh" "$H" client-entries
bash "$M/rehearse.sh" "$H" client-entries react-deps react-refs command-id cold-session model-catalog
unset TEAM_REF
```

三条检查命令独立执行。本次均预期返回 1。脚本将安装、Typert、UI、类型和测试结果分别留在输出的 `team-trial.*` 目录。环境准备或补丁冲突时先处理具体报错。Typert 失败后继续跑其他检查。用 `diff -u` 比较两份 `types.tsv`，先查新出现的条目。后续试验可直接在对应副本修改，单独运行 `node "$M/check-types.mjs"` 或相应测试。换 tag 要新建副本，链接脚本不会替换已经存在的包。

[类型检查脚本](check-types.mjs)分别执行四次 tsc，按文件、错误码和首行消息去重，忽略行号和临时目录。返回 0 表示本轮通过，1 表示有诊断或执行失败，2 表示缺 Typert 声明。试跑脚本在收集类型结果之后才复制实验用例，原版基线不含新增测试。

## 结果

| 检查 | 原版 | 仅入口 | 六份补丁 |
| --- | --- | --- | --- |
| Host 生成阶段 TS 诊断行 | 29 | 29 | 19 |
| UI 检查错误 | 1 | 0 | 0 |
| tsc 原始诊断行，依次为 Host、Tool、Client、脚本 | 124 / 45 / 210 / 35 | 124 / 45 / 210 / 35 | 110 / 31 / 98 / 25 |
| tsc 去重后条目 | 142 | 142 | 91 |
| DSH 行为实验通过数 | 5/5 | 5/5 | 5/5 |
| 现有组件用例通过数 | 17/23 | 23/23 | 23/23 |

三轮使用同一份上游源码。只修 UI 入口就能让原来失败的 6 个用例通过，类型诊断数量未变。可把入口修正和 React 升级分开验收。日常 rc.2 对照的四组类型诊断均为零。表内三轮都没有生成 Team Remote，多个工程会重复报告同一处错误，不能把差值当作已修复的缺陷数。UI 检查均有 4 条既有颜色警告。组件用例来自 timeline-scroll、team-member-editor 和 thread-actions，关闭自动重试。原版 6 个失败都在成员编辑器，渲染时报组件为 undefined。

## 三个可以独立重跑的行为

### 1. 工具来源

[实验](prototypes/registry.spec.ts)在真实 Cordis 环境里给 Host 注册一个外部工具，给 Native 预设注册另一个工具。对照[上游工具服务][tools]和[组合测试][registry]。

- Native Host 的全局清单有外部工具。PTC Host 的全局清单只有 `run_code`。两者的 Native 预设都能列出两个工具。
- 若将旧逻辑机械改为 `getAll(preset)` 后和 `ctx.tools.get(name)` 比较，PTC 下会把外部工具也算作预设自带。保留预设的 Native 注册表，在同一实例上读取无作用域定义并比较，两种模式都能只留下预设自己的工具。
- 限制允许名单后，外部工具未执行。捕获本步后替换同名定义，新定义在旧步未执行，但下一步会重新声明，还需区分预设自带工具的定义绑定与额外许可的按名授权，见[工具权限](../spec.md#工具权限)。

该实验手工挂载 Native 根，未通过真实 Team 预设发放权限。不能据此断定已发布版存在越权。下一次检查 `toolCatalogForClient` 在首次创建成员之前能否取得可授权定义，再把同名替换扩展到下一步执行。

### 2. 冷启动计量

[实验](prototypes/cold-session.spec.ts)用真实 SessionData、SessionStore 和 TokenMeter 在内存生成普通、继承两种日志。先用 `checkSessionLog(..., 'snapshot')` 检查，再通过独立的 ArraySessionData 和 [Session.fromData][store] 恢复。两种情况下继承边界保留，恢复标记只写到副本，原数组和原会话序列化结果不变，未向 Store 登记会话。计量与原会话相等。非法继承边界被拒绝。

未验证真实旧库、并发打开同一会话、第三方消息投影或 Team 换代。不能把构造成功直接当作旧数据升级成功。

### 3. 压缩前的系统消息

[实验](prototypes/prompt.spec.ts)提交首轮提示后再组装一次，无变化时没有新增消息。把 `Mode A` 改成 `Mode B`，沿用 Team 现有的整段估值减首条消息算法，差额为 0。实际首次提交会追加一条包含替换通知、估值大于 0 的消息。未发生压缩的普通重试返回空更新。

[组装回调][prompt]中 `await next()` 三次都拿不到 `systemUpdates`。它在回调结束后才创建。[AgentLoop][loop]在请求和重试时应用这些更新。下一次用可记录请求的模型核对预算决策时间点，尤其是压缩后重建。此处没有运行完整 AgentLoop 或向提供方发请求。

## 六份试验补丁

| 文件 | 改动和限制 |
| --- | --- |
| [client-entries](prototypes/client-entries.patch) | 将 primitives、slots 的源码路径指向客户端入口，调整组件导出检查。只适用于确认提供这些入口的版本。 |
| [react-deps](prototypes/react-deps.patch) | 临时使用 React 和 React DOM 19.3.1，类型分别为 19.3.2 和 19.3.0。仅这份补丁允许在副本重新解析锁文件。 |
| [react-refs](prototypes/react-refs.patch) | 配合 React 19 补全 14 处引用初值及两处可空引用类型。 |
| [command-id](prototypes/command-id.patch) | 从[命令包公开入口][commands]导入 CommandId。第一轮静态预查未发现旧的 /brand 子路径失效。 |
| [cold-session](prototypes/cold-session.patch) | 给 Host 注入 sessionData 和 sessions，保留消息投影。实际插件装配待验。 |
| [model-catalog](prototypes/model-catalog.patch) | 调整 Host、Web、目录类型和模拟控制器。编辑器测试改为等两个按钮都出现，避免第一个出现时过早断言。 |

六份补丁逐一通过 git apply --check，重新应用后的相关文件与实验副本逐字节一致。没有手写声明、生成物或锁文件。依赖安装有 peer 警告。实际解析的 Cordis 为 4.2.0-alpha.4，核心会话、系统提示和工具均来自 alpha。Team 固定的开发依赖 dsh-storage-sqlite 为 0.2.2-rc.1，未用于本次恢复实验。

## 尚未通过

- 剩下 19 行 Host 生成诊断集中在 `schemas`、`toolSet`、`systemUpdates` 和连带类型推断。缺少生成物时 thread-controller.client.spec.tsx 无法加载。先解决工具和压缩问题，再重新生成，复查剩余 Client 错误。
- 测试环境仍引用旧 executor、目录工具、canonicalHeader 和 session/surface。测试装配还要检查 SidebarOwnerProps 与 shipping.spec.ts 的 PatchResult。不能断言全部错误都来自生成物缺失。
- 正式适配要核对 dsh-session-data、dsh-session-store、dsh-api-settings-controller、dsh-commands 的直接依赖声明及发布产物。源码链接能解析不代表用户安装后也能解析。未验证完整测试、真实浏览器、安装依赖图和旧库升级。

[tools]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/tools/src/index.ts#L365-L451
[registry]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/tools/tests/registry-composition.spec.ts
[store]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/session-store/src/index.ts#L239-L282
[prompt]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/system-prompt/src/index.ts#L801-L854
[loop]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/core/agent-loop/src/agent.ts#L439-L449
[commands]: https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/interaction/commands/src/index.ts#L27
