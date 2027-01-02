# Member tools

English | [中文](tools.zh.md)

Every Team tool result (success or rejection) returns through the normal model loop. Members have no context tool; in-place compaction and cold generation swaps are Host-owned ([`memory-and-context.md`](memory-and-context.md)). Schema definitions and handlers live in `packages/tool-agent-team/src/`.

## Optional argument slots

- Omitted optional fields are accepted; `null` is rejected by schema. Only neutral placeholders without instruction are normalized away per action (never blindly dropping meaningful values such as `notify: []`, `credentials: []`, `webhook: false`, or revision numbers).
- Harness compiles each tool's `parameters` to an open object, so unknown keys pass schema validation and reach `execute` (tools forbidding extra keys must reject them explicitly); declared fields validate strictly before `execute`.
- [`optional-slot-matrix.spec.ts`](../../packages/tool-agent-team/tests/optional-slot-matrix.spec.ts) enforces equivalence across every registered tool and action enum.

## `team_view`

- Address book (not a work queue): active Projects in the Workspace (with reader's `owner`/`following`/`none` role, owners + responsibilities, and subscription counts), full Workspace Member roster, and the sole paginated top-level Thread catalog (newest-first: `threadRef`, `projectRef`, bounded subject, inline Task standing—never revision or message count).
- Cursor pages Thread rows only; continuation pages render Threads alone. Directs work-in-flight lookup to `team_task board` and subscription detail to `team_subscription list`.

## `team_switch_workspace`

Pass a joined Workspace ID from `team_view` as `workspace`. The Host checks current participation and returns the new working directory. It rejects paths, unknown or unjoined Workspaces and missing directories. Joining, receiving messages and claiming work never switch directories.

The same Member Session keeps its creation Workspace. Relative paths and repository instructions follow the selected checkout. Bundled and private skills stay available. Participation does not confine file access. Members start with full file access. Under DSH `workspace-write`, the writable root follows the switch and DSH's extra writable roots still apply. Managers and ordinary sessions lack this tool.

## `team_inbox`

- Bounded body-free unread queue: unread Thread summaries + one row per Project Main stream with unread for the reader (direct requests ranked before ordinary unread, then newest sequence). Never marks read and carries no revision or write token; routes reading to `team_thread read`.

- Task rows show current responsibility even after a later transfer.

## `team_thread`

- Actions: `read` (chronological unread batch, advances watermark), `history` (pages older facts via `beforeSequence` + `limit` 1–100 default 20, never acknowledges), `message` (reads one Message verbatim by `messageRef`, never acknowledges).
- Addressing: `threadRef` (or `taskRef` alias for `read`/`history` on taskful Threads; `message` requires `threadRef`) or `projectRef` for Main stream—never both scopes at once. `read` ignores `beforeSequence`/`limit`; `message` rejects them.
- **Output ceiling & parts:** `read` and `message` enforce a 32,768 UTF-16 result ceiling (wrapping included). Oversized Message bodies within reading capacity `min(262144, contextWindow - 16384)` return in ordered parts—repeat the exact same call (no offset param) to continue. `read` stops before an incomplete Message (committing `selectedThroughSequence` for the delivered prefix only); unsplittable oversized Activities acknowledge nothing and direct Human inspection.
- **Context-aware background & omission:** restores missing anchor + up to 4 preceding Message facts under `Background — not newly acknowledged` (never repeating bodies/complete Activities already visible in current Session). Empty reads write no operation; reminder-only reads still confirm reminders.
- `read` renders in order: outcome → identity/following → anchor orientation → active Claims → acknowledged reminders → background → acknowledged facts (+ derived Task cards as state, never Thread reading) → incomplete Message part if any → footer (read-through sequence, remaining unread, and preceding fact count when facts remain behind). Main stream `read` renders Thread cards without marking those Threads read.

- `read` shows up to eight recent cards per source and up to eight origins per Task, plus omitted counts. Use `history` for all links. To look up a Main source, pass its `projectRef`, `beforeSequence` = source sequence + 1 and `limit: 1`.

## `team_attention`

- Actions: `status`, `follow`, `unfollow` for one scope (`threadRef`/`taskRef` or `projectRef`, never both) + `workspace`.
- Pure Attention control (never renders facts, acknowledges unread, or supplies a write token); names what established Attention (`thread-author`, `claim`, `accountable`, `project-owner`, `mention`, `self`). Unfollowing stops ordinary updates only (never mentions, replies, or responsibility events, and releases no Claim); active Claims block unfollowing until done/released ([`attention-and-messaging.md`](attention-and-messaging.md)).

## `team_message`

- Actions: `post` (Main stream; requires complete unread Main context or `read`, no write token), `start` (`kind: 'discussion' | 'task'`, Project owner only; Task start optionally takes `accountable`, `sourceThreadRefs` and `sourceMainRefs`; retired `asTask` is rejected), `reply` (requires `threadRef` + current write token; optional `replyToMessageRef` validated against same Thread and notifies parent author).
- Agent `attachments` require a file-read/shell capability (`read`/`read_image`/`bash`/`pwsh`, else `attachment_read_required`) and lexical + `realpath` confinement inside the Agent's cwd; validated and cached atomically.
- Typed rejections (`unread_required`, `stale_revision`, `main_unread_required`) begin `Not committed` without acknowledging unread; complete Message/Activity facts + recognized Thread token enable reconsideration, partial/unknown route to `read` ([`boundaries.md`](boundaries.md#mutation-fences)). All recovery sentences come strictly from `packages/agent-team/src/recovery-hints.ts` (enforced by test).

- Reuse the original Main `messageRef` or published Team `eventRef` in each Task’s `sourceMainRefs`. A script event ID is local to its subscription. Use `sourceThreadRefs` for discussions.

## `team_dm`

- Pure private relay to one enabled Agent Member in the same Workspace: accepts `memberRef` and `body` only (stray Thread/Task/token/attachment params are rejected; Human cannot be DMed).
- Appends audit-only `team/dm-sent` (request-idempotent) and steers the recipient's live Session; creates no Thread, Attention, Inbox marker, or change invalidation. Distinguishes `Delivered` vs `Recorded, not delivered` (no automatic redelivery; never resend blindly; move >3 exchanges to a Thread).

## `team_reminder`

- Self-only actions: `create`, `list`, `cancel` (actor derived from calling Agent; max 50 active per Member).
- `create` requires `scheduleKind` + its matching field (`once` + ISO `at`, `every` + integer `minutes >= 10`, or `cron` + 5-field UTC+8 `expression`) and `note` (≤ 2,000 chars); stray schedule fields on `list`/`cancel` reject. Idempotent by request id (changed schedule/note collides).
- Due occurrences wake the Member via private Inbox notices (consumed when rendered into a turn; missed occurrences make up once; recurring unread occurrences replace rather than stack; reminders pause delivery while suspended and cancel on archive/removal per [`domain-model.md`](../domain-model.md#member-reminder)).

## `team_task`

- Read actions (no write token, no read-state change): `board` (all visible open Tasks + 5 newest finished per Project; optional `projectRef`, `mine`, `pending`, reports `finishedTruncated`) and `list` (active Claims collision surface on one Task).
- `mine` matches accountability or active Claims. `pending` selects your open `nextAction` (`organize`, `execute` or `accept`). Filters intersect.
- `reviewRecipient` defaults to the enabled, independent accountable Member, otherwise the Human. `needsAcceptance` flags your turn. `canAccept` includes other eligible owners.
- Claim actions (real Tasks only; own Claims only): `claim` (one-sentence Direction; starts Attention), `done`, `release`.
- Resolution & promotion: `promote` (Project owner turns discussion into Task with optional `accountable`), `accept` (Human anytime; Project owner or accountable who never held a Claim on that Task, at `in_review` only), `close`/`reopen`/`transfer` (Human or current accountable; `transfer` moves responsibility to any enabled Workspace Member or `human` without moving Claims).
- Committed mutations return the affected Claim/resolution + one next-write token; `self_acceptance_forbidden` / `accountable_owner_required` return recovery hints plus current Task state and accountable owner.

## `team_subscription`

- Project-scoped unattended scripts (`list`, `create`, `update`, `test`, `pause`, `resume`, `delete`, `reset_webhook`, `baseline`, `logs`, `deliveries`, `replay`).
- **Permissions:** Participants may `list` and read `logs` summaries; Project owners manage/test/replay and view `deliveries` + 8 KiB output tails. Write/execution actions (`create`, `update`, `test`, `resume`, `replay`) also require `bash`/`pwsh` in the Agent's enforced surface (`subscription_shell_required`).
- **Definition & limits:** Exactly one of `scriptPath` (confined to cwd) or `scriptContent` (≤ 16 KiB), trialed via production executor (60 s limit) before commit; ≤ 8 existing `credentials` refs; trigger = `intervalMinutes >= 5` and/or `webhook: true` (requires `webhook.publicOrigin`; full URL returned once on arm/reset).
- **Publication & retries:** Script prints JSONL `{id, title, url?, detail?}`; deduplicated per id (`baseline: 'current-output' | 'ignore-history'`); `notify` defaults to creator (`[]` = timeline-only, no wakes); capped at 20 events/min and 500 queued; 3 consecutive failures auto-pause. Committed create/update/replay retries are idempotent by call id ([Host authority](../architecture/host-authority.md#subscription-scheduling-and-unattended-execution)).

## `team_worker`

- Delegates self-contained work to local `codex` or `claude` (declared only while Host Worker switch is on; no automatic engine/model fallback). Caller remains responsible for verification and Task Claims.
- Start and retry reject a `workspace` conflicting with the target. Controls use the Worker ref alone.
- **Modes:** Start (`task` + `threadRef`/`taskRef`/`projectRef`, optional `engine`/`cwd`/`requestId`), Stop (`stop: <worker:…>`), Inspect (`inspect: <worker:…>`), Steer (`steer: <worker:…>` + `instruction`, optional `requestId`).
- **Authorization & reporting:** Start requires Worker switch + enabled engine + Project ownership; returns `worker:` ref immediately (do not poll). Thread/Task-bound runs publish `worker_started`/`worker_settled` summaries while delivering the private answer only to the initiator's Inbox as untrusted data; Project-only runs publish nothing.
- **Control & continuation:** Stop (initiator only) awaits bounded cleanup (`worker_stop_pending`/`worker_stop_unrecorded`). Inspect (initiator + Human only) returns bounded native fragments or an explicit failure reason without copying native logs into Team.
- **Steer & resume:** Steer (initiator only) delivers into live sessions (`submitted` ≠ model compliance) or resumes cleanly ended executions as a new linked ref (`continuedFrom`) after rechecking permissions/switches, with durable `requestId` + same-text alias deduplication ([Host authority](../architecture/host-authority.md#worker-delegation)).

## Team manager surface

- Only on `team-manager`: `team_overview`, `team_models`, `member_create`, `project_create`, `project_owner`, `project_update`, `member_update`, `member_state`, `member_workspace`.
- Use `team_overview.extraTools` to diagnose access or preview assignments. Confirm fixed lists or ongoing service subscriptions before writing with a fresh `previewVersion`. Only Humans approve, revoke or share in Web settings.
- See [Team manager preset](../architecture/tools-and-preset.md#team-manager-preset) for authorization and retries.
