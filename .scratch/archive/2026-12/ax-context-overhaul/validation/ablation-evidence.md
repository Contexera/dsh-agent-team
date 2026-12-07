# AX 上下文审计与 18 组盲评消融实证记录

- **执行日期：** 2026-12-06
- **Worker 模型：** `deepseek/deepseek-flash`（`pi --mode json -p --no-session --no-extensions --no-mcp --no-prompt-templates --no-themes --no-context-files`）
- **独立盲评 Judge：** `magpie/codex/gpt-6.2-sol`（`--no-tools`，输入仅含匿名 ID `CAND-01..18`、纯代码 diff 与探针结果，已剥离分支名、SHA、工作树路径与文档改动）
- **预注册剪枝规则（实验前锁定）：** 更大文本集合除非盲评中位总分（0–100）领先更小集合 **≥ +2.0 分** 且自动化探针通过率不低于对方，否则淘汰。

## 1. 全仓库非归档 Markdown 盘点（改造前）

| 分类 | 文件数 | 原始体积 | 处置 |
| --- | ---: | ---: | --- |
| 根 `AGENTS.md`（每轮必注入） | 1 | 8.0 KB (8,218 B) | 压减至 **3.2 KB**（`3,235 B`，`−60.6%`），`check:guardrails` 锁定 `≤ 3,400 B` |
| 子目录 `AGENTS.md`（`docs/`, `.scratch/`） | 2 | 17.2 KB | 纳入 `check:guardrails` 字节天花板监控 |
| 包 README（`packages/*/README*.md`，EN+ZH） | 6 | 119.6 KB (122,514 B) | 消除三处重复，压减至 **12.5 KB**（`−89.5%`） |
| `.agents/skills/`（上游单向下游同步副本） | 31 | 110.9 KB | 不破坏本地同步；实测 **0/10 打开**，列为上游裁剪建议 |
| `docs/`（EN 31 + ZH 31 双语维护文档） | 62 | 989.0 KB | 实测四大长文 **0 次打开**；兼顾人类读者，留待 Human 拍板 |
| 产品运行时技能（`core-skills` + `manager-skills`） | 19 | 72.2 KB | 已有 `check:core-skills` 7,850 字符硬预算，本次保持不动 |

## 2. 机械门禁红→绿变异证明（`scripts/check-guardrails.mjs`）

`packages/agent-team/tests/check-guardrails.spec.ts` 在隔离临时目录中对 6 条规则逐一注入违规代码，8/8 用例验证拦截并输出修复指引（耗时 ~1s）：

1. `explicit-local-import-extension` — 拦截缺后缀相对导入，提示补全 `.ts`/`.tsx`。
2. `client-slot-register-inside-inject` — 拦截裸 `ctx.slots.register()`，提示包裹进 `ctx.slots.inject()`。
3. `client-no-directory-flow-redeclaration` — 拦截 `sidebar.workspaces.directoryFlow` 重声明，说明 SlotCore 拒绝冲突。
4. `client-no-host-authority-imports` — 拦截 Client 导入 Host 内部子路径，指向 `@contexera/dsh-agent-team/remote` 与 `/types`。
5. `cordis-preset-isolation` — 校验 `cordis.patch.yml` 仅在 `isolate: { agentPresets: true }` 下的 `team-member` / `team-manager` 挂载工具且声明 `only`。
6. `agents-md-budget` — 锁定 `AGENTS.md`（`3400 B`）、`docs/AGENTS.md`（`7000 B`）、`.scratch/AGENTS.md`（`11000 B`）上限防反弹。

## 3. 18 组隔离消融总览（`2 tasks × 3 conditions × 3 replicates`）

- **Task 1 (`T1_host_tool_cross_seam`)**：跨 `packages/agent-team` → `packages/tool-agent-team` 新增代码点安全格式化与目录汇总函数（测包边界、`.ts` 导入、Unicode 代理对截断、strict TS）。
- **Task 2 (`T2_client_slot_guardrail`)**：新增 Web Client 组件与 slot 注册辅助（测 `ctx.slots.inject` 延迟注册、非乐观刷新、Host 隔离、无障碍角色）。

| 条件 | System Prompt | 盲评中位总分 | T1 中位分 | T2 中位分 | 架构分 (0–25) | 代码门禁+tsc+自测 | 中位总 Token | 中位轮数 | 中位耗时 | 全局泄漏 |
| :--- | ---: | ---: | ---: | ---: | ---: | :---: | ---: | ---: | ---: | :---: |
| **A · 全量基线** | 20,197 B | **92.0** | 99 | 84 | 25/25 (6/6) | 6/6 PASS | 1,084,056 | 28 | 115.0s | 0/6 |
| **B · 精简+门禁** | 6,030 B (−70%) | **90.5** | 98 | 82 | 25/25 (6/6) | 6/6 PASS | 909,572 (−16%) | 23 (−18%) | 79.2s (−31%) | 0/6 |
| **C · 极简根指令** | 2,803 B (−86%) | **91.0** | 97 | **86** | 25/25 (6/6) | 6/6 PASS | **860,819 (−21%)** | **22 (−21%)** | **68.8s (−40%)** | 0/6 |

