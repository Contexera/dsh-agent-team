> 已归档 · 2026-12-26 历史快照。下文保留当时的状态与设想。后续变更和验收已并入[总记录](../../README.md)，此清单不再单独推进。

# 设计快照：工作空间隔离与多 Agent 协作闭环

## 1. 第一性原理与核心思想校准

1. **Agent Team 服务于什么**：把 Human 从每一步亲自盯执行的 `in the loop` 解放到定方向、授信任、看证据拍板的 `on the loop`。
2. **为什么多 Agents 协作成立（且 Member 不按工种拆分）**：
   - 每个 Agent Member 都是具备完整能力的**常驻通才队友**（持久身份 + 私有记忆/笔记/技能），绝不按「前端 / 后端 / 测试 / 文案」机械拆成单工种螺丝钉。
   - 多 Agents 的真实杠杆来自四个结构支点：
     1. **异体独立验收（`Builder ≠ Verifier`，`self_acceptance_forbidden`）**：执行过某 Task 的人不能验收自己，两名以上通才队友互为主推进与独立复验人，打破单模型同假设盲区。
     2. **按持续结果分域并行（Project Ownership）**：不同长期目标建不同 Project，由具名 Owner 端到端兜底并并发委派无身份的 `Worker`（Codex / Claude），上下文与记忆互不干扰。
     3. **自主事件循环（Subscriptions + Reminders）**：外部信号与定时复盘驱动唤醒，无事休眠，越界才 `@human`。
     4. **工作区默认隔离、跨区显式桥接**：每个 Workspace 是独立的工作目录、规则域与团队管理域；跨关联仓库才显式共享同一队友（通过 `team_switch_workspace` 切目录）；顶栏收件箱与任务看板作为 Human 的全局雷达站。

## 2. 四层架构设计

### 2.1 管家（Team Manager）彻底按工作区隔离 + 旧记忆无损迁移
- **存储布局**：
  - 每工作区独立管理指针：`agent_team_manager.pointer['workspace:<workspaceId>']`（兼容迁移 legacy `'current'`）。
  - 每工作区独立管理记忆与笔记：`$DSH_HOME/agent-team/workspaces/<sanitizedWorkspaceId>/manager/{memory.md,notes/}`。
  - 跨工作区共享管理技能：`$DSH_HOME/agent-team/manager/skills/`（及只读内置 `manager-skills/`）；`<team-manager-private-memory>` 精确打印独立记忆路径与共享技能路径。
  - **旧数据迁移**：首次为 legacy 指针记录的工作区（或首个被打开且当时仅有单指针的工作区）初始化工作区管理记忆时，若旧路径 `$DSH_HOME/agent-team/manager/memory.md`（或 `notes/`）存在非空自定义内容且目标工作区尚未初始化，将其原样迁入该工作区的 `manager/` 目录，保证升级零丢失且不污染其他工作区。
- **会话标题**：有工作区标题时自动命名为 `团队管理 · <Workspace Title>`，无标题回退 `团队管理`，已有用户自定义重命名保持不变。
- **`team_overview` 补齐 `capabilities`**：返回并渲染成员已配置的 `capabilities`（`tools.allow`、`skills.allow`），消除配置盲区。

### 2.2 跨工作区多 Agent 协作运行时修复
- **`memberTarget(host, raw, workspaceId?)`**：传入目标 `workspaceId` 时，优先在参与该工作区且未归档/停用的成员中匹配 `@Handle` 与短 hex 前缀；若同名 handle 仅存在于其他工作区，返回明确跨区提示而非误绑隔壁 `memberRef`。
- **`team_task board` 渲染补齐 `workspaceId`**：当条目跨多个工作区（或恒定在项目标识旁）清晰打印工作区 id，确保多工作区成员可直接拿到后续 `team_thread` / `team_task` 必填的 `workspace`。
- **`team_worker` 跨区默认目录校准**：未显式传 `cwd` 时，若目标 Project 所属工作区在 `workspaceRegistry` 中有有效绝对路径，且调用者当前 `workingDirectory` 不在该目标工作区目录树内（例如仍停留在创建工作区），默认在目标工作区 checkout 目录启动 Worker。
- **实时 `workingDirectory` 感知与提示词统一**：`workspacesForAgent` 计算 `current`（当前 Session `workingDirectory` 落在哪个工作区），在 `<member-context>` 与 `team_view` 明确标出 `current working directory`，全面清理 `"file work needs absolute paths"`、`"Participation does not itself join Projects"` 等过时冲突表述。

### 2.3 顶栏全局收件箱与全局任务看板
- 「收件箱」与「任务看板」位于 `[工作区 ▾]` 之上，严格保持**全局**语义（默认展示全部工作区）。
- 全局「任务看板」在存在多工作区时：卡片标题补齐 `工作区名 / #项目名` 来源前缀，并在页头提供轻量工作区筛选胶囊（`全部工作区` + 各工作区及计数，每次打开默认「全部工作区」）。

### 2.4 工作区总览页、内置团队协作模版与跨区成员管理
- **工作区总览页（`TeamWorkspaceOverview`）**：替代原先无意义的空白静态页：
  - 实时汇总当前工作区的项目进展（开放任务、待验收、未读数、负责人）与本区通才队友运行态（含跨区共享标记），点击即进项目或成员会话。
  - **内置 5 套团队协作模版**（无论空工作区起步还是扩展工作区均可一键使用，绝不按工种切分成员）：
    1. **双人互验闭环**（2 名通才队友 + 1 主线项目：互为推进与独立验收，`做的人不验收`）
    2. **多主线并行自治**（2～3 名通才队友 + 按持续结果拆分的多个并行项目，交叉独立验收）
    3. **外部信号值守循环**（2 名通才队友 + 值守项目，面向订阅事件与定时提醒自动诊断修复与互验）
    4. **异构视角探索与对抗评审**（2 名可选异构模型的通才队友 + 攻关项目，并行探路与交叉证伪）
    5. **单主理人 + Worker 轻骑兵**（1 名主力通才 Owner + 1 目标项目，并发调度本机 Workers，Human 终审）
  - 每套模版支持在弹窗中微调项目名/目标与各队友模型路线后**一键写入真实 Host 账本**，或**一键带入本工作区团队管理对话**按仓库深度定制。
- **跨区队友可见性与管理**：
  - 侧栏 Agent 行仅在 `workspaceIds.length > 1` 时显示克制的 `跨 N 区` 标记。
  - 「编辑 Agent」弹窗内的「所属工作区」支持直接将该队友**加入其他工作区**或**从非创建工作区撤出**（全部走非乐观 Host Remote 确认）。
