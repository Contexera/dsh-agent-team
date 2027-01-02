import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { createUserMessage, LlmAdapter, type GenerateOptions, type LlmResolvedModelInfo, type StreamChunk } from '@deepseek-ai/dsh-llm'
import AgentPreset from '@deepseek-ai/dsh-agent-preset'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import { estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { AGENT_TEAM_TOOL_NAMES } from '../src/member-tool-policy.ts'
import { EXTRA_TOOL_GRANT_POOL_FIELD, EXTRA_TOOL_GRANTS_FIELD } from '../src/member-tool-grants.ts'
import { HUMAN_PROFILE_SETTINGS_NAMESPACE } from '../src/human-settings.ts'
import { MEMBER_SUMMARY_TOKENS } from '../src/member-compaction.ts'
import type { OptionalMcpManager } from '../src/mcp-discovery.ts'
import { publicToolName } from '../src/native-mcp-loader.ts'
import type { AgentTeamRequestId } from '../src/types.ts'
import { drainCleanups, mountTeamMemberHost } from './helpers/team-host-fixture.ts'
import { textResponse, toolCallResponse } from './helpers/member-harness.ts'

const cleanups: Array<() => Promise<void>> = []
const reqId = (value: string): AgentTeamRequestId => value as AgentTeamRequestId

afterEach(async () => {
  await drainCleanups(cleanups)
})

/**
 * Real LlmAdapter for Issue 05: records normal and compaction requests separately,
 * supports configurable `toolUpdate` modes, per-model context windows, and
 * per-request provider usage so the real TokenMeter and MemberCompactionEngine
 * run without stubs.
 */
class ExistingSessionAdapter extends LlmAdapter {
  readonly requests: GenerateOptions[] = []
  readonly summaries: GenerateOptions[] = []
  readonly queue: StreamChunk[][] = []
  readonly windows = new Map<string, number>()
  readonly toolUpdates = new Map<string, 'addition-only' | 'in-history'>()
  readonly usageByRequest = new Map<number, { inputTokens: number; outputTokens: number }>()
  summaryText = 'Durable checkpoint: continue the remaining work.'

  enqueue(chunks: StreamChunk[]): void {
    this.queue.push(chunks)
  }

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    const toolUpdate = this.toolUpdates.get(model)
    return Promise.resolve({
      provider,
      id: model,
      name: model,
      defaultMaxTokens: 50_000,
      context: { contextWindow: this.windows.get(model) ?? 2_000_000 },
      ...(toolUpdate === undefined ? {} : { toolUpdate }),
    })
  }

  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    if (options.purpose === 'compaction') {
      this.summaries.push(options)
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'block-end', index: 0, block: { type: 'text', text: this.summaryText } }
      yield { type: 'finish', reason: { kind: 'stop' } }
      return
    }
    this.requests.push(options)
    const usage = this.usageByRequest.get(this.requests.length)
    const scripted = this.queue.shift() ?? textResponse('done')
    for (const chunk of scripted) {
      if (chunk.type === 'finish' && usage !== undefined) {
        yield { type: 'usage', usage }
      }
      yield chunk
    }
  }
}

