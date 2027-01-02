import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { AgentTeamAddMemberRequest, AgentTeamInbox } from '@contexera/dsh-agent-team/types'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { TeamSidebarProps } from './slots.ts'
import { TeamWorkspaceSelector } from './TeamWorkspaceSelector.tsx'
import { TeamAgentsPanel } from './TeamAgentsPanel.tsx'
import { TeamProjectsPanel } from './TeamProjectsPanel.tsx'
import { TeamWorkspaceSidebarLayout, type SidebarSection } from './TeamWorkspaceSidebarLayout.tsx'

/** A failed read keeps the last good total: it must never fold into zero and read as "no unread". Recovery overwrites the kept value. */
function mergeInboxTotals(
  results: readonly { readonly workspaceId: string; readonly result: RemoteResult<AgentTeamInbox> }[],
  previous: ReadonlyMap<string, number>,
): Map<string, number> {
  const totals = new Map<string, number>()
  for (const { workspaceId, result } of results) {
    totals.set(workspaceId, result.ok ? result.value.totalUnreadCount : previous.get(workspaceId) ?? 0)
  }
  return totals
}

export function TeamWorkspaceBrowser({ wide, expandSidebar, navigation, selectWorkspace, selectProject, selectInbox, selectBoard, selectManager, leaveTeam, t, useWorkspaces, loadMembers, loadInbox, subscribeChanges, subscribeReads, addMember, loadProjects, createProject, updateProject, archiveProject, addProjectOwner, removeProjectOwner, updateProjectOwner, humanIdentity, updateMember, recoverMember, recycleMember, archiveMember, joinWorkspace, leaveWorkspace, loadMemberImpact, loadModels, loadMemberReminders, loadExtraToolGrants, cancelMemberReminder, loadWorkerRuns, stopWorker, inspectWorker, openMemberSession }: TeamSidebarProps) {
  const navigationState = useSyncExternalStore(navigation.subscribe, navigation.getSnapshot, navigation.getSnapshot)
  const workspaces = useWorkspaces(state => state.items)
  const selected = navigationState.workspaceId
  const selectedExists = selected !== undefined && workspaces.some(workspace => workspace.workspaceId === selected)
  const selectedId = selectedExists ? selected : workspaces[0]?.workspaceId
  // Exactly one sidebar row carries aria-current='page': the open Project, else the selected Agent card while a Member Session
  // view is open, else the Workspace overview. The Inbox and Task board cards take the marker while their global page stands,
  // but not while an embedded Member Session covers it (the face stays the remembered one underneath).
  const managerIsCurrent = navigationState.manager === true
  const overviewIsCurrent = navigationState.projectRef === undefined && navigationState.memberSessionId === undefined && !managerIsCurrent && navigationState.inbox !== true && navigationState.board !== true
  const inboxIsCurrent = navigationState.inbox === true && navigationState.memberSessionId === undefined && !managerIsCurrent
  const boardIsCurrent = navigationState.board === true && navigationState.memberSessionId === undefined && !managerIsCurrent
  const [creatingAgents, setCreatingAgents] = useState<readonly AgentTeamAddMemberRequest[]>([])
  // Rail icons request expansion and name the section to reveal once wide.
  const [pendingSection, setPendingSection] = useState<SidebarSection>()
  const projectsRef = useRef<HTMLDivElement>(null)
  const agentsRef = useRef<HTMLDivElement>(null)
  // One scope-less subscription re-pulls each Workspace's unread total (limit 1) on every wake; same-burst wakes coalesce behind a short debounce.
  const [inboxTotal, setInboxTotal] = useState(0)
  // Kept across failed refreshes so the badge never folds an unread read into zero.
  const keptTotalsRef = useRef(new Map<string, number>())
  // The rail repeats it as the hover hint, the only place a reader meets the quantity without opening the page.
  const inboxLabel = inboxTotal > 0 ? t('inboxTitleWithCount', { count: inboxTotal }) : t('inboxTitle')
  useEffect(() => {
    let disposed = false
    let scheduled: ReturnType<typeof setTimeout> | undefined
    const refresh = async (): Promise<void> => {
      const results = await Promise.all(workspaces.map(async workspace => ({
        workspaceId: workspace.workspaceId,
        result: await loadInbox({ workspaceId: workspace.workspaceId, limit: 1 }),
      })))
      if (disposed) return
      const totals = mergeInboxTotals(results, keptTotalsRef.current)
      keptTotalsRef.current = totals
      setInboxTotal([...totals.values()].reduce((sum, total) => sum + total, 0))
    }
    const schedule = (): void => {
      if (scheduled !== undefined) return
      scheduled = setTimeout(() => { scheduled = undefined; void refresh() }, 200)
    }
    void refresh()
    const unsubscribe = subscribeChanges(undefined, update => {
      if (update.type === 'changed') schedule()
    })
    // Reads change no shared projection, so no changes wake fires; refresh the badge from every completed read.
    const unsubscribeReads = subscribeReads(schedule)
    return () => {
      disposed = true
      if (scheduled !== undefined) clearTimeout(scheduled)
      unsubscribe()
      unsubscribeReads()
    }
  }, [loadInbox, subscribeChanges, subscribeReads, workspaces])

  useEffect(() => {
    // The Inbox and Task board pages are global and need no selected Workspace, so the
    // auto-select must not yank the seat back to a Workspace overview.
    if (navigationState.inbox === true || navigationState.board === true || navigationState.manager === true) return
    if (navigationState.mode === 'team' && selectedId !== undefined && selectedId !== selected) {
      selectWorkspace(selectedId)
    }
  }, [navigationState.inbox, navigationState.board, navigationState.manager, navigationState.mode, selected, selectedId, selectWorkspace])

  useEffect(() => {
    if (!wide || pendingSection === undefined) return
    const node = pendingSection === 'agents' ? agentsRef.current : projectsRef.current
    setPendingSection(undefined)
    queueMicrotask(() => { node?.querySelector<HTMLButtonElement>('button')?.focus() })
  }, [wide, pendingSection])

  return <TeamWorkspaceSidebarLayout
    wide={wide} expandSidebar={expandSidebar} selectInbox={selectInbox} selectBoard={selectBoard} selectManager={selectManager} leaveTeam={leaveTeam} t={t}
    inboxTotal={inboxTotal} inboxLabel={inboxLabel} inboxIsCurrent={inboxIsCurrent} boardIsCurrent={boardIsCurrent} managerIsCurrent={managerIsCurrent}
    onExpandSection={section => { setPendingSection(section); expandSidebar() }}
    workspaceSelector={<TeamWorkspaceSelector workspaces={workspaces} selectedId={selectedId} current={overviewIsCurrent} onSelect={selectWorkspace} t={t} />}
    panels={selectedId === undefined ? undefined : {
      projectsRef,
      agentsRef,
      projects: <TeamProjectsPanel key={selectedId} workspaceId={selectedId} loadMembers={loadMembers} loadProjects={loadProjects} subscribeChanges={subscribeChanges} createProject={createProject} updateProject={updateProject} archiveProject={archiveProject} addProjectOwner={addProjectOwner} removeProjectOwner={removeProjectOwner} updateProjectOwner={updateProjectOwner} humanIdentity={humanIdentity} creatingAgents={creatingAgents.filter(request => request.workspaceId === selectedId)} {...(navigationState.memberSessionId !== undefined || managerIsCurrent || navigationState.projectRef === undefined ? {} : { selectedProjectRef: navigationState.projectRef })} selectProject={selectProject} t={t} />,
      agents: <TeamAgentsPanel key={selectedId} workspaceId={selectedId} workspaces={workspaces} loadMembers={loadMembers} subscribeChanges={subscribeChanges} addMember={addMember} updateMember={updateMember} recoverMember={recoverMember} recycleMember={recycleMember} archiveMember={archiveMember} joinWorkspace={joinWorkspace} leaveWorkspace={leaveWorkspace} loadMemberImpact={loadMemberImpact} loadModels={loadModels} loadMemberReminders={loadMemberReminders} loadExtraToolGrants={loadExtraToolGrants} cancelMemberReminder={cancelMemberReminder} loadWorkerRuns={loadWorkerRuns} stopWorker={stopWorker} inspectWorker={inspectWorker} {...(navigationState.memberSessionId === undefined ? {} : { memberSessionId: navigationState.memberSessionId })} openMemberSession={openMemberSession} selectManager={selectManager} onCreatingChange={(request, creating) => { setCreatingAgents(current => creating ? [...current.filter(item => item.requestId !== request.requestId), request] : current.filter(item => item.requestId !== request.requestId)) }} t={t} />,
    }}
  />
}
