# 文件清单 · 2026-12-28

[总记录](../README.md) · [行为和边界](../spec.md) · [验证范围](../validation/README.md)

**149 个产品、测试与文档文件，新增 6,724 行，删除 842 行。** 相对 `master` 的 `98abfa02e858d8fff2f44ba7a3e029bd9de958ae`，139 个已跟踪文件修改，10 个文件新建且未跟踪。以上统计截至归档时，包含当时未跟踪的 1,661 行。归档本身、索引、生成文件和临时产物不计入。

## 如何读这份清单

两条工作线在同一目录并行。阶段列记录相邻检查点或工作树之间实际发生变化的文件，无法据此将共享文件独归某一条线。增删列统一比较基线和最终内容。文件链接打开当前工作树，后续内容可能变化。

| 阶段 | 比较范围（北京时间） | 该段变化 | 相对基线累计 |
| --- | --- | ---: | ---: |
| ① 前期工作 | 基线至 12 月 25 日 15:05，含已有管理会话、导航和成员复用工作 | 49 | 49 |
| ② 两轮并行 | 共同起点至 12 月 26 日 21:55，含工作区、工具、任务责任和来源等 | 125 | 137 |
| ③ 复盘与打磨 | 12 月 27 日复盘起点至 12 月 28 日 09:40，含交接修复、验收和模板调整 | 65 | 149 |
| ④ 归档前复查 | 12 月 28 日，模板键盘焦点、浏览器回归和发版说明 | 3 | 149 |

同一文件可以出现在多个阶段。③ 涉及的 65 个文件中，53 个此前已动过，12 个首次进入差异。此处“首次进入”包括对原有文件的新修改。

本地检查点 `440ccd87` 与 `8a2ac5b5` 内容相同，`3a19218c` 与 `fd0fa52e` 内容相同。阶段③结束时检查点 `cb67f302` 的树为 `2b413edfc7efb1cfc73a210be6c1d684389211d4`。归档前逐项比对了 149 个文件与该检查点，只有阶段④标出的三项内容变化。检查点用于标识当时内容，不代表已提交到分支，也不能保证其他机器上可用。

## 根目录和预设 · 2 个文件（+44 / −12）

| 文件 | 状态 | 阶段 | 新增 | 删除 |
| --- | --- | --- | ---: | ---: |
| [CHANGELOG.md](../../../../../CHANGELOG.md) | 修改 | ①②③④ | 27 | 0 |
| [cordis.patch.yml](../../../../../cordis.patch.yml) | 修改 | ①②③ | 17 | 12 |

## Host · 状态、会话与对外类型 · 16 个文件（+939 / −273）

目录 `packages/agent-team/src/`

| 文件 | 状态 | 阶段 | 新增 | 删除 |
| --- | --- | --- | ---: | ---: |
| [inbox-notice.ts](../../../../../packages/agent-team/src/inbox-notice.ts) | 修改 | ② | 22 | 17 |
| [index.ts](../../../../../packages/agent-team/src/index.ts) | 修改 | ①② | 93 | 28 |
| [ledger.ts](../../../../../packages/agent-team/src/ledger.ts) | 修改 | ②③ | 207 | 29 |
| [manager-context.ts](../../../../../packages/agent-team/src/manager-context.ts) | 修改 | ①② | 77 | 22 |
| [manager-session-store.ts](../../../../../packages/agent-team/src/manager-session-store.ts) | 修改 | ①② | 78 | 19 |
| [manager-session.ts](../../../../../packages/agent-team/src/manager-session.ts) | 修改 | ①② | 263 | 121 |
| [member-context.ts](../../../../../packages/agent-team/src/member-context.ts) | 修改 | ② | 34 | 8 |
| [private-assets.ts](../../../../../packages/agent-team/src/private-assets.ts) | 修改 | ② | 74 | 16 |
| [private-memory.ts](../../../../../packages/agent-team/src/private-memory.ts) | 修改 | ② | 2 | 2 |
| [spec.ts](../../../../../packages/agent-team/src/spec.ts) | 修改 | ② | 2 | 1 |
| [types/collaboration-requests.ts](../../../../../packages/agent-team/src/types/collaboration-requests.ts) | 修改 | ②③ | 34 | 1 |
| [types/entities.ts](../../../../../packages/agent-team/src/types/entities.ts) | 修改 | ② | 3 | 0 |
| [types/manager-requests.ts](../../../../../packages/agent-team/src/types/manager-requests.ts) | 修改 | ①② | 16 | 4 |
| [types/membership-requests.ts](../../../../../packages/agent-team/src/types/membership-requests.ts) | 修改 | ②③ | 25 | 0 |
| [types/view-requests.ts](../../../../../packages/agent-team/src/types/view-requests.ts) | 修改 | ② | 5 | 3 |
| [worker-service.ts](../../../../../packages/agent-team/src/worker-service.ts) | 修改 | ② | 4 | 2 |

