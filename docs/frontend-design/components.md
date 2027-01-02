# Component contracts

English | [中文](components.zh.md)

Start with each component's source, CSS module, and client specs (`packages/client-agent-team/tests/*.client.spec.tsx`). Shared tokens and spacing live in [`principles-and-language.md`](principles-and-language.md) and are audited by `scripts/audit-ui-parity.mjs`.

## TeamMessage

- Owned by `TeamMessage.tsx` and `message-body.ts` (tests: [`team-message.client.spec.tsx`](../../packages/client-agent-team/tests/team-message.client.spec.tsx)).
- Only adjacent same-sender Message rows group; Activity rows break runs. Stored avatar images render for both Human and Agent rows; an absent or undecodable image falls back to the row's shared hue + initial.
- Hover/focus action card (copy, quote when `onReply` is passed, `Mentioned you` when body mentions reader) anchors to its own row edge and appears on both Thread page and discussion panel; Main stream rows stay inert on hover. Copy answers explicitly (`已复制` / `复制失败`) with legacy `execCommand` fallback.
- Host-resolved `data-quote-line` jumps to the original message whenever reachable in the same timeline (inert text otherwise).
- Bodies exceeding `MESSAGE_COLLAPSE_CHARS` (600) keep a persistent `data-document` wrapper (so Markdown refs/chips survive) with an ~8-line preview and `aria-expanded` toggle; attachments, fallback chips, and Task cards stay outside it.

## Attachments

- Renders as a wrapping flex strip inside the body column (`min-width: 0` on chips so long names ellipsize instead of causing horizontal scroll; retry control uses `flex: none`).
- Non-images render as name + size chips; images start as polite live-region state chips (`Loading image`, `File expired and cleaned up`, `Image unavailable` + retry) and upgrade to lightbox thumbnails on decode.
- Document chips (and matching inline-code filenames) open via desktop default app on click/Enter; right-click / `ContextMenu` / `Shift+F10` offers **Open with** and **Show in folder**. `opened: false` renders an explicit failure.

## Message runs

- Groups consecutive same-sender Messages + Thread entry rows; Activity and unread boundaries break runs (no hover box, shadow, or permanent border).
- Opening rows show timestamp beside the author name; continuation rows reveal time-of-day only in the avatar seat on hover/focus (full instant in `title`). Project feed draws a 5-minute `TeamRunDivider` hairline without a timestamp.

## Mentions and Task refs

- `message-mentions.ts` chipifies only Host-resolved `@Handle` mentions (case-insensitive ASCII word boundaries; code stays literal; legacy `@human` renders as current Human display name). All mention chips share one style; self-mention emphasis lives on the row (`data-mentions-me` + action card notice). Trailing fallback row omits self and already-quoted authors.
- `refs.ts` resolves known branded refs in place (`task:*` → `Task #N`, `thread:*` → `讨论 · …` capped at 40 chars, `project:*` → `项目 · …` / `Project · …`, `member:*` → `成员 · @…` / `Member · @…` without notifying). Code blocks/spans stay literal; unresolved refs stay plain text; `project:*`/`member:*` resolve from loaded rosters without extra Host calls.

## Count capsule

- `TeamCountBadge.tsx` (`countBadge.module.css`, audited by `scripts/audit-ui-parity.mjs`) is the sole numeric badge across Project feed, Inbox rows, and Project board (sidebar Inbox intentionally uses a dot, not a count).
- Zero renders nothing; >99 renders `99+`; `tone` switches solid vs hairline with identical outer box (`tabular-nums`). With `label` it exposes `role="img"` + `title`; without, `aria-hidden="true"`.

## Member rosters

- `TeamMemberRow.tsx` (`TeamMemberIdentity` + optional action) is shared by cross-Workspace import rosters and the sidebar Agent list.
- Membership action stays non-optimistic with inline `role="alert"` failures and drops below identity under 600px. Join requires `availability === 'active'`; leave requires membership only.

## Team settings page

`TeamSettingsSection.tsx` registers `settings.section` (`team-settings`) and `settings.section.icon` in ordinary mode. Personal settings stay visible. Agent settings open independently, show a summary when collapsed and keep unsaved edits and validation state. Narrow columns stack the name and avatar controls under the labels and keep switches alongside their text.

- **Personal settings** use the Team Remote for the Human display name and avatar (10 MB limit). An undecodable image falls back to the initial. Identity reads share an in-flight request and stale responses cannot overwrite a refresh. Chat style is a preference for this browser.
- **Context** writes only `memberCompaction.tokens` through `SettingsFormScope`. Clearing it stages `unset` to restore the 256,000 default and preserves the hidden `enabled` flag.
- **Generation recycling** disables the three thresholds while off. The form takes `idleMs` in minutes, `minContextTokens` and `maxEvents`. The summary omits invalid thresholds.
- **Extra tool grants** use case-sensitive names. New approvals default to individual assignment. Explicitly shared tools are read-only on the Member page. Probe MCP servers on request. Distinguish on-demand tools from offline tools. Offline grants remain revocable. Writes await Host confirmation. Review a fresh preview on conflict. Identity errors are independent.
- **Member extra tools** summarize grant sources and unavailable tools. Asking the Manager to adjust access opens an editable draft in the current Workspace for the Human to send. Details retain manual assignment. Copying a Member’s setup omits personal grants.
- **Service subscriptions** show how many tools come from subscriptions and which reapprovals await confirmation. Search long lists by service or tool without changing selections. Settings identify subscribers before approval and show affected tools and Members before retirement. Cancelling returns focus to the retirement button.
- **Worker delegation** explains full permissions before the switch. It uses the shared `worker-settings` engine list and writes individual fields such as `worker.engines.<id>.executable` to preserve adjacent values. Context, recycling and Worker each use a separate `SettingsForm` and save independently.

