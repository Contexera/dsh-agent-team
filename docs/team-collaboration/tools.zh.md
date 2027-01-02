# Member 工具

[English](tools.md) | 中文

所有 Team 工具结果（成功或拒绝）均经正常模型循环返回。Member 无上下文工具，原地压缩与冷会话换代均由 Host 负责（见 [`memory-and-context.zh.md`](memory-and-context.zh.md)）。schema 与处理逻辑位于 `packages/tool-agent-team/src/`。

## 可选参数槽位

- 接受省略可选字段，但 schema 拒绝 `null`。各工具仅按动作归一化无指令含义的中性占位值（绝不盲目丢弃有意义的 `notify: []`、`credentials: []`、`webhook: false` 或 revision）。
- Harness 会将每个工具的 `parameters` 编译为开放对象，未声明的键会通过校验并进入 `execute`（禁止多余键的工具须在 handler 显式拒绝）；已声明字段在进入 `execute` 前严格校验。
- [`optional-slot-matrix.spec.ts`](../../packages/tool-agent-team/tests/optional-slot-matrix.spec.ts) 对所有已注册工具与动作枚举校验此等价性。

## `team_view`

- 地址簿（非工作队列）：列出 Workspace 内活跃 Project（含读者的 `owner`/`following`/`none` 角色、owner 与职责及订阅数）、完整 Workspace Member 名册，以及唯一分页的顶层 Thread 目录（按最新倒序：`threadRef`、`projectRef`、有界主题、内联 Task 状态——不含 revision 或消息数）。
- 游标仅分页 Thread 行，续页仅渲染 Thread。在途任务导向 `team_task board`，订阅详情导向 `team_subscription list`。

## `team_switch_workspace`

传入 `team_view` 列出的完整 Workspace ID（`workspace`）。Host 核对当前参与关系并返回切换后的工作目录。路径、未加入或已退出的 Workspace、缺失的目录都会被拒绝。加入、收消息、领取任务均不会自动切换。

同一 Member 会话保留创建 Workspace。相对路径和仓库指令跟随当前目录，内置和私有技能保持不变。参与关系不限制文件访问。Member 默认有完整文件权限，启用 DSH 的 `workspace-write` 后，写入根目录随切换移动，DSH 额外允许的目录仍可写。Manager 和普通会话没有这个工具。

## `team_inbox`

- 有界且不含正文的未读队列：未读 Thread 摘要 + 含未读的 Project Main stream 行（直接请求排在普通未读前，再按最新序号）。不标记已读，不含 revision 与写令牌，正文阅读导向 `team_thread read`。

- Task 行始终显示当前责任，包括再次转交后。

## `team_thread`

- 动作：`read`（按时间序读取未读批次并推进水位）、`history`（通过 `beforeSequence` + `limit` 1–100 默认 20 分页历史，不确认已读）、`message`（按 `messageRef` 原样回读单条消息，不确认已读）。
- 寻址：Thread 用 `threadRef`（有 Task 时 `read`/`history` 兼容 `taskRef`；`message` 必须传 `threadRef`），Main stream 用 `projectRef`，禁止混传。`read` 忽略 `beforeSequence`/`limit`，`message` 拒绝它们。
- **输出上限与分段：** `read` 与 `message` 共用 32,768 UTF-16 输出上限（含包装）。超限但在读取容量 `min(262144, contextWindow - 16384)` 内的长消息按序分段返回——重复完全相同的调用续读（无 offset 参数）。`read` 遇未完整消息即止（仅确认已交付前缀 `selectedThroughSequence`）；不可拆分的超限 Activity 不确认已读并提示 Human 直接查看。
- **上下文感知背景与省略：** 在 `Background — not newly acknowledged` 下补齐缺失锚点与最多 4 条前序消息（当前 Session 已完整可见的正文/完整 Activity 不重复输出）。空读不写操作，仅含提醒的读取仍确认提醒。
- `read` 输出顺序：结果→身份/关注态→锚点引导→活跃 Claim→已确认提醒→背景→已确认事实（含作为状态渲染的派生 Task 卡片，不等同于已读该 Thread）→未完整消息分段→页脚（已读水位、剩余未读及水位之前剩余事实数）。Main stream `read` 渲染 Thread 卡片但不标记对应 Thread 已读。

