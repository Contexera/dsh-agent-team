# 01 — Human 在 Web 按成员分配已注册工具，安全升级旧授权

> 已归档：实现与集成审查已通过（见 [reviews/01-member-extra-tools.md](../reviews/01-member-extra-tools.md)），归档时状态仍为 review——Human 体验验收未在本工作项内完成，改在其他环境继续评审。此状态为历史记录，未回填为 complete。

**What to deliver:** 从 Team 设置批准一个工具，在新建或编辑时只分给 A。A 在原会话下一轮可见且可用，B 的请求和执行均排除它。Human 能看来源、手动调整并撤回。交付后续 Manager 与 MCP 可共用的 Host 判定和回读。

**Blocked by:** None — no ticket blockers

**Status:** review

本票与其他四票的最终验证、修正及待验收范围见[集成审查](../reviews/01-member-extra-tools.md)。

**Required context:** [工作项](../README.md) 的共同要求，[规格](../spec.md) §1、§2 的 Web 行为、§4 中非订阅部分、§5 前两项、§6 升级与验收，[历史反例](../materials/history.md)“与兼容性直接相关的反例”，[存储](../materials/storage.md) §1–3 的现状，[请求实验](../materials/experiments.md)“实际请求与调用”。基线核查 [授权入口](../../../../packages/agent-team/src/index.ts) 的 `toolCatalogForClient`、`addMemberInternal`、`updateMemberInternal`、`memberSessionSetup`，[策略](../../../../packages/agent-team/src/member-tool-policy.ts)、[账本规则与更新](../../../../packages/agent-team/src/ledger.ts)、[Host 设置](../../../../packages/agent-team/src/host-row-settings.ts)、[设置写入](../../../../packages/client-agent-team/src/client/extra-tool-grants.ts)、[成员编辑](../../../../packages/client-agent-team/src/client/TeamMemberEditor.tsx) 和[复制配置](../../../../packages/client-agent-team/src/client/TeamAgentsPanel.tsx)。

**Background:** [#82 历史规格](../../../archive/2026-11/member-host-tools/spec.md)中的全员行为只约束存量兼容。当前升级条件见[共享环境](../../../../docs/development/environments-and-install.zh.md)。

**Boundaries:** 只覆盖已注册的精确名。保留旧共享数组和明确的空值。Human 的修改经 Host Remote 写入，替换 Web 直接写授权设置的路径。Host 首次写入时才生成 profile 授权配置标识，给每次重批全新的批准标识。其他成员字段、旧名单、标准能力语义和普通会话不受影响。新增账本表达走下一规则版本和升级指引，不作无损降级承诺。沿用 `addMember` / `updateMember` 的写入路径，个人分配必须和该成员变更一起成功或拒绝。个人分配变更独立触发下轮刷新，不得仅依赖 `appliedCapabilitiesMatch`。成员页默认摘要，手动编辑在详情。Manager 入口由 02 接线，按需加载由 03 实现，订阅由 04 实现，存量预算由 05 实现。此票不在产品中显示不可用的后续操作。

- [ ] 隔离环境用 0.4.0 的有值、显式空、未设和缺失注册四种样本顺序升级。旧值不丢，普通会话不改。分别验证按规则版本 12 读取新版标记会明确拒绝、0.4.0 严格 schema 无法解析新记录，以及完整备份可恢复。不能启动两个 Host 共享同一个 home。
- [ ] 新批准默认不给任何人，明确共享在每个成员详情只读。共享改按人时可预览并保留指定成员，模拟预备写入失败、设置冲突后缩小保留名单并重试。新批次不得激活旧批次标识，被移出的人无权限。
- [ ] Web 创建、编辑以及明确清空个人分配都回读 Host。默认复制不带个人权限。离线显式标记，重连恢复。主动撤销后即使离线期间同名重批，旧分配及旧请求重放都不恢复。旧预览、冲突和设置读取失败不能覆盖更晚的决定。
- [ ] 两个 profile 先后共用测试 home、同人跨 Workspace、同 handle 不同人、成员恢复与换代均按正确身份读取。更新模型、标准能力或 Worker 开关不会改写个人授权。被停用、归档成员无法借旧会话调用。
- [ ] 在零活跃成员时检验受保护名与已知基线的目录过滤。对被 `tools.allow` 排除的 `bash` 等能力，旧共享的既有行为保留，新单项或批量、共享及转按人均不得借同名重开。预览失效、无效标识、仅编辑或清空当前 profile 的分配均不会跨 profile 生效。
- [ ] 用继承及成员自身注册各 160 项输入验证 A 选 2、B 选 0。核对当步声明、真实工具函数、独立发现目录及适配器请求。非历史投影仅送 2 / 0。替换、嵌套、跨 Agent、过期步骤、未知名、受保护名与失效基线全部按规格处理。

**Evidence to return:** 升级及回退记录、两个成员的实际请求和调用数、失败与重放回执、桌面及手机操作证据。先跑 [工具策略](../../../../packages/agent-team/tests/member-tool-policy.spec.ts)、[授权](../../../../packages/agent-team/tests/member-tool-grants.spec.ts)、[规则版本](../../../../packages/agent-team/tests/rules-version.spec.ts)、[设置](../../../../packages/client-agent-team/tests/team-extra-tool-grants.client.spec.tsx) 和[编辑器](../../../../packages/client-agent-team/tests/team-member-editor.client.spec.tsx) 及新增用例。按工作项要求跑 `team-settings-and-tools`、`team-journey` 和整体验证。已独立试读并补齐 Host 写入、基线同名、预备写入重试和旧构建验收边界。

## 2027-01-01 实施复核（进行中）

- 初版全量测试 20 项失败，涉及生成的 Remote 方法名单和 Client。方法名单已更新，Web 夹具和浏览器路径仍要复核。旧 schema 手写替代物和 v13 的空备份不足以证明旧版可恢复，另跑真实 0.4.0 对照。
- 已先复现再修正未注册名仍可批准、共享预览后新增成员未触发冲突、附授权创建的重试与原回执冲突、同一对象重新注册后旧步骤在新一步组装后又能调用四项问题。最后一项覆盖 native / PTC。Host 定向 8 文件 425 项通过，含授权、策略、规则版本、操作协议、Human profile、shipping、Typert。完整回归留待 Web 和后续集成复测。
- [0.4.0 顺序升级与回退](../materials/upgrade-acceptance.md)已独立复跑。真实旧版源码、SQLite 和 YAML 文件上的四组输入均通过，旧版会拒绝新标记和扩展后的操作记录，恢复备份后可继续读写。设置存储使用文件适配层，普通 Session 仅验证文件原样保留，不代表已经验证整个 CLI 启动流程。已用非空 v12 备份回归替代手写旧 schema。升级指引已更新。
- 桌面和 390×844 的浏览器验收覆盖 `team-settings-and-tools` 和 `team-journey`，3 项通过。核对成员编辑、转换名单及窄屏截图。为跨 Workspace 同名的保留名单补充 Workspace 标识与选择测试。全量 `npm test` 复测 3289 项通过、1 项跳过、4 项跨年断言失败。基线 70425200 的同 3 个测试文件单独跑，75 项通过、完全相同的 4 项失败。未修改无关日期行为。工作项集成后复查。
