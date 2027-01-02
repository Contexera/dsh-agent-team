// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type {
  AgentTeamClientMemberStatus,
  AgentTeamExtraToolGrantsResult,
  AgentTeamMemberId,
  AgentTeamUpdateMemberRequest,
  AgentTeamUpdateMemberResult,
} from '@contexera/dsh-agent-team/types'
import { SessionId } from '@deepseek-ai/dsh-session'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { ModelPickerField } from '../src/client/MemberModelPicker.tsx'
import { AgentEditorDialog } from '../src/client/TeamMemberEditor.tsx'
import { zh } from '../src/client/locales.ts'
import type { TeamModelCatalog } from '../src/client/slots.ts'

afterEach(cleanup)

const t = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
  let value: string = zh[key]
  for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, String(replacement))
  return value
}) as Parameters<typeof ModelPickerField>[0]['t']

const CATALOG: TeamModelCatalog = {
  groups: [{ id: 'deepseek-official', name: 'DeepSeek', models: [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }] }],
  failures: [],
}

const catalogOk = (): RemoteResult<TeamModelCatalog> => ({ ok: true, value: CATALOG }) as RemoteResult<TeamModelCatalog>
const catalogRefused = (message: string): RemoteResult<TeamModelCatalog> =>
  ({ ok: false, error: { message } }) as RemoteResult<TeamModelCatalog>

function renderPicker(loadModels: () => Promise<RemoteResult<TeamModelCatalog>>) {
  return render(
    <ModelPickerField model={undefined} onModelChange={() => {}} loadModels={loadModels} disabled={false} t={t} />,
  )
}

