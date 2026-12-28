import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { AgentTeamMemberId } from '@contexera/dsh-agent-team/types'
import AgentTeam, { AGENT_TEAM_HUMAN_MEMBER_ID } from '@contexera/dsh-agent-team/host'
import { recoveryFor } from '@contexera/dsh-agent-team/recovery-hints'

export function memberTarget(host: AgentTeam, raw: string, workspaceId?: WorkspaceId): AgentTeamMemberId {
  const trimmed = raw.trim()
  const handle = trimmed.replace(/^@/u, '').toLowerCase()
  if (trimmed === AGENT_TEAM_HUMAN_MEMBER_ID || handle === 'human' || handle === host.humanHandle().toLowerCase()) {
    return AGENT_TEAM_HUMAN_MEMBER_ID
  }
  const all = host.members()
  const live = all.filter(status => status.member.state !== 'archived' && status.member.state !== 'inactive')
  const scoped = workspaceId === undefined
    ? live
    : host.members(workspaceId).filter(status => status.member.state !== 'archived' && status.member.state !== 'inactive')
  const named = scoped.filter(status => status.member.handle.toLowerCase() === handle)
  if (named.length === 1) return named[0]!.member.memberId
  if (named.length > 1) {
    const candidates = named.map(status => status.member.memberId).join(', ')
    throw new Error(`${trimmed} matches ${named.length} Members (${candidates}) — ${recoveryFor('ambiguous_ref').sentence({ refused: trimmed })}`)
  }
  if (workspaceId !== undefined && live.some(status => status.member.handle.toLowerCase() === handle)) {
    throw new Error(`${trimmed} does not participate in Workspace ${workspaceId} — pass a Member of this Workspace, or 'human'.`)
  }
  if (all.some(status => status.member.handle.toLowerCase() === handle)) {
    throw new Error(`${trimmed} is archived or inactive and cannot take new Team work — pass an active Member of this Workspace, or 'human'.`)
  }
  const hex = trimmed.replace(/^member:/u, '').toLowerCase()
  if (/^[0-9a-f]{6,}$/u.test(hex)) {
    const scopedMatches = scoped.filter(status => status.member.memberId.slice('member:'.length).toLowerCase().startsWith(hex))
    if (scopedMatches.length === 1) return scopedMatches[0]!.member.memberId
    const matches = scopedMatches.length > 1
      ? scopedMatches
      : all.filter(status => status.member.memberId.slice('member:'.length).toLowerCase().startsWith(hex))
    if (matches.length === 1) return matches[0]!.member.memberId
    if (matches.length > 1) {
      const candidates = matches.map(status => status.member.memberId).join(', ')
      throw new Error(`${trimmed} matches ${matches.length} Members (${candidates}) — ${recoveryFor('ambiguous_ref').sentence({ refused: trimmed })}`)
    }
  }
  // Leave final validation of branded refs to the Host, which knows the operation's membership scope.
  if (trimmed.startsWith('member:')) return trimmed as AgentTeamMemberId
  throw new Error(`${trimmed} names no Member — pass a memberRef, an @Handle, a unique 6+ hex prefix, or 'human'. ${recoveryFor('unknown_ref').sentence({ refused: trimmed })}`)
}
