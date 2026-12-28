# DSH Release Compatibility Certification

English | [中文](dsh-release-compatibility.zh.md)

This document defines the fixed process for certifying an external `dsh-agent-team` bundle against new DeepSeek Harness (DSH) releases. A DSH version is supported only after installation, composition, and runtime have been proven. A DSH release triggers certification; it does not automatically trigger a Team release.

This is not a Team behavior specification. Team behavior is defined by `packages/` source and tests; the DSH interface is defined by the adjacent Harness checkout's source, tests, and published packages.

## 1. Triggers

Run certification when any of the following occurs:

- DSH publishes a stable or prerelease version.
- Team adds, changes, or removes a dependency on a DSH Host, Remote, Client, slot, preset, Session, Workspace, or Storage capability.
- A user reports installation, startup, or Team-mode failure on a DSH version.

Documentation-only DSH changes that do not alter the certified range do not require certification.

## 2. Version facts and support rules

### 2.1 Team and DSH versions

The Team bundle evolves independently according to Team changes. It does not mechanically follow DSH: existing peers may already cover a candidate; Team fixes may ship without a DSH release; and one DSH release may require several Team fixes or none.

DSH compatibility is expressed by peerDependencies in the root `package.json` and by the certified baseline here, not inferred from the Team bundle version. A compatibility-only range change still requires a new Team bundle because users obtain the new manifest from a published package.

### 2.2 The single version basis

Certify an immutable GitHub release tag, such as `dsh-v0.1.1-rc.2`, together with the same set of npm packages published by that tag. Record the tag, date and release notes, `@deepseek-ai/dsh` version, directly peered DSH packages, and whether installation resolves exactly one DSH dependency set at that version. Never use npm `latest` to identify the newest DSH; prereleases may be on `next`.

### 2.3 npm prerelease ranges

Prerelease ranges are not ordinary continuous intervals. For example, `>=0.1.0-rc.8 <0.2.0` does not match `0.1.1-rc.2`: a comparator containing `0.1.0-rc.8` enables prereleases on that same `0.1.0` baseline only.

Do not infer compatibility from a shared major version or hide unverified versions behind a broad range. Only when a candidate falls outside current peers and certification passes should all `@deepseek-ai/dsh-*` peerDependencies be moved together to the new version line and a new Team bundle be published. The result must resolve without nested old DSH packages.

### 2.4 Dist-tags follow the host line

A bundle is usable only on a host that can install it. A default install of the bundle resolves npm `latest`, while a default install of DSH resolves DSH's own `latest`, which may lag `next` by a whole candidate.

So `latest` may name a bundle only while that bundle's declared range admits the version DSH's `latest` resolves to. When certification raises the lower bound past it, publish under `next` and leave `latest` on the last bundle whose range still admits it.

Re-point `latest` once DSH's own `latest` reaches the certified line. Decide this from the registry, never from the host you happen to run.

## 3. Certification process

### 3.1 Discover and assess

1. Run `gh release list --repo deepseek-ai/deepseek-harness` to identify the latest release tag and notes.
2. Compare the previous certified tag's commits and changed files with the candidate.
3. Review the consumed surface first: Host (Agent, preset, Session, Workspace, Storage, Sandbox); Remote (Typert protocol and API remotes); Client (runtime, loader, slots, sidebar, layout, conversation, workspace, locale); and Team preset (tools and permissions).
4. Classify changes as unrelated, regression-required, or possibly incompatible. For suspected incompatibility, identify the upstream public interface and this repository's call site; release notes alone are insufficient.

### 3.2 Isolated certification environment

Use an independent checkout at the candidate tag, not the everyday `../deepseek-harness` checkout:

```text
Daily development
├── deepseek-harness/
└── dsh-agent-team/

Temporary certification
├── deepseek-harness-<tag>/
└── dsh-agent-team-compat-<tag>/
```

Build the certified Harness checkout first so Team TypeScript facades point at its declarations. Do not reuse old `lib/` or `node_modules`; that can conceal declaration or runtime incompatibility.

In that checkout run `pnpm install --frozen-lockfile` and build it: `pnpm run build:lib`, `pnpm run build:native-system` for the native system addon the tests load, and `pnpm run build:web` for the browser lane's `apps/web/dist`.

In the isolated Team copy, install dependencies and point all commands at the candidate Harness. The link script creates package links and the Team self-link from the selected checkout; do not copy links from daily development.

```sh
export DSH_HARNESS_DIR=deepseek-harness-CANDIDATE
corepack pnpm install --frozen-lockfile
node scripts/link-harness-packages.mjs
node scripts/sync-paths.mjs
npm run generate:typert
npm run typecheck
```

Replace `CANDIDATE` with the checkout's directory suffix and keep using the same shell for certification. Typert output must be stable. Review generator output and the Remote contract before changing Team source; never hand-edit `packages/agent-team/lib/typert.*`.

### 3.3 Automated verification

Run the narrow tests for the changed surface, then at least:

```sh
npm run build        # the suite's preset rows load each package's lib/, not src/
npm test
npm pack --dry-run
git diff --check
```

The following evidence is required:

| Capability | Required conclusion |
| --- | --- |
| Host recovery | Team ledger, Member creation, suspension, resume, and removal work under JSON and SQLite. |
| Preset isolation | `team-member` mounts; ordinary Sessions receive no Team tools or guidance. |
| Remote | Host face generates and Client mounts the generated Remote. |
| Client slots | Enter, leave, and restoration of the three Team shadows work; `sidebar.workspaces.directoryFlow` is not redeclared. |
| Publication layout | A packed root bundle installs through a real profile without source symlinks. |

### 3.4 Browser composition

Any bundle, Client module, Remote activation, slot, or DSH Client package change requires:

```sh
npm run test:browser -- --deep
```

Run it against the candidate Harness checkout and verify ordinary DSH → Team mode → ordinary DSH restoration. Cover Remote mounting, Team entry/reload/exit, existing Project/Thread/Member flows, 390×844 layout, keyboard focus/dialogs, and absence of Team tools, guidance, and UI in ordinary Sessions. Handle browser output as described in `development/generated-and-seams.md`; do not commit routine screenshots or temporary Harness tests.

### 3.5 Dependency graph installation

When the candidate is outside current peers, resolve an installation in an empty directory using the candidate DSH and updated packed Team bundle. Confirm there is no peer conflict, every Team DSH peer is satisfied, no second old DSH set is pulled in, and the real published-layout profile passes browser verification.

### 3.6 Upgrade viability

Sections 3.3–3.5 all build their evidence from **newly created** Sessions, which are written in the candidate's native format and never traverse a released-format migration.

Two failure classes are therefore invisible to them, and both have shipped: a Member preset row whose config no longer matches its plugin schema (runtime-only), and released artifact content that the candidate's migration audit refuses.

Add both checks whenever the candidate changes the Session format, the message-source vocabulary, or any shipped preset row:

