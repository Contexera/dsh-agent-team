import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { AgentTeamClientMemberStatus, AgentTeamJoinWorkspaceRequest } from '@contexera/dsh-agent-team/types'
import type { TeamSidebarProps } from './slots.ts'
import type { TeamWorkspaceChoice } from './TeamWorkspaceSelector.tsx'
import { TeamMemberIdentity } from './TeamMemberRow.tsx'
import { mintRequestId } from './requests.ts'
import css from './create.module.css'

/** Order a Member's Workspaces with its immutable creation Workspace first, labeled by title when known. */
export function formatMemberWorkspaces(
  status: AgentTeamClientMemberStatus,
  workspaces: readonly TeamWorkspaceChoice[],
  t: TeamSidebarProps['t'],
): string {
  const titles = new Map(workspaces.map(workspace => [workspace.workspaceId, workspace.title]))
  const ordered = [
    ...(status.workspaceIds.includes(status.member.workspaceId) ? [status.member.workspaceId] : []),
    ...status.workspaceIds.filter(id => id !== status.member.workspaceId),
  ]
  const labels = ordered.map(id => {
    const name = titles.get(id) ?? id
    return id === status.member.workspaceId ? t('importAgentHomeWorkspace', { name }) : name
  })
  return labels.join(t('nameListSeparator'))
}

export function TeamAgentImport({ workspaceId, workspaces, existingHandles, loadMembers, joinWorkspace, onCopySetup, onJoined, onPending, t }: {
  readonly workspaceId: WorkspaceId
  readonly workspaces: readonly TeamWorkspaceChoice[]
  readonly existingHandles: ReadonlySet<string>
  readonly loadMembers: TeamSidebarProps['loadMembers']
  readonly joinWorkspace: TeamSidebarProps['joinWorkspace']
  readonly onCopySetup: (status: AgentTeamClientMemberStatus) => void
  readonly onJoined: () => Promise<void>
  readonly onPending: (pending: boolean) => void
  readonly t: TeamSidebarProps['t']
}) {
  const [members, setMembers] = useState<readonly AgentTeamClientMemberStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState<string>()
  const retry = useRef<AgentTeamJoinWorkspaceRequest>(undefined)
  const busy = useRef(false)
  const generation = useRef(0)
  const load = useCallback(async () => {
    const current = ++generation.current
    setLoading(true)
    setError(undefined)
    try {
      const result = await loadMembers({})
      if (current !== generation.current) return
      if (!result.ok) throw new Error(result.error.message)
      setMembers(result.value.filter(status => (status.member.state === 'enabled' || status.member.state === 'suspended') && !status.workspaceIds.includes(workspaceId)))
    } catch (cause) {
      if (current === generation.current) setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      if (current === generation.current) setLoading(false)
    }
  }, [loadMembers, workspaceId])
  useEffect(() => { void load(); return () => { generation.current++ } }, [load])
  const originById = useMemo(() => new Map(members.map(status => [
    status.member.memberId,
    formatMemberWorkspaces(status, workspaces, t),
  ])), [members, workspaces, t])
  const join = async (status: AgentTeamClientMemberStatus) => {
    if (busy.current) return
    busy.current = true
    setPending(status.member.memberId)
    onPending(true)
    setError(undefined)
    const request = retry.current?.memberId === status.member.memberId ? retry.current : {
      requestId: mintRequestId(), workspaceId, memberId: status.member.memberId,
    }
    retry.current = request
    try {
      const result = await joinWorkspace(request)
      if (!result.ok) throw new Error(result.error.message)
      await onJoined()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      busy.current = false
      setPending(undefined)
      onPending(false)
    }
  }
  return <div className={css.form}>
    <p className={css.notice}>{t('importAgentNotice')}</p>
    {loading && <p className={css.state} role="status">{t('loadingAgents')}</p>}
    {!loading && error === undefined && members.length === 0 && <p className={css.state}>{t('emptyImportAgents')}</p>}
    {!loading && members.length > 0 && <div className={css.roster}>
      {members.map(status => {
        const handle = status.member.handle.replace(/^@/, '')
        const conflict = existingHandles.has(handle.normalize('NFKC').trim().toLowerCase())
        const origin = originById.get(status.member.memberId) ?? status.member.workspaceId
        return <div key={status.member.memberId} className={css.importRow} data-team-member-row>
          <TeamMemberIdentity status={status} t={t} />
          <p className={css.importOrigin}>{t('importAgentFrom', { workspaces: origin })}</p>
          {conflict && <p className={css.importConflict}>{t('importAgentHandleConflict', { name: handle })}</p>}
          <div className={css.importActions}>
            <Button size="sm" variant="ghost" disabled={pending !== undefined} aria-label={t('copyAgentSetupLabel', { name: handle })} onClick={() => { onCopySetup(status) }}>
              {t('copyAgentSetup')}
            </Button>
            <Button size="sm" variant="outline" disabled={pending !== undefined || conflict} title={conflict ? t('importAgentHandleConflict', { name: handle }) : undefined} onClick={() => { void join(status) }}>
              {pending === status.member.memberId ? t('importingAgent') : t('importAgent')}
            </Button>
          </div>
        </div>
      })}
    </div>}
    {error !== undefined && <div className={css.failure} role="alert"><p className={css.error}>{error}</p><Button disabled={pending !== undefined} variant="outline" onClick={() => { void load() }}>{t('retry')}</Button></div>}
  </div>
}
