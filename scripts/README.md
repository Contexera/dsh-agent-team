# scripts/

Maintenance scripts for this bundle. Nothing here ships to end users. The root `package.json`
`scripts` entries are the authority for how each job is invoked, and the responsibility narrative
for the gated checks lives in [`../docs/development/start-and-checks.md`](../docs/development/start-and-checks.md).
This page is only the directory map: what each file is, how it is triggered, and what imports it.
It is maintained by hand — update it whenever a script is added, removed, or renamed.

## Documentation and repository gates

Run through `npm run check:*`; several are also part of `npm test` (see `start-and-checks.md`).

| File | Does | Trigger |
| --- | --- | --- |
| `check-docs.mjs` | Maintained-doc gate: bilingual pairs with a working switcher, resolving relative links and `#fragment`s, agreeing indexes, equal heading outlines, and per-file longest-block ceilings. `--budgets` prints the ceiling table instead of deciding. | `npm run check:docs` |
| `check-e2e-docs.mjs` | E2E doc consistency gate: ensures `scripts/e2e/*.e2e.ts` files, `docs/development/e2e-lanes.md` / `.zh.md`, `LANE_ALIASES` in `browser-runner.mjs`, and `scripts/README.md` agree. | `npm run check:e2e-docs` |
| `check-core-skills.mjs` | Shipped `core-skills` contract: front matter names the directory, description is a real index entry, prompt budget, and every link stays inside the skill directory. `--root <dir>` checks another tree. | `npm run check:core-skills` |
| `check-package-boundaries.mjs` | Rejects relative specifiers in `packages/*/src` that resolve outside the containing package directory. References are read from the TypeScript syntax tree, so an `export … from` re-export and a bare side-effect `import` count while text that merely quotes one does not, and a declaration that binds no value is exempt. `--root <dir>` checks another tree (fixture spec: `packages/agent-team/tests/check-package-boundaries.spec.ts`). | `npm run check:boundaries` |
| `check-guardrails.mjs` | Architectural guardrail gate replacing prose rules from `AGENTS.md`: explicit `.ts`/`.tsx` local imports, Client `slots.register()` wrapped inside `slots.inject()`, no `sidebar.workspaces.directoryFlow` redeclaration, no Host-only subpath imports in Client source, isolated `cordis.patch.yml` preset tool mounts, `AGENTS.md` byte budgets, and whole-document byte budgets on condensed reference docs. `--root <dir>` (fixture spec: `packages/agent-team/tests/check-guardrails.spec.ts`). | `npm run check:guardrails` |
| `check-version-consistency.mjs` | Every surface that states the certified DSH baseline must agree, and that baseline must be the lower bound of every `@deepseek-ai/dsh-*` peer range. `--root <dir>`. | `npm run check:versions` |
| `check-comments.mjs` | Banned unresolvable references in comments, over `packages/*/src` and this directory (`.ts`/`.tsx`/`.mjs` only). `--budgets` prints a read-only per-scope comment water line. | `npm run check:comments` |
| `check-scratch.mjs` | Checks the archived work index, entry READMEs, links, ticket status, and transient files. | `npm run check:scratch` |
| `check-artifact.mjs` | What `npm pack` would actually ship: no stray `.ts`/`.tsx`, mandatory manifests present, every runtime relative import inside the tarball. Run after `build`. | `npm run check:artifact` |
| `check-public-baseline.mjs` | The certified baseline on public surfaces (both READMEs and the pinned `#4303` discussion); an unparseable surface is a failure, never a skip. Needs `gh`; `--offline` skips the discussion for local iteration. | `npm run check:public-baseline` |
| `sync-paths.mjs` | Regenerate the `tsconfig*.json` path facades from the sibling harness checkout; `--check` compares the committed facades and fails without writing. | `npm run check:facades` |
| `check-preview-credentials.mjs` | Refuses `npm run preview` when `DEEPSEEK_API_KEY` is unset, so the live lane never silently falls back to replay. | first step of `npm run preview`; also imported by `run-preview.mjs` |

## Build