## Host · 成员和团队管理指引 · 5 个文件（+46 / −50）

目录 `packages/agent-team/`

| 文件 | 状态 | 阶段 | 新增 | 删除 |
| --- | --- | --- | ---: | ---: |
| [core-skills/team-domain-model/SKILL.md](../../../../../packages/agent-team/core-skills/team-domain-model/SKILL.md) | 修改 | ② | 2 | 2 |
| [manager-skills/manager-domain-model/SKILL.md](../../../../../packages/agent-team/manager-skills/manager-domain-model/SKILL.md) | 修改 | ② | 2 | 2 |
| [manager-skills/manager-memory/SKILL.md](../../../../../packages/agent-team/manager-skills/manager-memory/SKILL.md) | 修改 | ② | 1 | 1 |
| [manager-skills/team-management-guide/SKILL.md](../../../../../packages/agent-team/manager-skills/team-management-guide/SKILL.md) | 修改 | ②③ | 17 | 18 |
| [manager-skills/team-operations/SKILL.md](../../../../../packages/agent-team/manager-skills/team-operations/SKILL.md) | 修改 | ①②③ | 24 | 27 |

## Host · 回归测试 · 16 个文件（+732 / −44）

目录 `packages/agent-team/tests/`

| 文件 | 状态 | 阶段 | 新增 | 删除 |
| --- | --- | --- | ---: | ---: |
| [agent-team-attention.spec.ts](../../../../../packages/agent-team/tests/agent-team-attention.spec.ts) | 修改 | ③ | 4 | 0 |
| [helpers/member-harness.ts](../../../../../packages/agent-team/tests/helpers/member-harness.ts) | 修改 | ① | 3 | 3 |
| [manager-context-integration.spec.ts](../../../../../packages/agent-team/tests/manager-context-integration.spec.ts) | 修改 | ①② | 62 | 15 |
| [manager-context.spec.ts](../../../../../packages/agent-team/tests/manager-context.spec.ts) | 修改 | ① | 12 | 2 |
| [manager-reads.spec.ts](../../../../../packages/agent-team/tests/manager-reads.spec.ts) | 修改 | ② | 4 | 0 |
| [manager-session.spec.ts](../../../../../packages/agent-team/tests/manager-session.spec.ts) | 修改 | ①② | 218 | 10 |
| [manager-skills.spec.ts](../../../../../packages/agent-team/tests/manager-skills.spec.ts) | 修改 | ① | 17 | 6 |
| [member-context-integration.spec.ts](../../../../../packages/agent-team/tests/member-context-integration.spec.ts) | 修改 | ② | 44 | 0 |
| [notification-context.spec.ts](../../../../../packages/agent-team/tests/notification-context.spec.ts) | 修改 | ② | 1 | 0 |
| [rules-v10.spec.ts](../../../../../packages/agent-team/tests/rules-v10.spec.ts) | 修改 | ② | 6 | 0 |
| [subscription-ledger.spec.ts](../../../../../packages/agent-team/tests/subscription-ledger.spec.ts) | 修改 | ②③ | 117 | 0 |
| [task-accountability.spec.ts](../../../../../packages/agent-team/tests/task-accountability.spec.ts) | 修改 | ② | 27 | 0 |
| [task-transfer-v3.spec.ts](../../../../../packages/agent-team/tests/task-transfer-v3.spec.ts) | 修改 | ②③ | 153 | 0 |
| [typert-generation.spec.ts](../../../../../packages/agent-team/tests/typert-generation.spec.ts) | 修改 | ② | 1 | 0 |
| [worker-host-thread.spec.ts](../../../../../packages/agent-team/tests/worker-host-thread.spec.ts) | 修改 | ② | 47 | 1 |
| [workspace-rules-host.spec.ts](../../../../../packages/agent-team/tests/workspace-rules-host.spec.ts) | 修改 | ① | 16 | 7 |

## 工具 · 模型可见的输入与输出 · 10 个文件（+298 / −94）

目录 `packages/tool-agent-team/src/`

