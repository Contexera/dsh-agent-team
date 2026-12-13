# DSH 0.3.0-rc.1 第二轮复查

2026-12-13，沿用[首轮](rc-one.md)的 Team `1c77205c` 和 DSH [`bb6cdc3826`](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.1)。新版 Team 只面向 0.3.0 系列，旧用户保留 0.2.9。Manager 的其他目录需求独立处理。完整决定见[适配边界](../spec.md)。

## 如何复跑

在仓库根目录按首轮记录准备独立 Harness 和环境变量。下列命令从固定提交开始，两个补丁按顺序应用。不要叠加 alpha 补丁。第二份[复查补丁](prototypes/rc-review.patch)改动 13 个文件，SHA-256 为 `89f2d63d45575fb2bc31250d0163aad3eb4416722eac08a06734e5a62b7fa946`。

```bash
M="$PWD/.scratch/active/dsh-next-rc/materials"
export TEAM_REF=1c77205c6ccce35a7ef53b5c7e374b0cedc567b5
bash "$M/rehearse.sh" "$H" rc-one rc-review
```

要复跑全量测试，用首轮第 01 节不含 alpha 实验的干净副本。在应用 rc-one 之后、安装之前额外执行下列两行，再按原顺序运行。候选包沿用实验版本号，禁止发布。

```bash
git apply --check "$M/prototypes/rc-review.patch"
git apply "$M/prototypes/rc-review.patch"
```

## 可以直接复用的能力