- **Existing-history upgrade.** Take a profile that already holds Member Sessions written by the previous certified line — including at least one rolled-over generation — and open them under the candidate. Every one must load; a refusal is a release blocker, not a data problem, because the audit is fail-closed and leaves the source artifact unchanged. Record the artifact count checked and the result per artifact.
- **Published-bundle viability.** Determine whether the **currently published** Team bundle still functions on the candidate DSH, not just the candidate bundle. Install the published version against the candidate in an empty directory, boot it, and exercise Member creation. This decides release urgency. When `latest` has already moved to the candidate, an incompatible published bundle breaks new installs outright, which makes the round release-blocking rather than routine.

A custom Session message source kind is the durable trap behind the first check. `@deepseek-ai/dsh-llm` documents `MessageSourceMap` as merge-extensible, but the released-format migration audit admits a closed, build-static list of source kinds, so a plugin that adds one writes logs that a later format generation refuses wholesale.

The trap has a second half: the audit also pins a `plugin` source's members to `kind`, `plugin`, `form`, `sections`, and `summary`, so re-opening the same payload under the admitted kind still fails on any bespoke envelope field.

Both halves are fail-closed and report different errors, so certification evidence must exercise the sources the package actually produces, not just the kind they declare.

Encode plugin semantics in the admitted shape instead: structured payload as named `{ name, text }` sections under `form: 'snapshot'`, a human-readable one-liner as `summary` under `form: 'notice'`, and any further prose in the model-facing body, which is unconstrained.

A section's `text` is the plugin's own string and is read back verbatim, so encode a list as JSON rather than as a delimiter-joined string. A path or name may itself contain the delimiter, and the split then recovers different values than were written.

There is no general slot for extra members — the upstream `compact` plugin obtained one only by special-casing its plugin id — so a plugin that needs bespoke members must request that upstream.

### 3.7 Competing Team implementations

The Harness ships an Agent Teams feature of its own: `@deepseek-ai/dsh-agent-team` and its model-facing tool plugin `@deepseek-ai/dsh-tool-agent-team`, mounted unconditionally by the base bundle (`packages/bundle/base/cordis.patch.yml`, `maxTasks: 256`).

DSH `0.2.2-rc.2` renamed them from the `dsh-experimental-agent-team` / `dsh-experimental-tool-agent-team` pair that shipped as separate experimental profile bundles, so the feature is no longer experimental and every `0.2.2` profile carries it.

It is a competing Team implementation, not an extension point this bundle builds on. Alongside DSH's subagent control tools (`send_message`, `list_agents`, `wait_agent`, `interrupt_agent`), it registers its own shared-task tool family (`team_task_create`, `team_task_get`, `team_task_list`, `team_task_update`) and carries its own tasks, store, and client panel.

Of this bundle's twenty tools, `team_view`, `team_inbox`, `team_thread`, `team_message`, `team_task`, `team_attention`, `team_dm`, `team_subscription`, `team_reminder`, `team_switch_workspace`, and `team_worker` are registered inside its `team-member` preset.

The other nine serve the Team manager: the read-only `team_overview` and `team_models` pair, plus the `member_create`, `project_create`, `project_owner`, `project_update`, `member_update`, `member_state` and `member_workspace` writes, all registered only inside the isolated `team-manager` preset, which no ordinary session composes.

Certification therefore runs in a profile where both official rows are live, and the two implementations stay apart by the preset boundary rather than by absence: this bundle's registry, preset, and tool family live inside its own isolated group, while an ordinary session keeps composing the host's `standard` preset with the official family.

Mixing the two families in one session, or mounting this bundle's rows twice, is **unsupported**: two Team authorities would write the same conceptual objects with no shared authority or naming rule between them.

Choose one Team profile per profile.

Member tool-policy tests mount the real official Team service and tool plugin before or after Member activation. Members complete model turns using only declared tools, deny official tool calls, and resume while the plugin stays enabled. Ordinary Agents retain the official tools and identity.

The required `subagent:identity` context — and `team:policy` when official Team mode is enabled on the root Session — still reach Members. A complete mixed-profile coexistence run has not been certified; these tool checks do not establish general plugin compatibility; [Tools and preset](architecture/tools-and-preset.md) records the local filtering limits.

## 4. Results and release gates

| Result | Action |
| --- | --- |
| Candidate is within current peers and all checks pass | Record the certified baseline and evidence; do not change the manifest or publish Team. |
| Candidate is within current peers, but a breaking host change inside that range makes the peers admit a line the bundle no longer runs on | Move the peers to the candidate as well, and hold the publish until npm carries it: a published version must never declare a line it cannot install on, nor claim support for one it broke on. |
| Candidate is outside current peers and all checks pass | Atomically update all DSH peers, compatibility docs, and Team version; verify the dependency graph and publish. |
| Any check fails | Do not widen peers or publish; record and handle under section 5. |

A peer expansion requires source assessment, passing Typert generation, typecheck, tests, build, pack checks, real browser composition, a conflict-free dependency graph, consistent compatibility wording in `package.json`, architecture/development docs and README, and no temporary material committed. Never widen a range before verification.

## 5. Failure handling

- **Only npm peer conflict:** do not claim support; revise the peer-range strategy and resolve again.
- **Typecheck or Typert failure:** locate the upstream interface change and Team call site, change Team source/tests, and repeat certification.
- **Browser composition failure:** isolate Client module, Remote, slot, and ordinary DSH restoration boundaries; do not bypass with private shipped UI or compatibility fallbacks.
- **Session or Storage recovery failure:** check for an announced persistence-format change; do not add silent Team ledger compatibility reads or fallback.
- **Insufficient public upstream API:** choose a maintainable bundle-owned design or propose a separate Harness contract change; do not change Harness shipped defaults to accommodate Team.

Record candidate tag, symptom, affected interface, reproduction command, and next step. Do not turn an unverified inference into a compatibility claim.

## 6. Current baseline

The current certified baseline is DSH `0.4.0-rc.1`; the paragraphs below preserve the history that produced the preceding baselines.

The DSH peers state exactly that certified line, `>=0.4.0-rc.1 <0.4.1`. The same bounds apply to `engines.dsh`. Later builds require separate verification.

The removed `@deepseek-ai/dsh-invariants` peer likewise left with the registry row it named when the invariant companion began validating on its own.

Team's direct runtime dependencies are `@botiverse/oar`, `yaml`, and `zod`, listed separately from the Harness peers. The Worker runtime uses OAR for engine execution and observation.

`zod` carries an exact pin (`4.6.6`), not a range. Typert generation puts this bundle's packages inside the host workspace for type analysis, and the DSH `0.4.0-rc.1` bundle declares that same exact version; a caret range there resolves a second copy and splits `ZodType` into two incompatible declarations. A zod patch therefore moves this pin deliberately, on the round that certifies the host carrying it, instead of drifting in through a caret.

The vendored SQLite backend originated at `0.2.2-rc.1`. The byte-compatibility tests compare it with `@deepseek-ai/dsh-storage-sqlite` pinned to `0.4.0-rc.1` as a development dependency.

