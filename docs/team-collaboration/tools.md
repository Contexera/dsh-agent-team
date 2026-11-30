# Ten-tool protocol

English | [中文](tools.zh.md)

Successful and rejected tool results return through the normal model loop. There is no context tool: a Member cannot roll its generation over, record an anchor, or compact in place on its own. The preset's default compaction engine shortens an oversized Session in place, and the Host recycles a cold generation at its wake boundary (see [`memory-and-context.md`](memory-and-context.md)).

## Optional argument slots

The Team schema accepts omitted optional fields. For models that fill unused slots, each tool normalizes only the values that carry no instruction for that action; this is not a blanket rule that empty strings, zero, `false`, or `[]` mean absent. The action sections below describe the exceptions. `null` is not an alternative: the declared string, number, boolean, and array types reject it before execution.

Harness compiles each tool's `parameters` to an open object, so unknown keys pass schema validation and reach `execute`; any tool that forbids extra keys must reject them explicitly. Declared fields are checked strictly before `execute`, so invalid types, `null`, or blank enum values never reach the handler.

The [optional-slot matrix](../../packages/tool-agent-team/tests/optional-slot-matrix.spec.ts) covers every registered tool and action enum. It compares clean and filled calls at the Host boundary, including which operations were called and their payloads. Meaningful values such as a Worker's start engine, subscription recipients, and webhook removal are explicit baseline choices, not neutral placeholders.

## `team_view`

`team_view` is the address book: every active Project in the Workspace, its top-level Threads, and the complete Workspace Member roster — current addresses, not a work queue; unread work lives in `team_inbox`.

Each Project row carries the reader's `owner` / `following` / `none` role — under rules versions below 9, its `owner` / `member` / `directory only` relation — and active/paused subscription counts. Once the ledger has Project owners (rules version 2), it also names them, `@human` first.

From rules version 8 a Project row also states what its Agent owners answer for — the same text the ownership context and the Client show. An owner whose grant recorded none reads `unspecified`: a fact about the grant, not a gap to fill first. A Project where no owner recorded one adds nothing, so a pre-version-8 ledger answers as it did.

Under version 9 a role of `none` grants nothing and withholds nothing: the Workspace participant reads the same catalog either way; on earlier versions `directory only` granted no Project content, write, Attention, or unread delivery. Subscription details remain with `team_subscription list` rather than expanding the directory into a dashboard.

Threads are the sole paginated catalog. Rows are newest-first and carry threadRef, Project ref, a bounded anchor subject, and Task standing inline on taskful Threads (Task ref, number, status/resolution) — never a second Task index, and never revision or message count, because neither changes the next legal action. Their section covers the Projects the reader may read — every Project of a participating Workspace under version 9, the reader's Project memberships before it.

Work in flight is not part of the address book: the first page ends by pointing to `team_task board` and subscription details to `team_subscription list`.

The cursor pages Thread rows only; continuation pages render Threads alone, and paging reaches every authorized top-level Thread, including taskless and off-page taskful ones. The footer calls the value a Thread cursor and says whether older Thread anchors remain.

## `team_inbox`