function installHostSettings(
  ctx: Awaited<ReturnType<typeof mountTeamMemberHost>>['ctx'],
  initialGrants: readonly string[] = [],
) {
  let revision = 1
  const store: Record<string, unknown> = {
    [EXTRA_TOOL_GRANTS_FIELD]: [...initialGrants],
  }
  ctx.provide('profileContext', {
    name: 'web',
    home: process.env.DSH_HOME ?? '/tmp/dsh-test',
    dir: '/tmp/dsh-test',
    patchPath: '/tmp/dsh-test/cordis.patch.yml',
    installAnchor: '/tmp/dsh-test',
    cwd: '/tmp/dsh-test',
    startedBundles: [],
    overlayPaths: [],
    telemetryDisabledEnv: '1',
  })
  const syncLive = () => {
    const config = ctx.agentTeam.config as unknown as Record<string, { get: () => unknown }>
    config[EXTRA_TOOL_GRANTS_FIELD] = {
      get: () => (Array.isArray(store[EXTRA_TOOL_GRANTS_FIELD]) ? [...(store[EXTRA_TOOL_GRANTS_FIELD] as string[])] : []),
    }
    config[EXTRA_TOOL_GRANT_POOL_FIELD] = {
      get: () => store[EXTRA_TOOL_GRANT_POOL_FIELD],
    }
  }
  syncLive()
  ctx.provide('settings', {
    describe: () => [{
      ns: HUMAN_PROFILE_SETTINGS_NAMESPACE,
      revision,
      user: structuredClone(store),
      value: structuredClone(store),
    }],
    mutate: async (ns: string, ops: readonly { op: string; path: readonly string[]; value?: unknown }[], expectedRevision?: number) => {
      if (ns !== HUMAN_PROFILE_SETTINGS_NAMESPACE) throw new Error(`unexpected ns ${ns}`)
      if (expectedRevision !== undefined && expectedRevision !== revision) {
        const err = new Error('settings revision conflict') as Error & { code: string }
        err.code = 'settings/conflict'
        throw err
      }
      for (const op of ops) {
        if (op.op === 'set' && op.path.length === 1) store[op.path[0]!] = structuredClone(op.value)
      }
      revision += 1
      syncLive()
      return { ns, revision, value: structuredClone(store) }
    },
  } as never)
  return {
    setSharedGrants(names: readonly string[]) {
      store[EXTRA_TOOL_GRANTS_FIELD] = [...names]
      revision += 1
      syncLive()
    },
  }
}

function makeLargeTool(name: string, executed: string[], descriptionChars = 3_150): ToolDefinition {
  return {
    name,
    description: 'x'.repeat(descriptionChars),
    parameters: { type: 'object', properties: {} },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
    execute: async () => {
      executed.push(name)
      return `ok:${name}`
    },
  }
}

async function runTurn(
  ctx: Awaited<ReturnType<typeof mountTeamMemberHost>>['ctx'],
  agent: NonNullable<ReturnType<Awaited<ReturnType<typeof mountTeamMemberHost>>['ctx']['agents']['get']>>,
  adapter: ExistingSessionAdapter,
  text: string,
  calls: readonly [string, Record<string, unknown>][] = [],
): Promise<{ readonly requests: GenerateOptions[]; readonly summaries: GenerateOptions[]; readonly endReason: unknown }> {
  const reqBefore = adapter.requests.length
  const sumBefore = adapter.summaries.length
  let callSeq = 0
  for (const [name, args] of calls) {
    adapter.enqueue(toolCallResponse(`call-${++callSeq}`, name, args))
  }
  adapter.enqueue(textResponse('done'))

  let dispose = () => {}
  const idle = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for Member idle')), 8_000)
    dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent && status === 'idle') {
        clearTimeout(timer)
        resolve()
      }
    })
  })
  try {
    agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
    await idle
  } finally {
    dispose()
  }
  const endReason = agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason
  return {
    requests: adapter.requests.slice(reqBefore),
    summaries: adapter.summaries.slice(sumBefore),
    endReason,
  }
}

async function mountExistingSessionHost(options: {
  readonly toolUpdate?: 'addition-only' | 'in-history' | undefined
  readonly modelWindow?: number
} = {}) {
  const compactionUrl = pathToFileURL(resolve(import.meta.dirname, '../src/member-compaction-engine.ts')).href
  const { ctx, workspaceId } = await mountTeamMemberHost({
    cleanups,
    prepare: (hostCtx) => {
      new TokenMeter(hostCtx)
    },
    presetPlugins: [
      { id: 'team-tools', name: '@contexera/dsh-agent-team/tools', config: { only: [...AGENT_TEAM_TOOL_NAMES] } },
      {
        id: 'compaction-group',
        name: 'cordis:group',
        group: true,
        isolate: { compaction: true },
        config: [
          { id: 'compaction-basic', name: compactionUrl, config: { maxTokens: MEMBER_SUMMARY_TOKENS } },
        ],
      },
    ],
  })
  const adapter = new ExistingSessionAdapter()
  if (options.toolUpdate !== undefined) adapter.toolUpdates.set('mock', options.toolUpdate)
  if (options.modelWindow !== undefined) adapter.windows.set('mock', options.modelWindow)
  ctx.llm.registerAdapter(['mock'], adapter)
  await ctx.plugin(AgentPreset, {
    id: 'team-manager',
    plugins: [
      { id: 'manager-context', name: '@contexera/dsh-agent-team/manager-context' },
      { id: 'tool-registry-native', name: '@deepseek-ai/dsh-tool-registry-native' },
      { id: 'team-tools', name: '@contexera/dsh-agent-team/tools', config: { only: ['team_overview'] } },
    ],
  })
  const registry = ctx.workspaceRegistry as unknown as {
    archivedSessionIds?: string[]
    get: (id: typeof workspaceId) => unknown
    list: () => unknown[]
  }
  if (!Array.isArray(registry.archivedSessionIds)) registry.archivedSessionIds = []
  if (registry.list().length === 0) {
    const ws = registry.get(workspaceId)
    if (ws !== undefined) registry.list = () => [ws]
  }
  return { ctx, workspaceId, adapter }
}