| File | Does | Trigger |
| --- | --- | --- |
| `generate-typert.mjs` | Analyze the Host face under `packages/agent-team/src/` and emit the Typert Host/Remote artifacts into `packages/agent-team/lib/`. | `npm run generate:typert` |
| `clean-build-outputs.mjs` | Remove the package `lib/` output directories. | `npm run clean:build-outputs` (first step of `build`) |
| `build-client.mjs` | Build the Client bundle with Harness `tsdown`. | last step of `npm run build` |
| `ci-harness-cache.mjs` | Pack and restore the sibling Harness checkout's gitignored build outputs (`lib/`, native host addons, `.dsh-build`) into one CI cache archive. | `.github/workflows/ci.yml` |

## Browser acceptance, previews, and dev tools

| File | Does | Trigger |
| --- | --- | --- |
| `run-browser-test.mjs` | Keyless browser acceptance: clears the run's screenshot directory once, stages a shared built-bundle template in a temporary directory, and renders scenarios under the Harness checkout's `apps/web/tests`. Runs Chromium lane batches, validates screenshot evidence, and removes the staged files. | `npm run test:browser` or `npm run test:browser -- --deep` |
| `run-preview.mjs` | Live-model preview lane: renders `team-ui.preview.ts` into the harness through `preview-lane.mjs`. | `npm run preview` |
| `run-ui-preview.mjs` | Keyless UI preview lane: renders `team-ui.ui-preview.ts` into the harness through `preview-lane.mjs`. | `npm run preview:ui` |
| `audit-ui-parity.mjs` | Static design-language audit of the Team Client CSS/TSX against `docs/frontend-design/principles-and-language.md`; run after visible-UI changes and DSH upgrades. | `node scripts/audit-ui-parity.mjs` |
| `verify-desktop-strip-boot.mjs` | Desktop-strip boot verification: simulates a stripped installer, then round-trips a record through the `agent_team` sqlite route. | `node scripts/verify-desktop-strip-boot.mjs` |
| `session-trace.ts` | Read-only member Session navigator (`list`, `timeline`, `read`, `event`): resolves current Member → Session addresses from the Team ledger and reads canonical events through Harness. Not a historical-corpus exporter. | `node --import tsx scripts/session-trace.ts list --home <dsh-home>`; use `timeline <member>`, `read <member> <seq>`, or `event <member> <seq>` to inspect a Session. |
| `team-trial-metrics.ts` | Folds normalized ledger operations from an empty projection, attributing notification candidates using Project ownership and Thread following at event time. Counts a reply once for a mentioned follower and includes Task reminders in owners' daily totals. Pass a SQLite backup copy: the CLI opens the supplied path read-only but does not verify it is a copy. Checked by `packages/agent-team/tests/team-trial-metrics.spec.ts`. | `node --import tsx scripts/team-trial-metrics.ts <ledger-copy.sqlite> [--json]` |
| `team-performance/` | Team performance evaluation suite: bundle/Host/member-activation/member-activation-batch/member-resume/tool/read-reply/notification-retry/collaboration/session-fold/session-replay-jsonl/ledger baselines, real-profile usage summary, scale matrix, result comparison, Chromium loading, and ordered post-commit notification queue semantic probes. It writes manifests, JSONL samples, summaries, and semantic reports under `artifacts/team-perf/`; usage summary reads an explicit SQLite copy and prints counts only. | `DSH_BENCH_TEAM=1 npm run bench:team` / `npm run bench:team:matrix` / `npm run bench:team:compare -- <before> <after>` / `npm run bench:team:usage -- <ledger-copy.sqlite>` / `npm run bench:team:browser` / `DSH_BENCH_TEAM=1 npm run bench:team:semantics` |
| `hoplite-setup.sh` | Hoplite sandbox setup: steps 1–5 of `docs/development/environments-and-install.md` § sandbox; step 6 is the Hoplite `check` script. | run in the sandbox/CI environment |

## Browser journey templates (rendered into the harness by their runner)

