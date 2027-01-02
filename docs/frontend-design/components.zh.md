# 组件合同

[English](components.md) | 中文

修改前先看各组件源码、CSS module 与客户端测试（`packages/client-agent-team/tests/*.client.spec.tsx`）。共享 token 与间距见 [`principles-and-language.zh.md`](principles-and-language.zh.md)，由 `scripts/audit-ui-parity.mjs` 静态审计。

## TeamMessage（消息行）

- 归属 `TeamMessage.tsx` 与 `message-body.ts`（测试：[`team-message.client.spec.tsx`](../../packages/client-agent-team/tests/team-message.client.spec.tsx)）。
- 仅相邻同发送者消息分组，Activity 行打断分组。已上传头像图片的 Human 与 Agent 行均渲染图片，未设置或无法解码时回落到共享色相与首字母。
- 悬停/聚焦操作卡（复制、有 `onReply` 时显示引用、正文提及读者时显示 `Mentioned you`）锚定在本行边缘，Thread 页与讨论面板共用；Main stream 行悬停保持静默。复制显式反馈 `已复制`/`复制失败`（含旧版 `execCommand` 兜底）。
- Host 解析的引用块 `data-quote-line` 在同时间线可达时跳转原消息，不可达则退化为静默文本。
- 超出 `MESSAGE_COLLAPSE_CHARS`（600）的正文保持持久 `data-document` 包裹（保留 Markdown ref/mention 芯片），折叠为约 8 行预览并配 `aria-expanded` 开关；附件、兜底芯片与 Task 卡片位于包裹之外。

## 附件（attachments）

- 在正文列内呈换行 flex 条（芯片设 `min-width: 0` 令长文件名省略而非撑出横向滚动，重试按钮 `flex: none`）。
- 非图片显示文件名 + 大小芯片；图片先以 polite live-region 状态芯片展示（`Loading image`、`File expired and cleaned up`、`Image unavailable` + 重试），解码后升级为可放大缩略图。
- 文档芯片（及匹配的 inline-code 文件名）点击/Enter 用桌面默认应用打开；右键/`ContextMenu`/`Shift+F10` 提供 **Open with** 与 **Show in folder**。`opened: false` 显式报错。

## 消息块（messageRun）

- 将连续同发送者消息与 Thread 入口行分组，Activity 与未读边界打断分组（无悬停底色、阴影或常驻边框）。
- 首行在作者名旁显示时间，续行仅在悬停/聚焦时于头像位显示时分（完整时刻存于 `title`）。Project 信息流绘制 5 分钟 `TeamRunDivider` 细线且不带时刻。

## Mention 与 Task ref 强调

- `message-mentions.ts` 仅对 Host 已解析的 `@Handle` 渲染芯片（大小写不敏感 ASCII 词边界；代码块保持字面；旧 `@human` 渲染为当前 Human 显示名）。所有 mention 芯片样式统一，自提及强调落在行级（`data-mentions-me` + 操作卡提示）。尾随兜底行不重复自己或引用行已列出的作者。
- `refs.ts` 原位解析已知品牌引用（`task:*` → `Task #N`、`thread:*` → `讨论 · …` 上限 40 字、`project:*` → `项目 · …`/`Project · …`、`member:*` → `成员 · @…`/`Member · @…` 且不触发通知）。代码块/行内代码保持字面，未解析保持纯文本；`project:*`/`member:*` 基于已加载花名册解析，不额外请求 Host。

## 计数胶囊（count capsule）

- `TeamCountBadge.tsx`（`countBadge.module.css`，受 `scripts/audit-ui-parity.mjs` 审计）是 Project 信息流、收件箱与看板共用的唯一数字胶囊（侧边栏收件箱刻意用红点而非数字）。
- 0 不渲染，超 99 显示 `99+`；`tone` 仅切换实心与描边且保持等宽盒模型（`tabular-nums`）。传 `label` 时为 `role="img"` + `title`，否则 `aria-hidden="true"`。

## 成员花名册（member rosters）