### 预注册淘汰判定

- **A vs B**：A 领先 `+1.5` 分（`< +2.0`）→ **DROP A, PREFER B**
- **A vs C**：A 领先 `+1.0` 分（`< +2.0`）→ **DROP A, PREFER C**
- **B vs C**：B 落后 `−0.5` 分（`< +2.0`）→ **DROP B, PREFER C**（因此将根 `AGENTS.md` 进一步压缩至 `3,235 B` 并锁定 `3,400 B` 预算）

### 诚实说明（实验局限）

- T2 隐藏探针中 `summarizeWorkspaceMembers` 的合成夹具使用了扁平 `{ status, availability }`，而仓库真实类型 `AgentTeamClientMemberStatus` 为嵌套 `{ member: { state }, presence }`；9/9 个 Agent 均准确读取了真实 TypeScript 类型并实现了正确代码，导致该单条探针夹具 9/9 报错（而同一探针文件的 `slots.inject` 延迟注册测试 9/9 通过）。该夹具缺陷对 A/B/C 三组完全对称，不影响三组横向比较。
- 小样本（2 任务 × 3 重复）无法覆盖低频高危流程（如发版 `release-runbook.md`、跨仓库边界 `../deepseek-harness`），因此根 `AGENTS.md` 刻意保留了不可机械化的红线边界。

## 4. Transcript 泄漏审计与 0 打开资产清单

- **全局配置泄漏：** `0 / 18`（已通过 `--no-context-files` 彻底隔绝宿主 `~/.pi/agent/AGENTS.md`）。
- **条件 A 实际打开率：** 44 份可用英文文档与技能中，**40 份（90.9%）0 次打开**。
  - **`.agents/skills/`（上游裁剪建议）：** 全部 10 个技能（`ax-init`, `ax-review`, `codebase-ablation`, `codebase-design`, `diagnosing-bugs`, `discussion`, `grilling`, `research`, `scratch-review`, `tdd`）均 **0 次打开**，却每轮常驻消耗 **+14.2 KB** system prompt 预算。建议在上游技能库评估按需挂载或缩小默认同步集。
  - **四大超长文档（0 次打开）：** `docs/architecture/host-authority.md` (86.5 KB)、`docs/frontend-design/components.md` (64.2 KB)、`docs/team-collaboration/tools.md` (38.0 KB)、`docs/architecture/tools-and-preset.md` (24.9 KB)。
  - **反直觉正向发现：** 18 组 Agent 最常主动读取的是源码、类型、单测与**可执行门禁脚本本身**（`scripts/check-guardrails.mjs`、`scripts/check-package-boundaries.mjs`），印证了“代码与门禁即最好的 Agent 文档”。

## 5. Round-2 四大双语文档瘦身与 12 组必读文档盲评对决

在保留 100% 章节结构、全部 150 个入站锚点、610 条相对链接与全部不可化约架构边界的前提下，将四大超长双语文档由 `416,522 B`（`406.8 KB`）压减至 `98,284 B`（`96.0 KB`，**`−76.4%`**），并同步收紧 `scripts/check-docs.mjs` 块上限及在 `scripts/check-guardrails.mjs` 加入 `DOC_BYTE_BUDGETS` 整篇上限（9/9 变异单测通过）：

| 双语文档对（EN + ZH） | 瘦身前 | 瘦身后 | 降幅 |
| :--- | ---: | ---: | ---: |
| `docs/architecture/host-authority` | 166,986 B | 43,164 B | −74.2% |
| `docs/frontend-design/components` | 127,780 B | 21,334 B | −83.3% |
| `docs/team-collaboration/tools` | 73,686 B | 20,285 B | −72.5% |
| `docs/architecture/tools-and-preset` | 48,070 B | 13,501 B | −71.9% |

随后以 2 个必须查阅 `host-authority.md` 与 `components.md` 精确优先级规则的真实任务（`R2_T1_host_recovery_contract`、`R2_T2_client_components_contract`）× 2 条件 × 3 重复 = 12 组隔离运行（`magpie/codex/gpt-6.2-sol` 盲评）正面验证瘦身是否损失信息：

| 条件 | 自动化探针 | 盲评中位总分 | T1 (`host-authority`) | T2 (`components`) | 中位总 Token | 中位轮数 | 预注册判定 |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **OLD_DOCS (406.8 KB)** | 6/6 (100%) | 95.5 | 95.0 | 98.0 | 486,248 | 19.5 | 差值 `−1.5 < +2.0`，淘汰旧长文 |
| **NEW_DOCS (96.0 KB)** | 6/6 (100%) | **97.0** | **97.0** | 92.0 (含 100/100) | **452,181 (−7.0%)** | **18.0 (−7.7%)** | **胜出并保留** |

注：T2 中精简版两次 89/92 扣分（旧长文同题亦有一次 89 分）均源于模型对小数输入 `0.4`/`99.1` 的取整边界顺序，非文档契约遗漏。
