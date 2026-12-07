# Agent Experience (AX) 上下文治理与盲评消融

- **Status:** `complete`（机械门禁落地、常驻与重复散文瘦身、18 组隔离盲评消融与全套门禁验收均已完成）
- **Last checked:** 2026-12-06
- **Default acceptance owner:** Human（System 1 一屏计分卡验收 + 可逆原子提交）

## Current frontier

- **机械门禁已落地并接入 `npm test` 与 CI：** 新增 [`scripts/check-guardrails.mjs`](../../../../scripts/check-guardrails.mjs) 与 8 项红→绿变异测试 [`packages/agent-team/tests/check-guardrails.spec.ts`](../../../../packages/agent-team/tests/check-guardrails.spec.ts)，以“报错即修复指南”替代原 `AGENTS.md` 中 6 条纯散文护栏（显式 `.ts`/`.tsx` 本地导入、Client `slots.register()` 必须包裹在 `slots.inject()` 内、禁重声明 `sidebar.workspaces.directoryFlow`、Client 禁导入 Host 内部子路径、`cordis.patch.yml` preset 隔离与 `only` 白名单、以及 `AGENTS.md` 字节预算上限）。
- **常驻与重复散文大幅瘦身（两轮累计减重 `422.7 KB` / `−79.1%`）：**
  - 根 [`AGENTS.md`](../../../../AGENTS.md)：`8,218 B → 3,235 B`（`−60.6%`），并由 `check:guardrails` 锁定 `≤ 3,400 B` 防反弹。
  - 三个包 README 双语对（`packages/*/README*.md`）：`122,514 B → 12,842 B`（`−89.5%`），彻底消除与 `docs/` 的三处重复叙述，全部通过 `npm run check:docs`。
  - 四大双语超长文档（`host-authority`、`components`、`tools`、`tools-and-preset`）：`416,522 B → 98,284 B`（`−76.4%`），同步收紧 `scripts/check-docs.mjs` 块上限并在 `scripts/check-guardrails.mjs` 加入整篇字节天花板（9/9 变异单测通过）。
- **两轮共 30 组隔离盲评消融实证结论（`0` 全局上下文泄漏）：**
  - **Round 1（18 组：A/B/C × 2 任务 × 3 重复）：** 条件 A（现状全量：20.2 KB system prompt + 1 MB `docs/` + 111 KB `.agents/skills/`）中位盲评分 `92.0/100`，未通过预注册 `+2.0` 保留阈值（对比 B `90.5` 仅 `+1.5`，对比 C `91.0` 仅 `+1.0`），且耗时多 `+67%`（`115.0s` vs `68.8s`）、多烧 `+26%` Token（`1.08M` vs `861K`）；40/44 文档与 10/10 `.agents/skills` 0 次打开；有了 `check:guardrails` 后 18/18 次架构满分 `25/25`。
  - **Round 2（12 组：旧 406.8 KB 四大长文 vs 新 96.0 KB 精简契约 × 2 必查文档任务 × 3 重复）：** 12/12 自动化压力探针 100% 通过；精简版盲评中位总分 **`97.0`** 反超旧长文 `95.5`（`host-authority` 97 vs 95），中位 Token `−7.0%`（`486K → 452K`）、轮数 `−7.7%`（`19.5 → 18.0`），满足预注册淘汰旧长文规则。
- **诚实边界与保留项：**
  - Round 1 T2 隐藏探针的成员汇总单测因测试夹具未对齐 `AgentTeamClientMemberStatus` 嵌套字段（`member.member.state` / `member.presence`）导致 9 组全部 `hp=false`，但 9 组的 `boundaries`、`guardrails`、`typecheck`、自身单测与 `slots.inject` 延迟注册探针全部通过；Round 2 已全量修复为 12/12 探针 100% 通过。详见 [`validation/ablation-evidence.md`](validation/ablation-evidence.md)。
  - `.agents/skills/` 遵守单向下游同步契约未在本地私删，已沉淀上游裁剪清单。

## Completion conditions

1. 全量盘点非归档 Markdown 与既有门禁覆盖边界。
2. 6 条核心架构护栏转为 `scripts/check-guardrails.mjs`（含 8/8 红→绿变异单测），接入 `package.json` 与 `.github/workflows/ci.yml`。
3. 根 `AGENTS.md` 与三组包 README 双语对完成瘦身并通过 `check:docs` / `check:guardrails`。
4. 完成预注册 18 组隔离 worktree 盲评消融与 transcript 泄漏审计，如实披露探针局限与未打开资产清单。
5. 全量 `npm test`、`npm run typecheck` 通过，并向 Human 交付一屏可视化 System 1 计分卡。

## Maintained-document exit

- 新门禁已登记至 [`scripts/README.md`](../../../../scripts/README.md)，接入 [`package.json`](../../../../package.json) 与 [`.github/workflows/ci.yml`](../../../../.github/workflows/ci.yml)。
- 根 [`AGENTS.md`](../../../../AGENTS.md) 与三组包 README 双语对已原地更新并通过 `npm run check:docs` 与 `npm run check:guardrails`。

## 文件索引

| 文件 | 用途 |
| --- | --- |
| [`validation/ablation-evidence.md`](validation/ablation-evidence.md) | 完整资产盘点、预注册协议、18 组盲评数据、泄漏审计与上游 `.agents/skills/` 裁剪建议 |
