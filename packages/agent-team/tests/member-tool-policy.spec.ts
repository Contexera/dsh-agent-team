import { ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { ToolCallId, createUserMessage, LlmAdapter } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import {
  defineContentToolFixture, executeModelToolFixture, executeToolFixture,
} from '@deepseek-ai/dsh-tool-testkit'
import { setSandboxMode } from '@deepseek-ai/dsh-sandbox-policy'
import * as ToolFs from '@deepseek-ai/dsh-tool-fs'
import { TeamService as OfficialTeamService } from '@deepseek-ai/dsh-agent-team'
import * as OfficialTeamTools from '@deepseek-ai/dsh-tool-agent-team'
import * as OfficialSubagentControl from '@deepseek-ai/dsh-tool-subagent-control'
import { ROOT_AGENT_NAME } from '@deepseek-ai/dsh-subagent'
import type { SubagentRuntime as SubagentRuntimeService } from '@deepseek-ai/dsh-subagent'
import AgentTeam, { AGENT_TEAM_TOOL_NAMES } from '../src/index.ts'
import { TOOL_AVAILABILITY_SECTION } from '../src/tool-availability-guidance.ts'
import { agentTeamHumanActor } from '../src/ledger.ts'
import type { AgentTeamMemberCapabilities, AgentTeamMemberId, AgentTeamRequestId } from '../src/types.ts'
import { drainCleanups, mountTeamMemberHost, provideQuietTokenMeter, skillRegistryFor, TEAM_SKILLS_PRESET_ROW } from './helpers/team-host-fixture.ts'
import { MANAGER_TEAM_TOOLS, realHarness } from './helpers/member-harness.ts'

const sharedCleanups: Array<() => Promise<void>> = []
/** Per-test disposers (LLM adapter registrations, ordinary sessions): drained after each test. */
let testCleanups: Array<() => Promise<void> | void> = []
const requestId = (value: string): AgentTeamRequestId => value as AgentTeamRequestId

afterEach(async () => {
  await Promise.all(testCleanups.splice(0).map(cleanup => cleanup()))
})

afterAll(async () => {
  await drainCleanups(sharedCleanups)
})

class EmptyAdapter extends LlmAdapter {
  // The pressure policy resolves the current route's context capacity through
  // the LLM service; the mock route reports a large window so the zero-usage
  // meter stays the only pressure input.
  override resolveModel(provider: string, model: string) { return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: 320_000 } }) }
  async * stream(_options: GenerateOptions): AsyncIterable<StreamChunk> { yield* [] }
}

class ScriptedAdapter extends EmptyAdapter {
  readonly requests: GenerateOptions[] = []
  private readonly responses: StreamChunk[][] = []

  enqueue(response: StreamChunk[]): void {
    this.responses.push(response)
  }

  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(options)
    const response = this.responses.shift()
    if (response === undefined) throw new Error('ScriptedAdapter response queue is empty')
    for (const chunk of response) yield chunk
  }
}

/** Holds the first turn open until the test releases it. */
class GatedAdapter extends ScriptedAdapter {
  private gate = Promise.withResolvers<void>()
  private first = true

  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    if (!this.first) {
      yield* super.stream(options)
      return
    }
    this.first = false
    this.requests.push(options)
    await this.gate.promise
    for (const chunk of toolCallResponse('gated-call', 'ordinary_tool', {})) yield chunk
  }

  release(): void {
    this.gate.resolve()
  }
}

function toolCallResponse(rawCallId: string, name: string, args: object): StreamChunk[] {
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

function toolNames(ctx: Context, agent: Agent): readonly string[] {
  return ctx.tools.getAll(agent as never).map(schema => schema.name).sort()
}

/**
 * The tools every Member surface carries whatever its allow-list says, with the
 * Worker switch off (the Host row's default): `team_worker` is not declared
 * until the switch is on, and the spec below covers that flip.
 */
const MEMBER_TOOL_NAMES = [...AGENT_TEAM_TOOL_NAMES.filter(name => name !== 'team_worker'), 'skill'].sort()
/** A tools allow-list that omits `skill` narrows away the loader as well as optional fixture tools. */
const MEMBER_NARROWED_TOOL_NAMES = MEMBER_TOOL_NAMES.filter(name => name !== 'skill')

async function catalogNames(ctx: Context, agent: Agent): Promise<readonly string[]> {
  const skills = await skillRegistryFor(ctx, agent).list({ scope: agent as never })
  return skills.map(skill => skill.name).sort()
}

/**
 * Flip the Host row's Worker switch the way the settings form does: the row's
 * volatile value changes and the loader announces it, so live Member surfaces
 * follow the same seam a deployment uses.
 */
function setWorkerSwitch(ctx: Context, enabled: boolean): void {
  const config = ctx.agentTeam.config as unknown as { worker: { get(): { enabled: boolean } } }
  const current = config.worker.get()
  config.worker = { get: () => ({ ...current, enabled }) }
  ctx.emit('loader/volatile-update', [])
}

function waitForIdle(ctx: Context, agent: Agent): Promise<void> {
  return new Promise(resolve => {
    const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject !== agent || status !== 'idle') return
      dispose()
      resolve()
    })
  })
}

function waitForRunning(ctx: Context, agent: Agent): Promise<void> {
  return new Promise(resolve => {
    const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject !== agent || status !== 'running') return
      dispose()
      resolve()
    })
  })
}

/**
 * Replace only the live extra-tool list, the same seam the volatile settings
 * row exposes. The Host reads it synchronously at each `turn/start`; no loader
 * event is needed because this feature deliberately does not wake Member turns.
 */
function useExtraToolGrants(ctx: Context, initial: readonly string[]): (names: readonly string[]) => void {
  const config = ctx.agentTeam.config as unknown as { extraToolGrants: { get(): readonly string[] } }
  const original = config.extraToolGrants
  testCleanups.push(() => { config.extraToolGrants = original })
  const set = (names: readonly string[]): void => {
    config.extraToolGrants = { get: () => [...names] }
  }
  set(initial)
  return set
}

function stopResponse(text: string): StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'usage', usage: { inputTokens: 10, outputTokens: 4 } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

/**
 * File-shared harness: booted once in `beforeAll`, torn down once in
 * `afterAll`. The ledger is append-only, so tests stay isolated through unique
 * handles/requestIds (see the invariant below); the LLM adapter is the one
 * per-test registration because `registerAdapter` throws on duplicate routes —
 * each test registers its own and `afterEach` disposes it.
 */
function buildSharedHarness(registerCleanup: (fn: () => Promise<void>) => void = fn => { sharedCleanups.push(fn) }, toolExecutor: 'native' | 'ptc' = 'native') {
  return mountTeamMemberHost({
    registerCleanup, toolExecutor,
    prepare: provideQuietTokenMeter,
    // The distinguishable-tool fixture is a real module beside this spec,
    // where its own imports resolve.
    presetPlugins: [
      { id: 'member-context', name: '@contexera/dsh-agent-team/member-context' },
      { id: 'team-tools', name: pathToFileURL(join(import.meta.dirname, 'helpers', 'team-tools-fixture.mjs')).href },
      TEAM_SKILLS_PRESET_ROW,
    ],
    workingDirectory: 'real',
    otherCheckouts: 1,
  })
}

// Isolation invariant: the shared ledger never forgets, so every handle and
// every requestId in this file must be unique per test (suffixed t1..t7) — a
// reused `add-<handle>` requestId would idempotently return another test's
// Member, and a reused handle would fail availability. Grep `t[1-7]-` to audit.
let shared: Awaited<ReturnType<typeof buildSharedHarness>>

beforeAll(async () => {
  shared = await buildSharedHarness()
})

/** Register one adapter for this test only; disposed in `afterEach`. */
function useAdapter(adapter: LlmAdapter): void {
  const dispose = shared.ctx.llm.registerAdapter(['mock'], adapter)
  testCleanups.push(() => { dispose() })
}

interface MemberFacts {
  readonly memberId: AgentTeamMemberId
  readonly sessionId: SessionId
  readonly model: { provider: 'mock', model: 'mock' }, privateMemoryPath: string
}

async function addMember(ctx: Context, workspaceId: WorkspaceId, handle: string, capabilities?: AgentTeamMemberCapabilities): Promise<MemberFacts> {
  const added = await ctx.agentTeam.addMember({
    requestId: requestId(`add-${handle}`), workspaceId, handle, description: 'Policy member',
    presetId: 'team-member', projectRefs: [], ...(capabilities === undefined ? {} : { capabilities }),
    model: { provider: 'mock', model: 'mock' },
  })
  expect(added.status.availability, JSON.stringify(added.status)).toBe('active')
  return { memberId: added.status.member.memberId, sessionId: added.status.member.sessionId, model: { provider: 'mock', model: 'mock' }, privateMemoryPath: added.status.member.privateMemoryPath }
}

function liveAgent(ctx: Context, facts: MemberFacts): Agent {
  const agent = ctx.agents.get(facts.sessionId)
  expect(agent).toBeDefined()
  return agent!
}