The `0.1.5-rc.1` baseline this replaced was certified over Typert generation, full typecheck, 499 tests (1 skipped), build, pack checks, lint, and real browser composition with published-layout installation, Remote mount, Team entry/exit, and ordinary DSH restoration, on peers `>=0.1.5-rc.1 <0.1.6`. `0.1.5-rc.2` was certified on those same peers with no manifest change.

The bundle's dependence on that line is structural rather than incidental. A candidate that changes any of the following is a peer-range change, not a patch:

- The root `main` slot is registered as a keyed entry (key `conversation`, priority `-100`) and rendered through `renderSlot('main', {}, { entryKey: 'conversation' })`.
- Sessions are reached through the handle API (`open(id, 'read')` + `read()` + `close()`, with `stat()` returning header snapshots).
- The member preset's `dsh-persona` row carries its config under `prefix`.
- The `team-member` preset is declared as a `@deepseek-ai/dsh-agent-preset` row beside its `@deepseek-ai/dsh-agent-preset-registry`, inside the Team's own `isolate` group.
- Every durable message source the bundle writes carries its producer's own kind; the retired `{ kind: 'plugin', plugin: … }` wrapper is refused at write time.

Preset composition has no compile-time or unit-test guard: the member specs compose a synthetic preset, so a row whose config no longer matches its plugin schema surfaces only in the real browser journey. Every Member fails to activate with `preset "team-member" failed to mount: … $.prefix missing required value` while typecheck, unit tests, and build stay green.

Treat `npm run test:browser` as the certification gate for shipped preset rows.

Section 3.6 closes a blind spot in the checks above: they build their evidence from newly created Sessions, which never traverse a released-format migration.

A migration refusal is fail-closed and leaves the source artifact byte-identical, so the effect is unreadable Sessions rather than damaged data; an incompatible published bundle is equally invisible to installation checks, surfacing only when a Member is created.

Both classes are release-blocking while npm `latest` points at the candidate.

Existing-history upgrade viability was measured, not assumed. The `0.1.5` candidate's closed source-kind audit refused every Member artifact the released line wrote. The startup repair pass the bundle then carried repaired 44 refused artifacts across this machine's full store, left 6 untouched for structural Session defects, wrote no byte into any pre-existing artifact, and published nothing on a second walk.

### DSH 0.1.7-rc.1

DSH `0.1.7-rc.1` is certified and moves the baseline. Every `@deepseek-ai/dsh-*` peer moved together from `>=0.1.5-rc.1 <0.1.6` to `>=0.1.7-rc.1 <0.1.8`, because a comparator enables prereleases only on its own base tuple and the old range reached no `0.1.6` or `0.1.7` cut. The removed `@deepseek-ai/dsh-agent-presets` peer left with the package it named.

Two upstream contract changes drove the round, and both required source adaptation:

- **The preset system was replaced.** Filesystem preset discovery through `@deepseek-ai/dsh-agent-presets` (`roots`/`trust`) is gone; presets are now rows — a host-level `@deepseek-ai/dsh-agent-preset-registry` plus one `@deepseek-ai/dsh-agent-preset` declaration row per preset (`config: { id, plugins }`).
- **The Team's rows moved with it.** `cordis.patch.yml` now declares the registry (`default: team-member`) and the `team-member` definition row inside one `isolate: { agentPresets: true }` group. The retired roster's entry list is inlined verbatim as `config.plugins` — including both `!!js` platform expressions, because a preset keeps child expressions deferred until their own plugins activate.
- **No Host call site moved.** The `agentPresets` service surface is unchanged; `preset-roster.ts` and the `preset/` directory were deleted rather than rewritten, and the browser-lane overlay carries the same rows.
- **Session format V4 requires producer-owned message sources.** The jsonl write path refuses `{ kind: 'plugin', plugin: … }` with `format v4 message requires a producer-owned source kind`, so the bundle's nine write sites now write their three producer ids as kinds.
- **Released V3 history needs no rewrite on disk.** The read-time conversion renames each wrapper to `plugin:<producer>` and preserves `form`/`sections`/`summary`. The read side recognizes both shapes for all three ids by exact identity, never by a `plugin:` prefix test, because the same log carries third-party rows.

The startup repair pass (`session-remediation.ts`) was removed in the same change, with Human approval. What it published was precisely the wrapper V4 refuses at write time, so keeping it would manufacture unreadable files, and the pre-0.1.5 kinds it targeted are refused by the released v2→v3 chain before the read-time conversion runs. A deterministic `session-refused` activation now reports the same failure on every restart instead of healing it.

One further change required no bundle source edit: rc.1 redrew `IconUserOutlineArtwork` onto a half-pixel grid without renaming the symbol or changing its wrapper, so the `settingsAction` icon's `data-content` fingerprint moved `612cfab9` → `68b4b343`.

### DSH 0.1.7-rc.2

DSH `0.1.7-rc.2` is certified on the same peers with no manifest change. The candidate falls inside `>=0.1.7-rc.1 <0.1.8`, so section 4 records a baseline instead of a peer move, and every version spot keeps naming the range's lower bound. Tag `477b4f42` (2026-09-24) was certified before npm carried it: at certification time `next` still pointed at `0.1.7-rc.1`.

No symbol this bundle imports was removed or renamed. Inside the peered packages the delta is 213 non-documentation files, concentrated in the shipped Client surface the bundle composes into (`ui-primitives` 55, `ui-conversation` 22, `ui-workspace` 15). `session-format-catalog`, `session-persistence`, and the Typert protocol changed only their manifests, so section 3.6 is not re-triggered.

Two upstream changes stopped at the test fixtures, and neither moved bundle source. The shipped layout and sidebar now inject a `shortcuts` service, so the takeover bench provides the empty catalog and no-op registrer both parents require.

The sidebar's own markup also moved: `data-window-drag` on the logo row, and the new-session icon and label rewrapped in a mask/content pair. The round folded both onto one shape in its container snapshot, which had to hold on every cut inside the certified range; that snapshot was later deleted with the suite's non-essential tests, since it only restated upstream chrome and caught nothing the role-based assertions miss.

Evidence on the certified tree: `npm run typecheck`, `npm test` (741 passed, 1 skipped), `npm run lint`, `npm run build`, `npm pack --dry-run` (251 files), and `npm run test:browser` (4 journeys).

### DSH master 21638c5631 (0.2.0 pre-release sync)

This is a pre-certification, not a baseline. Upstream merged its unreleased plugin-ecosystem line into `master` without a tag: at the frozen commit `21638c5631` (2026-09-27, `Merge PR #5282`, 155 commits after `dsh-v0.1.7-rc.2`) `apps/cli` still declares `0.1.7-rc.2`, and no `dsh-v*` tag exists after rc.2.

Section 2.2's basis is an immutable tag together with the npm packages it published, and this candidate has neither, so nothing moved. The baseline stays `0.1.7-rc.1`, every version spot keeps naming its lower bound, the CI harness tag is unchanged, and the peer move waits for a tagged `0.2.0`.