| 文件 | 状态 | 阶段 | 新增 | 删除 |
| --- | --- | --- | ---: | ---: |
| [main-stream.ts](../../../../../packages/tool-agent-team/src/main-stream.ts) | 修改 | ② | 20 | 4 |
| [manager-output.ts](../../../../../packages/tool-agent-team/src/manager-output.ts) | 修改 | ①②③ | 65 | 3 |
| [manager-tools.ts](../../../../../packages/tool-agent-team/src/manager-tools.ts) | 修改 | ①②③ | 20 | 4 |
| [member-output.ts](../../../../../packages/tool-agent-team/src/member-output.ts) | 修改 | ② | 49 | 12 |
| [member-target.ts](../../../../../packages/tool-agent-team/src/member-target.ts) | 修改 | ② | 19 | 3 |
| [member-tools.ts](../../../../../packages/tool-agent-team/src/member-tools.ts) | 修改 | ② | 39 | 24 |
| [subscription.ts](../../../../../packages/tool-agent-team/src/subscription.ts) | 修改 | ② | 5 | 4 |
| [task-card.ts](../../../../../packages/tool-agent-team/src/task-card.ts) | **新建** | ② | 58 | 0 |
| [thread-output.ts](../../../../../packages/tool-agent-team/src/thread-output.ts) | 修改 | ② | 16 | 37 |
| [worker-tool.ts](../../../../../packages/tool-agent-team/src/worker-tool.ts) | 修改 | ② | 7 | 3 |

## 工具 · 回归测试 · 8 个文件（+228 / −17）

目录 `packages/tool-agent-team/tests/`

| 文件 | 状态 | 阶段 | 新增 | 删除 |
| --- | --- | --- | ---: | ---: |
| [main-stream-view.spec.ts](../../../../../packages/tool-agent-team/tests/main-stream-view.spec.ts) | 修改 | ② | 11 | 2 |
| [manager-tools-render.spec.ts](../../../../../packages/tool-agent-team/tests/manager-tools-render.spec.ts) | 修改 | ①②③ | 55 | 9 |
| [member-target.spec.ts](../../../../../packages/tool-agent-team/tests/member-target.spec.ts) | **新建** | ② | 57 | 0 |
| [team-task-actions.spec.ts](../../../../../packages/tool-agent-team/tests/team-task-actions.spec.ts) | 修改 | ② | 14 | 0 |
| [team-thread-task-cards.spec.ts](../../../../../packages/tool-agent-team/tests/team-thread-task-cards.spec.ts) | 修改 | ② | 51 | 6 |
| [team-tools-render.spec.ts](../../../../../packages/tool-agent-team/tests/team-tools-render.spec.ts) | 修改 | ② | 23 | 0 |
| [team-worker-actions.spec.ts](../../../../../packages/tool-agent-team/tests/team-worker-actions.spec.ts) | 修改 | ② | 16 | 0 |
| [tool-test-host.ts](../../../../../packages/tool-agent-team/tests/tool-test-host.ts) | 修改 | ② | 1 | 0 |

## Web · 页面、交互与样式 · 43 个文件（+2835 / −185）

目录 `packages/client-agent-team/src/client/`

