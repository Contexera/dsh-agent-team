/**
 * The real Host harness the Member lifecycle specs share.
 *
 * These specs boot the actual plugin stack — a real Cordis Context, the real
 * agent loop, a real preset registry, a real Session store — over a throwaway
 * tree, because everything they assert is a consequence of that composition
 * rather than of one service in isolation. The harness here is the one copy of
 * that arrangement; a spec chooses its adapter and its persistence backend and
 * describes behavior.
 *
 * Teardown is self-managed via `onTestFinished` (or an explicit `registerCleanup`
 * hook for `beforeAll` callers) and validates the ledger before closing.
 */

export const requestId = (value: string): AgentTeamRequestId => value as AgentTeamRequestId

import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { vi } from 'vitest'

import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import Group from '@deepseek-ai/cordis-plugin-group'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import AgentPresetPlugin from '@deepseek-ai/dsh-agent-preset'
import AgentPresetRegistry, { type AgentPreset, type PresetDefinition } from '@deepseek-ai/dsh-agent-preset-registry'
import LlmRuntime, { ToolCallId, LlmAdapter } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedData from '@deepseek-ai/dsh-session-data-persisted'
import { SessionId } from '@deepseek-ai/dsh-session'
import * as JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import SessionTitle from '@deepseek-ai/dsh-session-title'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolExecutor from '@deepseek-ai/dsh-tool-registry-native'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import AgentTeam, { AGENT_TEAM_TOOL_NAMES } from '../../src/index.ts'
import { isAcceptanceNotice } from '../../src/context-projection.ts'
import type { AgentTeamRequestId } from '../../src/types.ts'
import { TestHuman } from './domain-handles.ts'
import { MemoryStorageBackend } from './memory-backend.ts'
import { pushDshHome, registerAutoCleanup, runCleanupSteps, TEAM_SKILLS_PRESET_ROW } from './team-host-fixture.ts'
import { SqliteStorageBackend } from '../../src/vendor/storage-sqlite/index.ts'
import { provideWorkingDirectoryFixture } from '@deepseek-ai/dsh-agent-loop-testkit'

/** The ENOENT shape the JSONL backend raises when a walk hits a win32 staging directory mid-rename. */
export const persistenceRaceError = (): Error =>
  Object.assign(new Error("scandir ENOENT: transient win32 staging directory raced the walk (test seam)"), { code: 'ENOENT' })

/**
 * The exact Team tool surface the shipped `team-member` preset declares. A
 * preset names its own tools because the model's visible list is read from the
 * registering scope's schemas, so a narrower Session is only real when the
 * narrower set is what gets declared. Derived from the Host's own name list so
 * this fixture cannot drift from it; the two manager read tools are absent:
 * their handler serves only the manager Session.
 */
export const MEMBER_TEAM_TOOLS: readonly string[] = Object.freeze([...AGENT_TEAM_TOOL_NAMES])

/** The exact Team tool surface the shipped `team-manager` preset declares: the two read tools plus the seven write tools, and nothing else. */
export const MANAGER_TEAM_TOOLS: readonly string[] = Object.freeze(['team_overview', 'team_models', 'member_create', 'project_create', 'project_owner', 'project_update', 'member_update', 'member_state', 'member_workspace'])



export class EmptyAdapter extends LlmAdapter {
  override resolveModel(provider: string, model: string) { return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: 320_000 } }) }
  async * stream(_options: GenerateOptions): AsyncIterable<StreamChunk> { yield* [] }
}

export class ScriptedAdapter extends EmptyAdapter {
  readonly requests: GenerateOptions[] = []
  readonly requestSessions: Array<string | undefined> = []
  private readonly responses: StreamChunk[][] = []
  resolveModelWindow: (model: string) => number = () => 320_000

  override resolveModel(provider: string, model: string) {
    return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: this.resolveModelWindow(model) } })
  }

  enqueue(response: StreamChunk[]): void {
    this.responses.push(response)
  }

  failWith: unknown = undefined

  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(options)
    this.requestSessions.push((options as { sessionId?: string }).sessionId)
    if (this.failWith !== undefined) throw this.failWith
    const response = this.responses.shift()
    if (response === undefined) throw new Error('ScriptedAdapter response queue is empty')
    for (const chunk of response) yield chunk
  }
}

