# DSH 0.4.0-rc.1 适配

**状态**　已完成并归档（2026-12-28）。目标候选版本为 [DSH 0.4.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1)（`a27af8b2726eccfcbdbffc1c79b5100248bb81bc`，npm `latest` 与 `next` 均已指向该版本）。

**结论摘要**
- **原子 peer 迁移**：55 个直接 `@deepseek-ai/dsh-*` peers 与 `engines.dsh` 移至 `>=0.4.0-rc.1 <0.4.1`，`@deepseek-ai/cordis` 升至 `^4.3.0`，`@deepseek-ai/dsh-storage-sqlite` 开发依赖移至 `0.4.0-rc.1`，`zod` 维持 `4.6.6` 精确锁。
- **必需适配**：Workspace v3 环境资源模型（`workspaceRegistry.environments` 与 `environments.unavailable()`，同时支持多目录 Workspace 匹配）、Cordis 4.3.0 `remote:*` 关联服务键、`@deepseek-ai/dsh-llm/types` `MessageSourceMap` 扩展点、`agent/request-finish`、移除 `SubagentCapabilities.outputSchema`、`typert/generator` 统一入口 `src/index.ts`、以及 `BasicCompactionEngine` 新版 `SummarizationInput`/省略重试与 `attemptCommittedSummary()` 显式固定路由。
- **顺手简化**：删除 `member-compaction.ts` 中手动维护的 `OutputClamp` / `memberOutputTokens` 上限裁剪（改用上游 `LlmService.stream()` 原生 `fitOutputCap`）；移除 `dsh.client.inject` 与 `peerDependencies` 中未使用的 `@deepseek-ai/dsh-client-ui-input-trigger`（56 → 55）；加固冷重载时 Manager 返回目标对 `workspaces.list` 基线到达的竞态处理。
- **全套验证证据**：
  - 静态与单元/集成：Typert 逐字节一致、`typecheck`（0 错误）、`build`、`check:artifact`（682 条目 / 184 运行时相对导入）、`verify-desktop-strip-boot.mjs`、`audit-ui-parity.mjs`（0 错误 / 0 警告）、`oxlint@1.76.0`（0 错误 / 2 既有警告）、完整 `npm test`（含版本一致性与全部护栏）。
  - 真实 Chrome `--deep` 浏览器验收：9/9 车道、24/24 通过、0 失败、238 张截图覆盖桌面与 390×844 核验。
  - §3.5 空目录独立安装：381 个 `@deepseek-ai/dsh*` 全部 `0.4.0-rc.1`（0 旧版残留）、55/55 直接 peer 满足、Cordis `4.3.0` 与 React `19.3.1` 各一份、5 个导出 ESM 入口均可导入、`dsh@0.4.0-rc.1` `plugin add` + `--dump-config` 零嵌套 DSH 包通过。
  - §3.6 升级与回退：`dsh@0.4.0-rc.1` 按 `engines.dsh` 拒绝已发布 `@0.3.1`；真实 `dsh@0.3.0-rc.1` + Team `0.3.1` 数据（Workspace v2 + Project/Task + Member 初代/换代二代 + Manager）在 `0.4.0-rc.1` + 候选版下无损升级（`workspace.json` v2→v3、3 份旧 JSONL 零错误加载、账本完整恢复、新回合写入 `environment/change`）；直接降级按预期 fail-closed 拒绝，升级前备份回退完全恢复。

**维护文档退出**　结论已同步至 [dsh-release-compatibility.md](../../../../docs/dsh-release-compatibility.md)、[dsh-release-compatibility.zh.md](../../../../docs/dsh-release-compatibility.zh.md)、[environments-and-install.md](../../../../docs/development/environments-and-install.md)、[environments-and-install.zh.md](../../../../docs/development/environments-and-install.zh.md)、[host-authority.md](../../../../docs/architecture/host-authority.md)、[host-authority.zh.md](../../../../docs/architecture/host-authority.zh.md)、[README.md](../../../../README.md)、[README.zh.md](../../../../README.zh.md)、[CHANGELOG.md](../../../../CHANGELOG.md)、[.github/workflows/ci.yml](../../../../.github/workflows/ci.yml) 与 [.github/ISSUE_TEMPLATE/bug_report.yml](../../../../.github/ISSUE_TEMPLATE/bug_report.yml)。
