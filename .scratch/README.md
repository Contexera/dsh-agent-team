# 工作资料目录索引

`.scratch/` 保存跨会话工作项的设计快照、研究、可委派 tickets、原型、评审和验收证据。它不定义当前产品行为、公开 API、稳定维护流程或架构边界；这些以 `packages/`、测试、package README 和 `../docs/` 为准。

**怎么在这里工作（工作项结构、信息权威、ticket 就绪、worker 派发、评审、验收和生命周期）见 [AGENTS.md](AGENTS.md)。**

新工作项以 `spec.md` 保存当前设计快照，旧记录可能使用 `DESIGN.md`。实现评审记录位于工作项的 `reviews/`，需要 Human 或指定验收者确认的证据位于 `validation/`；实施记录不改写原 ticket 契约。

## 目录

```text
.scratch/
├── active/                 # 尚未结束的工作项（Git 忽略）
├── archive/YYYY-MM/<work>/ # 已完成工作项的历史资料（进 Git）
└── local/                  # Git 忽略的私人草稿和临时输出
```

## 当前工作项入口

未结束的工作项位于 `active/<work>/`（Git 忽略，不随仓库分发），本索引不列其中的本地条目；工作项结束时移入 `archive/YYYY-MM/`，其 README 会被追加到下面的已归档清单。

## Archived 已归档工作项与证据

> 2026-09-23 之前的记录使用拆分前的扁平 docs 路径（`docs/architecture.md`、`docs/frontend-design.md`、`docs/team-collaboration.md`、`docs/development.md`）；它们对应现在的同名目录。归档正文保留当时写法，入口与出口链接指向新位置。

