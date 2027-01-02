// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type {
  AgentTeamExtraToolGrantView,
  AgentTeamExtraToolGrantsResult,
  AgentTeamExtraToolMemberSummary,
  AgentTeamHumanProfileResult,
  AgentTeamMemberId,
  AgentTeamMutateExtraToolGrantsRequest,
  AgentTeamMutateExtraToolGrantsResult,
} from '@contexera/dsh-agent-team/types'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { TeamHumanIdentity } from '../src/client/human-identity.ts'
import { ExtraToolGrantsController } from '../src/client/extra-tool-grants.ts'
import { zh } from '../src/client/locales.ts'
import { TeamSettingsSection } from '../src/client/TeamSettingsSection.tsx'

afterEach(cleanup)

const t = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
  let value: string = zh[key]
  for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, String(replacement))
  return value
}) as Parameters<typeof TeamSettingsSection>[0]['t']

const PROFILE = {
  name: 'Ada',
  version: '0.4.0',
  repoUrl: 'https://github.com/Contexera/dsh-agent-team',
}

const INERT_ENVIRONMENT = { status: 'loading' as const }
const INERT_ENVIRONMENT_SOURCE = {
  getSnapshot: () => INERT_ENVIRONMENT,
  subscribe: () => () => {},
}

function identity(): TeamHumanIdentity {
  return new TeamHumanIdentity({
    loadProfile: async (): Promise<RemoteResult<AgentTeamHumanProfileResult>> => ({ ok: true, value: PROFILE }),
    loadAvatarUrl: async () => null,
  })
}

const ALICE_ID = 'member:alice' as AgentTeamMemberId
const BOB_ID = 'member:bob' as AgentTeamMemberId
const WS_ALPHA = WorkspaceId('workspace:alpha')

const WS_BETA = WorkspaceId('workspace:beta')

const SAMPLE_MEMBERS: readonly AgentTeamExtraToolMemberSummary[] = [
  { memberId: ALICE_ID, handle: 'alice', state: 'enabled', workspaceId: WS_ALPHA, workspaceIds: [WS_ALPHA, WS_BETA], personalGrantIds: [] },
  { memberId: BOB_ID, handle: 'bob', state: 'enabled', workspaceId: WS_ALPHA, workspaceIds: [WS_ALPHA], personalGrantIds: [] },
]

