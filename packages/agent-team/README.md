# @contexera/dsh-agent-team

English | [中文](README.zh.md)

Host authority for one single-host Agent Team per DSH home. `ctx.agentTeam` owns the append-only SQLite operation ledger, collaboration projections, Member and Team manager lifecycles, Attention/Inbox derivations, and bounded safe-boundary Agent notifications.

## Entry points and boundaries

- **Source entry:** `src/index.ts` (Host service, lifecycle, `@Remote(...)` adapters), `src/ledger.ts` (durable commits, replay, projections), `src/spec.ts` (operation schemas), `src/invariant.ts` (post-commit replay companion), `src/types.ts` (public types).
- **Published subpaths:** root (`package.json` `exports`) exposes `/host`, `/invariant`, `/remote`, `/types`, `/sqlite-backend`, `/webhook`, `/webhook-ingress`, and shared helper subpaths (`/mentions`, `/human-settings`, `/member-tool-grants`, `/worker-settings`, `/member-skills`, `/recovery-hints`).
- **Runtime skills:** bundled read-only Member skills live in `core-skills/` and manager skills in `manager-skills/` (gated by `npm run check:core-skills`).
- **Composition:** consumes the Host's existing singleton providers (`workspaceRegistry`, `agents`, `agentDefaultModel`, `agentPresets`, `tools`, `tokenMeter`, `sessionProjections`, `sessionPersistence`) without replacing them. Preset rows must resolve `ctx.agentTeam` dynamically at execution time rather than statically injecting it.

## Authoritative docs

One fact has one maintained home—use these instead of duplicating contracts here:

- [Host authority](../../docs/architecture/host-authority.md) — ledger rules versions, replay, lifecycle, notifications, recovery, projections, and change stream.
- [Package ownership](../../docs/architecture/package-ownership.md) — module map and seam boundaries.
- [Tools and preset](../../docs/architecture/tools-and-preset.md) — `team-member` and `team-manager` preset isolation, tool grants, and skill roots.
- [Workspace and Session storage](../../docs/architecture/workspace-session-storage.md) — storage reuse and Team manager Session lifecycle.
- [Collaboration contracts](../../docs/team-collaboration/README.md) — Thread/Task/Claim rules, mutation fences, Attention, and memory budgets.

## Known limitations

- **Single Host writer:** concurrent processes over one DSH home are unsupported; commit serialization is process-local.
- **Permanent ledger:** no snapshot or ledger compaction path in M1; storage grows with committed operations.
- **No remote provider seam:** capability definition and implementation stay combined until a real second provider exists.
- **No custom Session migration:** Member Sessions rely on Harness Session persistence and its format migration chain.
