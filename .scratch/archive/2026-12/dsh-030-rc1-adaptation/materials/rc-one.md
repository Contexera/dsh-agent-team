# 0.3.0-rc.1 隔离适配记录

本文保留首轮结果。当前候选版还需应用[复查补丁](rc-review.md)，工具挂载、冷启动和安装依赖数量以复查记录为准。

2026-12-13 · macOS arm64 · Node 26.15.0 · npm 11.20.0 · Harness pnpm 11.28.5 · Team pnpm 11.7.0。

**结论**　[正式认证暂缓](../../../../docs/dsh-release-compatibility.zh.md#dsh-030-rc1)。[候选补丁](prototypes/rc-one.patch)只面向本次 RC。不能将它直接合入仍支持 0.2.2 的主线。补丁没有改 CI、README 的认证声明或发布版本，不能发布其中仍标记 0.2.9 的试验包。

## 01 固定版本和复跑

- [Team 1c77205c](https://github.com/Contexera/dsh-agent-team/tree/1c77205c6ccce35a7ef53b5c7e374b0cedc567b5) 和 [DSH dsh-v0.3.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.1)，提交 `bb6cdc38265d7e445b9ae6e18ff025cc918a9b87`。当日 DSH 的 npm next 为 0.3.0-rc.1，latest 为 0.2.2-rc.5。Team 两个标签均为 0.2.9。
- GitHub compare 确认 [rc.5](https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.2.2-rc.5...dsh-v0.3.0-rc.1) 和 [alpha.1](https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.3.0-alpha.1...dsh-v0.3.0-rc.1) 均为祖先。分别变更 13184 和 693 个文件。alpha.1 之后新增 21 笔提交。完整文件统计保存在本地验收目录，源码重点复核了下列接口。
- 使用本机独立临时目录。两个副本各自安装冻结锁文件，均链接 456 个包，生成 742 条路径映射。Cordis 4.2.0，Session、Tools、System Prompt 从目标 checkout 加载。测试用 SQLite 依赖由原版 0.2.2-rc.1 改为 0.3.0-rc.1。pnpm 11.7 的新包例外名单中删除了不再使用的旧版本，保留当前锁定版本。未关闭全局安装检查。

在 Team 根目录运行。要求使用目标 Node 对应的原生构建头文件、可用的 Chrome 和支持按项目切换版本的 pnpm。两次试跑独立，原版预期退出 1。

```bash
M="$PWD/.scratch/active/dsh-next-rc/materials"
lab=$(mktemp -d)
H="$lab/deepseek-harness"
git clone --depth 1 --branch dsh-v0.3.0-rc.1 https://github.com/deepseek-ai/deepseek-harness.git "$H"
(
  set -e
  cd "$H"
  test "$(git rev-parse HEAD)" = bb6cdc38265d7e445b9ae6e18ff025cc918a9b87
  pnpm install --frozen-lockfile
  pnpm run build:lib
  pnpm run build:native-system
  pnpm run build:web
)
export TEAM_REF=1c77205c6ccce35a7ef53b5c7e374b0cedc567b5
bash "$M/rehearse.sh" "$H"
bash "$M/rehearse.sh" "$H" rc-one
```

[脚本](rehearse.sh)输出各自的 `team-trial.*` 路径。诊断结束后会复制三个 alpha 实验文件到试跑目录。要复现下文的全量测试计数，用第三个无实验文件的副本。执行以下命令前保留上面的环境变量。

```bash
T="$lab/team"
mkdir "$T"
git archive "$TEAM_REF" | tar -xf - -C "$T"
(
  set -e
  cd "$T"
  git apply --check "$M/prototypes/rc-one.patch"
  git apply "$M/prototypes/rc-one.patch"
  pnpm install --frozen-lockfile
  node scripts/link-harness-packages.mjs
  node scripts/sync-paths.mjs
  npm run typecheck
  npm run build
  npm run check:artifact
  pnpm dlx oxlint@1.76.0 --disable-typescript-plugin packages scripts
  node scripts/run-browser-test.mjs
  cp -R artifacts/browser "$lab/full"
  node scripts/run-browser-test.mjs --deep
)
(cd "$T" && npm test)
(cd "$T" && node_modules/.bin/vitest run --retry=0)
```

| 检查 | 原版 | 候选补丁 |
| --- | --- | --- |
| Typert | Host 29 行诊断，首项是 Session 仅能作为类型使用 | 生成成功，同一源码连续生成的 5 个 typert.* 文件逐字节一致 |
| 四组 TypeScript 检查 | Host 124、Tool 45、Client 195、脚本 35，去重 138 项，包含缺失 Remote 声明引起的连带错误 | 四组均为 0 |
| UI 检查 | 从原 ui-primitives 入口读不到导出 | 0 错误，0 警告 |
| 上轮三个实验 | 5/5，含两个缺陷的复现 | 5/5，验证上游行为，Team 修复由独立测试覆盖 |
| 三组组件测试 | 17/23 | 23/23 |

补丁覆盖 77 个文件，SHA-256 为 `491f1684408ea2a49555c0b56a15569d02def6c66eb666d3b8a9aad0ff6911c3`。最后一次从归档重建后，77 个文件与开发副本逐一比较完全一致。

## 02–07 行为与待验证项

| 项目 | 已验证 | 仍需验证 |
| --- | --- | --- |
| 02 工具权限 | PTC 根视图仍会隐藏原始注册项。两个 Team 预设独立使用 Native。首位 Member 创建前后从同一注册视图列出可授权工具。Native、PTC 两组均确认未授权调用次数为零，授权后模型可见并执行一次。原有回合冻结、同名替换和 Manager 测试通过。 | 两种模式下完整对照 Manager、Worker 和同名重注册。验证预设的注册来源与额外授权不会混淆。 |
| 03 冷启动 | 用 checkSessionLog 和独立 ArraySessionData 恢复只读计量副本。普通、继承历史与换代相关测试通过。 | 备份副本升级与回退。单独比对 Team 账本、DSH JSONL 和可选 SQLite 的持久内容、登记、检查点及待处理输入。 |
| 04 压缩预算 | 先组装，再进入 pre-step 和 request，随后才写入系统消息。组装回调拿不到 systemUpdates。候选版按本步工具与消息增量估算，替换时扣除原文，普通重试不重复计入。真实提示由 Mode A 改成 Mode B，旧算法增量为零，新测试按实际追加消息计入。9 项预算测试通过。 | 请求前再次调用 assemble 会重复求值，动态提供方与最终刷新后的上下文可能不同。需录制模型请求对照移除、重试和压缩后重建，量化阈值附近的误差。 |
| 05 模型 | Web 和 Manager 使用 modelController.catalog()。现有目录、写入和重放测试通过，浏览器跑过 Manager 和编辑界面。 | 通过真实控制器模拟提供方部分与全部失败，再核对重试、未改路由及重放。 |
| 06 Web | 调整 UI 入口、React 19 的引用初值与异步渲染等待。触屏输入框使用 16px。测试在消息实际挂载后才断言恢复时不会再次闪烁。普通会话恢复、焦点及键盘流程通过。 | 独立 npm 安装后再用临时 profile 启动，确认与源码组合一致。 |
| 07 目录 | team_switch_workspace 只接受已加入的 Workspace ID，由 Host 解析路径并读回。A 加入 B 后仍在 A，A → B → A 保持会话和创建 Workspace 不变。未加入、伪造路径和退出后均拒绝。 | 缺失目录、消息和任务不自动切换、实际相对读写、AGENTS.md 与技能刷新、重启及旧目录事件恢复。 |

## 08 交付检查

- `npm test` 在 check:versions 停止。候选版仅声明 `>=0.3.0-rc.1 <0.3.0-rc.2`，CI 和正式文档仍是原线。直接执行 Vitest，3216 通过、1 跳过、1 失败。唯一失败是 public-baseline-statement.spec.ts 对 README 已认证下界的断言。没有跳过或放宽该检查。
- `npm run typecheck`、构建、guardrails、boundaries、comments、scratch、UI 审查通过。无 corepack，按仓库脚本直接运行 oxlint 1.76.0，73 个警告，无错误。打包 664 个文件，175 条内部运行时引用全部解析。
- 真实 Chrome 常规及深度各 21/21，分别保存 108 和 208 张截图。抽查桌面和 390×844 的 Team 与退出场景。深度验收后只整理了导入、测试和锁文件的过期例外，重新生成、构建并验证安装。
- 本机证据在仓库下 `artifacts/dsh-030-rc1/`。两个浏览器结果见 `full/summary.json` 与 `deep/summary.json`。安装对照见 `published-lock.json` 与 `candidate-lock.json`。该目录受 Git 忽略。

```bash
mkdir "$lab/published" "$lab/consumer"
(cd "$lab/published" && npm init -y && npm install --ignore-scripts --package-lock-only @deepseek-ai/dsh@0.3.0-rc.1 @contexera/dsh-agent-team@0.2.9)
(cd "$T" && npm pack --ignore-scripts --pack-destination "$lab/consumer")
(cd "$lab/consumer" && npm init -y && npm install --ignore-scripts @deepseek-ai/dsh@0.3.0-rc.1 ./contexera-dsh-agent-team-0.2.9.tgz)
```

发布版锁文件同时解析出 381 个 rc.1、102 个 0.2.2-rc.5 的 DSH 包。另在空目录同一命令中加上 `@deepseek-ai/dsh-agent@0.3.0-rc.1`，npm 报 ERESOLVE。候选包实际安装 703 个包。57 个直接 DSH peer 全部匹配，380 个 DSH 包均为 rc.1，只有一套 Cordis 4.2.0 和 React 19.3.1。Host、Tools、Remote、Member 压缩引擎、Webhook 五个入口均可导入。

上述安装禁用了生命周期脚本。尚未从独立 npm 安装启动完整服务、复核另一套官方 Team 的隔离或操作任何日常数据。未认证升级与回退。正式认证需完成上述缺项，并在确定版本策略后重新验证发布物及版本一致性。
