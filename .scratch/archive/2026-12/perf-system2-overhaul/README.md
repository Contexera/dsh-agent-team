# Team 端到端性能优化（System 2 诊断 + System 1 省力验收）

- **Status:** `complete`（全部优化、复审 4 项闭环及全量门禁均已通过，Human 确认归档并合入）
- **Last checked:** 2026-12-06
- **Default acceptance owner:** Human（System 1 一眼验收，配合交互式可视化计分卡与单命令复验）

## Current frontier

- **复审缺陷已全部闭环并补充回归测试：** 见 [`reviews/01-review-response.md`](reviews/01-review-response.md)（提醒评估写失败不再永久卡死；浏览器 Remote 改为 AST 仅剥离 `jsonSchema`/`.describe()`/`description`/`sourceLocation` 并 100% 保留普通/严格/结果 Zod 校验；回看快速滚动改为 O(1) 同步平移锚点防止未落帧前 `scrollTop` 回拉；规格与证据文档对齐诚实口径）。
- **复审修复后全量门禁已重跑全绿：**
  - `npm run build && npm run check:artifact` 通过：`lib/client.js` 从 `1,244.2 KiB` 降至 **`655.7 KiB`** raw（`−47.3%`），`200.2 → 129.7 KiB` gzip（`−35.2%`），`130.1 → 100.7 KiB` brotli（`−22.6%`），同时 **100% 保留**普通/严格/结果 Zod 校验。
  - `npm run typecheck` 通过；`npm test` **3,152 passed / 1 skipped / 0 failed**（含全部 9 项仓库检查与 3 组新回归测试）。
  - 全量未过滤 `npm run test:browser`（真实 Chromium）**21/21 测试、9/9 lanes、101 截图全绿**（102.93s）。
- **平台与契约边界已明确记录：** Harness `window.__ModuleLoader__` 不支持同步跨 chunk `require`，因此不做跨 chunk `React.lazy` 拆分；浏览器 Remote 瘦身保留全部 Zod 校验器，因此 `>85%` 首屏分包与 `>60%` raw 体积的初始激进目标明确标记为未达标/主动回调。
- **详细实测数据：** 见 [`validation/before-after-evidence.md`](validation/before-after-evidence.md)。
- **下一步：** 已归档并提交至本地 `master`。

## Completion conditions

1. 四大用户可感知支柱（启动减负、交互丝滑、规模不衰减、省力验收）全部有同机 before/after 实测数据，且诚实区分已达标、未达标与未测量项。
2. 零架构护栏破坏：不改 `../deepseek-harness`，不手改 `packages/agent-team/lib/typert.*`，不削弱记录级 `invariant` 篡改检出能力，不破坏普通/严格 Zod 校验、公开 RPC 形状与 Inbox/mention 语义。
3. `npm run build`、`npm run check:artifact`、`npm run typecheck`、`npm test`（含所有 9 项仓库检查与 3,152 用例）、全量未过滤 `npm run test:browser` 全绿。
4. 输出面向 Human System 1 的一屏可视化计分卡（3 秒红绿灯结论 + 前后对比图 + 体感变化清单 + 一键复验命令）。

## Maintained-document exit

- 构建期 AST 瘦身脚本已登记至 [`scripts/README.md`](../../../../scripts/README.md)；如需补充更详尽的团队性能基准指南，可按需更新 [`docs/development/team-performance.md`](../../../../docs/development/team-performance.md) / `.zh.md`。
- 本目录已归档至 `.scratch/archive/2026-12/perf-system2-overhaul/` 并追加至 [`.scratch/README.md`](../../../README.md)。

## 文件索引

| 文件 | 用途 |
| --- | --- |
| [`spec.md`](spec.md) | System 2 根因诊断、目标与实际达成对照、护栏约束与 System 1 验收设计 |
| [`reviews/01-review-response.md`](reviews/01-review-response.md) | 对 review 线程 4 项发现的逐项修复、回归测试与重验记录 |
| [`validation/before-after-evidence.md`](validation/before-after-evidence.md) | 复审修复后同机 before/after 完整实测数据、诚实边界与全套门禁结果 |
