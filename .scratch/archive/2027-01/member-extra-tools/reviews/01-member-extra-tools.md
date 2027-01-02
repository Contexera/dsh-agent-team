# 审查 01 — #163 成员授权、MCP 按需加载与存量会话

**结论**　#163 五票实现审查通过。复审中可复现的范围内缺陷已修正并复测。完整浏览器验收通过，全仓仍有 4 项与基线相同的跨年断言失败。五票保留 review，待 Human 在隔离的 web-dev 环境验收。

**工作项**　[按成员分配额外工具](../README.md) · [规格](../spec.md) §1–7 · 全部五票

**范围**　2027-01-02，基线和 HEAD 均为 `70425200f74f9f002a5d1e29b41c45a69d50a6a9`。两者间无提交。审查包含 76 个跟踪文件的工作区差异和 13 个新文件。相邻 DSH 为 `a27af8b272`，未修改其源码或默认配置。

工作区指纹为 `1ac3d375b97d2a166788a142ee0ac3bee6f12dd56828dac488adcff52b72d44e`。将相对 HEAD 改动和未忽略的新文件按路径字节排序，依次拼接路径、NUL 和内容的 SHA-256 原始摘要，再计算整体 SHA-256。未纳入本地 scratch 或测试产物。

## 复现和修正

