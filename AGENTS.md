# Repository Guidelines

Opt-in Cordis bundle adding a single-host Agent Team to DeepSeek Harness without modifying Harness, its agent loop, or shipped defaults.

## Codebase map

| Surface | Path | Owns |
| --- | --- | --- |
| Host | `packages/agent-team/src/` | Append-only ledger (`ledger.ts`), Remote (`spec.ts`, `index.ts`), lifecycle, runtime skills (`core-skills/`, `manager-skills/`) |
| Tools | `packages/tool-agent-team/src/` | Model-facing Member/Manager tools mounted only via isolated `cordis.patch.yml` presets |
| Client | `packages/client-agent-team/src/client/` | Web UI over `@contexera/dsh-agent-team/remote` and public Harness slots |
| Gates | `scripts/check-*.mjs` | Mechanical CI/local guardrails with inline fix hints |

Authority: `packages/` code & tests > `docs/` ([index](docs/README.md), [doc rules](docs/AGENTS.md)) > `../deepseek-harness/` ([nav](docs/harness-navigation.md)) > `.scratch/` history ([rules](.scratch/AGENTS.md); use `.scratch/active/<work>/`). `.agents/skills/` is a one-way downstream copy.

## Architecture guardrails

Let `npm run check:guardrails` and `npm test` enforce mechanical rules (explicit `.ts`/`.tsx` imports, package boundaries, Client `ctx.slots.inject()`, no `sidebar.workspaces.directoryFlow`, Client→Host isolation, `cordis.patch.yml` preset isolation, `tsconfig*.json` facades, doc parity, comment refs, and `AGENTS.md` byte budget).

Non-mechanical boundaries:
- **External plugin:** never edit `../deepseek-harness`, its agent loop, or shipped defaults.
- **Single authority & non-optimistic UI:** Host ledger is sole Team authority; keep one formatter/projection per concept; durable UI writes wait for Host confirmation/reread. Web Client is the only Human control surface.
- **Generated files:** never hand-edit `packages/agent-team/lib/typert.*` (`npm run generate:typert`) or `tsconfig*.json` (`scripts/sync-paths.mjs`).

## Code and documentation conventions

- One Conventional Commit subject (`type: lowercase summary`, no body) per work item; amend/squash unpushed, never rewrite pushed history; never commit secrets, profiles, or artifacts.
- Update the owning doc only for public contract/workflow changes; never rewrite `.scratch/archive/`.
- Update `CHANGELOG.md` `## [Unreleased]` in English for user-visible changes ([rules](docs/release-runbook.md#changelog-rules)).
- Batched releases; route operator preview/acceptance to `dsh --profile web-dev` (`web` stays on published release).

## Choose checks for the change

Run narrowest first ([details](docs/development/start-and-checks.md)):

| Surface | Checks |
| --- | --- |
| Host / Ledger / Remote / Worker | Targeted Vitest (`--project unit` or spec) → `npm test` + `npm run typecheck` |
| Client state / DOM / copy | Targeted `packages/client-agent-team/tests/*.client.spec.tsx` → `npm test` + `npm run typecheck` |
| Slot / preset / manifest / DSH restore / layout | Targeted lane (`npm run test:browser -- <lane>`, [`e2e-lanes.md`](docs/development/e2e-lanes.md)) → unfiltered `npm run test:browser` for delivery (`--deep` for release; set `CHROME_PATH` if needed) |
| Visible UI | Above + inspect `artifacts/browser/` at desktop & 390×844 (keyboard/focus, a11y, states, DSH restore) |

Report changed surface, checks run, and unverified scope with reason; never claim browser checks passed without Chrome/Harness.