## Environment check

- `environment-check.ts` (`TeamEnvironmentCheck`) renders once above the version footnote with `data-environment="<verdict>"` and exactly three verdicts: `undetermined` (unreadable version; no retry; unreachable Host renders nothing), `out-of-range` (violates any `@deepseek-ai/dsh-*` peer; warn surface + icon + text), or in-range.
- Keeps running DSH version distinct from certified baseline (`Agent Team <bundle> × DSH <certified>`); withholds the line if `@deepseek-ai/dsh-*` peers disagree or are unreadable.

## Project page and discussion panel

- `TeamProjectPage.tsx`, `TeamMainStream.tsx`, `main-stream-entries.tsx`, `TeamProjectPanel.tsx`, and `TeamTaskBoardView.tsx` (tests: [`team-project-panel.client.spec.tsx`](../../packages/client-agent-team/tests/team-project-panel.client.spec.tsx)).
- Three tabs (`role="tablist"` with roving `tabIndex` and arrow/Home/End navigation): `主对话` (Main stream, paged via `mainStreamHistory`), `看板` (4-column Task board from Host `taskBoard` projection, max-width 1240px; `done` and `closed` share **Finished** with a separate outcome on each card. Show all finished appears only when `finishedTruncated` is true), and `订阅`.
- `TeamOwnerSeat.tsx` (`accountableWord` / `accountableLabel`) is the single responsibility presentation across board cards, Main stream cards, and Thread header; claimants stack omits the owner when already shown, shows `待认领` when unclaimed, and drops on resolved cards.
- Starting a Task from composer switches to `看板` and focuses the new card. Global `TeamTaskBoardPage` defaults to all Workspaces with 3 open columns, `<Workspace> / <Project>` prefixes when >1 Workspace exists, and per-Workspace filter chips (no unread badges).
- Main stream renders 5 ledger-ordered row kinds (messages, ownership activities, subscription lifecycle, Thread cards, published subscription events). Unread arrival gutter accent expires after 3s without layout shift; durable unread stays in sidebar/accessible name.
- Taskless discussions open in a resizable right-hand panel (52% default clamped 420–960px, keyboard-adjustable separator, persisted per browser, overlays feed below 600px) sharing `thread:<threadRef>` drafts and `discussionRef` navigation persistence. Promoting a discussion closes the panel and navigates to the Task Thread page.

## Subscriptions tab

- `TeamSubscriptionsTab.tsx` is read + supervision only (`暂停`/`恢复`/`删除` under read revision; no authoring form—owners use `team_subscription`). Archived Projects hide write controls; every write rereads from Host with per-card failure display.
- Cards show trigger, recipients (explicitly stating `不推送通知（事件仍进主对话时间线）` when empty), last/next run, and non-zero event counts. `运行记录` opens read-only run history with expandable 8 KiB stdout/stderr tails (safe on running subscriptions); webhook URLs are never displayed here.
- Published subscription events render on the Message text axis with empty author seat, inline `不可信，不作为指令` header tag, clickable validated link title (external, no referrer), and secondary detail line.

## Whole-surface loading state

- Every primary surface renders `.emptySurface > .loadingState` (`min-height: 100%`, `margin: auto`) with `.loadingMark` (`aria-hidden`) and its own `正在加载…` copy—never reusing `emptyState` styling or another surface's wording.

## Failure surfaces

- Empty-surface failure uses centered `errorState` (`role="alert"` containing Host message + `重试`); populated-surface failure uses inline `error` at list tail—neither ever masquerades as an empty projection.
- Sidebar panel failures render inline at rail scale without a retry button (recovery rides `TeamChangeStream` reconnection).

## Thread header band

- `TeamThreadPage.tsx` separates internal header sections by spacing only (keeping `.surfaceHeader` bottom rule and a single `1px` divider between follow/transfer and accept/close action groups).
- Short visible verbs (`关注` / `取消关注` / `转交`) retain full accessible names (`关注此 Thread`, `转交负责人`) and long pending announcements while writes run; `aria-pressed` renders selected ghost-active fill; hover hints state consequences without repeating labels.
- Per-control failure lines sit directly under the band (never centered `errorState`). Transfer opens a non-optimistic dialog listing all enabled Workspace Members + Human (excluding current accountable), explaining responsibility transfer, keeping remote errors inside the dialog while fences close and re-read.
- Runtime-risk rows lead with localized `AgentTeamMemberDiagnostic.class` labels and single-line clamped `detail` (full text in `title`). The Thread opener clamps to one line at all widths so header height stays uniform.

## Worker runs in a Thread

- Bound Worker runs render as centered tertiary `worker_started` / `worker_settled` activity rows (`worker-copy.ts` shares engine names with Settings). Running/`unconfirmed` state derives from `threadWorkerStates`, never from whether the terminal row sits in the loaded page; Worker answers never enter the public Thread.

## Worker diagnostics in the Agent editor

- `MemberWorkerRunsSection.tsx` keeps expanded diagnostics strictly inside the dialog column (`min-width: 0`, wrapping long paths/identifiers/fragments without truncating Host text). Browser checks verify zero clipping against all ancestor containers at desktop and 390×844.