| 文件 | 状态 | 阶段 | 新增 | 删除 |
| --- | --- | --- | ---: | ---: |
| [BoardCardFoot.tsx](../../../../../packages/client-agent-team/src/client/BoardCardFoot.tsx) | 修改 | ② | 6 | 6 |
| [MemberModelPicker.tsx](../../../../../packages/client-agent-team/src/client/MemberModelPicker.tsx) | 修改 | ③ | 4 | 3 |
| [TeamAgentImport.tsx](../../../../../packages/client-agent-team/src/client/TeamAgentImport.tsx) | 修改 | ① | 47 | 8 |
| [TeamAgentsPanel.tsx](../../../../../packages/client-agent-team/src/client/TeamAgentsPanel.tsx) | 修改 | ①②③ | 67 | 6 |
| [TeamComposer.tsx](../../../../../packages/client-agent-team/src/client/TeamComposer.tsx) | 修改 | ② | 16 | 2 |
| [TeamConversation.tsx](../../../../../packages/client-agent-team/src/client/TeamConversation.tsx) | 修改 | ①②③ | 30 | 9 |
| [TeamInboxPage.tsx](../../../../../packages/client-agent-team/src/client/TeamInboxPage.tsx) | 修改 | ② | 3 | 3 |
| [TeamMainStream.tsx](../../../../../packages/client-agent-team/src/client/TeamMainStream.tsx) | 修改 | ② | 29 | 6 |
| [TeamManagerChrome.tsx](../../../../../packages/client-agent-team/src/client/TeamManagerChrome.tsx) | 修改 | ① | 45 | 1 |
| [TeamManagerGate.tsx](../../../../../packages/client-agent-team/src/client/TeamManagerGate.tsx) | 修改 | ① | 13 | 8 |
| [TeamMemberEditor.tsx](../../../../../packages/client-agent-team/src/client/TeamMemberEditor.tsx) | 修改 | ①②③ | 219 | 2 |
| [TeamMemberImpactNotice.tsx](../../../../../packages/client-agent-team/src/client/TeamMemberImpactNotice.tsx) | **新建** | ②③ | 55 | 0 |
| [TeamMessage.tsx](../../../../../packages/client-agent-team/src/client/TeamMessage.tsx) | 修改 | ② | 6 | 1 |
| [TeamOwnerSeat.tsx](../../../../../packages/client-agent-team/src/client/TeamOwnerSeat.tsx) | 修改 | ② | 5 | 3 |
| [TeamPresenceDot.tsx](../../../../../packages/client-agent-team/src/client/TeamPresenceDot.tsx) | 修改 | ③ | 7 | 3 |
| [TeamProjectPage.tsx](../../../../../packages/client-agent-team/src/client/TeamProjectPage.tsx) | 修改 | ③ | 1 | 1 |
| [TeamTaskBoardPage.tsx](../../../../../packages/client-agent-team/src/client/TeamTaskBoardPage.tsx) | 修改 | ②③ | 96 | 14 |
| [TeamTaskBoardView.tsx](../../../../../packages/client-agent-team/src/client/TeamTaskBoardView.tsx) | 修改 | ②③ | 16 | 7 |
| [TeamTaskSources.tsx](../../../../../packages/client-agent-team/src/client/TeamTaskSources.tsx) | **新建** | ② | 96 | 0 |
| [TeamTemplateDialog.tsx](../../../../../packages/client-agent-team/src/client/TeamTemplateDialog.tsx) | **新建** | ②③ | 243 | 0 |
| [TeamThreadCard.tsx](../../../../../packages/client-agent-team/src/client/TeamThreadCard.tsx) | 修改 | ②③ | 52 | 10 |
| [TeamThreadPage.tsx](../../../../../packages/client-agent-team/src/client/TeamThreadPage.tsx) | 修改 | ②③ | 16 | 5 |
| [TeamWorkspaceBrowser.tsx](../../../../../packages/client-agent-team/src/client/TeamWorkspaceBrowser.tsx) | 修改 | ①② | 2 | 2 |
| [TeamWorkspaceOverview.tsx](../../../../../packages/client-agent-team/src/client/TeamWorkspaceOverview.tsx) | **新建** | ②③ | 270 | 0 |
| [TeamWorkspaceSidebarLayout.tsx](../../../../../packages/client-agent-team/src/client/TeamWorkspaceSidebarLayout.tsx) | 修改 | ① | 5 | 2 |
| [composer-sends.ts](../../../../../packages/client-agent-team/src/client/composer-sends.ts) | 修改 | ② | 8 | 0 |
| [conversation.module.css](../../../../../packages/client-agent-team/src/client/conversation.module.css) | 修改 | ③ | 3 | 1 |
| [create.module.css](../../../../../packages/client-agent-team/src/client/create.module.css) | 修改 | ①②③ | 215 | 0 |
| [index.ts](../../../../../packages/client-agent-team/src/client/index.ts) | 修改 | ①② | 25 | 8 |
| [locales.ts](../../../../../packages/client-agent-team/src/client/locales.ts) | 修改 | ①②③ | 261 | 23 |
| [main-stream-entries.tsx](../../../../../packages/client-agent-team/src/client/main-stream-entries.tsx) | 修改 | ② | 40 | 17 |
| [main-stream.module.css](../../../../../packages/client-agent-team/src/client/main-stream.module.css) | 修改 | ②③ | 97 | 0 |
| [navigation.ts](../../../../../packages/client-agent-team/src/client/navigation.ts) | 修改 | ①② | 43 | 12 |
| [project.module.css](../../../../../packages/client-agent-team/src/client/project.module.css) | 修改 | ②③ | 23 | 2 |
| [sidebar.module.css](../../../../../packages/client-agent-team/src/client/sidebar.module.css) | 修改 | ①② | 29 | 0 |
| [slots.ts](../../../../../packages/client-agent-team/src/client/slots.ts) | 修改 | ② | 9 | 0 |
| [team-formatters.ts](../../../../../packages/client-agent-team/src/client/team-formatters.ts) | 修改 | ②③ | 34 | 14 |
| [team-templates.ts](../../../../../packages/client-agent-team/src/client/team-templates.ts) | **新建** | ②③ | 120 | 0 |
| [template-creation.ts](../../../../../packages/client-agent-team/src/client/template-creation.ts) | **新建** | ③ | 154 | 0 |
| [thread-controller-read.ts](../../../../../packages/client-agent-team/src/client/thread-controller-read.ts) | 修改 | ②③ | 19 | 5 |
| [thread-controller-write.ts](../../../../../packages/client-agent-team/src/client/thread-controller-write.ts) | 修改 | ③ | 1 | 1 |
| [thread.module.css](../../../../../packages/client-agent-team/src/client/thread.module.css) | 修改 | ② | 39 | 0 |
| [workspace-overview.module.css](../../../../../packages/client-agent-team/src/client/workspace-overview.module.css) | **新建** | ②③④ | 366 | 0 |

