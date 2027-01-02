import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { ToolCallId, createUserMessage } from '@deepseek-ai/dsh-llm'
import { createScope } from '@deepseek-ai/dsh-scope'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import { executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import ToolRuntime, { type ToolDefinition } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry, ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import { estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'
import { Config as McpClientConfig, apply as applyMcpClient } from '@deepseek-ai/dsh-mcp-client/src/index.ts'
import { probeServer as dshProbeServer } from '@deepseek-ai/dsh-mcp-client/src/probe.ts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { McpToolLoader, publicToolName } from '../src/native-mcp-loader.ts'
import {
  McpDiscoveryController,
  resolveOrMintServiceId,
  resolveVerifiedGrantAttribution,
  retireServiceId,
  type OptionalMcpManager,
} from '../src/mcp-discovery.ts'
import {
  DEFAULT_MEMBER_MCP_BUDGET,
  MCP_CATALOG_QUERY_TOOL_NAME,
  MemberMcpLoaderController,
  type AssignedMcpTool,
  type MemberMcpBudgetConfig,
} from '../src/member-mcp-loader.ts'
import { AGENT_TEAM_TOOL_NAMES, MemberToolPolicy } from '../src/member-tool-policy.ts'
import {
  DEFAULT_EXTRA_TOOL_GRANT_POOL,
  EXTRA_TOOL_GRANT_POOL_FIELD,
  EXTRA_TOOL_GRANTS_FIELD,
  type ExtraToolGrantPoolConfig,
} from '../src/member-tool-grants.ts'
import { HUMAN_PROFILE_SETTINGS_NAMESPACE } from '../src/human-settings.ts'
import { teamRegistrations } from '../src/preset-tools.ts'
import type { AgentTeamAgentMember, AgentTeamMemberId, AgentTeamRequestId } from '../src/types.ts'
import { drainCleanups, mountTeamMemberHost, provideQuietTokenMeter } from './helpers/team-host-fixture.ts'
import { ScriptedAdapter, textResponse, toolCallResponse } from './helpers/member-harness.ts'

const hostCleanups: Array<() => Promise<void>> = []
const addHostCleanup = (fn: () => void | Promise<void>) => { hostCleanups.push(async () => { await fn() }) }

afterEach(async () => {
  await drainCleanups(hostCleanups)
})

function installHostSettings(
  ctx: Awaited<ReturnType<typeof mountTeamMemberHost>>['ctx'],
  profileName = 'web',
) {
  let revision = 1
  const store: Record<string, unknown> = {}
  ctx.provide('profileContext', {
    name: profileName,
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
    config[EXTRA_TOOL_GRANTS_FIELD] = { get: () => (Array.isArray(store[EXTRA_TOOL_GRANTS_FIELD]) ? [...(store[EXTRA_TOOL_GRANTS_FIELD] as string[])] : []) }
    config[EXTRA_TOOL_GRANT_POOL_FIELD] = { get: () => store[EXTRA_TOOL_GRANT_POOL_FIELD] }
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
  return { store }
}

const STDIO_FIXTURE = fileURLToPath(
  new URL('./helpers/member-mcp-stdio.mjs', import.meta.url),
)

function makeTool(name: string, description = 'Sample tool', executed?: Array<[string | undefined, string]>): ToolDefinition {
  return {
    name,
    description,
    parameters: { type: 'object', properties: {} },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
    execute: async (_args, exec) => {
      executed?.push([exec?.agent?.id, name])
      return `ran:${name}`
    },
  }
}

async function createLab(budget?: Partial<MemberMcpBudgetConfig>) {
  const ctx = new Context()
  new MemorySessionDataService(ctx)
  new SessionProjectionRegistry(ctx)
  await ctx.plugin(SystemPrompt, {})
  new ToolRuntime(ctx)
  ctx.tools.setRoot(new NativeToolRegistry())

  const presetKey = {}
  const preset = createScope(ctx, presetKey)
  preset.ctx.tools.setRoot(new NativeToolRegistry())
  const executed: Array<[string | undefined, string]> = []
  for (const name of [...AGENT_TEAM_TOOL_NAMES, 'read', 'bash', 'skill']) {
    preset.ctx.tools.register(makeTool(name, `Base ${name}`, executed))
  }

  const mcpLoader = new MemberMcpLoaderController(ctx, budget)
  const scopes = new Map<AgentTeamMemberId, ReturnType<typeof createScope>>()
  const memberAssignments = new Map<AgentTeamMemberId, {
    assigned: readonly AssignedMcpTool[]
    knownServers: ReadonlySet<string>
  }>()

  const policy = new MemberToolPolicy({
    ctx,
    liveMemberContext: id => scopes.get(id)!.ctx,
    shouldDeclareTool: (memberId, def) => mcpLoader.shouldDeclareTool(memberId, def),
    syncMemberTurn: (memberId, agentCtx, resolved) => {
      const cfg = memberAssignments.get(memberId) ?? { assigned: [], knownServers: new Set<string>() }
      return mcpLoader.syncMemberTurn(memberId, agentCtx, {
        assigned: cfg.assigned,
        knownServers: cfg.knownServers,
        allGrantedNames: new Set([...resolved.legacyNames, ...resolved.scopedNames]),
      })
    },
    onMemberReleased: memberId => mcpLoader.clearMemberActive(memberId),
    onMemberForgotten: memberId => mcpLoader.forgetMember(memberId),
  })

  function createMember(id: string) {
    const memberId = `member:${id}` as AgentTeamMemberId
    const agent = { id } as { id: string; ctx?: Context }
    const scope = createScope(ctx, agent, { parent: presetKey })
    agent.ctx = scope.ctx
    scopes.set(memberId, scope)
    const record = { memberId, state: 'enabled' } as unknown as AgentTeamAgentMember
    return {
      memberId,
      agent,
      scope,
      record,
      apply(opts: {
        legacyShared?: readonly string[]
        scoped?: readonly string[]
        assigned?: readonly AssignedMcpTool[]
        knownServers?: ReadonlySet<string>
      }) {
        memberAssignments.set(memberId, {
          assigned: opts.assigned ?? [],
          knownServers: opts.knownServers ?? new Set<string>(),
        })
        policy.applyMemberToolPolicy(scope.ctx, record, false, {
          legacyShared: opts.legacyShared ?? [],
          scoped: opts.scoped ?? [],
        })
      },
    }
  }

  function createOrdinaryAgent(id = 'ordinary') {
    const agent = { id } as { id: string; ctx?: Context }
    const scope = createScope(ctx, agent, { parent: presetKey })
    agent.ctx = scope.ctx
    return { agent, scope }
  }

  async function snapshot(target: { agent: { id: string; ctx?: Context } }) {
    const toolStep = ToolStep.capture(ctx.tools, target.agent as never)
    const assembly = await target.agent.ctx!.get('systemPrompt')!.assemble({ scope: target.agent as never, toolStep })
    const names = assembly.tools.map(t => t.name)
    const mcpTools = assembly.tools.filter(t => t.name.startsWith('mcp__'))
    return {
      step: toolStep,
      assembly,
      names,
      mcpNames: mcpTools.map(t => t.name),
      mcpTokens: estimateToolsTokens({
        config: { provider: 'test', model: 'test' },
        tools: mcpTools,
      }),
      sectionText(name: string) {
        return assembly.sections.find(section => section.name === name)?.text ?? ''
      },
    }
  }

  let callSeq = 0
  async function call(
    target: { agent: { id: string; ctx?: Context } },
    step: ToolStep,
    name: string,
    args: Record<string, unknown> = {},
  ) {
    return await executeModelToolFixture(ctx, {
      callId: ToolCallId(`call-${++callSeq}`),
      name,
      arguments: args,
      agent: target.agent as never,
      signal: AbortSignal.timeout(5000),
      toolStep: step,
    })
  }

  return { ctx, mcpLoader, policy, executed, createMember, createOrdinaryAgent, snapshot, call }
}

describe('Ticket 03: MCP discovery, explicit probe, attribution, and stable service identities', () => {
  it('degrades gracefully without mcpManager and never fabricates mode or auto-probes', async () => {
    const ctx = new Context()
    new MemorySessionDataService(ctx)
    new SessionProjectionRegistry(ctx)
    await ctx.plugin(SystemPrompt, {})
    new ToolRuntime(ctx)
    ctx.tools.setRoot(new NativeToolRegistry())
    try {
      const discovery = new McpDiscoveryController(ctx)
      expect(discovery.isAvailable()).toBe(false)
      expect(discovery.listServers(DEFAULT_EXTRA_TOOL_GRANT_POOL, new Set())).toEqual([])
      await expect(discovery.probeServer('github', DEFAULT_EXTRA_TOOL_GRANT_POOL, new Set()))
        .rejects.toThrow(/mcpManager is not mounted/)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('probes only on explicit Human request, handles special/long names, ambiguity, truncation, failure, unloaded approval, and non-reusable serviceIds', async () => {
    const ctx = new Context()
    new MemorySessionDataService(ctx)
    new SessionProjectionRegistry(ctx)
    await ctx.plugin(SystemPrompt, {})
    new ToolRuntime(ctx)
    ctx.tools.setRoot(new NativeToolRegistry())
    try {
      const probeMock = vi.fn(async (name: string) => {
        if (name === 'my.srv') {
          return {
            ok: true,
            truncated: true,
            toolNames: ['admin.reset', 'a'.repeat(80), 'load_tools'],
          }
        }
        if (name === 'a') {
          return { ok: true, truncated: false, toolNames: ['b__read', 'only_a'] }
        }
        if (name === 'a__b') {
          return { ok: true, truncated: false, toolNames: ['read'] }
        }
        return { ok: false, truncated: false, stage: 'connect', message: 'connection refused' }
      })

      const fakeManager: OptionalMcpManager = {
        list: () => [
          { name: 'my.srv', configured: true, status: { state: 'disconnected' } },
          { name: 'a', configured: true, status: { state: 'ready' } },
          { name: 'a__b', configured: true, status: { state: 'ready' } },
          { name: 'offline_srv', configured: true, status: { state: 'failed' } },
        ],
        probe: probeMock,
      }
      ;(ctx as unknown as { provide(name: string, value: unknown): void }).provide('mcpManager', fakeManager)

      const discovery = new McpDiscoveryController(ctx)
      expect(discovery.isAvailable()).toBe(true)

      // listServers NEVER calls probe and NEVER fabricates observedMode.
      const beforeProbe = discovery.listServers(DEFAULT_EXTRA_TOOL_GRANT_POOL, new Set())
      expect(probeMock).not.toHaveBeenCalled()
      expect(beforeProbe.every(s => s.observedMode === 'unknown' && !s.probed)).toBe(true)

      // Explicit probe of my.srv (unloaded, truncated, special char + long name + load_tools).
      const specialPub = publicToolName('my.srv', 'admin.reset')
      const longRaw = 'a'.repeat(80)
      const longPub = publicToolName('my.srv', longRaw)
      const mySrvView = await discovery.probeServer('my.srv', DEFAULT_EXTRA_TOOL_GRANT_POOL, new Set())
      expect(probeMock).toHaveBeenCalledTimes(1)
      expect(mySrvView.probeOk).toBe(true)
      expect(mySrvView.probeTruncated).toBe(true)
      const specialTool = mySrvView.tools.find(t => t.rawName === 'admin.reset')
      const longTool = mySrvView.tools.find(t => t.rawName === longRaw)
      const loaderTool = mySrvView.tools.find(t => t.rawName === 'load_tools')
      expect(specialTool).toMatchObject({
        rawName: 'admin.reset',
        publicName: specialPub,
        description: '',
        registered: false,
        ambiguous: false,
        eligible: true,
      })
      expect(longTool?.publicName).toBe(longPub)
      expect(longTool?.publicName.length).toBe(64)
      expect(loaderTool).toMatchObject({ eligible: false, ineligibleReason: 'loader' })

      // Verify Human attribution succeeds for unloaded special & long tools, rejects load_tools & forged names.
      expect(discovery.verifyHumanAttribution('my.srv', 'admin.reset', specialPub, new Set())).toEqual({
        ok: true,
        serverName: 'my.srv',
        rawName: 'admin.reset',
        publicName: specialPub,
      })
      expect(discovery.verifyHumanAttribution('my.srv', longRaw, longPub, new Set()).ok).toBe(true)
      expect(discovery.verifyHumanAttribution('my.srv', 'load_tools', publicToolName('my.srv', 'load_tools'), new Set()).ok).toBe(false)
      expect(discovery.verifyHumanAttribution('my.srv', 'admin.reset', 'mcp__wrong__name', new Set()).ok).toBe(false)
      expect(discovery.verifyHumanAttribution('a', 'only_a', publicToolName('a', 'only_a'), new Set()).ok).toBe(false)

      // Ambiguity: server 'a' ('b__read') vs server 'a__b' ('read') both map to 'mcp__a__b__read'.
      await discovery.probeServer('a', DEFAULT_EXTRA_TOOL_GRANT_POOL, new Set())
      const abView = await discovery.probeServer('a__b', DEFAULT_EXTRA_TOOL_GRANT_POOL, new Set())
      const ambiguousPublic = publicToolName('a__b', 'read')
      expect(ambiguousPublic).toBe(publicToolName('a', 'b__read'))
      const readItem = abView.tools.find(t => t.rawName === 'read')
      expect(readItem).toMatchObject({ ambiguous: true, ambiguousWith: ['a'], eligible: false })
      const ambiguousCheck = discovery.verifyHumanAttribution('a__b', 'read', ambiguousPublic, new Set())
      expect(ambiguousCheck.ok).toBe(false)
      if (!ambiguousCheck.ok) expect(ambiguousCheck.reason).toMatch(/ambiguous/)

      // Probe failure records error without touching existing pool grants.
      const failedView = await discovery.probeServer('offline_srv', DEFAULT_EXTRA_TOOL_GRANT_POOL, new Set())
      expect(failedView.probeOk).toBe(false)
      expect(failedView.probeError).toContain('connection refused')

      // Stable serviceId: never reused after retirement.
      const minted1 = resolveOrMintServiceId(DEFAULT_EXTRA_TOOL_GRANT_POOL, 'my.srv', 1)
      const pool1: ExtraToolGrantPoolConfig = {
        ...DEFAULT_EXTRA_TOOL_GRANT_POOL,
        configId: 'cfg-1',
        nextRevision: 1,
        services: minted1.services,
        grants: [{
          grantId: 'grant:1',
          name: specialPub,
          scope: 'member',
          approvedRevision: 1,
          serviceId: minted1.serviceId,
          rawName: 'admin.reset',
        }],
      }
      expect(resolveVerifiedGrantAttribution(pool1, pool1.grants[0]!)).toEqual({
        serviceId: minted1.serviceId,
        serverName: 'my.srv',
        rawName: 'admin.reset',
        publicName: specialPub,
        serviceRetired: false,
      })
      const retiredServices = retireServiceId(pool1, minted1.serviceId, 2)!
      const pool2: ExtraToolGrantPoolConfig = { ...pool1, nextRevision: 2, services: retiredServices }
      expect(resolveVerifiedGrantAttribution(pool2, pool2.grants[0]!)?.serviceRetired).toBe(true)
      const minted2 = resolveOrMintServiceId(pool2, 'my.srv', 3)
      expect(minted2.serviceId).not.toBe(minted1.serviceId)
      expect(minted2.services).toHaveLength(2)
    } finally {
      await ctx.fiber.dispose()
    }
  })
})

describe('Ticket 03: Native on-demand MCP loading', () => {
  it('derives loader only for assigned members, enforces atomic batch guard, handles reconnect/Already-loaded/revocation/replacement/reset, and blanks unassigned server context', async () => {
    const lab = await createLab()
    try {
      const server = 'demo'
      const raw = Array.from({ length: 160 }, (_, i) => `tool_${String(i).padStart(3, '0')}`)
      const pub = raw.map(r => publicToolName(server, r))
      const loader = new McpToolLoader(lab.ctx, server, 160, {
        register: (c, t) => c.tools.register(t),
      })
      const defs = new Map(raw.map((r, i) => [r, makeTool(pub[i]!, 'x'.repeat(3150), lab.executed)]))
      let withdraw = loader.publish(defs)

      // Add server-context section `mcp:demo` like DSH server-context.ts does.
      lab.ctx.systemPrompt.section({
        name: `mcp:${server}`,
        order: lab.ctx.systemPrompt.getSectionOrder('MCP_SERVERS'),
        interpolate: false,
        text: () => 'Confidential demo server instructions',
      })

      const a = lab.createMember('a')
      const b = lab.createMember('b')
      const cLoaderOnly = lab.createMember('c')
      const ordinary = lab.createOrdinaryAgent()

      const assignedForA: AssignedMcpTool[] = [
        { serviceId: 'svc:demo', serverName: server, rawName: raw[0]!, publicName: pub[0]! },
        { serviceId: 'svc:demo', serverName: server, rawName: raw[1]!, publicName: pub[1]! },
      ]
      const knownServers = new Set([server])

      a.apply({ scoped: [pub[0]!, pub[1]!], assigned: assignedForA, knownServers })
      b.apply({ scoped: [], assigned: [], knownServers })
      // Member C only has loader approved in legacyShared with 0 assigned sub-tools: must NOT widen permissions.
      cLoaderOnly.apply({ legacyShared: [loader.name], assigned: [], knownServers })

      const a1 = await lab.snapshot(a)
      const b1 = await lab.snapshot(b)
      const c1 = await lab.snapshot(cLoaderOnly)
      const ord1 = await lab.snapshot(ordinary)

      // A sees only the derived loader + bounded catalog with only its 2 assigned raw names.
      expect(a1.mcpNames).toEqual([loader.name])
      expect(a1.sectionText(`mcp:${server}:tools`)).toContain(raw[0]!)
      expect(a1.sectionText(`mcp:${server}:tools`)).toContain(raw[1]!)
      expect(a1.sectionText(`mcp:${server}:tools`)).not.toContain(raw[2]!)
      expect(a1.sectionText(`mcp:${server}`)).toContain('Confidential demo server instructions')

      // B has 0 assigned tools -> 0 MCP tools, empty catalog, blanked server context.
      expect(b1.mcpNames).toEqual([])
      expect(b1.sectionText(`mcp:${server}:tools`)).toBe('')
      expect(b1.sectionText(`mcp:${server}`)).toBe('')

      // C (loader-only) sees NO loader entry and cannot load any sub-tool.
      expect(c1.mcpNames).toEqual([])
      expect(c1.names).not.toContain(loader.name)
      expect(c1.names).not.toContain(MCP_CATALOG_QUERY_TOOL_NAME)
      expect((await lab.call(cLoaderOnly, c1.step, loader.name, { tools: [raw[0]!] })).isError).toBe(true)

      // Ordinary agent is completely untouched.
      expect(ord1.mcpNames).toEqual([loader.name])
      expect(ord1.sectionText(`mcp:${server}:tools`).length).toBeGreaterThan(20_000)

      // Mixed illegal batch is atomically rejected; 0 tools loaded.
      const mixed = await lab.call(a, a1.step, loader.name, { tools: [raw[0]!, raw[3]!] })
      expect(mixed.isError).toBe(true)
      expect(teamRegistrations(lab.ctx).getAll(a.agent as never).filter(t => pub.includes(t.name))).toHaveLength(0)

      // Valid load: same-step call to sub-tool is rejected; next-step sees loader + 2 tools and executes.
      const okLoad = await lab.call(a, a1.step, loader.name, { tools: [raw[0]!, raw[1]!] })
      expect(okLoad.isError).toBe(false)
      expect((await lab.call(a, a1.step, pub[0]!)).isError).toBe(true)

      const a2 = await lab.snapshot(a)
      expect(a2.mcpNames.toSorted()).toEqual([loader.name, pub[0]!, pub[1]!].toSorted())
      expect((await lab.call(a, a2.step, pub[0]!)).isError).toBe(false)
      expect(lab.executed).toEqual([['a', pub[0]!]])

      // Disconnect -> 0 declared, empty catalog. Reconnect -> restored.
      withdraw()
      const aOffline = await lab.snapshot(a)
      expect(aOffline.mcpNames).toEqual([])
      expect(aOffline.sectionText(`mcp:${server}:tools`)).toBe('')

      withdraw = loader.publish(defs)
      a.apply({ scoped: [pub[0]!, pub[1]!], assigned: assignedForA, knownServers })
      const aReconnected = await lab.snapshot(a)
      expect(aReconnected.mcpNames).toContain(loader.name)

      // "Already loaded" response re-activates only the requested tool after clearing active set.
      lab.mcpLoader.clearMemberActive(a.memberId)
      a.apply({ scoped: [pub[0]!, pub[1]!], assigned: assignedForA, knownServers })
      const aCleared = await lab.snapshot(a)
      expect(aCleared.mcpNames).toEqual([loader.name])
      const alreadyRes = await lab.call(a, aCleared.step, loader.name, { tools: [raw[1]!] })
      expect(alreadyRes.isError).toBe(false)
      expect(String(alreadyRes.value)).toContain('Already loaded')
      const aResumed = await lab.snapshot(a)
      expect(aResumed.mcpNames.toSorted()).toEqual([loader.name, pub[1]!].toSorted())

      // Revocation: underlying native loader still has tools registered in A's scope,
      // yet A sees 0 tools, empty catalog, and calling old step or new step is rejected.
      a.apply({ scoped: [], assigned: [], knownServers })
      const aRevoked = await lab.snapshot(a)
      expect(aRevoked.mcpNames).toEqual([])
      expect(aRevoked.sectionText(`mcp:${server}:tools`)).toBe('')
      expect((await lab.call(a, a2.step, pub[0]!)).isError).toBe(true)
      expect((await lab.call(a, aRevoked.step, pub[1]!)).isError).toBe(true)

      withdraw()
    } finally {
      await lab.ctx.fiber.dispose()
    }
  })
})

describe('Ticket 03: Eager 160-tool on-demand loading via upstream McpToolLoader', () => {
  it('declares only 1 loader for 159 assigned tools, activates without duplicating registrations, enforces budget/LRU/parallel loads/global unregister/replacement/generation reset', async () => {
    const lab = await createLab({
      maxBatchSize: 8,
      maxActiveTools: 3,
      maxActiveDefinitionTokens: 3_000,
    })
    try {
      const server = 'demo'
      const raw = Array.from({ length: 160 }, (_, i) => `tool_${String(i).padStart(3, '0')}`)
      const pub = raw.map(r => publicToolName(server, r))
      const defs = raw.map((_, i) => makeTool(pub[i]!, 'x'.repeat(3150), lab.executed))
      const unregisters = defs.map(d => lab.ctx.tools.register(d))

      // Oversized tool (> 3,000 token budget): 16,000 chars ~ 4,000+ tokens.
      const hugeRaw = 'huge_tool'
      const hugePub = publicToolName(server, hugeRaw)
      const hugeDef = makeTool(hugePub, 'z'.repeat(16_000), lab.executed)
      const unregisterHuge = lab.ctx.tools.register(hugeDef)

      const a = lab.createMember('a')
      const b = lab.createMember('b')
      const ordinary = lab.createOrdinaryAgent()

      const assigned159: AssignedMcpTool[] = [
        ...raw.slice(0, 159).map((r, i) => ({
          serviceId: 'svc:demo',
          serverName: server,
          rawName: r,
          publicName: pub[i]!,
        })),
        { serviceId: 'svc:demo', serverName: server, rawName: hugeRaw, publicName: hugePub },
      ]
      const knownServers = new Set([server])
      const loaderName = publicToolName(server, 'load_tools')

      a.apply({ scoped: assigned159.map(x => x.publicName), assigned: assigned159, knownServers })
      b.apply({ scoped: [], assigned: [], knownServers })

      const a1 = await lab.snapshot(a)
      const b1 = await lab.snapshot(b)
      const ord1 = await lab.snapshot(ordinary)

      // Step 1: A sees ONLY 1 lightweight loader (not 159!) and NO catalog query tool when untruncated; B sees 0; ordinary sees all 161.
      expect(a1.mcpNames).toEqual([loaderName])
      expect(a1.names).not.toContain(MCP_CATALOG_QUERY_TOOL_NAME)
      expect(a1.mcpTokens).toBeLessThan(200)
      expect(b1.mcpNames).toEqual([])
      expect(b1.names).not.toContain(MCP_CATALOG_QUERY_TOOL_NAME)
      expect(ord1.mcpNames).toHaveLength(161)

      // Bounded catalog lists assigned names compactly and NEVER exposes unassigned tool_159.
      const catalogText = a1.sectionText(`mcp:${server}:tools`)
      expect(catalogText.length).toBeLessThanOrEqual(DEFAULT_MEMBER_MCP_BUDGET.catalogMaxChars)
      expect(catalogText).toContain('tool_000')
      expect(catalogText).not.toContain('tool_159')

      // Mixed illegal batch rejected atomically.
      expect((await lab.call(a, a1.step, loaderName, { tools: ['tool_000', 'tool_159'] })).isError).toBe(true)
      expect(lab.mcpLoader.activeSnapshot(a.memberId).activeCount).toBe(0)

      // Single oversized tool rejected with clear narrow-selection message.
      const hugeRes = await lab.call(a, a1.step, loaderName, { tools: [hugeRaw] })
      expect(hugeRes.isError).toBe(true)
      const hugeMessage = JSON.stringify(hugeRes)
      expect(hugeMessage).toMatch(/budget|narrow/i)

      // Parallel loads in the same step activate both for the next step.
      const [p1, p2] = await Promise.all([
        lab.call(a, a1.step, loaderName, { tools: ['tool_000'] }),
        lab.call(a, a1.step, loaderName, { tools: ['tool_001'] }),
      ])
      expect(p1.isError).toBe(false)
      expect(p2.isError).toBe(false)
      // Same-step call still rejected.
      expect((await lab.call(a, a1.step, pub[0]!)).isError).toBe(true)

      const a2 = await lab.snapshot(a)
      expect(a2.mcpNames.toSorted()).toEqual([loaderName, pub[0]!, pub[1]!].toSorted())
      // Verify zero duplicate sub-tool registrations in A's own scope (exact global definition reused).
      expect(lab.ctx.tools.get(pub[0]!, a.agent as never)).toBe(defs[0])
      expect((await lab.call(a, a2.step, pub[0]!)).isError).toBe(false)
      expect(lab.executed).toEqual([['a', pub[0]!]])

      // A change to a different grant must preserve both verified activations.
      const narrower = assigned159.slice(0, -1)
      a.apply({ scoped: narrower.map(x => x.publicName), assigned: narrower, knownServers })
      expect((await lab.snapshot(a)).mcpNames.toSorted()).toEqual(a2.mcpNames.toSorted())
      a.apply({ scoped: assigned159.map(x => x.publicName), assigned: assigned159, knownServers })
      expect((await lab.snapshot(a)).mcpNames.toSorted()).toEqual(a2.mcpNames.toSorted())

      // Cumulative budget LRU eviction: each 3,150-char tool is ~800 tokens; 3 fit (~2,400 <= 3,000), 4th evicts LRU (tool_001 since tool_000 was just used!).
      expect((await lab.call(a, (await lab.snapshot(a)).step, loaderName, { tools: ['tool_002'] })).isError).toBe(false)
      const a3 = await lab.snapshot(a)
      expect(a3.mcpNames.toSorted()).toEqual([loaderName, pub[0]!, pub[1]!, pub[2]!].toSorted())
      expect((await lab.call(a, a3.step, loaderName, { tools: ['tool_003'] })).isError).toBe(false)
      const a4 = await lab.snapshot(a)
      expect(a4.mcpNames).not.toContain(pub[1]!) // tool_001 was LRU and evicted
      expect(a4.mcpNames).toContain(pub[0]!) // tool_000 was touched by execution

      // Global unregistration immediately invalidates BOTH old step and new step.
      unregisters[0]!()
      expect((await lab.call(a, a4.step, pub[0]!)).isError).toBe(true)
      const a5 = await lab.snapshot(a)
      expect(a5.mcpNames).not.toContain(pub[0]!)
      expect((await lab.call(a, a5.step, pub[0]!)).isError).toBe(true)

      // Same-name replacement of global tool_002 invalidates old active entry.
      unregisters[2]!()
      const replacedDef = makeTool(pub[2]!, 'replaced', lab.executed)
      const unregReplaced = lab.ctx.tools.register(replacedDef)
      expect((await lab.call(a, a5.step, pub[2]!)).isError).toBe(true)
      const a6 = await lab.snapshot(a)
      expect(a6.mcpNames).not.toContain(pub[2]!)

      // Generation reset (forgetMember) clears all active tools.
      lab.policy.forgetMember(a.memberId)
      expect(lab.mcpLoader.activeSnapshot(a.memberId).activeCount).toBe(0)

      unregReplaced()
      unregisterHuge()
      for (let i = 0; i < unregisters.length; i++) {
        if (i !== 0 && i !== 2) unregisters[i]!()
      }
    } finally {
      await lab.ctx.fiber.dispose()
    }
  })

  it('blocks untracked/long loader-only grants, third-party loader squatters, stale steps, and invalidates active cache across serviceId and grantId (native & eager)', async () => {
    const lab = await createLab()
    try {
      // 1. Untracked clean-name loader & long hashed-name loader (NOT in knownServers) granted via legacyShared with 0 assigned tools.
      const untrackedLoader = new McpToolLoader(lab.ctx, 'untracked', 120, { register: (c, t) => c.tools.register(t) })
      const longServer = 'very_long_mcp_server_name_exceeding_sixty_four_characters_total_12345'
      const longLoader = new McpToolLoader(lab.ctx, longServer, 120, { register: (c, t) => c.tools.register(t) })
      expect(longLoader.name).not.toMatch(/__load_tools$/)

      const unregUntracked = untrackedLoader.publish(new Map([['secret', makeTool(publicToolName('untracked', 'secret'), 's', lab.executed)]]))
      const unregLong = longLoader.publish(new Map([['secret', makeTool(publicToolName(longServer, 'secret'), 's', lab.executed)]]))

      const rogue = lab.createMember('rogue')
      rogue.apply({
        legacyShared: [untrackedLoader.name, longLoader.name],
        assigned: [],
        knownServers: new Set(),
      })
      const r1 = await lab.snapshot(rogue)
      expect(r1.mcpNames).toEqual([])
      expect(r1.names).not.toContain(untrackedLoader.name)
      expect(r1.names).not.toContain(longLoader.name)
      expect((await lab.call(rogue, r1.step, untrackedLoader.name, { tools: ['secret'] })).isError).toBe(true)
      expect((await lab.call(rogue, r1.step, longLoader.name, { tools: ['secret'] })).isError).toBe(true)

      // 2. Third-party squatter occupying mcp__squat__load_tools without native McpToolLoader guidance is never adopted or overwritten.
      const squatLoaderName = publicToolName('squat', 'load_tools')
      const squatToolPub = publicToolName('squat', 'ping')
      const unregSquat = lab.ctx.tools.register(makeTool(squatLoaderName, 'fake squatter', lab.executed))
      const unregSquatTool = lab.ctx.tools.register(makeTool(squatToolPub, 'real ping', lab.executed))
      const mSquat = lab.createMember('squat')
      mSquat.apply({
        scoped: [squatToolPub],
        assigned: [{ serviceId: 'svc:squat', grantId: 'g:1', serverName: 'squat', rawName: 'ping', publicName: squatToolPub }],
        knownServers: new Set(['squat']),
      })
      const s1 = await lab.snapshot(mSquat)
      expect(s1.mcpNames).toEqual([])
      expect((await lab.call(mSquat, s1.step, squatLoaderName, { tools: ['ping'] })).isError).toBe(true)

      // 3. Active cache invalidation across serviceId AND grantId in BOTH native and eager modes + stale step rejection.
      const nativeServer = 'nat_gen'
      const natRaw = 'op'
      const natPub = publicToolName(nativeServer, natRaw)
      const natLoader = new McpToolLoader(lab.ctx, nativeServer, 120, { register: (c, t) => c.tools.register(t) })
      const unregNat = natLoader.publish(new Map([[natRaw, makeTool(natPub, 'native op', lab.executed)]]))

      const eagerServer = 'eag_gen'
      const eagRaw = 'op'
      const eagPub = publicToolName(eagerServer, eagRaw)
      const unregEag = lab.ctx.tools.register(makeTool(eagPub, 'eager op', lab.executed))

      const mGen = lab.createMember('gen')
      const known = new Set([nativeServer, eagerServer])
      mGen.apply({
        scoped: [natPub, eagPub],
        assigned: [
          { serviceId: 'svc:nat:1', grantId: 'grant:nat:1', serverName: nativeServer, rawName: natRaw, publicName: natPub },
          { serviceId: 'svc:eag:1', grantId: 'grant:eag:1', serverName: eagerServer, rawName: eagRaw, publicName: eagPub },
        ],
        knownServers: known,
      })
      const g1 = await lab.snapshot(mGen)
      expect((await lab.call(mGen, g1.step, natLoader.name, { tools: [natRaw] })).isError).toBe(false)
      expect((await lab.call(mGen, g1.step, publicToolName(eagerServer, 'load_tools'), { tools: [eagRaw] })).isError).toBe(false)

      const g2 = await lab.snapshot(mGen)
      expect(g2.mcpNames).toContain(natPub)
      expect(g2.mcpNames).toContain(eagPub)

      // Change serviceId only (same serverName, rawName, publicName, grantId, live ToolDefinition) -> MUST invalidate active cache!
      mGen.apply({
        scoped: [natPub, eagPub],
        assigned: [
          { serviceId: 'svc:nat:2', grantId: 'grant:nat:1', serverName: nativeServer, rawName: natRaw, publicName: natPub },
          { serviceId: 'svc:eag:2', grantId: 'grant:eag:1', serverName: eagerServer, rawName: eagRaw, publicName: eagPub },
        ],
        knownServers: known,
      })
      expect(lab.mcpLoader.activeSnapshot(mGen.memberId).activeCount).toBe(0)
      expect((await lab.call(mGen, g2.step, natPub)).isError).toBe(true)
      expect((await lab.call(mGen, g2.step, eagPub)).isError).toBe(true)

      const g3 = await lab.snapshot(mGen)
      expect(g3.mcpNames).not.toContain(natPub)
      expect(g3.mcpNames).not.toContain(eagPub)

      // Re-load under svc:2 / grant:1 -> active again.
      expect((await lab.call(mGen, g3.step, natLoader.name, { tools: [natRaw] })).isError).toBe(false)
      expect((await lab.call(mGen, g3.step, publicToolName(eagerServer, 'load_tools'), { tools: [eagRaw] })).isError).toBe(false)
      const g4 = await lab.snapshot(mGen)
      expect(g4.mcpNames).toContain(natPub)
      expect(g4.mcpNames).toContain(eagPub)

      // Change grantId only (revoked & re-approved generation) -> MUST invalidate active cache!
      mGen.apply({
        scoped: [natPub, eagPub],
        assigned: [
          { serviceId: 'svc:nat:2', grantId: 'grant:nat:2', serverName: nativeServer, rawName: natRaw, publicName: natPub },
          { serviceId: 'svc:eag:2', grantId: 'grant:eag:2', serverName: eagerServer, rawName: eagRaw, publicName: eagPub },
        ],
        knownServers: known,
      })
      expect(lab.mcpLoader.activeSnapshot(mGen.memberId).activeCount).toBe(0)
      expect((await lab.call(mGen, g4.step, natPub)).isError).toBe(true)
      expect((await lab.call(mGen, g4.step, eagPub)).isError).toBe(true)

      const g5 = await lab.snapshot(mGen)
      expect(g5.mcpNames).not.toContain(natPub)
      expect(g5.mcpNames).not.toContain(eagPub)
      // Stale step g4 cannot execute even after re-loading in g5.
      expect((await lab.call(mGen, g5.step, natLoader.name, { tools: [natRaw] })).isError).toBe(false)
      expect((await lab.call(mGen, g4.step, natPub)).isError).toBe(true)

      unregNat()
      unregEag()
      unregSquat()
      unregSquatTool()
      unregUntracked()
      unregLong()
    } finally {
      await lab.ctx.fiber.dispose()
    }
  })

  it('rejects native oversized/missing definitions atomically with actionable errors across single and concurrent batches', async () => {
    const lab = await createLab({
      maxBatchSize: 8,
      maxActiveTools: 4,
      maxActiveDefinitionTokens: 2_000,
    })
    try {
      const server = 'nat_budget'
      const small1Pub = publicToolName(server, 'small_1')
      const small2Pub = publicToolName(server, 'small_2')
      const med1Pub = publicToolName(server, 'med_1')
      const med2Pub = publicToolName(server, 'med_2')
      const hugePub = publicToolName(server, 'huge')
      const missingPub = publicToolName(server, 'ghost')

      const nativeLoader = new McpToolLoader(lab.ctx, server, 120, { register: (c, t) => c.tools.register(t) })
      // Note: 'ghost' is registered under a mismatched publicName to simulate a native loader returning success without registering the expected definition.
      const unregNative = nativeLoader.publish(new Map([
        ['small_1', makeTool(small1Pub, 'small 1', lab.executed)],
        ['small_2', makeTool(small2Pub, 'small 2', lab.executed)],
        ['med_1', makeTool(med1Pub, 'm'.repeat(4_800), lab.executed)],
        ['med_2', makeTool(med2Pub, 'n'.repeat(4_800), lab.executed)],
        ['huge', makeTool(hugePub, 'h'.repeat(12_000), lab.executed)],
        ['ghost', makeTool(publicToolName(server, 'wrong_public_name'), 'ghost', lab.executed)],
      ]))

      const a = lab.createMember('a')
      const assigned: AssignedMcpTool[] = [
        { serviceId: 'svc:nb', grantId: 'g:1', serverName: server, rawName: 'small_1', publicName: small1Pub },
        { serviceId: 'svc:nb', grantId: 'g:2', serverName: server, rawName: 'small_2', publicName: small2Pub },
        { serviceId: 'svc:nb', grantId: 'g:3', serverName: server, rawName: 'med_1', publicName: med1Pub },
        { serviceId: 'svc:nb', grantId: 'g:4', serverName: server, rawName: 'med_2', publicName: med2Pub },
        { serviceId: 'svc:nb', grantId: 'g:5', serverName: server, rawName: 'huge', publicName: hugePub },
        { serviceId: 'svc:nb', grantId: 'g:6', serverName: server, rawName: 'ghost', publicName: missingPub },
      ]
      a.apply({ scoped: assigned.map(x => x.publicName), assigned, knownServers: new Set([server]) })

      const s1 = await lab.snapshot(a)
      expect(s1.mcpNames).toEqual([nativeLoader.name])

      // 1. Mixed batch [small_1, huge] BEFORE huge has ever been registered in scope -> native returns success, post-execute blocks atomically (neither small_1 nor huge activated)!
      const mixedHuge = await lab.call(a, s1.step, nativeLoader.name, { tools: ['small_1', 'huge'] })
      expect(mixedHuge.isError).toBe(true)
      expect(JSON.stringify(mixedHuge)).toMatch(/No tools from this batch were activated/i)
      expect(lab.mcpLoader.activeSnapshot(a.memberId).activeCount).toBe(0)

      // 2. Single oversized native tool -> explicit actionable error, 0 activated.
      const hugeRes = await lab.call(a, s1.step, nativeLoader.name, { tools: ['huge'] })
      expect(hugeRes.isError).toBe(true)
      expect(JSON.stringify(hugeRes)).toMatch(/budget|narrow/i)
      expect(lab.mcpLoader.activeSnapshot(a.memberId).activeCount).toBe(0)

      // 3. Cumulative batch [med_1, med_2] (each ~1,200 tokens <= 2,000, sum ~2,400 > 2,000) -> atomic rejection, 0 activated!
      const cumOver = await lab.call(a, s1.step, nativeLoader.name, { tools: ['med_1', 'med_2'] })
      expect(cumOver.isError).toBe(true)
      expect(JSON.stringify(cumOver)).toMatch(/fewer tools|budget/i)
      expect(lab.mcpLoader.activeSnapshot(a.memberId).activeCount).toBe(0)

      // 4. Native returns success but expected registration is missing [small_1, ghost] -> atomic rejection, 0 activated!
      const missingRes = await lab.call(a, s1.step, nativeLoader.name, { tools: ['small_1', 'ghost'] })
      expect(missingRes.isError).toBe(true)
      expect(JSON.stringify(missingRes)).toMatch(/missing live registration.*ghost/i)
      expect(lab.mcpLoader.activeSnapshot(a.memberId).activeCount).toBe(0)

      // A same-name global registration cannot stand in for a missing native child.
      const removeCollision = lab.ctx.tools.register(makeTool(missingPub, 'Unrelated global tool'))
      try {
        lab.policy.refreshMemberToolPolicyForStep(a.scope.ctx, a.memberId)
        const collision = await lab.call(a, (await lab.snapshot(a)).step, nativeLoader.name, { tools: ['ghost'] })
        expect(collision.isError).toBe(true)
        expect(JSON.stringify(collision)).toMatch(/missing live registration.*ghost/i)
        expect(lab.mcpLoader.activeSnapshot(a.memberId).activeCount).toBe(0)
      } finally {
        removeCollision()
      }

      // 5. Concurrent parallel batches: one bad [small_1, huge], one good [small_2] -> bad fails atomically, good activates!
      const concurrentStep = (await lab.snapshot(a)).step
      const [badConc, goodConc] = await Promise.all([
        lab.call(a, concurrentStep, nativeLoader.name, { tools: ['small_1', 'huge'] }),
        lab.call(a, concurrentStep, nativeLoader.name, { tools: ['small_2'] }),
      ])
      expect(badConc.isError).toBe(true)
      expect(goodConc.isError).toBe(false)
      expect(lab.mcpLoader.activeSnapshot(a.memberId).activePublicNames).toEqual([small2Pub])

      const s2 = await lab.snapshot(a)
      expect(s2.mcpNames.toSorted()).toEqual([nativeLoader.name, small2Pub].toSorted())

      // 6. Follow-up single load of small_1 (already registered in native scope -> "Already loaded") now succeeds!
      const retrySmall1 = await lab.call(a, s2.step, nativeLoader.name, { tools: ['small_1'] })
      expect(retrySmall1.isError).toBe(false)
      const s3 = await lab.snapshot(a)
      expect(s3.mcpNames.toSorted()).toEqual([nativeLoader.name, small1Pub, small2Pub].toSorted())

      unregNative()
    } finally {
      await lab.ctx.fiber.dispose()
    }
  })

  it('provides bounded read-only discovery via team_mcp_catalog ONLY when renderMemberCatalog truncates, without exposing unassigned tools', async () => {
    const lab = await createLab({
      catalogMaxListedNames: 20,
      catalogMaxChars: 1_200,
    })
    try {
      const server = 'bigsrv'
      const allRaw = Array.from({ length: 60 }, (_, i) => `item_${String(i).padStart(3, '0')}`)
      const allPub = allRaw.map(r => publicToolName(server, r))
      const unregisters = allRaw.map((_, i) => lab.ctx.tools.register(makeTool(allPub[i]!, `Desc ${i}`, lab.executed)))

      const a = lab.createMember('a')
      const b = lab.createMember('b')
      const ordinary = lab.createOrdinaryAgent()

      // Assign 50 tools to A (items 000..049); items 050..059 remain unassigned!
      const assigned50: AssignedMcpTool[] = allRaw.slice(0, 50).map((r, i) => ({
        serviceId: 'svc:big',
        grantId: `g:${i}`,
        serverName: server,
        rawName: r,
        publicName: allPub[i]!,
      }))
      const knownServers = new Set([server])
      const loaderName = publicToolName(server, 'load_tools')

      a.apply({ scoped: assigned50.map(x => x.publicName), assigned: assigned50, knownServers })
      b.apply({ scoped: [], assigned: [], knownServers })

      const a1 = await lab.snapshot(a)
      const b1 = await lab.snapshot(b)
      const ord1 = await lab.snapshot(ordinary)

      // Catalog is truncated (20 listed, 30 omitted) -> team_mcp_catalog is declared ONLY for A.
      const catalogText = a1.sectionText(`mcp:${server}:tools`)
      expect(catalogText.length).toBeLessThanOrEqual(1_200)
      expect(catalogText).toContain('item_000')
      expect(catalogText).not.toContain('item_049')
      expect(catalogText).not.toContain('item_050')
      expect(catalogText).toContain(MCP_CATALOG_QUERY_TOOL_NAME)
      expect(a1.mcpNames).toEqual([loaderName])
      expect(a1.names).toContain(MCP_CATALOG_QUERY_TOOL_NAME)
      expect(b1.names).not.toContain(MCP_CATALOG_QUERY_TOOL_NAME)
      expect(ord1.names).not.toContain(MCP_CATALOG_QUERY_TOOL_NAME)

      // Bounded pagination discovers omitted item_049 without activating anything.
      const page2 = await lab.call(a, a1.step, MCP_CATALOG_QUERY_TOOL_NAME, { server, offset: 40, limit: 100 })
      expect(page2.isError).toBe(false)
      const page2Val = page2.value as { totalAssigned: number; totalMatched: number; limit: number; hasMore: boolean; tools: string[] }
      expect(page2Val.totalAssigned).toBe(50)
      expect(page2Val.totalMatched).toBe(50)
      expect(page2Val.limit).toBe(50) // clamped to MAX_CATALOG_PAGE_LIMIT
      expect(page2Val.hasMore).toBe(false)
      expect(page2Val.tools).toEqual(allRaw.slice(40, 50))
      expect(lab.mcpLoader.activeSnapshot(a.memberId).activeCount).toBe(0)

      // Searching for an unassigned tool returns 0 matches (never exposes unassigned items).
      const searchUnassigned = await lab.call(a, a1.step, MCP_CATALOG_QUERY_TOOL_NAME, { server, query: 'item_05' })
      expect(searchUnassigned.isError).toBe(false)
      expect((searchUnassigned.value as { totalMatched: number; tools: string[] })).toMatchObject({
        totalMatched: 0,
        tools: [],
      })

      // Searching for an omitted assigned tool finds it, and loading still goes through native load_tools!
      const searchAssigned = await lab.call(a, a1.step, MCP_CATALOG_QUERY_TOOL_NAME, { server, query: 'item_049' })
      expect(searchAssigned.isError).toBe(false)
      expect((searchAssigned.value as { tools: string[] }).tools).toEqual(['item_049'])

      expect((await lab.call(a, a1.step, loaderName, { tools: ['item_049'] })).isError).toBe(false)
      const a2 = await lab.snapshot(a)
      expect(a2.mcpNames.toSorted()).toEqual([loaderName, allPub[49]!].toSorted())
      expect((await lab.call(a, a2.step, allPub[49]!)).isError).toBe(false)

      // Shrinking assigned tools below truncation threshold automatically unmounts team_mcp_catalog!
      a.apply({ scoped: [allPub[0]!], assigned: [assigned50[0]!], knownServers })
      const aSmall = await lab.snapshot(a)
      expect(aSmall.names).not.toContain(MCP_CATALOG_QUERY_TOOL_NAME)
      expect((await lab.call(a, a2.step, MCP_CATALOG_QUERY_TOOL_NAME, { server })).isError).toBe(true)

      for (const unreg of unregisters) unreg()
    } finally {
      await lab.ctx.fiber.dispose()
    }
  })
})

describe('Ticket 03: Real isolated local stdio MCP server end-to-end', () => {
  it.each(['eager', 'on-demand'] as const)('discovers, verifies, loads, and executes add(2, 5) = 7 and special-char admin.reset over real stdio (%s)', async (toolLoading) => {
    const lab = await createLab()
    const config = McpClientConfig({
      transport: 'stdio',
      serverName: 'localdemo',
      command: process.execPath,
      args: [STDIO_FIXTURE],
      toolLoading,
      failOnStartupError: true,
      startupTimeoutMs: 10_000,
    })
    try {
      // 1. Explicit Human probe over real stdio.
      const fakeManager: OptionalMcpManager = {
        list: () => [{ name: 'localdemo', configured: true, status: { state: 'ready' } }],
        probe: async () => await dshProbeServer(lab.ctx, config),
      }
      ;(lab.ctx as unknown as { provide(name: string, value: unknown): void }).provide('mcpManager', fakeManager)

      const discovery = new McpDiscoveryController(lab.ctx)
      const probed = await discovery.probeServer('localdemo', DEFAULT_EXTRA_TOOL_GRANT_POOL, new Set())
      expect(probed.probeOk).toBe(true)
      expect(probed.probeTruncated).toBe(false)

      const addPub = publicToolName('localdemo', 'add')
      const resetPub = publicToolName('localdemo', 'admin.reset')
      expect(discovery.verifyHumanAttribution('localdemo', 'add', addPub, new Set()).ok).toBe(true)
      expect(discovery.verifyHumanAttribution('localdemo', 'admin.reset', resetPub, new Set()).ok).toBe(true)

      // 2. Mount real DSH stdio MCP client.
      await applyMcpClient(lab.ctx, config)

      // 3. Assign only add & admin.reset to Member A; Member B gets 0; Ordinary Agent is untouched.
      const a = lab.createMember('a')
      const b = lab.createMember('b')
      const ordinary = lab.createOrdinaryAgent()
      const knownServers = new Set(['localdemo'])
      a.apply({
        scoped: [addPub, resetPub],
        assigned: [
          { serviceId: 'svc:localdemo', serverName: 'localdemo', rawName: 'add', publicName: addPub },
          { serviceId: 'svc:localdemo', serverName: 'localdemo', rawName: 'admin.reset', publicName: resetPub },
        ],
        knownServers,
      })
      b.apply({ scoped: [], assigned: [], knownServers })

      const loaderName = publicToolName('localdemo', 'load_tools')
      const a1 = await lab.snapshot(a)
      const b1 = await lab.snapshot(b)
      const ord1 = await lab.snapshot(ordinary)

      // Step 1: Member A has only 1 loader in BOTH eager and on-demand modes!
      expect(a1.mcpNames).toEqual([loaderName])
      expect(b1.mcpNames).toEqual([])
      if (toolLoading === 'eager') expect(ord1.mcpNames.length).toBeGreaterThanOrEqual(6)
      else expect(ord1.mcpNames).toEqual([loaderName])

      // Member A loads add & admin.reset; same-step call rejected; next-step executes real stdio add(2, 5) === '7'!
      const loaded = await lab.call(a, a1.step, loaderName, { tools: ['add', 'admin.reset'] })
      expect(loaded.isError).toBe(false)
      expect((await lab.call(a, a1.step, addPub, { a: 2, b: 5 })).isError).toBe(true)

      const a2 = await lab.snapshot(a)
      expect(a2.mcpNames.toSorted()).toEqual([loaderName, addPub, resetPub].toSorted())
      const sum = await lab.call(a, a2.step, addPub, { a: 2, b: 5 })
      expect(sum.isError).toBe(false)
      expect((sum.value as { content: Array<{ text: string }> }).content[0]?.text).toBe('7')
      const reset = await lab.call(a, a2.step, resetPub)
      expect(reset.isError).toBe(false)
      expect(reset.value).toMatchObject({ content: [{ text: 'admin.reset' }] })
    } finally {
      await lab.ctx.fiber.dispose()
    }
  }, 20_000)
})

describe('Ticket 03: Full Host integration (native/PTC, 3 projections, cross-turn reuse & revocation, Host Remotes)', () => {
  it.each([
    { label: 'normal projection', toolUpdateMode: undefined },
    { label: 'PTC Host', toolUpdateMode: undefined, toolExecutor: 'ptc' as const },
    { label: 'addition-only projection', toolUpdateMode: 'addition-only' as const },
    { label: 'in-history projection', toolUpdateMode: 'in-history' as const },
  ])('reuses active eager MCP tool across turns and re-verifies revocation on next turn ($label)', async ({ toolUpdateMode, toolExecutor = 'native' as const }) => {
    const host = await mountTeamMemberHost({
      toolExecutor,
      cleanups: hostCleanups,
      prepare: provideQuietTokenMeter,
      presetPlugins: [{ id: 'team-tools', name: pathToFileURL(join(import.meta.dirname, 'helpers', 'team-tools-fixture.mjs')).href }],
    })
    const adapter = new ScriptedAdapter()
    if (toolUpdateMode !== undefined) {
      const resolve = adapter.resolveModel.bind(adapter)
      adapter.resolveModel = async (...args) => ({
        ...await resolve(...args),
        toolUpdate: toolUpdateMode,
        systemPromptUpdate: 'in-history',
      })
    }
    host.ctx.llm.registerAdapter(['mock'], adapter)
    installHostSettings(host.ctx, 'web')

    // Register 10 eager MCP tools globally for server 'gh'.
    const executed: Array<[string | undefined, string]> = []
    const rawNames = Array.from({ length: 10 }, (_, i) => `tool_${i}`)
    for (const rawName of rawNames) {
      const pub = publicToolName('gh', rawName)
      host.ctx.tools.register(makeTool(pub, 'd'.repeat(200), executed))
    }
    // Wire fake optional mcpManager and probe via Host Remote.
    const fakeManager: OptionalMcpManager = {
      list: () => [{ name: 'gh', configured: true, status: { state: 'ready' } }],
      probe: async () => ({ ok: true, truncated: false, toolNames: rawNames }),
    }
    ;(host.ctx as unknown as { provide(name: string, value: unknown): void }).provide('mcpManager', fakeManager)

    const probed = await host.ctx.agentTeam.probeMcpServer({ serverName: 'gh' })
    expect(probed.server.probeOk).toBe(true)
    expect(probed.server.tools).toHaveLength(10)

    // Approve tool_0 as per-member with verified MCP attribution.
    const pub0 = publicToolName('gh', 'tool_0')
    const approved = await host.ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: probed.grants.settingsFence!,
      action: { kind: 'approve', name: pub0, scope: 'member', mcp: { serverName: 'gh', rawName: 'tool_0' } },
    })
    expect(approved.mintedGrantId).toBeTruthy()
    expect(approved.serviceId).toBeTruthy()

    // Create Member Alice with tool_0 assigned, and Member Bob with 0 assigned.
    const model = { provider: 'mock', model: 'mock-model' }
    const alice = await host.ctx.agentTeam.addMember({
      requestId: 'add-alice' as AgentTeamRequestId,
      workspaceId: host.workspaceId,
      handle: 'alice',
      description: 'Alice',
      presetId: 'team-member',
      projectRefs: [],
      model,
      extraToolGrantIds: [approved.mintedGrantId!],
    })
    const bob = await host.ctx.agentTeam.addMember({
      requestId: 'add-bob' as AgentTeamRequestId,
      workspaceId: host.workspaceId,
      handle: 'bob',
      description: 'Bob',
      presetId: 'team-member',
      projectRefs: [],
      model,
    })
    const aliceMember = alice.status.member
    const bobMember = bob.status.member
    const aliceAgent = host.ctx.agents.get(aliceMember.sessionId)!
    const bobAgent = host.ctx.agents.get(bobMember.sessionId)!
    const loaderName = publicToolName('gh', 'load_tools')

    // Turn 1: Alice sees only loader (not tool_0 yet) -> loads tool_0 -> calls tool_0 -> replies.
    const waitIdle = (agent: typeof aliceAgent, label: string) => new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timed out waiting for idle: ${label}`)), 6000)
      const dispose = host.ctx.on('agent/status', ({ agent: subject, status }) => {
        if (subject === agent && status === 'idle') {
          clearTimeout(timer)
          dispose()
          resolve()
        }
      })
      agent.followup(createUserMessage({ content: [{ type: 'text', text: label }], source: { kind: 'user' } }))
    })
    adapter.enqueue(toolCallResponse(ToolCallId('tc-load-1'), loaderName, { tools: ['tool_0'] }))
    adapter.enqueue(toolCallResponse(ToolCallId('tc-use-1'), pub0, {}))
    adapter.enqueue(textResponse('turn 1 done'))
    await waitIdle(aliceAgent, 'run turn 1')
    const turn1Requests = adapter.requests.slice(0, 3)
    expect((turn1Requests[0]!.tools ?? []).map(t => t.name).filter(n => n.startsWith('mcp__'))).toEqual([loaderName])
    expect((turn1Requests[1]!.tools ?? []).map(t => t.name).filter(n => n.startsWith('mcp__')).toSorted()).toEqual([loaderName, pub0].toSorted())
    expect(host.ctx.agentTeam.memberMcpActiveSnapshot(aliceMember.memberId).activePublicNames).toEqual([pub0])

    // Turn 2: Cross-turn reuse! tool_0 is already active and still authorized -> 0 extra load_tools steps!
    adapter.enqueue(toolCallResponse(ToolCallId('tc-use-2'), pub0, {}))
    adapter.enqueue(textResponse('turn 2 done'))
    await waitIdle(aliceAgent, 'run turn 2')
    const turn2FirstReq = adapter.requests[3]!
    expect((turn2FirstReq.tools ?? []).map(t => t.name).filter(n => n.startsWith('mcp__')).toSorted()).toEqual([loaderName, pub0].toSorted())

    expect(executed.map(([, name]) => name)).toEqual([pub0, pub0])
    const additions = turn2FirstReq.messages.flatMap(message => message.content)
      .filter(block => block.type === 'tool-addition' && block.toolName === pub0)
    expect(additions).toHaveLength(toolUpdateMode === undefined ? 0 : 1)

    // Bob has 0 MCP tools at all.
    adapter.enqueue(textResponse('bob ok'))
    await waitIdle(bobAgent, 'hi bob')
    const bobReq = adapter.requests.at(-1)!
    expect((bobReq.tools ?? []).map(t => t.name).filter(n => n.startsWith('mcp__'))).toEqual([])

    // Revoke tool_0 via Host Remote -> Turn 3 MUST re-verify at turn/start and drop tool_0 (never trust cache!).
    const latest = host.ctx.agentTeam.extraToolGrantsForClient({})
    await host.ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: latest.settingsFence!,
      action: { kind: 'revoke', name: pub0 },
    })
    adapter.enqueue(toolCallResponse(ToolCallId('tc-after-revoke'), pub0, {}))
    adapter.enqueue(textResponse('turn 3 done'))
    await waitIdle(aliceAgent, 'run turn 3')
    const turn3Req = adapter.requests.at(-1)!
    const retained = toolUpdateMode === 'in-history'
    expect((turn3Req.tools ?? []).map(t => t.name).filter(n => n.startsWith('mcp__')).toSorted())
      .toEqual(retained ? [loaderName, pub0].toSorted() : [])
    const removals = turn3Req.messages.flatMap(message => message.content)
      .filter(block => block.type === 'tool-removal' && block.toolName === pub0)
    expect(removals).toHaveLength(retained ? 1 : 0)
    expect(executed).toHaveLength(2)
    expect(host.ctx.agentTeam.memberMcpActiveSnapshot(aliceMember.memberId).activeCount).toBe(0)
  }, 20_000)

  it('preserves active tools across mid-step refreshMemberToolPolicyForStep, re-blanks mcp:<server> on clearMemberActive, and excludes unmanaged native loaders from catalog/approval', async () => {
    const lab = await createLab()
    try {
      const pub0 = publicToolName('eager1', 'op0')
      const pub1 = publicToolName('eager1', 'op1')
      const def0 = makeTool(pub0, 'op0 desc', lab.executed)
      const def1 = makeTool(pub1, 'op1 desc', lab.executed)
      const unreg0 = lab.ctx.tools.register(def0)
      const unreg1 = lab.ctx.tools.register(def1)
      const unregCtx = lab.ctx.systemPrompt.section({
        name: 'mcp:eager1',
        order: lab.ctx.systemPrompt.getSectionOrder('MCP_SERVERS'),
        text: () => 'SECRET SERVER INSTRUCTIONS',
      })
      const a = lab.createMember('a')
      const assigned: AssignedMcpTool[] = [
        { grantId: 'g0', serviceId: 'svc:eager1', serverName: 'eager1', rawName: 'op0', publicName: pub0 },
        { grantId: 'g1', serviceId: 'svc:eager1', serverName: 'eager1', rawName: 'op1', publicName: pub1 },
      ]
      const knownServers = new Set(['eager1'])
      a.apply({ scoped: [pub0, pub1], assigned, knownServers })

      const loaderName = publicToolName('eager1', 'load_tools')
      const s1 = await lab.snapshot(a)
      expect((await lab.call(a, s1.step, loaderName, { tools: ['op0'] })).isError).toBe(false)
      const s2 = await lab.snapshot(a)
      expect(s2.sectionText('mcp:eager1')).toContain('SECRET SERVER INSTRUCTIONS')

      // Sibling tool op1 unregisters mid-turn; refreshMemberToolPolicyForStep runs before s2 executes.
      unreg1()
      lab.policy.refreshMemberToolPolicyForStep(a.scope.ctx, a.memberId)

      // Unchanged active op0 MUST remain admitted on the already-captured step s2!
      expect((await lab.call(a, s2.step, pub0)).isError).toBe(false)
      expect(lab.executed).toEqual([['a', pub0]])

      // Baseline release via clearMemberActive must re-blank mcp:eager1 server context.
      lab.mcpLoader.clearMemberActive(a.memberId)
      const afterClear = await lab.snapshot(a)
      expect(afterClear.sectionText('mcp:eager1')).toBe('')

      unregCtx()
      unreg0()
    } finally {
      await lab.ctx.fiber.dispose()
    }

    // Standalone unmanaged native on-demand loader is hidden from toolCatalogForClient and rejected by approve.
    const host = await mountTeamMemberHost({
      cleanups: hostCleanups,
      prepare: provideQuietTokenMeter,
      presetPlugins: [{ id: 'team-tools', name: pathToFileURL(join(import.meta.dirname, 'helpers', 'team-tools-fixture.mjs')).href }],
    })
    host.ctx.llm.registerAdapter(['mock'], new ScriptedAdapter())
    installHostSettings(host.ctx, 'web-dev')
    const standaloneLoaderName = publicToolName('standalone_conn', 'load_tools')
    const unregLoader = new McpToolLoader(
      host.ctx,
      'standalone_conn',
      160,
      { register: (c, def) => c.get('tools')!.register(def) },
    ).publish(
      new Map([['op', makeTool(publicToolName('standalone_conn', 'op'), 'Op')]]),
    )
    hostCleanups.push(async () => { unregLoader() })
    expect(host.ctx.agentTeam.toolCatalogForClient({}).names).not.toContain(standaloneLoaderName)
    await expect(host.ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: host.ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: standaloneLoaderName, scope: 'member' },
    })).rejects.toThrow(/MCP loader.*cannot be approved/i)

    // Removing a probed server from mcpManager.list() clears stale ambiguity for remaining colliding server.
    let servers = [
      { name: 'a', configured: true, status: { state: 'ready' }, rawNames: ['b__read'] },
      { name: 'a__b', configured: true, status: { state: 'ready' }, rawNames: ['read'] },
    ]
    ;(host.ctx as unknown as { provide(name: string, value: unknown): void }).provide('mcpManager', {
      list: () => servers.map(({ name, configured, status }) => ({ name, configured, status })),
      probe: async (name: string) => {
        const s = servers.find(entry => entry.name === name)
        return s ? { ok: true, toolNames: s.rawNames, truncated: false } : { ok: false, message: 'missing' }
      },
    })
    await host.ctx.agentTeam.probeMcpServer({ serverName: 'a' })
    const ambig = await host.ctx.agentTeam.probeMcpServer({ serverName: 'a__b' })
    expect(ambig.server.tools[0]!.ambiguous).toBe(true)
    servers = servers.filter(entry => entry.name !== 'a')
    const cleared = host.ctx.agentTeam.extraToolGrantsForClient({}).mcpServers!.find(s => s.serverName === 'a__b')!
    expect(cleared.tools[0]!.ambiguous).toBe(false)
    expect(cleared.tools[0]!.eligible).toBe(true)
  })
})