Certification ran anyway, to learn early whether that line breaks the bundle. It does not: no imported symbol was removed or renamed, and no bundle source changed. The one required change is generated — `node scripts/sync-paths.mjs` against the candidate absorbs 13 new upstream path aliases (507 Harness mappings) — and it stays uncommitted, because the committed facades must keep matching the baseline tag that CI regenerates them from.

Confirmed ignorable:

- `SessionRow.displayTitle` semantics (the bundle renders no session row), and the optional `onCreated` on fork.
- Optional `focusDelayMs` and the new `pointerModality` export in `ui-primitives`; `submit(mode, source?)` in the input contract, which `TeamComposer` does not consume.
- The `productAnalytics` service, left disabled in the web composition.
- The `otel` row in `bundle/base` and the desktop-only telemetry rows in `bundle/web-app` that replace the disabled `time-context`/`schedule`/`ui-schedule` rows; the bundle mounts its own member time context instead.
- `ui-sidebar/SidebarRoot.tsx` is untouched, so the panelList anchor the bundle's pinning test holds on still exists.

Section 3.6 is not re-triggered: `session-persistence` and `session-format-catalog` source is unchanged (only `session-telemetry*` moved), no source-kind or write-path rule changed, and every shipped preset row the bundle mounts has zero source changes.

Evidence on the frozen tree: `npm run typecheck`, `npm test` (778 passed, 1 skipped), `npm run lint`, `npm run build`, `npm pack --dry-run` (260 files), `git diff --check`, and `npm run test:browser` (5 journeys).

At certification time npm `latest` and `next` both pointed at `0.1.7-rc.2`, and `alpha` at `0.1.7-alpha.2`.

### DSH 0.2.0-rc.1

DSH `0.2.0-rc.1` is certified and moves the baseline; it is the tagged release the pre-certification above was waiting for. Tag `4878cdab` (2026-09-28) sits 261 commits after `dsh-v0.1.7-rc.2` and carries `21638c5631` in its history, and the root and `apps/cli` manifests declare `0.2.0-rc.1`.

At certification time npm `next` already pointed at it while `latest` still pointed at `0.1.7-rc.2`, so the round was not release-blocking.

The candidate falls outside `>=0.1.7-rc.1 <0.1.8` — a comparator enables prereleases only on its own base tuple, so that range reaches no `0.2.0` cut. Section 4 therefore requires the atomic move: all 45 DSH peers to `>=0.2.0-rc.1 <0.2.1`, the CI harness tag to `dsh-v0.2.0-rc.1`, the Hoplite tag, and every wording spot that names the range.

The declared range decides whether the bundle mounts at all. `loadProfileDirectory` evaluates each bundle manifest through `evaluatePluginCompatibility`, and a bundle whose peers do not admit the running Host goes into `skippedBundles`.

Each start prints one stderr line per skipped bundle — `dsh: skipping profile bundle "<name>": <reason>` — and for a peer mismatch that reason carries the compatibility warning that names the plugin manager and `dsh plugin allow-version`. Under the old range the candidate mounted nothing — all five browser journeys failed on an absent Host service and an absent Client module — which is the range gate, not a source incompatibility.

No imported symbol was removed or renamed, and no bundle source changed. Inside the peered packages the delta is 680 non-documentation files, concentrated in the shipped Client surface this bundle composes into (`ui-chat` 34, `ui-primitives` 22, `ui-settings-account` 20, `ui-workspace` 17).

Section 3.6 is not re-triggered: `session-persistence` and `session-format-catalog` changed only their manifests, the Session-side source changes are `session-telemetry*` and `session-log-deepseek`, and every shipped preset row this bundle mounts has zero source changes.

The five slot seats the Client mounts (`sidebar.workspaces`, `main`, `sidebar.settings`, `sidebar.footer.action`, `settings.section`) appear in no changed line, and `ui-sidebar/SidebarRoot.tsx` is untouched, so the panelList anchor the pinning test holds on still exists.

One peer-move trap sits outside the version gate: `packages/agent-team/tests/shipping.spec.ts` pins the range literal five times and `check:versions` does not read it, so the first `npm test` on the moved tree failed exactly there while every version spot already agreed. A peer move updates that spec in the same commit.

Evidence on the certified tree: `npm run typecheck` (508 Harness mappings), `npm test` (778 passed, 1 skipped), `npm run lint`, `npm run build`, `npm pack --dry-run` (260 files), `git diff --check`, and `npm run test:browser` (5 journeys).

Section 3.5 resolves a single DSH generation: 278 `@deepseek-ai/dsh-*` copies, every one at `0.2.0-rc.1`, with no second set behind anything the bundle loads at runtime.

The trailing declared range is closed: `@wowyuarm/dsh-context-continuity@0.1.6` declares its seven `@deepseek-ai/dsh-*` peers as `>=0.2.0-rc.1 <0.2.1`, and this bundle requires `^0.1.6`, so a tree that resolves this manifest installs one DSH generation.

`0.1.5` still declared `>=0.1.7-rc.1 <0.1.8`, so npm satisfied that unsatisfiable declared peer by nesting `@deepseek-ai/dsh-session-projection@0.1.7-rc.2` (120 KB) under the bundle and printing `ERESOLVE overriding peer dependency`; the install still exited 0.

Nothing loaded that copy: the engine's only reference to the package is a type-only import, this bundle never names it, and the engine is a library rather than a profile bundle, so its peers never reach `evaluatePluginCompatibility`.

The dependency floor moves with the engine, so a lockfile still holding `0.1.5` cannot keep the older declaration alive. The engine's own range now admits the `0.2.0` line too, so installing it at the root of a `0.2.0-rc.1` profile no longer meets a range that excludes the host. The engine's move ships in the same window as this line, because an engine naming `0.2.0-rc.1` puts a stray copy of that generation into trees still on `0.1.7-rc.2`.

### DSH 0.2.0-rc.2

DSH `0.2.0-rc.2` is certified on the same peers with no manifest change. The candidate falls inside `>=0.2.0-rc.1 <0.2.1`, so section 4 records a baseline instead of a peer move, and every version spot keeps naming the range's lower bound.

Tag `639ed01` (2026-09-29) sits 187 commits after `dsh-v0.2.0-rc.1`. At certification time npm `next` already pointed at it while `latest` still pointed at `0.1.7-rc.2`, so the round was not release-blocking.

No symbol this bundle imports was removed or renamed. Inside the 45 peered packages 86 files changed, 45 of them `package.json`: nine peers changed real source, and the other 35 changed nothing but their manifest.

Those nine are the shipped Client surface this bundle composes into — `ui-primitives` 9, `ui-conversation` 3, `ui-settings-general` 3, `ui-workspace` 2, `ui-sidebar`, `ui-renderer`, `api-remotes` — plus `tool-bash` and `tool-pwsh`, one file each.

Its two widest Client changes are additive. `ui-primitives` exports `MenuGroup` and `observeStickyMenuGroups` on top of its existing surface, and `api-remotes` adds a `@deepseek-ai/dsh-user-questions/remote` import to its Client entry.

