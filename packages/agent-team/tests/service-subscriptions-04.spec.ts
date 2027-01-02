import { afterEach, describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { HUMAN_PROFILE_SETTINGS_NAMESPACE } from '../src/human-settings.ts'
import { EXTRA_TOOL_GRANT_POOL_FIELD, EXTRA_TOOL_GRANTS_FIELD } from '../src/member-tool-grants.ts'
import { publicToolName } from '../src/native-mcp-loader.ts'
import type { AgentTeamRequestId } from '../src/types.ts'
import { realHarness, ScriptedAdapter } from './helpers/member-harness.ts'
import { drainCleanups } from './helpers/team-host-fixture.ts'

const cleanups: Array<() => Promise<void>> = []
const addCleanup = (fn: () => void | Promise<void>) => { cleanups.push(async () => { await fn() }) }
const reqId = (value: string): AgentTeamRequestId => value as AgentTeamRequestId

afterEach(async () => {
  await drainCleanups(cleanups)
})

function installFakeSettings(
  ctx: Context,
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
    name: initial.profileName ?? 'web-dev',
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

  let beforeWrite: (() => Promise<void>) | undefined
  const settings = {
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
      await beforeWrite?.()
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
    beforeWrite: (fn?: () => Promise<void>) => { beforeWrite = fn },
    setProfileName: (name: string | undefined) => { profileRef.name = name ?? '' },
  }
}

function provideModelCatalog(ctx: Context): void {
  ctx.provide('modelController', {
    catalog: async () => ({
      default: { provider: 'mock', model: 'mock' },
      routableProviders: ['mock'],
      groups: [{ id: 'mock', name: 'Mock', models: [{ id: 'mock', name: 'mock' }] }],
      failures: [],
    }),
  })
}

async function openManager(ctx: Context): Promise<Agent> {
  const opened = await ctx.agentTeam.openManagerSession({})
  if (opened.status !== 'ready') throw new Error(`expected ready manager session, got ${opened.status}`)
  const agent = ctx.agents.get(opened.sessionId)
  if (agent === undefined) throw new Error('expected manager Agent to be registered')
  return agent
}

function installFakeMcpManager(ctx: Context, servers: Record<string, string[]>) {
  const state = new Map<string, string[]>(Object.entries(servers).map(([k, v]) => [k, [...v]]))
  const manager = {
    list: () => [...state.keys()].map(name => ({ name, configured: true, status: { state: 'ready' } })),
    probe: async (name: string) => ({
      ok: state.has(name),
      toolNames: [...(state.get(name) ?? [])],
      truncated: false,
    }),
  }
  ctx.provide('mcpManager', manager as never)
  return {
    setTools: (name: string, rawNames: string[]) => { state.set(name, [...rawNames]) },
  }
}

function makeDummyTool(name: string, description: string) {
  return defineTool({
    name,
    description,
    parameters: {},
    output: { schema: { type: 'object', additionalProperties: false, properties: {} }, render: () => [{ type: 'text', text: name }] },
    execute: async () => ({}),
  })
}

describe('Ticket 04 — Verified MCP service subscriptions, re-approvals, exclusions, and retirement', () => {
  it('reproduces the 20/20 -> 21/20 -> 20/19 -> 20/19 -> 21/19 lifecycle, individual re-grant, and second revoke skip', async () => {
    const { ctx, workspaceId } = await realHarness(new ScriptedAdapter())
    const settings = installFakeSettings(ctx)
    provideModelCatalog(ctx)

    const initialRawNames = Array.from({ length: 20 }, (_, i) => `tool_${String(i + 1).padStart(2, '0')}`)
    const mcp = installFakeMcpManager(ctx, { github: initialRawNames })
    const disposers = new Map<string, () => void>()
    const registerRaw = (rawName: string) => {
      const pub = publicToolName('github', rawName)
      const disposeTool = ctx.tools.register(makeDummyTool(pub, `GitHub ${rawName}`))
      disposers.set(rawName, disposeTool)
      return pub
    }
    for (const raw of initialRawNames) registerRaw(raw)

    // Probe github and approve all 20 initial tools
    await ctx.agentTeam.probeMcpServer({ serverName: 'github' })
    let serviceId = ''
    for (const raw of initialRawNames) {
      const pub = publicToolName('github', raw)
      const snap = ctx.agentTeam.extraToolGrantsForClient({})
      const res = await ctx.agentTeam.mutateExtraToolGrants({
        expectedFence: snap.settingsFence!,
        action: { kind: 'approve', name: pub, scope: 'member', mcp: { serverName: 'github', rawName: raw } },
      })
      serviceId = res.serviceId!
    }

    const manager = await openManager(ctx)
    // Preview subscribing Xiaozhou -> warns about future write operations
    const subPreview = ctx.agentTeam.managerOverviewForAgent(manager, {
      extraTools: { previewSubscription: { serviceId, action: 'subscribe' } },
    })
    expect(subPreview.extraTools?.subscriptionPreview?.futureFollowAfterChange).toBe(true)
    expect(subPreview.extraTools?.subscriptionPreview?.confirmationWarning).toMatch(/write operations/i)

    // Create Xiaozhou with service subscription (20 tools)
    const xiaozhou = await ctx.agentTeam.managerCreateMemberForAgent(manager, {
      requestId: reqId('create-xiaozhou'),
      workspaceId,
      handle: 'xiaozhou',
      description: 'Follows GitHub service',
      model: { provider: 'mock', model: 'mock' },
      extraTools: { mode: 'subscribe', serviceId, previewVersion: subPreview.extraTools!.previewVersion! },
    })
    expect(xiaozhou.extraTools?.effectiveToolNames).toHaveLength(20)
    expect(xiaozhou.extraTools?.subscriptionCount).toBe(1)

    // Create Alin with fixed list of all 20 current grants
    const fixedPreview = ctx.agentTeam.managerOverviewForAgent(manager, {
      extraTools: { service: serviceId, filter: 'assignable', limit: 50 },
    })
    expect(fixedPreview.extraTools?.matchedSelectionRef).toBeDefined()
    const alin = await ctx.agentTeam.managerCreateMemberForAgent(manager, {
      requestId: reqId('create-alin'),
      workspaceId,
      handle: 'alin',
      description: 'Fixed 20 GitHub tools',
      model: { provider: 'mock', model: 'mock' },
      extraTools: {
        mode: 'replace',
        previewRef: fixedPreview.extraTools!.matchedSelectionRef!,
        previewVersion: fixedPreview.extraTools!.previewVersion!,
      },
    })
    expect(alin.extraTools?.effectiveToolNames).toHaveLength(20)

    const countEffective = (memberId: typeof xiaozhou.memberRef) =>
      ctx.agentTeam.resolveMemberExtraToolGrants(ctx.agentTeam.members(workspaceId).find(row => row.member.memberId === memberId)!.member).scoped.length

    expect(countEffective(xiaozhou.memberRef)).toBe(20)
    expect(countEffective(alin.memberRef)).toBe(20)

    // Register & probe item 21 (write tool) WITHOUT approving -> still 20 / 20
    const raw21 = 'create_issue_21'
    const pub21 = registerRaw(raw21)
    mcp.setTools('github', [...initialRawNames, raw21])
    const probed21 = await ctx.agentTeam.probeMcpServer({ serverName: 'github' })
    // Human sees subscriber impact preview (Xiaozhou will immediately receive item 21 on first approval)
    const tool21View = probed21.server.tools.find(t => t.rawName === raw21)
    expect(tool21View?.subscriberMemberIds).toEqual([xiaozhou.memberRef])
    expect(countEffective(xiaozhou.memberRef)).toBe(20)
    expect(countEffective(alin.memberRef)).toBe(20)

    // Pause the settings write after validation. A concurrent subscription could
    // otherwise receive a tool that neither preview showed the Human.
    const started = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    settings.beforeWrite(async () => { started.resolve(); await resume.promise })
    const approval = ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: probed21.grants.settingsFence!,
      action: { kind: 'approve', name: pub21, scope: 'member', mcp: { serverName: 'github', rawName: raw21 } },
    })
    await started.promise
    const subscribe = ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('stale-while-approving'), memberRef: alin.memberRef,
      extraTools: { mode: 'subscribe', serviceId, previewVersion: probed21.grants.settingsFence! },
    }).then(() => 'committed', (error: unknown) => String(error))
    await new Promise<void>(resolve => setImmediate(resolve))
    settings.beforeWrite()
    resume.resolve()
    await approval
    expect(await subscribe).toMatch(/stale/)
    expect(countEffective(xiaozhou.memberRef)).toBe(21)
    expect(countEffective(alin.memberRef)).toBe(20)

    // Offline / reconnect does NOT change authorization counts
    disposers.get('tool_02')!()
    expect(countEffective(xiaozhou.memberRef)).toBe(21)
    expect(countEffective(alin.memberRef)).toBe(20)
    registerRaw('tool_02')
    expect(countEffective(xiaozhou.memberRef)).toBe(21)
    expect(countEffective(alin.memberRef)).toBe(20)

    // Revoke item 1 -> 20 / 19
    const pub1 = publicToolName('github', 'tool_01')
    const afterRevoke1 = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'revoke', name: pub1 },
    })
    expect(countEffective(xiaozhou.memberRef)).toBe(20)
    expect(countEffective(alin.memberRef)).toBe(19)
    // Probe view flags item 1 as re-approval (0 auto subscribers!)
    const reapproveView = afterRevoke1.mcpServers?.find(s => s.serverName === 'github')?.tools.find(t => t.rawName === 'tool_01')
    expect(reapproveView?.previouslyRevokedOrApproved).toBe(true)
    expect(reapproveView?.subscriberMemberIds).toBeUndefined()

    // Re-approve item 1 -> STILL 20 / 19! Xiaozhou's old subscription skips it
    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: afterRevoke1.settingsFence!,
      action: { kind: 'approve', name: pub1, scope: 'member', mcp: { serverName: 'github', rawName: 'tool_01' } },
    })
    expect(countEffective(xiaozhou.memberRef)).toBe(20)
    expect(countEffective(alin.memberRef)).toBe(19)

    // Diagnosis reports pending-reapproval with both paths
    const diag = ctx.agentTeam.managerOverviewForAgent(manager, {
      memberRef: xiaozhou.memberRef,
      extraTools: { diagnoseTool: pub1 },
    })
    expect(diag.member?.extraToolsSummary?.pendingReapprovalCount).toBe(1)
    expect(diag.extraTools?.diagnosis?.status).toBe('pending-reapproval')

    // Also revoke & re-approve item 2 to test Path B (individual re-grant restores ONLY item 2, not item 1)
    const pub2 = publicToolName('github', 'tool_02')
    const afterRevoke2 = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'revoke', name: pub2 },
    })
    const afterReapprove2 = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: afterRevoke2.settingsFence!,
      action: { kind: 'approve', name: pub2, scope: 'member', mcp: { serverName: 'github', rawName: 'tool_02' } },
    })
    expect(countEffective(xiaozhou.memberRef)).toBe(19) // both item 1 and item 2 skipped
    const grant2v2 = afterReapprove2.mintedGrantId!
    const preAdd = ctx.agentTeam.managerOverviewForAgent(manager, { memberRef: xiaozhou.memberRef, extraTools: { filter: 'pending-reapproval' } })
    expect(preAdd.extraTools?.items.map(i => i.name).sort()).toEqual([pub1, pub2].sort())
    await ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('individual-regrant-2'),
      memberRef: xiaozhou.memberRef,
      extraTools: { mode: 'add', grantRefs: [grant2v2], previewVersion: preAdd.extraTools!.previewVersion! },
    })
    // Item 2 restored individually; item 1 STILL skipped!
    expect(countEffective(xiaozhou.memberRef)).toBe(20)
    expect(ctx.agentTeam.resolveMemberExtraToolGrants(ctx.agentTeam.members(workspaceId).find(row => row.member.memberId === xiaozhou.memberRef)!.member).scoped).toContain(pub2)
    expect(ctx.agentTeam.resolveMemberExtraToolGrants(ctx.agentTeam.members(workspaceId).find(row => row.member.memberId === xiaozhou.memberRef)!.member).scoped).not.toContain(pub1)

    // Path A: Xiaozhou re-confirms subscription -> 21 / 18 (Alin lost tool_01 & tool_02; let's check Xiaozhou = 21!)
    const reconfirmPreview = ctx.agentTeam.managerOverviewForAgent(manager, {
      memberRef: xiaozhou.memberRef,
      extraTools: { previewSubscription: { serviceId, action: 'reconfirm' } },
    })
    expect(reconfirmPreview.extraTools?.subscriptionPreview?.addedTools).toEqual([pub1])
    await ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('reconfirm-xiaozhou'),
      memberRef: xiaozhou.memberRef,
      extraTools: { mode: 'reconfirm-subscription', serviceId, previewVersion: reconfirmPreview.extraTools!.previewVersion! },
    })
    expect(countEffective(xiaozhou.memberRef)).toBe(21)

    // Second revoke + re-approve of item 1 -> skipped AGAIN!
    const revoke1Again = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'revoke', name: pub1 },
    })
    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: revoke1Again.settingsFence!,
      action: { kind: 'approve', name: pub1, scope: 'member', mcp: { serverName: 'github', rawName: 'tool_01' } },
    })
    expect(countEffective(xiaozhou.memberRef)).toBe(20)

    // Replay of earlier reconfirm requestId MUST NOT resurrect the newly revoked item 1!
    const replayed = await ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('reconfirm-xiaozhou'),
      memberRef: xiaozhou.memberRef,
      extraTools: { mode: 'reconfirm-subscription', serviceId, previewVersion: reconfirmPreview.extraTools!.previewVersion! },
    })
    expect(replayed.outcome).toBe('committed')
    expect(countEffective(xiaozhou.memberRef)).toBe(20)
    // Collision on same requestId with different params is rejected
    await expect(ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('reconfirm-xiaozhou'),
      memberRef: xiaozhou.memberRef,
      extraTools: { mode: 'unsubscribe-remove', serviceId, previewVersion: reconfirmPreview.extraTools!.previewVersion! },
    })).rejects.toThrow(/request id.*reused/i)
  }, 30_000)

  it('rejects stale previewVersion, old Manager, shared exclusions, and distinguishes stop-keep-current (with offline) vs remove-group', async () => {
    const { ctx, workspaceId } = await realHarness(new ScriptedAdapter())
    installFakeSettings(ctx)
    provideModelCatalog(ctx)

    installFakeMcpManager(ctx, { github: ['read_issue', 'delete_repo', 'offline_tool', 'shared_tool'] })
    const regRead = ctx.tools.register(makeDummyTool(publicToolName('github', 'read_issue'), 'read'))
    const regDel = ctx.tools.register(makeDummyTool(publicToolName('github', 'delete_repo'), 'delete'))
    const regOff = ctx.tools.register(makeDummyTool(publicToolName('github', 'offline_tool'), 'off'))
    const regShared = ctx.tools.register(makeDummyTool(publicToolName('github', 'shared_tool'), 'shared'))
    addCleanup(() => { regRead(); regDel(); regShared() })

    await ctx.agentTeam.probeMcpServer({ serverName: 'github' })
    let serviceId = ''
    for (const raw of ['read_issue', 'delete_repo', 'offline_tool']) {
      const res = await ctx.agentTeam.mutateExtraToolGrants({
        expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
        action: { kind: 'approve', name: publicToolName('github', raw), scope: 'member', mcp: { serverName: 'github', rawName: raw } },
      })
      serviceId = res.serviceId!
    }
    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: publicToolName('github', 'shared_tool'), scope: 'shared', mcp: { serverName: 'github', rawName: 'shared_tool' } },
    })

    const manager = await openManager(ctx)
    const preSub = ctx.agentTeam.managerOverviewForAgent(manager, { extraTools: { previewSubscription: { serviceId, action: 'subscribe' } } })
    const member = await ctx.agentTeam.managerCreateMemberForAgent(manager, {
      requestId: reqId('m-sub'),
      workspaceId,
      handle: 'dev',
      description: 'Developer',
      model: { provider: 'mock', model: 'mock' },
      extraTools: { mode: 'subscribe', serviceId, previewVersion: preSub.extraTools!.previewVersion! },
    })

    // Take offline_tool offline before converting!
    regOff()

    // 1. Excluding a shared tool reports sharedBlockers and refuses write
    const sharedExclPreview = ctx.agentTeam.managerOverviewForAgent(manager, {
      memberRef: member.memberRef,
      extraTools: {
        previewSubscription: {
          serviceId,
          action: 'stop-keep-current',
          excludeToolNames: [publicToolName('github', 'shared_tool')],
        },
      },
    })
    expect(sharedExclPreview.extraTools?.subscriptionPreview?.sharedBlockers).toEqual([publicToolName('github', 'shared_tool')])
    expect(sharedExclPreview.extraTools?.subscriptionPreview?.previewRef).toBeUndefined()
    await expect(ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('excl-shared-fail'),
      memberRef: member.memberRef,
      extraTools: {
        mode: 'unsubscribe-keep-current',
        serviceId,
        excludeToolNames: [publicToolName('github', 'shared_tool')],
        previewVersion: sharedExclPreview.extraTools!.previewVersion!,
      },
    })).rejects.toThrow(/shared/i)

    // 2. Excluding delete_repo from subscription: preview shows kept (incl. offline!) & removed, futureFollow=false
    const exclPreview = ctx.agentTeam.managerOverviewForAgent(manager, {
      memberRef: member.memberRef,
      extraTools: {
        previewSubscription: {
          serviceId,
          action: 'stop-keep-current',
          excludeToolNames: [publicToolName('github', 'delete_repo')],
        },
      },
    })
    expect(exclPreview.extraTools?.subscriptionPreview?.keptCount).toBe(2)
    expect(exclPreview.extraTools?.subscriptionPreview?.offlineKeptCount).toBe(1)
    expect(exclPreview.extraTools?.subscriptionPreview?.removedTools).toEqual([publicToolName('github', 'delete_repo')])
    expect(exclPreview.extraTools?.subscriptionPreview?.futureFollowAfterChange).toBe(false)

    expect(() => ctx.agentTeam.managerOverviewForAgent(manager, {
      memberRef: member.memberRef,
      extraTools: { previewSubscription: { serviceId, action: 'stop-keep-current', excludeToolNames: ['unknown'] } },
    })).toThrow(/current service/)
    for (const name of ['unknown', publicToolName('github', 'read_issue')]) {
      await expect(ctx.agentTeam.managerUpdateMemberForAgent(manager, {
        requestId: reqId('excl-mismatch-' + name),
        memberRef: member.memberRef,
        extraTools: {
          mode: 'unsubscribe-keep-current', serviceId,
          previewRef: exclPreview.extraTools!.subscriptionPreview!.previewRef!,
          excludeToolNames: [name],
          previewVersion: exclPreview.extraTools!.previewVersion!,
        },
      })).rejects.toThrow(/current service|match.*preview/)
    }
    await ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('excl-commit'),
      memberRef: member.memberRef,
      extraTools: {
        mode: 'unsubscribe-keep-current',
        serviceId,
        previewRef: exclPreview.extraTools!.subscriptionPreview!.previewRef!,
        excludeToolNames: [publicToolName('github', 'delete_repo')],
        previewVersion: exclPreview.extraTools!.previewVersion!,
      },
    })
    // Verify offline_tool was preserved, delete_repo removed, shared_tool still present, subscription removed
    const afterExcl = ctx.agentTeam.resolveMemberExtraToolGrants(ctx.agentTeam.members(workspaceId).find(row => row.member.memberId === member.memberRef)!.member).scoped
    expect(afterExcl).toContain(publicToolName('github', 'read_issue'))
    expect(afterExcl).toContain(publicToolName('github', 'offline_tool'))
    expect(afterExcl).not.toContain(publicToolName('github', 'delete_repo'))
    expect(afterExcl).toContain(publicToolName('github', 'shared_tool'))

    // Reusing stale previewVersion fails
    await expect(ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('stale-after-excl'),
      memberRef: member.memberRef,
      extraTools: { mode: 'subscribe', serviceId, previewVersion: exclPreview.extraTools!.previewVersion! },
    })).rejects.toThrow(/stale/i)

    // Re-subscribe then test unsubscribe-remove (removes entire service group, keeps shared)
    const fresh = ctx.agentTeam.managerOverviewForAgent(manager, { memberRef: member.memberRef, extraTools: {} })
    await ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('resub-for-remove'),
      memberRef: member.memberRef,
      extraTools: { mode: 'subscribe', serviceId, previewVersion: fresh.extraTools!.previewVersion! },
    })
    const beforeRemove = ctx.agentTeam.managerOverviewForAgent(manager, {
      memberRef: member.memberRef,
      extraTools: { previewSubscription: { serviceId, action: 'remove-group' } },
    })
    expect(beforeRemove.extraTools?.subscriptionPreview?.removedCount).toBe(3)
    await ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('remove-group-ok'),
      memberRef: member.memberRef,
      extraTools: { mode: 'unsubscribe-remove', serviceId, previewVersion: beforeRemove.extraTools!.previewVersion! },
    })
    const afterRemove = ctx.agentTeam.resolveMemberExtraToolGrants(ctx.agentTeam.members(workspaceId).find(row => row.member.memberId === member.memberRef)!.member).scoped
    expect(afterRemove).toEqual([publicToolName('github', 'shared_tool')])

    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'retire-service', serviceId },
    })
    const retired = ctx.agentTeam.managerOverviewForAgent(manager, {
      memberRef: member.memberRef, extraTools: { filter: 'assignable' },
    }).extraTools!
    expect(retired.items).toHaveLength(0)
    expect(retired.matchedSelectionRef).toBeUndefined()
    expect(retired.services?.find(service => service.serviceId === serviceId)?.approvedAssignableCount).toBe(0)

    // Old Manager rejected after replacement
    const replaced = await ctx.agentTeam.newManagerSession({ expectedSessionId: manager.id })
    expect(replaced.status).toBe('ready')
    await expect(ctx.agentTeam.managerUpdateMemberForAgent(manager, {
      requestId: reqId('old-manager-sub'),
      memberRef: member.memberRef,
      extraTools: { mode: 'subscribe', serviceId, previewVersion: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence! },
    })).rejects.toThrow(/live Team manager/i)
  }, 30_000)

  it('never treats legacy #82 revoke+reapprove, shared conversion, confirm-attribution, or retired/rebuilt service as first approval', async () => {
    const { ctx, workspaceId } = await realHarness(new ScriptedAdapter())

    const pubLegacy = publicToolName('gh', 'legacy_tool')
    const pubShared = publicToolName('gh', 'shared_conv')
    const pubUnattr = publicToolName('gh', 'unattr_tool')
    const pubBase = publicToolName('gh', 'base_tool')
    const pubRebuilt = publicToolName('gh', 'rebuilt_tool')

    const settings = installFakeSettings(ctx, { extraToolGrants: [pubLegacy] })
    provideModelCatalog(ctx)
    installFakeMcpManager(ctx, { gh: ['legacy_tool', 'shared_conv', 'unattr_tool', 'base_tool', 'rebuilt_tool'] })
    for (const pub of [pubLegacy, pubShared, pubUnattr, pubBase, pubRebuilt]) {
      addCleanup(ctx.tools.register(makeDummyTool(pub, pub)))
    }

    await ctx.agentTeam.probeMcpServer({ serverName: 'gh' })
    const approvedBase = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: pubBase, scope: 'member', mcp: { serverName: 'gh', rawName: 'base_tool' } },
    })
    const serviceId1 = approvedBase.serviceId!

    // Approve shared_conv as pool-shared, and unattr_tool without MCP attribution
    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: pubShared, scope: 'shared', mcp: { serverName: 'gh', rawName: 'shared_conv' } },
    })
    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: pubUnattr, scope: 'member' },
    })

    // Create subscriber Member
    const subMember = await ctx.agentTeam.addMember({
      requestId: reqId('sub-member'),
      workspaceId,
      handle: 'subber',
      description: 'Subscriber',
      presetId: 'team-member',
      model: { provider: 'mock', model: 'mock' },
      projectRefs: [],
      extraToolSettingsFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      extraToolServiceSubscriptions: [{ serviceId: serviceId1, confirmedRevision: ctx.agentTeam.extraToolGrantsForClient({}).poolRevision! }],
    })
    const effectiveOf = () =>
      ctx.agentTeam.resolveMemberExtraToolGrants(ctx.agentTeam.members(workspaceId).find(row => row.member.memberId === subMember.status.member.memberId)!.member).scoped

    // 1. Legacy #82 revoke -> re-approve with MCP attribution MUST NOT auto-follow!
    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'revoke', name: pubLegacy },
    })
    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: pubLegacy, scope: 'member', mcp: { serverName: 'gh', rawName: 'legacy_tool' } },
    })
    expect(effectiveOf()).not.toContain(pubLegacy)

    // 2. Shared conversion (convert-to-member with retainMemberIds: []) MUST NOT auto-follow!
    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'convert-to-member', name: pubShared, retainMemberIds: [] },
    })
    expect(effectiveOf()).not.toContain(pubShared)

    // 3. Post-hoc confirm-attribution MUST NOT auto-follow!
    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'confirm-attribution', name: pubUnattr, serverName: 'gh', rawName: 'unattr_tool' },
    })
    expect(effectiveOf()).not.toContain(pubUnattr)

    // 4. Different profile MUST NOT inherit subscription!
    settings.setProfileName('other-profile')
    expect(effectiveOf()).toEqual([])
    settings.setProfileName('web-dev')
    expect(effectiveOf()).toEqual([pubBase])

    // 5. Explicit retire-service + rebuilt same-name server mints new serviceId2; old subscription gets 0 tools & does NOT inherit!
    await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'retire-service', serviceId: serviceId1 },
    })
    expect(effectiveOf()).toEqual([])
    await expect(ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: pubRebuilt, scope: 'member', mcp: { serverName: 'gh', rawName: 'rebuilt_tool' } },
    })).rejects.toThrow(/probed/)
    await ctx.agentTeam.probeMcpServer({ serverName: 'gh' })
    await expect(ctx.agentTeam.updateMember({
      requestId: reqId('retired-direct'), memberId: subMember.status.member.memberId,
      extraToolGrantIds: [approvedBase.mintedGrantId!],
      extraToolSettingsFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
    })).rejects.toThrow(/assignable|retired/)
    const rebuiltRes = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: pubRebuilt, scope: 'member', mcp: { serverName: 'gh', rawName: 'rebuilt_tool' } },
    })
    expect(rebuiltRes.serviceId).toBeDefined()
    expect(rebuiltRes.serviceId).not.toBe(serviceId1)
    expect(effectiveOf()).not.toContain(pubRebuilt)
  }, 30_000)

  it('rejects mode-incompatible extraTools fields such as excludeToolNames on subscribe/replace/clear', async () => {
    const { ctx, workspaceId } = await realHarness(new ScriptedAdapter())
    installFakeSettings(ctx)
    provideModelCatalog(ctx)
    const pubDelete = publicToolName('gh', 'delete_repo')
    addCleanup(ctx.tools.register(makeDummyTool(pubDelete, 'Delete repository')))
    installFakeMcpManager(ctx, { gh: ['delete_repo'] })
    await ctx.agentTeam.probeMcpServer({ serverName: 'gh' })
    const approved = await ctx.agentTeam.mutateExtraToolGrants({
      expectedFence: ctx.agentTeam.extraToolGrantsForClient({}).settingsFence!,
      action: { kind: 'approve', name: pubDelete, scope: 'member', mcp: { serverName: 'gh', rawName: 'delete_repo' } },
    })
    const serviceId = approved.serviceId!
    const member = await ctx.agentTeam.addMember({
      requestId: reqId('conflict-member'), workspaceId, handle: 'alice', description: 'Dev',
      presetId: 'team-member', projectRefs: [], model: { provider: 'mock', model: 'mock' },
    })
    const opened = await ctx.agentTeam.openManagerSession({ workspaceId })
    if (opened.status !== 'ready') throw new Error('expected ready manager session')
    const managerAgent = ctx.agents.get(opened.sessionId)!
    const overview = ctx.agentTeam.managerOverviewForAgent(managerAgent, { extraTools: { filter: 'assignable' } })
    const previewVersion = overview.extraTools!.previewVersion!

    // previewSubscription rejects excludeToolNames for non-stop-keep-current actions
    expect(() => ctx.agentTeam.managerOverviewForAgent(managerAgent, {
      extraTools: {
        previewSubscription: {
          serviceId,
          action: 'subscribe',
          excludeToolNames: [publicToolName('gh', 'delete_repo')],
        },
      },
    })).toThrow(/excludeToolNames/i)

    // subscribe / replace / clear reject mode-incompatible fields instead of silently granting excluded tools
    await expect(ctx.agentTeam.managerUpdateMemberForAgent(managerAgent, {
      requestId: reqId('bad-sub-exclude'),
      memberRef: member.status.member.memberId,
      extraTools: {
        mode: 'subscribe',
        serviceId,
        excludeToolNames: [publicToolName('gh', 'delete_repo')],
        previewVersion,
      } as never,
    })).rejects.toThrow(/does not accept.*excludeToolNames/i)

    await expect(ctx.agentTeam.managerUpdateMemberForAgent(managerAgent, {
      requestId: reqId('bad-replace-exclude'),
      memberRef: member.status.member.memberId,
      extraTools: {
        mode: 'replace',
        grantRefs: [approved.mintedGrantId!],
        excludeToolNames: [publicToolName('gh', 'delete_repo')],
        previewVersion,
      } as never,
    })).rejects.toThrow(/does not accept.*excludeToolNames/i)

    await expect(ctx.agentTeam.managerUpdateMemberForAgent(managerAgent, {
      requestId: reqId('bad-clear-exclude'),
      memberRef: member.status.member.memberId,
      extraTools: {
        mode: 'clear',
        excludeToolNames: [publicToolName('gh', 'delete_repo')],
        previewVersion,
      } as never,
    })).rejects.toThrow(/does not accept.*excludeToolNames/i)

    // Member still has 0 extra tools after rejected conflicting calls
    const after = ctx.agentTeam.resolveMemberExtraToolGrants(
      ctx.agentTeam.members(workspaceId).find(row => row.member.memberId === member.status.member.memberId)!.member,
    )
    expect(after.scoped).toEqual([])
  })
})