- **冷启动**　首轮的 Team 代码从收件箱事件自行重建队列。DSH 已取出、尚未开始处理的消息可能不在队列里。超长历史还会提前换掉 Session。现在通过 [sessionData.open 的只读模式](https://github.com/deepseek-ai/deepseek-harness/blob/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87/packages/session/session-data-persisted/src/index.ts#L110)和 [getProjections](https://github.com/deepseek-ai/deepseek-harness/blob/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87/packages/session/session-projection/src/index.ts#L561)检查 DSH 的两个队列。读到补齐的结束事件、本代最近一轮中断或无法确认队列时保留原 Session，让 DSH 在正常恢复时[归还未处理的消息](https://github.com/deepseek-ai/deepseek-harness/blob/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87/packages/core/agent-loop/src/inbox.ts#L169)。这可能推迟一次换代。计量仍需要独立的 Session 副本，避免写回历史。
- **工具**　[旧入口](https://github.com/deepseek-ai/deepseek-harness/blob/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87/packages/core/agent-tool-presentation/src/index.ts)标记为废弃，并会再次加载注册器。两个预设只挂载一次原生注册器，删除旧 peer。普通会话的工具模式不变。PTC 下根视图只有 run_code，仍须从同一原生注册视图对比授权来源。
- **模型**　[模型控制器](https://github.com/deepseek-ai/deepseek-harness/blob/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87/packages/api/settings-controller/src/models.ts#L22)会把单个提供方的错误放在 failures，即使全部失败，请求也可能成功。编辑器原先只取 groups。现在显示失败的提供方名称和重试入口，保留可用模型，全部失败时隐藏空选单。Manager 和编辑器读取同一目录。没有接入普通 Session 的模型切换操作。

```text
模型
暂时无法获取以下提供方的模型：Provider B  [重试]
[ Provider A 的可用模型              v ]
```

## 仍需保留或单独评估的实现

| 范围 | 原因与下一步 |
| --- | --- |
| 压缩计量 | [组装回调](https://github.com/deepseek-ai/deepseek-harness/blob/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87/packages/core/system-prompt/src/index.ts#L802)结束后才生成 systemUpdates。[请求准备](https://github.com/deepseek-ai/deepseek-harness/blob/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87/packages/core/agent-loop/src/agent.ts#L432)也早于动态上下文刷新。回调拿不到最终增量，仅看长度会漏掉等长编辑。要用录制的请求量化重复组装的误差。 |
| 失败后的输入 | DSH 在 step/start 清除待处理标记。Team 的预算检查在这之后仍可能失败，不能据上游的中断修复删除出错时的消息归还逻辑。 |
| SQLite | 独立安装含 dsh-session-persistence-sqlite，缺少 Team 账本使用的 dsh-storage-sqlite。保留账本的内置存储实现。 |
| 上下文 | [deriveMessages](https://github.com/deepseek-ai/deepseek-harness/blob/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87/packages/core/session-store/src/index.ts#L573) 在旧版也有。可评估用它替换 Member、Manager 和 Workspace 规则里逐条读取事件的循环。需先验证投影裁剪和来源校验，依赖事件序号的已读判断单独保留。 |

## 对照验证

- 将最终版 member-cold-activation.spec.ts 放到仅有 rc-one 的副本，执行 `node_modules/.bin/vitest run --retry=0 member-cold-activation.spec.ts`。使用真实 JSONL、模拟计量和显式恢复，分别在中断结束事件写入前、写入后和待处理队列非空且历史超限时复现误换 Session。首轮 3 失败、5 通过。复查版 8/8，消息在队列和已接收事件中合计只出现一次。超长且队列为空时仍正常换代。相关 5 个文件共 79/79。
- team-member-editor.client.spec.tsx 的部分和全部提供方失败用例在改前都失败。复查后连同 team-edit-refresh-recovery 共 18/18。manager-reads、manager-writes、manager-member-adjust 共 51/51，其中用真实 ModelController 和可控制的本地适配器验证部分失败、全部失败和恢复。未访问外部模型服务。
- Chrome 常规复跑时 team-worker-lifecycle 在窄屏偶发报告 6px。连续开关面板 12 次，任务挂载后超出部分均来自 [StateDot 图标内部的半圆裁剪](https://github.com/deepseek-ai/deepseek-harness/blob/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87/packages/client/ui-primitives/src/client/StateDot.module.css#L86)。仅等待布局稳定仍复现 5px。现在等待两条记录，检查图标外框、文字及整行，排除装饰动画的内部元素。没有放宽 0px 阈值。单独复跑 2/2。
- 两个补丁全新重放后核对了复查补丁涉及的全部路径。四组类型诊断与 UI 错误均为 0，实验 5/5、组件 25/25。构建、产物检查和桌面版裁剪模拟通过。661 个打包文件，174 条运行时引用均可解析。oxlint 1.76.0 报告 70 个警告、无错误。
- 候选副本的 `npm test` 仍停在 check:versions。直接跑 Vitest 为 3217 通过、1 跳过、1 失败。失败是 README 认证下界仍为 0.2.2-rc.2，候选清单指定 0.3.0-rc.1。保持检查原样。只在正式切换版本声明时同步更新 CI、文档及清单。

## 独立安装与浏览器

在空目录安装最终候选包和 npm 上的 DSH rc.1。禁用安装生命周期脚本，临时 profile 通过 link 加载 npm 已解包的目录。没有链接开发源码，也没有从 registry 发布或下载本次候选 Team。复跑时设 T 为上面已经构建的干净 Team 副本。

```bash
C=$(mktemp -d)
(cd "$T" && npm pack --ignore-scripts --pack-destination "$C")
(
  set -e
  cd "$C"
  printf '{"name":"rc-review","private":true}\n' > package.json
  npm install --ignore-scripts --no-audit --no-fund @deepseek-ai/dsh@0.3.0-rc.1 ./contexera-dsh-agent-team-0.2.9.tgz
  export HOME="$C/home" DSH_HOME="$C/home/.dsh" DSH_TEAM_WEBHOOK_PORT=0
  export PATH="$C/node_modules/.bin:$PATH"
  mkdir -p "$DSH_HOME" "$C/workspace"
  dsh --profile web-dev --from-default-profile web --dump-default-config > base.yml
  dsh plugin --profile web-dev add "link:$C/node_modules/@contexera/dsh-agent-team"
  dsh --profile web-dev --dump-config > composed.yml
  cd workspace
  dsh --profile web-dev --host 127.0.0.1 --port 0 --no-open
)
```

- 安装 703 个包。直接 DSH peer 56 个均匹配，380 个 DSH 包全部为 0.3.0-rc.1。Cordis 4.2.0 和 React 19.3.1 均只有一份。Host、Tools、Remote、Member 压缩引擎、Webhook 五个入口都能导入。对照原发布包混装 102 个旧包的情况见[首轮](rc-one.md)。
- 首次运行在临时 profile 添加一个仅用于列出模型的 llm-pi-ai 本地提供方。api 设为 openai-completions，baseURL 为 http://127.0.0.1:1/v1，模型名为 Local RC model。使用 Chrome 打开启动器给出的本机地址，Team 页面创建 rc-builder，返回普通会话。没有发送推理请求。
- 另用临时测试插件通过 ctx.llm.registerAdapter 注册第二个本地提供方。先让 listModels 抛错，确认添加 Member 时看到失败提供方和可选模型。再允许它返回一个新模型，点击重试后出现两个模型，选新模型创建 rc-retry。重启后再次确认成员仍可见，退出后普通会话可用。两次启动 HTTP 200。官方 Team 的行仍在组合配置中，仅确认上述路径可用，完整权限隔离仍待验。
- 已检查桌面和 390×844 的模型提示与 Worker 面板。深度 Chrome 21/21，保存 208 张截图。常规首次 21 个场景通过，但 settings-and-tools 的 afterAll 关闭浏览器超时，命令退出 1，原因未查明。未更改配置，单独重跑常规组合 21/21，进程正常退出，保存 108 张截图。最终记录见 full/summary.json 与 deep/summary.json。
- 本机证据在仓库的 `artifacts/dsh-030-rc1/review/`。安装结果见 installed-lock.json、consumer-web-check.log、result.log、partial.log 和 restart.log，画面见 partial-desktop.png、partial-narrow.png、recovered-team.png。不要保存临时 profile 或含登录令牌的启动日志。

## 认证前

保留 active scratch。待验证旧 JSONL、SQLite 和 Team 账本的升级回退、动态请求计量、跨目录读写和指令、工具权限组合以及无效模型路由。将通过验收的行为迁入正式源码、测试、对应说明和 CHANGELOG，再按[兼容流程](../../../../docs/dsh-release-compatibility.zh.md)统一版本声明并复验。发布另行安排。