function createRemoteHost(initial: {
  readonly catalog?: readonly string[]
  readonly grants?: readonly AgentTeamExtraToolGrantView[]
  readonly members?: readonly AgentTeamExtraToolMemberSummary[]
  readonly writable?: boolean
  readonly profileScopeAvailable?: boolean
  readonly fence?: string
} = {}) {
  let state: AgentTeamExtraToolGrantsResult = {
    settingsFence: initial.fence ?? 'host:1',
    writable: initial.writable ?? true,
    profileScopeAvailable: initial.profileScopeAvailable ?? true,
    profileName: (initial.profileScopeAvailable ?? true) ? 'web' : undefined,
    configId: 'cfg-1',
    catalog: [...(initial.catalog ?? [])],
    grants: [...(initial.grants ?? [])],
    members: [...(initial.members ?? SAMPLE_MEMBERS)],
  }
  let seq = 1
  const load = vi.fn(async (): Promise<RemoteResult<AgentTeamExtraToolGrantsResult>> => ({ ok: true, value: state }))
  const mutate = vi.fn(async (request: AgentTeamMutateExtraToolGrantsRequest): Promise<RemoteResult<AgentTeamMutateExtraToolGrantsResult>> => {
    seq += 1
    const nextFence = `host:${seq}`
    const action = request.action
    if (action.kind === 'approve') {
      const grantId = `grant:${seq}`
      const scope = action.scope ?? 'member'
      state = {
        ...state,
        settingsFence: nextFence,
        grants: [
          ...state.grants,
          {
            name: action.name,
            source: scope === 'shared' ? 'pool-shared' : 'pool-member',
            grantId,
            approvedRevision: seq,
            registered: state.catalog.includes(action.name),
            isBaseline: false,
            assignedMemberIds: [],
          },
        ],
      }
      return { ok: true, value: { ...state, mintedGrantId: grantId } }
    }
    if (action.kind === 'revoke') {
      state = {
        ...state,
        settingsFence: nextFence,
        grants: state.grants.filter(g => g.name !== action.name),
      }
      return { ok: true, value: state }
    }
    if (action.kind === 'set-scope') {
      const grantId = `grant:${seq}`
      state = {
        ...state,
        settingsFence: nextFence,
        grants: state.grants.map(g => g.name === action.name ? { ...g, source: 'pool-shared', grantId, assignedMemberIds: [] } : g),
      }
      return { ok: true, value: { ...state, mintedGrantId: grantId } }
    }
    if (action.kind === 'convert-to-member') {
      const grantId = `grant:${seq}`
      state = {
        ...state,
        settingsFence: nextFence,
        grants: state.grants.map(g => g.name === action.name
          ? { ...g, source: 'pool-member', grantId, assignedMemberIds: [...action.retainMemberIds] }
          : g),
      }
      return { ok: true, value: { ...state, mintedGrantId: grantId } }
    }
    return { ok: true, value: state }
  })
  const probeMcpServer = vi.fn()
  const controller = new ExtraToolGrantsController({ remote: { load, mutate, probeMcpServer } })
  return {
    probeMcpServer,
    controller,
    load,
    mutate,
    setState: (next: Partial<AgentTeamExtraToolGrantsResult>) => { state = { ...state, ...next } },
  }
}

function renderSection(controller: ExtraToolGrantsController) {
  const props = {
    t,
    close: () => {},
    identity: identity(),
    environment: INERT_ENVIRONMENT_SOURCE,
    extraToolGrants: controller,
    saveName: async () => ({ ok: true as const, value: undefined }),
    uploadAvatar: async () => ({ ok: true as const, value: undefined }),
    removeAvatar: async () => ({ ok: true as const, value: undefined }),
  } as unknown as Parameters<typeof TeamSettingsSection>[0]
  return render(<TeamSettingsSection {...props} />)
}

async function openExtraToolsGroup(): Promise<HTMLElement> {
  const group = document.querySelector<HTMLElement>('[data-extra-tool-grants]')!
  const toggle = within(group).getByRole('button', { name: /额外工具许可/ })
  if (toggle.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle)
  return group
}