describe('ModelPickerField catalog load', () => {
  it('renders the trigger once the shared catalog resolves', async () => {
    const loadModels = vi.fn(async () => catalogOk())
    renderPicker(loadModels)
    expect(screen.getByText('正在加载模型目录…')).toBeTruthy()
    expect(await screen.findByRole('button', { name: '模型' })).toBeTruthy()
    expect(screen.queryByText('正在加载模型目录…')).toBeNull()
    expect(loadModels).toHaveBeenCalledTimes(1)
  })

  it.each([true, false])('reports failed providers and retries the catalog (other routes available: %s)', async available => {
    const loadModels = vi.fn(async () => catalogOk())
    loadModels.mockResolvedValueOnce({ ok: true, value: {
      groups: available ? CATALOG.groups : [],
      failures: [{ id: 'offline', name: 'Offline Provider', message: 'timed out' }],
    } })
    renderPicker(loadModels)
    expect((await screen.findByRole('alert')).textContent).toContain('Offline Provider')
    expect(Boolean(screen.queryByRole('button', { name: '模型' }))).toBe(available)
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(loadModels).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('button', { name: '模型' })).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('turns a synchronously refused read into a retryable error instead of endless loading', async () => {
    const loadModels = vi.fn((): Promise<RemoteResult<TeamModelCatalog>> => {
      throw new Error('remote.models is unavailable')
    })
    renderPicker(loadModels)
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('remote.models is unavailable')
    expect(screen.queryByText('正在加载模型目录…')).toBeNull()
    expect(screen.queryByRole('button', { name: '模型' })).toBeNull()
  })

  it('retries a rejected read and renders the trigger once the retry resolves', async () => {
    const loadModels = vi.fn(async () => catalogOk())
    loadModels.mockRejectedValueOnce(new Error('transport died mid-call'))
    renderPicker(loadModels)
    expect(await screen.findByRole('alert')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByRole('button', { name: '模型' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(loadModels).toHaveBeenCalledTimes(2)
  })

  it('shares one in-flight read across concurrent mounts', async () => {
    let resolveLoad!: (result: RemoteResult<TeamModelCatalog>) => void
    const loadModels = vi.fn(() => new Promise<RemoteResult<TeamModelCatalog>>((resolve) => { resolveLoad = resolve }))
    renderPicker(loadModels)
    renderPicker(loadModels)
    await waitFor(() => { expect(loadModels).toHaveBeenCalledTimes(1) })
    resolveLoad(catalogOk())
    await waitFor(() => expect(screen.getAllByRole('button', { name: '模型' })).toHaveLength(2))
    expect(loadModels).toHaveBeenCalledTimes(1)
  })

  it('opens with cached rows while revalidating in the background', async () => {
    const loadModels = vi.fn(async () => catalogOk())
    const first = renderPicker(loadModels)
    expect(await screen.findByRole('button', { name: '模型' })).toBeTruthy()
    first.unmount()
    let resolveSecond!: (result: RemoteResult<TeamModelCatalog>) => void
    loadModels.mockImplementationOnce(() => new Promise<RemoteResult<TeamModelCatalog>>((resolve) => { resolveSecond = resolve }))
    renderPicker(loadModels)
    expect(screen.getByRole('button', { name: '模型' })).toBeTruthy()
    expect(screen.queryByText('正在加载模型目录…')).toBeNull()
    resolveSecond(catalogOk())
    await waitFor(() => { expect(loadModels).toHaveBeenCalledTimes(2) })
    expect(screen.getByRole('button', { name: '模型' })).toBeTruthy()
  })

  it('keeps the answered refusal visible with a retry entry', async () => {
    const loadModels = vi.fn(async () => catalogRefused('catalog unavailable'))
    renderPicker(loadModels)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('catalog unavailable')
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy()
  })
})

describe('AgentEditorDialog extra tool grants', () => {
  const memberId = 'member:alice' as AgentTeamMemberId
  const workspaceId = WorkspaceId('workspace:alpha')
  const status: AgentTeamClientMemberStatus = {
    member: {
      memberId,
      sessionId: SessionId('session:alice'),
      workspaceId,
      handle: 'alice',
      description: 'Engineer',
      presetId: 'team-member',
      model: { provider: 'deepseek-official', model: 'deepseek-chat' },
      state: 'enabled',
    },
    availability: 'active',
    presence: 'available',
    capabilityState: 'applied',
    workspaceIds: [workspaceId],
  }

  const extraGrantsResult: AgentTeamExtraToolGrantsResult = {
    settingsFence: 'host:1',
    writable: true,
    profileScopeAvailable: true,
    profileName: 'web',
    configId: 'cfg-1',
    catalog: ['mcp__gh__list_issues', 'mcp__gh__get_pr', 'shared_tool'],
    grants: [
      { name: 'mcp__gh__list_issues', source: 'pool-member', grantId: 'grant:1', approvedRevision: 1, registered: true, isBaseline: false, assignedMemberIds: [memberId] },
      { name: 'mcp__gh__get_pr', source: 'pool-member', grantId: 'grant:2', approvedRevision: 2, registered: false, isBaseline: false, assignedMemberIds: [] },
      { name: 'shared_tool', source: 'pool-shared', grantId: 'grant:3', approvedRevision: 3, registered: true, isBaseline: false, assignedMemberIds: [] },
    ],
    members: [
      { memberId, handle: 'alice', state: 'enabled', workspaceId, workspaceIds: [workspaceId], personalGrantIds: ['grant:1'] },
    ],
  }

  it('shows summary by default, expands details with read-only shared tools, and saves explicit clear atomically', async () => {
    const updateMember = vi.fn(async (_req: AgentTeamUpdateMemberRequest): Promise<RemoteResult<AgentTeamUpdateMemberResult>> => ({
      ok: true,
      value: { receipt: { operationId: 'operation:1' as never, sequence: 1, requestId: _req.requestId, occurredAt: '2027-01-01T00:00:00.000Z' }, status: { ...status, member: { ...status.member, privateMemoryPath: '/tmp/alice' } }, effect: 'applied' },
    }))
    const loadExtraToolGrants = vi.fn(async (): Promise<RemoteResult<AgentTeamExtraToolGrantsResult>> => ({ ok: true, value: extraGrantsResult }))

    render(
      <AgentEditorDialog
        status={status}
        updateMember={updateMember}
        recycleMember={vi.fn(async () => ({ ok: true as const, value: { outcome: 'recycled' as const } }))}
        loadModels={vi.fn(async () => catalogOk())}
        loadMemberReminders={vi.fn(async () => ({ ok: true as const, value: [] }))}
        loadExtraToolGrants={loadExtraToolGrants}
        cancelMemberReminder={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        loadWorkerRuns={vi.fn(async () => ({ ok: true as const, value: { runs: [], truncated: false } }))}
        stopWorker={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        inspectWorker={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        onCommitted={vi.fn()}
        onClose={vi.fn()}
        t={t as never}
      />,
    )

    // Summary is shown by default; details are collapsed
    const summary = await waitFor(() => {
      const node = document.querySelector('[data-team-member-extra-tools-summary]')
      expect(node).toBeTruthy()
      return node!
    })
    expect(summary.textContent).toContain('单独分配 1 项 · 全员共享 1 项')
    expect(document.querySelector('[data-team-member-extra-tools-details]')).toBeNull()

    // Expand details
    fireEvent.click(screen.getByRole('button', { name: zh.memberExtraToolsDetails }))
    const details = document.querySelector('[data-team-member-extra-tools-details]')!
    expect(details).toBeTruthy()

    // Shared tool is read-only/disabled
    const sharedBox = screen.getByRole('checkbox', { name: /shared_tool/ }) as HTMLInputElement
    expect(sharedBox.checked).toBe(true)
    expect(sharedBox.disabled).toBe(true)

    // Explicitly clear personal grants and save
    fireEvent.click(screen.getByRole('button', { name: zh.extraToolsClear }))
    fireEvent.click(screen.getByRole('button', { name: zh.editSave }))
    await waitFor(() => expect(updateMember).toHaveBeenCalledTimes(1))
    expect(updateMember.mock.calls[0]![0]).toMatchObject({
      memberId,
      extraToolGrantIds: [],
    })
  })

  it('omits extraToolGrantIds on normal profile edits so concurrent permissions are never overwritten', async () => {
    const updateMember = vi.fn(async (_req: AgentTeamUpdateMemberRequest): Promise<RemoteResult<AgentTeamUpdateMemberResult>> => ({
      ok: true,
      value: { receipt: { operationId: 'operation:2' as never, sequence: 2, requestId: _req.requestId, occurredAt: '2027-01-01T00:00:00.000Z' }, status: { ...status, member: { ...status.member, privateMemoryPath: '/tmp/alice' } }, effect: 'applied' },
    }))
    const loadExtraToolGrants = vi.fn(async (): Promise<RemoteResult<AgentTeamExtraToolGrantsResult>> => ({ ok: true, value: extraGrantsResult }))

    render(
      <AgentEditorDialog
        status={status}
        updateMember={updateMember}
        recycleMember={vi.fn(async () => ({ ok: true as const, value: { outcome: 'recycled' as const } }))}
        loadModels={vi.fn(async () => catalogOk())}
        loadMemberReminders={vi.fn(async () => ({ ok: true as const, value: [] }))}
        loadExtraToolGrants={loadExtraToolGrants}
        cancelMemberReminder={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        loadWorkerRuns={vi.fn(async () => ({ ok: true as const, value: { runs: [], truncated: false } }))}
        stopWorker={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        inspectWorker={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        onCommitted={vi.fn()}
        onClose={vi.fn()}
        t={t as never}
      />,
    )

    await waitFor(() => expect(document.querySelector('[data-team-member-extra-tools-summary]')).toBeTruthy())
    fireEvent.change(screen.getByDisplayValue('Engineer'), { target: { value: 'Staff Engineer' } })
    fireEvent.click(screen.getByRole('button', { name: zh.editSave }))
    await waitFor(() => expect(updateMember).toHaveBeenCalledTimes(1))
    expect(updateMember.mock.calls[0]![0]).not.toHaveProperty('extraToolGrantIds')
  })

  it('keeps the editor usable when extra tool grants fail to load and never masks the error or overwrites grants', async () => {
    const updateMember = vi.fn(async (_req: AgentTeamUpdateMemberRequest): Promise<RemoteResult<AgentTeamUpdateMemberResult>> => ({
      ok: true,
      value: { receipt: { operationId: 'operation:3' as never, sequence: 3, requestId: _req.requestId, occurredAt: '2027-01-01T00:00:00.000Z' }, status: { ...status, member: { ...status.member, privateMemoryPath: '/tmp/alice' } }, effect: 'applied' },
    }))
    const loadExtraToolGrants = vi.fn<() => Promise<RemoteResult<AgentTeamExtraToolGrantsResult>>>(() => {
      throw new Error('extraToolGrants transport failed')
    })

    render(
      <AgentEditorDialog
        status={status}
        updateMember={updateMember}
        recycleMember={vi.fn(async () => ({ ok: true as const, value: { outcome: 'recycled' as const } }))}
        loadModels={vi.fn(async () => catalogOk())}
        loadMemberReminders={vi.fn(async () => ({ ok: true as const, value: [] }))}
        loadExtraToolGrants={loadExtraToolGrants}
        cancelMemberReminder={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        loadWorkerRuns={vi.fn(async () => ({ ok: true as const, value: { runs: [], truncated: false } }))}
        stopWorker={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        inspectWorker={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        onCommitted={vi.fn()}
        onClose={vi.fn()}
        t={t as never}
      />,
    )

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('extraToolGrants transport failed')
    expect(document.querySelector('[data-team-member-extra-tools-summary]')).toBeNull()

    // Profile edit still succeeds without sending extraToolGrantIds
    fireEvent.change(screen.getByDisplayValue('Engineer'), { target: { value: 'Principal Engineer' } })
    fireEvent.click(screen.getByRole('button', { name: zh.editSave }))
    await waitFor(() => expect(updateMember).toHaveBeenCalledTimes(1))
    expect(updateMember.mock.calls[0]![0]).not.toHaveProperty('extraToolGrantIds')
  })

  it('supports stop-and-keep-current (preserving offline grants) and re-confirming service subscriptions in one save', async () => {
    const updateMember = vi.fn(async (_req: AgentTeamUpdateMemberRequest): Promise<RemoteResult<AgentTeamUpdateMemberResult>> => ({
      ok: true,
      value: { receipt: { operationId: 'operation:4' as never, sequence: 4, requestId: _req.requestId, occurredAt: '2027-01-01T00:00:00.000Z' }, status: { ...status, member: { ...status.member, privateMemoryPath: '/tmp/alice' } }, effect: 'applied' },
    }))
    const loadExtraToolGrants = vi.fn(async (): Promise<RemoteResult<AgentTeamExtraToolGrantsResult>> => ({
      ok: true,
      value: {
        settingsFence: 'host:20',
        writable: true,
        profileScopeAvailable: true,
        profileName: 'web',
        configId: 'cfg-1',
        poolRevision: 9,
        catalog: ['mcp__gh__online'],
        grants: [
          ...Array.from({ length: 8 }, (_, index) => ({
            name: 'other' + index, grantId: 'other:' + index, source: 'pool-member' as const,
            approvedRevision: 1, registered: true, isBaseline: false, assignedMemberIds: [],
          })),
          { name: 'mcp__gh__online', source: 'pool-member', grantId: 'grant:online', approvedRevision: 1, registered: true, isBaseline: false, assignedMemberIds: [status.member.memberId], serviceId: 'mcp-service:gh', serverName: 'gh', rawName: 'online' },
          { name: 'mcp__gh__offline', source: 'pool-member', grantId: 'grant:offline', approvedRevision: 2, registered: false, isBaseline: false, assignedMemberIds: [status.member.memberId], serviceId: 'mcp-service:gh', serverName: 'gh', rawName: 'offline' },
          { name: 'mcp__gh__reapproved', source: 'pool-member', grantId: 'grant:reapp', approvedRevision: 9, registered: true, isBaseline: false, assignedMemberIds: [], serviceId: 'mcp-service:gh', serverName: 'gh', rawName: 'reapproved' },
        ],
        members: [{
          memberId: status.member.memberId,
          handle: status.member.handle,
          state: 'enabled',
          workspaceId: status.member.workspaceId,
          workspaceIds: status.workspaceIds,
          personalGrantIds: [],
          serviceSubscriptions: [{ serviceId: 'mcp-service:gh', confirmedRevision: 5 }],
          subscribedGrantIds: ['grant:online', 'grant:offline'],
          pendingReapprovalGrantIds: ['grant:reapp'],
        }],
        mcpServices: [{ serviceId: 'mcp-service:gh', serverName: 'gh', createdRevision: 1, active: true, managed: true }],
      },
    }))

    render(
      <AgentEditorDialog
        status={status}
        updateMember={updateMember}
        recycleMember={vi.fn(async () => ({ ok: true as const, value: { outcome: 'recycled' as const } }))}
        loadModels={vi.fn(async () => catalogOk())}
        loadMemberReminders={vi.fn(async () => ({ ok: true as const, value: [] }))}
        loadExtraToolGrants={loadExtraToolGrants}
        cancelMemberReminder={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        loadWorkerRuns={vi.fn(async () => ({ ok: true as const, value: { runs: [], truncated: false } }))}
        stopWorker={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        inspectWorker={vi.fn(async () => ({ ok: true as const, value: {} as never }))}
        onCommitted={vi.fn()}
        onClose={vi.fn()}
        t={t as never}
      />,
    )

    const summary = await waitFor(() => {
      const el = document.querySelector('[data-team-member-extra-tools-summary]')
      expect(el).toBeTruthy()
      return el!
    })
    expect(summary.textContent).toContain('订阅 1 个服务')
    expect(summary.textContent).toContain('1 项待重新确认')

    fireEvent.click(screen.getByRole('button', { name: zh.memberExtraToolsDetails }))
    expect(document.querySelector('[data-team-member-reconfirm="mcp-service:gh"]')).toBeTruthy()

    const search = screen.getByRole('searchbox', { name: zh.memberToolSearch })
    fireEvent.change(search, { target: { value: 'offline' } })
    expect(screen.queryByRole('checkbox', { name: /online/ })).toBeNull()
    const offline = screen.getByRole('checkbox', { name: /offline · gh · 来自订阅 · 暂不可用/ }) as HTMLInputElement
    expect(offline.checked).toBe(true)
    expect(offline.disabled).toBe(true)
    expect(screen.queryByRole('button', { name: zh.extraToolsClear })).toBeNull()
    // Stop following & keep current -> preserves BOTH online and offline matched grants in one save!
    fireEvent.click(document.querySelector('[data-team-member-stop-keep="mcp-service:gh"]') as HTMLButtonElement)
    fireEvent.click(screen.getByRole('button', { name: zh.editSave }))
    await waitFor(() => expect(updateMember).toHaveBeenCalledTimes(1))
    expect(updateMember.mock.calls[0]![0]).toMatchObject({
      extraToolSettingsFence: 'host:20',
      extraToolGrantIds: ['grant:offline', 'grant:online'],
      extraToolServiceSubscriptions: [],
    })
  })
})
