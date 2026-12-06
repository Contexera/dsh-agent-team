# Spec — Team 端到端性能优化与 System 1 验收设计

## 1. System 2 根因复盘：为什么前两轮归档优化体感不强？

回看 `.scratch/archive/` 中两轮历史工作：

1. **2026-09 (`team-perf` + `session-fold-incremental`)**：压掉了早期最大的账本膨胀（胖 `thread-read`、空读落盘、Session 逐事件全折），但在后续功能演进（Task board、Main stream、Subscriptions、Manager Chrome、Surface visibility、新校验路径）中又引入了多处隐藏的 **O(N²)/O(N log N)/全量 DOM 测量** 与 **1.24 MiB 单包膨胀**。
2. **2026-10 (`team-performance-optimization`)**：重点放在 32-follower 延迟派发队列上；而真实用户 profile 统计中 enabled follower `p95=1, max=3`。结果日常最常走的链路几乎无感：1-follower 提交 `9.1 → 9.0 ms`、SQLite 重放无稳定下降、Web 客户端仍每次启动加载 `1.24 MiB` 单体 JS + 17 份 CSS、滚动与 Main stream 渲染未触及。

## 2. 目标 vs 最终达成（4 大用户可感知支柱）

| 支柱 | 用户 / Agent 真实痛点 | 原始目标 | 最终达成（复审修正后实测） | 差距与原因说明 |
| --- | --- | --- | --- | --- |
| **① 启动减负（Lean Boot）** | 普通 DSH 启动也要下载、解析 1,244.2 KiB 单块 `client.js`（含 ~632 KiB Typert Remote 元数据与 27.7 KiB `schemastery`）并立即注入 17 份 Team CSS；切普通会话反复发 `sessionOwnership` RPC | 普通 DSH 首屏 JS 砍掉 **>85%**（分包懒加载）；总浏览器 JS 砍掉 **>60%**；非 manager 会话记忆化不再重复问询 | `lib/client.js` Raw `1,244.2 → 655.7 KiB`（**−47.3%**），Gzip `200.2 → 129.7 KiB`（**−35.2%**），Brotli `130.1 → 100.7 KiB`（**−22.6%**）；非 manager 会话记忆化已落地 | **两项原始体积目标未完全达到：** (1) Harness `window.__ModuleLoader__` 不支持同步跨 chunk `require('./client.*.js')`，无法做跨 chunk `React.lazy` 懒加载，因此无独立首屏分包；(2) 复审要求保留浏览器侧 100% 普通/严格/结果 Zod 校验，放弃 stub 桩函数，改用 AST 仅剥离 `jsonSchema`/`.describe()`/`description`/`sourceLocation`，raw 降幅由 −60.8% 回调至 −47.3%（换取零校验语义退化）。实机浏览器首屏耗时尚未单独采样。 |
| **② 交互丝滑（Jank-Free UI）** | 300 条消息下置底新消息到达触发 ~3,000 次 `getBoundingClientRect()`、回看滚动触发 ~5,200 次；Main stream 中 `memo(TeamMessage)` 失效导致全表重渲染；打开 Project 提前拉取未打开的 Subscriptions | 置底新消息 **0 次** DOM 测量，回看滚动降为 O(log N) + rAF 合并（降幅 >99%）；恢复 `memo(TeamMessage)` 与正文记忆化；Subscriptions 按 tab 懒加载；草稿按 key 隔离通知 | **已达成：** 置底 `2,995 → 0 次`（−100%），回看滚动 `5,223 → 22 次`（−99.6%），且回看滚动中以 O(1) 同步平移锚点消除未落帧前的 `scrollTop` 回拉；行级 `memo`、Subscriptions 懒加载、草稿按 key 订阅均已落地 | 浏览器端仅测了 DOM 布局读取次数与草稿微基准，未单独录制真实 Chromium 帧率/主线程 Flamegraph。 |
| **③ 长跑不衰减（Scale-Invariant Host）** | 账本长到 1 万~5 万条后：启动因 `projectSpelling` 全树克隆 + Claim `O(C²)` 复制变慢；每次提交后 `validate()` 仍对全表做 `O(N log N)` 排序；`taskBoard()` 为 `O(T×C)`；零未读 `inbox()` 仍从第 0 条扫全部历史；`visibleTeamSurface()` 每次重算整会话 SHA-256；提醒评估缺少按通道合并 | 冷启动提速 >2×，`taskBoard` 提速 >15×，零未读 `inbox` 提速 >5×，`visibleTeamSurface` 缓存命中 >50×，且 **100% 保留记录级独立 invariant 篡改检测** | **基本达成（`taskBoard` 接近边界）：** 冷启动 `469.9 → 170.9 ms`（**2.75×**），`taskBoard` `3.352 → 0.218 ms`（本次 **15.4×**，跨次波动 `12.5×–15.4×`），零未读 `inbox` `1.320 → 0.195 ms`（**6.8×**），`view()` 翻页 `0.094 → 0.028 ms`（**3.4×**），`visibleTeamSurface` 复用 p95 `0.136 → 0.002 ms`（**~68×**）；提醒按任务/成员双通道合并且写失败后可恢复 | `taskBoard()` 在不同采样批次落于 `0.218–0.269 ms`（`12.5×–15.4×`），处于 `15×` 目标边界；`validate()` 在 8,950 ops 下降 `−25.2%`（`0.310 → 0.232 ms`），消除 O(N log N) 排序后的差距随更大账本线性拉开。 |
| **④ System 1 省力验收** | 过去验收报告堆满几十行 p50/p95 原始表格和 6 条复杂 CLI，Human 必须动用 System 2 逐条核对 | **3 秒红绿灯结论 + 可视化前后对比图 + 体感翻译清单 + 1 条复验命令** | **已达成：** 对话内嵌 `html_render` 计分卡直接呈现真实前后对照、明确区分已达标/未达标/未测量项，并附带 4 步体感盲测与一键复验命令 | 持续按诚实口径更新数值，不再出现未经测量的目标数字混入对比条。 |

