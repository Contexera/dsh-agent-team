import { describe, expect, it } from 'vitest'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type AgentTeam from '@contexera/dsh-agent-team/host'
import { AGENT_TEAM_HUMAN_MEMBER_ID } from '@contexera/dsh-agent-team/host'
import type { AgentTeamMemberId } from '@contexera/dsh-agent-team/types'
import { memberTarget } from '../src/member-target.ts'
import { testMemberStatus } from './tool-test-host.ts'

const ALPHA = 'workspace:alpha' as WorkspaceId
const BETA = 'workspace:beta' as WorkspaceId
const ALPHA_PEER = 'member:11111111-0000-4000-8000-000000000001' as AgentTeamMemberId
const BETA_PEER = 'member:22222222-0000-4000-8000-000000000002' as AgentTeamMemberId
const ARCHIVED_PEER = 'member:33333333-0000-4000-8000-000000000003' as AgentTeamMemberId
const ALPHA_ONLY = 'member:44444444-0000-4000-8000-000000000004' as AgentTeamMemberId

function fakeHost(): AgentTeam {
  const rows: Array<{ status: ReturnType<typeof testMemberStatus>; workspaces: readonly WorkspaceId[] }> = [
    {
      status: { ...testMemberStatus(ARCHIVED_PEER, 'Atlas'), member: { ...testMemberStatus(ARCHIVED_PEER, 'Atlas').member, state: 'archived' } },
      workspaces: [],
    },
    { status: testMemberStatus(ALPHA_PEER, 'Atlas'), workspaces: [ALPHA] },
    { status: { ...testMemberStatus(BETA_PEER, 'Atlas'), member: { ...testMemberStatus(BETA_PEER, 'Atlas').member, workspaceId: BETA } }, workspaces: [BETA] },
    { status: testMemberStatus(ALPHA_ONLY, 'Nova'), workspaces: [ALPHA] },
  ]
  return {
    humanHandle: () => 'human',
    members: (workspaceId?: WorkspaceId) => rows
      .filter(row => workspaceId === undefined || row.workspaces.includes(workspaceId))
      .map(row => row.status),
  } as unknown as AgentTeam
}

describe('memberTarget resolves targets within Workspace scope', () => {
  it('picks the live teammate in the target Workspace even when another Workspace or an archived predecessor shares the handle', () => {
    const host = fakeHost()
    expect(memberTarget(host, '@Atlas', ALPHA)).toBe(ALPHA_PEER)
    expect(memberTarget(host, 'atlas', BETA)).toBe(BETA_PEER)
    expect(memberTarget(host, 'human', BETA)).toBe(AGENT_TEAM_HUMAN_MEMBER_ID)
  })

  it('refuses a live teammate from another Workspace with a clear participation error', () => {
    const host = fakeHost()
    expect(() => memberTarget(host, '@Nova', BETA)).toThrow(/does not participate in Workspace workspace:beta/)
  })

  it('refuses an archived handle when no active teammate holds it', () => {
    const archivedOnly = {
      humanHandle: () => 'human',
      members: () => [{
        ...testMemberStatus(ARCHIVED_PEER, 'Retired'),
        member: { ...testMemberStatus(ARCHIVED_PEER, 'Retired').member, state: 'archived' as const },
      }],
    } as unknown as AgentTeam
    expect(() => memberTarget(archivedOnly, '@Retired', ALPHA)).toThrow(/archived or inactive/)
  })

  it('refuses an unscoped handle that matches multiple live teammates across Workspaces', () => {
    const host = fakeHost()
    expect(() => memberTarget(host, '@Atlas')).toThrow(/matches 2 Members/)
  })
})