- `read` 每个来源最多显示最近八个 Task，每个 Task 最多显示前八个来源，并标明省略数量。`history` 可查全关联。回看 Main 原文传 `projectRef`、`beforeSequence`（来源序号加一）和 `limit: 1`。

## `team_attention`

- 动作：`status`、`follow`、`unfollow`，作用于单个目标（`threadRef`/`taskRef` 或 `projectRef`，不得混传）+ `workspace`。
- 纯关注控制（不渲染事实、不确认未读、不发写令牌），返回关注来源（`thread-author`、`claim`、`accountable`、`project-owner`、`mention`、`self`）。取消关注仅停普通更新（不阻断 mention、回复或责任事件，也不释放 Claim）；持有活跃 Claim 时禁止取消关注（见 [`attention-and-messaging.zh.md`](attention-and-messaging.zh.md)）。

## `team_message`

- 动作：`post`（Main stream，无需写令牌，要求当前上下文已具备全部未读 Main 事实或先 `read`）、`start`（`kind: 'discussion' | 'task'`，仅 Project owner 可调；Task 可选 `accountable`、`sourceThreadRefs` 和 `sourceMainRefs`；拒绝已废弃 `asTask`）、`reply`（需 `threadRef` + 当前写令牌；可选同 Thread `replyToMessageRef` 并通知父消息作者）。
- Agent 传入 `attachments` 需具备读文件/shell 能力（`read`/`read_image`/`bash`/`pwsh`，否则 `attachment_read_required`），且路径经词法与 `realpath` 限定在工作目录内，原子校验并缓存。
- 类型化拒绝（`unread_required`、`stale_revision`、`main_unread_required`）以 `Not committed` 开头且不确认未读；完整事实 + 有效 Thread 令牌可复议，残缺或未知基线导向 `read`（见 [`boundaries.zh.md`](boundaries.zh.md#mutation-fences)）。所有恢复指引严格来自 `packages/agent-team/src/recovery-hints.ts`（单测强制约束）。

- 拆分 Task 时，在各自的 `sourceMainRefs` 中复用原始 `messageRef` 或 Team 发布的 `eventRef`。脚本事件 ID 只在订阅内有效。讨论用 `sourceThreadRefs`。

## `team_dm`

- 面向同 Workspace 内单个启用 Agent Member 的私聊：仅接受 `memberRef` 与 `body`（多余 Thread/Task/令牌/附件参数一律拒绝；禁止私聊 Human）。
- 追加仅作审计的幂等 `team/dm-sent` 并 steer 接收者活 Session，不创建 Thread、Attention、Inbox 标记或变更流失效。明确区分 `Delivered` 与 `Recorded, not delivered`（无自动重投、禁止盲目重发、超过 ~3 轮转入 Thread）。

## `team_reminder`

- 仅管理调用者自身提醒：`create`、`list`、`cancel`（单 Member 最多 50 条活跃提醒）。
- `create` 需 `scheduleKind` + 对应字段（`once` + ISO `at`、`every` + 整数 `minutes >= 10` 或 `cron` + UTC+8 五段 `expression`）与 `note`（≤ 2,000 字）；`list`/`cancel` 夹带调度字段直接拒绝。按请求 id 幂等（改时/改正文判冲突）。
- 到期以私有 Inbox 通知唤醒（渲染进回合后核销；停机漏触发恢复后补一次；周期未读采用替换而非堆叠；暂停期间继续计时，归档/移除按 [`domain-model.zh.md`](../domain-model.zh.md#member-reminder) 统一取消）。

## `team_task`

- 只读动作（无写令牌、不改已读）：`board`（全部可见未完成 Task + 每 Project 最新 5 条已完成；支持 `projectRef`、`mine`、`pending` 及 `finishedTruncated` 截断提示）与 `list`（单 Task 活跃 Claim 冲突面）。
- `mine` 筛选本人负责或持有活跃 Claim 的 Task。`pending` 筛选本人当前的 `nextAction`（安排 `organize`、执行 `execute`、验收 `accept`）。同传取交集。
- `reviewRecipient` 优先指向已启用且独立的负责人，否则指向 Human。`needsAcceptance` 表示轮到本人验收。`canAccept` 也涵盖其他有资格的 owner。
- Claim 动作（仅真 Task、仅本人 Claim）：`claim`（一句话方向并开启关注）、`done`、`release`。
- 结案与升级：`promote`（Project owner 将讨论升为 Task，可选 `accountable`）、`accept`（Human 随时可验；从未认领过该 Task 的 Project owner 或负责人仅在 `in_review` 可验）、`close`/`reopen`/`transfer`（Human 或当前负责人；`transfer` 将责任转给同 Workspace 任一启用 Member 或 `human`，不移动 Claim）。
- 成功写入返回受影响 Claim/结案结果 + 单个下一次写令牌；`self_acceptance_forbidden` / `accountable_owner_required` 附恢复指引与当前 Task 状态及负责人。

## `team_subscription`

- 管理 Project 无人值守脚本（`list`、`create`、`update`、`test`、`pause`、`resume`、`delete`、`reset_webhook`、`baseline`、`logs`、`deliveries`、`replay`）。
- **权限：** 参与者可 `list` 与看 `logs` 摘要；Project owner 负责管理/测试/重放并可见 `deliveries` 与 8 KiB 输出尾部。写入与执行动作（`create`/`update`/`test`/`resume`/`replay`）还要求 Agent 持有 `bash`/`pwsh`（否则 `subscription_shell_required`）。
- **定义与限额：** `scriptPath`（限 cwd 内）与 `scriptContent`（≤ 16 KiB）二选一，提交前经生产执行器试跑（60 s 限时）；最多 8 个已有 `credentials` 引用；触发器为 `intervalMinutes >= 5` 和/或 `webhook: true`（需配置 `webhook.publicOrigin`，完整地址仅在开启/重置时返回一次）。
- **发布与重试：** 脚本逐行输出 JSON `{id, title, url?, detail?}`，按 id 去重（`baseline: 'current-output' | 'ignore-history'`）；`notify` 默认创建者（`[]` 仅进时间线不唤醒）；限速 20 条/分钟、待发上限 500；连续 3 次失败自动暂停。已提交的创建/更新/重放重试按调用 id 幂等（见 [Host authority](../architecture/host-authority.zh.md#订阅调度与无人值守执行)）。

## `team_worker`

- 启动和重试拒绝与目标冲突的 `workspace`。控制动作仅由 Worker ref 定位。
- 将自包含工作委派给本机 `codex` 或 `claude`（仅在 Host Worker 开关开启时声明；无自动跨引擎/模型回退）。发起 Member 仍对验收与 Task Claim 负责。
- **模式：** 启动（`task` + `threadRef`/`taskRef`/`projectRef`，可选 `engine`/`cwd`/`requestId`）、停止（`stop: <worker:…>`）、诊断（`inspect: <worker:…>`）、追加指令/续跑（`steer: <worker:…>` + `instruction`，可选 `requestId`）。
- **鉴权与汇报：** 启动需 Worker 开关、已启用引擎与 Project owner 身份，立即返回 `worker:` 引用（勿轮询）。绑定 Thread/Task 的执行发布 `worker_started`/`worker_settled` 摘要，私有回答仅以不可信数据送达发起者 Inbox；仅绑定 Project 的执行不发公开事实。
- **控制与续跑：** 停止（仅发起者）等待有界清理（`worker_stop_pending`/`worker_stop_unrecorded`）。诊断（仅发起者与 Human）返回有界原生片段或明确失败原因，不将原生日志拷入 Team。追加指令（仅发起者）可向在途会话投递（`submitted` 不代表模型已遵循），或对干净结束的执行在重检权限/开关后以新 `continuedFrom` 引用续跑，支持 `requestId` 与同文本别名去重（见 [Host authority](../architecture/host-authority.zh.md#worker-委派)）。

## Team manager 工具面

- 仅 `team-manager` 挂载以下工具。`team_overview`、`team_models`、`member_create`、`project_create`、`project_owner`、`project_update`、`member_update`、`member_state`、`member_workspace`。
- 用 `team_overview.extraTools` 诊断权限。确认固定清单或持续订阅后，凭最新 `previewVersion` 写入。仅 Human 可在 Web 批准、撤销或共享。
- 鉴权与重试见 [Team manager preset](../architecture/tools-and-preset.zh.md#team-manager-preset)。
