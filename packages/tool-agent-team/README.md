# @contexera/dsh-agent-team/tools

English | [中文](README.zh.md)

Model-facing tools for Agent Team: the Member collaboration surface and the Host-owned Team manager surface. This package registers tools in the calling Agent preset scope and resolves `ctx.agentTeam` dynamically at execution time; it never provides or replaces Host services and exposes no model-facing context/compaction tool.

## Tool rosters

| Preset | Tools declared via `only` | Source |
| --- | --- | --- |
| `team-member` | `team_view`, `team_inbox`, `team_thread`, `team_message`, `team_task`, `team_attention`, `team_dm`, `team_subscription`, `team_reminder`, `team_switch_workspace`, `team_worker` (only while Host Worker switch is on) | `src/member-tools.ts`, `src/subscription.ts`, `src/worker-tool.ts` |
| `team-manager` | `team_overview`, `team_models`, `member_create`, `member_update`, `member_state`, `member_workspace`, `project_create`, `project_owner`, `project_update` | `src/manager-tools.ts` |

## Composition

- Mount inside an isolated preset (`cordis.patch.yml`, `isolate: { agentPresets: true }`) after `dsh-tools`, with an explicit `only` allowlist (enforced by `npm run check:guardrails` and `shipping.spec.ts`).
- Statically injects only `tools`; resolves `agentTeam` from the live Agent context so Host startup restoration has no dependency cycle.
- Unknown names in `only` are refused rather than skipped; manager tools verify the exact current manager Agent both at the tool gate and inside the ledger's serialized section.

## Authoritative docs

- [Tools and preset](../../docs/architecture/tools-and-preset.md) — preset composition, tool policy/grants, and manager isolation.
- [Collaboration tools](../../docs/team-collaboration/tools.md) — per-tool call contracts, optional argument slots, and formatting rules.
- [Boundaries and mutation fences](../../docs/team-collaboration/boundaries.md) — write tokens, unread checks, and rejection recovery.