describe('Agent Team member tool policy', () => {
  it.each(['native', 'ptc'] as const)('lists extra grants before activation and isolates the Member on a %s Host', async mode => {
    const { ctx, workspaceId } = await mountTeamMemberHost({
      toolExecutor: mode,
      registerCleanup: dispose => testCleanups.push(dispose),
      prepare: provideQuietTokenMeter,
      presetPlugins: [{ id: 'team-tools', name: '@contexera/dsh-agent-team/tools', config: { only: [...AGENT_TEAM_TOOL_NAMES] } }],
    })
    const body = vi.fn(async () => [{ type: 'text' as const, text: 'foreign' }])
    ctx.tools.register(defineContentToolFixture({ name: 'foreign', description: 'foreign', parameters: {}, execute: body }))
    const catalog = () => ctx.agentTeam.toolCatalogForClient({}).names
    expect(catalog()).toContain('foreign')
    expect(catalog()).not.toContain('run_code')
    const adapter = new ScriptedAdapter()
    ctx.llm.registerAdapter(['mock'], adapter)
    const agent = liveAgent(ctx, await addMember(ctx, workspaceId, 'catalog'))
    expect(catalog()).toContain('foreign')
    expect(catalog()).not.toContain('team_switch_workspace')
    expect(ctx.tools.getAll().some(tool => tool.name.startsWith('team_'))).toBe(false)
    expect(toolNames(ctx, agent)).not.toContain('foreign')
    expect(toolNames(ctx, agent)).toContain('team_switch_workspace')
    const invoke = () => executeModelToolFixture(ctx, {
      agent, toolStep: ToolStep.capture(ctx.tools, agent), callId: ToolCallId('catalog'),
      name: 'foreign', arguments: {}, signal: new AbortController().signal,
    })
    expect((await invoke()).isError).toBe(true)
    expect(body).not.toHaveBeenCalled()
    useExtraToolGrants(ctx, ['foreign'])
    adapter.enqueue(stopResponse('granted'))
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
    await agent.whenIdle()
    expect(adapter.requests.at(-1)?.tools?.map(tool => tool.name)).toContain('foreign')
    expect((await invoke()).isError).not.toBe(true)
    expect(body).toHaveBeenCalledTimes(1)
  })

  it('excludes Host tools by default and cannot opt into them through a Member allow-list', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    const dispose = ctx.tools.register(defineContentToolFixture({
      name: 'foreign_global', description: 'foreign', parameters: {},
      execute: async () => [{ type: 'text', text: 'foreign executed' }],
    }))
    testCleanups.push(dispose)
    const base = await addMember(ctx, workspaceId, 't16-default')
    expect(toolNames(ctx, liveAgent(ctx, base))).not.toContain('foreign_global')
    const narrow = await addMember(ctx, workspaceId, 't16-narrow', { tools: { allow: ['foreign_global', 'ordinary_tool'] } })
    expect(toolNames(ctx, liveAgent(ctx, narrow))).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'ordinary_tool'].sort())
    expect(ctx.agentTeam.membersForClient({ workspaceId }).find(item => item.member.memberId === narrow.memberId)
      ?.capabilityWarnings?.map(warning => warning.name)).toEqual(['foreign_global'])
    expect(ctx.tools.getAll().map(tool => tool.name)).toContain('foreign_global')
  })

  it('declares team_worker only while the Host Worker switch is on, and withdraws it live', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    const original = (ctx.agentTeam.config as unknown as { worker: unknown }).worker
    testCleanups.push(() => {
      ;(ctx.agentTeam.config as unknown as { worker: unknown }).worker = original
      ctx.emit('loader/volatile-update', [])
    })
    const member = await addMember(ctx, workspaceId, 't21-worker-switch')
    const agent = liveAgent(ctx, member)
    // Off by default: the Member never sees a tool the Host would refuse.
    expect(toolNames(ctx, agent)).not.toContain('team_worker')
    expect(toolNames(ctx, agent)).toEqual(expect.arrayContaining(['team_message', 'team_task', 'ordinary_tool']))

    // On: the existing Session's next step sees it, with no restart.
    setWorkerSwitch(ctx, true)
    await vi.waitFor(() => {
      expect(toolNames(ctx, agent)).toContain('team_worker')
    })

    // Declaration alone is insufficient: the per-Member execution guard must
    // admit the same live switch. Use a non-owning Member so Host authorization
    // proves the call reached Worker policy rather than its own guard.
    const attempted = await executeToolFixture(ctx, {
      signal: new AbortController().signal, agent, name: 'team_worker', callId: ToolCallId('t21-worker-execute'),
      arguments: { task: 'check the live tool policy', projectRef: 'project:missing', threadRef: 'thread:missing' },
    })
    expect(attempted).toMatchObject({ isError: true, error: {
      message: expect.stringContaining('not a Thread in this Team'),
      info: { name: 'WorkerRefusal', code: 'worker_thread_unknown' },
    } })

    // Off again: withdrawn, and the rest of the Team surface stays.
    setWorkerSwitch(ctx, false)
    await vi.waitFor(() => {
      expect(toolNames(ctx, agent)).not.toContain('team_worker')
    })
    expect(toolNames(ctx, agent)).toEqual(expect.arrayContaining(['team_message', 'team_task', 'ordinary_tool']))
  })

  it('declares a late own-scope registration to the model but still denies its direct and nested calls', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const body = vi.fn(async () => [{ type: 'text' as const, text: 'foreign executed' }])
    const install = ctx.on('agent/created', ({ agent }) => {
      agent.ctx.tools.register(defineContentToolFixture({
        name: 'foreign_late', description: 'foreign', parameters: {}, execute: body,
      }))
      return undefined
    })
    testCleanups.push(() => { install() })
    const member = await addMember(ctx, workspaceId, 't17-late')
    const agent = liveAgent(ctx, member)
    const call = { signal: new AbortController().signal, agent, name: 'foreign_late', arguments: {} }
    expect((await executeToolFixture(ctx, { ...call, callId: ToolCallId('t17-direct') })).isError).toBe(true)
    const nested = ctx.on('tools/pre-execute', async (execution, next) => {
      if (execution.agent === agent && execution.name === 'ordinary_tool') {
        const result = await executeToolFixture(ctx, { ...call, callId: ToolCallId('t17-nested'), parent: { token: execution.token, host: execution.host } })
        expect(result.isError).toBe(true)
      }
      return next()
    })
    testCleanups.push(() => { nested() })
    adapter.enqueue(toolCallResponse('t17-model', 'ordinary_tool', {}))
    adapter.enqueue([{ type: 'finish', reason: { kind: 'stop' } }])
    const idle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'run' }], source: { kind: 'user' } }))
    await idle
    expect(adapter.requests).toHaveLength(2)
    // A restriction has always filtered global tools only and left scoped registrations alone; what changed is that the Team no longer has an assembly-time hook that hid a Member's own late row from the declarations. It is declared now, and the guard below is what refuses to run it.
    const declaredTools = [...MEMBER_TOOL_NAMES, 'ordinary_tool', 'spare_tool', 'foreign_late'].sort()
    for (const request of adapter.requests) {
      expect(request.tools?.map(tool => tool.name).sort()).toEqual(declaredTools)
    }
    expect(agent.session.requestHeader()?.tools?.map(tool => tool.name).sort())
      .toEqual(adapter.requests.at(-1)?.tools?.map(tool => tool.name).sort())
    // The prompt section names exactly the visible rows the guard still denies. The
    // official Team tools used to be that carrier; on this Host they register
    // globally instead, so a scoped registration like this one is the reachable case.
    const lateAssembly = await agent.ctx.systemPrompt.assemble({ scope: agent })
    const lateGuidance = lateAssembly.sections.find(section => section.name === TOOL_AVAILABILITY_SECTION)?.text ?? ''
    expect(lateGuidance).toContain('"foreign_late"')
    expect(lateGuidance).toContain('Do not invoke them.')
    expect(lateGuidance).toContain('Schema visibility is not execution permission')
    expect(body).not.toHaveBeenCalled()
    const ordinary = await ctx.agents.create({ sessionId: SessionId('t17-ordinary') })
    testCleanups.push(async () => { await ordinary.dispose() })
    expect((await executeToolFixture(ctx, { ...call, agent: ordinary.agent, callId: ToolCallId('t17-other') })).isError).not.toBe(true)
    expect(body).toHaveBeenCalledTimes(1)
  })

  it('rejects a same-name replacement without adopting it during a capability edit', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    const member = await addMember(ctx, workspaceId, 't18-shadow')
    const agent = liveAgent(ctx, member)
    const body = vi.fn(async () => [{ type: 'text' as const, text: 'replacement executed' }])
    testCleanups.push(agent.ctx.tools.register(defineContentToolFixture({
      name: 'ordinary_tool', description: 'replacement', parameters: {}, execute: body,
    })))
    await ctx.agentTeam.updateMember({
      requestId: requestId('t18-edit'), memberId: member.memberId, handle: 't18-shadow', description: 'Policy member',
      capabilities: { tools: { allow: ['ordinary_tool'] } },
    })
    // Without the assembly-time filter the Team used to run, a same-name replacement reaches the request's declarations and surfaces where the Member's guard runs it — at the call, not while the prompt is assembled.
    const result = await executeToolFixture(ctx, {
      signal: new AbortController().signal, agent, name: 'ordinary_tool', arguments: {}, callId: ToolCallId('t18-call'),
    })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).toMatch(/replaced.*ordinary_tool/)
    const assembly = await agent.ctx.systemPrompt.assemble({ scope: agent })
    const guidance = assembly.sections.find(section => section.name === TOOL_AVAILABILITY_SECTION)?.text ?? ''
    expect(guidance).toContain('"ordinary_tool"')
    expect(guidance).toContain('Team does not admit')
    expect(body).not.toHaveBeenCalled()
  })

  it.each(['before', 'after'] as const)('keeps Members usable when the official Team plugin loads %s Member activation', async timing => {
    const { ctx, workspaceId } = await mountTeamMemberHost({
      prepare: provideQuietTokenMeter,
      presetPlugins: [{ id: 'team-tools', name: pathToFileURL(join(import.meta.dirname, 'helpers', 'team-tools-fixture.mjs')).href }],
    })
    const adapter = new ScriptedAdapter()
    ctx.llm.registerAdapter(['mock'], adapter)
    // The official subagent-control tool `list_agents` reads the caller's tree
    // root and its descendants; the official Team service names that caller
    // through `namesOf`. Tree discovery is not this spec's subject, so the stub
    // answers those three calls for a caller that is its own root and nothing
    // else — a wider service contract breaks the `satisfies` check instead of
    // silently passing.
    ctx.provide('subagents', {
      rootOf: (caller: Agent) => caller,
      listDescendants: async () => [],
      capacityOf: () => ({ running: 0, limit: 4 }),
      namesOf: () => ({ self: ROOT_AGENT_NAME }),
    } satisfies Pick<SubagentRuntimeService, 'rootOf' | 'listDescendants' | 'capacityOf' | 'namesOf'>)
    await ctx.plugin(OfficialSubagentControl)
    if (timing === 'before') {
      await ctx.plugin(OfficialTeamService)
      await ctx.plugin(OfficialTeamTools)
    }
    const member = await addMember(ctx, workspaceId, 't20-official')
    const agent = liveAgent(ctx, member)
    if (timing === 'after') {
      await ctx.plugin(OfficialTeamService)
      await ctx.plugin(OfficialTeamTools)
    }
    expect(ctx.agentTeam.toolCatalogForClient({}).names).toContain('list_agents')
    const denied = await executeToolFixture(ctx, {
      signal: new AbortController().signal, agent, name: 'list_agents', arguments: {}, callId: ToolCallId('t20-foreign'),
    })
    expect(denied.isError).toBe(true)
    expect(JSON.stringify(denied)).toContain('not declared for this Team Member')
    adapter.enqueue(toolCallResponse('t20-model', 'ordinary_tool', {}))
    adapter.enqueue([{ type: 'finish', reason: { kind: 'stop' } }])
    const idle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'run' }], source: { kind: 'user' } }))
    await idle
    expect(agent.session.ownEvents().filter(event => event.type === 'turn/end').at(-1)?.data.reason.kind).toBe('completed')
    expect(adapter.requests).toHaveLength(2)
    for (const request of adapter.requests) {
      // On this Host the official subagent and Team tools register globally, and
      // a restriction masks inherited global rows, so none of them reach a
      // Member's declarations — the ordinary Session created below declares all
      // six, which is what makes their absence here ours and not the plugin's.
      // The direct call above is refused by the guard either way: that refusal,
      // not the declaration, is the rule that has to hold across Hosts.
      const declared = new Set(request.tools?.map(tool => tool.name))
      expect([...AGENT_TEAM_TOOL_NAMES.filter(name => name !== 'team_worker'), 'ordinary_tool', 'spare_tool'].every(name => declared.has(name))).toBe(true)
      expect(declared.has('list_agents')).toBe(false)
      expect(declared.has('team_task_create')).toBe(false)
    }
    // This Host's required identity context comes from the subagent-control
    // plugin and reads `namesOf`; a tool restriction cannot remove a required
    // context, so a Member must still carry a non-empty one. The wording has
    // three legal branches (root, delegated, unauthorized fallback), so only
    // presence and non-emptiness are asserted.
    const memberAssembly = await agent.ctx.systemPrompt.assemble({ agent, scope: agent })
    const identity = memberAssembly.contexts.find(context => context.name === 'subagent:identity')?.text ?? ''
    expect(identity).not.toBe('')
    const ordinary = await ctx.agents.create({ sessionId: SessionId('t20-ordinary') })
    testCleanups.push(async () => { await ordinary.dispose() })
    expect(toolNames(ctx, ordinary.agent)).toContain('list_agents')
    // An ordinary Session gets the official plugin's surfaces and no Team
    // availability guidance: only a Member has a restriction to explain.
    const assembly = await ordinary.agent.ctx.systemPrompt.assemble({ scope: ordinary.agent })
    expect(assembly.sections.map(section => section.name)).not.toContain(TOOL_AVAILABILITY_SECTION)
    await ctx.agentTeam.suspendMember({ requestId: requestId('t20-suspend'), memberId: member.memberId })
    const resumed = await ctx.agentTeam.resumeMember({ requestId: requestId('t20-resume'), memberId: member.memberId })
    expect(resumed.status.availability).toBe('active')
    const resumedAgent = liveAgent(ctx, member)
    adapter.enqueue([{ type: 'finish', reason: { kind: 'stop' } }])
    const resumedIdle = waitForIdle(ctx, resumedAgent)
    resumedAgent.followup(createUserMessage({ content: [{ type: 'text', text: 'continue' }], source: { kind: 'user' } }))
    await resumedIdle
    expect(resumedAgent.session.ownEvents().filter(event => event.type === 'turn/end').at(-1)?.data.reason.kind).toBe('completed')
    expect(adapter.requests).toHaveLength(3)
    // A resumed Member keeps its own tool set, and the ungranted global row stays masked.
    const resumedDeclared = new Set(adapter.requests.at(-1)?.tools?.map(tool => tool.name))
    expect([...AGENT_TEAM_TOOL_NAMES.filter(name => name !== 'team_worker'), 'ordinary_tool', 'spare_tool'].every(name => resumedDeclared.has(name))).toBe(true)
    expect(resumedDeclared.has('list_agents')).toBe(false)
  })

  it('admits an official Agent-scoped tool behind a profile grant', async () => {
    const { ctx, workspaceId } = await mountTeamMemberHost({
      prepare: provideQuietTokenMeter,
      presetPlugins: [{ id: 'team-tools', name: pathToFileURL(join(import.meta.dirname, 'helpers', 'team-tools-fixture.mjs')).href }],
    })
    const adapter = new ScriptedAdapter()
    ctx.llm.registerAdapter(['mock'], adapter)
    // The official subagent-control tool `list_agents` reads the caller's tree
    // root and its descendants; the official Team service names that caller
    // through `namesOf`. Tree discovery is not this spec's subject, so the stub
    // answers those three calls for a caller that is its own root and nothing
    // else — a wider service contract breaks the `satisfies` check instead of
    // silently passing.
    ctx.provide('subagents', {
      rootOf: (caller: Agent) => caller,
      listDescendants: async () => [],
      capacityOf: () => ({ running: 0, limit: 4 }),
      namesOf: () => ({ self: ROOT_AGENT_NAME }),
    } satisfies Pick<SubagentRuntimeService, 'rootOf' | 'listDescendants' | 'capacityOf' | 'namesOf'>)
    await ctx.plugin(OfficialTeamService)
    await ctx.plugin(OfficialTeamTools)
    await ctx.plugin(OfficialSubagentControl)
    useExtraToolGrants(ctx, ['list_agents'])
    const member = await addMember(ctx, workspaceId, 't20-official-grant')
    const agent = liveAgent(ctx, member)

    expect(ctx.agentTeam.toolCatalogForClient({}).names).toContain('list_agents')
    const assembly = await agent.ctx.systemPrompt.assemble({ scope: agent })
    const guidance = assembly.sections.find(section => section.name === TOOL_AVAILABILITY_SECTION)?.text ?? ''
    expect(guidance).not.toContain('`list_agents`')
    const signal = new AbortController().signal
    const toolStep = ToolStep.capture(ctx.tools, agent)
    const granted = await executeModelToolFixture(ctx, {
      signal, agent, toolStep, name: 'list_agents', arguments: {}, callId: ToolCallId('t20-official-granted'),
    })
    expect(granted.isError, JSON.stringify(granted)).not.toBe(true)
    expect(JSON.stringify(granted)).toContain('lead')
  })

  it('restricts each Member to its own allow-list without affecting siblings', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    // Baseline: an unrestricted Member sees the Team tools and both fixtures.
    const base = await addMember(ctx, workspaceId, 't1-baseline')
    const baseAgent = liveAgent(ctx, base)
    expect(toolNames(ctx, baseAgent)).toEqual([...MEMBER_TOOL_NAMES, 'ordinary_tool', 'spare_tool'].sort())

    const narrow = await addMember(ctx, workspaceId, 't1-narrow', { tools: { allow: ['ordinary_tool'] } })
    const narrowAgent = liveAgent(ctx, narrow)
    // Team tools are force-unioned; skill and spare_tool are not allow-listed.
    expect(toolNames(ctx, narrowAgent)).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'ordinary_tool'].sort())
    // The sibling surface is unchanged by the restriction, and the hidden
    // tool resolves as absent rather than callable.
    expect(toolNames(ctx, baseAgent)).toEqual([...MEMBER_TOOL_NAMES, 'ordinary_tool', 'spare_tool'].sort())
    expect(ctx.tools.get('spare_tool', narrowAgent as never)).toBeUndefined()
    const status = ctx.agentTeam.membersForClient({ workspaceId }).find(item => item.member.memberId === narrow.memberId)
    expect(status?.capabilityWarnings).toBeUndefined()
  })

  it('moves a narrowed Member only between joined checkouts, preserving the Session', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId, otherCheckouts } = shared
    const other = WorkspaceId('workspace:other-1')
    const narrow = await addMember(ctx, workspaceId, 't15-narrow', { tools: { allow: ['ordinary_tool'] } })
    const agent = liveAgent(ctx, narrow)
    const original = ctx.workingDirectory.get(agent.session)
    const move = (workspace: string) => executeToolFixture(ctx, {
      signal: new AbortController().signal, callId: ToolCallId('t15-cd'), name: 'team_switch_workspace',
      arguments: { workspace }, agent,
    })
    expect(toolNames(ctx, agent)).toContain('team_switch_workspace')
    expect((await move(other)).isError).toBe(true)
    adapter.enqueue(stopResponse('joined'))
    await ctx.agentTeam.joinWorkspace({ requestId: requestId('t15-join'), workspaceId: other, memberId: narrow.memberId })
    await agent.whenIdle()
    const { project } = await ctx.agentTeam.createProject({
      requestId: requestId('t15-project'), workspaceId: other, name: 'elsewhere', description: 'Second checkout',
    })
    adapter.enqueue(stopResponse('received'))
    const task = await ctx.agentTeam.startThread({
      requestId: requestId('t15-task'), workspaceId: other, projectRef: project.projectRef,
      kind: 'task', body: '@t15-narrow check the second checkout',
    })
    if (task.kind !== 'committed' || task.task === undefined) throw new Error('expected a Task')
    await vi.waitFor(() => expect(adapter.requests.some(request => JSON.stringify(request.messages).includes('second checkout'))).toBe(true))
    await agent.whenIdle()
    expect(ctx.workingDirectory.get(agent.session)).toBe(original)
    const taskRef = task.task.taskRef
    const { thread } = await ctx.agentTeam.readThreadForAgent(agent, { requestId: requestId('t15-read'), workspaceId: other, taskRef })
    const claim = await ctx.agentTeam.changeClaimForAgent(agent, {
      requestId: requestId('t15-claim'), workspaceId: other, taskRef, action: 'claim',
      baseRevision: thread.revision, direction: 'Check the project',
    })
    expect(claim.kind).toBe('committed')
    expect(ctx.workingDirectory.get(agent.session)).toBe(original)
    expect((await move(otherCheckouts[0]!)).isError).toBe(true)
    expect(await realpath(ctx.workingDirectory.get(agent.session))).toBe(await realpath(original))
    const entered = await move(other)
    expect(entered.isError, JSON.stringify(entered)).not.toBe(true)
    expect(await realpath(ctx.workingDirectory.get(agent.session))).toBe(await realpath(otherCheckouts[0]!))
    expect((await move(workspaceId)).isError).not.toBe(true)
    expect(await realpath(ctx.workingDirectory.get(agent.session))).toBe(await realpath(original))
    adapter.enqueue(stopResponse('left'))
    await ctx.agentTeam.leaveWorkspace({ requestId: requestId('t15-leave'), workspaceId: other, memberId: narrow.memberId })
    await agent.whenIdle()
    expect((await move(other)).isError).toBe(true)
    expect(await realpath(ctx.workingDirectory.get(agent.session))).toBe(await realpath(original))
    expect(ctx.agentTeam.memberForAgent(agent)).toMatchObject({ workspaceId, sessionId: narrow.sessionId })
  })

  it('follows checkout instructions and write policy across a Member switch and resume', async () => {
    const { ctx, root, workspaceId, otherCheckouts } = await mountTeamMemberHost({
      prepare: provideQuietTokenMeter,
      registerCleanup: dispose => testCleanups.push(dispose),
      // DSH always allows writes to the platform temp area.
      tempParent: homedir(),
      workingDirectory: 'sandbox',
      otherCheckouts: 1,
      presetPlugins: [
        { id: 'instructions', name: '@deepseek-ai/dsh-agent-instructions', config: { maxBytes: 65536 } },
        { id: 'team-tools', name: '@contexera/dsh-agent-team/tools', config: { only: [...AGENT_TEAM_TOOL_NAMES] } },
        TEAM_SKILLS_PRESET_ROW,
      ],
    })
    await ctx.plugin(ToolFs, { read: true, readImage: false, write: true, edit: false, applyPatch: false })
    useExtraToolGrants(ctx, ['read', 'write'])
    const adapter = new ScriptedAdapter()
    ctx.llm.registerAdapter(['mock'], adapter)
    const home = join(root, 'checkout')
    const away = otherCheckouts[0]!
    const other = WorkspaceId('workspace:other-1')
    for (const [dir, label] of [[home, 'first'], [away, 'second']] as const) {
      await mkdir(join(dir, '.git'))
      await writeFile(join(dir, 'AGENTS.md'), 'instructions-' + label)
      await writeFile(join(dir, 'same.txt'), 'contents-' + label)
    }
    const member = await addMember(ctx, workspaceId, 'moving')
    const invoke = (name: string, args: Record<string, string>) => executeModelToolFixture(ctx, {
      agent: liveAgent(ctx, member), toolStep: ToolStep.capture(ctx.tools, liveAgent(ctx, member)), signal: new AbortController().signal, callId: ToolCallId('probe-' + name),
      name, arguments: args,
    })
    const read = async () => JSON.stringify(await invoke('read', { file_path: 'same.txt' }))
    const move = (workspace: string) => invoke('team_switch_workspace', { workspace })
    const session = liveAgent(ctx, member).session
    expect(ctx.sandboxPolicy.resolve({ session }).mode).toBe('danger-full-access')
    setSandboxMode(session, 'workspace-write')
    const skills = await catalogNames(ctx, liveAgent(ctx, member))
    adapter.enqueue(stopResponse('joined'))
    await ctx.agentTeam.joinWorkspace({ requestId: requestId('join'), workspaceId: other, memberId: member.memberId })
    await liveAgent(ctx, member).whenIdle()
    expect(await read()).toContain('contents-first')
    expect(JSON.stringify(adapter.requests.at(-1)?.messages)).toContain('instructions-first')
    expect((await move(other)).isError).not.toBe(true)
    expect(await read()).toContain('contents-second')
    const agent = liveAgent(ctx, member)
    adapter.enqueue(stopResponse('checked'))
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'check' }], source: { kind: 'user' } }))
    await agent.whenIdle()
    expect(JSON.stringify(adapter.requests.at(-1)?.messages)).toContain('instructions-second')
    expect(await catalogNames(ctx, agent)).toEqual(skills)
    expect((await invoke('write', { file_path: join(home, 'blocked.txt'), content: 'outside' })).isError).toBe(true)
    expect((await invoke('write', { file_path: 'local.txt', content: 'inside' })).isError).not.toBe(true)
    expect(await readFile(join(away, 'local.txt'), 'utf8')).toContain('inside')
    await ctx.agentTeam.suspendMember({ requestId: requestId('pause'), memberId: member.memberId })
    await ctx.agentTeam.resumeMember({ requestId: requestId('resume'), memberId: member.memberId })
    expect(await read()).toContain('contents-second')
    expect((await move(workspaceId)).isError).not.toBe(true)
    expect(await read()).toContain('contents-first')
    await rename(away, join(root, 'gone'))
    expect((await move(other)).isError).toBe(true)
    expect(await read()).toContain('contents-first')
  })

  it('drops unknown allow-list names at activation with a diagnostic warning digest', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    // 'tool-renamed-away' simulates a Harness upgrade rename: committed as
    // pure intent, dropped at activation, never fatal.
    const drifted = await addMember(ctx, workspaceId, 't2-drifted', { tools: { allow: ['tool-renamed-away', 'ordinary_tool'] } })
    const driftedAgent = liveAgent(ctx, drifted)
    expect(toolNames(ctx, driftedAgent)).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'ordinary_tool'].sort())
    const status = ctx.agentTeam.membersForClient({ workspaceId }).find(item => item.member.memberId === drifted.memberId)
    expect(status?.availability).toBe('active')
    expect(status?.capabilityWarnings).toEqual([
      expect.objectContaining({
        name: 'tool-renamed-away',
        knownNames: expect.arrayContaining([...AGENT_TEAM_TOOL_NAMES, 'ordinary_tool', 'spare_tool']),
      }),
    ])
    // A clean re-edit clears the warnings together with the override.
    const edited = await ctx.agentTeam.updateMember({ requestId: requestId('clear-drift'), memberId: drifted.memberId, handle: 't2-drifted', description: 'Cleaned up', capabilities: null })
    expect(edited.status.member.capabilities).toBeUndefined()
    expect(edited.status.capabilityWarnings).toBeUndefined()
  })

  it('restores the same restricted surface across suspend, resume, and Host restart', async ({ onTestFinished }) => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId, teamFiber } = shared
    const other = await addMember(ctx, workspaceId, 't3-other')
    const narrow = await addMember(ctx, workspaceId, 't3-narrow', { tools: { allow: ['ordinary_tool'] } })

    const suspended = await ctx.agentTeam.suspendMember({ requestId: requestId('suspend'), memberId: narrow.memberId })
    expect(suspended.status.availability, JSON.stringify(suspended.status)).toBe('suspended')
    const resumed = await ctx.agentTeam.resumeMember({ requestId: requestId('resume'), memberId: narrow.memberId })
    // Carry the full status (diagnostic included) into the failure text: a
    // lifecycle race here is otherwise invisible in CI logs.
    expect(resumed.status.availability, JSON.stringify(resumed.status)).toBe('active')
    // Reactivation re-applied the stored intent: the roster says so from the
    // same real surface the schema read below verifies.
    expect(resumed.status.capabilityState).toBe('applied')
    expect(toolNames(ctx, liveAgent(ctx, narrow))).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'ordinary_tool'].sort())
    // The sibling never moved.
    expect(toolNames(ctx, liveAgent(ctx, other))).toEqual([...MEMBER_TOOL_NAMES, 'ordinary_tool', 'spare_tool'].sort())

    // Host restart: disposal releases restriction state; replay plus
    // reactivation rebuild the same restricted surface from durable intent.
    await teamFiber.dispose()
    await ctx.plugin(AgentTeam)
    // Host readiness does not include Session recovery. The presence stream
    // yields a baseline and wakes again when activation finishes.
    const stop = new AbortController()
    onTestFinished(() => stop.abort())
    const memberStatus = () => ctx.agentTeam.membersForClient({ workspaceId }).find(item => item.member.memberId === narrow.memberId)
    let restored: ReturnType<typeof memberStatus>
    for await (const _ of ctx.agentTeam.changes({ scope: { kind: 'presence', workspaceId } }, stop.signal)) {
      restored = memberStatus()
      if (restored?.availability === 'active') break
    }
    expect(restored?.availability, JSON.stringify(restored)).toBe('active')
    expect(restored?.capabilityState).toBe('applied')
    expect(toolNames(ctx, liveAgent(ctx, narrow))).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'ordinary_tool'].sort())
  })

  it('live-applies an allow-list edit at the turn boundary in the same Session', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const narrow = await addMember(ctx, workspaceId, 't4-narrow', { tools: { allow: ['ordinary_tool'] } })
    const agent = liveAgent(ctx, narrow)

    // While the Member is idle, the edit applies immediately: same Session,
    // the next request schemas recomputed from the new restriction.
    const widened = await ctx.agentTeam.updateMember({
      requestId: requestId('widen'), memberId: narrow.memberId, handle: 't4-narrow', description: 'Policy member',
      capabilities: { tools: { allow: ['ordinary_tool', 'spare_tool'] } },
    })
    expect(widened.status.member.capabilities).toEqual({ tools: { allow: ['ordinary_tool', 'spare_tool'] } })
    expect(widened.status.member.sessionId).toBe(narrow.sessionId)
    expect(toolNames(ctx, agent)).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'ordinary_tool', 'spare_tool'].sort())

    // The next model turn sees the widened surface in its request tools and
    // can call the newly visible tool.
    adapter.enqueue(toolCallResponse('call-1', 'spare_tool', {}))
    adapter.enqueue([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: 'done' },
      { type: 'block-end', index: 0, block: { type: 'text', text: 'done' } },
      { type: 'usage', usage: { inputTokens: 10, outputTokens: 4 } },
      { type: 'finish', reason: { kind: 'stop' } },
    ])
    const idle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'use the spare tool' }], source: { kind: 'user' } }))
    await idle
    const lastRequest = adapter.requests.at(-1)
    expect(lastRequest?.tools?.map(tool => tool.name)).toContain('spare_tool')
  })

  it('waits for a running turn, then applies the swap in the same Session while later lifecycle operations queue behind it', async () => {
    const adapter = new GatedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const narrow = await addMember(ctx, workspaceId, 't5-narrow', { tools: { allow: ['ordinary_tool'] } })
    const agent = liveAgent(ctx, narrow)

    // Open a held turn so the edit lands while the agent is running.
    const turnDone = waitForIdle(ctx, agent)
    const running = waitForRunning(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'run' }], source: { kind: 'user' } }))
    await running

    const edit = ctx.agentTeam.updateMember({
      requestId: requestId('narrow-wait'), memberId: narrow.memberId, handle: 't5-narrow', description: 'Policy member',
      capabilities: { tools: { allow: ['ordinary_tool', 'spare_tool'] } },
    })
    // The edit is parked behind the running turn: it cannot resolve while the
    // agent is still working, and lifecycle operations queue behind the edit.
    const suspending = ctx.agentTeam.suspendMember({ requestId: requestId('suspend-after-edit'), memberId: narrow.memberId })
    const raced = await Promise.race([edit.then(() => 'settled'), new Promise<string>(resolve => { setTimeout(() => resolve('pending'), 50) })])
    expect(raced).toBe('pending')

    // Release the turn: the boundary applies the swap in the same Session,
    // then the queued suspend runs after it.
    adapter.release()
    const settled = await edit
    expect(settled.status.availability).toBe('active')
    expect(settled.status.member.sessionId).toBe(narrow.sessionId)
    expect(settled.status.member.capabilities).toEqual({ tools: { allow: ['ordinary_tool', 'spare_tool'] } })
    expect(toolNames(ctx, agent)).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'ordinary_tool', 'spare_tool'].sort())
    const suspended = await suspending
    expect(suspended.status.availability).toBe('suspended')
    await turnDone

    // Resume applies the stored intent at the next activation.
    const resumed = await ctx.agentTeam.resumeMember({ requestId: requestId('resume-after-wait'), memberId: narrow.memberId })
    expect(resumed.status.availability).toBe('active')
    expect(toolNames(ctx, liveAgent(ctx, narrow))).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'ordinary_tool', 'spare_tool'].sort())
  })

  it('keeps Team tools hidden from ordinary sessions outside the preset', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx } = shared
    const ordinary = await ctx.agents.create({ sessionId: SessionId('t6-ordinary') })
    testCleanups.push(async () => { await ordinary.dispose() })
    const names = toolNames(ctx, ordinary.agent)
    for (const teamTool of AGENT_TEAM_TOOL_NAMES) expect(names).not.toContain(teamTool)
    expect(names).not.toContain('ordinary_tool')
  })

  it('reports the stored configuration warnings after a failed apply, not the restored leftover', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    // Activation with a drifted name: stored intent already carries a warning.
    const member = await addMember(ctx, workspaceId, 't9-warn', { tools: { allow: ['tool-renamed-away', 'ordinary_tool'] } })
    const agent = liveAgent(ctx, member)
    const baseline = ctx.agentTeam.membersForClient({ workspaceId }).find(item => item.member.memberId === member.memberId)
    expect(baseline?.capabilityWarnings?.map(warning => warning.name)).toEqual(['tool-renamed-away'])

    const restrict = vi.spyOn(agent.ctx.tools, 'restrict').mockImplementationOnce(() => {
      throw new Error('temporary restriction failure (test)')
    })
    try {
      await expect(ctx.agentTeam.updateMember({
        requestId: requestId('t9-ghost'), memberId: member.memberId, handle: 't9-warn', description: 'Policy member',
        capabilities: { tools: { allow: ['ghost_tool', 'ordinary_tool'] } },
      })).rejects.toThrow('temporary restriction failure')

      // Warnings always describe the STORED configuration: the failed apply
      // restores the enforced surface, but the reported divergence is the one
      // the accepted edit carries — never a leftover from the restored state.
      const failed = ctx.agentTeam.membersForClient({ workspaceId }).find(item => item.member.memberId === member.memberId)
      expect(failed?.capabilityWarnings?.map(warning => warning.name)).toEqual(['ghost_tool'])
    } finally {
      restrict.mockRestore()
    }
  })

  it('does not let a stale retry roll a newer accepted configuration back', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    const member = await addMember(ctx, workspaceId, 't10-race', { tools: { allow: ['ordinary_tool'] } })
    const agent = liveAgent(ctx, member)

    // Edit A commits durably, but its runtime apply fails once.
    const restrict = vi.spyOn(agent.ctx.tools, 'restrict').mockImplementationOnce(() => {
      throw new Error('temporary restriction failure (test)')
    })
    const stale = {
      requestId: requestId('t10-stale'), memberId: member.memberId, handle: 't10-race',
      description: 'Policy member', capabilities: { tools: { allow: ['spare_tool'] } },
    }
    await expect(ctx.agentTeam.updateMember(stale)).rejects.toThrow('temporary restriction failure')
    restrict.mockRestore()

    // Edit B is accepted afterwards and applies fully.
    const current = await ctx.agentTeam.updateMember({
      requestId: requestId('t10-current'), memberId: member.memberId, handle: 't10-race',
      description: 'Policy member', capabilities: { tools: { allow: ['ordinary_tool', 'spare_tool'] } },
    })
    expect(current.status.member.capabilities?.tools?.allow).toEqual(['ordinary_tool', 'spare_tool'])
    expect(toolNames(ctx, agent)).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'ordinary_tool', 'spare_tool'].sort())

    // Retrying the stale request is idempotent in effect: it replays its own
    // receipt but must neither re-apply its own historical configuration over
    // the newer accepted one nor report the historical state back.
    const replayed = await ctx.agentTeam.updateMember(stale)
    expect(replayed.status.member.capabilities?.tools?.allow).toEqual(['ordinary_tool', 'spare_tool'])
    expect(replayed.status.availability).toBe('active')
    expect(toolNames(ctx, agent)).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'ordinary_tool', 'spare_tool'].sort())
    ctx.agentTeam.validateLedger()
  })

  it('keeps the pre-edit tool surface when an apply fails, then lets a retry finish the pending effect', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    const member = await addMember(ctx, workspaceId, 't8-tighten', { tools: { allow: ['ordinary_tool'] } })
    const agent = liveAgent(ctx, member)
    const before = toolNames(ctx, agent)

    // The edit's ledger commit succeeds; only the first runtime apply of the
    // new restriction fails once.
    const restrict = vi.spyOn(agent.ctx.tools, 'restrict').mockImplementationOnce(() => {
      throw new Error('temporary restriction failure (test)')
    })
    const request = {
      requestId: requestId('t8-tighten'), memberId: member.memberId, handle: 't8-tighten',
      description: 'Policy member', capabilities: { tools: { allow: ['spare_tool'] } },
    }
    try {
      await expect(ctx.agentTeam.updateMember(request)).rejects.toThrow('temporary restriction failure')

      // A failed apply never widens the surface: the pre-edit restriction
      // stays in force until a new one is actually installed.
      expect(toolNames(ctx, agent)).toEqual(before)

      // The same-request retry performs no second business commit, yet it
      // completes the effect the first attempt left undone: one coherent
      // surface matching the currently accepted configuration.
      const retried = await ctx.agentTeam.updateMember(request)
      expect(retried.status.member.capabilities?.tools?.allow).toEqual(['spare_tool'])
      expect(toolNames(ctx, agent)).toEqual([...MEMBER_NARROWED_TOOL_NAMES, 'spare_tool'].sort())
      ctx.agentTeam.validateLedger()
    } finally {
      restrict.mockRestore()
    }
  })

  it('distinguishes applied, already-applied, and deferred edits on the response and the roster', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    const member = await addMember(ctx, workspaceId, 't11-effect', { tools: { allow: ['ordinary_tool'] } })
    const roster = () => ctx.agentTeam.membersForClient({ workspaceId }).find(item => item.member.memberId === member.memberId)
    expect(ctx.agentTeam.members().find(item => item.member.memberId === member.memberId)?.capabilityState).toBe('applied')
    expect(roster()?.capabilityState).toBe('applied')

    // A live edit that installs effects reports them as applied.
    const first = await ctx.agentTeam.updateMember({
      requestId: requestId('t11-widen'), memberId: member.memberId, handle: 't11-effect',
      description: 'Policy member', capabilities: { tools: { allow: ['ordinary_tool', 'spare_tool'] } },
    })
    expect(first.effect).toBe('applied')
    expect(first.status.capabilityState).toBe('applied')

    // Re-submitting the accepted configuration under a new id changes nothing.
    const again = await ctx.agentTeam.updateMember({
      requestId: requestId('t11-same'), memberId: member.memberId, handle: 't11-effect',
      description: 'Policy member', capabilities: { tools: { allow: ['ordinary_tool', 'spare_tool'] } },
    })
    expect(again.effect).toBe('already-applied')
    expect(again.status.capabilityState).toBe('applied')

    // A suspended Member has no live surface: the edit is saved and deferred
    // explicitly, and both the response and the roster report pending.
    await ctx.agentTeam.suspendMember({ requestId: requestId('t11-suspend'), memberId: member.memberId })
    expect(roster()?.capabilityState).toBe('pending')
    const deferred = await ctx.agentTeam.updateMember({
      requestId: requestId('t11-deferred'), memberId: member.memberId, handle: 't11-effect',
      description: 'Policy member', capabilities: { tools: { allow: ['spare_tool'] } },
    })
    expect(deferred.effect).toBe('deferred:no-live-handle')
    expect(deferred.status.capabilityState).toBe('pending')
    expect(roster()?.capabilityState).toBe('pending')
    expect(roster()?.availability).toBe('suspended')
  })

  it('surfaces a failed apply as a routable diagnostic with correlation ids, cleared when the effect lands', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    const member = await addMember(ctx, workspaceId, 't12-diag', { tools: { allow: ['ordinary_tool'] } })
    const agent = liveAgent(ctx, member)
    const restrict = vi.spyOn(agent.ctx.tools, 'restrict').mockImplementationOnce(() => {
      throw new Error('temporary restriction failure (test)')
    })
    const request = {
      requestId: requestId('t12-fail'), memberId: member.memberId, handle: 't12-diag',
      description: 'Policy member', capabilities: { tools: { allow: ['ordinary_tool', 'spare_tool'] } },
    }
    try {
      await expect(ctx.agentTeam.updateMember(request)).rejects.toThrow('temporary restriction failure')

      // The failure stays a loud rejection for the caller, and is also kept as
      // a routable, member-visible diagnostic carrying the correlation ids.
      const failed = ctx.agentTeam.membersForClient({ workspaceId }).find(item => item.member.memberId === member.memberId)
      expect(failed?.diagnostic?.class).toBe('capability-apply')
      expect(failed?.diagnostic?.detail).toContain('t12-fail')
      expect(failed?.diagnostic?.detail).toMatch(/operationId=\S+/)
      expect(failed?.diagnostic?.detail).toContain('temporary restriction failure (test)')
      expect(failed?.capabilityState).toBe('pending')
      expect(failed?.availability).toBe('active')
      expect(failed?.presence).toBe('error')

      // The same-request retry finishes the effect and retires the diagnostic.
      const retried = await ctx.agentTeam.updateMember(request)
      expect(retried.effect).toBe('applied')
      expect(retried.status.diagnostic).toBeUndefined()
      expect(retried.status.capabilityState).toBe('applied')
      const cleared = ctx.agentTeam.membersForClient({ workspaceId }).find(item => item.member.memberId === member.memberId)
      expect(cleared?.diagnostic).toBeUndefined()
      expect(cleared?.capabilityState).toBe('applied')
      ctx.agentTeam.validateLedger()
    } finally {
      restrict.mockRestore()
    }
  })

  it('pins a model edit onto the live turn route and replaces it without clearing', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const member = await addMember(ctx, workspaceId, 't13-model')
    const agent = liveAgent(ctx, member)

    // Pinning a model is a live effect: the stored override is accepted, the
    // response says the effect landed, and the same Session's next turn runs
    // the pinned route.
    const pinned = await ctx.agentTeam.updateMember({
      requestId: requestId('t13-pin'), memberId: member.memberId, handle: 't13-model',
      description: 'Policy member', model: { provider: 'mock', model: 'pinned' },
    })
    expect(pinned.effect).toBe('applied')
    expect(pinned.status.member.model).toEqual({ provider: 'mock', model: 'pinned' })
    expect(pinned.status.member.sessionId).toBe(member.sessionId)
    expect(pinned.status.capabilityState).toBe('applied')

    adapter.enqueue([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: 'done' },
      { type: 'block-end', index: 0, block: { type: 'text', text: 'done' } },
      { type: 'usage', usage: { inputTokens: 10, outputTokens: 4 } },
      { type: 'finish', reason: { kind: 'stop' } },
    ])
    const firstIdle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'run' }], source: { kind: 'user' } }))
    await firstIdle
    const firstRequest = adapter.requests.at(-1)
    expect(firstRequest?.provider).toBe('mock')
    expect(firstRequest?.model).toBe('pinned')
    expect(firstRequest?.sessionId).toBe(member.sessionId)

    // A Member always runs an explicit route: clearing is refused, and the stored pin stays in force.
    await expect(ctx.agentTeam.updateMember({
      requestId: requestId('t13-unpin'), memberId: member.memberId, handle: 't13-model',
      description: 'Policy member', model: null,
    })).rejects.toThrow(/cannot be cleared/)

    // Replacing the route is the same live effect: the next turn in the same Session runs the new model.
    const replaced = await ctx.agentTeam.updateMember({
      requestId: requestId('t13-replace'), memberId: member.memberId, handle: 't13-model',
      description: 'Policy member', model: { provider: 'mock', model: 'replaced' },
    })
    expect(replaced.effect).toBe('applied')
    expect(replaced.status.member.model).toEqual({ provider: 'mock', model: 'replaced' })

    adapter.enqueue([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: 'again' },
      { type: 'block-end', index: 0, block: { type: 'text', text: 'again' } },
      { type: 'usage', usage: { inputTokens: 10, outputTokens: 4 } },
      { type: 'finish', reason: { kind: 'stop' } },
    ])
    const secondIdle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'again' }], source: { kind: 'user' } }))
    await secondIdle
    expect(adapter.requests.at(-1)?.provider).toBe('mock')
    expect(adapter.requests.at(-1)?.model).toBe('replaced')
    expect(adapter.requests.at(-1)?.sessionId).toBe(member.sessionId)
  })

  it('defers a skills edit to the turn boundary without interrupting the running turn', async () => {
    const adapter = new GatedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const member = await addMember(ctx, workspaceId, 't14-skills')
    const agent = liveAgent(ctx, member)
    const skillsDir = join(member.privateMemoryPath, 'skills')
    await mkdir(skillsDir, { recursive: true })
    await writeFile(join(skillsDir, 'alpha.md'), '---\nname: alpha\ndescription: Alpha skill\n---\n\nAlpha body.\n')
    await writeFile(join(skillsDir, 'beta.md'), '---\nname: beta\ndescription: Beta skill\n---\n\nBeta body.\n')
    await vi.waitFor(async () => {
      const names = await catalogNames(ctx, agent)
      expect(names).toContain('alpha')
      expect(names).toContain('beta')
    })

    // Selecting while idle applies immediately: the live catalog narrows.
    const selected = await ctx.agentTeam.updateMember({
      requestId: requestId('t14-select'), memberId: member.memberId, handle: 't14-skills',
      description: 'Policy member', capabilities: { skills: { allow: ['alpha'] } },
    })
    expect(selected.effect).toBe('applied')
    expect(await catalogNames(ctx, agent)).toEqual(['alpha'])

    // Widen while a turn is running: the edit parks at the boundary, the
    // running turn keeps its pre-edit catalog, and nothing interrupts it.
    const turnDone = waitForIdle(ctx, agent)
    const running = waitForRunning(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'run' }], source: { kind: 'user' } }))
    await running
    const edit = ctx.agentTeam.updateMember({
      requestId: requestId('t14-widen'), memberId: member.memberId, handle: 't14-skills',
      description: 'Policy member', capabilities: { skills: { allow: ['alpha', 'beta'] } },
    })
    const raced = await Promise.race([edit.then(() => 'settled'), new Promise<string>(resolve => { setTimeout(() => resolve('pending'), 50) })])
    expect(raced).toBe('pending')
    expect(await catalogNames(ctx, agent)).toEqual(['alpha'])

    adapter.release()
    const settled = await edit
    expect(settled.effect).toBe('applied')
    expect(settled.status.capabilityState).toBe('applied')
    expect(settled.status.member.sessionId).toBe(member.sessionId)
    await turnDone
    expect(await catalogNames(ctx, agent)).toEqual(['alpha', 'beta'])
    ctx.agentTeam.validateLedger()
  })
})