Section 3.6 is not re-triggered: `session-format-catalog`, `session-persistence`, `session-telemetry`, and `agent-preset-registry` changed only their manifests, and `agent-preset`'s only non-manifest change is a shipped skill reference document.

`ui-sidebar/SidebarRoot.tsx` is touched — the non-darwin new-session button loses its `Tooltip` wrapper — but the `panelList` anchor the bundle's pinning test holds on still exists at line 280.

Evidence on the certified tree: `npm run typecheck` (509 Harness mappings), `npm test` (776 passed, 1 skipped), `npm run lint`, `npm run build`, `npm pack --dry-run` (263 files), `check:artifact`, `git diff --check`, and `npm run test:browser` (5 journeys).

Section 3.5 resolves a single DSH generation: 278 `@deepseek-ai/dsh-*` copies, every one at `0.2.0-rc.2`, with no nested copy and no peer-conflict warning.

The published `0.2.0` bundle was installed against the candidate and booted from a real profile: 278 DSH copies all at the candidate, 188 composed rows, no skipped bundle, and its Client module served at 654,554 bytes.

The certified baseline advanced to this candidate on 2026-09-29, after the certification rather than as part of it. The operator moved all 45 DSH peers to `>=0.2.0-rc.2 <0.2.1`, with the CI harness tag and the Hoplite tag to `dsh-v0.2.0-rc.2` and every wording spot that names the range.

The move narrows the declared line to `0.2.0-rc.2` and later. The published `0.2.0` tarball keeps its wider `>=0.2.0-rc.1 <0.2.1` declaration, so only a later release refuses a host still on `0.2.0-rc.1`.

### DSH 0.2.1-rc.2

DSH `0.2.1-rc.2` is certified on a moved peer line, `>=0.2.1-rc.2 <0.2.2`, shipped as Agent Team `0.2.4`. The candidate falls outside `>=0.2.0-rc.2 <0.2.1`, so this round moves all 43 DSH peers rather than recording a baseline in place.

Tag `687f282e` (2026-10-17) sits 1,925 commits after `dsh-v0.2.0-rc.2`. At certification time npm `next` already pointed at it while `latest` still pointed at `0.2.0-rc.2`, so the round was not release-blocking.

No symbol this bundle imports was removed or renamed. The shipped Client surface this bundle composes into changed additively: `ui-primitives`, `ui-conversation`, `ui-sidebar`, `ui-renderer`, and `api-remotes` gained exports and hooks, and `ui-sidebar`'s `panelList` anchor the bundle's pinning test holds on still exists.

Section 3.6 is not re-triggered by a format change: `session-format-catalog` changed only its manifest, and `session-persistence` adds an optional `formatStatus` field to its snapshot type. Both are additive, and no released artifact content is refused.

The engine keeps its own declaration across this release. `@contexera/dsh-context-continuity@0.4.1` declares nine DSH peers as `>=0.2.0-rc.1 <0.2.1`, which does not admit a 0.2.1 host; the engine's own range moves on its own cadence, and a peer mismatch is an install-time warning that blocks neither install nor boot.

Evidence on the certified tree: `npm run typecheck` (514 Harness mappings), `npm test` (1135 passed, 1 skipped), `npm run lint`, `npm run build`, `npm pack --dry-run` (288 files), `check:artifact` (49 runtime relative imports resolved), and `npm run test:browser` (6 journeys).

The CI run on the release commit is green on both lanes; `check:public-baseline` is red until this release updates the pinned discussion body, which happens at publish time by design.

### DSH 0.2.1-rc.3

DSH `0.2.1-rc.3` is certified on the same peers with no manifest change, shipped as Agent Team `0.2.5`. The candidate falls inside `>=0.2.1-rc.2 <0.2.2`, so section 4 records a baseline instead of a peer move, and every version spot keeps naming the range's lower bound. At certification time npm `next` already pointed at the candidate while `latest` still pointed at `0.2.1-rc.2`, so the declared line keeps admitting the host a default install actually resolves.

Tag `1f81c047` (2026-10-23) carries 640 changed files against `dsh-v0.2.1-rc.2`. No symbol this bundle imports was removed or renamed.

The three Client slot contracts this bundle composes into — `ui-conversation`, `ui-sidebar`, and `ui-sidebar-right` — change additively. Each gains a new More-menu list and optional owner-props fields, while `sidebar.panellist`, the slot this bundle injects, keeps its signature.

The new lists are `sidebar.panellist.actions`, `conversation.session.header.views.actions`, and `sidebar.right.tab.guide.actions`. `SidebarRootInjected` gains `setPinned`, `trackEntryClick`, and `entryPins`; that is the sidebar's own host-side face, which this bundle does not implement.

One test needed the new shape rather than the bundle: the panel-rail journey pinned Team's launcher to the list's last row, and a shipped release may now append its own launcher after the registered panels. The assertion holds Team on the list's pitch and on one of its rows instead of terminating it, which passes against both `0.2.1-rc.2` and the candidate.

Section 3.6 is not re-triggered by a format change: no released artifact content is refused, and the Team ledger's own domain version stays at 1.

Evidence on the certified tree: `npm run typecheck` (517 Harness mappings), `npm test` (1164 passed, 1 skipped), `npm run lint` (3 warnings, 0 errors), `npm run build`, `npm pack --dry-run` (306 files), `check:artifact` (53 runtime relative imports resolved), and `npm run test:browser` (6 journeys).

The browser journey and the full suite were also re-run against the daily `0.2.1-rc.2` checkout, where the same 6 journeys pass, because the assertion above ships to a line that still resolves the previous host.

### DSH 0.2.1-rc.5

DSH `0.2.1-rc.5` is certified on the same peers with no manifest change, shipped as Agent Team `0.2.6`. The candidate falls inside `>=0.2.1-rc.2 <0.2.2`, so section 4 records a baseline instead of a peer move, and every version spot keeps naming the range's lower bound.

At certification time npm `latest` and `next` both pointed at the candidate, so the declared line admits the host a default install actually resolves.

Tag `b830ec950f` (2026-10-29) carries 667 changed files against `dsh-v0.2.1-rc.2`. No symbol this bundle imports was removed or renamed, and the generated facades absorb one new upstream package, `dsh-client-ui-entry-customization`, which this bundle does not import.

Typert output is unchanged. Section 3.6 is not re-triggered: every changed file under `packages/session` is a manifest version line, and no released artifact content is refused.

Evidence on the certified tree: `npm run typecheck` (517 Harness mappings), `npm test` (1554 passed, 1 skipped), `npm run lint` (99 warnings, 0 errors), `npm run build`, `npm pack --dry-run` (358 files), `check:artifact` (65 runtime relative imports resolved), `git diff --check`, and `npm run test:browser` (10 journeys).

### DSH 0.2.2-rc.1