| File | Does | Consumer |
| --- | --- | --- |
| `e2e/` (`support.ts` + `*.e2e.ts` lanes) | Keyless browser journey scenarios. `support.ts` owns shared scenario boot and bundle installation: it links the acceptance template or stages a fallback copy and returns the installed path and temporary home. It does not clear run screenshots. See the [lane catalog](../docs/development/e2e-lanes.md). | `run-browser-test.mjs` renders the lanes and support; `team-performance/run-team-browser-performance.mjs` also renders support for the benchmark. |
| `team-ui.preview.ts` | Template for the live-preview lane. | rendered by `preview-lane.mjs` for `run-preview.mjs` |
| `team-ui.ui-preview.ts` | Template for the keyless UI-preview lane. | rendered by `preview-lane.mjs` for `run-ui-preview.mjs` |

## Internal helper modules (no npm entry; imported)

| File | Does | Imported by |
| --- | --- | --- |
| `gate-paths.mjs` | Shared repository root, `--root` resolution, and slash-normalized diagnostic paths. | `check-comments.mjs`, `check-core-skills.mjs`, `check-docs.mjs`, `check-scratch.mjs`, `check-version-consistency.mjs` |
| `gate-markdown.mjs` | Reads local Markdown link targets as paths and fragments. | `check-core-skills.mjs`, `check-docs.mjs` |
| `harness-dir.mjs` (+ `.d.mts`) | Single source of truth for which sibling harness checkout scripts, tests, and facades resolve against (`DSH_HARNESS_DIR` → `.generated-harness` marker → default `deepseek-harness`). | build-client, generate-typert, sync-paths, run-browser-test, preview-lane, run-team-browser-performance, audit-ui-parity, link-harness-packages, session-trace, `vitest.config.ts`, client `tsdown.config.ts`, and the specs `harness-dir.spec.ts` / `sidebar-panel-list.spec.ts` |
| `dsh-peers.mjs` (+ `.d.mts`) | The `@deepseek-ai/dsh-*` peer-range predicate: those ranges must reduce to exactly one DSH generation. | `check-public-baseline.mjs`, `packages/agent-team/tests/shipping.spec.ts` |
| `public-baseline-statement.mjs` (+ `.d.mts`) | Parses the certified-baseline token from one public surface. | `check-public-baseline.mjs` (+ `public-baseline-statement.spec.ts`) |
| `browser-evidence.mjs` (+ `.d.mts`) | Reads a finished browser run's screenshots and refuses missing, truncated, or empty-directory evidence, including a promised desktop or 390×844 viewport width with no screenshot. | `run-browser-test.mjs` (+ `browser-evidence.spec.ts`) |
| `browser-runner.mjs` (+ `.d.mts`) | Parses runner CLI flags (`--list`, lane filters, vitest flags), defines `LANE_ALIASES`, reads contracts from `docs/development/e2e-lanes.md`, and builds structured/stdout run summaries. | `run-browser-test.mjs`, `check-e2e-docs.mjs`, `browser-runner.spec.ts` |
| `harness-staging.mjs` | Renders a template into a staged Harness test (quoting substituted paths for single-quoted literals) and spawns/awaits Harness commands with the Windows `.cmd` shell fallback. | `preview-lane.mjs`, `team-performance/run-team-browser-performance.mjs` |
| `preview-lane.mjs` | Stages one preview template as a Harness web e2e test and runs it until stopped; a SIGTERM exit counts as a normal stop. | `run-preview.mjs`, `run-ui-preview.mjs` |
| `standard-decorators.ts` | Vite pre-transform plugin for standard (TC39) decorators before esbuild sees them. | `vitest.config.ts` |
| `link-harness-packages.mjs` | Links scoped Harness workspace and vendor packages, plus the Team bundle itself, into Team's `node_modules` for on-disk preset resolution. | local setup, `hoplite-setup.sh`, and Linux/Windows CI |
| `slim-browser-remote.mjs` | AST transform stripping LLM-only `jsonSchema`, `.describe()`, `description`, and `sourceLocation` metadata from the browser copy of `packages/agent-team/lib/typert.remote-client.js` while keeping all normal, strict, and result Zod validators intact. | `packages/client-agent-team/tsdown.config.ts`, `packages/client-agent-team/tests/slim-browser-remote.spec.ts` |
| `isolate-dsh-home.setup.ts` | Vitest setup that gives each test file its own throwaway `DSH_HOME`. | `vitest.config.ts` setup files |