describe('profile extra tool-name grants', () => {
  it('declares a granted global tool, executes it as the Member, and withdraws it on the next turn', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const body = vi.fn(async () => [{ type: 'text' as const, text: 'granted execution' }])
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't23_foreign', description: 'foreign', parameters: {}, execute: body,
    })))
    const setGrants = useExtraToolGrants(ctx, [])
    const member = await addMember(ctx, workspaceId, 't23-granted')
    const agent = liveAgent(ctx, member)

    expect(toolNames(ctx, agent)).not.toContain('t23_foreign')
    setGrants(['t23_foreign'])
    const noAdmission = await executeToolFixture(ctx, {
      signal: new AbortController().signal, callId: ToolCallId('t23-no-admission'),
      name: 't23_foreign', arguments: {}, agent,
    })
    expect(noAdmission.isError).toBe(true)
    expect(body).not.toHaveBeenCalled()

    adapter.enqueue(toolCallResponse('t23-model-call', 't23_foreign', {}))
    adapter.enqueue(stopResponse('granted run complete'))
    const grantedIdle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'use the granted tool' }], source: { kind: 'user' } }))
    await grantedIdle
    expect(adapter.requests[0]?.tools?.map(tool => tool.name)).toContain('t23_foreign')
    expect(body).toHaveBeenCalledTimes(1)

    setGrants([])
    adapter.enqueue(stopResponse('withdrawn'))
    const withdrawnIdle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'run without it' }], source: { kind: 'user' } }))
    await withdrawnIdle
    expect(adapter.requests.at(-1)?.tools?.map(tool => tool.name)).not.toContain('t23_foreign')
    const withdrawn = await executeToolFixture(ctx, {
      signal: new AbortController().signal, callId: ToolCallId('t23-withdrawn'),
      name: 't23_foreign', arguments: {}, agent,
    })
    expect(withdrawn.isError).toBe(true)
  })

  it('reopens a baseline name omitted by the Member allow-list without reopening the Worker switch', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const setGrants = useExtraToolGrants(ctx, [])
    const member = await addMember(ctx, workspaceId, 't23b-reopen', {
      tools: { allow: ['spare_tool'] },
    })
    const agent = liveAgent(ctx, member)
    expect(toolNames(ctx, agent)).not.toContain('ordinary_tool')
    expect(toolNames(ctx, agent)).not.toContain('team_worker')

    setGrants(['ordinary_tool', 'team_worker', 'working_directory'])
    adapter.enqueue(stopResponse('allow-list reopened'))
    const idle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'use the reopened tool' }], source: { kind: 'user' } }))
    await idle
    const declared = adapter.requests.at(-1)?.tools?.map(tool => tool.name) ?? []
    expect(declared).toContain('ordinary_tool')
    expect(declared).toContain('team_switch_workspace')
    expect(declared).not.toContain('team_worker')

    const signal = new AbortController().signal
    const toolStep = ToolStep.capture(ctx.tools, agent)
    const reopened = await executeModelToolFixture(ctx, {
      signal, callId: ToolCallId('t23b-reopened'), name: 'ordinary_tool', arguments: {}, agent, toolStep,
    })
    expect(reopened.isError).not.toBe(true)
  })

  it('uses the same grant list after create and suspend/resume reactivation', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't23c_reactivated', description: 'reactivated', parameters: {},
      execute: async () => [{ type: 'text', text: 'ok' }],
    })))
    useExtraToolGrants(ctx, ['t23c_reactivated'])
    const member = await addMember(ctx, workspaceId, 't23c-reactivation')
    expect(toolNames(ctx, liveAgent(ctx, member))).toContain('t23c_reactivated')

    await ctx.agentTeam.suspendMember({ requestId: requestId('t23c-suspend'), memberId: member.memberId })
    const resumed = await ctx.agentTeam.resumeMember({ requestId: requestId('t23c-resume'), memberId: member.memberId })
    expect(resumed.status.availability).toBe('active')
    const agent = liveAgent(ctx, member)
    expect(toolNames(ctx, agent)).toContain('t23c_reactivated')

    adapter.enqueue(stopResponse('resumed grant'))
    const idle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'continue' }], source: { kind: 'user' } }))
    await idle
    expect(adapter.requests.at(-1)?.tools?.map(tool => tool.name)).toContain('t23c_reactivated')
  })

  it('reapplies the profile grant to a swapped-in generation', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-10-20T08:00:00Z'))
      const adapter = new ScriptedAdapter()
      const host = await realHarness(adapter)
      const { ctx, workspaceId, pressureState } = host
      const body = vi.fn(async () => [{ type: 'text' as const, text: 'successor grant' }])
      testCleanups.push(ctx.tools.register(defineContentToolFixture({
        name: 't23d_successor', description: 'successor generation', parameters: {}, execute: body,
      })))
      useExtraToolGrants(ctx, ['t23d_successor'])
      const project = await ctx.agentTeam.createProject({
        requestId: requestId('t23d-project'), workspaceId, name: 'engineering', description: 'Generation swap',
      })
      const added = await ctx.agentTeam.addMember({
        requestId: requestId('t23d-add'), workspaceId, handle: 't23d-generation',
        description: 'Policy member', presetId: 'team-member',
        projectRefs: [project.project.projectRef], model: { provider: 'mock', model: 'mock' },
      })
      const member = {
        memberId: added.status.member.memberId,
        sessionId: added.status.member.sessionId,
        model: { provider: 'mock' as const, model: 'mock' as const },
        privateMemoryPath: added.status.member.privateMemoryPath,
      }
      const first = liveAgent(ctx, member)
      expect(toolNames(ctx, first)).toContain('t23d_successor')
      adapter.enqueue(stopResponse('first generation'))
      const firstIdle = waitForIdle(ctx, first)
      first.followup(createUserMessage({ content: [{ type: 'text', text: 'open the generation' }], source: { kind: 'user' } }))
      await firstIdle

      pressureState.bySession.set(member.sessionId, 130_000)
      await vi.advanceTimersByTimeAsync(61 * 60_000)
      adapter.enqueue(toolCallResponse('t23d-successor-call', 't23d_successor', {}))
      adapter.enqueue(stopResponse('successor complete'))
      await ctx.agentTeam.startThread({
        kind: 'discussion', requestId: requestId('t23d-wake'), workspaceId,
        projectRef: project.project.projectRef, body: '@t23d-generation continue here',
      })
      const successorId = await vi.waitFor(() => {
        const current = ctx.agentTeam.members().find(entry => entry.member.memberId === member.memberId)
        if (current === undefined || current.member.sessionId === member.sessionId) throw new Error('swap not applied yet')
        return current.member.sessionId
      }, { timeout: 20_000 })
      const successor = await vi.waitFor(() => {
        const live = ctx.agents.get(successorId)
        if (live === undefined) throw new Error('successor not live yet')
        return live
      }, { timeout: 20_000 })
      // A new generation is idle before its wake arrives; wait for actual work first.
      await vi.waitFor(() => {
        expect(adapter.requests.some(request => request.sessionId === successorId)).toBe(true)
      }, { timeout: 20_000 })
      for (let index = 0; index < 1000 && successor.status !== 'idle'; index += 1) {
        await vi.advanceTimersByTimeAsync(10)
      }
      expect(
        successor.status,
        `successor status; requests=${adapter.requests.map(request => request.sessionId).join(',')}`,
      ).toBe('idle')

      const successorRequests = adapter.requests.filter(request => request.sessionId === successorId)
      expect(successorRequests).not.toHaveLength(0)
      expect(successorRequests[0]?.tools?.map(tool => tool.name)).toContain('t23d_successor')
      expect(body).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('uses the latest grants for a second turn that starts without an idle boundary', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't24_next_turn', description: 'next turn', parameters: {}, execute: async () => [{ type: 'text', text: 'ok' }],
    })))
    const setGrants = useExtraToolGrants(ctx, [])
    const member = await addMember(ctx, workspaceId, 't24-consecutive')
    const agent = liveAgent(ctx, member)
    const statuses: string[] = []
    const observeStatus = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent) statuses.push(status)
    })
    testCleanups.push(() => { observeStatus() })

    const firstRequest = Promise.withResolvers<void>()
    const baseStream = adapter.stream.bind(adapter)
    vi.spyOn(adapter, 'stream').mockImplementation(async function* (options) {
      const requestNumber = adapter.requests.length + 1
      if (requestNumber === 1) firstRequest.resolve()
      yield* baseStream(options)
    })
    adapter.enqueue(stopResponse('first'))
    adapter.enqueue(stopResponse('second'))
    const idle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'first' }], source: { kind: 'user' } }))
    await firstRequest.promise
    setGrants(['t24_next_turn'])
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'second' }], source: { kind: 'user' } }))
    await idle

    expect(adapter.requests).toHaveLength(2)
    expect(adapter.requests[0]?.tools?.map(tool => tool.name)).not.toContain('t24_next_turn')
    expect(adapter.requests[1]?.tools?.map(tool => tool.name)).toContain('t24_next_turn')
    // Both turns ran under one continuous running phase; the queued next-turn
    // message never materialized an idle boundary between them.
    expect(statuses.filter(status => status === 'running')).toHaveLength(1)
    expect(statuses.filter(status => status === 'idle')).toHaveLength(1)
  })

  it('does not let a delayed boundary apply overwrite the grants frozen by a new turn', async () => {
    const adapter = new GatedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const executedA = vi.fn(async () => [{ type: 'text' as const, text: 'a' }])
    const executedB = vi.fn(async () => [{ type: 'text' as const, text: 'b' }])
    const executedC = vi.fn(async () => [{ type: 'text' as const, text: 'c' }])
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't32_frozen_a', description: 'frozen a', parameters: {}, execute: executedA,
    })))
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't32_frozen_b', description: 'frozen b', parameters: {}, execute: executedB,
    })))
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't32_frozen_c', description: 'frozen c', parameters: {}, execute: executedC,
    })))
    const setGrants = useExtraToolGrants(ctx, ['t32_frozen_a'])
    const member = await addMember(ctx, workspaceId, 't32-frozen-turn')
    const agent = liveAgent(ctx, member)
    const service = ctx.agentTeam as unknown as { applyWorkerExposure(enabled: boolean): Promise<void> }
    const config = ctx.agentTeam.config as unknown as { worker: { get(): { enabled: boolean } } }
    const originalWorker = config.worker
    testCleanups.push(() => { config.worker = originalWorker })
    const currentWorker = config.worker.get()
    config.worker = { get: () => ({ ...currentWorker, enabled: true }) }

    const running = waitForRunning(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'hold the first turn' }], source: { kind: 'user' } }))
    await running
    const applying = service.applyWorkerExposure(true)
    let scheduled = false
    const observe = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject !== agent || status !== 'idle' || scheduled) return
      scheduled = true
      setGrants(['t32_frozen_b'])
      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'start the frozen turn' }], source: { kind: 'user' } }))
      // The new turn has already frozen B at its turn/start. A delayed boundary
      // apply now reads C; it must not replace that turn's frozen list.
      setGrants(['t32_frozen_c'])
    })
    testCleanups.push(() => { observe() })

    adapter.enqueue(stopResponse('first turn complete'))
    adapter.enqueue(toolCallResponse('t32-frozen-b', 't32_frozen_b', {}))
    adapter.enqueue(stopResponse('second turn complete'))
    adapter.release()
    await vi.waitFor(() => {
      expect(scheduled).toBe(true)
      expect(adapter.requests).toHaveLength(4)
    })
    await applying

    const frozenTurnRequest = adapter.requests[2]
    expect(frozenTurnRequest?.tools?.map(tool => tool.name)).toContain('t32_frozen_b')
    expect(frozenTurnRequest?.tools?.map(tool => tool.name)).not.toContain('t32_frozen_c')
    expect(executedA).not.toHaveBeenCalled()
    expect(executedB).toHaveBeenCalledTimes(1)
    expect(executedC).not.toHaveBeenCalled()
  })

  it('does not let a delayed capability apply overwrite the grants frozen by a new turn', async () => {
    const adapter = new GatedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const executedA = vi.fn(async () => [{ type: 'text' as const, text: 'a' }])
    const executedB = vi.fn(async () => [{ type: 'text' as const, text: 'b' }])
    const executedC = vi.fn(async () => [{ type: 'text' as const, text: 'c' }])
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't34_edit_a', description: 'edit a', parameters: {}, execute: executedA,
    })))
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't34_edit_b', description: 'edit b', parameters: {}, execute: executedB,
    })))
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't34_edit_c', description: 'edit c', parameters: {}, execute: executedC,
    })))
    const setGrants = useExtraToolGrants(ctx, ['t34_edit_a'])
    const member = await addMember(ctx, workspaceId, 't34-edit-turn', { tools: { allow: ['ordinary_tool'] } })
    const agent = liveAgent(ctx, member)

    const running = waitForRunning(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'hold the first turn' }], source: { kind: 'user' } }))
    await running
    const editing = ctx.agentTeam.updateMember({
      requestId: requestId('t34-edit'), memberId: member.memberId, handle: 't34-edit-turn',
      description: 'Policy member', capabilities: { tools: { allow: ['spare_tool'] } },
    })
    let scheduled = false
    const observe = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject !== agent || status !== 'idle' || scheduled) return
      scheduled = true
      setGrants(['t34_edit_b'])
      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'start the frozen turn' }], source: { kind: 'user' } }))
      // The capability apply may resume only after the new turn has frozen B.
      // Its delayed grant read C must not replace B in that turn.
      setGrants(['t34_edit_c'])
    })
    testCleanups.push(() => { observe() })

    adapter.enqueue(stopResponse('first turn complete'))
    adapter.enqueue(toolCallResponse('t34-edit-b', 't34_edit_b', {}))
    adapter.enqueue(stopResponse('second turn complete'))
    adapter.release()
    await vi.waitFor(() => {
      expect(scheduled).toBe(true)
      expect(adapter.requests).toHaveLength(4)
    })
    const settled = await editing

    const frozenTurnRequest = adapter.requests[2]
    expect(frozenTurnRequest?.tools?.map(tool => tool.name)).toContain('t34_edit_b')
    expect(frozenTurnRequest?.tools?.map(tool => tool.name)).not.toContain('t34_edit_c')
    expect(executedA).not.toHaveBeenCalled()
    expect(executedB).toHaveBeenCalledTimes(1)
    expect(executedC).not.toHaveBeenCalled()
    expect(settled.effect).toBe('applied')
    expect(settled.status.member.capabilities?.tools?.allow).toEqual(['spare_tool'])
  })

  it.each(['capability', 'worker'] as const)('releases a pending %s boundary apply when the Host shuts down', async (kind) => {
    const cleanups: Array<() => Promise<void>> = []
    testCleanups.push(async () => {
      for (const cleanup of cleanups.reverse()) await cleanup()
    })
    const host = await buildSharedHarness(fn => cleanups.push(fn))
    const adapter = new GatedAdapter()
    testCleanups.push(host.ctx.llm.registerAdapter(['mock'], adapter))
    const member = await addMember(host.ctx, host.workspaceId, `t35-shutdown-${kind}`)
    const agent = liveAgent(host.ctx, member)
    const service = host.ctx.agentTeam as unknown as {
      applyWorkerExposure(enabled: boolean): Promise<void>
      memberRuntime: {
        turnWaitResolvers: Set<unknown>
        awaitTurnBoundary(active: unknown): Promise<string>
      }
    }
    const boundaries = vi.spyOn(service.memberRuntime, 'awaitTurnBoundary')
    const running = waitForRunning(host.ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'keep this request pending' }], source: { kind: 'user' } }))
    await running
    const applying = kind === 'worker'
      ? service.applyWorkerExposure(false)
      : host.ctx.agentTeam.updateMember({
        requestId: requestId('t35-shutdown-edit'), memberId: member.memberId,
        handle: `t35-shutdown-${kind}`, description: 'Changed while running', capabilities: { tools: { allow: ['spare_tool'] } },
      })
    let settled = false
    let failure: unknown
    const observed = applying.then(
      () => { settled = true },
      (error: unknown) => { failure = error; settled = true },
    )
    await vi.waitFor(() => expect(service.memberRuntime.turnWaitResolvers.size).toBe(1))
    const disposing = host.teamFiber.dispose()
    try {
      await vi.waitFor(() => expect(settled).toBe(true), { timeout: 1000 })
      expect(failure).toBeUndefined()
      expect(boundaries).toHaveBeenCalledTimes(1)
    } finally {
      adapter.release()
      await observed
      await disposing
      boundaries.mockRestore()
    }
  })

  it('checks the selected registration’s Member identity and step admission', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const body = vi.fn(async () => [{ type: 'text' as const, text: 'admitted' }])
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't25_conditioned', description: 'conditioned', parameters: {}, execute: body,
    })))
    const hiddenBody = vi.fn(async () => [{ type: 'text' as const, text: 'must not run' }])
    const hiddenTool = defineContentToolFixture({
      name: 't25_hidden', description: 'hidden', parameters: {}, execute: hiddenBody,
    })
    testCleanups.push(ctx.tools.include({
      get: (name, scope) => !scope && name === hiddenTool.name ? hiddenTool : undefined,
      getAll: scope => scope ? [] : [hiddenTool],
    }))
    const guardedBody = vi.fn(async () => [{ type: 'text' as const, text: 'must not run' }])
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't25_pre_execute_denied', description: 'plugin guard', parameters: {}, execute: guardedBody,
    })))
    useExtraToolGrants(ctx, ['t25_conditioned', 't25_hidden', 't25_pre_execute_denied'])
    const member = await addMember(ctx, workspaceId, 't25-admission')
    const agent = liveAgent(ctx, member)
    const preExecuteDeny = ctx.on('tools/pre-execute', async (execution, next) => {
      if (execution.agent === agent && execution.name === 't25_pre_execute_denied') {
        return { kind: 'deny' as const, reason: 'plugin-owned execution guard' }
      }
      return next()
    })
    testCleanups.push(() => { preExecuteDeny() })

    adapter.enqueue(stopResponse('conditioned'))
    const idle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'prepare a step' }], source: { kind: 'user' } }))
    await idle
    const declared = adapter.requests.at(-1)?.tools?.map(tool => tool.name) ?? []
    expect(declared).toContain('t25_conditioned')
    expect(declared).toContain('t25_pre_execute_denied')
    expect(declared).not.toContain('t25_hidden')

    const signal = new AbortController().signal
    const toolStep = ToolStep.capture(ctx.tools, agent)
    const admitted = await executeModelToolFixture(ctx, {
      signal, callId: ToolCallId('t25-admitted'), name: 't25_conditioned', arguments: {}, agent, toolStep,
    })
    expect(admitted.isError).not.toBe(true)
    expect(body).toHaveBeenCalledTimes(1)
    let nested: Awaited<ReturnType<typeof executeToolFixture>> | undefined
    const nestedCall = ctx.on('tools/pre-execute', async (execution, next) => {
      if (execution.agent === agent && execution.name === 'ordinary_tool' && nested === undefined) {
        nested = await executeToolFixture(ctx, {
          signal, callId: ToolCallId('t25-nested'), name: 't25_conditioned', arguments: {}, agent,
          parent: { token: execution.token, host: execution.host }, toolStep,
        })
      }
      return next()
    })
    testCleanups.push(() => { nestedCall() })
    const outer = await executeModelToolFixture(ctx, {
      signal, callId: ToolCallId('t25-outer'), name: 'ordinary_tool', arguments: {}, agent, toolStep,
    })
    expect(outer.isError).not.toBe(true)
    expect(nested?.isError).not.toBe(true)
    expect(body).toHaveBeenCalledTimes(2)
    const hidden = await executeModelToolFixture(ctx, {
      signal, callId: ToolCallId('t25-hidden'), name: 't25_hidden', arguments: {}, agent, toolStep,
    })
    expect(hidden.isError).toBe(true)
    expect(hiddenBody).not.toHaveBeenCalled()
    const guarded = await executeModelToolFixture(ctx, {
      signal, callId: ToolCallId('t25-pre-execute'), name: 't25_pre_execute_denied', arguments: {}, agent, toolStep,
    })
    expect(guarded.isError).toBe(true)
    expect(guardedBody).not.toHaveBeenCalled()

    const sibling = liveAgent(ctx, await addMember(ctx, workspaceId, 't25-sibling'))
    const foreign = await executeModelToolFixture(ctx, {
      signal, callId: ToolCallId('t25-foreign'), name: 't25_conditioned', arguments: {}, agent: sibling, toolStep,
    })
    expect(foreign.isError).toBe(true)
    expect(body).toHaveBeenCalledTimes(2)
  })

  it('keeps a nearer same-definition registration independent of a hidden ancestor', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const body = vi.fn(async () => [{ type: 'text' as const, text: 'near registration' }])
    const definition = defineContentToolFixture({
      name: 't25b_near_shadow', description: 'same definition near', parameters: {}, execute: body,
    })
    const far = ctx.tools.include({
      get: (name, scope) => !scope && name === definition.name ? definition : undefined,
      getAll: scope => scope ? [] : [definition],
    })
    testCleanups.push(() => { far() })
    const setGrants = useExtraToolGrants(ctx, [])
    const member = await addMember(ctx, workspaceId, 't25b-shadow')
    const agent = liveAgent(ctx, member)
    const near = agent.ctx.tools.register(definition)
    testCleanups.push(() => { near() })
    setGrants(['t25b_near_shadow'])

    adapter.enqueue(stopResponse('near shadow'))
    const idle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'use the near registration' }], source: { kind: 'user' } }))
    await idle
    expect(adapter.requests.at(-1)?.tools?.map(tool => tool.name)).toContain('t25b_near_shadow')

    const signal = new AbortController().signal
    const toolStep = ToolStep.capture(ctx.tools, agent)
    const admitted = await executeModelToolFixture(ctx, {
      signal, callId: ToolCallId('t25b-near'), name: 't25b_near_shadow', arguments: {}, agent, toolStep,
    })
    expect(admitted.isError).not.toBe(true)
    expect(body).toHaveBeenCalledTimes(1)
  })

  it.each([['same', 'native'], ['different', 'native'], ['same', 'ptc'], ['different', 'ptc']] as const)(
    'invalidates step admission after a %s-object re-registration on %s and admits the replacement next step',
    async (kind, mode) => {
      const adapter = new ScriptedAdapter()
      const { ctx, workspaceId } = await buildSharedHarness(dispose => testCleanups.push(dispose), mode)
      ctx.llm.registerAdapter(['mock'], adapter)
      const calls: string[] = []
      const definition = defineContentToolFixture({
        name: 't26_replaceable', description: 'replaceable', parameters: {},
        execute: async () => {
          calls.push('definition')
          return [{ type: 'text', text: 'definition' }]
        },
      })
      let unregister = ctx.tools.register(definition)
      testCleanups.push(() => { unregister() })
      useExtraToolGrants(ctx, ['t26_replaceable'])
      const member = await addMember(ctx, workspaceId, `t26-${kind}`)
      const agent = liveAgent(ctx, member)

      adapter.enqueue(stopResponse('granted'))
      const idle = waitForIdle(ctx, agent)
      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'grant it' }], source: { kind: 'user' } }))
      await idle
      const signal = new AbortController().signal
      const staleSet = ToolStep.capture(ctx.tools, agent)
      await ctx.systemPrompt.assemble({ scope: agent, toolStep: staleSet })

      unregister()
      const replacement = kind === 'same' ? definition : defineContentToolFixture({
        name: 't26_replaceable', description: 'replacement', parameters: {},
        execute: async () => {
          calls.push('replacement')
          return [{ type: 'text', text: 'replacement' }]
        },
      })
      unregister = ctx.tools.register(replacement)
      const stale = await executeModelToolFixture(ctx, {
        signal, callId: ToolCallId(`t26-stale-${kind}`), name: 't26_replaceable', arguments: {}, agent, toolStep: staleSet,
      })
      expect(stale.isError).toBe(true)
      expect(calls).toEqual([])

      const freshSet = ToolStep.capture(ctx.tools, agent)
      await ctx.systemPrompt.assemble({ scope: agent, toolStep: freshSet })
      const fresh = await executeModelToolFixture(ctx, {
        signal, callId: ToolCallId(`t26-fresh-${kind}`), name: 't26_replaceable', arguments: {}, agent, toolStep: freshSet,
      })
      expect(fresh.isError).not.toBe(true)
      expect(calls).toEqual([kind === 'same' ? 'definition' : 'replacement'])
    },
  )

  it('fails closed without throwing when tools/change cannot read a granted declaration', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const calls: string[] = []
    const definition = defineContentToolFixture({
      name: 't26_change_throws', description: 'fragile change read', parameters: {},
      execute: async () => {
        calls.push('executed')
        return [{ type: 'text', text: 'executed' }]
      },
    })
    const unregister = ctx.tools.register(definition)
    testCleanups.push(() => { unregister() })
    useExtraToolGrants(ctx, ['t26_change_throws'])
    const member = await addMember(ctx, workspaceId, 't26-change-throws')
    const agent = liveAgent(ctx, member)

    adapter.enqueue(stopResponse('granted'))
    const idle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'grant it' }], source: { kind: 'user' } }))
    await idle
    const signal = new AbortController().signal
    const step = ToolStep.capture(ctx.tools, agent)
    await ctx.systemPrompt.assemble({ scope: agent, toolStep: step })

    const originalGet = ctx.tools.get.bind(ctx.tools)
    const getSpy = vi.spyOn(ctx.tools, 'get').mockImplementation((name, scope) => {
      if (name === 't26_change_throws') throw new Error('tool registry unavailable')
      return originalGet(name, scope)
    })
    let unregisterTrigger: (() => void) | undefined
    try {
      expect(() => {
        unregisterTrigger = ctx.tools.register(defineContentToolFixture({
          name: 't26_change_trigger', description: 'trigger tools/change', parameters: {},
          execute: async () => [{ type: 'text', text: 'ok' }],
        }))
      }).not.toThrow()
    } finally {
      getSpy.mockRestore()
      unregisterTrigger?.()
    }
    const stale = await executeModelToolFixture(ctx, {
      signal, callId: ToolCallId('t26-change-throws-stale'), name: 't26_change_throws', arguments: {}, agent, toolStep: step,
    })
    expect(stale.isError).toBe(true)
    expect(calls).toEqual([])
  })

  it('materializes a selected name registered after turn start into the next step declaration', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const lateBody = vi.fn(async () => [{ type: 'text' as const, text: 'late executed' }])
    useExtraToolGrants(ctx, ['t27_late'])
    const member = await addMember(ctx, workspaceId, 't27-late-granted')
    const agent = liveAgent(ctx, member)
    const executed: string[] = []
    const observeExecution = agent.ctx.on('tools/pre-execute', async (execution, next) => {
      if (execution.agent === agent) executed.push(execution.name)
      return next()
    })
    testCleanups.push(() => { observeExecution() })
    let unregisterLate: (() => void) | undefined
    const observe = agent.ctx.on('session/event', (session, event) => {
      if (session !== agent.session || event.type !== 'turn/start' || unregisterLate !== undefined) return
      unregisterLate = ctx.tools.register(defineContentToolFixture({
        name: 't27_late', description: 'late', parameters: {}, execute: lateBody,
      }))
    })
    testCleanups.push(() => {
      observe()
      unregisterLate?.()
    })

    adapter.enqueue(toolCallResponse('t27-first-step', 'ordinary_tool', {}))
    adapter.enqueue(toolCallResponse('t27-late-step', 't27_late', {}))
    adapter.enqueue(stopResponse('late complete'))
    const idle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'run two steps' }], source: { kind: 'user' } }))
    await idle
    expect(adapter.requests).toHaveLength(3)
    expect(adapter.requests[0]?.tools?.map(tool => tool.name)).not.toContain('t27_late')
    expect(adapter.requests[1]?.tools?.map(tool => tool.name)).toContain('t27_late')
    expect(executed).toEqual(['ordinary_tool', 't27_late'])
    expect(lateBody).toHaveBeenCalledTimes(1)
  })

  it('uses the last accepted baseline when reading grants fails for the next turn', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const grant = 't28_read_failure'
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: grant, description: 'extra', parameters: {}, execute: async () => [{ type: 'text', text: 'ok' }],
    })))
    const setGrants = useExtraToolGrants(ctx, [grant])
    const member = await addMember(ctx, workspaceId, 't28-read-failure')
    const agent = liveAgent(ctx, member)
    const config = ctx.agentTeam.config as unknown as { extraToolGrants: { get(): readonly string[] } }

    const turnTools = async (text: string) => {
      adapter.enqueue(stopResponse(text))
      const idle = waitForIdle(ctx, agent)
      agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
      await idle
      return adapter.requests.at(-1)?.tools?.map(tool => tool.name)
    }

    expect(await turnTools('granted')).toContain(grant)
    config.extraToolGrants = { get: () => { throw new Error('grants read failed') } }
    const fallback = await turnTools('baseline')
    expect(fallback).toContain('ordinary_tool')
    expect(fallback).not.toContain(grant)
    expect(toolNames(ctx, agent)).not.toContain(grant)
    setGrants([grant])
    expect(await turnTools('recovered')).toContain(grant)
    expect(adapter.requests).toHaveLength(3)
  })

  it('tightens to the no-grant baseline when a grant install fails, then retries the saved grant next turn', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't28_fragile', description: 'fragile', parameters: {}, execute: async () => [{ type: 'text', text: 'ok' }],
    })))
    useExtraToolGrants(ctx, ['t28_fragile'])
    const member = await addMember(ctx, workspaceId, 't28-fallback')
    const agent = liveAgent(ctx, member)
    const originalRestrict = agent.ctx.tools.restrict.bind(agent.ctx.tools)
    const restrict = vi.spyOn(agent.ctx.tools, 'restrict').mockImplementation((filter) => {
      if (filter.allow?.includes('t28_fragile') === true) throw new Error('t28 grant install failed')
      return originalRestrict(filter)
    })

    adapter.enqueue(stopResponse('fallback baseline'))
    const fallbackIdle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'fallback' }], source: { kind: 'user' } }))
    await fallbackIdle
    expect(adapter.requests.at(-1)?.tools?.map(tool => tool.name)).not.toContain('t28_fragile')
    expect(toolNames(ctx, agent)).toEqual(expect.arrayContaining([...MEMBER_TOOL_NAMES, 'ordinary_tool']))
    restrict.mockRestore()

    adapter.enqueue(stopResponse('retry'))
    const retryIdle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'retry' }], source: { kind: 'user' } }))
    await retryIdle
    expect(adapter.requests.at(-1)?.tools?.map(tool => tool.name)).toContain('t28_fragile')
  })

  it('spends no model request when even the no-grant baseline cannot be established, then retries normally', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't29_retry', description: 'retry', parameters: {}, execute: async () => [{ type: 'text', text: 'ok' }],
    })))
    useExtraToolGrants(ctx, ['t29_retry'])
    const member = await addMember(ctx, workspaceId, 't29-zero-request')
    const agent = liveAgent(ctx, member)
    const restrict = vi.spyOn(agent.ctx.tools, 'restrict').mockImplementation(() => {
      throw new Error('t29 every restriction failed')
    })

    const blockedIdle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'must not reach the model' }], source: { kind: 'user' } }))
    await blockedIdle
    expect(adapter.requests).toHaveLength(0)
    expect(agent.session.ownEvents().filter(event => event.type === 'turn/start')).toHaveLength(1)
    expect(agent.session.ownEvents().filter(event => event.type === 'step/start')).toHaveLength(0)

    restrict.mockRestore()
    adapter.enqueue(stopResponse('recovered'))
    const retryIdle = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'retry normally' }], source: { kind: 'user' } }))
    await retryIdle
    expect(adapter.requests).toHaveLength(1)
    expect(adapter.requests[0]?.tools?.map(tool => tool.name)).toContain('t29_retry')
  })

  it('refuses the step before a model request when its pre-step refresh cannot restore even the baseline', async () => {
    const adapter = new ScriptedAdapter()
    useAdapter(adapter)
    const { ctx, workspaceId } = shared
    const body = vi.fn(async () => [{ type: 'text' as const, text: 'must not execute' }])
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't33_refresh_fragile', description: 'fragile refresh', parameters: {}, execute: body,
    })))
    useExtraToolGrants(ctx, ['t33_refresh_fragile'])
    const member = await addMember(ctx, workspaceId, 't33-refresh-failure')
    const agent = liveAgent(ctx, member)
    const originalRestrict = agent.ctx.tools.restrict.bind(agent.ctx.tools)
    let restrictCalls = 0
    const restrict = vi.spyOn(agent.ctx.tools, 'restrict').mockImplementation(filter => {
      restrictCalls += 1
      if (restrictCalls === 1) return originalRestrict(filter)
      throw new Error('t33 refresh restriction failed')
    })

    try {
      adapter.enqueue(toolCallResponse('t33-model', 't33_refresh_fragile', {}))
      adapter.enqueue(stopResponse('must not reach the model'))
      const idle = waitForIdle(ctx, agent)
      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'refresh must fail closed' }], source: { kind: 'user' } }))
      await idle

      expect(restrictCalls).toBe(3)
      expect(adapter.requests).toHaveLength(0)
      expect(body).not.toHaveBeenCalled()
      expect(agent.session.ownEvents().filter(event => event.type === 'step/start')).toHaveLength(0)
      expect(agent.session.ownEvents().filter(event => event.type === 'turn/end').at(-1)?.data.reason.kind).toBe('blocked')
    } finally {
      restrict.mockRestore()
    }
  })

  it('lists exact grant candidates outside activated baselines and protected controls', async () => {
    useAdapter(new EmptyAdapter())
    const { ctx, workspaceId } = shared
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 'team_worker', description: 'not the Team switch', parameters: {}, execute: async () => [{ type: 'text', text: 'never' }],
    })))
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't30_catalogued', description: 'catalogued', parameters: {}, execute: async () => [{ type: 'text', text: 'ok' }],
    })))
    testCleanups.push(ctx.tools.register(defineContentToolFixture({
      name: 't30_not a grant name', description: 'registered with a space', parameters: {}, execute: async () => [{ type: 'text', text: 'never' }],
    })))
    const scoped = await ctx.agents.create({ sessionId: SessionId('t30-manager-tool-scope') })
    testCleanups.push(() => scoped.dispose())
    testCleanups.push(scoped.agent.ctx.tools.register(defineContentToolFixture({
      name: 't30_ordinary_only', description: 'ordinary-only', parameters: {}, execute: async () => [{ type: 'text', text: 'never' }],
    })))
    for (const name of MANAGER_TEAM_TOOLS) {
      testCleanups.push(scoped.agent.ctx.tools.register(defineContentToolFixture({
        name, description: 'manager-owned', parameters: {}, execute: async () => [{ type: 'text', text: 'never' }],
      })))
    }
    const member = await addMember(ctx, workspaceId, 't30-member-scope')
    testCleanups.push(liveAgent(ctx, member).ctx.tools.register(defineContentToolFixture({
      name: 't30_member_scoped', description: 'member-scoped', parameters: {}, execute: async () => [{ type: 'text', text: 'ok' }],
    })))
    for (const name of ['team_task_create', 'team_task_get', 'team_task_list', 'team_task_update']) {
      testCleanups.push(ctx.tools.register(defineContentToolFixture({
        name, description: 'DSH shared board', parameters: {}, execute: async () => [{ type: 'text', text: 'never' }],
      })))
    }
    const catalog = ctx.agentTeam.toolCatalogForClient({})
    expect(catalog.names).toContain('t30_catalogued')
    expect(catalog.names).toContain('t30_not a grant name')
    expect(catalog.names).toContain('t30_member_scoped')
    expect(catalog.names).not.toContain('t30_ordinary_only')
    for (const name of ['team_task_create', 'team_task_get', 'team_task_list', 'team_task_update']) {
      expect(catalog.names).not.toContain(name)
    }
    expect(catalog.names).not.toContain('ordinary_tool')
    expect(catalog.names).not.toContain('spare_tool')
    expect(catalog.names).not.toContain('team_worker')
    expect(catalog.names).not.toContain('working_directory')
    for (const name of AGENT_TEAM_TOOL_NAMES) expect(catalog.names).not.toContain(name)
    for (const name of MANAGER_TEAM_TOOLS) expect(catalog.names).not.toContain(name)
    expect(catalog.names).toEqual([...catalog.names].sort())
  })
})