DSH `0.2.2-rc.1` is certified on a moved peer line, `>=0.2.2-rc.1 <0.2.3`, shipped as Agent Team `0.2.7`. The candidate falls outside `>=0.2.1-rc.2 <0.2.2`, so section 4 moves the peers rather than recording a baseline in place.

At certification time npm `next` pointed at the candidate while `latest` still pointed at `0.2.1-rc.5`, so the declared line keeps admitting the host a default install resolves.

Tag `66491b05e3` (2026-11-04) carries 8,278 changed files against `dsh-v0.2.1-rc.2`. Four upstream contract changes drove the round: the settings nav icon gained an official `settings.section.icon` slot, the narrow sidebar became a drawer, the outline button variant moved its stroke to an inset shadow reading `--dsh-button-outline-color`, and the sidebar paint inset shrank from 12px to 8px.

Section 3.6 closes with no new refusal: 767 stored sessions were reopened, 755 pass and 12 are refused, while the equivalent control line refuses 47; every extra acceptance is a `subagent/descriptor version 2` artifact. Section 3.5 resolves a flat install to 322 `0.2.2-rc.1` packages and zero older ones.

Evidence on the certified tree: `npm run typecheck`, `npm test` (2022 passed, 1 skipped), `npm run lint` (102 warnings, 0 errors), `npm run build`, `npm pack --dry-run` (409 files), `check:artifact` (108 runtime relative imports resolved), `git diff --check`, and `npm run test:browser` (13 journeys).

### DSH 0.2.2-rc.2

DSH `0.2.2-rc.2` is certified on a moved peer line, `>=0.2.2-rc.2 <0.2.3`, shipped as Agent Team `0.2.8`. The candidate falls inside the previous `>=0.2.2-rc.1 <0.2.3`, so section 4 would record a baseline in place — except that the range stopped describing reality: the Host removed the nested `request` object from `SubagentActivationSpec`, and the one call site that passed `{ parent, prompt, cwd }` under it cannot run on the previous line at all.

The peers move to the candidate, and the publish waits until npm carries it.

Tag `ddac96760b` (2026-11-11) carries 4,645 changed files and 1,568 commits against `dsh-v0.2.2-rc.1`. Three changes reached this bundle:

- The activation shape flattened: `worker-service.ts` now passes `parent`, `prompt`, and `cwd` at the top level, and nothing else in the bundle reads the old shape.
- The Host pins `zod` at exactly `4.6.6`, and Typert generation analyses this bundle's packages inside that workspace, so a caret range resolved a second copy and split `ZodType` into two incompatible declarations. The bundle's own dependency carries the same exact pin, and the generated Typert output is unchanged.
- The official Team feature was renamed from the `dsh-experimental-agent-team` pair into `@deepseek-ai/dsh-agent-team` and `@deepseek-ai/dsh-tool-agent-team`, and the base bundle now mounts both unconditionally; section 3.7 states what that means for coexistence.

Fixture-only changes: the official packages' new names, `listChildren` → `listDescendants`, and the removal of `list()`.

Evidence on the certified tree: `npm run typecheck` (581 Harness mappings), `npm test` (2651 passed, 1 skipped, 207 files), `npm run lint` (109 warnings, 0 errors), `npm run build`, `npm pack --dry-run` (452 files), `check:artifact` (133 runtime relative imports resolved), `git diff --check v0.2.7..HEAD`, and `npm run test:browser` (24 journeys).

At certification time npm still carried only `0.2.2-rc.1` — `latest` and `next` both — so section 3's install, dependency-graph, and published-bundle checks run against the registry as soon as the candidate lands there, before this version publishes.

### DSH 0.2.2-rc.3

DSH `0.2.2-rc.3` is certified on the same peers with no manifest change. The candidate falls inside `>=0.2.2-rc.2 <0.2.3`, so section 4 records a baseline instead of a peer move, and every version spot keeps naming the range's lower bound. No Team release is involved: Agent Team `0.2.8` already declares this range and is what the `next` dist-tag carries; section 2.4 keeps `latest` at `0.2.7` while DSH's own `latest` is still `0.2.2-rc.1`.

At certification time npm `latest` still pointed at `0.2.2-rc.1` and `next` at the candidate, whose version document answered 200; `0.2.2-rc.2` was published as well, so the lower bound names an installable host. The published `0.2.8` bundle then installed from the registry into an empty directory: 285 packages, 102 of them `@deepseek-ai/dsh-*` and every one at `0.2.2-rc.3`, with no older set and no peer conflict.

Tag `38a6a5c965` (2026-11-13) carries 515 changed files and 6 commits against `dsh-v0.2.2-rc.2`, and nothing this bundle consumes was removed or renamed:

- An experimental `@deepseek-ai/dsh-deepseek-chat-import` package imports DeepSeek web chat exports as Sessions. It joins the on-demand bundle catalog rather than the base bundle, and this bundle neither imports nor mounts it.
- The Client gains a `workspace.picker` Factory, its `workspace.picker.directoryFlow` hole, and a `sidebar.session.action` HOC around the New-session row. The three slots this bundle composes into — `sidebar.workspaces` with its declared children, `sidebar.panellist`, and the settings-section contracts — keep their signatures.
- The rest is sidebar markup and CSS, primitives icon artwork, directory-picker client tweaks, and the session-log export path the importer reads.

The official Team packages change only their manifest version line, so section 3.7 is unchanged. Section 3.6 is not re-triggered: nothing under `packages/session` or `packages/llm` changes beyond manifest version lines, and no released artifact content is refused.

Typert output is unchanged, and the generated facades absorb one new upstream package this bundle does not import: 584 Harness mappings against 581.

Evidence on the certified tree: `npm run typecheck`, `npm test` (2683 passed, 1 skipped, 208 files), `npm run lint` (oxlint `1.76.0` run directly, because this sandbox has no `corepack`; 108 warnings, 0 errors), `npm run build`, `npm pack --dry-run` (458 files), `check:artifact` (133 runtime relative imports resolved), `git diff --check`, and `npm run test:browser` (28 journeys).

### DSH 0.2.2-rc.4

DSH `0.2.2-rc.4` is certified on the same peers with no manifest change. The candidate falls inside `>=0.2.2-rc.2 <0.2.3`, so section 4 records a baseline instead of a peer move, and every version spot keeps naming the range's lower bound. No Team release is involved: Agent Team `0.2.8` already declares this range and is what the `next` dist-tag carries; section 2.4 keeps `latest` at `0.2.7` while DSH's own `latest` is still `0.2.2-rc.1`.

Tag `3f321d32bf` (2026-11-17) carries 395 changed files and 8 commits against `dsh-v0.2.2-rc.3`, and 380 of those files are version-only manifests, so almost nothing this bundle consumes moved:

- `LLM_FAILURE_CODES` gains `CONTENT_REFUSED`, which replaces the `MALFORMED_RESPONSE` the adapter used to raise for a `refusal` stop; `llm-deepseek` now reports the billed usage before throwing it. This bundle classifies only `RATE_LIMIT`, `TRANSPORT`, `TIMEOUT`, and 429/503 as recoverable, so the new code stays manual exactly as the old one did and a refusal is never auto-retried.
- The desktop LiveShare tunnel worker starts under the Host's Electron Node mode, with its credential-horizon and tunnel-worker tests.
- The rest is a new upgrade guide for that refusal code and the V4 Session snapshot fixture it ships with. The format stays at V4.

Section 3.6 is not re-triggered: nothing under `packages/session` changes beyond manifest version lines, no message-source kind is added or renamed, and every shipped preset row this bundle mounts is untouched. No file in the Client surface this bundle composes into changes at all, and Typert output is unchanged: the generated facades absorb no new upstream package, so 584 Harness mappings stay as in the previous round.

Evidence on tree `59ac598` against the candidate: `npm run typecheck`, `npm test` (2905 passed, 1 skipped, 222 files), `npm run lint` (oxlint `1.76.0` run directly, because this sandbox has no `corepack`; 74 warnings, 0 errors), `npm run build`, `npm pack --dry-run` (499 files), `check:artifact` (144 runtime relative imports resolved), `git diff --check`, and `npm run test:browser` (20 of 21 journeys).

The one journey that fails is `team-inbox-and-recovery`'s inbox-badge scenario, and it fails identically on the certified `0.2.2-rc.2` host with the same tree: the sidebar keeps one unread while the Host reports none. That is a bundle-side client projection defect on `master`, introduced before this round rather than by it, so it blocks the next Team release until it is fixed but affects no part of this baseline.

Section 3.5 resolves a single DSH generation: 285 packages installed from the published `0.2.8` bundle in an empty directory, 102 of them `@deepseek-ai/dsh-*` and every one at `0.2.2-rc.4`, with no older set and no peer conflict.

### DSH 0.2.2-rc.5

DSH `0.2.2-rc.5` is certified on the same peers with no manifest change. The candidate falls inside `>=0.2.2-rc.2 <0.2.3`, so section 4 records a baseline instead of a peer move, and every version spot keeps naming the range's lower bound.

No Team release is involved: Agent Team `0.2.8` already declares this range and now carries both dist-tags — DSH's own `latest` reached this candidate on 2026-11-19, which is the condition section 2.4 waits for before a bundle moves to `latest`.

Tag `9c2670d3bc` (2026-11-18) carries 5 commits and 433 changed files against `dsh-v0.2.2-rc.4`.

380 of those files are version-only manifests, so 53 files carry content. Only one of the fifty peered packages changes any source:

- `@deepseek-ai/dsh-tool-web` now forwards the route of the model request that called it (`exec.agent?.session.requestContext()?.provider`) into `ctx.web.search`, and `WebSearchRequest` gains an optional `llmProvider`.
- While no search provider is configured, that seam prefers DeepSeek Messages search on the two DeepSeek model routes and the DeepSeek Search API elsewhere. The `tool-web` row this bundle mounts keeps its `searchTimeoutMs` config and its schema, so this round needs no adaptation.
- Everything else sits outside this bundle's peers or its surface: search-provider client copy and its settings card, the `dsh-web`-side selection rules, one `tool-cordis` catalog line, and the base bundle dropping its hard `searchProvider: deepseek-search-api` pin.

Section 3.6 is not re-triggered: nothing under the session, format-migration, persistence, or preset packages changes beyond its manifest, no message-source kind is added or renamed, and the format stays at V4. Section 3.7 is unchanged as well: the two official Team packages change only their manifest version line.

Typert output is stable — 40 generated artifacts stay byte-identical — and the generated facades still resolve 584 Harness mappings.

Evidence on tree `c702d29` against the candidate: `npm run typecheck`, `npm test` (2908 passed, 1 skipped, 223 files), `npm run lint` (oxlint `1.76.0` run directly, because this sandbox has no `corepack`; 74 warnings, 0 errors), `npm run build`, `npm pack --dry-run` (499 files), `check:artifact` (144 runtime relative imports resolved), `git diff --check`, and `npm run test:browser` (21 journeys, all passing).

The inbox-badge journey that failed on rc.4 passes here: its client fix is already in `master`, so this round leaves no failing journey.

Section 3.5 resolves a single DSH generation: the published `0.2.8` bundle resolves in an empty directory to 102 `@deepseek-ai/dsh-*` packages, every one at `0.2.2-rc.5`, with no older set and no peer conflict.

### DSH 0.3.0-rc.1

Certification of [DSH 0.3.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.1) (`bb6cdc3826`) passed on 2026-12-13, applying the §4 atomic move: all 56 DSH peers move to `>=0.3.0-rc.1 <0.3.0-rc.2`, with `engines.dsh`, the CI harness tag and 16 version spots updated together; the version-consistency check passes.

The published Team `0.2.9` cannot run on this line: an empty-directory install resolves 381 packages of the candidate and 102 of `0.2.2-rc.5` at once, and the candidate's plugin manager refuses it outright through `engines.dsh`. Users on DSH `0.2.2` stay on Team `0.2.9` with the `0.2.2-rc.5` host.

Behavioral changes in this round: the new Member tool `team_switch_workspace` (joined Workspaces only, same Session preserved; joining, receiving messages and claiming work never switch automatically); the Team manager no longer offers a directory switch; the deprecated `agent-tool-presentation` entry goes away with the duplicate registry mount, so presets load only the native registry.

Detours removed in favor of the new line: cold activation no longer replays inbox events itself and instead inspects a read-only sessionData copy plus the projection queues; two paths that could drop unprocessed input (post-interrupt, oversized-history rollover) were found and fixed, with regressions failing 3 times before and passing 8/8 after.

Compaction accounting now uses the assembly's `systemUpdates` against the frozen context, matching the final request across equal-length edits, removals and retries. When some model providers fail, the editor names the failed provider and offers retry instead of silently dropping it.

Certification ran on a clean copy replayed from Team `1c77205c`. Evidence: build, Typert generation, the four typecheck groups, the UI parity audit (0 errors), `check:artifact` (661 files, 174 runtime imports); the full `npm test` including the sixteen version spots, with vitest at 3222 passed and 1 skipped; real-Chrome standard and deep suites at 21/21 each (108 and 208 screenshots).

§3.5 installed the candidate tarball in an empty directory: all 56 direct peers satisfied, all 380 DSH packages at `0.3.0-rc.1`, one copy each of Cordis `4.2.0` and React `19.3.1`, and the five entries importable. §3.6 reopened two-generation JSONL and SQLite data written by the published Team `0.2.9` under the candidate, with upgrade and rollback passing in both directions. Native and PTC modes each pass 126 permission-combination tests.

A temporary profile booted the npm-installed artifacts end to end: Member creation, a simulated single-provider failure with retry recovering the model, Member restoration across restart, and returning to the ordinary surface. At certification time npm `latest` was still `0.2.2-rc.5` and `next` pointed at the candidate, so per §2.4 the new Team release goes to `next` first. Local evidence lives in the repository's `artifacts/dsh-030-rc1/acceptance/` (Git-ignored).