| 月 | 工作项 | 一句话结论 | 链接 |
| --- | --- | --- | --- |
| 2027-01 | member-extra-tools | #163 按成员分配额外工具五票：Web 按人分配与安全升级（账本 v13）、Manager 分配与诊断、复用 DSH 原生按需加载（160 项工具场景成员首轮仅见 1 个入口 vs 普通会话 160 份定义）、服务订阅与撤销重批、存量会话收窄恢复；集成审查通过，Chrome 验收 25/25（147 截图）。归档时 Human 体验验收未完成，改在其他环境继续评审，票据保持历史 review 状态。 | [README](archive/2027-01/member-extra-tools/README.md) |
| 2026-12 | dsh-040-rc1-adaptation | DSH `0.4.0-rc.1` 适配与认证：55 个直接 peers 与 `engines.dsh` 移至 `>=0.4.0-rc.1 <0.4.1`、`cordis ^4.3.0`，适配 Workspace v3 环境模型、`remote:*`、`agent/request-finish` 与新版压缩引擎，删除手动 `OutputClamp` 与未使用 `dsh-client-ui-input-trigger`，加固 Manager 冷重载返回竞态；全套单测、9/9 `--deep` 浏览器（24/24、238 截图）、381 包单代安装及 `0.3.0-rc.1`→`0.4.0-rc.1` 升级/回退全绿。 | [README](archive/2026-12/dsh-040-rc1-adaptation/README.md) |
| 2026-12 | team-collaboration-and-workspaces | 分区保存团队管理会话与记忆，保留全局收件箱和看板。支持模板复用队友、从原话追踪任务、独立验收和离队交接。含两版界面、设计取舍与规则 12 升级说明。 | [README](archive/2026-12/team-collaboration-and-workspaces/README.md) |
| 2026-12 | dsh-030-rc1-adaptation | DSH `0.3.0-rc.1` 适配与认证：56 个 peers 原子移到 `>=0.3.0-rc.1 <0.3.0-rc.2`，新增 `team_switch_workspace`、删除冷启动重放等绕行实现并修复两条丢输入路径，3222 单测与 21/21 双浏览器验收、380 包单代安装、升级回退双向通过，随下一版 Team 发到 `next`。 | [README](archive/2026-12/dsh-030-rc1-adaptation/README.md) |
| 2026-12 | ax-context-overhaul | Agent Experience 上下文治理与两轮盲评消融（30 组隔离运行）：新增 `check:guardrails`（7 类静态护栏 + 9/9 红→绿变异单测，接入 `npm test` 与 CI）、根 `AGENTS.md` 压减 `60.6%`（`8218→3235 B`）、三组包 README 去重 `89.5%`（`122.5→12.8 KB`）、四大双语文档瘦身 `76.4%`（`406.8→96.0 KB`，收紧块上限并加整篇字节上限），两轮累计减重 `422.7 KB`（`−79.1%`）；Round-2 必读文档对决 12/12 探针全过且精简版中位盲评分 `97.0` 反超旧长文 `95.5`。 | [README](archive/2026-12/ax-context-overhaul/README.md) |
| 2026-12 | perf-system2-overhaul | 端到端性能与客户端包瘦身：AST 剥离浏览器 Remote 非校验元数据（100% 保留普通/严格/结果 Zod，`client.js` `1244.2→655.7 KiB` raw / `−35.2%` gzip）、Host 账本冷启 `469.9→170.9 ms`、`taskBoard` `12.5×–15.4×`、零未读 `inbox` `6.8×`、`visibleTeamSurface` 缓存 `~68×`、滚动 DOM 读取 `2995→0` / `5223→22`（O(1) 同步平移防回拉）；复审 4 项问题闭环，3152 单测与 21/21 浏览器全绿。 | [README](archive/2026-12/perf-system2-overhaul/README.md) |
| 2026-11 | manager-evidence-judgment | manager 获得当前 Member Session 的权威定位与安装版 canonical 只读 reader，并补强开放的管理诊断方法；实际 pack、输出边界、分段续读和权限拒绝经独立验收，未声称真实模型质量提升。 | [README](archive/2026-11/manager-evidence-judgment/README.md) |
| 2026-11 | e2e-runtime-optimization | 全量 E2E 按重/轻 lane 分组：`team-journey` 与 `team-manager` 串行，其余 7 条 lane 限制为 2 Worker；3 次全量 21/21、200 截图通过，均值 `151.51s`，相对 `193.35s` 串行基线下降约 21.6%。 | [README](archive/2026-11/e2e-runtime-optimization/README.md) |
| 2026-11 | e2e-agent-test-routing | E2E 测试选择与反馈闭环：根 `AGENTS.md` 加 Test selection、新增中英文 `e2e-lanes` 目录与 `check:e2e-docs`、`run-browser-test.mjs` 支持 `--list`/阶段耗时/`summary.json`、下沉 bundle toggle 与 Settings 重复项（24→21 tests / 200 screenshots），3 次全量均 `193.58s`、单 lane 均 `14.44s` 全绿。 | [README](archive/2026-11/e2e-agent-test-routing/README.md) |
| 2026-11 | manager-context-method | manager 的证据驱动 persona、五份按需技能与必要节点记忆维护通过独立复核；真实 Host manager 发出 skill 调用的请求链已验证，实际模型判断质量与运行 GUI 加载仍未声称验证。 | [README](archive/2026-11/manager-context-method/README.md) |
| 2026-11 | test-suite-slimming | 测试套件精简与提速：修复 Skill 监听并发 Flake 与 Webhook 空等（Vitest 22.24–24.74s、0 flake），支持 `npm run test:browser -- <lane>` 单表面快检（~12s），7 个 E2E 下沉低层并将 21→9 条 Surface Lanes，全量 E2E `197.55s` 通过全部 24 测试 / 204 截图与 `[1440, 390]` 门禁。 | [README](archive/2026-11/test-suite-slimming/README.md) |
| 2026-11 | team-management-agent | 团队管理专用 Session、owner 责任、九个管理工具、独立私有记忆与两份内置引导 skills 的 01–08 全部验收并合入本地 master；真实模型下的自然语言使用仍待 Human。 | [README](archive/2026-11/team-management-agent/README.md) |
| 2026-11 | test-system-overhaul | 测试底座自托管与五层 Vitest 分层落地；16 项故障注入检出 16/16，26 个 E2E 与 195 张截图通过，复核问题已修复。 | [README](archive/2026-11/test-system-overhaul/README.md) |
| 2026-11 | implicit-state-machines | Webhook 耗尽可恢复、订阅存储升到 v5、Task 写入与重放共享状态推导；编辑、发送、头像、附件与时间线的故障恢复通过 Web 验收。 | [README](archive/2026-11/implicit-state-machines/README.md) |
| 2026-11 | implicit-state-machines-deep | 14 张票全部验收：Host 终态与恢复、通知覆盖、草稿发送归属和侧栏保存顺序；收口证据及重开条件已记录。 | [README](archive/2026-11/implicit-state-machines-deep/README.md) |
| 2026-11 | member-host-tools | Team 设置按 profile 放行额外宿主工具名，下一轮生效；过滤 preset 基线候选，自有 scope 的可见未许可工具由动态 prompt 列名且执行 guard 拒绝，#143/#147 已验收。 | [README](archive/2026-11/member-host-tools/README.md) |
| 2026-11 | domain-owners-and-workers | 本机 Codex／Claude Worker、owner 常驻引导与开关隔离收口；完整组合和浏览器独立验收通过，steer 两引擎同路径、回执只保证 submitted。 | [README](archive/2026-11/domain-owners-and-workers/README.md) |
| 2026-11 | dsh-0.2.2-adaptation | DSH `0.2.2-rc.1` 适配与认证：peer 移到 `>=0.2.2-rc.1 <0.2.3`，四处上游契约变化（设置图标官方槽位、窄屏 drawer、outline inset shadow、paint inset）适配完成，2022 用例与 13 条浏览器旅程全绿，独立验收判绿，随 0.2.7 发布。 | [README](archive/2026-11/dsh-0.2.2-adaptation/README.md) |
| 2026-11 | agent-tools-context-rendering | 七工具的上下文呈现与拒绝恢复：01–06 交付并随 v0.2.6 发布，生产日志核对输出形状无回退；付费模型理解评测未获授权、按未运行归档。 | [README](archive/2026-11/agent-tools-context-rendering/README.md) |
| 2026-11 | project-event-notifications | Member 提醒与 Project 定时/webhook 订阅 01–06 全部验收；真实 GitHub CI 事件已唤醒 Agent owner。 | [README](archive/2026-11/project-event-notifications/README.md) |
| 2026-11 | test-ablation | 通过 30 种故障实验验证测试精简，减少 24 项测试并修正三类漏检。 | [README](archive/2026-11/test-ablation/README.md) |
| 2026-11 | member-compaction-summary-truncation | 成员摘要截断导致的反复锁死：摘要改由能力门通过的拟用路由写、失败后最多补一次并跨轮断路、在真实窗口内放行，默认预算 32768；合入本地 master，独立验收通过。 | [README](archive/2026-11/member-compaction-summary-truncation/README.md) |
| 2026-08 | agent-team-quality-audit | 只读简化与可维护性审查；发现已实施或记为保留/延后，政策结论进架构与开发文档。 | [README](archive/2026-08/agent-team-quality-audit/README.md) |
| 2026-08 | agent-team-storage-architecture | 设计操作账本持久化（v7→v8 事故后），0.1.0 发布 01+02，03/04/05 延后。 | [README](archive/2026-08/agent-team-storage-architecture/README.md) |
| 2026-08 | community-outreach | 社区外联操作；发布节奏与产品链接归 root README 与开发文档。 | [README](archive/2026-08/community-outreach/README.md) |
| 2026-08 | m1 | 首版 Agent Team（M1）的领域设计、实施票与机制验证快照。 | [README](archive/2026-08/m1/README.md) |
| 2026-08 | m2-ui | 第一版 Team mode UI（M2 第一阶段）的闭环设计快照与实施记录。 | [README](archive/2026-08/m2-ui/README.md) |
| 2026-08 | member-compaction-diagnosis | Member 自动压缩 unavailable 复发诊断；修复 2aa5130 经日常使用验收。 | [README](archive/2026-08/member-compaction-diagnosis/README.md) |
| 2026-08 | readme-positioning | README value-first 定位落地到中英 README 与 package.json（0.1.0）。 | [README](archive/2026-08/readme-positioning/README.md) |
| 2026-08 | session-log-repair | 会话日志 seq 撞号损坏的诊断与修复工具；损坏日志全部修复并验证。 | [README](archive/2026-08/session-log-repair/README.md) |
| 2026-08 | team-client-ui-round2 | Client UI 第二轮：消息时间戳、排版统一、任务卡重设计。 | [README](archive/2026-08/team-client-ui-round2/README.md) |
| 2026-08 | team-client-ui-round3 | Client UI 第三轮：messageRun、mention chip、排版刻度和五态状态点。 | [README](archive/2026-08/team-client-ui-round3/README.md) |
| 2026-08 | team-conversation-page-design | Channel/Thread 顶层页面设计优化（header 减负、返回路径等）。 | [README](archive/2026-08/team-conversation-page-design/README.md) |
| 2026-08 | team-sidebar-sections | 侧栏分区化：工作区列表加「频道」「Agents」两个分区替代双 tab。 | [README](archive/2026-08/team-sidebar-sections/README.md) |
| 2026-08 | team-ui-loading-investigation | Team UI loading 调查：按 scope 唤醒、增量投影、共享 long-poll 等性能修复。 | [README](archive/2026-08/team-ui-loading-investigation/README.md) |
| 2026-08 | thermo-round2-cleanup | 第二轮质量清理（thermo）：hygiene sweep 加 Host/Client 审查，六提交合入。 | [README](archive/2026-08/thermo-round2-cleanup/README.md) |
| 2026-08 | thread-inbox | Thread Attention、durable Inbox、五工具与 Member context 的初版方案与实施票。 | [README](archive/2026-08/thread-inbox/README.md) |
| 2026-08 | ui-redesign | Client presentation 的 native-feel 重做，不动 Host/ledger/Remote。 | [README](archive/2026-08/ui-redesign/README.md) |
| 2026-08 | validation | UI 里程碑证据（共享，非工作项）：桌面与窄屏截图、验收点与复跑说明。 | [README](archive/2026-08/validation/README.md) |
| 2026-09 | agent-team-architecture | 文件与包结构审计；交付为 Client panel 去中间层、纠正「三包独立」错误表述。 | [README](archive/2026-09/agent-team-architecture/README.md) |
| 2026-09 | agent-team-simplification-audit | 全仓简化审查（机械→消融→语义）加消融仪器；8 月审计裁决逐条复核维持。 | [README](archive/2026-09/agent-team-simplification-audit/README.md) |
| 2026-09 | avatar-svg-assets | 12 张预设头像候选视觉方向确认，实施暂停未动代码；重启从 research.md 接续。 | [README](archive/2026-09/avatar-svg-assets/README.md) |
| 2026-09 | claim-panel-ux | Claim 面板与 Thread/Channel 顶层栏走查；真因是顶栏过高，压高度并给分区留距。 | [README](archive/2026-09/claim-panel-ux/README.md) |
| 2026-09 | context-continuity | Context 引擎抽为独立插件并接入；检索阶梯经 Human 决定撤回，Team 只发八工具。 | [README](archive/2026-09/context-continuity/README.md) |
| 2026-09 | context-self-management | Context 自管理（rollover/checkpoint/fold/压力）四票完成并验收。 | [README](archive/2026-09/context-self-management/README.md) |
| 2026-09 | dsh-0.1.5-rc.1-compatibility | DSH 0.1.5-rc.1 差异评估与认证：peer 移到 `>=0.1.5-rc.1 <0.2.0`，七处断裂适配。 | [README](archive/2026-09/dsh-0.1.5-rc.1-compatibility/README.md) |
| 2026-09 | dsh-adaptation-playbook | DSH 版本适配 playbook（扫描→认证→评审→合并→发布），供下次发版复用。 | [README](archive/2026-09/dsh-adaptation-playbook/README.md) |
| 2026-09 | global-agent-architecture | 全局 Agent Member：拆开身份与参与集合，Workspace 是地址不是位置（PR #26）。 | [README](archive/2026-09/global-agent-architecture/README.md) |
| 2026-09 | host-file-split | Host 大文件拆分：index/types 瘦身加 MemberRuntime 提取，零测试改动。 | [README](archive/2026-09/host-file-split/README.md) |
| 2026-09 | human-mention-inbox | Human「提到我」Inbox 与 mention prompt（PR #20 加跨 Workspace 全局降序）。 | [README](archive/2026-09/human-mention-inbox/README.md) |
| 2026-09 | human-profile-settings | Human 可配置项接口落地；`My profile` 设置段（名称、头像）随 0.1.14 发布。 | [README](archive/2026-09/human-profile-settings/README.md) |
| 2026-09 | inbox-model | Inbox 模型统一：human/agent 同一套订阅与投递，改造「提到我」为收件箱。 | [README](archive/2026-09/inbox-model/README.md) |
| 2026-09 | member-memory-dir-drift | Member 私有目录 colon/拼写漂移修复（issue #7），真实数据回收孪生目录。 | [README](archive/2026-09/member-memory-dir-drift/README.md) |
| 2026-09 | member-runtime-architecture | Member Runtime Phase 1：持久 capabilities、tools/skills 双接缝、九人技能装配。 | [README](archive/2026-09/member-runtime-architecture/README.md) |
| 2026-09 | member-session-architecture | Member Session：统一读取 seam、历史召回与安全回返的设计与 ticket 03–05。 | [README](archive/2026-09/member-session-architecture/README.md) |
| 2026-09 | member-time-awareness | Member 时间感知：固定 UTC+8 formatter、per-step 时钟快照、事实携带事件时刻。 | [README](archive/2026-09/member-time-awareness/README.md) |
| 2026-09 | multi-web-support | 多 Web 页面支持第一阶段：Host changes/Client 改流式 Remote，多页面可并发（PR #25）。 | [README](archive/2026-09/multi-web-support/README.md) |
| 2026-09 | polish-0.1.11 | 0.1.11 打磨简化审计：A 桶 01–07 与 B 桶 5 条实施，3 条裁定保留。 | [README](archive/2026-09/polish-0.1.11/README.md) |
| 2026-09 | progress-nudge | 进度可见性 nudge：无 claim/message 时按 tool_call 阈值注入提示。 | [README](archive/2026-09/progress-nudge/README.md) |
| 2026-09 | render-ia | Team tools 渲染信息架构：team_view/thread/message 的呈现契约与 render 测试。 | [README](archive/2026-09/render-ia/README.md) |
| 2026-09 | session-fold-incremental | Session fold 增量（team-perf 07 续作）：增量折叠替代逐事件，Vera 验收 bf4c172。 | [README](archive/2026-09/session-fold-incremental/README.md) |
| 2026-09 | session-trace-analysis | Session trace context 分析；产出 scripts/session-trace.ts 离线评测工具。 | [README](archive/2026-09/session-trace-analysis/README.md) |
| 2026-09 | team-perf | Team 性能 01–06：削减账本 replay、读与 Thread 渲染成本，07 另立。 | [README](archive/2026-09/team-perf/README.md) |
| 2026-09 | ui-parity-0.1.7 | 0.1.7 UI 设计语言再基线：重锚 audit needles、B 类可读性与半径分档。 | [README](archive/2026-09/ui-parity-0.1.7/README.md) |
| 2026-09 | windows-e2e-validation | Windows 原生 e2e 排查：#7 回归与 Windows 路径语义，F1–F11 归因并修复 F11。 | [README](archive/2026-09/windows-e2e-validation/README.md) |
| 2026-10 | agent-maintainability-review | 可维护性与检查有效性两轮只读审查：边界检查改读语法树，非 owner accept 无断言另开票，200 字符规则不装。 | [README](archive/2026-10/agent-maintainability-review/README.md) |
| 2026-10 | attention-delivery-model | Attention 决定普通更新的未读与唤醒资格：身份只建立默认关注，删 owner 阈值，Main stream 并入同一体系，工具结果说明 follow 来源。 | [README](archive/2026-10/attention-delivery-model/README.md) |
| 2026-10 | auto-compaction-migration | 自动压缩迁移：改用 DSH 默认压缩引擎与模板，删 Team 摘要副本与旧写入口。 | [README](archive/2026-10/auto-compaction-migration/README.md) |
| 2026-10 | channel-page-redesign | Channel 页面分流重设计：切片 1–3 合入，看板归属由 project-ownership-model 取代。 | [README](archive/2026-10/channel-page-redesign/README.md) |
| 2026-10 | comment-audit | 全量注释审查：删 1145 行复述代码的注释，A/B/C 档处理。 | [README](archive/2026-10/comment-audit/README.md) |
| 2026-10 | context-relevant-turn-reduction | Context 管理三动作（压缩/换代/回退）与状态面；机制落 continuity，本仓零机制代码。 | [README](archive/2026-10/context-relevant-turn-reduction/README.md) |
| 2026-10 | inbox-write-gate-redesign | Inbox 写入门重设计：两票落地、Reeve 通过、human 定规矩，结论进 boundaries。 | [README](archive/2026-10/inbox-write-gate-redesign/README.md) |
| 2026-10 | issue-43-triage | Issue #43 逐条复现判定：10+2 条中 5 成立/2 部分/3 不成立，按批准工单实施。 | [README](archive/2026-10/issue-43-triage/README.md) |
| 2026-10 | member-channel-participation-redesign | Member 参与 Channel 逻辑重设计：五票落码（放宽/复用/删管理面），随 0.2.4 发布；归档未记录独立验收结论。 | [README](archive/2026-10/member-channel-participation-redesign/README.md) |
| 2026-10 | member-tool-surface-control | Member 工具面控制权：按 preset 限工具并拦截未声明工具；不隔离 prompt（用户接受边界）。 | [README](archive/2026-10/member-tool-surface-control/README.md) |
| 2026-10 | project-ownership-model | Project 与具名 Owner：参与派生改责任派生、规则版本 2、Task board 投影等 01–09。 | [README](archive/2026-10/project-ownership-model/README.md) |
| 2026-10 | quality-improvement | 质量改进：七票落地 context 续期、lifecycle 对账、附件幂等、投递与错误契约。 | [README](archive/2026-10/quality-improvement/README.md) |
| 2026-10 | state-requests-diagnostics | 状态机/数据请求/诊断日志 6 票完成：成员隔离、共享读取、有界投影、规模与故障验收。 | [README](archive/2026-10/state-requests-diagnostics/README.md) |
| 2026-10 | team-performance-optimization | 单次通知读取与计划复用、按 Member 保序派发；真实工具协作与固定版本评测完成，分别报告提交收益和总派发代价。 | [README](archive/2026-10/team-performance-optimization/README.md) |
| 2026-10 | team-tools-model-eval | Team 工具 × gpt-6.1-sol 系统评测：两层 harness 加语料加修复 a03c0a0，Task #4 accept。 | [README](archive/2026-10/team-tools-model-eval/README.md) |
| 2026-10 | thread-quoting-and-mentions | Thread 引用与 mention 语义：读侧引用、「提到了你」、开 Thread 落点、引用送达作者。 | [README](archive/2026-10/thread-quoting-and-mentions/README.md) |

## 临时材料和 UI 证据

`.scratch/local/`、`.scratch/active/`、`artifacts/` 和 `artifacts/browser/` 被 Git 忽略。临时日志、agent handoff、下载物、调试截图和日常 browser test 输出放在那里，不进入归档。工作项结束时从 `active/` 移入 `archive/YYYY-MM/<work>/`，归档结果进入 Git 历史。

UI 改动需要真实浏览器自检时，`npm run test:browser` 会把本次截图写入 `artifacts/browser/`。它们用于审查本次改动，不是自动视觉回归基线，也不会改动 Git 工作区。只有人工确认能说明已完成工作项验收结论的少量代表图，才复制进对应归档的 `archive/YYYY-MM/<work>/validation/`；每张图都必须在同目录 README 中说明证明的验收点和复跑命令。一个浏览器 journey 跨多个 UI ticket 时，可以像本仓库一样集中保存。

详细 UI 改动检查和证据选择规则见 [`../docs/development/generated-and-seams.zh.md`](../docs/development/generated-and-seams.zh.md)。
