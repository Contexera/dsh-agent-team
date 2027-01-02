# Host authority

[English](host-authority.md) | 中文

本页定义 Host 权威决策与故障边界：持久化提交、运行时副作用与派生投影。修改前先读 `packages/agent-team/src/` 源码与测试；上游 Harness 契约查 [`harness-navigation.zh.md`](../harness-navigation.zh.md)。

每个 DSH home 对应一个 Team 协作域。只追加 SQLite 账本（`ledger.ts`、`spec.ts`）是 Team 事实的唯一权威；Workspace 存在性与 Session 存储仍由 Harness 负责（见[存储复用](workspace-session-storage.zh.md)）。

## Ledger 权威与提交

### 规则版本与重放

- 所有变更通过 Host 权威提交单条持久化操作；投影、Inbox、工具、Remote 响应与 UI 严格派生自已提交操作，绝不维护并行权威。
- 只有显式读取提交已读状态。当前 Session 可见性可满足[变更围栏](../team-collaboration/boundaries.zh.md#mutation-fences)并决定[上下文感知展示](../team-collaboration/tools.zh.md#team_thread)（`selectedThroughSequence`），但重放绝不依赖 Session。
- 重放逐条精确重算期望 Inbox 增量。校验规则通过单调递增的 `team/rules-version-adopted` 标记演进（当前为版本 13，见 `ledger.ts`/`spec.ts`）。各段按其前序标记重放，不改写旧记录。旧构建遇到更高版本标记会拒绝加载。

- 版本 13 按 profile 和授权配置标识保存 Member 的工具分配。将共享工具改为按人分配时，Host 先在账本中写入保留名单和新的批准标识。只有 profile 设置接受该标识后，分配才生效。
- 版本 12 让离队成员同时交回推进责任和执行工作时，Task 状态仍由剩余 Claim 决定。采用此版本时，Host 按认领记录校正仍处于 `in_progress` 的未结任务，让早先离队后遗漏的安排和验收重新出现在待办里。
- 重放时校验每个 Task 来源都在创建前已经存在、属于同一 Project 且类型正确。Host 根据 Task 创建记录重建反向索引。变更只刷新相关视图，不向来源 Thread 追加事实，也不推进它的 revision。

### Inbox 增量与回复引用

- 可选的 `mainMarkers`、`mainAttention`（Member × Project，不进入 Thread 索引）及 Attention `source` 仅在变化时写入，确保历史段字节一致重放；缺失旧 `source` 在加载时推导后再做严格校验。
- 所有未读事实（mention、关联回复、已关注 Thread/Main 的普通更新）走同一立即唤醒路径；进程内 `covered` 签名避免重复投递，排队中的未读通知采用替换而非堆叠。
- `replyToMessageRef` 在提交前校验同 Thread/Main 存在性，将父消息作者加入直接接收者，并在读取时实时派生引用预览 `replyTo`（不重复落盘）。

## Lifecycle 与通知

- 鉴权、幂等、版本校验与有界合并通知全部由 Host 负责（预算见[通知与消息](../team-collaboration/attention-and-messaging.zh.md)）。通知只是提示，不是第二权威，也不承诺精确一次处理。
- 已提交的 Session 切换（`renewed`/`recycled`/历史 `rolled-over`）只记录目标绑定；退旧与启新是可收敛的 Host 副作用，由启动恢复或 `recoverMember` 补完。
- 每个非 `enabled` 状态（`suspended`/`archived`/`inactive`）对应唯一幂等外部副作用集（见 [Member 生命周期](../domain-model.zh.md#member-lifecycle)），提交后与启动时均重复收敛。启动永不激活非 `enabled` Member，失败副作用记日志待下次重试，单 Member 生命周期操作按提交顺序串行（不同 Member 与 manager 互不阻塞；manager 卸载保留 100 ms 排空宽限）。
- Task 提醒（`team/reminder-raised`，事件触发）与 Member 提醒（`member-reminders.ts`，定时器+事件驱动）写入私有 Inbox 标记；消费需匹配标记序号以防旧通知误消新触发，消费写入失败则撤销覆盖状态做有界重试。
- Task 提醒和 Member 提醒分别合并各自的评估请求。评估失败后，后续触发可重新启动评估。
- 投递副作用（提交监听、Client 失效、唤醒）在提交后的容错边界内执行；影响 ≥ 8 个身份的提交改入每 Member 有序队列延迟派发。唤醒失败清除通知覆盖以便下次提交重试（不二次写账本）；DM 失败返回显式“已落账未送达”错误。

## 哪些操作会唤醒 Member，以及 Member 卡住时怎么选

| 原因 | 触发来源 |
| --- | --- |
| `commit` | 任何触达该 Member 的已提交操作（mention、DM、Task/Claim 活动、升级、验收） |
| `transition` | 已记录 Session 切换的退旧/启新乱序完成（重算的 Inbox 排在承接输入之后） |
| `activation` | 全新激活（若承接了前代输入则携带前 Session id） |
| `running` | Member 自身 `agent/status` 切为 `running`（每次切换最多一次） |

`recoverMember` 按顺序命中第一条修复路径（绝不重置上下文代际）：

| 条件 | 动作 |
| --- | --- |
| 句柄缺失或活句柄 Session id ≠ 账本绑定，且存在已记录切换 | 补完该切换 |
| 持久状态 ≠ `enabled` 但仍存活句柄 | 补完该状态的清理副作用 |
| 活句柄丢失 preset 组合 | 原地重新激活 |
| 无任何活句柄 | 重新激活 |
| 其他（存活、已组合、已绑定，含 error 态 Member） | steer 发送恢复提示 |

Member 状态上的 `diagnostic` 仅由运行时派生（不落盘），Host 重启后要到下次唤醒才重新得出。

## 变更流与 Projection

- `session-event-cursor.ts` 基于只追加事件维护 Member 时钟基线；`contextContinuity` 支持增量实时折叠与完整落盘日志检查。
- `changes({ scope? })`（`index.ts`）是作用域流式 Remote（workspace/project/thread/presence；省略 scope 仅观察共享投影）。Thread 读取与 DM 不推进共享版本；私有提醒会失效对应 Task Thread 作用域以刷新 Human Inbox。
- Client `TeamChangeStream` 通过 Harness `ctx.remote.$stream()`（`/api/remote.mux`）按作用域共享逻辑流。每次新基线或重连基线（即使版本不变或更低）均触发全新 Host 重读，并发读取合并并保留尾随重读，无长轮询兜底。
- 投影按用途设界：`view` 只扫描到分页上限；`includeCatalog` 补充完整地址簿；`includeWorkspaceDirectory` 提供 Workspace 目录；重放派生的按 Task Claim 索引避免全账本扫描。

## Session 持久化与重放

- 本 bundle 目标为 DSH `0.4.0-rc.1` Session 持久化（Harness 负责 v0–V4 JSONL 格式迁移）。Team 仅对旧版 `team/thread-read` 快照保留原地窄归一化，禁止新增自定义 Session 迁移或兜底存储路径。

## Attention 与 Inbox 权威

- Thread Attention 是私有 Member × Thread 状态；Host 是唯一 Inbox 权威。`inbox` 对完整未读队列排序并保留全量计数，但仅对返回行物化预览；`threadObservations` 返回有界观察历史与完整当前关注者集合。

## Session 策略与上下文压力

- Team 托管 Session 使用隔离 Team preset 与 `danger-full-access`；未命名 Member Session 以 handle 为标题（显式标题优先）。
- Member 上下文完全由 Host 管理、无模型侧上下文工具：`member-compaction-engine.ts` 委托 Harness `BasicCompactionEngine` 原地压缩，`team-context-management.ts` 在唤醒边界换代冷 Session（`team/member-session-recycled`）。阈值见 [`memory-and-context.zh.md`](../team-collaboration/memory-and-context.zh.md)。
- 换代中的 Member 报告不可用并带 `rollover` 诊断，直至新代激活完成。
- 终态恢复优先按 Harness 结构化错误码分类（`RATE_LIMIT`、`TRANSPORT`/`TIMEOUT`、429/503 → 连续上限内自动重试；quota/auth/context/request → 交人工）；仅无码错误回退窄文本签名。回合开启前被丢弃的 Team 通知记录进程内 `agent/inbox/discarded` 诊断。

### 换代与输入重放

由 `team-context-management.ts`、`wake-recycle.ts`、`context-projection.ts`、`context-codec.ts` 与 `context-source.ts` 负责：

1. 等待真正空闲，并在提交接缝复检持有作业与普通输入队列（有排队普通输入则推迟换代）。
2. 在 `agent.runMaintenance` 内以 Host 身份提交幂等 `team/member-session-recycled`，记录旧日志偏移 `inputFromSeq`。
3. 退旧（步前围栏、销毁并归档，绝不删除）并激活新代（血缘记在账本，Session 头不写 `parentSession`）。
4. 从 `inputFromSeq` 折叠旧日志，按 Message id 去重后用 followup 补发未消费输入（重新生成 `agent-instructions`），并重算 Inbox。

崩溃恢复完全基于落盘日志（不依赖进程内存）。不可读旧日志对三类有界错误放行告警：日志损坏（尾部修复）、artifact 缺失（被删除或移走）或 `SessionFormatUnsupportedError`，IO/未知错误一律 fail-closed。

本代持久事件超过 `maxEvents` 上限时无论缓存是否还热都换代（常驻内存随日志本身增长），`recycleMember` 按操作者要求在总开关与同套运行时防护下提交同一 transition。

## 私有记忆、归档与身份效应

- Member 身份、归属、参与与私有记忆注入均由 Host 实时推导（见[`memory-and-context.zh.md`](../team-collaboration/memory-and-context.zh.md#member-上下文注入)）；`workspaceRulesForAgent` 读取 Team 持有的 Workspace 规则文件但不写入账本。
- `$DSH_HOME/agent-team/members/` 下私有目录（`private-assets.ts`）在激活时初始化；启动不清理未知目录。删除与旧冒号目录迁移严格限定在当前进程 `$DSH_HOME` 内，越界路径拒绝操作并告警。
- 归档（`archiveMember`、`archiveProject`）从所有活跃投影、引用解析与按引用读取中隐藏实体（返回显式已归档错误），释放活跃 Claim 并记录 `claims_released` 活动、清理 Attention/标记，但保留完整账本事实（及 Member 私有记忆/日志）。当前无恢复入口；`updateProject` 局部编辑在账本串行段内合并。

## Member capabilities 与 skills

### 持久意图与回合边界效果

- Member `capabilities`（`tools.allow`、`skills.allow`）原样落账以保证跨版本重放，偏差以非持久化 `capabilityWarnings` 与 `capabilityState`（`applied` | `pending`）暴露。编辑为局部更新（`null` 清除，省略保留）。
- 激活执行 `mount → restrict → validate`（`member-tool-policy.ts`），并在成员作用域挂接常驻 `NativeToolRegistry` 视图按同一权威过滤 own-scope 注册（保留 `shouldDeclareTool` 单点）。旧 `extraToolGrants` 与新 `extraToolGrantPool` 在 `turn/start` 同步冻结，新授权不得重开基线或受保护项。
- Host 侧工具守卫直接校验实际能力：`team_subscription` 写入需持有 `bash`/`pwsh`；Agent 通过 `team_message` 发送 `attachments` 需持有读文件/shell 能力，且路径经词法与 `realpath` 双重校验限定在工作目录内。
- 活体编辑在单 Member 生命周期队列的回合边界生效（记录 `wait-turn`/`wait-external` 耗时）；关机释放等待且不改动已退上下文。实时生效失败绝不放宽权限（授权策略失败收紧回无额外授权基线，再失败则步前拒绝）。
- Remote `updateMember` 返回 `effect`（`applied`、`already-applied`、`deferred:*`），失败抛出并附 `model-apply`/`capability-apply` 诊断；manager `member_update` 保留已提交回执并返回 `failed:*` 避免模型重复重试。生命周期重放收敛至行当前持久状态。

### 模型路由持久化

- Member 始终运行显式模型路由（不得清空回 Host 默认；缺 `model` 的历史行按当前 Host 默认唤醒）。
- 仅当 Member Session 的 `request/header` 证明切模通过压缩守卫后，Host 才写回 `team/member-updated`——跳过无变化路由、被拒切换与已过时 header。推理档位保留在 Session 日志内。

### 隔离的 skill 目录

- `member-skills.ts` 为每个 Team preset 挂载隔离技能注册表，仅注册 Team 路由器（Host 全局技能绝不渗入 Team，普通 Session 保持使用 Host 注册表）。
- Member 扫描顺序：只读 `packages/agent-team/core-skills/` 优先，其次可写 `$DSH_HOME/agent-team/members/<member-dir>/skills/`。manager 扫描顺序：只读 `packages/agent-team/manager-skills/` 优先，其次可写 `$DSH_HOME/agent-team/manager/skills/`。两套根互不交叉；`skills.allow` 在回合边界过滤可见性。

## Host 服务面（`ctx.agentTeam`）

- **Remote 方法（`index.ts` 中 `@Remote`）：** 由生成的 Typert 产物强类型化，是唯一 Human/Client 控制契约（无 CLI/`bin`；webhook 入口仅作外部事件投递）。
- **Host 内部方法：** 供进程内调用（`memberForAgent`、`status`、生命周期内部），不提供外部兼容承诺。preset 行必须在执行时动态解析 `ctx.agentTeam`，禁止声明期静态捕获。

## 订阅调度与无人值守执行

`SubscriptionScheduler`（`subscription-runtime.ts`、`subscriptions.ts`）全局限并发 4 个脚本运行（同订阅互斥），合并每订阅定时器，限速 20 事件/分钟/订阅，准入时重读账本终态。

### 私有历史与清理

`subscription-store.ts` 持有私有 `agent_team_subscriptions` 域（非账本事实）：`checkpoint`、最新 50 条 `runs`（8 KiB 流尾部）、最多 10 条已耗尽重试的 `deliveries`（7 天 TTL）、`replays` 与待处理 `admissions`。删除与 Project 归档在共享写锁下清空所有私有表（启动补完中断清理）。所有 Project 读者可见运行摘要；仅 Human 与 Project owner 可见输出尾部与失败文本。

### 成功、失败与发布上限

- 成功在持久化输出接纳处线性化（退出码 0 且 0 事件计为成功），经加锁读改写 checkpoint 且仅绑定当前 revision。
- 未发布事件上限 500：已达上限→跳过且不计失败；单批 > 500→永久拒绝；轮询溢出→失败；webhook 溢出→保留 admission 等待空位。
- 轮询/webhook 失败累加连续失败计数（试跑不计）；连续 3 次触发 Host 自动暂停 + Main stream 通知 owner。恢复需试跑并提交后才清零计数。

### 重放回执与已提交重试

- `replay` 按当前或收到时的定义走常规准入与限额（成功清零失败计数，失败不累加）。执行前先落盘 `requestId` + `running`；冲突直接拒绝，重试 `running` 意图绝不自动重跑（账本已接纳则返回结果，否则报告缺失）。
- 已提交的创建/更新重试先复核当前权限，再按落账源码/选项校验幂等，不重复读文件、查 origin 或跑脚本（无法校验的旧路径重试拒绝并返回已提交 `subscriptionRef`）。

### Webhook 入口与持久准入

- `webhook-ingress.ts` 在 `isolate: { webServer: true }` 下挂载独立 `WebServer`，监听 `127.0.0.1:${DSH_TEAM_WEBHOOK_PORT ?? 3081}`，仅接受 `POST /team/hooks/<token>` 并恒定时间比对 token 哈希。
- 严格请求边界（绝不静默截断）：`202` 持久准入、`404` 未知/已删/已归档、`409` 已暂停、`429` 队列 ≥ 10、`413` 请求体 > 256 KiB、`431` 转发头 > 1 KiB、`415` 非 identity 编码、`400` 非 UTF-8、`405` 非 POST、`5xx` 存储故障。
- 仅向 stdin `{headers, body}` 转发 `content-type`、`user-agent` 与 `x-*-{event,delivery,signature*,timestamp}`，注入 `DSH_TEAM_TRIGGER=webhook` 与稳定 `DSH_TEAM_DELIVERY_ID`。失败按 1/5/30 分钟重试，第 4 次转可重放 `deliveries`。重置地址轮换哈希与 `generation` 而不递增 revision。

### 脚本执行边界

- 经 `ctx.shell` 在 Project Workspace 下以 `workspace-write` 沙箱执行（60 s 超时，经 `stdoutMaxBytes=1` spill 读取校验 65,536 B UTF-8 JSONL，禁止提权）。shell 家族探测一次并缓存；无可用沙箱拒绝运行。仅注入 `DSH_TEAM_*` 与按次解析的 `ctx.credentials`，不透传 Host 进程环境。

### 每个 DSH home 只允许一个 Host

- 每个 `$DSH_HOME` 最多运行一个 Host（定时器与私有 checkpoint 无跨进程锁）；并发 profile 必须使用独立 home。

## Worker 委派

`WorkerRegistry`（`worker-service.ts`）与 `TeamWorkerProvider`（`worker-runtime.ts`）将 Host 鉴权/账本记录桥接到 Host 级单挂载的 `@deepseek-ai/dsh-subagent`。鉴权在拉起进程前校验账本目标一致、Project owner 身份及 Host Worker/引擎开关；`requestId` 幂等去重并拒绝参数冲突。

### 引擎策略与工具可见性

- 每次委派按需通过 `@botiverse/oar` 打开单个会话（默认 `danger-full-access`；Codex 沙箱模式在握手窗口瞬态经 `OAR_CODEX_SANDBOX` 传递并还原）。
- Host Worker 开关在回合边界动态控制 `team_worker` 声明与 `team:project-owner` 提示段落，不影响在途执行。
- 绑定执行（`taskRef`/`threadRef`）写入 `team/worker-started` 与 `team/worker-settled`（公开摘要事实；私有回答仅以不可信数据送达发起 Member Inbox）；未绑定执行（`projectRef`）不发公开 Thread 事实但保留持久记录。
- `threadWorkerStates` 从执行记录实时派生；前 Host 遗留 `running` 记为 `unconfirmed` 且不自动重试。
- `WorkerRegistry.stop`（`team_worker stop` 与 `stopWorker` 共用，仅发起者或 Human 可调）限时 10 s 等待底层清理；清理未确认记为 `failed` 而非 `stopped`。插件卸载时拒绝新开、最多等 5 s 启动/steer 与 11 s 终态，超时未完封口为 `unconfirmed`。

### 只读查看一次执行的诊断

- Provider 在会话销毁前捕获原生锚点（最新 128 turns、已提交输入 UUID、绝对 `.jsonl` 路径）附于不可枚举结果属性；捕获失败不改变执行终态。
- `readWorkerHistory`（`worker-inspection.ts`）校验绝对路径落于引擎目录（`sessions`/`projects`）、读写前后文件身份一致、首行会话头匹配、8 MiB 读取上限、凭据形态整段脱敏及续跑 turn 边界隔离。详细诊断仅对发起 Member 与 Human 可见。

### 给 Worker 追加指令或续跑

- 在途 `steer` 经 OAR `Session.deliver(..., { when: 'now' })` 投递，并持有原子关闭围栏避免空闲切换丢输入；回执仅表示 `submitted` 而非模型已遵循。
- 正常结束的执行（含干净失败）经 `SessionOptions.resume` 续跑为带 `continuedFrom` 的新关联执行，分配新 `SubagentRun.id` 并重新校验所有当前开关/权限/Member 状态；账本约束同一原生对话最多一个运行中执行且每执行最多一个直接后继。
- steer 准入与结果均为私有账本操作（按 `requestId` 幂等、同文本别名去重、不递增 Thread revision）；未确认准入记为 `worker_steer_unconfirmed` 且绝不自动重发。

## Composer attachments（cache，不是 archive）

- 存放在有界缓存 `$DSH_HOME/agent-team/attachments/v1/<attachmentId>/`（单文件上限 10 MB、文件名清洗、按 `requestId` 幂等）；Message 存元数据并在正文记录 `[attachment] <path>`，由 Client 剥离渲染为缩略图/芯片。
- 启动与每 24 h 清理：已引用超 72 h、孤立或损坏超 24 h 移除（在独占访问下复核账本引用；忽略符号链接与外部目录）。Agent 传参路径原子校验并拷贝入不可变缓存，提交失败自动回滚清理。

## Human profile 与版本脚注

### Profile 权威与迁移

- Human 显示名与头像引用存于 Host 行 Config 命名空间 `contexera-agent-team-host`（头像字节持久存于 `$DSH_HOME/agent-team/human/v1/`）。
- Agent 成员头像为纯展示数据（不进账本与模型上下文），存于 `$DSH_HOME/agent-team/member-avatars/v1/<memberUuid>/`，由 `listMemberAvatars` 与 `get/put/removeMemberAvatar` 提供服务，具备按成员串行写、目录防逃逸、归档成员拒写以及永久删除成员时自动清理。
- `host-row-settings.ts` 在启动时将旧 `wowyuarm-agent-team-host` 运行字段（及旧 `agent-team-human` 名称/头像）迁入当前 user 层未设字段，跳过 `!!js` 表达式、与活 Member 冲突的 handle 及不可读头像；非 Host 旧行 id 直接跳过。

### 设置读取与写入

- 8 个类型化 Remote 服务团队设置页：`probeMcpServer`、`humanProfile`、`put/get/removeHumanAvatar`、`toolCatalog`（独立发现视图），以及 `extraToolGrants`/`mutateExtraToolGrants`（带 revision fence，含规则版本 13 的 `team/member-extra-tool-grants-staged` 两阶段转按人）。
- 用 `team_overview.extraTools` 查询授权来源和受阻原因，翻页时沿用原查询与游标。确认固定清单（`grantRefs` 或 `previewRef`）或明确确认 `previewSubscription` 后，携当前 `previewVersion` 调用 `member_create` 或 `member_update`。预览过期须重查。Manager 不能调用获配工具。
- 订阅跟随后续首次获批的工具，包括写操作。重批后须单独分配或重新确认订阅。排除单项前应确认改用固定清单。全员共享项须由 Human 在 Web 改范围。DSH 不提供稳定实例 ID，复用同名服务前须先停用旧服务，再探测并确认新服务。
- 旧 `extraToolGrants` 仍经带 revision 的 `set` 更新（绝不用 `unset`，确保 `[]` 为显式撤销）；`extraToolGrantPool` 仅在首次池写入时生成 profile `configId`，撤销与重试绝不复用批准 ID。
- 撤销历史（含 `#82` 旧共享撤销）确保仅已核验活跃 `serviceId` 的首次批准自动跟随成员 `serviceSubscriptions`；重批、共享转换与补归属均受 `confirmedRevision` 约束。上游缺实例身份时经显式 `retire-service` 防止同名重建服务继承旧订阅。

### 安装版本与更新检查

- 版本脚注读取已安装包 manifest（`installed-manifest.ts`），后台至多每 12 h 检查一次 npm `latest`（`human-update-check.ts`；`DSH_AGENT_TEAM_UPDATE_CHECK=0` 关闭新检查）。`human` 为永久保留别名，跨改名持续支持 `@human` 提及。

## 重放与 Inbox 的执行顺序

### 重放执行顺序

1. `replayLocked` 经 `runTarget` 重读实时订阅状态。
2. 执行前先拒 `requestId` 冲突；已结案且未过期直接返原答案；`running` 意图绝不自动重跑（若账本已接纳则补齐答案）。
3. 加载源码/执行前先落盘 `running` 意图（区分 `current`/`received` 定义）；写意图失败直接中止。
4. 在订阅写锁内先写答案再写墓碑（存储异常仅记日志不掩盖已投递事实；若与删除竞态且账本已接纳，仍报已投递）。

### Inbox 投递顺序

1. `deliverInboxNotice` 读取单次持久未读快照（Thread、Main、提醒、Worker）；空快照撤销覆盖直接返回。
2. 存在排队普通输入强制走 followup（防 steer 插队）；未变化的 `covered` 集合提前退出；待处理恢复通知保持不动。
3. 移除旧 Inbox 通知，渲染新通知并仅追踪实际渲染出的提醒触发（在消费认领时核销，不在入队时核销），覆盖集合只记实际渲染出的事实。
4. 调用 followup/steer 前先累加重试计数；投递失败撤销覆盖但保留计数（不变量异常继续上抛；绝不回滚账本提交）。
