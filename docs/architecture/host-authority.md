# Host authority

English | [中文](host-authority.zh.md)

This page owns Host decisions and failure boundaries: durable commits, runtime effects, and derived projections. Read `packages/agent-team/src/` and tests first; use [`harness-navigation.md`](../harness-navigation.md) for upstream Harness contracts.

Team is one collaboration domain per DSH home. Its append-only SQLite ledger (`ledger.ts`, `spec.ts`) is the sole authority for Team facts; Harness owns Workspace existence and Session storage ([storage reuse](workspace-session-storage.md)).

## Ledger authority and commits

### Rules versions and replay

- Mutations commit one durable operation through Host authority; projections, Inbox, tools, Remote responses, and UI derive strictly from committed operations (never parallel authority).
- Explicit reads alone commit read-state changes. Current Session visibility can satisfy [mutation fences](../team-collaboration/boundaries.md#mutation-fences) and guide [context-aware presentation](../team-collaboration/tools.md#team_thread) (`selectedThroughSequence`), but replay never depends on a Session.
- Replay re-derives every record's expected Inbox delta exactly. Validation rules evolve via ascending `team/rules-version-adopted` markers (currently version 13 in `ledger.ts`/`spec.ts`). Each segment validates under its preceding marker without rewriting old records. Builds refuse ledgers adopted above their version.

- Version 13 scopes Member tool assignments by profile and grant configuration ID. When converting a shared tool to individual assignments, the Host first records the retained Members and a fresh approval ID in the ledger. Assignments take effect only when the profile settings accept that ID.
- Version 12 preserves the status derived from remaining Claims when a departing Member also returns responsibility. At adoption, the Host recomputes open `in_progress` Tasks from their Claims once, so an earlier departure cannot hide work awaiting organization or review.
- Replay checks that every Task source predates the Task, belongs to its Project and has the required kind. The Host rebuilds the reverse index from Task starts. Updates invalidate the affected views without appending facts or advancing revisions on source Threads.

### Inbox deltas and reply references

- Optional `mainMarkers`, `mainAttention` (Member × Project, outside Thread indexes), and Attention `source` fields omit unchanged storage bytes so older segments replay byte-identically; missing legacy `source` values are derived on load before strict validation.
- Every unread fact (mention, linked reply, ordinary followed Thread/Main update) interrupts immediately via the same wake path; process-local `covered` signatures suppress redundant delivery attempts, and queued unread notices replace rather than stack.
- `replyToMessageRef` is validated against the same Thread/Main stream before commit, adds the parent's author as a direct recipient, and derives the quoted `replyTo` snippet at read time (never duplicated in storage).

## Lifecycle and notifications

- Authorizations, idempotency, revision checks, and bounded coalesced notifications stay on Host ([notice budget](../team-collaboration/attention-and-messaging.md)). Notifications are hints, not a second authority or exactly-once guarantee.
- Committed Session transitions (`renewed`/`recycled`/legacy `rolled-over`) record desired binding; retiring the old generation and activating the successor are convergent Host effects finished on startup or `recoverMember`.
- Every non-enabled Member state (`suspended`, `archived`, `inactive`) has one idempotent desired external effect set ([Member Lifecycle](../domain-model.md#member-lifecycle)) re-derived after commit and at startup. Startup never activates non-enabled Members, logs failed effects for next boot, and serializes lifecycle operations per Member (independent across Members and manager; 100 ms drain grace on manager teardown).
- Task reminders (`team/reminder-raised`, event-evaluated) and Member reminders (`member-reminders.ts`, timer + event driven) write private Inbox markers; consumption names the marker sequence so stale notices cannot consume newer occurrences, and failed consumption writes drop coverage for bounded retry.
- Task and Member reminder evaluations coalesce requests independently. After an evaluation fails, a later trigger can start it again.
- Delivery effects (commit listeners, Client invalidation, wakes) run post-commit in error-logged boundaries; commits touching ≥ 8 identities defer wakes into ordered per-Member queues. Failed wakes clear notice coverage so the next commit retries without another append; DMs return explicit recorded-but-not-delivered errors.

## Which operations wake a Member, and how recovery is chosen

| Cause | Trigger |
| --- | --- |
| `commit` | Committed operation touching the Member (mention, DM, Task/Claim activity, promotion, acceptance) |
| `transition` | Recorded Session transition whose retire/activate effects complete out of order (Inbox sequenced after carried input) |
| `activation` | Fresh activation (carries previous Session id when input was carried forward) |
| `running` | Member's `agent/status` transitioning to `running` (once per transition) |

`recoverMember` executes the first matching repair in order (never resets a context generation):

| Condition | Action |
| --- | --- |
| Missing handle or live Session id ≠ recorded binding, with a recorded transition | Finish the recorded transition |
| Durable state ≠ `enabled` with surviving live handle | Finish that state's disposal effects |
| Live handle lost preset composition | Reactivate in place |
| No live handle | Reactivate |
| Otherwise (alive, composed, bound; including error-state Members) | Steer a resume prompt |

`diagnostic` on Member status is live-derived (never persisted) and re-derived on Host restart only after the next wake.

## Projections and the change stream

- `session-event-cursor.ts` tracks Member clock baselines over append-only events; `contextContinuity` supports incremental live folding and full stored-log inspection.
- `changes({ scope? })` (`index.ts`) is a scoped streaming Remote (workspace/project/thread/presence; omitted scope observes shared projections only). Thread reads and DMs do not advance shared versions; private reminders invalidate their Task Thread scope for Human Inbox refresh.
- Client `TeamChangeStream` shares one logical stream per scope over Harness `ctx.remote.$stream()` (`/api/remote.mux`). Every new/reconnect baseline triggers a fresh Host read (even if version is unchanged/lower), coalescing concurrent reads with a trailing reread and no long-poll fallback.
- Projections stay bounded by purpose: `view` walks facts up to limit; `includeCatalog` adds full address-book scope; `includeWorkspaceDirectory` supplies Member workspace directory; replay-derived per-Task Claim indexes prevent full-ledger scans.

## Session persistence and replay

- The bundle targets DSH `0.4.0-rc.1` Session persistence (Harness owns v0–V4 JSONL format migration). Team retains only narrow in-place normalization for legacy pre-receipt `team/thread-read` snapshots; never add custom Team Session migration or fallback storage paths.

## Attention and Inbox authority

- Thread Attention is private Member × Thread state; Host is the sole Inbox authority. `inbox` ranks the whole unread queue (reporting whole-queue totals) while materializing previews only for returned rows; `threadObservations` returns bounded observations with the complete current follower set.

## Sessions, policy, and context pressure

- Team-managed Sessions use isolated Team presets and `danger-full-access`; untitled Member Sessions adopt their handle (explicit titles win).
- Member context is Host-owned with no model tool: `member-compaction-engine.ts` delegates in-place compaction to Harness `BasicCompactionEngine`, while `team-context-management.ts` swaps cold Sessions at wake boundaries (`team/member-session-recycled`). Thresholds live in [`memory-and-context.md`](../team-collaboration/memory-and-context.md).
- Swapping Members report unavailable with a `rollover` diagnostic until activation completes.
- Terminal recovery classifies `agent/error` by structured Harness error code first (`RATE_LIMIT`, `TRANSPORT`/`TIMEOUT`, 429/503 → auto-retry up to consecutive limit; quota/auth/context/request → manual); codeless errors fall back to narrow signatures. Discarded pre-turn Team notices raise a process-local `agent/inbox/discarded` runtime diagnostic.

### Generation swaps and input replay

Owned by `team-context-management.ts`, `wake-recycle.ts`, `context-projection.ts`, `context-codec.ts`, and `context-source.ts`:

1. Wait for true idle and recheck owned-jobs / ordinary-input guards (queued ordinary input defers swap).
2. Inside `agent.runMaintenance`, commit idempotent `team/member-session-recycled` recording `inputFromSeq` (retired log offset).
3. Retire old generation (pre-step fence, dispose, archive—never delete) and activate successor (lineage lives in ledger, no `parentSession` header).
4. Fold retired log from `inputFromSeq`, deduplicate by Message id against successor log/queues, deliver remaining input by followup (regenerating `agent-instructions`), and rederive Inbox.

Crash recovery is strictly log-derived (never process memory). Unreadable retired logs fail open for three bounded classes — corrupt logs (repaired tail), a missing artifact (deleted or moved away), or `SessionFormatUnsupportedError` — while IO/unknown errors fail closed.

The `maxEvents` size ceiling outranks cache warmth (recycling regardless of idle gap because resident memory grows with the log itself), and `recycleMember` commits the same transition on operator demand under the master switch and runtime guards.

## Private memory, archival, and identity effects

- Dynamic Member identity/ownership/memory injection is derived from Host facts ([`memory-and-context.md`](../team-collaboration/memory-and-context.md#member-context-injection)); `workspaceRulesForAgent` reads Team-owned Workspace rules files without storing them in the ledger.
- Private directories under `$DSH_HOME/agent-team/members/` (`private-assets.ts`) are provisioned on activation; startup never prunes unknown directories. Removal and legacy colon-dir migration refuse paths outside the running process's own `$DSH_HOME`.
- Archival (`archiveMember`, `archiveProject`) hides entities from all active projections, ref resolution, and ref-addressed reads (returning explicit archived errors), releases active Claims with `claims_released` Activities, clears Attention/markers, and retains durable ledger facts (plus Member private memory/logs). No restore entry point exists yet; partial `updateProject` edits merge inside the ledger's serialized section.

## Member capabilities and skills

### Durable intent and turn-boundary effects

- Member `capabilities` (`tools.allow`, `skills.allow`) are stored verbatim for forward replay compatibility; divergence surfaces as non-persisted `capabilityWarnings` and `capabilityState` (`applied` | `pending`). Edits are partial (`null` clears; omitted preserves).
- Activation enforces `mount → restrict → validate` (`member-tool-policy.ts`) plus a member-scoped `NativeToolRegistry` view filtering own-scope registrations (with a `shouldDeclareTool` seam). Legacy `extraToolGrants` and scoped `extraToolGrantPool` freeze at `turn/start`; scoped grants cannot reopen narrowed baselines or reserved controls.
- Host-side tool guards enforce capability boundaries directly: `team_subscription` writes require `bash`/`pwsh`; `team_message` Agent `attachments` require a file-read/shell capability and lexical + `realpath` confinement to the Agent's cwd.
- Live edits swap at turn boundaries inside per-Member lifecycle queues (`wait-turn` / `wait-external` logs); shutdown releases waits without mutating retired contexts. Failed live applies never widen permissions (failed grant policies tighten to the no-grant baseline, or refuse pre-step).
- Remote `updateMember` reports `effect` (`applied`, `already-applied`, `deferred:*`) and rejects failures with `model-apply`/`capability-apply` diagnostics; manager `member_update` returns `failed:*` effects alongside the committed receipt so models do not duplicate retries. Lifecycle replays converge to the row's current durable state.

### Model route persistence

- Members run an explicit model route (never cleared back to Host default; legacy rows without `model` wake on Host default).
- Composer switches persist via `team/member-updated` only when a Member Session's `request/header` proves the switch passed compaction guards—skipping no-op routes, refused switches, and superseded headers. Reasoning tier stays Session-log-local.

### Isolated skill catalogs

- `member-skills.ts` mounts an isolated skill registry per Team preset backed only by Team's per-Agent router (Host global skills never leak into Team; ordinary Sessions stay on Host's registry).
- Member root order: read-only `packages/agent-team/core-skills/` first, then writable `$DSH_HOME/agent-team/members/<member-dir>/skills/`. Manager root order: read-only `packages/agent-team/manager-skills/` first, then writable `$DSH_HOME/agent-team/manager/skills/`. Roots never cross over; `skills.allow` filters visibility at turn boundaries.

## Host service surface (`ctx.agentTeam`)

- **Remote methods (`@Remote` in `index.ts`):** typed via generated Typert artifacts—the only Human/Client control contract (no CLI/`bin`; webhook ingress is external event delivery only).
- **Host-only service methods:** in-process helpers (`memberForAgent`, `status`, lifecycle internals) with no external compatibility promise. Preset rows must resolve `ctx.agentTeam` dynamically at execution time, never statically at declaration time.

## Subscription scheduling and unattended execution

`SubscriptionScheduler` (`subscription-runtime.ts`, `subscriptions.ts`) caps concurrency at 4 global script runs (no concurrent runs per subscription), merges per-subscription timers, caps publication at 20 events/min/subscription, and re-reads ledger terminal state at admission.

### Private history and cleanup

`subscription-store.ts` owns the private `agent_team_subscriptions` domain (not ledger facts): `checkpoint`, newest 50 `runs` (8 KiB stream tails), up to 10 spent `deliveries` (7-day TTL), `replays`, and pending `admissions`. Deletion and Project archival clear all private rows under a shared write lock (boot converges interrupted cleanup). Any Project reader sees run summaries; only Human and Project owners see output tails and failure text.

### Success, failures, and publication limits

- Success linearizes at durable output acceptance (exit 0 with 0 events counts as success) via locked read-modify-write checkpoints pinned to the current revision.
- Unpublished-event ceiling is 500: at ceiling → skip without failure; single batch > 500 → permanent refusal; interval overflow → fail; webhook overflow → hold admission until room opens.
- Interval/webhook failures increment consecutive streak (trials do not); 3 consecutive failures trigger Host automatic pause + Main stream owner notice. Resume clears streak only after trial + commit.

### Replay receipts and committed retries

- `replay` runs current or received definition through normal admission/limits (success clears streak; failure adds none). `replays` durably records `requestId` + `running` before execution; collisions reject, and retrying a `running` intent never auto-reruns (returns ledger acceptance if found, else reports missing answer).
- Committed create/update retries check current authorization, then resolve against stored source/options before reading files, checking origins, or executing scripts (unverifiable legacy path retries reject with the committed `subscriptionRef`).

### Webhook ingress and durable admission

- `webhook-ingress.ts` mounts an isolated `WebServer` (`isolate: { webServer: true }`) on `127.0.0.1:${DSH_TEAM_WEBHOOK_PORT ?? 3081}`, matching only `POST /team/hooks/<token>` via constant-time hash lookup.
- Strict request bounds (no silent truncation): `202` durable admission, `404` unknown/deleted/archived, `409` paused, `429` queue ≥ 10, `413` body > 256 KiB, `431` forwarded header > 1 KiB, `415` non-identity encoding, `400` non-UTF-8, `405` non-POST, `5xx` storage fault.
- Forwards only `content-type`, `user-agent`, and `x-*-{event,delivery,signature*,timestamp}` on stdin `{headers, body}` with `DSH_TEAM_TRIGGER=webhook` and stable `DSH_TEAM_DELIVERY_ID`. Retries at 1 / 5 / 30 min; 4th failure moves to replayable `deliveries`. Token reset rotates hash + `generation` without bumping revision.

### Script execution boundary

- Runs through `ctx.shell` with `workspace-write` rooted at the Project's Workspace (60 s timeout, 65,536 B UTF-8 JSONL stdout via `stdoutMaxBytes=1` spill read, no escalation). Shell family is probed once and cached; missing sandbox refuses execution. Only `DSH_TEAM_*` vars and resolved `ctx.credentials` enter the scrubbed environment.

### One Host per DSH home

- Run at most one Host per `$DSH_HOME` (no cross-process scheduler/SQLite lock). Concurrent profiles must use separate homes.

## Worker delegation

`WorkerRegistry` (`worker-service.ts`) and `TeamWorkerProvider` (`worker-runtime.ts`) bridge Host authorization/ledger records with one Host-scoped `@deepseek-ai/dsh-subagent` mount. Authorization checks ledger target agreement, active Project ownership, and enabled Host Worker + engine switches before starting any native process; `requestId` deduplicates retries and rejects parameter collisions.

### Engine policy and exposure

- Opens one `@botiverse/oar` session per delegation (loaded on demand) using operator engine settings (`danger-full-access` default; Codex sandbox passed transiently via `OAR_CODEX_SANDBOX` around handshake).
- The Host Worker switch dynamically controls `team_worker` declaration and the `team:project-owner` Worker paragraph at turn boundaries while leaving in-flight runs intact.
- Bound runs (`taskRef`/`threadRef`) record `team/worker-started` + `team/worker-settled` (public summary facts; private answer delivered only to initiating Member Inbox as untrusted data); unbound runs (`projectRef`) omit public Thread facts while retaining durable execution records.
- `threadWorkerStates` derives state from execution records; previous-Host `running` records read as `unconfirmed` without auto-retry.
- `WorkerRegistry.stop` (shared by `team_worker stop` and `stopWorker`, authorized by initiator or Human) awaits bounded 10 s native cleanup; unconfirmed cleanup records `failed`, never `stopped`. Bundle unload refuses new starts, waits up to 5 s for openings/steers and 11 s for endings, then seals unfinished runs as `unconfirmed`.

### Reading one run's diagnostic

- Providers capture native session anchors (newest 128 turns, submitted input UUIDs, absolute `.jsonl` path) before teardown as non-enumerable result metadata; capture failures never alter run outcome.
- `readWorkerHistory` (`worker-inspection.ts`) validates absolute path containment (`sessions`/`projects`), file identity before/after read, session header match, 8 MiB read budget, credential-shape redaction, and turn-span scoping (isolating continuations from predecessor/successor turns). Detailed diagnostics reach only the initiating Member and Human.

### Steering a Worker and continuing its native session

- Live `steer` delivers via OAR `Session.deliver(..., { when: 'now' })` while holding an atomic closing fence so accepted inputs are never dropped on idle transition; receipt reports `submitted`, never model compliance.
- Cleanly ended executions (including clean failures) resume via `SessionOptions.resume` as a new linked execution (`continuedFrom`), minting a fresh `SubagentRun.id` and rechecking all current switches/ownership/Member state; ledger enforces at most one running execution per native conversation and one direct successor per execution.
- Steer admissions and outcomes are private ledger operations (idempotent by `requestId`, same-text alias deduplication, no Thread revision bump); unconfirmed admissions read as `worker_steer_unconfirmed` and never auto-retry.

## Composer attachments (cache, not archive)

- Stored in bounded cache `$DSH_HOME/agent-team/attachments/v1/<attachmentId>/` (10 MB cap, sanitized names, idempotent by `requestId`); Messages store metadata plus `[attachment] <path>` lines stripped by Client display.
- GC runs at startup and every 24 h: removes referenced entries > 72 h and orphaned/corrupt entries > 24 h (checking ledger references under exclusive entry access; ignores symlinks/foreign names). Agent-sent file paths validate atomically and copy into immutable cache entries cleaned up on commit failure.

## Human profile and version footnote

### Profile authority and migration

- Human display name and avatar ref live in the Host row Config namespace `contexera-agent-team-host` (avatar bytes in `$DSH_HOME/agent-team/human/v1/`).
- Agent Member avatars are presentation-only (never stored in the ledger or model context) under `$DSH_HOME/agent-team/member-avatars/v1/<memberUuid>/`, served by `listMemberAvatars` and `get/put/removeMemberAvatar` with per-Member write serialization, symlink containment, archived-Member write refusal, and cleanup on permanent Member removal.
- `host-row-settings.ts` migrates pre-rename `wowyuarm-agent-team-host` operational fields (and legacy `agent-team-human` name/avatar) on boot when unset in the current user layer, skipping `!!js` values, colliding handles, and unreadable avatars. Non-Host legacy row ids are skipped.

### Settings reads and writes

- Eight typed Remotes serve Team settings: `probeMcpServer`, `humanProfile`, `put/get/removeHumanAvatar`, `toolCatalog` (independent discovery over Host-global + live Member scopes), and `extraToolGrants`/`mutateExtraToolGrants` (fenced Host writes + rules-version-13 `team/member-extra-tool-grants-staged` two-phase conversion).
- Query `team_overview.extraTools` for sources and blockers. Follow the cursor with the same filters. Confirm a fixed selection (`grantRefs` or `previewRef`) or explicitly confirm `previewSubscription` before using `member_create` or `member_update` with the current `previewVersion`. Refresh stale previews. Manager cannot execute the assigned tools.
- A subscription follows future first approvals, including writes. Reapproved tools require a new direct grant or reconfirmation. To exclude a tool, confirm conversion to a fixed list. Shared grants require a Human scope change in Web settings. Retire a service before reusing its name, then probe and confirm the new service. DSH does not expose a stable instance ID.
- Legacy `extraToolGrants` is still updated via revision-checked `set` (never `unset`, so `[]` stays explicit revocation); `extraToolGrantPool` mints a profile `configId` only on first pool write and never reuses approval IDs across revocations or retries.
- Revocation history (including legacy `#82` revocations) ensures only genuine first approvals of a verified active `serviceId` auto-follow onto Member `serviceSubscriptions`; re-approvals, shared conversions, and post-hoc attribution require `confirmedRevision`. Explicit `retire-service` prevents rebuilt same-name MCP servers from inheriting old subscriptions.

### Installed version and update checks

- Version footnote reads the installed bundle manifest (`installed-manifest.ts`) and checks npm `latest` in the background at most every 12 h (`human-update-check.ts`; `DSH_AGENT_TEAM_UPDATE_CHECK=0` disables new checks). `human` stays a permanent reserved alias for `@human` mentions across renames.

## Replay and Inbox sequencing

### Replay execution order

1. `replayLocked` re-reads live subscription state via `runTarget`.
2. Reject `requestId` collisions (different delivery/version) before execution; return unexpired settled answers; never auto-rerun `running` intents (repair from ledger acceptance if present).
3. Persist `running` intent before loading source or executing (`current` vs `received` definition); failed intent write aborts.
4. Under the subscription write lock, write answer before tombstone (logging storage faults without hiding delivered output; ledger-accepted output still reports delivered if deletion raced).

### Inbox delivery order

1. `deliverInboxNotice` reads one durable unread snapshot (Thread, Main, reminders, Worker); empty snapshot drops coverage and exits.
2. Queued ordinary input forces followup (preventing steer leapfrog); unchanged `covered` set exits early; pending recovery notice stays in place.
3. Remove old Inbox notice, render replacement tracking only rendered reminder occurrences (consumed on claim, not enqueue), and record coverage strictly for rendered facts.
4. Increment attempt count before followup/steer; delivery failure drops coverage while keeping attempt count (rethrows invariant failures; never rolls back ledger commits).