describe('ExtraToolGrantsSettings (Host Remote)', () => {
  it('approves new tools into the per-Member pool by default and supports explicit all-Member sharing', async () => {
    const host = createRemoteHost({ catalog: ['mcp__gh__list_issues', 'mcp__gh__create_issue'] })
    renderSection(host.controller)
    await waitFor(() => expect(host.load).toHaveBeenCalledTimes(1))
    const group = await openExtraToolsGroup()

    const catalogList = within(group).getByRole('list', { name: zh.extraToolsCatalogLabel })
    const rows = within(catalogList).getAllByRole('listitem')
    expect(rows).toHaveLength(2)

    // Default approve sends scope: 'member'
    fireEvent.click(within(rows[0]!).getByRole('button', { name: zh.extraToolsApprove }))
    await waitFor(() => expect(host.mutate).toHaveBeenCalledWith({
      expectedFence: 'host:1',
      action: { kind: 'approve', name: 'mcp__gh__list_issues', scope: 'member' },
    }))
    expect(await within(group).findByText('按成员 · 已分给 0 人')).toBeTruthy()

    // Explicit share sends scope: 'shared'
    const secondRow = within(within(group).getByRole('list', { name: zh.extraToolsCatalogLabel })).getByRole('listitem')
    fireEvent.click(within(secondRow).getByRole('button', { name: zh.extraToolsApproveShared }))
    await waitFor(() => expect(host.mutate).toHaveBeenLastCalledWith({
      expectedFence: 'host:2',
      action: { kind: 'approve', name: 'mcp__gh__create_issue', scope: 'shared' },
    }))
  })

  it('distinguishes identical handles in different Workspaces when retaining access', async () => {
    const host = createRemoteHost({
      grants: [{ name: 'shared', source: 'legacy-shared', registered: true, isBaseline: false, assignedMemberIds: [] }],
      members: [
        { ...SAMPLE_MEMBERS[0]!, workspaceIds: [WS_ALPHA] },
        { ...SAMPLE_MEMBERS[1]!, handle: 'alice', workspaceId: WS_BETA, workspaceIds: [WS_BETA] },
      ],
    })
    renderSection(host.controller)
    const group = await openExtraToolsGroup()
    fireEvent.click(await within(group).findByRole('button', { name: zh.extraToolsConvertToMember }))
    fireEvent.click(within(group).getByRole('checkbox', { name: /@alice.*workspace:beta/ }))
    fireEvent.click(within(group).getByRole('button', { name: zh.extraToolsConvertConfirm }))
    await waitFor(() => expect(host.mutate).toHaveBeenCalledWith({
      expectedFence: 'host:1',
      action: { kind: 'convert-to-member', name: 'shared', retainMemberIds: [BOB_ID] },
    }))
  })

  it('previews shared-to-member conversion with opt-in retained members and blocks converting legacy baseline tools', async () => {
    const host = createRemoteHost({
      catalog: ['legacy_ext'],
      grants: [
        { name: 'legacy_ext', source: 'legacy-shared', registered: true, isBaseline: false, assignedMemberIds: [] },
        { name: 'bash', source: 'legacy-shared', registered: false, isBaseline: true, assignedMemberIds: [] },
      ],
    })
    renderSection(host.controller)
    await waitFor(() => expect(host.load).toHaveBeenCalledTimes(1))
    const group = await openExtraToolsGroup()

    // Legacy baseline tool shows hint and has NO convert-to-member button
    const bashRow = group.querySelector<HTMLElement>('[data-extra-tool-grant="bash"]')!
    expect(within(bashRow).queryByRole('button', { name: zh.extraToolsConvertToMember })).toBeNull()
    expect(within(bashRow).getByRole('button', { name: zh.extraToolsRevoke })).toBeTruthy()
    expect(within(bashRow).getByText(zh.extraToolsOfflineBadge)).toBeTruthy()

    // Non-baseline legacy shared tool opens conversion preview, default retains nobody, user picks alice
    const legacyRow = group.querySelector<HTMLElement>('[data-extra-tool-grant="legacy_ext"]')!
    fireEvent.click(within(legacyRow).getByRole('button', { name: zh.extraToolsConvertToMember }))
    const preview = group.querySelector<HTMLElement>('[data-extra-tool-convert-preview]')!
    expect(preview).toBeTruthy()
    expect(preview.querySelector('[data-extra-tool-convert-impact]')?.textContent).toContain('保留 0 人，2 人将失去此工具')
    expect(preview.textContent).toContain('跨 2 个工作区')
    const aliceBox = within(preview).getByRole('checkbox', { name: /@alice/ }) as HTMLInputElement
    expect(aliceBox.checked).toBe(false)
    fireEvent.click(aliceBox)
    expect(aliceBox.checked).toBe(true)
    expect(preview.querySelector('[data-extra-tool-convert-impact]')?.textContent).toContain('保留 1 人，1 人将失去此工具')

    fireEvent.click(within(preview).getByRole('button', { name: zh.extraToolsConvertConfirm }))
    await waitFor(() => expect(host.mutate).toHaveBeenCalledWith({
      expectedFence: 'host:1',
      action: { kind: 'convert-to-member', name: 'legacy_ext', retainMemberIds: [ALICE_ID] },
    }))
    await waitFor(() => expect(group.querySelector('[data-extra-tool-convert-preview]')).toBeNull())
  })

  it('invalidates a stale conversion preview on settings conflict and requires review before another write', async () => {
    const host = createRemoteHost({
      catalog: ['shared_tool'],
      grants: [{ name: 'shared_tool', source: 'pool-shared', grantId: 'g1', approvedRevision: 1, registered: true, isBaseline: false, assignedMemberIds: [] }],
    })
    host.mutate.mockResolvedValueOnce({
      ok: false,
      error: { code: 'settings/conflict', message: 'revision moved', details: { ns: 'contexera-agent-team-host', expected: 1, actual: 2 } },
    } as never)
    renderSection(host.controller)
    await waitFor(() => expect(host.load).toHaveBeenCalledTimes(1))
    const group = await openExtraToolsGroup()

    fireEvent.click(within(group).getByRole('button', { name: zh.extraToolsConvertToMember }))
    const preview = group.querySelector<HTMLElement>('[data-extra-tool-convert-preview]')!
    fireEvent.click(within(preview).getByRole('button', { name: zh.extraToolsConvertConfirm }))

    // Conflict banner appears, stale preview is gone, Host state was reloaded
    const conflict = await waitFor(() => {
      const node = group.querySelector<HTMLElement>('[data-extra-tool-conflict]')
      expect(node).toBeTruthy()
      return node!
    })
    expect(group.querySelector('[data-extra-tool-convert-preview]')).toBeNull()
    expect(host.load).toHaveBeenCalledTimes(2)

    host.controller.probeMcpServer('github')
    expect(host.probeMcpServer).not.toHaveBeenCalled()
    expect(host.controller.getSnapshot().notice?.kind).toBe('conflict')
    // Actions stay locked until reviewed
    expect((within(group).getByRole('button', { name: zh.extraToolsRevoke }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(within(conflict).getByRole('button', { name: zh.extraToolsConflictReviewed }))
    expect(group.querySelector('[data-extra-tool-conflict]')).toBeNull()
    expect((within(group).getByRole('button', { name: zh.extraToolsRevoke }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('surfaces read failures without masking with an empty list and recovers on retry', async () => {
    const host = createRemoteHost({ catalog: ['ext_alpha'] })
    host.load.mockImplementationOnce(() => { throw new Error('remote unavailable') })
    renderSection(host.controller)
    const group = await openExtraToolsGroup()

    const alert = await within(group).findByRole('alert')
    expect(alert.textContent).toContain('remote unavailable')
    expect(group.textContent).not.toContain('已批准 0 个工具')
    expect(group.querySelector('[data-extra-tool-catalog]')).toBeNull()

    fireEvent.click(within(group).getByRole('button', { name: zh.retry }))
    await waitFor(() => expect(host.load).toHaveBeenCalledTimes(2))
    expect(await within(group).findByText('ext_alpha')).toBeTruthy()
  })

  it('lists managed MCP servers without auto-probing, supports explicit probe with unloaded/ambiguous/truncated items, and approves unloaded MCP tools with attribution', async () => {
    let state: AgentTeamExtraToolGrantsResult = {
      settingsFence: 'host:1',
      writable: true,
      profileScopeAvailable: true,
      profileName: 'web',
      configId: 'cfg-mcp',
      catalog: ['mcp__gh__list_issues'],
      grants: [
        {
          name: 'mcp__gh__list_issues',
          source: 'pool-member',
          grantId: 'grant:1',
          approvedRevision: 1,
          registered: true,
          isBaseline: false,
          assignedMemberIds: [ALICE_ID],
        },
      ],
      members: SAMPLE_MEMBERS,
      mcpManagerAvailable: true,
      mcpServers: [
        {
          serverName: 'gh',
          configured: true,
          connectionState: 'ready',
          observedMode: 'unknown',
          probed: false,
          tools: [],
        },
      ],
      mcpServices: [],
    }
    const load = vi.fn(async (): Promise<RemoteResult<AgentTeamExtraToolGrantsResult>> => ({ ok: true, value: state }))
    const probeMcpServer = vi.fn(async ({ serverName }: { serverName: string }) => {
      const server = {
        serverName,
        configured: true,
        connectionState: 'ready',
        observedMode: 'on-demand' as const,
        probed: true,
        probedAt: '2027-01-01T00:00:00.000Z',
        probeOk: true,
        probeTruncated: true,
        tools: [
          {
            rawName: 'list_issues',
            publicName: 'mcp__gh__list_issues',
            description: 'List repository issues',
            registered: true,
            ambiguous: false,
            eligible: true,
          },
          {
            rawName: 'admin.reset',
            publicName: 'mcp__gh__admin_reset_1234567890ab',
            description: '',
            registered: false,
            ambiguous: false,
            eligible: true,
          },
          {
            rawName: 'b__read',
            publicName: 'mcp__gh__b__read',
            description: '',
            registered: false,
            ambiguous: true,
            ambiguousWith: ['gh__b'],
            eligible: false,
          },
        ],
      }
      state = { ...state, mcpServers: [server] }
      return { ok: true as const, value: { server, grants: state } }
    })
    const mutate = vi.fn(async (request: AgentTeamMutateExtraToolGrantsRequest): Promise<RemoteResult<AgentTeamMutateExtraToolGrantsResult>> => {
      if (request.action.kind === 'approve') {
        state = {
          ...state,
          settingsFence: 'host:2',
          grants: [
            ...state.grants,
            {
              name: request.action.name,
              source: request.action.scope === 'shared' ? 'pool-shared' : 'pool-member',
              grantId: 'grant:2',
              approvedRevision: 2,
              registered: false,
              isBaseline: false,
              assignedMemberIds: [],
              serviceId: 'mcp-service:gh',
              serverName: request.action.mcp?.serverName,
              rawName: request.action.mcp?.rawName,
            },
          ],
        }
        return { ok: true, value: { ...state, mintedGrantId: 'grant:2', serviceId: 'mcp-service:gh' } }
      }
      if (request.action.kind === 'confirm-attribution') {
        const confirmAction = request.action
        state = {
          ...state,
          settingsFence: 'host:3',
          grants: state.grants.map(g => g.name === confirmAction.name
            ? { ...g, serviceId: 'mcp-service:gh', serverName: confirmAction.serverName, rawName: confirmAction.rawName }
            : g),
        }
        return { ok: true, value: { ...state, serviceId: 'mcp-service:gh' } }
      }
      return { ok: true, value: state }
    })

    const controller = new ExtraToolGrantsController({ remote: { load, mutate, probeMcpServer } })
    renderSection(controller)
    const group = await openExtraToolsGroup()

    await waitFor(() => {
      expect(within(group).getByText('gh')).toBeTruthy()
    })
    // Never auto-probes on mount.
    expect(probeMcpServer).not.toHaveBeenCalled()

    // Click Probe -> renders unloaded tool, truncated badge, ambiguous tool (without approve buttons).
    fireEvent.click(within(group).getByRole('button', { name: zh.extraToolsMcpProbe }))
    await waitFor(() => {
      expect(probeMcpServer).toHaveBeenCalledWith({ serverName: 'gh' })
      expect(within(group).getByText('admin.reset')).toBeTruthy()
    })
    expect(within(group).getByText(zh.extraToolsMcpProbeTruncated)).toBeTruthy()
    const ambiguousRow = group.querySelector('[data-extra-tool-mcp-tool="b__read"]') as HTMLElement
    expect(within(ambiguousRow).queryByRole('button', { name: zh.extraToolsApprove })).toBeNull()

    // Approve unloaded special-char tool with verified MCP attribution.
    const unloadedRow = group.querySelector('[data-extra-tool-mcp-tool="admin.reset"]') as HTMLElement
    fireEvent.click(within(unloadedRow).getByRole('button', { name: zh.extraToolsApprove }))
    await waitFor(() => {
      expect(mutate).toHaveBeenCalledWith({
        expectedFence: 'host:1',
        action: {
          kind: 'approve',
          name: 'mcp__gh__admin_reset_1234567890ab',
          scope: 'member',
          mcp: { serverName: 'gh', rawName: 'admin.reset' },
        },
      })
    })

    // Confirm attribution on existing unattributed pool grant.
    const existingRow = group.querySelector('[data-extra-tool-grant="mcp__gh__list_issues"]') as HTMLElement
    fireEvent.click(within(existingRow).getByRole('button', { name: zh.extraToolsMcpConfirmAttribution }))
    await waitFor(() => {
      expect(mutate).toHaveBeenCalledWith({
        expectedFence: 'host:2',
        action: {
          kind: 'confirm-attribution',
          name: 'mcp__gh__list_issues',
          serverName: 'gh',
          rawName: 'list_issues',
        },
      })
    })
  })

  it('previews first-approval subscriber impact, flags re-approvals, and exposes explicit retire-service', async () => {
    const state: AgentTeamExtraToolGrantsResult = {
      settingsFence: 'host:10',
      writable: true,
      profileScopeAvailable: true,
      profileName: 'web',
      configId: 'cfg-1',
      poolRevision: 5,
      catalog: [],
      grants: [],
      members: SAMPLE_MEMBERS,
      mcpManagerAvailable: true,
      mcpServers: [{
        serverName: 'gh',
        configured: true,
        connectionState: 'ready',
        observedMode: 'on-demand',
        serviceId: 'mcp-service:gh',
        probed: true,
        probedAt: '2027-01-01T00:00:00.000Z',
        probeOk: true,
        probeTruncated: false,
        tools: [
          {
            rawName: 'create_issue',
            publicName: 'mcp__gh__create_issue',
            description: 'Create issue',
            registered: true,
            ambiguous: false,
            eligible: true,
            subscriberMemberIds: [ALICE_ID],
          },
          {
            rawName: 'revoked_tool',
            publicName: 'mcp__gh__revoked_tool',
            description: '',
            registered: false,
            ambiguous: false,
            eligible: true,
            previouslyRevokedOrApproved: true,
          },
        ],
      }],
      mcpServices: [{ serviceId: 'mcp-service:gh', serverName: 'gh', createdRevision: 1, active: true, managed: true }],
    }
    const load = vi.fn(async (): Promise<RemoteResult<AgentTeamExtraToolGrantsResult>> => ({ ok: true, value: state }))
    const mutate = vi.fn(async (): Promise<RemoteResult<AgentTeamMutateExtraToolGrantsResult>> => ({ ok: true, value: { ...state, settingsFence: 'host:11' } }))
    const controller = new ExtraToolGrantsController({ remote: { load, mutate } })
    renderSection(controller)
    const group = await openExtraToolsGroup()

    await waitFor(() => {
      expect(group.querySelector('[data-extra-tool-subscriber-impact="create_issue"]')).toBeTruthy()
    })
    expect(group.querySelector('[data-extra-tool-subscriber-impact="create_issue"]')?.textContent).toContain('@alice')
    expect(group.querySelector('[data-extra-tool-reapproval-notice="revoked_tool"]')?.textContent).toContain(zh.extraToolsMcpReapprovalHint)

    const retireButton = group.querySelector('[data-extra-tool-retire-service="mcp-service:gh"]') as HTMLButtonElement
    expect(retireButton).toBeTruthy()
    fireEvent.click(retireButton)
    expect(mutate).not.toHaveBeenCalled()
    const confirm = () => within(group).getByRole('group', { name: zh.extraToolsMcpRetireConfirm })
    fireEvent.click(within(confirm()).getByRole('button', { name: zh.cancel }))
    expect(mutate).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(retireButton)
    fireEvent.click(retireButton)
    fireEvent.click(within(confirm()).getByRole('button', { name: zh.extraToolsMcpRetireConfirm }))
    await waitFor(() => {
      expect(mutate).toHaveBeenCalledWith({
        expectedFence: 'host:10',
        action: { kind: 'retire-service', serviceId: 'mcp-service:gh' },
      })
    })
  })

  it('hides scope-change buttons for retired grants and disambiguates case-variant same handles with cross-Workspace counts', async () => {
    const state: AgentTeamExtraToolGrantsResult = {
      settingsFence: 'host:20',
      writable: true,
      profileScopeAvailable: true,
      profileName: 'web-dev',
      configId: 'cfg-retire',
      poolRevision: 5,
      catalog: [],
      grants: [
        {
          name: 'mcp__old__op',
          source: 'pool-member',
          grantId: 'grant:old',
          approvedRevision: 1,
          registered: false,
          isBaseline: false,
          assignedMemberIds: [],
          serviceId: 'mcp-service:old',
          serverName: 'old',
          rawName: 'op',
          serviceRetired: true,
        },
        {
          name: 'mcp__old__shared',
          source: 'pool-shared',
          grantId: 'grant:old-shared',
          approvedRevision: 1,
          registered: false,
          isBaseline: false,
          assignedMemberIds: [],
          serviceId: 'mcp-service:old',
          serverName: 'old',
          rawName: 'shared',
          serviceRetired: true,
        },
      ],
      members: [
        {
          memberId: 'member:a1' as never,
          handle: 'Alice',
          state: 'enabled',
          workspaceId: 'ws-a' as never,
          workspaceIds: ['ws-a' as never, 'ws-c' as never],
          personalGrantIds: [],
          serviceSubscriptions: [{ serviceId: 'mcp-service:gh', confirmedRevision: 1 }],
        },
        {
          memberId: 'member:a2' as never,
          handle: 'alice',
          state: 'enabled',
          workspaceId: 'ws-b' as never,
          workspaceIds: ['ws-b' as never],
          personalGrantIds: [],
          serviceSubscriptions: [],
        },
      ],
      mcpManagerAvailable: true,
      mcpServers: [{
        serverName: 'gh',
        configured: true,
        connectionState: 'ready',
        observedMode: 'on-demand',
        serviceId: 'mcp-service:gh',
        probed: true,
        probeOk: true,
        probeTruncated: false,
        tools: [{
          rawName: 'create_issue',
          publicName: 'mcp__gh__create_issue',
          description: 'Create issue',
          registered: false,
          ambiguous: false,
          eligible: true,
          subscriberMemberIds: ['member:a1' as never],
        }],
      }],
      mcpServices: [{ serviceId: 'mcp-service:gh', serverName: 'gh', createdRevision: 1, active: true, managed: true }],
    }
    const controller = new ExtraToolGrantsController({
      remote: {
        load: vi.fn(async () => ({ ok: true as const, value: state })),
        mutate: vi.fn(async () => ({ ok: true as const, value: state })),
      },
    })
    renderSection(controller)
    const group = await openExtraToolsGroup()

    await waitFor(() => expect(group.querySelector('[data-extra-tool-grant="mcp__old__op"]')).toBeTruthy())
    const retiredMemberRow = group.querySelector('[data-extra-tool-grant="mcp__old__op"]') as HTMLElement
    const retiredSharedRow = group.querySelector('[data-extra-tool-grant="mcp__old__shared"]') as HTMLElement
    expect(within(retiredMemberRow).queryByRole('button', { name: zh.extraToolsShareAll })).toBeNull()
    expect(within(retiredSharedRow).queryByRole('button', { name: zh.extraToolsConvertToMember })).toBeNull()
    // Revoke stays available so Human can clean up retired approvals.
    expect(within(retiredMemberRow).getByRole('button', { name: zh.extraToolsRevoke })).toBeTruthy()

    const impactText = group.querySelector('[data-extra-tool-subscriber-impact="create_issue"]')?.textContent ?? ''
    expect(impactText).toContain('ws-a')
    expect(impactText).toContain(zh.extraToolsConvertCrossWorkspace.replace('{count}', '2'))
  })
})
