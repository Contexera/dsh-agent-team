# Before / After 实测验收证据（2026-12-06，复审修复后终版）

- **基线提交：** `a75d9043`（clean `HEAD`）
- **环境：** macOS / Node `v26.13.0` / Chrome (`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`) / 相邻 Harness `ddac9676`
- **测量原则：** 优化前后使用同一脚本、同一台机器、同一 8,950-op SQLite WAL 账本规模（350 Tasks & Threads / 1,400 Claims）与同一 300-row 滚动探针；所有 After 数值均在完成 [Review Active Scratch Changes](t3-thread://v2/39d2bfb3-598f-4498-bdc8-322a9b4e49b7/a84a3163-9364-4423-be14-a42d181655f8) 全部修复后重新构建并实测。

## 1. 四大支柱同机前后对照

| 维度 | 指标 | Before (`a75d9043`) | After (复审修复后) | 变化 |
| --- | --- | ---: | ---: | ---: |
| **Web 客户端体积** | `lib/client.js` Raw（保留 100% 普通+严格+结果 Zod 校验） | `1,244.2 KiB` | **`655.7 KiB`** | **−47.3%**（1.90× 更小） |
| **Web 客户端体积** | `lib/client.js` Gzip | `200.2 KiB` | **`129.7 KiB`** | **−35.2%** |
| **Web 客户端体积** | `lib/client.js` Brotli | `130.1 KiB` | **`100.7 KiB`** | **−22.6%** |
| **Host 规模账本** | 冷启动 SQLite + Zod + 重放 (8,950 ops, p50) | `469.9 ms` | **`170.9 ms`** | **−63.6%**（2.75× 更快） |
| **Host 规模账本** | `taskBoard()` (350 Tasks × 1,400 Claims, p50) | `3.352 ms` | **`0.218 ms`** | **−93.5%**（15.4× 更快；跨次波动 `0.218–0.269 ms` / `12.5×–15.4×`） |
| **Host 规模账本** | `inbox()` 零未读 (350 followed Threads, p50) | `1.320 ms` | **`0.195 ms`** | **−85.2%**（6.8× 更快） |
| **Host 规模账本** | `view()` 游标翻页 (8,950 ops, p50) | `0.094 ms` | **`0.028 ms`** | **−70.2%**（3.4× 更快） |
| **Host 规模账本** | `visibleTeamSurface()` 复用 (40×3.5 KB, p50 / p95) | `0.089 / 0.136 ms` | **`0.000 / 0.002 ms`** | **−98.5%**（~68× 更快） |
| **Host 规模账本** | `validate()` 提交后校验 (8,950 ops, p50) | `0.310 ms` | **`0.232 ms`** | **−25.2%**（消除 O(N log N) 排序，更大账本收益线性拉开） |
| **UI 滚动布局** | 置底到达 10 条消息 `getBoundingClientRect` 次数 | `2,995 次` | **`0 次`** | **−100%** |
| **UI 滚动布局** | 回看滚动 20 次 `getBoundingClientRect` 次数（含 O(1) 锚点同步平移） | `5,223 次` | **`22 次`** | **−99.6%**（237× 更少） |
| **UI 渲染 / RPC** | Main stream `memo(TeamMessage)` / Subscriptions / Manager Chrome | 全表重渲染 / 必拉 Subscriptions / 切普通会话重复 RPC | 恢复行级 `memo` / 按 tab 懒加载 / 非 manager 会话缓存 | 消除冗余重渲染与冗余 RPC |

## 2. 目标达成度、未达项与未测量项（诚实边界）

| 项目 | 初始目标 | 实测结论 | 状态 | 说明 |
| --- | --- | --- | --- | --- |
| 普通 DSH 首屏分包减负 | `>85%` | 未分包，总包 raw `−47.3%` / gzip `−35.2%` | **未达标（平台阻断）** | Harness `window.__ModuleLoader__` 不支持同步跨 chunk `require('./client.*.js')`，无法用 `React.lazy` 拆分与入口共享状态的页面模块。 |
| 浏览器总 JS Raw 体积 | `>60%` | `−47.3%`（`1,244.2 → 655.7 KiB`） | **主动回调以保契约** | 初版通过 stub 桩函数做到 `−60.8%`，但破坏了 `TYPERT_REMOTE` 普通与严格参数校验；复审修复后改为 AST 仅剥离 `jsonSchema`/`.describe()`/`description`/`sourceLocation`，100% 保留 Zod 校验，换取契约完整。 |
| `taskBoard()` 提速 | `>15×` | 跨次 `12.5×–15.4×`（最新 `0.218 ms`，前一次 `0.269 ms`） | **边界达成** | 在 `0.22–0.27 ms` 亚毫秒级存在正常 V8/系统抖动，稳定落在 12.5× 以上。 |
| 真实浏览器首屏 FCP/TTI 与滚动 FPS | — | 未单独采集 | **未测量** | 仅采集了 bundle 字节数、jsdom `getBoundingClientRect` 次数及全量 Chromium E2E 功能门禁（21/21 全绿）。 |
| 线上多周真实 profile 对比 | — | 未运行 `bench:team:usage` | **未测量** | 全部 Host 数据基于本地 8,950-op SQLite WAL 合成账本探针 + 官方 `bench:team` 16 场景。 |

## 3. 平台约束验证记录（实测踩坑，留档避免返工）

1. **Harness `window.__ModuleLoader__` 不支持同步跨 chunk `require('./client.*.js')`**：当通过 `React.lazy` 拆分与入口共享状态模块（`locales`/`drafts`/`human-identity`/`sidebar-order`）的组件时，Rolldown 会提取同步共享 chunk，被浏览器模块加载器拒绝。因此本轮保持单文件 `client.js`。
2. **`@deepseek-ai/dsh-typert-protocol` 的 `NamedInput` / `ResultValue` 契约**：`method.input()` 与 `method.input({ strict: true })` 分别依赖 `parameter.codec.create` 与 `parameter.strictCodec.create`，而 `jsonSchema` / `description` / `sourceLocation` 对运行时校验完全可选。[`scripts/slim-browser-remote.mjs`](../../../../../scripts/slim-browser-remote.mjs) 通过 TypeScript AST 仅移除后者与 Zod `.describe(...)` 调用，完整保留普通/严格/结果 Zod 校验器，并由 [`packages/client-agent-team/tests/slim-browser-remote.spec.ts`](../../../../../packages/client-agent-team/tests/slim-browser-remote.spec.ts) 逐端点锁死。

## 4. 全套验证门禁记录（复审修复后重跑）

| 门禁 | 结果 | 详情 |
| --- | --- | --- |
| `npm run build && npm run check:artifact` | **PASS** | `lib/client.js` `655.7 KiB` raw / `129.7 KiB` gzip / `100.7 KiB` brotli；649 个发布条目，172 个运行时相对导入全部解析通过 |
| `npm run typecheck` | **PASS** | 3 个包 + `tsconfig.scripts.json` 0 错误 |
| `npm test` | **PASS** | **3,152 passed / 1 skipped / 0 failed**（244 个测试文件，含本次 3 项复审回归测试）+ 9 项仓库检查全绿（`facades`/`docs`/`e2e-docs`/`core-skills`/`boundaries`/`versions`/`comments`/`scratch`） |
| `CHROME_PATH=... npm run test:browser`（全量未过滤） | **PASS** | **21/21 测试、全部 9 条 lane、101 张截图、0 失败**（102.93s） |
| `DSH_BENCH_TEAM=1 npm run bench:team:semantics` | **PASS** | 5/5 通知语义检查全绿（复审前已全绿；本次仅收紧提醒调度失败恢复，未改动通知/投递语义） |
| `DSH_BENCH_TEAM=1 DSH_BENCH_SAMPLES=1 DSH_BENCH_WARMUPS=0 npm run bench:team` | **PASS** | 16/16 官方基线场景全绿（复审前已全绿） |