## Web · 测试和场景数据 · 17 个文件（+861 / −69）

目录 `packages/client-agent-team/tests/`

| 文件 | 状态 | 阶段 | 新增 | 删除 |
| --- | --- | --- | ---: | ---: |
| [bench/projects-and-members.ts](../../../../../packages/client-agent-team/tests/bench/projects-and-members.ts) | 修改 | ②③ | 43 | 24 |
| [bench/runtime-assembly.tsx](../../../../../packages/client-agent-team/tests/bench/runtime-assembly.tsx) | 修改 | ① | 4 | 1 |
| [bench/threads-and-tasks.ts](../../../../../packages/client-agent-team/tests/bench/threads-and-tasks.ts) | 修改 | ②③ | 5 | 2 |
| [board-card-foot.client.spec.tsx](../../../../../packages/client-agent-team/tests/board-card-foot.client.spec.tsx) | 修改 | ② | 9 | 1 |
| [harness.tsx](../../../../../packages/client-agent-team/tests/harness.tsx) | 修改 | ①② | 20 | 6 |
| [navigation.spec.ts](../../../../../packages/client-agent-team/tests/navigation.spec.ts) | 修改 | ①② | 31 | 0 |
| [team-human-attention.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-human-attention.client.spec.tsx) | 修改 | ③ | 36 | 2 |
| [team-inbox.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-inbox.client.spec.tsx) | 修改 | ②③ | 18 | 3 |
| [team-main-stream.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-main-stream.client.spec.tsx) | 修改 | ②③ | 106 | 1 |
| [team-manager.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-manager.client.spec.tsx) | 修改 | ① | 43 | 3 |
| [team-mode-agents.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-mode-agents.client.spec.tsx) | 修改 | ①②③ | 140 | 8 |
| [team-mode-conversation.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-mode-conversation.client.spec.tsx) | 修改 | ② | 2 | 2 |
| [team-project-board.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-project-board.client.spec.tsx) | 修改 | ③ | 12 | 10 |
| [team-project-panel.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-project-panel.client.spec.tsx) | 修改 | ② | 23 | 3 |
| [team-send-retry.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-send-retry.client.spec.tsx) | 修改 | ③ | 2 | 2 |
| [team-task-board-page.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-task-board-page.client.spec.tsx) | 修改 | ②③ | 125 | 1 |
| [team-workspace-overview.client.spec.tsx](../../../../../packages/client-agent-team/tests/team-workspace-overview.client.spec.tsx) | **新建** | ②③ | 242 | 0 |

## 构建和浏览器验证 · 6 个文件（+560 / −10）

目录 `scripts/`

| 文件 | 状态 | 阶段 | 新增 | 删除 |
| --- | --- | --- | ---: | ---: |
| [e2e/support.ts](../../../../../scripts/e2e/support.ts) | 修改 | ②③ | 2 | 2 |
| [e2e/team-journey-deep.e2e.ts](../../../../../scripts/e2e/team-journey-deep.e2e.ts) | 修改 | ②③ | 6 | 3 |
| [e2e/team-main-stream-and-board.e2e.ts](../../../../../scripts/e2e/team-main-stream-and-board.e2e.ts) | 修改 | ①②③ | 128 | 2 |
| [e2e/team-manager.e2e.ts](../../../../../scripts/e2e/team-manager.e2e.ts) | 修改 | ①②③④ | 407 | 2 |
| [e2e/team-subscriptions.e2e.ts](../../../../../scripts/e2e/team-subscriptions.e2e.ts) | 修改 | ② | 16 | 0 |
| [slim-browser-remote.mjs](../../../../../scripts/slim-browser-remote.mjs) | 修改 | ② | 1 | 1 |