describe('05 — Existing session recovery after tool narrowing', () => {
  it.each([undefined, 'addition-only'] as const)(
    'recovers the same Session from 160 -> 2 -> 0 tools on %s route with history preserved and revoked tools uncallable',
    async (toolUpdate) => {
      const { ctx, workspaceId, adapter } = await mountExistingSessionHost({ toolUpdate })
      const names = Array.from({ length: 160 }, (_, index) => `ext_tool_${String(index).padStart(3, '0')}`)
      const executed: string[] = []
      const unregs = names.map(name => ctx.tools.register(makeLargeTool(name, executed)))
      cleanups.push(async () => { for (const dispose of unregs) dispose() })

      installHostSettings(ctx)
      let preview = ctx.agentTeam.extraToolGrantsForClient({})
      const grantIds: string[] = []
      for (const name of names) {
        const approved = await ctx.agentTeam.mutateExtraToolGrants({
          expectedFence: preview.settingsFence!, action: { kind: 'approve', name },
        })
        grantIds.push(approved.mintedGrantId!)
        preview = approved
      }
      const added = await ctx.agentTeam.addMember({
        extraToolSettingsFence: preview.settingsFence!,
        extraToolGrantIds: grantIds,
        requestId: reqId(`05-recover-${toolUpdate ?? 'default'}`),
        workspaceId,
        handle: 'sam',
        description: 'existing session test member',
        presetId: 'team-member',
        projectRefs: [],
        model: { provider: 'mock', model: 'mock' },
      })
      expect(added.status.availability).toBe('active')
      const agent = ctx.agents.get(added.status.member.sessionId)!
      const originalSessionId = agent.session.id

      // Turn 1: 160 tools (~130K) + ~110K body -> provider reports 250,000 input tokens.
      // Any additional 10K user turn would cross the 256,000 threshold if tools were not narrowed.
      adapter.usageByRequest.set(1, { inputTokens: 250_000, outputTokens: 4 })
      const turn1 = await runTurn(ctx, agent, adapter, `history-marker-1:${'abcd'.repeat(110_000)}`)
      expect(turn1.endReason).toMatchObject({ kind: 'completed' })
      expect(turn1.summaries).toHaveLength(0)
      expect(turn1.requests).toHaveLength(1)
      expect(turn1.requests[0]!.tools!.filter(tool => tool.name.startsWith('ext_tool_'))).toHaveLength(160)
      expect(estimateToolsTokens({ config: { provider: 'mock', model: 'mock' }, tools: turn1.requests[0]!.tools!.filter(tool => tool.name.startsWith('ext_tool_')) })).toBeGreaterThan(120_000)

      // Narrow to 2 tools via Host settings (real 01 grant boundary).
      // Confirm NO automatic wake happens when grants narrow.
      const narrow = (count: number) => ctx.agentTeam.updateMember({
        requestId: reqId(`05-narrow-${count}`),
        memberId: added.status.member.memberId,
        extraToolSettingsFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
        extraToolGrantIds: grantIds.slice(0, count),
      })
      await narrow(2)
      await new Promise(resolve => setTimeout(resolve, 40))
      expect(adapter.requests).toHaveLength(1)
      expect(agent.session.id).toBe(originalSessionId)

      // Turn 2: 10K message passes directly in the same Session without compaction.
      // Allowed tool_000 executes; revoked tool_002 is refused and never enters execute().
      const turn2 = await runTurn(ctx, agent, adapter, `turn-2:${'abcd'.repeat(10_000)}`, [
        [names[0]!, {}],
        [names[2]!, {}],
      ])
      expect(agent.session.id).toBe(originalSessionId)
      expect(turn2.endReason, JSON.stringify(turn2.endReason)).toMatchObject({ kind: 'completed' })
      expect(turn2.summaries).toHaveLength(0)
      expect(turn2.requests[0]!.tools!.filter(tool => tool.name.startsWith('ext_tool_'))).toHaveLength(2)
      expect(agent.session.requestHeader()!.tools!.filter(tool => tool.name.startsWith('ext_tool_'))).toHaveLength(2)
      expect(executed).toEqual([names[0]])
      // Original history from Turn 1 is preserved in the request messages.
      expect(turn2.requests[0]!.messages.some(message => JSON.stringify(message.content).includes('history-marker-1:'))).toBe(true)

      // Narrow to 0 tools; confirm NO automatic wake.
      const requestsBeforeTurn3 = adapter.requests.length
      await narrow(0)
      await new Promise(resolve => setTimeout(resolve, 40))
      expect(adapter.requests).toHaveLength(requestsBeforeTurn3)

      // Turn 3: 0 extra tools declared; calling previously allowed tool_000 is refused.
      const turn3 = await runTurn(ctx, agent, adapter, 'turn-3-zero-tools', [[names[0]!, {}]])
      expect(agent.session.id).toBe(originalSessionId)
      expect(turn3.endReason).toMatchObject({ kind: 'completed' })
      expect(turn3.summaries).toHaveLength(0)
      expect(adapter.requests.length).toBeGreaterThan(requestsBeforeTurn3)
      expect(turn3.requests[0]!.tools!.filter(tool => tool.name.startsWith('ext_tool_'))).toHaveLength(0)
      expect(agent.session.requestHeader()!.tools!.filter(tool => tool.name.startsWith('ext_tool_'))).toHaveLength(0)
      expect(executed).toEqual([names[0]])
      expect(turn3.requests[0]!.messages.some(message => JSON.stringify(message.content).includes('history-marker-1:'))).toBe(true)
    },
  )

  it('retains historical definitions on in-history routes without false credit while still blocking revoked tool calls', async () => {
    const { ctx, workspaceId, adapter } = await mountExistingSessionHost({ toolUpdate: 'in-history' })
    const names = Array.from({ length: 160 }, (_, index) => `ext_tool_${String(index).padStart(3, '0')}`)
    const executed: string[] = []
    const unregs = names.map(name => ctx.tools.register(makeLargeTool(name, executed)))
    cleanups.push(async () => { for (const dispose of unregs) dispose() })

    const settings = installHostSettings(ctx, names)
    const added = await ctx.agentTeam.addMember({
      requestId: reqId('05-in-history'),
      workspaceId,
      handle: 'hist',
      description: 'in-history route member',
      presetId: 'team-member',
      projectRefs: [],
      model: { provider: 'mock', model: 'mock' },
    })
    const agent = ctx.agents.get(added.status.member.sessionId)!
    const originalSessionId = agent.session.id

    // Turn 1: 160 tools + ~110K body -> settled usage 250,000.
    adapter.usageByRequest.set(1, { inputTokens: 250_000, outputTokens: 4 })
    const turn1 = await runTurn(ctx, agent, adapter, 'abcd'.repeat(110_000))
    expect(turn1.endReason).toMatchObject({ kind: 'completed' })
    expect(turn1.requests[0]!.tools!.filter(tool => tool.name.startsWith('ext_tool_'))).toHaveLength(160)

    // Narrow to 2 tools. On in-history, historical definitions stay on the wire until a series reset,
    // so the 10K turn MUST NOT get a false shrinkage credit (it triggers compaction instead of direct-send).
    settings.setSharedGrants(names.slice(0, 2))
    const turn2 = await runTurn(ctx, agent, adapter, 'abcd'.repeat(10_000), [[names[2]!, {}]])
    expect(agent.session.id).toBe(originalSessionId)
    expect(turn2.endReason, JSON.stringify(turn2.endReason)).toMatchObject({ kind: 'completed' })
    // Compaction ran because in-history did not falsely discount the 158 removed tools.
    expect(turn2.summaries).toHaveLength(1)
    expect(turn2.summaries[0]!.tools!.filter(tool => tool.name.startsWith('ext_tool_'))).toHaveLength(160)
    // After compaction starts a fresh series, the new request sends only the 2 active tools and refuses revoked tool_002.
    expect(turn2.requests[0]!.tools!.filter(tool => tool.name.startsWith('ext_tool_'))).toHaveLength(2)
    expect(executed).toEqual([])
  })

  it('tracks repeated MCP on-demand loading across turns and reports active MCP snapshot through 03', async () => {
    const { ctx, workspaceId, adapter } = await mountExistingSessionHost({ toolUpdate: 'in-history' })
    const rawNames = Array.from({ length: 8 }, (_, index) => `item_${index}`)
    const executed: string[] = []
    const unregs = rawNames.map(raw => ctx.tools.register(makeLargeTool(publicToolName('demo', raw), executed, 800)))
    cleanups.push(async () => { for (const dispose of unregs) dispose() })

    installHostSettings(ctx)
    const fakeManager: OptionalMcpManager = {
      list: () => [{ name: 'demo', configured: true, status: { state: 'ready' } }],
      probe: async () => ({ ok: true, truncated: false, toolNames: rawNames }),
    }
    ;(ctx as unknown as { provide(name: string, value: unknown): void }).provide('mcpManager', fakeManager)

    const probed = await ctx.agentTeam.probeMcpServer({ serverName: 'demo' })
    expect(probed.server.probeOk).toBe(true)

    const pub0 = publicToolName('demo', 'item_0')
    const pub1 = publicToolName('demo', 'item_1')
    const approved0 = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: probed.grants.settingsFence!,
      action: { kind: 'approve', name: pub0, scope: 'member', mcp: { serverName: 'demo', rawName: 'item_0' } },
    })
    const approved1 = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: approved0.settingsFence!,
      action: { kind: 'approve', name: pub1, scope: 'member', mcp: { serverName: 'demo', rawName: 'item_1' } },
    })
    const grantIds = [approved0.mintedGrantId!, approved1.mintedGrantId!]
    const loaderName = publicToolName('demo', 'load_tools')

    const added = await ctx.agentTeam.addMember({
      requestId: reqId('05-mcp-member'),
      workspaceId,
      handle: 'mcpuser',
      description: 'mcp on-demand member',
      presetId: 'team-member',
      projectRefs: [],
      model: { provider: 'mock', model: 'mock' },
      extraToolGrantIds: grantIds,
    })
    const memberId = added.status.member.memberId
    const agent = ctx.agents.get(added.status.member.sessionId)!

    // Turn 1: load item_0 via per-Member native loader, then call it.
    const turn1 = await runTurn(ctx, agent, adapter, 'load-and-use', [
      [loaderName, { tools: ['item_0'] }],
      [pub0, {}],
    ])
    expect(turn1.endReason).toMatchObject({ kind: 'completed' })
    expect(executed).toEqual([pub0])
    const activeAfterTurn1 = ctx.agentTeam.memberMcpActiveSnapshot(memberId)
    expect(activeAfterTurn1.activeCount).toBe(1)
    expect(activeAfterTurn1.activePublicNames).toEqual([pub0])
    expect(activeAfterTurn1.estimatedDefinitionTokens).toBeGreaterThan(0)

    // Turn 2 & Turn 3: reuse item_0 directly without reloading (03 retains active definitions within budget).
    const turn2 = await runTurn(ctx, agent, adapter, 'reuse-1', [[pub0, {}]])
    const turn3 = await runTurn(ctx, agent, adapter, 'reuse-2', [[pub0, {}]])
    expect(turn2.endReason, JSON.stringify(turn2.endReason)).toMatchObject({ kind: 'completed' })
    expect(turn3.endReason).toMatchObject({ kind: 'completed' })
    expect(executed).toEqual([pub0, pub0, pub0])

    // Because item_0 stayed active across turns, in-history recorded only 1 tool-addition and 0 tool-removals.
    const blocks = turn3.requests.at(-1)!.messages.flatMap(message => message.content)
    expect(blocks.filter(block => block.type === 'tool-addition')).toHaveLength(1)
    expect(blocks.filter(block => block.type === 'tool-removal')).toHaveLength(0)
  })

  it('surfaces old-header-blocks-summary diagnostic to both Host status and Manager team_overview and clears it upon recovery', async () => {
    const { ctx, workspaceId, adapter } = await mountExistingSessionHost()
    const names = Array.from({ length: 160 }, (_, index) => `ext_tool_${String(index).padStart(3, '0')}`)
    const executed: string[] = []
    const unregs = names.map(name => ctx.tools.register(makeLargeTool(name, executed)))
    cleanups.push(async () => { for (const dispose of unregs) dispose() })

    const settings = installHostSettings(ctx, names)
    const added = await ctx.agentTeam.addMember({
      requestId: reqId('05-diag-member'),
      workspaceId,
      handle: 'blocked',
      description: 'diagnostic visibility member',
      presetId: 'team-member',
      projectRefs: [],
      model: { provider: 'mock', model: 'mock' },
    })
    const memberId = added.status.member.memberId
    const agent = ctx.agents.get(added.status.member.sessionId)!
    const originalSessionId = agent.session.id

    // Turn 1 logs a 160-tool (~130K) request/header on the 2M window.
    const turn1 = await runTurn(ctx, agent, adapter, 'abcd'.repeat(20_000))
    expect(turn1.endReason).toMatchObject({ kind: 'completed' })
    expect(turn1.requests[0]!.tools!.filter(tool => tool.name.startsWith('ext_tool_'))).toHaveLength(160)

    // Narrow to 2 tools, shrink model window to 140K (threshold = 112K, summary input budget ~116K < 130K old header).
    settings.setSharedGrants(names.slice(0, 2))
    adapter.windows.set('mock', 140_000)

    // Turn 2: ~100K pending + ~20K body = ~120K >= 112K threshold; old 160-tool header blocks summary!
    const turn2 = await runTurn(ctx, agent, adapter, 'abcd'.repeat(100_000))
    expect(agent.session.id).toBe(originalSessionId)
    expect(turn2.endReason).toMatchObject({ kind: 'error' })
    expect(turn2.summaries).toHaveLength(0)
    expect(turn2.requests).toHaveLength(0)
    // Unadmitted user message stays queued in inbox; history is untouched.
    expect(agent.inbox.nextTurn).toHaveLength(1)

    // Verify Host status exposes the structured compaction diagnostic (not shadowed by unstructured runtime error).
    const hostStatus = ctx.agentTeam.members(workspaceId).find(entry => entry.member.memberId === memberId)!
    expect(hostStatus.presence).toBe('error')
    expect(hostStatus.diagnostic?.class).toBe('runtime')
    expect(hostStatus.diagnostic?.source).toContain('old header blocks summary')
    expect(hostStatus.diagnostic?.occurredAt).toBeTruthy()
    expect(hostStatus.diagnostic?.detail).toContain('Confirmed:')
    expect(hostStatus.diagnostic?.detail).toContain('Estimates (tokens):')
    expect(hostStatus.diagnostic?.detail).toContain('recycleMember')

    // Verify Manager team_overview exposes the exact same diagnostic through the existing diagnostic channel.
    const openedManager = await ctx.agentTeam.openManagerSession({ workspaceId })
    expect(openedManager.status, JSON.stringify(openedManager)).toBe('ready')
    if (openedManager.status !== 'ready') throw new Error('expected ready manager session')
    const managerAgent = ctx.agents.get(openedManager.sessionId)!
    const overview = ctx.agentTeam.managerOverviewForAgent(managerAgent, { memberRef: memberId })
    const overviewEntry = overview.members.find(entry => entry.memberRef === memberId)
    expect(overviewEntry?.presence).toBe('error')
    expect(overviewEntry?.diagnostic).toEqual(hostStatus.diagnostic)

    // Operator recovers (larger window + shorter input): next turn succeeds and clears both Host and Manager diagnostics.
    agent.inbox.splice('next-turn', 0, agent.inbox.nextTurn.length, [])
    adapter.windows.set('mock', 2_000_000)
    const turn3 = await runTurn(ctx, agent, adapter, 'small-recovery-message')
    expect(turn3.endReason).toMatchObject({ kind: 'completed' })
    expect(turn3.requests[0]!.tools!.filter(tool => tool.name.startsWith('ext_tool_'))).toHaveLength(2)

    const clearedHostStatus = ctx.agentTeam.members(workspaceId).find(entry => entry.member.memberId === memberId)!
    expect(clearedHostStatus.presence).not.toBe('error')
    expect(clearedHostStatus.diagnostic).toBeUndefined()
    const clearedOverview = ctx.agentTeam.managerOverviewForAgent(managerAgent, { memberRef: memberId })
    const clearedEntry = clearedOverview.members.find(entry => entry.memberRef === memberId)
    expect(clearedEntry?.diagnostic).toBeUndefined()
  })
})
