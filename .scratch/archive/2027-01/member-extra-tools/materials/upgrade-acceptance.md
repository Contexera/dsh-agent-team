# #163 Ticket 01 (Item 1) — Real 0.4.0 → Current Upgrade & Rollback Acceptance

2027-01-01. Isolated acceptance verification for item 1 of [01-member-grants.md](../issues/01-member-grants.md), replacing the hand-written schema and already-v13 empty backup in `packages/agent-team/tests/member-extra-tool-grants-01.spec.ts` with real 0.4.0 source and on-disk SQLite + YAML state.

## Reproducible Script & Command

- Script: [upgrade-acceptance.mjs](upgrade-acceptance.mjs)
- Command (run from repo root; does not touch `lib/`, `~/.dsh`, real profiles, or shared build outputs):
  ```bash
  node --import tsx .scratch/active/member-extra-tools/materials/upgrade-acceptance.mjs
  ```
- Optional `--keep-tmp` preserves the temporary directory under `os.tmpdir()` for inspection.
- Environment observed: macOS, Node `v26.13.0`, `tsx` from repo `node_modules`.
- Real 0.4.0 baseline: extracted dynamically via `git archive 70425200f74f9f002a5d1e29b41c45a69d50a6a9` (`chore: release 0.4.0`, `AGENT_TEAM_RULES_VERSION = 12`).
- Current code under test: imported directly from `packages/agent-team/src/*.ts` (`AGENT_TEAM_RULES_VERSION = 13`), never via `@contexera/dsh-agent-team/*` or `lib/`.

## Observed Results

Run exit code: `0` (`ok: true`).

### Suite A — Four 0.4.0 Host Row Samples Sequential Upgrade

Each sample ran in its own isolated temp `DSH_HOME` with strictly one Host active at a time (`activeHomes` guard): real 0.4.0 Host booted and created member `alice` + an ordinary non-Team session file in the same temp home, closed cleanly, and then real current-source Host opened the exact same `<tempHome>/storages/agent_team.sqlite` and `<tempHome>/profiles/web/host-row.yml`.

| Sample | Initial `host-row.yml` | Rules Version | `extraToolGrantsForClient` after upgrade | `configId` on read | On-disk YAML after read | Old member `alice` | Ordinary session file |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `non-empty` | `extraToolGrants: ['legacy_shared_tool']` | 12 → 13 | `legacy_shared_tool` (`legacy-shared`, `registered: true`) | `""` | key present, `['legacy_shared_tool']`; no `extraToolGrantPool` | preserved | SHA-256 identical |
| `explicit-empty` | `extraToolGrants: []` | 12 → 13 | `[]` | `""` | key present, `[]`; no `extraToolGrantPool` | preserved | SHA-256 identical |
| `unset` | `{}` (key absent) | 12 → 13 | `[]` | `""` | key absent; no `extraToolGrantPool` | preserved | SHA-256 identical |
| `unregistered` | `extraToolGrants: ['missing_legacy_tool']` | 12 → 13 | `missing_legacy_tool` (`legacy-shared`, `registered: false`) | `""` | key present, `['missing_legacy_tool']`; no `extraToolGrantPool` | preserved | SHA-256 identical |

Additional Host-row check:
- Real current `planHostRowWrite({ extraToolGrants: [] }, { extraToolGrants: ['legacy_shared_tool'] }) === undefined` (explicit empty `[]` is not overwritten).
- Real current `planHostRowWrite({}, { extraToolGrants: ['legacy_shared_tool'] })` returns `{ extraToolGrants: ['legacy_shared_tool'] }`.

### Suite B — v12 → v13 Upgrade, 0.4.0 Refusal, and Full Backup Restore

1. **0.4.0 Baseline Creation (`AGENT_TEAM_RULES_VERSION = 12`)**
   - Booted real 0.4.0 `AgentTeam` Host over `<tempHome>/storages/agent_team.sqlite` (WAL) + `host-row.yml` (`extraToolGrants: ['legacy_shared_tool']`).
   - Created member `alice` (`description: 'created in 0.4.0'`, `capabilities: { tools: { allow: ['read_file'] } }`), verified SQLite `u_agent_team_operations` adopted rules version `12`, then closed 0.4.0 Host cleanly.
2. **Pre-Upgrade Backup**
   - Backed up `agent_team.sqlite` (77,824 bytes, plus `-wal`/`-shm` if present) and `host-row.yml` before starting current source.
3. **Stage 1 Upgrade (v12 → v13 Marker) & 0.4.0 Rules-Version Refusal**
   - Booted real current-source `AgentTeam` Host on the same `<tempHome>`: ledger adopted `rulesVersion = 13`, preserved `alice` (`memberId`, `description`, `capabilities`), kept `legacy_shared_tool` as `legacy-shared`, and kept `configId === ""`. Closed cleanly.
   - Re-opened the upgraded SQLite DB with **real 0.4.0 `AgentTeamLedger`** AND attempted full **real 0.4.0 `AgentTeam` Host** boot: both explicitly failed with:
     ```text
     agent-team ledger adopted rules version 13, but this build implements up to 12; open it with a newer release
     ```