export class GatedAdapter extends ScriptedAdapter {
  readonly started = Promise.withResolvers<void>()
  readonly release = Promise.withResolvers<void>()
  private calls = 0

  constructor(private readonly gateAt = 1) { super() }

  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.calls += 1
    if (this.calls !== this.gateAt) {
      yield* super.stream(options)
      return
    }
    this.requests.push(options)
    this.started.resolve()
    // Honor the abort contract every real adapter implements: disposal
    // cancels the phase signal, and the gate must end with it instead of
    // pinning the disposer on a promise nobody resolves.
    const aborted = new Promise<'abort'>(resolve => {
      const signal = options.signal
      if (signal === undefined) return
      if (signal.aborted) { resolve('abort'); return }
      signal.addEventListener('abort', () => resolve('abort'), { once: true })
    })
    const outcome = await Promise.race([this.release.promise.then(() => 'release' as const), aborted])
    if (outcome === 'abort') return
    for (const chunk of textResponse('Initial work finished.')) yield chunk
  }
}

export function toolCallResponse(rawCallId: string, name: string, args: object): StreamChunk[] {
  const id = ToolCallId(rawCallId)
  const argumentsJson = JSON.stringify(args)
  return [
    { type: 'block-start', index: 0, blockType: 'tool-call' },
    { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: argumentsJson },
    { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: argumentsJson } },
    { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } },
    { type: 'finish', reason: { kind: 'tool-calls' } },
  ]
}

export function textResponse(text: string): StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'usage', usage: { inputTokens: 10, outputTokens: text.length } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

/**
 * The swap commits its new binding before it archives the retired Session, so
 * `members()` reports the new binding while the archive is still in flight.
 */
export function waitForArchive(ctx: Context, sessionId: SessionId): Promise<void> {
  return vi.waitFor(() => {
    if (!ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)) throw new Error(`Session '${sessionId}' is not archived yet`)
  }, { timeout: 20_000 })
}

export function waitForIdle(ctx: Context, agent: NonNullable<ReturnType<Context['agents']['get']>>): Promise<void> {
  if (agent.status === 'idle') return Promise.resolve()
  return new Promise(resolve => {
    const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject !== agent || status !== 'idle') return
      dispose()
      resolve()
    })
  })
}

/** Every acceptance reminder this Session's log holds, in arrival order. */
export function acceptanceReminders(agent: NonNullable<ReturnType<Context['agents']['get']>>): string[] {
  return agent.session.ownEvents().flatMap(event => event.type === 'user/message' && isAcceptanceNotice(event.data)
    ? [event.data.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('')]
    : [])
}

export type PersistenceBackend = 'jsonl'
export type LedgerBackend = 'memory' | 'sqlite'

export class TestablePresets extends AgentPresetRegistry {
  readonly orphaned = new WeakSet<Context>()
  failingMount = false

  override composedPreset(agentCtx: Context): string | undefined {
    if (this.orphaned.has(agentCtx)) return undefined
    return super.composedPreset(agentCtx)
  }

  override async mount(agentCtx: Context, id?: string): Promise<AgentPreset> {
    if (this.failingMount) throw new Error(`preset '${id ?? 'default'}' failed to load (test seam)`)
    return super.mount(agentCtx, id)
  }
}

export interface RealHarnessOptions {
  readonly validateLedger?: boolean
  readonly registerCleanup?: (fn: () => Promise<void>) => void
  /** Parent for the throwaway tree, for a spec that owns the directory it inspects after cleanup. */
  readonly tempParent?: string
  /** Keep the Host's global preset registry beside the Team registry's isolated realm, as in a real profile. */
  readonly isolatedPresetRealm?: boolean
  /** Add a stub `bash` tool to the `team-member` preset, for a Member whose surface must hold a shell. */
  readonly memberShellTool?: boolean
  /** Add a stub file-reading tool of this name to the `team-member` preset, without a shell. */
  readonly memberReadTool?: 'read' | 'read_image'
  /** Override the wake-recycle thresholds for tests that drive the size ceiling without writing tens of thousands of real events. */
  readonly wakeRecycle?: Partial<{ enabled: boolean; idleMs: number; minContextTokens: number; maxEvents: number }>
}

