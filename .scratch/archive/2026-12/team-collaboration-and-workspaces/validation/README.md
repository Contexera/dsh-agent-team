# 证据与适用范围

[回到总记录](../README.md) · [文件快照](../materials/files.md) · 时间均为北京时间。以下区分团队实际协作、隔离环境回归和人工验收。未补记产品签收。

## 12 月 26 日 · 工作区第一版

原工作区记录中的六张桌面截图保留当时的交互。后来已有团队从常驻五套模板改为优先显示个人待办。初版直接新建队友，后来可复用已有队友并在写入前核对授权。

- [分区管理会话](../materials/workspace-isolation-overhaul/validation/manager-workspace-video-desktop.png) · [跨区看板](../materials/workspace-isolation-overhaul/validation/global-board-desktop.png) · [退出确认](../materials/workspace-isolation-overhaul/validation/agent-editor-leave-confirm-desktop.png)
- [空工作区](../materials/workspace-isolation-overhaul/validation/workspace-overview-empty-desktop.png) · [已有团队](../materials/workspace-isolation-overhaul/validation/workspace-overview-team-desktop.png) · [初版模板](../materials/workspace-isolation-overhaul/validation/template-dialog-desktop.png)

## 12 月 27 日 · 已有团队能接住一件事吗

本机 `web-dev` 的开发团队副本保留了成员和历史。使用当时已构建的预览，在「评测」项目给出一项只读复核请求。没有让真实团队试跑归档、退出或数据升级。

```text
18:22  发出请求 -> Vera 创建关联任务 #8，自己负责推进 -> Cole 认领
18:32  Cole 交付历史案例与判断
18:34  Vera 独立核对、验收 -> 回到原话回复
```

人没有逐步分派，也没有替团队点验收。观察中发现，执行期间人的待办为零，任务详情却突出「验收」。最终版本保留提前介入的权限，只在确实轮到人时突出它。一次协作只说明这条路径走得通。开发团队当时看到的是打磨前的构建。

两项历史提供了区别生效与验收的依据。#166 验收后仍需真实试用，发现字体、间距与开销问题，随后重开，最终取消并关闭。#165 的重启是验收后的生效操作。关键在于重启后是否还欠约定的检查。#166 早于本轮来源功能，无法据此判断新功能是否漏连。

## 12 月 28 日 · 打磨后的隔离回归

| 验证 | 观察到的结果 |
| --- | --- |
| `npm test` | 3,282 项通过，默认跳过 1 项存储性能基准。包含本仓库静态检查。 |
| `npm run typecheck`、`git diff --check HEAD` | 通过。补记时另检查了含新文件的完整快照。 |
| `npm run lint` | 本机缺 Corepack。用 `pnpm dlx oxlint@1.76.0 --disable-typescript-plugin packages scripts` 执行同版本检查，0 错误、4 警告。管理会话有两处多余展开，attention 测试有两处未使用声明。 |
| `npm run test:browser` | Chrome 与 Harness，9 组、24 项通过，136 张截图。之后修正了无说明时短项目名被截断。 |
| `npm run test:browser -- --deep` | 修正后 9 组、24 项通过，236 张截图。两次覆盖重叠，不累加。包含桌面和 390×844、切换管理会话、恢复普通 DSH。 |

[交接回归](../../../../../packages/agent-team/tests/task-transfer-v3.spec.ts)覆盖 10 和 11 的旧账本、退出后又转交、待安排和待验收恢复。[来源与事件](../../../../../packages/agent-team/tests/subscription-ledger.spec.ts)和[讨论提升](../../../../../packages/agent-team/tests/task-accountability.spec.ts)覆盖来源校验及重放。[组队重试](../../../../../packages/client-agent-team/tests/team-workspace-overview.client.spec.tsx)区分明确拒绝和写入成功但回执丢失。

### 打磨后的界面

以下是深度回归中使用测试数据的原图，来自本机 `artifacts/team-polish-20261227/verified/`。截图不含真实团队的对话。

- [独立任务卡](stream-mobile.png) · [同一条原话下两种结果](request-outcomes-mobile.png) · [从任务查看来源和其他任务](task-source-mobile.png)
- [已有工作区与待办](workspace-overview-team-mobile.png) · [复用已有队友](template-reuse-desktop.png) · [手动勾选第二位负责人](template-owners-mobile.png) · [归档前看交回哪些任务](member-impact-mobile.png)

本机复验线索在 `artifacts/team-polish-20261227/` 下的 `decisions.md`、`suite-verified.log`、`type-last.log`、`lint-verified.log`、`full-browser/summary.json` 和 `verified/summary.json`。测试未升级正式共享账本，未用最终构建替换运行中的预览，未验证长期协作频率。

## 12 月 28 日 · 归档前的键盘复查

模板里接收焦点的是原生 `summary` 和复选框。旧样式下，Chrome 已能用 Tab 到达说明入口，但实际轮廓为浏览器默认的 `auto`。在两处控件上应用 DSH 的 `:focus-visible` 样式，焦点环外扩 2px，避免盖住文字与勾选标记。没有调整焦点顺序或放宽审计规则。

```text
桌面   单独选模型       --Tab--> [填写个人说明]
窄屏   核对项目和分工   --Tab--> [x] @nova
```

[模板浏览器用例](../../../../../scripts/e2e/team-manager.e2e.ts)用 Tab 触发并读取实际控件的焦点样式。修复前说明入口的实线断言失败，修复后两处均为 2px 实线。查看[桌面说明入口](template-description-focus-desktop.png)和[窄屏负责人复选框](template-owner-focus-mobile.png)。截图来自独立测试数据，分别为 1440×960 和 390×844。

工作区概览的 7 项测试和 `npm run test:browser -- team-manager` 的 5 项验证全部通过。`node scripts/audit-ui-parity.mjs` 从两条警告降至零错误、零警告。剩余一条信息说明提及候选列表由输入框持有焦点，与本次模板无关。

修复后重新运行 `npm run typecheck`、`npm test` 和不带过滤条件的 `npm run test:browser`。类型检查通过，3,282 项测试通过，按默认配置跳过 1 项存储性能基准。常规 Chrome 回归覆盖 9 组、24 项全部通过，产生 138 张截图。上文的深度回归发生在本次焦点修复之前。
