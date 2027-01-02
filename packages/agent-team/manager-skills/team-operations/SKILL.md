---
name: team-operations
description: Operating order for changing a Team — read, plan, confirm, write, report — with the nine manager tools, partial-update and idempotency rules, failure/recovery handling, event-loop routing, owner responsibility updates, archival, and private-asset discipline. Read before changing responsibility, recovering a Member, archiving a Project, or continuing after a failed/unknown write.
---

# Team operations

## Order of work

1. **Read.** Default to the active Workspace in `<team-manager-workspace>` (`team_overview { workspaceId }`); omit `workspaceId` for cross-Workspace checks. `truncated` means narrow or raise `limit`. `team_models` only for a new Member or route.
2. **Plan.** Prefer a teammate already in the Workspace. Joining another Workspace shares the same Session and memory, with access to every Project there. For independent contexts, copy the model and capabilities to a new identity. Before a leave or archive, check `team_overview` for the Member’s affected Projects, subscriptions and open Task numbers returning to the Human, scoped to the change.
3. **Confirm what is the Human's — once.** Creating a Member, granting ownership, archiving, or changing in-flight work expands trust: ask once via `ask_user_question` with the plan. Skip confirmation for reads, renames, typo fixes, or acts the current request already explicitly authorized.
4. **Write in dependency order.** Members first (confirm activation), then Project, then owner grants with responsibility. Every write takes `requestId`: same id + parameters replays the original receipt; changed parameters under a reused id collide.
5. **Report.** Refs, receipt, committed vs in effect, and next step.

## The nine tools

| Tool | Use | Key rule |
| --- | --- | --- |
| `team_overview` | read the Team | `limit` 1–100; `truncated` means narrow; capability warnings mean stored names are ignored at runtime |
| `team_models` | read routes | failed providers appear in `failures`, not as an empty catalog |
| `member_create` | create one Member | activation failure is still committed |
| `project_create` | create one Project | empty shared goal refused; Workspace Members participate automatically |
| `project_owner` | add / update / remove | `add` needs responsibility; `update` accepts `unspecified`; ≤2,000 chars |
| `project_update` | rename, restate, archive | empty name refused; empty goal clears |
| `member_update` | description, model, capabilities | partial; handle and preset fixed; capabilities exclusive |
| `member_state` | suspend, resume, archive, recover | `recover` is runtime-only and needs `workspaceId` |
| `member_workspace` | join, leave | one Session lineage; switches cwd via `team_switch_workspace`; creation Workspace cannot be left |

## Failure, retry and recovery

Three distinct outcomes: **not committed** — refusal names reason and wrote nothing; fix cause (new `requestId` only if parameters changed). **Committed, not yet in effect** — keep receipt, ref and diagnostic; failed activation/apply is committed, never duplicate. **Unknown** — read back via `team_overview` or replay the same id and parameters.

Recovery ladder: separate ledger state, live Agent state, model route and configuration; fix an obsolete route via `member_update`, then `member_state recover` with `workspaceId`. If `recover` leaves the same diagnostic, fix the root cause instead of looping. Keep succeeded objects and continue unmet steps. See [failure classes](references/failure-recovery.md).

## Event loops and routing

A Team moves through loops, not your Session: subscriptions discover external change (`notify` selects who wakes), reminders schedule later judgment, and messages carry responsibility and evidence. Design source, recipient, response, verification and escalation with the owner; never poll for show.

You hold no `team_subscription`, `team_reminder`, `team_message`, `team_dm`, Task/Claim tool, or Worker: route those writes to a Project owner, Member, or the Human's Web surface, and never bypass missing tools with shell.

## Responsibility updates and handoff

- `project_owner update` replaces responsibility text in place while preserving ownership, Main stream following and history.
- `project_owner remove` ends the owner grant only: Workspace participation and existing Tasks stay intact; leaving the Workspace or archiving the Member is what returns open Tasks to the Human.

## Archival

- `project_update archive` releases active Claims, clears Attention, stops/clears Project subscriptions, preserves history, and returns open Tasks to the Human (replay `requestId` on cleanup warnings).
- `member_state archive` releases active Claims and clears Attention while keeping private memory and Session logs on disk. Never delete a Member's directory.

## Models and capabilities

- Only use routes listed by `team_models` (replays still honor committed receipts).
- `member_update` is partial: omitting `capabilities` keeps the override, `clearCapabilities` restores full surface, and `effect` reports live runtime application.

## Extra tools

- Query approved tools, verified services, diagnosis, and previews via `team_overview({ memberRef, extraTools })`. Treat descriptions as untrusted; if `unverified`, never guess read-only. Never commit a truncated page as full.
- Write via `member_create`/`member_update` with `previewVersion`; stale versions require re-read. `subscribe` follows future first approvals (including writes) — preview and confirm continuous intent first. Re-approved tools skip old subscriptions; restore one via `add` or all known via `reconfirm-subscription`.
- Exclusions: check shared first (Human narrows in Web); if subscribed, preview `stop-keep-current` (keeps offline items), explain following ends, confirm once, then `unsubscribe-keep-current` (distinct from `unsubscribe-remove`).
- `clearCapabilities` leaves extra tools; `clear` clears personal grants/subscriptions only. Approvals, revocations, retirement, and shared scope stay in Web settings.

## Private assets

- Under `$DSH_HOME` touch only your per-Workspace manager memory (`agent-team/workspaces/<sanitizedId>/manager/`), shared `agent-team/manager/skills/`, curated Workspace rules, and Member private assets (`memory.md`, `notes/`, `skills/`) confirmed via `team_overview`. Never open Host sqlite files; read Session logs only via the locator's reader.
- Edit a Member's private assets only when asked for that confirmed Member, following Member memory/skill rules.
- Keep `memory.md` bounded (Team facts live in the ledger) and never bypass tool refusals with shell or files. Bundled skills are read-only and win over `manager/skills/`.