## 中英文正式文档 · 26 个文件（+181 / −88）

目录 `docs/`

| 文件 | 状态 | 阶段 | 新增 | 删除 |
| --- | --- | --- | ---: | ---: |
| [architecture/client-and-remote.md](../../../../../docs/architecture/client-and-remote.md) | 修改 | ① | 11 | 5 |
| [architecture/client-and-remote.zh.md](../../../../../docs/architecture/client-and-remote.zh.md) | 修改 | ① | 8 | 6 |
| [architecture/host-authority.md](../../../../../docs/architecture/host-authority.md) | 修改 | ②③ | 4 | 1 |
| [architecture/host-authority.zh.md](../../../../../docs/architecture/host-authority.zh.md) | 修改 | ②③ | 4 | 1 |
| [architecture/tools-and-preset.md](../../../../../docs/architecture/tools-and-preset.md) | 修改 | ②③ | 6 | 1 |
| [architecture/tools-and-preset.zh.md](../../../../../docs/architecture/tools-and-preset.zh.md) | 修改 | ②③ | 5 | 1 |
| [architecture/workspace-session-storage.md](../../../../../docs/architecture/workspace-session-storage.md) | 修改 | ①② | 12 | 10 |
| [architecture/workspace-session-storage.zh.md](../../../../../docs/architecture/workspace-session-storage.zh.md) | 修改 | ①② | 13 | 11 |
| [development/e2e-lanes.md](../../../../../docs/development/e2e-lanes.md) | 修改 | ①② | 5 | 5 |
| [development/e2e-lanes.zh.md](../../../../../docs/development/e2e-lanes.zh.md) | 修改 | ①② | 5 | 5 |
| [development/environments-and-install.md](../../../../../docs/development/environments-and-install.md) | 修改 | ②③ | 1 | 1 |
| [development/environments-and-install.zh.md](../../../../../docs/development/environments-and-install.zh.md) | 修改 | ②③ | 1 | 1 |
| [domain-model.md](../../../../../docs/domain-model.md) | 修改 | ①② | 6 | 4 |
| [domain-model.zh.md](../../../../../docs/domain-model.zh.md) | 修改 | ①② | 6 | 4 |
| [frontend-design/components.md](../../../../../docs/frontend-design/components.md) | 修改 | ②③ | 2 | 2 |
| [frontend-design/components.zh.md](../../../../../docs/frontend-design/components.zh.md) | 修改 | ②③ | 2 | 2 |
| [frontend-design/refresh-copy-accessibility.md](../../../../../docs/frontend-design/refresh-copy-accessibility.md) | 修改 | ③ | 1 | 1 |
| [frontend-design/refresh-copy-accessibility.zh.md](../../../../../docs/frontend-design/refresh-copy-accessibility.zh.md) | 修改 | ③ | 1 | 1 |
| [frontend-design/sidebar-browser.md](../../../../../docs/frontend-design/sidebar-browser.md) | 修改 | ①②③ | 19 | 7 |
| [frontend-design/sidebar-browser.zh.md](../../../../../docs/frontend-design/sidebar-browser.zh.md) | 修改 | ①②③ | 19 | 7 |
| [frontend-design/thread-and-composer.md](../../../../../docs/frontend-design/thread-and-composer.md) | 修改 | ②③ | 8 | 0 |
| [frontend-design/thread-and-composer.zh.md](../../../../../docs/frontend-design/thread-and-composer.zh.md) | 修改 | ②③ | 8 | 0 |
| [team-collaboration/memory-and-context.md](../../../../../docs/team-collaboration/memory-and-context.md) | 修改 | ①② | 6 | 4 |
| [team-collaboration/memory-and-context.zh.md](../../../../../docs/team-collaboration/memory-and-context.zh.md) | 修改 | ①② | 6 | 4 |
| [team-collaboration/tools.md](../../../../../docs/team-collaboration/tools.md) | 修改 | ② | 11 | 2 |
| [team-collaboration/tools.zh.md](../../../../../docs/team-collaboration/tools.zh.md) | 修改 | ② | 11 | 2 |
