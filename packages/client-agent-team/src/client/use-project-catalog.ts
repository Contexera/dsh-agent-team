import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentTeamAddMemberRequest, AgentTeamClientMemberStatus, AgentTeamView } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { TeamSidebarProps } from './slots.ts'

type ProjectCatalogReads = Pick<TeamSidebarProps, 'loadMembers' | 'loadProjects' | 'subscribeChanges'> & {
  readonly workspaceId: WorkspaceId
  readonly creatingAgents: readonly AgentTeamAddMemberRequest[]
}

export function useProjectCatalog({ workspaceId, loadMembers, loadProjects, subscribeChanges, creatingAgents }: ProjectCatalogReads) {
  const [view, setView] = useState<AgentTeamView>()
  const [members, setMembers] = useState<readonly AgentTeamClientMemberStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [savedRefreshFailed, setSavedRefreshFailed] = useState(false)
  const creatingKey = creatingAgents.map(request => request.requestId).join(',')
  const previousCreatingKey = useRef(creatingKey)
  const loadedRef = useRef(false)
  const mountedRef = useRef(false)
  const editAwaitingRefresh = useRef(false)
  // Three wake sources can overlap; only the newest issuance applies.
  const refreshSequenceRef = useRef(0)
  const refresh = useCallback(async () => {
    const sequence = refreshSequenceRef.current + 1
    refreshSequenceRef.current = sequence
    if (!loadedRef.current) setLoading(true)
    // Start each read inside allSettled so a synchronous Remote failure cannot hide the other leg's result.
    const [projectRead, memberRead] = await Promise.allSettled([
      Promise.resolve().then(() => loadProjects({ workspaceId, limit: 1 })),
      Promise.resolve().then(() => loadMembers({ workspaceId })),
    ])
    // A panel the user already left changes nothing; the key-remounted successor owns the state.
    if (!mountedRef.current || sequence !== refreshSequenceRef.current) return
    const projectResult = projectRead.status === 'fulfilled' ? projectRead.value : undefined
    const memberResult = memberRead.status === 'fulfilled' ? memberRead.value : undefined
    // The roster and catalog legs have independent freshness; one leg's failure must not freeze the other's landed value.
    if (projectResult?.ok === true) {
      setView(projectResult.value)
      loadedRef.current = true
    }
    if (memberResult?.ok === true) {
      const visibleMembers = memberResult.value.filter(status => status.member.state !== 'inactive' && status.member.state !== 'archived')
      setMembers(visibleMembers)
    }
    const failure = (read: PromiseSettledResult<unknown>, result: { readonly ok: boolean; readonly error?: { readonly message: string } } | undefined): string | undefined => {
      if (read.status === 'rejected') return read.reason instanceof Error ? read.reason.message : String(read.reason)
      return result?.ok === false ? result.error?.message : undefined
    }
    const projectError = failure(projectRead, projectResult)
    const memberError = failure(memberRead, memberResult)
    const readError = projectError ?? memberError
    setError(readError)
    const failed = readError !== undefined
    if (!failed) editAwaitingRefresh.current = false
    setSavedRefreshFailed(failed && editAwaitingRefresh.current)
    setLoading(false)
  }, [loadProjects, loadMembers, workspaceId])
  const refreshAfterCommit = useCallback(() => {
    editAwaitingRefresh.current = true
    return refresh()
  }, [refresh])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      refreshSequenceRef.current += 1
    }
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => subscribeChanges({ kind: 'workspace', workspaceId }, update => {
    if (update.type === 'failed') {
      setError(update.message)
      setSavedRefreshFailed(editAwaitingRefresh.current)
      return
    }
    void refresh()
  }), [subscribeChanges, refresh, workspaceId])
  useEffect(() => {
    if (previousCreatingKey.current === creatingKey) return
    previousCreatingKey.current = creatingKey
    void refresh()
  }, [creatingKey, refresh])

  return { view, members, loading, error, setError, savedRefreshFailed, setSavedRefreshFailed, refresh, refreshAfterCommit }
}