describe('a production plugin behind a profile grant', () => {
  it('resolves a production plugin’s relative target against the Member checkout', async () => {
    const host = await mountTeamMemberHost({
      prepare: provideQuietTokenMeter,
      presetPlugins: [{ id: 'team-tools', name: pathToFileURL(join(import.meta.dirname, 'helpers', 'team-tools-fixture.mjs')).href }],
      workingDirectory: 'real',
    })
    const adapter = new ScriptedAdapter()
    const disposeAdapter = host.ctx.llm.registerAdapter(['mock'], adapter)
    testCleanups.push(() => { disposeAdapter() })
    const member = await addMember(host.ctx, host.workspaceId, 't31-production-plugin')
    const agent = liveAgent(host.ctx, member)
    // The plugin is a real production package, mounted globally after Member
    // activation: the next turn's grant has to expose the late registration.
    const plugin = await host.ctx.plugin(ToolFs, {
      read: false, readImage: false, write: true, edit: false, applyPatch: false,
    })
    testCleanups.push(async () => { await plugin.dispose() })
    useExtraToolGrants(host.ctx, ['write'])
    expect(host.ctx.agentTeam.toolCatalogForClient({}).names).toContain('write')

    const checkout = join(host.root, 'checkout')
    const target = 'pr83-production.txt'
    const callers: Agent[] = []
    const observe = host.ctx.on('tools/pre-execute', async (execution, next) => {
      if (execution.name === 'write') callers.push(execution.agent!)
      return next()
    })
    testCleanups.push(() => { observe() })
    adapter.enqueue(toolCallResponse('t31-create', 'write', {
      file_path: target,
      content: 'written through the production plugin\n',
    }))
    adapter.enqueue(stopResponse('created'))
    const idle = waitForIdle(host.ctx, agent)
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'create the file' }], source: { kind: 'user' } }))
    await idle

    expect(adapter.requests[0]?.tools?.map(tool => tool.name)).toContain('write')
    expect(callers).toEqual([agent])
    expect(await realpath(host.ctx.workingDirectory.get(agent.session)!)).toBe(await realpath(checkout))
    expect(await readFile(join(checkout, target), 'utf8')).toBe('written through the production plugin\n')
    // This certifies one named production package, not the unknown plugin that
    // originally motivated issue #82.
    expect(String(ToolFs.name)).toBe('tool-fs')
  })
})