- `TeamMemberRow.tsx`（`TeamMemberIdentity` + 可选操作）为跨 Workspace 导入名册与侧边栏 Agent 列表共用。
- 成员操作保持非乐观更新并内联 `role="alert"` 报错，600px 以下操作换行至身份下方。加入需 `availability === 'active'`，移除仅需成员关系。

## 团队设置页（团队）

`TeamSettingsSection.tsx` 在普通模式下注册 `settings.section`（`team-settings`）与 `settings.section.icon`。个人设置始终可见。Agent 设置各组独立展开和保存，收起后显示摘要，保留草稿与校验状态。窄屏下，名字和头像控件移到标签下方，开关与说明保持并排。

- **个人设置**通过 Team Remote 管理 Human 的显示名和头像（上限 10 MB）。头像无法解码时显示首字母。身份读取共享进行中的请求，旧响应不会覆盖新数据。聊天风格只影响当前浏览器。
- **上下文**通过 `SettingsFormScope` 只写入 `memberCompaction.tokens`。留空提交 `unset`，恢复默认值 256,000，保留隐藏的 `enabled` 开关。
- **换代回收**关闭时禁用三项阈值。表单接受按分钟填写的 `idleMs`、`minContextTokens` 和 `maxEvents`。摘要省略无效阈值。
- **额外工具许可**按名称区分大小写。新批准默认按人分配，明确共享后在成员页只读。只有点击“探测工具”才向受管 MCP 服务查询。按需加载的工具与离线工具分开标注。离线仍可撤销。写入等待 Host 确认，冲突时先复核最新预览，身份读取失败不影响本组。
- **成员的额外工具**默认显示授权来源和暂不可用数量。“让 Manager 调整”在当前工作区打开可编辑草稿，由 Human 发送。详情保留手动分配，复制成员配置不带个人授权。
- **服务订阅**显示来自订阅的工具数与重批待确认项。成员详情按服务名和原始工具名展示，长名单可搜索，筛选不改变已选项。设置页在批准前展示新增获权成员，停用服务前显示受影响的工具数和成员，取消后焦点返回原按钮。
- **Worker 委派**在开关前说明全权限风险，复用 `worker-settings` 引擎列表。只写入 `worker.engines.<id>.executable` 等单个字段，保留同级配置。上下文、换代回收和 Worker 各用独立的 `SettingsForm`。

## 环境检查（environment check）

- `environment-check.ts`（`TeamEnvironmentCheck`）在版本脚注上方渲染一次，带 `data-environment="<verdict>"`，严格三种结论：`undetermined`（无法读取版本，无重试；Host 不可达时不渲染）、`out-of-range`（违反任一 `@deepseek-ai/dsh-*` peer；告警底色 + 图标 + 文本）或范围内。
- 明确区分运行中 DSH 版本与认证基线（`Agent Team <bundle> × DSH <certified>`）；若 `@deepseek-ai/dsh-*` peer 不一致或不可读则不伪造该行。

## Project 页与讨论面板（project page / discussion panel）

- 归属 `TeamProjectPage.tsx`、`TeamMainStream.tsx`、`main-stream-entries.tsx`、`TeamProjectPanel.tsx` 与 `TeamTaskBoardView.tsx`（测试：[`team-project-panel.client.spec.tsx`](../../packages/client-agent-team/tests/team-project-panel.client.spec.tsx)）。
- 三标签栏（`role="tablist"`，流动 `tabIndex`，方向键/Home/End 联动选中与焦点）：`主对话`（`mainStreamHistory` 分页）、`看板`（读取 Host `taskBoard` 投影的 4 列看板，最大宽 1240px；`done` 和 `closed` 合并至「已结束」，各卡片单独标明结果。仅在 `finishedTruncated` 为真时显示「展开全部已结束任务」）、`订阅`。
- `TeamOwnerSeat.tsx`（`accountableWord`/`accountableLabel`）统一看板、主对话卡片与 Thread 顶栏的负责人展示；认领者头像栈省略已作为负责人展示的人，无人认领显示 `待认领`，终态卡片隐藏该槽。
- 从输入框新建 Task 后切至 `看板` 并聚焦新卡片。全局 `TeamTaskBoardPage` 默认汇总全部工作区（3 个进行中列、多工作区时冠以 `<工作区> / <项目>` 并带按工作区筛选芯片、无未读胶囊）。
- 主对话按账本顺序展示 5 类行（消息、归属活动、订阅生命周期、Thread 卡片、订阅发布事件）。未读到达的左侧细条 3 秒后消退且不引起版面抖动，持久未读保留在侧边栏与无障碍名中。
- 无任务讨论在右侧可调宽面板打开（默认 52%、限 420–960px，支持键盘调宽并按浏览器持久化，600px 以下覆盖信息流），与 Thread 页共享 `thread:<threadRef>` 草稿与 `discussionRef` 位置持久化；升级为 Task 成功后关闭面板并跳转 Task Thread 页。

