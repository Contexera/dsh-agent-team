import { useMemo, useRef, useState } from 'react'
import type { AgentTeamAddMemberRequest, AgentTeamCreateProjectRequest, AgentTeamMemberId, AgentTeamProjectRef } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { IconPlusOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamSidebarProps } from './slots.ts'
import { SortableRow, useSidebarRowDrag } from './sidebar-drag.tsx'
import { moveSidebarItem, useSidebarOrder } from './sidebar-order.ts'
import { useSidebarSectionOpen, setSidebarSectionOpen } from './sidebar-sections.ts'
import { mintRequestId } from './requests.ts'
import { ProjectRow } from './TeamSidebarProjectRow.tsx'
import { useProjectCatalog } from './use-project-catalog.ts'
import { TeamSidebarSection } from './TeamSidebarSection.tsx'
import { TeamProjectCreateDialog } from './TeamProjectCreateDialog.tsx'
import css from './sidebar.module.css'

const EMPTY_RESPONSIBILITIES: ReadonlyMap<AgentTeamMemberId, string> = new Map()

interface TeamProjectsPanelProps {
  readonly workspaceId: WorkspaceId
  readonly loadMembers: TeamSidebarProps['loadMembers']
  readonly loadProjects: TeamSidebarProps['loadProjects']
  readonly subscribeChanges: TeamSidebarProps['subscribeChanges']
  readonly createProject: TeamSidebarProps['createProject']
  readonly updateProject: TeamSidebarProps['updateProject']
  readonly archiveProject: TeamSidebarProps['archiveProject']
  readonly addProjectOwner: TeamSidebarProps['addProjectOwner']
  readonly removeProjectOwner: TeamSidebarProps['removeProjectOwner']
  readonly updateProjectOwner: TeamSidebarProps['updateProjectOwner']
  readonly humanIdentity: TeamSidebarProps['humanIdentity']
  readonly creatingAgents: readonly AgentTeamAddMemberRequest[]
  readonly selectedProjectRef?: AgentTeamProjectRef
  readonly selectProject: TeamSidebarProps['selectProject']
  readonly t: TeamSidebarProps['t']
}