describe('Worker exposure at a pending turn boundary', () => {
  it('reads a capability edit accepted while the switch was waiting', async () => {
    const { ctx, workspaceId } = await mountTeamMemberHost({
      prepare: provideQuietTokenMeter,
      presetPlugins: [{ id: 'team-tools', name: pathToFileURL(join(import.meta.dirname, 'helpers', 'team-tools-fixture.mjs')).href }],
    })
    const disposeAdapter = ctx.llm.registerAdapter(['mock'], new EmptyAdapter())
    testCleanups.push(() => { disposeAdapter() })
    const member = await addMember(ctx, workspaceId, 't22-worker-switch-edit')
    const agent = liveAgent(ctx, member)
    const service = ctx.agentTeam as unknown as {
      readonly memberRuntime: { awaitTurnBoundary(handle: unknown): Promise<'waited'> }
      readonly handles: Map<AgentTeamMemberId, { agent: Agent }>
      readonly ledger: { updateMember(request: unknown): Promise<unknown> }
      applyWorkerExposure(enabled: boolean): Promise<void>
    }
    const config = ctx.agentTeam.config as unknown as { worker: { get(): { enabled: boolean } } }
    const current = config.worker.get()
    config.worker = { get: () => ({ ...current, enabled: true }) }
    const gate = Promise.withResolvers<void>()
    const wait = vi.spyOn(service.memberRuntime, 'awaitTurnBoundary').mockImplementation(async () => {
      await gate.promise
      return 'waited'
    })
    const applying = service.applyWorkerExposure(true)

    // Commit through the ledger itself: updateMember must also wait on a running
    // Member, so mocking its boundary wait would deadlock this arrangement.
    await service.ledger.updateMember({
      requestId: requestId('t22-narrow'), memberId: member.memberId, handle: 't22-worker-switch-edit',
      description: 'Policy member', capabilities: { tools: { allow: ['ordinary_tool'] } },
      actor: agentTeamHumanActor(),
    })
    gate.resolve()
    await applying
    wait.mockRestore()

    // The switch started with unrestricted intent, but it must apply the edit
    // accepted during its wait rather than restoring the pre-wait tool list.
    expect(toolNames(ctx, agent)).toContain('team_worker')
    expect(toolNames(ctx, agent)).not.toContain('spare_tool')
    ctx.agentTeam.validateLedger()
  })
})