DSH's own `latest` reached `0.3.0-rc.1` on 2026-12-14, and Agent Team `0.3.0` moved to `latest` the same day.

### DSH 0.3.0-rc.2

Certification of [DSH 0.3.0-rc.2](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.2) (`3c8592f541`, published 2026-12-14) passed on 2026-12-14. Because `0.3.0` declared `<0.3.0-rc.2`, the candidate sat outside the declared range even though it introduced no breaking change on any surface this bundle consumes.

The upper bound moves atomically across `engines.dsh` and all 56 `@deepseek-ai/dsh-*` peers from `>=0.3.0-rc.1 <0.3.0-rc.2` to `>=0.3.0-rc.1 <0.3.1`, restoring the `0.3.0` line convention while keeping the certified baseline lower bound at `0.3.0-rc.1`. No bundle source adaptation was needed.

Tag `3c8592f541` carries 68 commits and 4,112 changed files against `dsh-v0.3.0-rc.1` (`bb6cdc3826`), mostly Computer Use (CUA) additions, README translations, and version bumps. Across all peered packages, `zod` stays `4.6.6` and Node stays `^24.22.3 || >=26.13.1`.

Only four consumed packages carry non-version code changes: `dsh-app-boot` adds `migrateCuaBundle`, `agent-loop` relaxes deprecated `agents` config handling to a warning, `ui-session-panel` adjusts fold budgets, and `llm-deepseek` silences an unchanged-listing log. Session formats, message-source kinds, preset schemas, SQLite storage, and official Team packages have no breaking change, so §3.6 migration audit is not re-triggered.

Published-bundle check (§3.6): `0.3.0-rc.2`'s `evaluatePluginCompatibility` refuses published Agent Team `0.3.0` because its `engines.dsh` ends at `<0.3.0-rc.2`; real-Chrome verification against `0.3.0-rc.2` with the old manifest confirms `app-boot` skips loading the plugin. At certification time npm `latest` still points at `0.3.0-rc.1` and `next` at `0.3.0-rc.2`, so default installs are unaffected until DSH promotes `0.3.0-rc.2` or a patch Team release ships.

Evidence on an isolated worktree from `96efcce` against a clean `dsh-v0.3.0-rc.2` checkout (455 links, 742 path mappings): Typert output byte-identical, `npm run typecheck` (0 errors), `npm run build`, `npm run lint` (oxlint `1.76.0`, 0 errors, 2 warnings), `check:artifact` (661 entries, 180 runtime imports), `npm test` (248 files, 3223 passed, 1 skipped), and real-Chrome `test:browser -- --deep` (21/21 passed, 0 failed, 208 screenshots).

§3.5 installed the packed candidate tarball (`>=0.3.0-rc.1 <0.3.1`) with `@deepseek-ai/dsh@0.3.0-rc.2` in an empty directory: 702 packages, 378 `@deepseek-ai/dsh*` packages all at `0.3.0-rc.2` (0 `0.3.0-rc.1`), 56/56 direct DSH peers satisfied, single Cordis `4.2.0` and React `19.3.1`, all five exported ESM entries importable, and `dsh@0.3.0-rc.2` `plugin add` + `--dump-config` composed cleanly.

### DSH 0.4.0-rc.1

Certification of [DSH 0.4.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1) (`a27af8b272`, published with both npm `latest` and `next` on `0.4.0-rc.1`) passed on 2026-12-28. All 55 direct `@deepseek-ai/dsh-*` peers and `engines.dsh` move atomically to `>=0.4.0-rc.1 <0.4.1`, `@deepseek-ai/cordis` moves to `^4.3.0`, `@deepseek-ai/dsh-storage-sqlite` devDependency moves to `0.4.0-rc.1`, and `zod` stays pinned at `4.6.6`.

Breaking upstream changes adapted: Workspace storage moved to v3 environments (`Workspace.path` and `Workspace.status()` removed; Team resolves main and multi-directory environment resources via `workspaceRegistry.environments` and `environments.unavailable()`).

Cordis 4.3.0 moved associated Remote keys to `remote:*`; `@deepseek-ai/dsh-llm` moved `MessageSourceMap` augmentations to `@deepseek-ai/dsh-llm/types`; `agent/request-error` became `agent/request-finish`; `SubagentCapabilities.outputSchema` was removed; and `typert/generator` consolidated at `src/index.ts`.

`BasicCompactionEngine` updated `SummarizationInput`, `minSummaryTokens`/omission retries, and its `agent.model.current()` fallback (requiring explicit committed-route pinning on retry).

Simplifications enabled by `0.4.0-rc.1`: deleted manual `OutputClamp` / `memberOutputTokens` clamping in `member-compaction.ts` because `LlmService.stream()` natively runs `fitOutputCap` without mutating `request/header`. Removed unused `@deepseek-ai/dsh-client-ui-input-trigger` from `dsh.client.inject` and `peerDependencies` (56 → 55 direct DSH peers), and hardened cold-reload manager return-target resolution against `workspaces.list` baseline arrival.

Published-bundle check (§3.6): `dsh@0.4.0-rc.1` rejects published `@contexera/dsh-agent-team@0.3.1` outright via `engines.dsh` (`>=0.3.0-rc.1 <0.3.1`), making this round release-blocking while npm `latest` points at `0.4.0-rc.1`.

Existing-history upgrade and rollback (§3.6): a real `dsh@0.3.0-rc.1` + Team `0.3.1` home (Workspace v2, Project, Task, Member gen 1 + recycled gen 2, Manager) upgraded cleanly under `dsh@0.4.0-rc.1` + candidate tarball (`workspace.json` v2→v3, all 3 JSONL artifacts loaded cleanly, ledger restored, Member gen 2 and Manager completed turns with `environment/change`).

Direct downgrade to `0.3.0-rc.1` is fail-closed (`stored version 3 is not accepted by version 2`), and rollback from the pre-upgrade backup reopened cleanly under `0.3.0-rc.1` + `0.3.1`.

Evidence on isolated `dsh-v0.4.0-rc.1` (764 path mappings): Typert byte-identical, `npm run typecheck` (0 errors), `npm run build`, `check:artifact` (682 entries, 184 runtime imports), `verify-desktop-strip-boot.mjs`, `audit-ui-parity.mjs` (0 errors, 0 warnings), `oxlint@1.76.0` (0 errors, 2 warnings), `npm test` (250 files, 3,289 passed, 1 skipped), and real-Chrome `test:browser -- --deep` (9/9 lanes, 24/24 passed, 238 screenshots inspected at desktop and 390×844).

§3.5 empty-directory install resolved 381 `@deepseek-ai/dsh*` packages all at `0.4.0-rc.1` (0 from `0.3.0-*`), 55/55 direct DSH peers satisfied, single Cordis `4.3.0` and React `19.3.1`, all 5 exported ESM entries importable, and `dsh@0.4.0-rc.1` `plugin add` + `--dump-config` composed cleanly with 0 nested DSH packages.