export function TeamProjectsPanel(props: TeamProjectsPanelProps) {
  const { workspaceId, loadMembers, loadProjects, subscribeChanges, createProject, updateProject, creatingAgents, selectedProjectRef, selectProject, t } = props
  const { view, members, loading, error, setError, savedRefreshFailed, setSavedRefreshFailed, refresh, refreshAfterCommit } =
    useProjectCatalog({ workspaceId, loadMembers, loadProjects, subscribeChanges, creatingAgents })
  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [mutating, setMutating] = useState(false)
  const [pendingCreate, setPendingCreate] = useState<AgentTeamCreateProjectRequest>()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const projectRefs = useMemo(() => view?.projects.map(project => project.projectRef) ?? [], [view])
  const orderedProjectRefs = useSidebarOrder(workspaceId, 'projects', projectRefs)
  const orderedProjects = useMemo(() => {
    const byRef = new Map((view?.projects ?? []).map(project => [project.projectRef, project]))
    return orderedProjectRefs.map(projectRef => byRef.get(projectRef)).filter(project => project !== undefined)
  }, [orderedProjectRefs, view])
  const applyMove = (movedRef: AgentTeamProjectRef, targetRef: AgentTeamProjectRef, marker: 'before' | 'after'): void => {
    void moveSidebarItem(workspaceId, 'projects', orderedProjectRefs, movedRef, targetRef, marker)
  }
  const drag = useSidebarRowDrag({ refs: orderedProjectRefs, onCommit: applyMove })
  const sectionOpen = useSidebarSectionOpen(workspaceId, 'projects')

  const ownership = useMemo(() => {
    const byProject = new Map<AgentTeamProjectRef, Set<AgentTeamMemberId>>()
    for (const item of view?.owners ?? []) {
      const ids = byProject.get(item.projectRef) ?? new Set<AgentTeamMemberId>()
      ids.add(item.memberId)
      byProject.set(item.projectRef, ids)
    }
    return byProject
  }, [view])

  // The same projection rows that name the owners carry what each answers for,
  // so the list and its text can never disagree about who owns what.
  const responsibilities = useMemo(() => {
    const byProject = new Map<AgentTeamProjectRef, Map<AgentTeamMemberId, string>>()
    for (const item of view?.owners ?? []) {
      if (item.responsibility === undefined) continue
      const byMember = byProject.get(item.projectRef) ?? new Map<AgentTeamMemberId, string>()
      byMember.set(item.memberId, item.responsibility)
      byProject.set(item.projectRef, byMember)
    }
    return byProject
  }, [view])

  const closeForm = () => {
    if (mutating) return
    setFormOpen(false)
    queueMicrotask(() => { triggerRef.current?.focus() })
  }

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutating || name.trim() === '') return
    const payload = { workspaceId, name: name.trim(), description: description.trim() }
    const samePending = pendingCreate !== undefined && pendingCreate.workspaceId === payload.workspaceId
      && pendingCreate.name === payload.name && pendingCreate.description === payload.description
    const request: AgentTeamCreateProjectRequest = samePending ? pendingCreate : {
      requestId: mintRequestId(), ...payload,
    }
    setPendingCreate(request)
    setMutating(true)
    setError(undefined)
    setSavedRefreshFailed(false)
    try {
      const result = await createProject(request)
      if (result.ok) {
        setPendingCreate(undefined)
        setName('')
        setDescription('')
        setFormOpen(false)
        await refresh()
        queueMicrotask(() => { triggerRef.current?.focus() })
      } else {
        setError(result.error.message)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setMutating(false)
    }
  }

  return (
    <div className={css.panel}>
      <TeamProjectCreateDialog
        open={formOpen} name={name} description={description} mutating={mutating} error={error}
        onClose={closeForm} onSubmit={submit} t={t}
        onNameChange={value => { setName(value); setPendingCreate(undefined) }}
        onDescriptionChange={value => { setDescription(value); setPendingCreate(undefined) }}
      />
      <TeamSidebarSection
        title={t('projects')}
        help={{ label: t('projectHelpLabel'), body: t('projectHelp') }}
        open={sectionOpen}
        onToggle={open => { setSidebarSectionOpen(workspaceId, 'projects', open) }}
        actions={(
          <Tooltip label={t('addProject')} delayMs={500}>
            <button ref={triggerRef} type="button" className={css.iconButton} aria-label={t('addProject')} onClick={() => { setError(undefined); setSavedRefreshFailed(false); setFormOpen(true) }}>
              <IconPlusOutlineRegular size={14} />
            </button>
          </Tooltip>
        )}
      >
        {loading && view === undefined && <p className={css.emptyState}>{t('loadingProjects')}</p>}
        {/* A standing error overrides the empty claim, so a failed load does not also read as "no projects yet". */}
        {!loading && error === undefined && view !== undefined && view.projects.length === 0 && <p className={css.emptyState}>{t('emptyProjects')}</p>}
        <div className={css.projectList}>
          {orderedProjects.map(project => (
              <SortableRow key={project.projectRef} drag={drag} orderKey={project.projectRef}>
                <ProjectRow
                  project={project}
                  members={members}
                  ownerIds={ownership.get(project.projectRef) ?? new Set<AgentTeamMemberId>()}
                  responsibilities={responsibilities.get(project.projectRef) ?? EMPTY_RESPONSIBILITIES}
                  addProjectOwner={props.addProjectOwner}
                  removeProjectOwner={props.removeProjectOwner}
                  updateProjectOwner={props.updateProjectOwner}
                  humanIdentity={props.humanIdentity}
                  selected={selectedProjectRef === project.projectRef}
                  updateProject={updateProject}
                  archiveProject={props.archiveProject}
                  onCommitted={refresh}
                  onEditCommitted={refreshAfterCommit}
                  selectProject={selectProject}
                  t={t}
                />
              </SortableRow>
          ))}
        </div>
      </TeamSidebarSection>
      {!formOpen && error !== undefined && (
        <div className={css.retryError} role="alert">
          <span>{savedRefreshFailed ? t('editSavedRefreshFailed', { message: error }) : error}</span>
          <button type="button" className={css.textButton} disabled={mutating} onClick={() => { void refresh() }}>{savedRefreshFailed ? t('editRefreshRetry') : t('retry')}</button>
        </div>
      )}
    </div>
  )
}