export async function realHarness(
  adapter: LlmAdapter = new EmptyAdapter(),
  persistenceBackend: PersistenceBackend = 'jsonl',
  reopen?: { readonly root: string },
  realCompaction = false,
  seed?: (ctx: Context, workspaceId: WorkspaceId, workspaces: Map<WorkspaceId, { id: WorkspaceId; title?: string; path: string; attachSession: () => Promise<void> }>) => Promise<void>,
  ledgerBackend: LedgerBackend = 'memory',
  options?: RealHarnessOptions,
): Promise<{
  readonly ctx: Context
  readonly workspaceId: WorkspaceId
  readonly root: string
  readonly checkout: string
  readonly workspaces: Map<WorkspaceId, { id: WorkspaceId; title?: string; path: string; attachSession: () => Promise<void> }>
  /** Per-Workspace usability override for the D26 default/fallback tests. */
  readonly workspaceStatus: Map<WorkspaceId, 'ok' | 'missing-dir'>
  readonly workspaceController: {
    initializeDefault(signal: AbortSignal): Promise<{ workspace: { workspaceId: WorkspaceId; path: string } } | undefined>
  }
  readonly teamFiber: Awaited<ReturnType<Context['plugin']>>
  readonly archived: readonly SessionId[]
  /** One-shot failures for the workspace archive side effect. */
  readonly archiveFailures: { remaining: number }
  readonly presets: TestablePresets
  /** Writable fake meter pressure; tests drive the thresholds through it. */
  readonly pressureState: { usageTokens: number; bySession: Map<string, number>; failFor: Set<string> }
  /** Writable fake owned-jobs list; tests drive the rollover guard through it. */
  readonly jobsState: { jobs: Array<{ id: string; label: string; status: string; reported: boolean }> }
  readonly human: TestHuman
  readonly close: () => Promise<void>
}> {
  const ownsRoot = reopen === undefined
  const shouldValidate = options?.validateLedger ?? true
  let root: string | undefined = reopen?.root
  let restoreDshHome: (() => void) | undefined
  let ctx: Context | undefined
  let teamFiber: Awaited<ReturnType<Context['plugin']>> | undefined
  let facility: DomainFacility | undefined
  let backend: SqliteStorageBackend | undefined
  let closed = false

  const close = async (): Promise<void> => {
    if (closed) return
    closed = true
    await runCleanupSteps([
      () => {
        if (!shouldValidate || ctx === undefined) return
        if (teamFiber !== undefined && teamFiber.uid === null) return
        ctx.get('agentTeam')?.validateLedger()
      },
      () => ctx?.fiber.dispose(),
      () => facility?.closeAll(),
      () => backend?.close(),
      () => {
        if (ownsRoot && root !== undefined) return rm(root, { recursive: true, force: true })
        return undefined
      },
      () => { restoreDshHome?.() },
    ])
  }

  registerAutoCleanup(close, options?.registerCleanup)

  try {
    root ??= await mkdtemp(join(options?.tempParent ?? tmpdir(), 'dsh-agent-team-member-'))
    const checkout = join(root, 'checkout')
    const persistence = join(root, 'sessions')
    if (reopen === undefined) await Promise.all([mkdir(checkout), mkdir(persistence)])
    restoreDshHome = pushDshHome(join(root, 'dsh-home'))
    // The preset's compaction row points at a real file with a file: URL, so
    // its health check and the `compaction` service are both genuine.
    const compactionStub = join(root, 'compaction-stub.mjs')
    await writeFile(compactionStub, realCompaction
      ? `export { default } from ${JSON.stringify(pathToFileURL(resolve(import.meta.dirname, '../../src/member-compaction-engine.ts')).href)}`
      : [
      "export const name = 'test-compaction'",
      "export function apply(scope) { scope.provide('compaction', { compactNow: async () => null, compactIfNeeded: async () => null }) }",
      '',
    ].join('\n'))
    // A minimal manager-owned tool keeps the manager preset a real mounted
    // composition without pulling the Member/Team surface into this harness.
    const managerToolsStub = join(root, 'manager-tools-stub.mjs')
    await writeFile(managerToolsStub, [
      "export const name = 'test-manager-tools'",
      "export const inject = ['tools']",
      'export function apply(scope) {',
      '  scope.tools.register({',
      "    name: 'manager_fixture',",
      "    description: 'Team manager fixture',",
      "    parameters: { type: 'object', properties: {}, additionalProperties: false },",
      "    output: { schema: { type: 'object' }, render: () => [{ type: 'text', text: 'manager fixture' }] },",
      "    execute: async () => ({ ok: true }),",
      '  })',
      '}',
      '',
    ].join('\n'))
    // A stand-in for the shipped preset's shell row: only its name matters to
    // the Host, which gates subscription scripts on the Member holding a shell.
    const shellToolStub = join(root, 'shell-tool-stub.mjs')
    if (options?.memberShellTool) {
      await writeFile(shellToolStub, [
        "export const name = 'test-shell-tool'",
        "export const inject = ['tools']",
        'export function apply(scope) {',
        '  scope.tools.register({',
        "    name: 'bash',",
        "    description: 'Shell fixture',",
        "    parameters: { type: 'object', properties: {}, additionalProperties: false },",
        "    output: { schema: { type: 'object' }, render: () => [{ type: 'text', text: 'shell fixture' }] },",
        "    execute: async () => ({ ok: true }),",
        '  })',
        '}',
        '',
      ].join('\n'))
    }
    // A stand-in for a shipped file-reading tool row: only its name matters to
    // the Host, which gates message attachment paths on the Member holding a
    // file-reading or shell tool.
    const readToolStub = join(root, 'read-tool-stub.mjs')
    if (options?.memberReadTool !== undefined) {
      await writeFile(readToolStub, [
        "export const name = 'test-read-tool'",
        "export const inject = ['tools']",
        'export function apply(scope) {',
        '  scope.tools.register({',
        `    name: '${options.memberReadTool}',`,
        "    description: 'Read fixture',",
        "    parameters: { type: 'object', properties: {}, additionalProperties: false },",
        "    output: { schema: { type: 'object' }, render: () => [{ type: 'text', text: 'read fixture' }] },",
        "    execute: async () => ({ ok: true }),",
        '  })',
        '}',
        '',
      ].join('\n'))
    }
    // The team-member definition as one declarative row, the same shape the
    // shipped cordis.patch.yml declares; bare internal loader names resolve
    // through the self-linked node_modules.
    const teamMemberPlugins: PresetDefinition['plugins'] = [
      { id: 'member-context', name: '@contexera/dsh-agent-team/member-context' },
      { id: 'workspace-rules-context', name: '@contexera/dsh-agent-team/workspace-rules-context' },
      { id: 'member-time-context', name: '@contexera/dsh-agent-team/member-time-context' },
      // The shipped `team-member` tools row, verbatim: the exact Member surface.
      // `team_worker` stays declared and is withdrawn by the Host Worker switch,
      // exactly as in production.
      { id: 'tool-registry-native', name: '@deepseek-ai/dsh-tool-registry-native' },
      { id: 'team-tools', name: '@contexera/dsh-agent-team/tools', config: { only: MEMBER_TEAM_TOOLS } },
      ...options?.memberShellTool ? [{ id: 'shell-tool', name: pathToFileURL(shellToolStub).href }] : [],
      ...options?.memberReadTool !== undefined ? [{ id: 'read-tool', name: pathToFileURL(readToolStub).href }] : [],
      TEAM_SKILLS_PRESET_ROW,
      { id: 'compaction', name: 'cordis:group', group: true, isolate: { compaction: true }, config: [
        { id: 'compaction-stub', name: pathToFileURL(compactionStub).href },
      ] },
    ]
    const teamManagerPlugins: PresetDefinition['plugins'] = [
      // The shipped `team-manager` context row, verbatim: the manager's own
      // private memory index, mounted independently of the Member context plugin.
      { id: 'manager-context', name: '@contexera/dsh-agent-team/manager-context' },
      { id: 'workspace-rules-context', name: '@contexera/dsh-agent-team/workspace-rules-context' },
      { id: 'manager-tools', name: pathToFileURL(managerToolsStub).href },
      // The shipped `team-manager` tools row, verbatim: the real tools plugin
      // narrowed to the manager's own tools. The manager's surface under test is
      // therefore the shipped one, not a stub.
      { id: 'tool-registry-native', name: '@deepseek-ai/dsh-tool-registry-native' },
      { id: 'team-tools', name: '@contexera/dsh-agent-team/tools', config: { only: MANAGER_TEAM_TOOLS } },
      TEAM_SKILLS_PRESET_ROW,
      { id: 'compaction', name: 'cordis:group', group: true, isolate: { compaction: true }, config: [
        { id: 'compaction-stub', name: pathToFileURL(compactionStub).href },
      ] },
    ]

    ctx = new Context()
    // rc.1: preset health resolves package rows by walking node_modules above
    // ctx.baseUrl — point at this repository, where the harness and bundle
    // packages are linked, as a real profile install would.
    ctx.baseUrl = pathToFileURL(resolve(import.meta.dirname, '../../../')).href + '/'
    await ctx.plugin(Loader)
    ctx.loader.builtins.include = Include
    ctx.loader.builtins.group = Group
    provideWorkingDirectoryFixture(ctx)
    await ctx.plugin(LlmRuntime)
    ctx.llm.registerAdapter(['mock'], adapter)
    await ctx.plugin(PersistedData)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    // The skill registry the per-session provider registers on. It is a service,
    // not a tool row: the model-facing `skill` tool stays a preset decision, while
    // a manager or Member catalog can be read and asserted here.
    await ctx.plugin(SkillRegistry)
    // 0.2.2 moved tool execution behind a selected executor plugin, so a composition that runs tools must name one.
    await ctx.plugin(NativeToolExecutor)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(AgentLoop)
    ctx.provide('agentDefaultModel', { currentSelection: () => ({ provider: 'mock', model: 'mock' }) })
    const pressureState = { usageTokens: 0, bySession: new Map<string, number>(), failFor: new Set<string>() }
    ctx.provide('tokenMeter', { estimateMessage: () => 0, measure: (session: { id: string }): { totalTokens: number; nodes: { seq: number; tokens: number }[] } => {
      if (pressureState.failFor.has(session.id)) throw new Error('meter unavailable for this session')
      // One node at the head of the surface, so any retained prefix through an
      // anchor prices at the whole source's measured size - the shape the real
      // meter reports, and what the engine prices a return off.
      const totalTokens = pressureState.bySession.get(session.id) ?? pressureState.usageTokens
      return { totalTokens, nodes: [{ seq: 0, tokens: totalTokens }] }
    } })
    // The generation swap's job guard reads the member-scoped jobs registry; a
    // writable fake keeps the service present.
    const jobsState: { jobs: Array<{ id: string; label: string; status: string; reported: boolean }> } = { jobs: [] }
    ctx.provide('jobs', { list: () => jobsState.jobs })
    if (persistenceBackend === 'jsonl') await ctx.plugin(JsonlSessionPersistence, { root: persistence })
    await ctx.plugin(SessionTitle, { fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 80 })
    if (options?.isolatedPresetRealm) {
      await ctx.plugin(AgentPresetRegistry, { default: 'standard' })
      ctx = ctx.isolate('agentPresets')
    }
    await ctx.plugin(TestablePresets, { default: 'team-member' })
    await ctx.plugin(AgentPresetPlugin, { id: 'team-member', plugins: teamMemberPlugins })
    await ctx.plugin(AgentPresetPlugin, { id: 'team-manager', plugins: teamManagerPlugins })
    await ctx.plugin(Storage)
    backend = ledgerBackend === 'sqlite'
      ? new SqliteStorageBackend({ path: join(root, 'agent-team.sqlite'), journalMode: 'delete' })
      : undefined
    ctx.storage.backend.register(ledgerBackend, backend ?? new MemoryStorageBackend())
    facility = new DomainFacility(ctx, { backend: ledgerBackend, routes: {} })
    ctx.storage.mount('domain', facility)
    ctx.provide('storageDomain', facility)
    const workspaceId = WorkspaceId('workspace:member-test')
    const archived: SessionId[] = []
    const archiveFailures = { remaining: 0 }
    const workspaces = new Map<WorkspaceId, { id: WorkspaceId; title?: string; path: string; attachSession: () => Promise<void> }>([[workspaceId, { id: workspaceId, path: checkout, attachSession: async () => {} }]])
    const workspaceStatus = new Map<WorkspaceId, 'ok' | 'missing-dir'>()
    const envIdOf = (id: WorkspaceId) => `env:${id}`
    const exposeWorkspace = (workspace: { id: WorkspaceId; title?: string; path: string; attachSession: () => Promise<void> }) => ({
      id: workspace.id,
      ...(workspace.title === undefined ? {} : { title: workspace.title }),
      defaultEnvironmentId: envIdOf(workspace.id),
      attachSession: workspace.attachSession,
    })
    ctx.provide('workspaceRegistry', {
      get: (id: WorkspaceId) => {
        const workspace = workspaces.get(id)
        return workspace === undefined ? undefined : exposeWorkspace(workspace)
      },
      list: () => [...workspaces.values()].map(exposeWorkspace),
      environments: {
        get: (envId: string) => {
          const workspace = [...workspaces.values()].find(item => envIdOf(item.id) === envId)
          return workspace === undefined ? undefined : { id: envId, resources: [{ kind: 'dir' as const, path: workspace.path }] }
        },
        mainDirectory: (envId: string) => {
          const workspace = [...workspaces.values()].find(item => envIdOf(item.id) === envId)
          if (workspace === undefined) throw new Error(`unknown environment '${envId}'`)
          return workspace.path
        },
        unavailable: async (resources: readonly { readonly kind: 'dir'; readonly path: string }[]) =>
          resources.filter(resource => {
            const match = [...workspaces.values()].find(item => item.path === resource.path)
            return match !== undefined && workspaceStatus.get(match.id) === 'missing-dir'
          }),
      },
      get archivedSessionIds(): readonly SessionId[] { return archived },
      archiveSession: async (sessionId: SessionId) => {
        if (archived.includes(sessionId)) return
        if (archiveFailures.remaining > 0) {
          archiveFailures.remaining -= 1
          throw new Error('workspace archive failed (test seam)')
        }
        archived.push(sessionId)
      },
    })
    const workspaceController = {
      initializeDefault: async (_signal: AbortSignal) => ({
        workspace: { workspaceId, path: checkout },
      }),
    }
    ctx.provide('workspaceController', workspaceController)
    // A spec that replays a ledger an older build wrote seeds the domain here, before Team boots over it.
    if (seed !== undefined) await seed(ctx, workspaceId, workspaces)
    teamFiber = await ctx.plugin(AgentTeam, options?.wakeRecycle === undefined ? undefined : {
      wakeRecycle: { ...options.wakeRecycle },
    })
    return { ctx, workspaceId, root, checkout, workspaces, workspaceStatus, workspaceController, teamFiber, archived, archiveFailures, presets: ctx.agentPresets as TestablePresets, pressureState, jobsState, human: new TestHuman(ctx, workspaceId), close }
  } catch (initError) {
    try {
      await close()
    } catch (cleanupError) {
      throw new AggregateError([initError, cleanupError], 'realHarness initialization and cleanup both failed')
    }
    throw initError
  }
}

export async function waitFor<T>(probe: () => T | undefined, timeoutMs = 60_000): Promise<T> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = probe()
    if (value !== undefined) return value
    if (Date.now() > deadline) throw new Error('waitFor: condition not met before the deadline')
    await new Promise(resolve => setTimeout(resolve, 25))
  }
}
