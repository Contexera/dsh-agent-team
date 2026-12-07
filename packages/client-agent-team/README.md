# @contexera/dsh-agent-team/client

English | [中文](README.zh.md)

The optional Web Client for Agent Team. It adds Team mode (Projects, Main stream, Threads, Task board, Inbox, Team manager, and Team settings) through public Harness slots and typed Host Remote methods, without owning Team data or unread state.

## Composition boundary

- **Entry points:** `src/index.ts` (Node loader registration), `src/client/index.ts` (browser plugin mounting `@contexera/dsh-agent-team/remote` and public slots).
- **Slot rules (enforced by `npm run check:guardrails`):** wrap every `ctx.slots.register(...)` inside `ctx.slots.inject(...)`; never redeclare `sidebar.workspaces.directoryFlow`; never import Host-only subpaths (talk to Host only via `@contexera/dsh-agent-team/remote` and shared types).
- **Authority:** durable UI mutations are non-optimistic and refresh from Host projections (including scoped `changes` stream invalidations via `ctx.remote.$stream()`). Only view navigation state persists in browser storage.

## Authoritative docs

- [Client and Remote](../../docs/architecture/client-and-remote.md) — typed Remote contract, slot composition, and data/presentation boundary.
- [Frontend design system](../../docs/frontend-design/README.md) — design language, layout, per-component contracts, timeline scrolling, sidebar, and accessibility.
- [E2E browser lanes](../../docs/development/e2e-lanes.md) — targeted and full Chromium acceptance lanes.

## Development

Run checks from the repository root:

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
npm run preview:ui
```

`test:browser` runs the deterministic, credential-free assembled Team journey. `preview:ui` loads isolated Host fixture state with model streaming disabled. Use `npm run preview` only for credentialed live Agent interaction.