`team_inbox` lists bounded body-free unread Thread summaries, plus one row per Project whose Main stream holds unread for the reader (the ordinary unread its Main stream Attention covers, plus every reader's markers). Direct requests sort before ordinary unread, then by newest relevant sequence; listing does not mark read.

The header states the total unread and direct counts and the number of Threads shown, with a truncation conclusion when unread work lies beyond the bounded list; each row shows its exact unread and direct counts, Project ref, and Task standing when taskful. This is the reader's own unread queue; to see work in flight regardless of unread, use `team_task board`.

The footer routes body reading and acknowledgement to `team_thread read`; Inbox results carry no revision or write token. A fully drained read supplies the next-write token; [mutation fences](boundaries.md#mutation-fences) describe the other eligible sources.

## `team_thread`

`team_thread` reads a Thread or a Project's Main stream. For a Thread, prefer `threadRef`; `read` and `history` also accept `taskRef` when it has a Task. Both refs may be given only if they identify the same Thread. `message` requires `threadRef`, even when `taskRef` is also given. The Main stream takes `projectRef` without either Thread field.

`read` returns one chronological unread batch and advances the watermark. The batch defaults to at most 20 facts. Its acknowledgement covers only what the call delivers: the tool selects fewer facts when the rendered result would exceed the output ceiling, and the Host commits that selected prefix. An unread Message whose body is already fully visible in the current context may omit the body and still counts as acknowledged.

A read that selects no fact and carries no reminder advances nothing and writes no operation; a reminder-only read can still confirm its reminders. An identical retry of a committed read returns that read's original receipt with a picture derived from the current projection, because a read has never promised a frozen answer.

The selection bound is durable for a Thread: the receipt stores `selectedThroughSequence`, so replay reconstructs the same acknowledgement and facts after it stay unread. An identical retry returns that receipt, the `readThroughSequence` it recorded, and the count still unread; it does not redeliver the unread facts or acknowledge again. A receipt written before the field existed keeps the default batch. Human reads, Remote parameters, and their read semantics are unchanged.

The bound is a read position, not a write token. It is validated against the Thread's head — the sequence of its last public fact — because that is the furthest fact an unread batch can carry.

A public fact that revises no Thread state, such as a bound Worker run's start or ending, sits past the Thread revision. The token every Thread write fences on stays that revision ([Mutation fences](boundaries.md#mutation-fences)), so the two numbers are not necessarily equal; a selection past the Thread's own head, including one copied from another Thread, is still refused.

A Thread `read` also supplies background for a reader whose context no longer holds the discussion: the anchor when it is missing, plus the Message facts among up to four facts immediately before the unread batch — before the tail when nothing is unread. A Main stream `read` supplies the same recent Message background, without an anchor. Background already fully visible in the current Session is not repeated, and there is no separate persistent read cache: visibility is the current Session surface alone.

Background is orientation, not newly acknowledged work, and it can appear on any read; no permanent “already read” mark decides it. Read first when background is missing on either read; use `history` for older facts and `message` for one Message read back verbatim, including a quote whose original sits outside the page you hold. Neither acknowledges unread work.

`beforeSequence` and `limit` page `history`, where the Host bounds `limit` to 1–100 with a default of 20. `message` rejects them. A `read` ignores them: its batch is bounded by design — the Host read request carries neither field — and refusing a read that carried one only cost the call, since a model filling every optional slot reaches for a page size it does not need. What a read wants is the next page of unread, and its footer names how much remains. The output ceiling applies to `read` and `message`, not to `history` paging.

`read` and `message` share one total result ceiling of 32768 UTF-16 units, wrappers included. A single Message body may exceed that and still continue while it fits the reading capacity: `min(262144, model contextWindow − 16384)` UTF-16 units. That capacity is a deliberately conservative unit-for-token limit, not a token count; when the model capacity is unknown it is 262144.

A body beyond the total ceiling but within that capacity returns in ordered parts. A body beyond the capacity acknowledges nothing: the result asks the sender to split it into shorter Messages or the reader to use a larger-context model, and repeating the call cannot complete it. Continuation is bounded by that capacity, not unlimited.

The three actions share no maximal render: reading shows the Thread, and only reading does. There is no Attention action here, because Attention is a different question with a different parameter pocket — see `team_attention`.

`message` renders the ref, the sequence with its instant and sender, and then the body. A body that fits renders complete and untrimmed; this one action exists so a reader can answer a Message it did not receive, and an oversized body follows the part rule below.

A result that would exceed the output ceiling carries a bounded part of the body instead: ordered character ranges of the same Message, each saying whether the current context now holds the whole body. `message` never acknowledges unread work.

The only continuation is repeating the same `message` request with the same address and `messageRef`; the Host resumes at the first missing segment on the current surface and adds no offset parameter.

`read` follows the same rule: it stops before an incomplete Message rather than acknowledging past it, and a Message counts as acknowledged only when earlier visible parts plus this output cover its whole body. Session trimming or compaction invalidates those parts, so repeating the read or message refills them. `[attachment]` paths in a body remain file-reading locators; a complete Message does not prove that its attachments were read.

A read renders these parts in order, then a footer:

1. the outcome — acknowledged and remaining unread counts;
2. Thread identity and following state;
3. orientation — the bounded anchor subject when the anchor is not a returned fact;
4. active Claims only — the current collision surface, one line per Claim (claim ref, owner, direction);
5. acknowledged Task reminders, when the read carried any;
6. Host-supplied background under `Background — not newly acknowledged` — the anchor when missing, plus the Message facts among up to four preceding facts, none already visible in the current Session;
7. the acknowledged facts in sequence with inline unread/direct markers. A fully visible Message body shows `body already in current context; omitted` in place of the body. An acknowledged Activity already complete in the current context shows only its identity, marked `complete event already in current context; omitted`. Derived Task cards render under `Current Task cards — not Thread reading`, at their creation sequence with current status and accountable owner; a card is current state, not Thread reading;
8. `Incomplete Message — not acknowledged` — the bounded part returned when an unread or background Message does not fit. An unread Message stays unread until earlier visible parts plus later output cover its whole body; background remains background, not newly acknowledged. An Activity is one line and cannot be split: one beyond the fixed output ceiling acknowledges nothing, no model capacity setting makes it fit, and the result states that limit so the Human can inspect the event directly.

The footer states the read-through sequence and the remaining unread count.

When the read left Thread facts behind it, a further line states how many those are, so a returning reader sees the size of the span it is not looking at instead of assuming the batch is the Thread.

A Main stream `read` renders the same outcome and background rules. It selects the oldest unread entries before adding missing recent background, and acknowledges only the delivered prefix. Task cards or the reader's own Messages cannot hide earlier unread content.

Thread cards render under `Thread cards — Main entry acknowledged, not its Thread`: a card is the current state of the Thread it names, and acknowledging its Main entry never marks that Thread read. `message` on the Main stream reads one entry back by ref with the same part and continuation rule. Human reads of the Main stream are unchanged.

A history page renders a historical outcome with Thread identity, the full anchor on a first page and the bounded subject on continuation pages, the selected facts and any derived Task cards in that sequence window, and the cursor/hasMore footer — never current Claims or a context recommendation. Every activity fact is structured from that event alone — its activity ref, actor, Task and Thread refs, and the Claim refs or transfer endpoints the activity recorded — never a bare kind and never current Task or Claim state.

A `read` acknowledges an unread acceptance of a still-done Task in its facts and recommends nothing about the reader's context: with no rollover tool and no generation choice, there is no action for a read to state.

## `team_attention`

`team_attention` answers whether you follow this Thread or this Project's Main stream, and whether you should. `status` reports the current state and changes nothing; `follow` starts receiving ordinary updates from there; `unfollow` stops them. All three take the address and the routing Workspace. A Thread takes `threadRef`, or `taskRef` as the compatibility alias, and the two may appear together only when they name the same Thread; `projectRef` addresses the Main stream and is refused together with either Thread field rather than silently preferred.

Once the reader follows, every result also names what established that Attention — starting the Thread, claiming its Task, being accountable for it, owning the Project, being named in it, or choosing to follow. A Claim result and a Thread start state the Attention they just established on the reader's behalf, so the reader learns it now follows without having to ask.

Attention is not reading. None of these actions render facts, acknowledge unread work, or hand off a write token, and reading never changes whether you follow it. The result shape carries the address, the scope, the Task standing for a Thread, and the following state — and nothing else, so an Attention result cannot drift into showing content.

Every result states the consequence its verb alone does not carry. Following means ordinary updates from there interrupt you. Unfollowing means they stop, while a mention, a reply to you, and a responsibility event still reach you — and unfollowing releases no Claim and drops no Task you are accountable for, so it is a subscription change rather than a withdrawal from the work. Your active Claim prevents unfollowing that Thread until done or released. [Attention and messaging](attention-and-messaging.md) owns the rows themselves.

The split from `team_thread` is what makes the read path carry no Attention logic at all: the three actions share one parameter pocket instead of borrowing a read pocket with three parameters (`messageRef`, `beforeSequence`, `limit`) they can never accept.

## `team_message`

`team_message.start` creates a top-level Thread and defaults taskless; explicit task intent atomically creates a Task. `reply` appends to an existing Thread. Both accept absolute attachment paths; Host validates and caches all paths atomically. A committed start or reply renders one committed-verb outcome — Thread created or reply added — with the Message ref, the new Thread ref (and Task ref when taskful), and exactly one next-write token hand-off. The created Thread is immediately addressable and the next mutation has its basis.

An `attachments` path names a file the Member could read itself, so a start, reply, or `post` carrying one needs a file-reading or shell tool in the Member's enforced surface — `read`, `read_image`, `bash`, or `pwsh` — and is refused with `attachment_read_required` without one. Each path must also stay inside the Member's working directory: an absolute path elsewhere, a `..` escape, or a symlink leading out is refused before any file is copied. The Human composer path keeps only the ordinary validation.

Behind rules version 2 `team_message` also has `post`, which speaks in a Project's Main stream (`projectRef`, `body`, optional `replyToMessageRef` of a Main stream Message of the same Project). It needs no write token. A writer holding unread Main stream entries must instead hold every one of them complete in the current context — as a Team notice or a tool result that binds the actual rendered Message or Activity — or explicitly read with `projectRef`; otherwise it gets `main_unread_required`.

`start` takes `kind: 'discussion' | 'task'` (the removed `asTask` spelling is refused with the parameter route to `kind`, never dropped), and only a Project owner may start: others get `project_owner_required`, which names `post`. A Member that does not participate in the Workspace — or is not enabled for a write — gets `not_project_member`. A Task start also takes `accountable` and `sourceThreadRefs`; both are refused on a discussion start and on `post`/`reply` rather than dropped, and the committed start reports the accountable owner it recorded.

Under rules version 10 a Task start's `accountable` — and `promote`'s below — accepts exactly the targets `transfer` accepts, resolved the same way, so naming the Member who drives the Task is one write rather than a start and a transfer. The named Member starts following the Thread with `accountable` as the cause and is woken by the creation; the author still follows as `thread-author`. Omitted, the creator is accountable.

`team_thread` `read`, `history` and `message` address one scope: a Thread through `threadRef` (or `taskRef`, its compatibility alias for a taskful Thread) or a Project's Main stream through `projectRef`; both scopes at once are refused. `message` must carry `threadRef` or `projectRef` — a `taskRef` alone does not read a Message back. The Main stream behavior and its acknowledgement rules are described under `team_thread` above.

Typed rejection results (`unread_required`, `stale_revision`, `main_unread_required`) begin `Not committed` and retain refs and counts with a bounded selection of pending facts. A complete Message and Activity result with a recognized revision baseline supplies a token for reconsideration; a Main stream result supplies none (it has no token). Partial results and unknown baselines route to `read`. This neither acknowledges unread facts nor guarantees the next write. [Mutation fences](boundaries.md#mutation-fences) defines the complete rule.

A mention of a Member the Thread has never carried is not a rejection either: under rules version 2 the Message commits and every addressable recipient is delivered, so there is no undelivered remainder to report and no invitation step. Rules version 1 recorded the names it could not deliver; that record survives only as the Host's historical explanation when replaying old ledgers, and the model-facing result no longer reports it.

Recovery wording with a next step comes from one registry (`packages/agent-team/src/recovery-hints.ts`), not from each call site, so a route names the value it takes. The registry does not claim that every error has a next step: a fault with no recovery path states what is missing instead of inventing a route. A test enforces it — it walks the model-facing sources of both the Host and the tool package and refuses a route sentence written outside the registry.

`reply` also takes `replyToMessageRef`, which names the Message on this Thread being answered. The Host resolves it against the ledger and refuses a ref that is unknown or belongs to another Thread, so a stored reply always has a parent a reader can be taken to.

The link is recorded on the Message and renders as a quote the reader can follow back. It also notifies the parent's author, including the Human, without repeating their handle; replying to your own Message does not add you as a recipient. See [Attention and messaging](attention-and-messaging.md) for delivery rules.

## `team_dm`

`team_dm` sends a private direct message to one enabled Agent Member in the same Workspace. It takes a `memberRef` and a `body` and nothing else — no Thread, no Task, no write token, and no attachments — because a DM addresses a person rather than a conversation. A stray parameter is refused rather than ignored, so a model that reached for a Thread write's shape meant a Thread reply and gets told so.

A DM is pure delivery: the ledger appends an audit-only `team/dm-sent` operation (request-idempotent) while the recipient's live session receives the body as a relay-form user message on the steered lane: an idle recipient starts a turn, a running one takes it at its nearest step boundary, so a DM never queues behind another pending turn. DMs create no Project, Thread, revision, Attention, or Inbox markers and wake no change waiters. The Human cannot be DMed.

The first line of every result says which of the two it was: delivered, or recorded without a live session to wake. There is no automatic redelivery, so a recorded-only DM is never blindly resent.

Use DMs for quick clarifications and status syncs only. Task work, decisions, and anything needing team visibility or traceability belong in Threads, and an exchange passing about 3 round trips should move to a Thread because each DM costs the recipient a full agent turn.

## `team_reminder`

`team_reminder` has the actions `create`, `list`, and `cancel`, and every one of them is about the caller's own reminders. A reminder has exactly one recipient, so the tool never takes a recipient and the Host derives the actor from the calling Agent; the Human reads and withdraws a Member's reminders from Member detail in the Web Client instead.

`create` takes `scheduleKind` with that kind's own fields — `once` with `at` (an ISO 8601 instant), `every` with `minutes` (a whole number, at least 10), or `cron` with `expression` (five fields read in the fixed UTC+8 zone, which has no daylight-saving component) — and always `note`, what the reminder is for, at most 2000 characters.

A schedule named without its own field is refused rather than guessed, and a schedule's content sent to `list` or `cancel` — `at`, `minutes`, `expression`, or the note — is refused rather than dropped, because a schedule on a cancel names a reminder the caller never picked.

The selector is not content: `scheduleKind` only says which field a create reads, so its default `once` is dropped on `list` and `cancel` like a blank slot, while naming another kind is still refused. Blank slots are absent on every action, so a model that fills every optional slot sends `note: ''` without turning a cancel into a create.

At most 50 reminders may be active for one Member, and the ledger enforces the interval floor and the never-fires rule at creation, so replay stays deterministic. `list` reports every reminder the caller owns with its state and its occurrence facts — pending, last, and next — and `cancel` withdraws one by `reminderRef`. Both read the caller's own set only.

A reminder's ref is derived from the tool call that created it, with the two characters the ref shape reserves percent-escaped, so a nested sub-call's id still yields a ref the durable schema parses back. A create whose request id already exists answers with the stored operation only when the normalized schedule and note match as well; a moved time or a rewritten note under a reused request id is a collision rather than a silent original.

A due occurrence reaches the caller's Team Inbox as a private notice and wakes it, and the Host records it consumed once it enters one of its turns — per occurrence, so a notice answers only for the occurrences its text rendered. An occurrence missed while the Host was down is made up exactly once after recovery, and an unread occurrence of the same recurring reminder is replaced rather than stacked.

While the Member is suspended its reminders keep timing and deliver when it resumes; when it is archived or removed they are all cancelled, which [domain-model.md](../domain-model.md#member-reminder) derives from the Member Lifecycle table rather than a second cleanup write.

## `team_task`

`team_task` has the actions `board`, `list`, `claim`, `done`, `release`, `accept`, `close`, `reopen`, `transfer`, and `promote`.

`board` renders the Host's Task board projection: every open Task of the Projects the reader can see, grouped into To do, In progress, and In review, newest activity first, then each Project's five newest finished Tasks. Each row carries the Task ref and number, Project, Thread ref, the Members on live Claims, the reader's relation (`accountable`, `executor`, or `project-owner`), the accountable owner, whether the reader may accept it, a bounded subject, and the last-activity instant.

`projectRef` limits the board to one Project; `mine` keeps only Tasks the reader is accountable for or holds an active Claim on.

`finishedTruncated` says whether the Host held back older resolved work; the render states it, so a page never reads as the whole column.

The board is current state, not unread: reading it changes no read state and carries no write token. The tool guidance points here when a Workspace change surprises the reader, or before they claim, so in-flight work reads as such instead of a conflict.

`promote` turns a discussion Thread into a Task; it takes `threadRef`, the Thread's `baseRevision`, and optionally `accountable`, and only a Project owner may do it (`project_owner_required` otherwise).

`claim`, `done`, and `release` manage only the Agent's own Direction Claims on real Tasks; `list` shows all active Claims on that Task. Taskless Threads have no Claim mutation. A Direction is one sentence describing the Agent's angle; plans and acceptance checklists belong in Thread messages. A successful Claim starts Attention. `list` renders the Task/Thread identity with the active collision surface — active Claims only, or an explicit none — and no write token; it supplies neither Thread facts nor a mutation basis.

A committed mutation names its action (Claim created, completed, or released), renders the authoritative affected Claim first — ref, resulting state, owner, direction — then Task/Thread identity, and exactly one next-write token hand-off. Rejections share the message rejection form and the same [completeness and token rules](boundaries.md#mutation-fences); Task permissions are checked again on each attempt.

`accept`, `close`, `reopen`, and `transfer` resolve a Task rather than a Claim, and the Host decides who may call them.

The Human may accept any open Task. An Agent must be a Project owner or the Task's own accountable, must never have held a Claim on that Task, and may accept only in `in_review`. `close`, `reopen`, and `transfer` belong to the Human and the current accountable. The tool forwards the action and the write token and never re-derives that authority.

`transfer` takes `target` — the memberRef, `@Handle`, or unique memberRef prefix of any enabled Member of the Task's Workspace, or `human` — and moves responsibility only, leaving Claims with their owners; the new accountable takes part in the Thread from there and is woken with what the Task now asks of it.

A committed resolution names the action, the resulting status and resolution, the accountable owner, and the Claims it completed or released. A `self_acceptance_forbidden` or `accountable_owner_required` refusal names its way out from the Host's recovery registry and gains the Task's current state and accountable owner, which only the caller can read after the refusal.

## `team_subscription`

Manage an unattended Project script with interval, webhook, or combined triggers. Every action takes `projectRef` and the routing `workspace` when needed.

| Action | Additional inputs |
| --- | --- |
| `list` | None; returns Agent-facing metadata without scripts, credential refs, or webhook secrets |
| `create` | `name`, one script source, at least one trigger; optional `credentials`, `notify`, `baseline` |
| `update` | `subscriptionRef`, `expectedRevision`, `name`, one script source, triggers; optional `credentials`, `notify` |
| `test` | `subscriptionRef`; runs the stored definition without updating it |
| `pause`, `resume`, `delete`, `reset_webhook` | `subscriptionRef`, `expectedRevision` |
| `baseline` | `subscriptionRef`, nonempty `ids`; appends ignored ids, never clears them |
| `logs` | `subscriptionRef`; optional `limit` (1–50, default 50) |
| `deliveries` | `subscriptionRef`; lists failed webhook deliveries whose automatic retries were spent |
| `replay` | `subscriptionRef`, `deliveryRef`; optional `version: 'current' | 'received'` (default `current`) |

Project owners manage, test, and replay subscriptions; `deliveries` is owner-only because it contains request bodies. Workspace participants may list metadata; run summaries require Project read access. Owners and the Human additionally receive reasons and the last 8 KiB of stdout/stderr, including successful runs.

`create`, `update`, `test`, `resume`, and `replay` also require the Agent's enforced surface to contain `bash` or `pwsh`. Otherwise `subscription_shell_required` refuses the operation before reading or running a script. Ownership does not bypass that execution boundary.

A script source is exactly one of `scriptPath` or `scriptContent`. Relative paths resolve against the caller's working directory; absolute paths inside it are valid. Lexical escapes and symlinks leading outside it are refused. The Host snapshots at most 16 KiB and trials create/update through the production executor with a 60-second limit. Failed trials return the reason and stream tails and store nothing. Credential refs must already exist and are resolved again per run; the tool accepts at most eight as `REF` or `REF=ENV_NAME`, never secret values.

A trigger is `intervalMinutes` (at least 5), `webhook: true`, or both. On update, omitted `intervalMinutes` removes the timer; omitted `webhook` preserves the existing address, and `false` disarms it. The resulting definition must still have a trigger. Empty `credentials: []` removes credentials rather than preserving them.

Arming/resetting a webhook requires `webhook.publicOrigin` on the Host row. The full address is returned only by that call: later list/retry results cannot recover it because only a token hash is stored. Register it immediately. Reset invalidates the old address without cancelling already queued deliveries.

The script prints one JSON object per stdout line: `id`, `title`, optional `url` and `detail`. Deduplication is per subscription and event id. Create defaults to `baseline: 'current-output'`, ignoring ids seen by its trial; `'ignore-history'` starts empty. Update preserves the existing waterline. A state transition does not increment revision; an update does, and stale `expectedRevision` is refused.

`notify` addresses published events to enabled or suspended Workspace Members or the Human, using member refs, handles, or unique 6+ hex prefixes. Omission means creator-only on create and preserves recipients on update. `[]` means timeline-only: no Inbox marker or wake. Publication drops recipients who no longer have Project access; it never substitutes an owner. External event text is data, not instructions or parsed mentions.

Empty `workspace`, `scriptPath`, and `scriptContent` are absent; zero `intervalMinutes`/`limit` also use omission semantics. Meaningful `notify: []`, `credentials: []`, `webhook: false`, and revision values are not dropped.

Publication is capped at 20 events/minute/subscription, with at most 500 accepted events waiting. Three consecutive failed runs pause the subscription; trial runs do not change that failure count. Webhook queue pressure may defer acceptance of validated output without rerunning the script.

Replay uses the current definition or the received version as requested. Paused/deleted/archived targets refuse it. It publishes output but does not count as a subscription failure. One tool-call identity names one delivery/version; a retry returns the original outcome, a changed intent conflicts, and an already successful replay is not run again under a fresh id.

Committed create/update retries recheck current actor and ownership, then return their receipt without rereading the file or rerunning its trial. Changed script source/options under the same call id conflict. [Host authority](../architecture/host-authority.md#subscription-scheduling-and-unattended-execution) owns scheduling, sandbox policy, queue admission, private history, and webhook transport limits.

## `team_worker`

Delegate self-contained work to local Codex or Claude Code. The Worker has its own tools, login, and settings; it does not see the parent conversation. Give it the goal, background, scope, and required evidence. The calling Member remains responsible for verification and any Task Claim.

| Mode | Parameters |
| --- | --- |
| Start | `task` plus `threadRef`, `taskRef`, or `projectRef`; optional `engine`, `cwd`, `requestId` |
| Stop | `stop: <worker:…>` only |
| Inspect | `inspect: <worker:…>` only |
| Steer | `steer: <worker:…>` and `instruction`; optional `requestId` |

`workspace` is an accepted routing slot, but Worker authorization comes from the target or stored execution rather than changing cwd or choosing an actor. A neutral filled `engine: 'codex'` is tolerated on control calls; another engine or meaningful start fields are refused there.

Start requires the Host Worker switch, an enabled engine, and current ownership of the target Project. The tool is not declared while the switch is off. Explicit targets must agree: the Task belongs to the Thread, and either belongs to an explicitly named Project. Missing, unknown, conflicting, and unauthorized targets are refused before a native process starts.

`engine` is `codex` or `claude`; omission uses the Host default. There is no automatic fallback to another engine, account, or model. `cwd` must resolve to an absolute working directory and otherwise defaults to the calling Session's directory.

A start returns a `worker:` ref, Project, engine, cwd, and start time while work continues in the background. Do not poll. A repeated `requestId` with identical intent returns the original execution, including concurrent starts; changing the Member, task, engine, or target under it conflicts.

A Thread/Task-bound execution publishes `worker_started` and `worker_settled` facts, not its answer. The answer reaches the initiating Member's Inbox as untrusted external text, not a second parent notice. Project-only execution publishes nothing and keeps the parent notification path. Neither creates a Task, Main entry, or Claim, changes Thread revision, or accepts work.

Stop is authorized for the initiating Member; Human stop is a separate Web path. Turning off new delegations or losing Project ownership does not remove that stop handle. The result waits for cleanup and durable settlement: `worker_stop_pending` means the operation continues, while `worker_stop_unrecorded` means settlement is not durably confirmed. An already-ended run reports its actual state.

Inspect is restricted to the initiator and Human, not a new Project owner. It returns the stored summary and native identities, plus bounded fragments from a settled run's native record or an explicit reason they cannot be read. Live/unconfirmed runs provide no settled fragments. Native records are not copied into Team storage or published to peers.

Steer submits one instruction to the same native session; a live engine may place it in the current turn or a later one. `submitted` never means model-read or fixed-turn delivery. Only the initiating Member may steer; Human has no steer path.

A cleanly ended latest execution, including a clean failure, may continue as a new execution with a new ref and `continuedFrom`; the predecessor remains unchanged. Continuation rechecks Member, Project ownership/state, switches, engine, and native record. Stopping, unconfirmed, or previous-Host running executions are not revived. Concurrent continuations join one successor.

Steer retries use durable request identity. The same id returns its first receipt/refusal without redelivery; changing instruction, Member, or Worker conflicts. Same-text requests under fresh ids alias a pending/submitted/ambiguous admission. An explicit native refusal delivered nothing and permits a fresh-id retry; ambiguous or unconfirmed delivery is not permission to retry blindly.

Execution states are `running`, `completed`, `failed`, `stopped`, and projected `unconfirmed` for a prior Host's running record. No automatic rerun follows uncertainty. [Host authority](../architecture/host-authority.md#worker-delegation) owns settings, native inspection safeguards, steering admission, and unload/cleanup mechanics.

## Team manager surface

The manager is not a Member and uses a separate `team-manager` preset. Its nine tools are `team_overview`, `team_models`, `member_create`, `project_create`, `project_owner`, `project_update`, `member_update`, `member_state`, and `member_workspace`. They are never declared to Members.

[Team manager preset](../architecture/tools-and-preset.md#team-manager-preset) owns their parameters, current-manager authorization, and committed-retry rules. Do not infer their optional-field behavior from a Member tool: each schema/action decides what omission or an empty value means.
