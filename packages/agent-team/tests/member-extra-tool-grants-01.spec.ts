import { afterEach, describe, expect, it } from 'vitest'
import { ToolCallId, createUserMessage } from '@deepseek-ai/dsh-llm'
import { ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import { defineContentToolFixture, executeModelToolFixture, executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { AGENT_TEAM_TOOL_NAMES } from '../src/member-tool-policy.ts'
import { agentTeamHumanActor } from '../src/ledger.ts'
import { HUMAN_PROFILE_SETTINGS_NAMESPACE } from '../src/human-settings.ts'
import { EXTRA_TOOL_GRANT_POOL_FIELD, EXTRA_TOOL_GRANTS_FIELD } from '../src/member-tool-grants.ts'
import type { AgentTeamRequestId } from '../src/types.ts'
import { drainCleanups, mountTeamMemberHost, provideQuietTokenMeter } from './helpers/team-host-fixture.ts'
import { ScriptedAdapter, textResponse, toolCallResponse } from './helpers/member-harness.ts'
import { MemoryMediaPool } from './helpers/memory-backend.ts'
import { openTestLedger } from './helpers/ledger-harness.ts'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const cleanups: Array<() => Promise<void>> = []
const addCleanup = (fn: () => void | Promise<void>) => { cleanups.push(async () => { await fn() }) }
const reqId = (value: string): AgentTeamRequestId => value as AgentTeamRequestId

afterEach(async () => {
  await drainCleanups(cleanups)
})

function installFakeSettingsService(
  ctx: Awaited<ReturnType<typeof mountTeamMemberHost>>['ctx'],
  initial: {
    profileName?: string | undefined
    extraToolGrants?: string[] | undefined
    extraToolGrantPool?: Record<string, unknown> | undefined
  } = {},
) {
  let revision = 1
  const store: Record<string, unknown> = {
    ...(initial.extraToolGrants === undefined ? {} : { [EXTRA_TOOL_GRANTS_FIELD]: [...initial.extraToolGrants] }),
    ...(initial.extraToolGrantPool === undefined ? {} : { [EXTRA_TOOL_GRANT_POOL_FIELD]: structuredClone(initial.extraToolGrantPool) }),
  }
  const profileRef = {
    name: initial.profileName ?? '',
    home: process.env.DSH_HOME ?? '/tmp/dsh-test',
    dir: '/tmp/dsh-test',
    patchPath: '/tmp/dsh-test/cordis.patch.yml',
    installAnchor: '/tmp/dsh-test',
    cwd: '/tmp/dsh-test',
    startedBundles: [] as string[],
    overlayPaths: [] as string[],
    telemetryDisabledEnv: '1',
  }
  ctx.provide('profileContext', profileRef)
  const syncLiveConfig = () => {
    const config = ctx.agentTeam.config as unknown as Record<string, { get: () => unknown }>
    config[EXTRA_TOOL_GRANTS_FIELD] = { get: () => (Array.isArray(store[EXTRA_TOOL_GRANTS_FIELD]) ? [...(store[EXTRA_TOOL_GRANTS_FIELD] as string[])] : []) }
    config[EXTRA_TOOL_GRANT_POOL_FIELD] = { get: () => store[EXTRA_TOOL_GRANT_POOL_FIELD] }
  }
  syncLiveConfig()

  let failNextMutateWithConflict = false
  const settings = {
    describe: () => [{
      ns: HUMAN_PROFILE_SETTINGS_NAMESPACE,
      revision,
      user: structuredClone(store),
      value: structuredClone(store),
    }],
    mutate: async (ns: string, ops: readonly { op: string; path: readonly string[]; value?: unknown }[], expectedRevision?: number) => {
      if (ns !== HUMAN_PROFILE_SETTINGS_NAMESPACE) throw new Error(`unexpected ns ${ns}`)
      if (failNextMutateWithConflict || (expectedRevision !== undefined && expectedRevision !== revision)) {
        failNextMutateWithConflict = false
        const err = new Error('settings revision conflict') as Error & { code: string; details: { ns: string; expected: number; actual: number } }
        err.code = 'settings/conflict'
        err.details = { ns, expected: expectedRevision ?? 0, actual: revision + 1 }
        revision += 1
        throw err
      }
      for (const op of ops) {
        if (op.op === 'set' && op.path.length === 1) {
          store[op.path[0]!] = structuredClone(op.value)
        }
      }
      revision += 1
      syncLiveConfig()
      return { ns, revision, value: structuredClone(store) }
    },
  }
  ctx.provide('settings', settings as never)
  return {
    store,
    bumpRevision: () => { revision += 1 },
    failNextMutateWithConflict: () => { failNextMutateWithConflict = true },
    setProfileName: (name: string | undefined) => {
      profileRef.name = name ?? ''
    },
    setStore: (next: { extraToolGrants?: string[] | undefined; extraToolGrantPool?: Record<string, unknown> | undefined }) => {
      delete store[EXTRA_TOOL_GRANTS_FIELD]
      delete store[EXTRA_TOOL_GRANT_POOL_FIELD]
      if (next.extraToolGrants !== undefined) store[EXTRA_TOOL_GRANTS_FIELD] = [...next.extraToolGrants]
      if (next.extraToolGrantPool !== undefined) store[EXTRA_TOOL_GRANT_POOL_FIELD] = structuredClone(next.extraToolGrantPool)
      revision += 1
      syncLiveConfig()
    },
  }
}

async function runMemberTurn(
  ctx: Awaited<ReturnType<typeof mountTeamMemberHost>>['ctx'],
  agent: NonNullable<ReturnType<Awaited<ReturnType<typeof mountTeamMemberHost>>['ctx']['agents']['get']>>,
  adapter: ScriptedAdapter,
  label: string,
  calls: readonly [string, Record<string, unknown>][],
) {
  const before = adapter.requests.length
  let callIndex = 0
  for (const [name, args] of calls) {
    adapter.enqueue(toolCallResponse(`call-${label}-${++callIndex}`, name, args))
  }
  adapter.enqueue(textResponse('done'))
  let dispose = () => {}
  const idle = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for idle: ${label}`)), 6000)
    dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent && status === 'idle') {
        clearTimeout(timer)
        resolve()
      }
    })
  })
  try {
    agent.followup(createUserMessage({ content: [{ type: 'text', text: label }], source: { kind: 'user' } }))
    await idle
  } finally {
    dispose()
  }
  return adapter.requests.slice(before)
}

describe('#163 ticket 01: per-member extra tool grants', () => {
  it('reads legacy settings without creating a grant pool or filling an absent field', async () => {
    for (const sample of [
      { label: 'non-empty', extraToolGrants: ['legacy_tool'], expected: ['legacy_tool'] },
      { label: 'explicit-empty', extraToolGrants: [], expected: [] },
      { label: 'unset', extraToolGrants: undefined, expected: [] },
      { label: 'unregistered', extraToolGrants: ['missing_legacy'], expected: ['missing_legacy'] },
    ]) {
      const host = await mountTeamMemberHost({ cleanups, prepare: provideQuietTokenMeter, presetPlugins: [] })
      const fake = installFakeSettingsService(host.ctx, { profileName: 'web', extraToolGrants: sample.extraToolGrants })
      const view = host.ctx.agentTeam.extraToolGrantsForClient({})
      expect(view.configId, sample.label).toBe('')
      expect(view.grants.map(g => g.name), sample.label).toEqual(sample.expected)
      expect(Object.hasOwn(fake.store, EXTRA_TOOL_GRANTS_FIELD)).toBe(sample.extraToolGrants !== undefined)
      expect(fake.store[EXTRA_TOOL_GRANT_POOL_FIELD], sample.label).toBeUndefined()
    }
  })

  it('persists grants on a pre-upgrade Member and restores the original v12 ledger from its backup', async () => {
    const pool = new MemoryMediaPool()
    const v12 = { pool, ledgerOptions: { rulesVersion: 12 }, initialize: true }
    const original = await openTestLedger(v12)
    const { memberId } = await original.human.addMember('alice')
    const before = original.ledger.getMember(memberId)
    await original.close()
    const tables = pool.media.get('agent_team')!.tables
    const backup = structuredClone(tables.get('operations')!)

    const upgraded = await openTestLedger({ pool, initialize: true })
    expect(upgraded.ledger.getMember(memberId)).toEqual(before)
    const scope = { profileName: 'web', configId: 'cfg-1' }
    await upgraded.ledger.updateMember({
      requestId: reqId('assign-after-upgrade'), actor: agentTeamHumanActor(), memberId,
      extraToolGrantScope: scope, extraToolGrantIds: ['grant:1'],
    })
    await upgraded.close()

    const reopened = await openTestLedger({ pool })
    expect(reopened.ledger.getMember(memberId)).toEqual({
      ...before, extraToolGrants: [{ ...scope, grantIds: ['grant:1'] }],
    })
    await reopened.close()
    await expect(openTestLedger(v12)).rejects.toThrow(/implements up to 12/)

    tables.set('operations', backup)
    const restored = await openTestLedger(v12)
    expect(restored.ledger.getMember(memberId)).toEqual(before)
    await restored.close()
  })

  it('defaults new approvals to per-member, converts shared-to-member with 2-phase conflict retry, and never activates stale batch IDs', async () => {
    const host = await mountTeamMemberHost({
      cleanups,
      prepare: provideQuietTokenMeter,
      presetPlugins: [{ id: 'team-tools', name: pathToFileURL(join(import.meta.dirname, 'helpers', 'team-tools-fixture.mjs')).href }],
    })
    const { ctx, workspaceId } = host
    const adapter = new ScriptedAdapter()
    ctx.llm.registerAdapter(['mock'], adapter)
    const fake = installFakeSettingsService(ctx, { profileName: 'web', extraToolGrants: ['legacy_shared'] })

    addCleanup(ctx.tools.register(defineContentToolFixture({
      name: 'legacy_shared', description: 'legacy', parameters: {}, execute: async () => [{ type: 'text', text: 'legacy-ok' }],
    })))
    addCleanup(ctx.tools.register(defineContentToolFixture({
      name: 'new_tool', description: 'new', parameters: {}, execute: async () => [{ type: 'text', text: 'new-ok' }],
    })))

    const alice = await ctx.agentTeam.addMember({
      requestId: reqId('add-a'), workspaceId, handle: 'alice', description: '', presetId: 'team-member', projectRefs: [], model: { provider: 'mock', model: 'mock' },
    })
    const bob = await ctx.agentTeam.addMember({
      requestId: reqId('add-b'), workspaceId, handle: 'bob', description: '', presetId: 'team-member', projectRefs: [], model: { provider: 'mock', model: 'mock' },
    })

    // 1. New approve defaults to per-member (assigned to nobody)
    const before = ctx.agentTeam.extraToolGrantsForClient({})
    const approved = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: before.settingsFence!,
      action: { kind: 'approve', name: 'new_tool' },
    })
    const newEntry = approved.grants.find(g => g.name === 'new_tool')!
    expect(newEntry.source).toBe('pool-member')
    expect(newEntry.assignedMemberIds).toEqual([])
    expect(approved.configId).not.toBe('')
    expect(ctx.agentTeam.resolveMemberExtraToolGrants(alice.status.member).scoped).toEqual([])
    expect(ctx.agentTeam.resolveMemberExtraToolGrants(bob.status.member).scoped).toEqual([])

    // 2. Convert legacy_shared -> per-member retaining [alice, bob], but simulate Phase 2 settings conflict
    fake.failNextMutateWithConflict()
    await expect(ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: approved.settingsFence!,
      action: { kind: 'convert-to-member', name: 'legacy_shared', retainMemberIds: [alice.status.member.memberId, bob.status.member.memberId] },
    })).rejects.toThrow(/conflict/i)

    // Existing legacy_shared is STILL untouched after failed Phase 2, and staged grantId grants nothing
    const afterConflict = ctx.agentTeam.extraToolGrantsForClient({})
    expect(afterConflict.grants.find(g => g.name === 'legacy_shared')?.source).toBe('legacy-shared')

    // 3. Retry with fresh fence and narrowed retainMemberIds: [alice] only -> brand-new grantId, bob gets nothing!
    const converted = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: afterConflict.settingsFence!,
      action: { kind: 'convert-to-member', name: 'legacy_shared', retainMemberIds: [alice.status.member.memberId] },
    })
    const convertedEntry = converted.grants.find(g => g.name === 'legacy_shared')!
    expect(convertedEntry.source).toBe('pool-member')
    expect(convertedEntry.assignedMemberIds).toEqual([alice.status.member.memberId])
    // Removed from legacy array (no dual-write!)
    expect(fake.store[EXTRA_TOOL_GRANTS_FIELD]).toEqual([])
    const aliceNow = ctx.agentTeam.membersForClient({ workspaceId }).find(m => m.member.memberId === alice.status.member.memberId)!.member
    const bobNow = ctx.agentTeam.membersForClient({ workspaceId }).find(m => m.member.memberId === bob.status.member.memberId)!.member
    expect(ctx.agentTeam.resolveMemberExtraToolGrants(aliceNow as never).scoped).toContain('legacy_shared')
    expect(ctx.agentTeam.resolveMemberExtraToolGrants(bobNow as never).scoped).not.toContain('legacy_shared')
  })

  it('isolates profiles, preserves grants across non-grant edits/recycle/workspaces, and never resurrects revoked grants on re-approve or replay', async () => {
    const host = await mountTeamMemberHost({
      cleanups,
      prepare: provideQuietTokenMeter,
      presetPlugins: [{ id: 'team-tools', name: pathToFileURL(join(import.meta.dirname, 'helpers', 'team-tools-fixture.mjs')).href }],
    })
    const { ctx, workspaceId } = host
    const adapter = new ScriptedAdapter()
    ctx.llm.registerAdapter(['mock'], adapter)
    const fake = installFakeSettingsService(ctx, { profileName: 'web' })

    let disposeTool = ctx.tools.register(defineContentToolFixture({
      name: 'ext_alpha', description: 'alpha', parameters: {}, execute: async () => [{ type: 'text', text: 'alpha' }],
    }))
    addCleanup(() => { disposeTool() })

    const approve1 = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: 'ext_alpha' },
    })
    const grantId1 = approve1.mintedGrantId!
    const webPoolSnapshot = structuredClone(fake.store[EXTRA_TOOL_GRANT_POOL_FIELD] as Record<string, unknown>)

    // Atomic create with invalid grantId rejects the whole addMember
    await expect(ctx.agentTeam.addMember({
      requestId: reqId('add-invalid'), workspaceId, handle: 'bad', description: '', presetId: 'team-member',
      projectRefs: [], model: { provider: 'mock', model: 'mock' }, extraToolGrantIds: ['grant:nonexistent'],
    })).rejects.toThrow(/not an active assignable grant/)
    expect(ctx.agentTeam.membersForClient({ workspaceId })).toHaveLength(0)

    // Create Member A with grantId1
    const createAlice = {
      requestId: reqId('add-alice'), workspaceId, handle: 'alice', description: '', presetId: 'team-member',
      projectRefs: [], model: { provider: 'mock', model: 'mock' }, extraToolGrantIds: [grantId1],
    } as const
    const alice = await ctx.agentTeam.addMember(createAlice)
    const memberId = alice.status.member.memberId

    // The settings revision has not moved, but the sharing preview now
    // affects a Member the Human never saw.
    await expect(ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: approve1.settingsFence!,
      action: { kind: 'set-scope', name: 'ext_alpha', scope: 'shared' },
    })).rejects.toThrow(/changed/)

    // Updating description, model, or clearing capabilities does NOT overwrite personal extra grants
    await ctx.agentTeam.updateMember({
      requestId: reqId('edit-desc'), memberId, description: 'updated', capabilities: null,
    })
    expect(ctx.agentTeam.extraToolGrantsForClient({}).grants.find(g => g.name === 'ext_alpha')?.assignedMemberIds).toEqual([memberId])

    // Offline -> registered: false, assignment preserved; Reconnect -> registered: true
    disposeTool()
    expect(ctx.agentTeam.extraToolGrantsForClient({}).grants.find(g => g.name === 'ext_alpha')?.registered).toBe(false)
    disposeTool = ctx.tools.register(defineContentToolFixture({
      name: 'ext_alpha', description: 'alpha', parameters: {}, execute: async () => [{ type: 'text', text: 'alpha' }],
    }))
    expect(ctx.agentTeam.extraToolGrantsForClient({}).grants.find(g => g.name === 'ext_alpha')?.registered).toBe(true)

    // Multi-profile isolation: switch to profile 'web-dev' sharing the same ledger -> zero inherited grants!
    fake.setProfileName('web-dev')
    fake.setStore({})
    expect(ctx.agentTeam.extraToolGrantsForClient({}).members.find(m => m.memberId === memberId)?.personalGrantIds).toEqual([])
    // Clearing in 'web-dev' does NOT erase 'web'!
    await ctx.agentTeam.updateMember({ requestId: reqId('clear-web-dev'), memberId, extraToolGrantIds: [] })
    fake.setProfileName('web')
    fake.setStore({ extraToolGrantPool: webPoolSnapshot })
    expect(ctx.agentTeam.extraToolGrantsForClient({}).members.find(m => m.memberId === memberId)?.personalGrantIds).toEqual([grantId1])

    // Suspend & resume preserve personal grants
    await ctx.agentTeam.suspendMember({ requestId: reqId('suspend-alice'), memberId })
    await ctx.agentTeam.resumeMember({ requestId: reqId('resume-alice'), memberId })
    expect(ctx.agentTeam.extraToolGrantsForClient({}).members.find(m => m.memberId === memberId)?.personalGrantIds).toEqual([grantId1])

    // Explicit updateMember to assign grantId1 with a requestId, then revoke + re-approve -> brand-new grantId2
    await ctx.agentTeam.updateMember({ requestId: reqId('assign-g1'), memberId, extraToolGrantIds: [grantId1] })
    const revoked = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'revoke', name: 'ext_alpha' },
    })
    const reapproved = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: revoked.settingsFence!,
      action: { kind: 'approve', name: 'ext_alpha' },
    })
    expect(reapproved.mintedGrantId).not.toBe(grantId1)
    expect(reapproved.grants.find(g => g.name === 'ext_alpha')?.assignedMemberIds).toEqual([])
    // Replaying old requestId 'assign-g1' does NOT resurrect permission!
    expect((await ctx.agentTeam.addMember(createAlice)).receipt).toEqual(alice.receipt)
    await expect(ctx.agentTeam.addMember({ ...createAlice, extraToolGrantIds: [reapproved.mintedGrantId!] })).rejects.toThrow()
    await ctx.agentTeam.updateMember({ requestId: reqId('assign-g1'), memberId, extraToolGrantIds: [grantId1] })
    expect(ctx.agentTeam.extraToolGrantsForClient({}).grants.find(g => g.name === 'ext_alpha')?.assignedMemberIds).toEqual([])
  })

  it('filters known baselines and protected names at zero active members and blocks reopening baseline via scoped grants', async () => {
    const host = await mountTeamMemberHost({
      cleanups,
      prepare: provideQuietTokenMeter,
      presetPlugins: [{ id: 'team-tools', name: pathToFileURL(join(import.meta.dirname, 'helpers', 'team-tools-fixture.mjs')).href }],
    })
    const { ctx } = host
    installFakeSettingsService(ctx, { profileName: 'web', extraToolGrants: ['bash'] })

    addCleanup(ctx.tools.register(defineContentToolFixture({
      name: 'bash', description: 'shell', parameters: {}, execute: async () => [{ type: 'text', text: 'sh' }],
    })))
    addCleanup(ctx.tools.register(defineContentToolFixture({
      name: 'working_directory', description: 'wd', parameters: {}, execute: async () => [{ type: 'text', text: 'wd' }],
    })))
    addCleanup(ctx.tools.register(defineContentToolFixture({
      name: 'custom_ext', description: 'ext', parameters: {}, execute: async () => [{ type: 'text', text: 'ext' }],
    })))

    // Zero active members: catalog excludes bash and working_directory, includes custom_ext
    const state = ctx.agentTeam.extraToolGrantsForClient({})
    expect(state.catalog).toEqual(['custom_ext'])
    expect(state.grants.find(g => g.name === 'bash')?.isBaseline).toBe(true)
    for (const scope of ['member', 'shared'] as const) {
      await expect(ctx.agentTeam.mutateExtraToolGrants({
        expectedFence: state.settingsFence!,
        action: { kind: 'approve', scope, name: 'not_registered' },
      })).rejects.toThrow(/not registered/)
    }

    // Cannot convert legacy bash to per-member or approve bash in pool
    await expect(ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: state.settingsFence!,
      action: { kind: 'convert-to-member', name: 'bash', retainMemberIds: [] },
    })).rejects.toThrow(/preset baseline/)
    await expect(ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: state.settingsFence!,
      action: { kind: 'approve', name: 'working_directory' },
    })).rejects.toThrow(/protected or part of the Member preset baseline/)

    // Can revoke legacy bash
    const afterRevoke = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: state.settingsFence!,
      action: { kind: 'revoke', name: 'bash' },
    })
    expect(afterRevoke.grants).toEqual([])
  })

  it('enforces A=2, B=0 across 160 inherited and 160 own-scope tools in declarations, adapter requests, and execution', async () => {
    const host = await mountTeamMemberHost({
      cleanups,
      prepare: provideQuietTokenMeter,
      presetPlugins: [
        { id: 'team-tools', name: '@contexera/dsh-agent-team/tools', config: { only: [...AGENT_TEAM_TOOL_NAMES] } },
      ],
    })
    const { ctx, workspaceId } = host
    const adapter = new ScriptedAdapter()
    ctx.llm.registerAdapter(['mock'], adapter)
    installFakeSettingsService(ctx, { profileName: 'web' })

    const names = Array.from({ length: 160 }, (_, i) => `mcp__demo__tool_${String(i).padStart(3, '0')}`)
    const executed: string[] = []
    const defs = names.map(name => defineContentToolFixture({
      name,
      description: `Tool ${name}`,
      parameters: {},
      execute: async () => {
        executed.push(name)
        return [{ type: 'text', text: `ok:${name}` }]
      },
    }))
    const unregInherited = defs.map(def => ctx.tools.register(def))

    // Approve 2 tools as per-member
    const a1 = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: names[0]! },
    })
    const a2 = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: a1.settingsFence!,
      action: { kind: 'approve', name: names[1]! },
    })
    const g0 = a1.mintedGrantId!
    const g1 = a2.mintedGrantId!

    // Member A gets 2, Member B gets 0
    const memberA = await ctx.agentTeam.addMember({
      requestId: reqId('m-a'), workspaceId, handle: 'alice', description: '', presetId: 'team-member',
      projectRefs: [], model: { provider: 'mock', model: 'mock' }, extraToolGrantIds: [g0, g1],
    })
    const memberB = await ctx.agentTeam.addMember({
      requestId: reqId('m-b'), workspaceId, handle: 'bob', description: '', presetId: 'team-member',
      projectRefs: [], model: { provider: 'mock', model: 'mock' },
    })
    const agentA = ctx.agents.get(memberA.status.member.sessionId)!
    const agentB = ctx.agents.get(memberB.status.member.sessionId)!

    // Inherited: A sees 2 & executes tool_000, denied tool_002; B sees 0 & denied tool_000
    const reqsA = await runMemberTurn(ctx, agentA, adapter, 'a-inherited', [[names[0]!, {}], [names[2]!, {}]])
    expect(reqsA[0]!.tools?.filter(t => t.name.startsWith('mcp__')).map(t => t.name).sort()).toEqual([names[0], names[1]])
    expect(agentA.session.requestHeader()?.tools?.filter(t => t.name.startsWith('mcp__')).length).toBe(2)
    expect(executed).toEqual([names[0]])

    const reqsB = await runMemberTurn(ctx, agentB, adapter, 'b-inherited', [[names[0]!, {}]])
    expect(reqsB[0]!.tools?.filter(t => t.name.startsWith('mcp__'))).toEqual([])
    expect(agentB.session.requestHeader()?.tools?.filter(t => t.name.startsWith('mcp__')).length).toBe(0)
    expect(executed).toEqual([names[0]])

    // Switch to 160 own-scope registrations directly on agentA and agentB
    for (const dispose of unregInherited) dispose()
    const ownA = defs.map(def => agentA.ctx.tools.register(def))
    const ownB = defs.map(def => agentB.ctx.tools.register(def))
    addCleanup(() => { for (const d of [...ownA, ...ownB]) d() })

    // Independent discovery still sees all 160 own-scope tools!
    expect(ctx.agentTeam.toolCatalogForClient({}).names.filter(n => n.startsWith('mcp__'))).toHaveLength(160)

    // Own-scope: A sees ONLY 2 & executes tool_001, denied tool_003; B sees 0 & denied tool_001
    const reqsAOwn = await runMemberTurn(ctx, agentA, adapter, 'a-own', [[names[1]!, {}], [names[3]!, {}]])
    expect(reqsAOwn[0]!.tools?.filter(t => t.name.startsWith('mcp__')).map(t => t.name).sort()).toEqual([names[0], names[1]])
    expect(agentA.session.requestHeader()?.tools?.filter(t => t.name.startsWith('mcp__')).length).toBe(2)
    expect(executed).toEqual([names[0], names[1]])

    const reqsBOwn = await runMemberTurn(ctx, agentB, adapter, 'b-own', [[names[1]!, {}]])
    expect(reqsBOwn[0]!.tools?.filter(t => t.name.startsWith('mcp__'))).toEqual([])
    expect(agentB.session.requestHeader()?.tools?.filter(t => t.name.startsWith('mcp__')).length).toBe(0)
    expect(executed).toEqual([names[0], names[1]])

    // Cross-agent step admission & direct call without step admission are denied
    const stepA = ToolStep.capture(ctx.tools, agentA)
    const crossAgent = await executeModelToolFixture(ctx, {
      signal: new AbortController().signal, agent: agentB, toolStep: stepA, name: names[0]!, arguments: {}, callId: ToolCallId('cross-1'),
    })
    expect(crossAgent.isError).toBe(true)
    const noStep = await executeToolFixture(ctx, {
      signal: new AbortController().signal, agent: agentA, name: names[0]!, arguments: {}, callId: ToolCallId('nostep-1'),
    })
    expect(noStep.isError).toBe(true)
    expect(executed).toEqual([names[0], names[1]])
  })

  it('tightens cleanly to no-grants baseline on corrupt extraToolGrantPool and rejects revoked grantId on concurrent write without fence', async () => {
    const host = await mountTeamMemberHost({
      cleanups,
      prepare: provideQuietTokenMeter,
      presetPlugins: [
        { id: 'team-tools', name: '@contexera/dsh-agent-team/tools', config: { only: [...AGENT_TEAM_TOOL_NAMES] } },
      ],
    })
    const { ctx, workspaceId } = host
    const adapter = new ScriptedAdapter()
    ctx.llm.registerAdapter(['mock'], adapter)
    const unregTool = ctx.tools.register(defineContentToolFixture({
      name: 'mcp__demo__read',
      description: 'Demo read tool',
      parameters: {},
      execute: async () => [{ type: 'text', text: 'ok' }],
    }))
    addCleanup(unregTool)
    const settings = installFakeSettingsService(ctx, { profileName: 'web-dev' })

    // Approve one tool and assign it to Alice.
    const approved = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: 'mcp__demo__read', scope: 'member' },
    })
    const grantId = approved.mintedGrantId!
    const alice = await ctx.agentTeam.addMember({
      requestId: reqId('corrupt-alice'), workspaceId, handle: 'alice', description: '', presetId: 'team-member',
      projectRefs: [], model: { provider: 'mock', model: 'mock' }, extraToolGrantIds: [grantId],
    })
    const bob = await ctx.agentTeam.addMember({
      requestId: reqId('corrupt-bob'), workspaceId, handle: 'bob', description: '', presetId: 'team-member',
      projectRefs: [], model: { provider: 'mock', model: 'mock' },
    })

    // Corrupt extraToolGrantPool in settings -> Alice's next turn must tighten to no-grants baseline instead of failing turn.
    settings.setStore({ extraToolGrantPool: { version: 999, grants: 'broken' } as never })
    const agentA = ctx.agents.get(alice.status.member.sessionId)!
    const reqs = await runMemberTurn(ctx, agentA, adapter, 'corrupt-pool-turn', [])
    expect(reqs).toHaveLength(1)
    expect(reqs[0]!.tools?.some(tool => tool.name === 'mcp__demo__read')).toBe(false)

    // Restore valid pool, pause revoke settings write, and concurrently assign grantId to Bob WITHOUT extraToolSettingsFence.
    settings.setStore({
      extraToolGrantPool: {
        version: 1,
        configId: approved.configId,
        nextRevision: 1,
        grants: [{ grantId, name: 'mcp__demo__read', scope: 'member', approvedRevision: 1 }],
        history: { mcp__demo__read: { lastApprovedRevision: 1, lastGrantId: grantId } },
        services: [],
      },
    })
    let releaseRevoke!: () => void
    const revokePaused = new Promise<void>(resolve => { releaseRevoke = resolve })
    const rawSettings = ctx.get('settings') as { mutate: (...args: unknown[]) => Promise<unknown> }
    const origMutate = rawSettings.mutate.bind(rawSettings)
    let enteredRevoke!: () => void
    const revokeEntered = new Promise<void>(resolve => { enteredRevoke = resolve })
    rawSettings.mutate = async (...args: unknown[]) => {
      enteredRevoke()
      await revokePaused
      return origMutate(...args)
    }
    const revokePromise = ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'revoke', name: 'mcp__demo__read' },
    })
    await revokeEntered
    // Bob's updateMember omits extraToolSettingsFence; resolveGrantWrite runs before queue, so commit-time recheck must reject!
    const bobUpdatePromise = ctx.agentTeam.updateMember({
      requestId: reqId('bob-racy-assign'),
      memberId: bob.status.member.memberId,
      extraToolGrantIds: [grantId],
    })
    releaseRevoke()
    await revokePromise
    await expect(bobUpdatePromise).rejects.toThrow(/not an active assignable grant/i)
  })
})
