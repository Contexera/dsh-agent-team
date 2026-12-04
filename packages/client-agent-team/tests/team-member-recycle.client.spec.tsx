// @vitest-environment jsdom
/**
 * The manual generation swap in the edit-Agent dialog: a two-step operator
 * intervention whose only confirmation is the Host's answer — the swap that
 * ran, the guard that kept the generation with its reason, or the write that
 * never completed.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { AgentTeamRecycleMemberResult } from '@contexera/dsh-agent-team/types'
import { MemberRecycleSection } from '../src/client/TeamMemberEditor.tsx'
import { zh } from '../src/client/locales.ts'
import { composerMemberStatus } from './bench/client-fixtures.tsx'

afterEach(cleanup)

const t = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
  let value: string = zh[key]
  for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, String(replacement))
  return value
}) as Parameters<typeof MemberRecycleSection>[0]['t']

const status = composerMemberStatus('@vera', 'member:vera')

const answered = (value: AgentTeamRecycleMemberResult): RemoteResult<AgentTeamRecycleMemberResult> =>
  ({ ok: true, value }) as RemoteResult<AgentTeamRecycleMemberResult>
const refused = (message: string): RemoteResult<AgentTeamRecycleMemberResult> =>
  ({ ok: false, error: { message } }) as RemoteResult<AgentTeamRecycleMemberResult>

function renderSection(recycleMember: Parameters<typeof MemberRecycleSection>[0]['recycleMember']) {
  return render(<MemberRecycleSection status={status} recycleMember={recycleMember} disabled={false} t={t} />)
}

describe('the manual generation swap in the edit-Agent dialog', () => {
  it('spends nothing on the first click: the notice names the cost and the confirm is one more click', async () => {
    const recycleMember = vi.fn(async () => answered({ outcome: 'recycled' }))
    renderSection(recycleMember)
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgent }))
    expect(screen.getByText(zh.recycleAgentNotice.replace('{name}', 'vera'))).not.toBeNull()
    expect(recycleMember).not.toHaveBeenCalled()
    // Arming again does not fire: the cancel step backs out without a write.
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgentDismiss }))
    expect(recycleMember).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: zh.recycleAgentConfirm })).toBeNull()
  })

  it('confirms the swap and states the fresh generation', async () => {
    const recycleMember = vi.fn(async () => answered({ outcome: 'recycled' }))
    renderSection(recycleMember)
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgent }))
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgentConfirm }))
    await waitFor(() => { expect(recycleMember).toHaveBeenCalledTimes(1) })
    expect(recycleMember).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: status.member.workspaceId,
      memberId: status.member.memberId,
    }))
    expect((await screen.findByRole('status')).textContent).toBe(zh.recycleAgentDone.replace('{name}', 'vera'))
  })

  it('names the section after the thing it manages, not after its own button', () => {
    renderSection(async () => answered({ outcome: 'recycled' }))
    const group = screen.getByRole('group', { name: zh.recycleSectionTitle })
    expect(within(group).getByRole('button', { name: zh.recycleAgent })).not.toBeNull()
    // The resting state explains itself, like the reminders and the Worker runs.
    expect(within(group).getByText(zh.recycleIntro)).not.toBeNull()
  })

  it('renders the guard keep reason verbatim rather than softening it', async () => {
    const recycleMember = vi.fn(async () => answered({ outcome: 'kept', reason: 'wake recycling is disabled in the Team settings' }))
    renderSection(recycleMember)
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgent }))
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgentConfirm }))
    expect((await screen.findByRole('alert')).textContent).toBe(
      zh.recycleAgentKept.replace('{reason}', 'wake recycling is disabled in the Team settings'),
    )
  })

  it('reports a write that never completed and re-arms for another try', async () => {
    const recycleMember = vi.fn(async () => refused('transport died mid-call'))
    renderSection(recycleMember)
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgent }))
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgentConfirm }))
    expect((await screen.findByRole('alert')).textContent).toBe('transport died mid-call')
    // The control is back to its resting step, so the operator can arm it again.
    expect(screen.getByRole('button', { name: zh.recycleAgent })).not.toBeNull()
  })

  it('spends the swap at most once while the write is in flight', async () => {
    let settle!: (result: RemoteResult<AgentTeamRecycleMemberResult>) => void
    const recycleMember = vi.fn(() => new Promise<RemoteResult<AgentTeamRecycleMemberResult>>((resolve) => { settle = resolve }))
    renderSection(recycleMember)
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgent }))
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgentConfirm }))
    fireEvent.click(screen.getByRole('button', { name: zh.recycleAgentConfirm }))
    expect(recycleMember).toHaveBeenCalledTimes(1)
    settle(answered({ outcome: 'recycled' }))
    await screen.findByRole('status')
  })
})