## 3. 架构边界与不变量（严禁突破）

- **不修改 `../deepseek-harness` 源码**：所有优化留在 `dsh-agent-team` 仓库内。
- **不手改 `packages/agent-team/lib/typert.*`**：浏览器侧 Remote 瘦身通过 [`packages/client-agent-team/tsdown.config.ts`](../../../../packages/client-agent-team/tsdown.config.ts) 调用 [`scripts/slim-browser-remote.mjs`](../../../../scripts/slim-browser-remote.mjs)（TypeScript AST 变换，仅对 `platform === 'browser'` 生效），**仅剥离 `.describe(...)` 与 `createTypertRemoteInfo` 规格字面量内的 `jsonSchema` / `description` / `sourceLocation` 元数据**，100% 保留每个端点的普通（`codec.create`）、严格（`strictCodec.create`）与结果（`result.create`）Zod 校验器，且在未匹配到 `createTypertRemoteInfo(...)` 时 fail-closed 报错。
- **不削弱 `invariant` 校验网**：`ledger.validate()` 仅在单趟遍历 `table.entries()` 时验证「序号单调 + 已验证前缀逐项对象引用相等」；任何乱序、删改、替换都会沿用同一迭代器回退全量排序重放并抛错。
- **不破坏 `TeamChangeStream` 开幕 baseline 语义与 `TeamDraftStore` 同步持久化契约**。

## 4. System 1 极致省力验收体系设计

为最大化迎合 Human 的 **System 1（直觉、视觉、省力、一眼定心）** 偏好，验收分层设计如下：

1. **L0 — 3 秒红绿灯顶栏（Zero-Reading Verdict）**：
   - 在对话内嵌交互式 HTML 计分卡（`html_render`），顶部展示 4 颗大号指标卡 + 真实状态（含未达目标的诚实标注），不看正文也能 3 秒把握全局。
2. **L1 — 视觉化前后对比图（Before vs After Bars）**：
   - 同机、同规模负载的条形对比图直接显示真实实测值与降幅倍数（如 `1,244.2 → 655.7 KiB`、`2,995 → 0 次布局读取`、`469.9 → 170.9 ms`、`3.352 → 0.218 ms`），用长度差取代数字心算。
3. **L2 — 体感翻译清单（打开 `web-dev` 只需 30 秒盲测的 4 个瞬间）**：
   - 把技术指标翻译成 4 个肉眼/手感动作（打开普通 DSH → 切入 Team Project → 快速滚长线程/发消息 → 切普通会话），不用看日志或 DevTools 就能凭直觉确认。
4. **L3 — 信任托底（可选的一键复验）**：
   - 仅当 Human 想抽检时，提供单行命令复跑全量门禁与浏览器旅程；日常验收无需执行任何命令。