| 风险 | 触发与影响 | 最终处理及证据 |
| --- | --- | --- |
| 高 · 并发扩权 | 暂停 Human 首批第 21 项的 settings 写入，Manager 此时订阅。原先两个旧预览均能提交，新成员意外收到第 21 项 | [Host 写入队列](../../../../packages/agent-team/src/index.ts#L1167)串行化设置与成员提交，账本内复核预览。延迟写入测试先观察到 committed，再验证 stale，订阅与固定成员分别为 21 / 20 |
| 高 · 来源变化 | 退役后用旧探测结果批准同名工具，或将退役 ID 作为有效个人分配。前者复用旧来源，后者形成无效回执 | [发现控制器](../../../../packages/agent-team/src/mcp-discovery.ts)使旧快照与在途探测失效。[批准、写入与预览](../../../../packages/agent-team/src/index.ts#L1248)排除退役 ID。旧服务仍可诊断，新归属须重新探测 |
| 中 · 取消订阅 | 固定清单排除跨服务的名称时，可能误删其他直接授权。模型只能看到保留数，不能核对具体保留项 | [Manager 预览与写入](../../../../packages/agent-team/src/manager-extra-tools.ts#L790)限定当前服务、成员和预览版本。[渲染器](../../../../packages/tool-agent-team/src/manager-output.ts#L551)展示保留、新增和移除项及截断标识。测试覆盖离线保留、共享拒绝及预览不符 |
| 中 · Web 重试 | 旧编辑草稿可能覆盖 Manager 新订阅。创建失败后重用旧版本，或在冲突待确认时探测并丢失核对入口 | Host 拒绝旧版本，明确失败清除重试请求，不确定结果保留请求 ID。[设置控制器](../../../../packages/client-agent-team/src/client/extra-tool-grants.ts)统一回读，冲突待核对时禁止探测 |
| 中 · 跨轮加载 | 同服务变更其他授权时，原生 loader 在替换中触发注册事件，两个仍有效的定义从缓存消失 | [成员加载器](../../../../packages/agent-team/src/member-mcp-loader.ts#L205)在同步结束后复核缓存。期间仍拒绝不匹配声明。回归检查缩减再恢复名单时保留两项，撤权或替换真实定义时失效 |
| 低 · 触屏 | 工具行使用无条件悬停样式，可能在触屏点击后残留高亮。完整浏览器测试发现一条不受媒体查询保护的规则 | [选择列表样式](../../../../packages/client-agent-team/src/client/create.module.css)仅对支持悬停的设备应用高亮。保留键盘与触屏操作 |
| 低 · 交付 | 私有桥接声明引用发布环境缺少的 TS 路径，文档超预算，设置接口遗漏探测 | [构建脚本](../../../../scripts/build-native-mcp-loader.mjs)排除无声明消费者的私有桥接声明和映射。补齐中英文契约，沿用原检查上限 |

## 按票验收

| 票 | 已验证的行为 | 证据 |
| --- | --- | --- |
| [01](../issues/01-member-grants.md) | 旧共享保持。新批准默认进入可分配池。按人保留采用两阶段提交。独立 profile、重放、同名重批、跨工作区与基线保护均有覆盖 | [四种 0.4.0 样本升级及恢复](../materials/upgrade-acceptance.md)、[Host 授权](../../../../packages/agent-team/tests/member-extra-tool-grants-01.spec.ts)、[Web](../../../../scripts/e2e/team-settings-and-tools.e2e.ts) |
| [02](../issues/02-manager.md) | 当前 Manager 通过有界查询、确认和回读为成员分配。两轮脚本模型从真实渲染结果选择两项读取工具。覆盖失效 Manager、预览过期、请求重放及冲突。成员页只预填可编辑意图 | [Manager](../../../../packages/agent-team/tests/manager-extra-tools-02.spec.ts)、[操作指南](../../../../packages/agent-team/manager-skills/team-operations/SKILL.md) |
| [03](../issues/03-mcp-loading.md) | 真实本地 stdio、原生按需及 eager 全局注册、native 与 PTC、混入未授权项、并行加载、缓存预算、同名替换与失效步骤。已分配且来源确认后才派生入口 | [MCP 集成](../../../../packages/agent-team/tests/mcp-loading-03.spec.ts)、[实验](../materials/experiments.md)、[发布包驱动](../materials/packed-loader.mjs) |
| [04](../issues/04-service-subscriptions.md) | 订阅与固定清单对照为 20/20 → 21/20 → 20/19 → 20/19 → 21/19。主动撤销再重批须显式恢复。支持保留当前、移除整组、订阅影响预览、重建服务和并发拒绝 | [订阅集成](../../../../packages/agent-team/tests/service-subscriptions-04.spec.ts)、[模型可见预览](../../../../packages/tool-agent-team/tests/manager-tools-render.spec.ts) |
| [05](../issues/05-existing-sessions.md) | 通过 Web 使用的 Host 接口批准并分配 160 项，原 Session 经 2 项至 0 项。普通及 addition-only 路由保留历史且无需自动唤醒。in-history 或未知路由不凭撤权抵扣。旧请求头阻塞摘要时保留待处理输入并给出诊断 | [存量会话](../../../../packages/agent-team/tests/member-existing-sessions-05.spec.ts)、[预算](../../../../packages/agent-team/tests/member-compaction-budget.spec.ts)、[摘要流程](../../../../packages/agent-team/tests/member-compaction-flow.spec.ts) |

## UI 与操作路径

```text
成员页 → 工具来源、订阅数量、待重批与暂不可用项 → 让 Manager 调整 → 当前工作区的可编辑草稿
     └→ 详情 → 搜索服务或工具 → 勾选或更改订阅 → 查看未保存提示 → 保存 → 等待 Host 确认
设置页 → 探测工具 → 查看服务与原始工具名 → 核对订阅者 → 批准或全员共享
     └→ 停用旧服务 → 核对工具数、成员数和名单 → 取消并返回原按钮，或确认停用
```

- [成员选择列表](../../../../packages/client-agent-team/src/client/MemberToolChoices.tsx)用于创建和编辑。长列表支持搜索，筛选不会清掉隐藏的选择。已订阅与共享项勾选只读。原始工具名、服务和可用性分开排，完整公开名保留在设置页的工具标识中。
- [设置页](../../../../packages/client-agent-team/src/client/ExtraToolGrantsSettings.tsx)在探测后按服务展示可批准项，避免与普通注册列表重复。搜索不额外触发探测。重新打开设置清除旧搜索，避免让仍有效的许可看起来消失。
- 浏览器用例覆盖真实点击、只读和草稿状态、并发版本冲突、重新打开后原样重试、焦点恢复及普通 DSH 界面恢复。手工检查 1440×960 和 390×844 截图。

## 解释与限制

- 实验使用每项 3150 字符的合成描述，只比较 MCP 定义。普通会话 160 个定义约 129805 token。获配 159 项的成员首步 1 个入口约 93 token，另有 1778 字符目录。加载两项后共 3 个定义约 1716 token。未获配者为 0。首次加载多一次模型交互，不能把这些数换算成整轮时延或费用降幅。
- 仅对经 Human 确认归属的受支持 MCP 工具承诺按需加载。第三方独立提示、资源和 shell 不在工具目录隔离保证内。相同服务名无法证明实例相同，更换实例前须停用原服务。
- 预览版本和批准边界由 Host 执行。自然语言确认遵循 Manager 操作规程，未用真实供应商验证模型对歧义的判断。没有访问真实生产 MCP 或原报告者的 Session。
- 升级前停用共用同一 DSH_HOME 的 Host 并备份整个目录。旧版不能打开新版规则 13，回退须恢复备份。升级样本使用临时 SQLite 及文件设置适配器，未替代 Human 的隔离 web-dev 手工验收。

## 验证记录

- `npm run check:guardrails`、`npm run typecheck` 和 `git diff --check HEAD` 通过。最终一处触屏修正仅修改 CSS。
- [全仓测试](../../../../artifacts/member-grants/ux-all.log)通过 3343 项，跳过 1 项，失败 4 项。对比[隔离的 0.4.0 基线](../../../../artifacts/member-grants/baseline-dates.log)，失败的用例名称完全一致。`team-separators.spec.ts` 两项、`team-inbox.client.spec.tsx` 和 `team-mode-conversation.client.spec.tsx` 各一项假定样本与当前日期在同一年。跨年后界面会带上年份。本次保留原用例。
- [发布包检查与定义实验](../../../../artifacts/member-grants/ux-checks.log)通过，`npm run check:artifact` 校验 695 个条目、197 条相对导入。`node .scratch/active/member-extra-tools/materials/packed-loader.mjs` 在打包后验证入口和定义数。
- [隔离升级与回退](../../../../artifacts/member-grants/upgrade-final.log)四种样本均通过，复跑命令为 `node --import tsx .scratch/active/member-extra-tools/materials/upgrade-acceptance.mjs`。
- [设置与工具](../../../../artifacts/member-grants/ux-browser2.log)定向验收 3/3 通过。截图含[成员详情 390×844](../../../../artifacts/browser/extra-tools/extra-tools-subscription-mobile.png)、[服务探测 390×844](../../../../artifacts/browser/extra-tools/extra-tools-mcp-probe-mobile.png)、[批准影响](../../../../artifacts/browser/extra-tools/extra-tools-subscription-impact.png)和[停用确认](../../../../artifacts/browser/extra-tools/extra-tools-retire-preview.png)。
- [完整 Chrome 验收](../../../../artifacts/member-grants/browser-touch.log)执行 `npm run test:browser -- --hookTimeout=240000`，9 组共 25/25 通过，生成 147 张截图。延长了启动与清理钩子超时，未过滤用例。上一轮唯一失败的裸悬停规则检查已通过。