4. **Stage 2 Upgrade (v13 New Per-Member Grants) & 0.4.0 Strict Schema Refusal**
   - Booted real current-source `AgentTeam` Host, approved `new_scoped_tool` via `mutateExtraToolGrants` (minting `configId` and `grantId`, persisting `extraToolGrantPool` to `host-row.yml` without modifying `extraToolGrants`), assigned it to existing 0.4.0 member `alice` (`updateMember`) and new member `bob` (`addMember`).
   - Verified `alice` retained her 0.4.0 `description` and `capabilities` while resolving `legacyShared = ['legacy_shared_tool']` and `scoped = ['new_scoped_tool']`. Closed cleanly.
   - Attempted to open the upgraded SQLite DB with **real 0.4.0 `DomainFacility.open(agentTeamDomainSpec)`**: explicitly failed with:
     ```text
     domain 'agent_team': stored record 'operation:...' in table 'operations' does not match its schema
     ```
     Underlying Zod cause:
     ```text
     [ { "code": "unrecognized_keys", "keys": [ "extraToolGrants" ], "path": [ "data", "member" ], "message": "Unrecognized key: \"extraToolGrants\"" } ]
     ```
   - Parsed the exact raw SQLite rows (`team/member-updated` for `alice`, `team/member-added` for `bob`) directly with real 0.4.0 `agentTeamOperationSchema.safeParse(...)`: both returned `success: false` with `Unrecognized key: "extraToolGrants"`.
   - Observed real 0.4.0 `TEAM_HOST_ROW_SETTINGS_SCHEMA` on the upgraded `host-row.yml`: tolerated the unknown `extraToolGrantPool` key while preserving `extraToolGrants: ['legacy_shared_tool']`, confirming that old-build refusal is enforced by the SQLite ledger rules version and strict operation schema.
5. **Full Backup Restore & Real 0.4.0 Reuse**
   - Removed upgraded `agent_team.sqlite*` (including `-wal`/`-shm`) and `host-row.yml`, restored the Step 2 backup files, and booted **real 0.4.0 `AgentTeam` Host**.
   - Verified clean startup, `alice` intact (`description: 'created in 0.4.0'`, `capabilities: { tools: { allow: ['read_file'] } }`, `state: 'enabled'`), `bob` absent, SQLite `rules-version-adopted` back at `[12]`.
   - Verified post-restore 0.4.0 writes succeeded (`updateMember` on `alice` + `addMember` for `charlie`, 2 members total).

## Real vs. Simulated & Uncovered Boundaries

**Verified with real code & on-disk state:**
- Real 0.4.0 source (`70425200f74f9f002a5d1e29b41c45a69d50a6a9`) and current `packages/agent-team/src/` (`AgentTeam`, `AgentTeamLedger`, `agentTeamDomainSpec`, `agentTeamOperationSchema`, `TEAM_HOST_ROW_SETTINGS_SCHEMA`, `planHostRowWrite`, vendored `SqliteStorageBackend`).
- Real on-disk SQLite WAL files (`<tempHome>/storages/agent_team.sqlite`) and on-disk YAML Host-row persistence (`<tempHome>/profiles/web/host-row.yml`).
- Strictly sequential Host lifecycle (never two Hosts open concurrently on the same temp `DSH_HOME`).

**Simulated / Not covered by this script:**
- **DSH `app-boot` / `SettingsForms` / `configEditor` CLI process:** Instead of spawning a full `dsh --profile` daemon (which would require built `lib/` bundles and full DSH boot), `bootIsolatedHost` mounts a file-backed YAML `settings` service shim whose reads and writes are validated by each version's real `TEAM_HOST_ROW_SETTINGS_SCHEMA` and persisted to `host-row.yml`. Real `cordis.patch.yml` multi-layer merge (`SettingsForms` + `configEditor`) and `dsh` CLI boot wiring were not exercised here.
- **Published npm tarball (`@contexera/dsh-agent-team@0.4.0`):** Baseline code was extracted from local `git archive 70425200f74f9f002a5d1e29b41c45a69d50a6a9` (`chore: release 0.4.0`), not downloaded via `npm pack` from the registry, and tested via source (`src/`) rather than compiled `lib/` artifacts.
- **Ordinary non-Team DSH session runtime:** Verified via an on-disk session file in the shared temp home remaining byte-for-byte untouched across upgrade; did not execute a live non-Team `dsh` CLI turn against an LLM provider.
- **Browser / Web UI & live `dsh --profile web-dev` acceptance:** Out of scope for this isolated Host/storage upgrade check.
