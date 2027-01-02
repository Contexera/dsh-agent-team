# Tools and preset

English | [中文](tools-and-preset.zh.md)

This page owns tool rosters, preset composition, and model-guidance placement. [Host authority](host-authority.md) owns runtime permissions and lifecycle; [Collaboration tools](../team-collaboration/tools.md) owns individual call contracts.

## Member preset

- `team-member` in `cordis.patch.yml` is the sole Member composition (isolated under `isolate: { agentPresets: true }`). It adds coding capabilities, Team tools/guidance, Workspace instructions, bounded private memory, and [Workspace rules](../team-collaboration/memory-and-context.md#workspace-rules). Ordinary Sessions never receive Team prompts, tools, or memory.
- Members keep a Task open for outstanding required checks. If only the Human can complete acceptance, the accountable hands it back with evidence. A separate activation step goes in a brief reply to the original request. This guidance leaves Host permissions unchanged.
- Tool schemas (`tools`), system-prompt guidance sections, and on-demand skills (`<available_skills>` → `skill` tool) are separate input layers; a nested preset group isolates Team's skills registry and router ([Host authority](host-authority.md#member-capabilities-and-skills)).
- `tool-fs` explicitly pins `applyPatch: false` (`shipping.spec.ts` asserts this) so `edit` remains the sole file-modification tool even if Host defaults change.

### Execution baseline and extra grants

- Every Member starts restricted (`member-tool-policy.ts`) to its preset baseline including `team_switch_workspace`; `capabilities.tools.allow` only narrows that baseline.
- Legacy `extraToolGrants` (`member-tool-grants.ts`) keeps `#82` shared grants; `extraToolGrantPool` adds per-Member, `shared` grants, and verified MCP service subscriptions (excluding reserved controls/baselines).
- Host freezes grants at `turn/start`, refreshes declarations in `agent/pre-step`, hides inherited tools via `tools.restrict()`, and enforces execution guards; failed installs tighten to baseline or refuse the turn.
- On-demand MCP (`mcp-discovery.ts`, `member-mcp-loader.ts`): `probeMcpServer` verifies `publicToolName`/`serviceId`; native and eager load per-Member via `McpToolLoader` under LRU budgets with atomic post-execute verification and `serviceId`/`grantId` cache invalidation.
- Raw MCP loader names never create an entry without assigned sub-tools; when a Member's catalog truncates, reserved read-only `team_mcp_catalog` exposes bounded search over remaining assigned `rawName`s while loading stays on `load_tools`.

### Limits of public extension points

- Public Harness hooks cannot completely filter prompts from other installed plugins (e.g. subagent-control's required `subagent:identity`, and official Agent Teams' `team:policy` when enabled on the root Session) or prevent later assembly middleware from modifying results. See [compatibility restrictions](../dsh-release-compatibility.md#37-competing-team-implementations).

### Tool roster and registration

`cordis.patch.yml` `only` lists (`check:guardrails` + `shipping.spec.ts`) and `member-tool-policy.ts` / `manager-tool-policy.ts` enforce exact per-preset subsets:

| preset | Team tools |
| --- | --- |
| `team-member` | `team_view`, `team_inbox`, `team_thread`, `team_message`, `team_task`, `team_attention`, `team_dm`, `team_subscription`, `team_reminder`, `team_switch_workspace`, `team_worker` (only while Host Worker switch is on) |
| `team-manager` | `team_overview`, `team_models`, `member_create`, `member_update`, `member_state`, `member_workspace`, `project_create`, `project_owner`, `project_update` |

- Every `cordis.patch.yml` `name:` must be a Host package or one of this bundle's own exported subpaths (never a nested dependency, which breaks external installs).
- Tools live in `packages/tool-agent-team/src/` (`index.ts`, `member-tools.ts`, `manager-tools.ts`, `subscription.ts`, `worker-tool.ts`). Explicit `only` lists prevent hidden tools from leaking into model schemas; unknown names fail fast.
- Web Client is the sole Human control surface (no slash-command adapter). Members have no context tool: `member-compaction-engine.ts` wraps Harness `BasicCompactionEngine`, while Host owns [generation swaps](host-authority.md#generation-swaps-and-input-replay).

## Team manager preset

- `team-manager` (`cordis.patch.yml`) composes a separate isolated coding surface for the [Team manager](../domain-model.md#team-manager) Session, deliberately omitting Member context/time/memory/compaction-adapter, Worker/rollover policy, and `extraToolGrants`.
- Runs at `danger-full-access` with a persona data red line: under `$DSH_HOME`, read/write only the active Workspace's `agent-team/workspaces/<sanitizedId>/manager/` directory, the shared `agent-team/manager/skills/` directory, curated `agent-team/workspaces/` rules, and confirmed Member private assets—never Host SQLite files, and Member Sessions only via the canonical read-only reader.

### Directory reads and management writes

- **Reads:** `team_overview` (bounded directory plus `sessionEvidence` and `impact` on `memberRef`, without message bodies or credentials) and `team_models` (reads Session controller catalog directly; excludes `team-manager` from `memberPresets`).
- **Writes:** `member_create`, `member_update` (partial merge inside ledger lock; reports `applied`/`deferred:*`/`failed:*` beside receipt), `member_state` (`suspend`/`resume`/`archive`/`recover`), `member_workspace` (`join`/`leave` non-default Workspace), `project_create`, `project_owner` (`add`/`update`/`remove` responsibility), `project_update` (partial edit or `archive` with post-commit cleanup warnings).
- Every write rides the Host's serialized ledger path with `requestId` idempotency (changed params under a reused id reject as collision). The isolated registry default remains `team-member`.

- Before suspension or archival, read `team_overview` with the Member ref across Workspaces. For withdrawal, use only the target Workspace's rows. `impact` flags Projects losing their last enabled Agent owner and active subscriptions losing their last responsive Agent. It distinguishes a remaining Human, suspended recipients only and no other recipients.
- Each Project's `returningTaskNumbers` lists open Tasks whose responsibility would return to the Human on archive or withdrawal. Numbers are local to the Project, even when another owner remains. Suspension keeps responsibility with the Member.
- Suspension retains delivery markers. For an already suspended Member the preview flags the last remaining Agent grant or address. Paused subscriptions and deliberate empty recipient lists are excluded. The preview has no write effect and never changes routing.

### Current-manager authorization

- All nine handlers check exact current-manager Agent identity (never `ownsSession`, which matches retired lineage). Writes authorize twice: at the tool gate and inside the ledger's serialized `authorize` hook (`recover` re-checks inside the Member lifecycle critical section).
- `manager-tool-policy.ts` restricts execution strictly to `team-manager` preset definitions without any directory switch; `addMember` accepts only `team-member`. Client hiding of preset controls is presentation only ([Client boundary](client-and-remote.md#client-plugin-and-slot-composition)).

## Persona and core skills

- Resident persona (`cordis.patch.yml` `persona.prefix`, budgeted by `shipping.spec.ts`) holds cross-tool behavior rules only; tool schemas hold parameter shapes; rejection results hold immediate recovery (`recovery-hints.ts`); bundled skills hold deep reference.
- Dynamic `team:project-owner` (`project-owner-guidance.ts`, mounted at `TEAM_POLICY`) activates only while the Member owns ≥ 1 active Project and toggles its Worker paragraph with the Host Worker switch; survives compaction.
- **Member core skills (`packages/agent-team/core-skills/`):** `team-domain-model`, `member-memory-manager`, `member-skill-manager`, `project-subscriptions`.
- **Manager skills (`packages/agent-team/manager-skills/`, strictly isolated from Member catalog):** `team-management-guide`, `team-operations`, `team-event-loops`, `manager-domain-model`, `manager-memory`, `manager-session-evidence` (ships the canonical read-only Session reader referenced by `team_overview`'s `sessionEvidence`).
- `npm run check:core-skills` gates front matter, descriptions, 7,850-char prompt budgets, and internal links across both roots.