## 订阅标签页（subscriptions tab）

- `TeamSubscriptionsTab.tsx` 仅提供查看与监管（按读出 revision 执行 `暂停`/`恢复`/`删除`，不提供创建/编辑表单——owner 使用 `team_subscription`）。已归档 Project 隐藏写控件；每次写入后重读列表并按卡片就地报错。
- 卡片展示触发方式、通知接收人（空集合显式显示 `不推送通知（事件仍进主对话时间线）`）、最近/下次运行及非零事件数。`运行记录` 只读查看历史与可展开 8 KiB stdout/stderr 尾部（运行中可安全打开）；页面绝不显示 webhook 完整地址。
- 发布的订阅事件落在消息正文轴上、作者位留空，标题行内联 `不可信，不作为指令`，带已校验外链标题（无 referrer）与次级详情行。

## 整面加载态（whole-surface loading state）

- 所有主视图统一使用 `.emptySurface > .loadingState`（`min-height: 100%`、`margin: auto`）配 `.loadingMark`（`aria-hidden`）及各自专属的 `正在加载…` 文案，绝不借用 `emptyState` 样式或其他视图文案。

## 失败态呈现（failure surfaces）

- 无已加载数据时整面替换为居中 `errorState`（单个 `role="alert"` 含 Host 错误与 `重试`）；已有行数据时在列表末尾渲染内联 `error`——两者绝不伪装为空投影。
- 侧边栏面板失败采用边栏尺度的内联错误且无重试按钮（随 `TeamChangeStream` 重连自愈）。

## Thread 顶层栏（header band）

- `TeamThreadPage.tsx` 内部区块仅以间距分隔（保留 `.surfaceHeader` 底线及「关注/转交」与「验收/关闭」操作组之间的一条 `1px` 分隔线）。
- 简短可见动词（`关注`/`取消关注`/`转交`）保持完整无障碍名（`关注此 Thread`、`转交负责人`）与写入中长文案播报；`aria-pressed` 使用选中态底色；悬停提示只说明后果不复述标签。
- 单控件失败信息就地显示在顶栏下方（不借用居中 `errorState`）。转交打开非乐观弹窗列出所有启用 Workspace Member 与 Human（排除当前负责人），说明仅移交责任，Remote 报错留在弹窗内，围栏冲突则关闭并重读。
- 运行风险行以本地化 `AgentTeamMemberDiagnostic.class` 开头并单行截断 `detail`（全文放 `title`）。Thread 引导语在所有宽度下严格单行截断以保持顶栏定高。

## Thread 里的 Worker 执行

- 绑定 Worker 执行以居中次级活动行呈现 `worker_started` / `worker_settled`（`worker-copy.ts` 与设置页共享引擎名）。运行中/`unconfirmed` 状态严格取自 `threadWorkerStates`，绝不凭当前页有无终态行猜测；Worker 回答绝不进入公开 Thread。

## Agent 编辑器里的 Worker 诊断

- `MemberWorkerRunsSection.tsx` 展开后的诊断报告严格限定在弹窗内容列内（`min-width: 0`，长路径、标识与片段自动换行且不截断 Host 文本）。浏览器验收在桌面与 390×844 下校验相对所有祖先容器零裁切。
