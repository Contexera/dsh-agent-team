import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  AgentTeamClientMemberStatus,
  AgentTeamProjectRef,
  AgentTeamTaskBoardItem,
  AgentTeamView,
} from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamConversationProps } from './slots.ts'
import { presenceDotState, presenceLabel, presenceText } from './TeamPresenceDot.tsx'
import { TeamStateDot } from './TeamStateDot.tsx'
import { TeamTemplateDialog } from './TeamTemplateDialog.tsx'
import { taskActionLabel } from './team-formatters.ts'
import { plainGist } from './text-gist.ts'
import { collaborationTemplatesForLocale, type CollaborationTemplateId } from './team-templates.ts'
import css from './conversation.module.css'
import styles from './workspace-overview.module.css'

type OverviewProps = Pick<TeamConversationProps,
  'loadProjects' | 'loadMembers' | 'loadTaskBoard' | 'loadModels' | 'addMember' | 'createProject' | 'addProjectOwner'
  | 'subscribeChanges' | 'selectProject' | 'selectThread' | 'selectManager' | 'openMemberSession' | 't'> & {
  readonly workspaceId: WorkspaceId
  readonly workspaceTitle: string
}

function rosterOf(entries: readonly AgentTeamClientMemberStatus[]) {
  return entries.filter(entry => entry.member.state === 'enabled' || entry.member.state === 'suspended')
}

const PREVIEW_SIZE = 3

function PendingTasks({ open, selectThread, t }: Pick<OverviewProps, 'selectThread' | 't'> & {
  open: readonly AgentTeamTaskBoardItem[]
}) {
  const [expanded, setExpanded] = useState(false)
  const pending = open.filter(item => item.nextAction !== undefined)
  if (pending.length === 0) return null
  const title = t('taskBoardPending', { count: pending.length })
  return <section className={styles.sectionBlock} aria-label={title}>
    <header className={styles.sectionHeader}>
      <h2>{title}</h2>
      {pending.length > PREVIEW_SIZE && <Button size="sm" aria-expanded={expanded} onClick={() => { setExpanded(!expanded) }}>
        {expanded ? t('workspaceOverviewLess') : t('workspaceOverviewMore', { count: pending.length - PREVIEW_SIZE })}
      </Button>}
    </header>
    <div className={styles.pendingList}>
      {(expanded ? pending : pending.slice(0, PREVIEW_SIZE)).map(item =>
        <button key={item.task.taskRef} type="button" className={styles.pendingRow}
          onClick={() => { selectThread(item.threadRef, item.projectRef, item.task.taskRef, item.taskNumber) }}>
          <span className={styles.action}>{taskActionLabel(item, t)}</span>
          <strong className={styles.entityTitle}>{plainGist(item.subject)}</strong>
          <span className={styles.taskContext}>{item.projectName} #{item.taskNumber}</span>
        </button>)}
    </div>
  </section>
}

function WorkspaceDirectory({ view, roster, open, selectProject, openMemberSession, t }: Pick<OverviewProps, 'selectProject' | 'openMemberSession' | 't'> & {
  view: AgentTeamView
  roster: readonly AgentTeamClientMemberStatus[]
  open: readonly AgentTeamTaskBoardItem[] | undefined
}) {
  const handles = new Map(roster.map(({ member }) => [member.memberId, member.handle.replace(/^@/, '')]))
  const owners = new Map<AgentTeamProjectRef, string[]>()
  for (const owner of view.owners ?? []) {
    const handle = handles.get(owner.memberId)
    if (handle === undefined) continue
    const list = owners.get(owner.projectRef) ?? []
    list.push(`@${handle}`)
    owners.set(owner.projectRef, list)
  }
  const counts = new Map<AgentTeamProjectRef, number>()
  for (const item of open ?? []) counts.set(item.projectRef, (counts.get(item.projectRef) ?? 0) + 1)

  return <div className={styles.columns}>
    <section className={styles.sectionBlock} aria-label={t('workspaceOverviewProjectsTitle')}>
      <header className={styles.sectionHeader}><h2>{t('workspaceOverviewProjectsTitle')}</h2></header>
      {view.projects.length === 0 && <p className={styles.emptyHint}>{t('workspaceOverviewProjectsEmpty')}</p>}
      <div className={styles.cardList}>
        {view.projects.map(project => {
          const names = owners.get(project.projectRef)
          const count = counts.get(project.projectRef)
          return <button key={project.projectRef} type="button" className={styles.entityCard}
            data-team-overview-project={project.projectRef}
            aria-label={t('workspaceOverviewOpenProject', { name: project.name })}
            onClick={() => { selectProject(project.projectRef) }}>
            <span className={styles.entityTitleRow}>
              <strong className={styles.entityTitle}>#{project.name}</strong>
              {count !== undefined && <span className={styles.meta}>{t('workspaceOverviewProjectOpenTasks', { open: count })}</span>}
            </span>
            {project.description && <span className={styles.entityDesc}>{project.description}</span>}
            <span className={styles.entityFoot}>{names
              ? t('workspaceOverviewProjectOwners', { owners: names.join(t('nameListSeparator')) })
              : t('workspaceOverviewProjectNoAgentOwner')}</span>
          </button>
        })}
      </div>
    </section>
    <section className={styles.sectionBlock} aria-label={t('workspaceOverviewAgentsTitle')}>
      <header className={styles.sectionHeader}><h2>{t('workspaceOverviewAgentsTitle')}</h2></header>
      {roster.length === 0 && <p className={styles.emptyHint}>{t('workspaceOverviewAgentsEmpty')}</p>}
      <div className={styles.cardList}>
        {roster.map(status => {
          const { member, workspaceIds } = status
          const handle = handles.get(member.memberId)!
          return <button key={member.memberId} type="button" className={styles.entityCard}
            data-team-overview-agent={member.memberId}
            aria-label={t('workspaceOverviewOpenAgent', { name: handle })}
            disabled={status.availability !== 'active'}
            onClick={() => { openMemberSession(member.sessionId) }}>
            <span className={styles.entityTitleRow}>
              <span className={styles.agentHandleGroup}>
                <TeamStateDot size={8} state={presenceDotState(status.presence)} />
                <strong className={styles.entityTitle}>@{handle}</strong>
              </span>
              <span className={styles.meta} title={presenceLabel(status, t)}>
                {workspaceIds.length > 1 && <span className={styles.sharedPill}>{t('agentSharedWorkspacesBadge', { count: workspaceIds.length })}</span>}
                {presenceText(status.presence, t)}
              </span>
            </span>
            {member.description && <span className={styles.entityDesc}>{member.description}</span>}
          </button>
        })}
      </div>
    </section>
  </div>
}

function TemplateGallery({ choose, t }: Pick<OverviewProps, 't'> & { choose: (id: CollaborationTemplateId) => void }) {
  return <section className={styles.templatesSection} aria-label={t('workspaceOverviewTemplatesTitle')} data-team-templates-gallery>
    <header className={styles.templatesHeader}>
      <h2>{t('workspaceOverviewTemplatesTitle')}</h2>
      <p>{t('workspaceOverviewTemplatesSubtitle')}</p>
    </header>
    <div className={styles.templateGrid}>
      {collaborationTemplatesForLocale(t('localeCode')).map(item =>
        <button key={item.id} type="button" className={styles.templateCard} data-team-template-card={item.id}
          onClick={() => { choose(item.id) }}>
          <strong className={styles.entityTitle}>{item.title}</strong>
          <span className={styles.templateTagline}>{item.tagline}</span>
          <span className={styles.templateCardFoot}>
            <span>{t('workspaceTemplatePreviewMeta', { members: item.members.length, projects: item.projects.length })}</span>
            <span className={styles.templateActionLabel}>{t('workspaceTemplateUse')}</span>
          </span>
        </button>)}
    </div>
    <p className={styles.manualHint}>{t('workspaceOverviewNewProjectHint')}</p>
  </section>
}

export function TeamWorkspaceOverview({
  workspaceId, workspaceTitle, loadProjects, loadMembers, loadTaskBoard, loadModels, addMember, createProject,
  addProjectOwner, subscribeChanges, selectProject, selectThread, selectManager, openMemberSession, t,
}: OverviewProps) {
  const [view, setView] = useState<AgentTeamView>()
  const [members, setMembers] = useState<readonly AgentTeamClientMemberStatus[]>()
  const [open, setOpen] = useState<readonly AgentTeamTaskBoardItem[]>()
  const [boardError, setBoardError] = useState<string>()
  const [projectError, setProjectError] = useState<string>()
  const [memberError, setMemberError] = useState<string>()
  const [template, setTemplate] = useState<CollaborationTemplateId>()
  const workspaceSeq = useRef(0)
  const rosterSeq = useRef(0)

  // Presence wakes can overtake the roster read without invalidating the board or Project list.
  const readRoster = useCallback(async () => {
    const seq = ++rosterSeq.current
    try {
      const result = await loadMembers({ workspaceId })
      if (seq !== rosterSeq.current) return
      if (!result.ok) throw new Error(result.error.message)
      setMembers(rosterOf(result.value))
      setMemberError(undefined)
    } catch (cause) {
      if (seq === rosterSeq.current) setMemberError(cause instanceof Error ? cause.message : String(cause))
    }
  }, [loadMembers, workspaceId])

  const refresh = useCallback(async () => {
    const seq = ++workspaceSeq.current
    void readRoster()
    const [projects, board] = await Promise.allSettled([
      Promise.resolve().then(() => loadProjects({ workspaceId, limit: 1 })),
      Promise.resolve().then(() => loadTaskBoard({ workspaceId, finishedLimit: 1 })),
    ])
    if (seq !== workspaceSeq.current) return
    if (projects.status === 'rejected') setProjectError(projects.reason instanceof Error ? projects.reason.message : String(projects.reason))
    else if (!projects.value.ok) setProjectError(projects.value.error.message)
    else {
      setView(projects.value.value)
      setProjectError(undefined)
    }
    if (board.status === 'rejected') {
      setOpen(undefined)
      setBoardError(board.reason instanceof Error ? board.reason.message : String(board.reason))
    } else {
      setOpen(board.value.ok ? board.value.value.open : undefined)
      setBoardError(board.value.ok ? undefined : board.value.error.message)
    }
  }, [workspaceId, loadProjects, loadTaskBoard, readRoster])

  useEffect(() => {
    void refresh()
    const workspace = subscribeChanges({ kind: 'workspace', workspaceId }, update => {
      if (update.type === 'changed') void refresh()
      else {
        workspaceSeq.current += 1
        setBoardError(update.message)
        setOpen(undefined)
      }
    })
    const presence = subscribeChanges({ kind: 'presence', workspaceId }, update => {
      if (update.type === 'changed') void readRoster()
    })
    return () => {
      workspaceSeq.current += 1
      rosterSeq.current += 1
      workspace()
      presence()
    }
  }, [subscribeChanges, workspaceId, refresh, readRoster])

  const loaded = view !== undefined && members !== undefined
  const catalogError = projectError ?? memberError
  const problem = boardError ?? (catalogError && loaded ? t('workspaceOverviewRefreshFailed') : catalogError)
  const isEmpty = loaded && !view.projects.length && !members.length
  const subtitle = !loaded ? undefined : isEmpty
    ? (problem === undefined ? t('workspaceOverviewEmptyHint') : undefined)
    : t(open?.length ? 'workspaceOverviewStats' : 'workspaceOverviewStatsWithoutBoard', {
      projects: view.projects.length, members: members.length, openTasks: open?.length ?? 0,
    })

  return <main className={css.surface} data-team-conversation data-team-workspace-overview>
    <div className={`${css.surfaceHeader} ${css.surfaceHeaderStacked}`}>
      <header className={css.headerRow}>
        <div className={css.headerCopy}>
          <h1>{workspaceTitle}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className={css.headerActions}>
          {loaded && !isEmpty && <Button size="sm" variant="outline" onClick={() => { setTemplate('solo-owner-workers') }}>
            {t('workspaceTemplatesButton')}
          </Button>}
          <Button size="sm" variant="primary" onClick={() => { selectManager() }}>{t('workspaceOverviewOpenManager')}</Button>
        </div>
      </header>
    </div>
    <section className={styles.body}>
      <div className={styles.content}>
        {problem !== undefined && <div className={styles.sectionHeader}>
          <p className={css.error} role="alert" title={catalogError}>{problem}</p>
          <Button size="sm" variant="outline" onClick={() => { void refresh() }}>{t('retry')}</Button>
        </div>}
        {!loaded && !problem && <div className={css.emptySurface}>
          <p className={css.loadingState}><span className={css.loadingMark} aria-hidden="true" />{t('workspaceOverviewLoading')}</p>
        </div>}
        {open && <PendingTasks open={open} selectThread={selectThread} t={t} />}
        {loaded && !isEmpty && <WorkspaceDirectory view={view} roster={members} open={open}
          selectProject={selectProject} openMemberSession={openMemberSession} t={t} />}
        {isEmpty && problem === undefined && <TemplateGallery choose={setTemplate} t={t} />}
      </div>
    </section>
    {template && members && <TeamTemplateDialog initialTemplateId={template}
      workspaceId={workspaceId} roster={members} loadModels={loadModels} loadMembers={loadMembers}
      addMember={addMember} createProject={createProject} addProjectOwner={addProjectOwner}
      onCommitted={firstProjectRef => { if (firstProjectRef) selectProject(firstProjectRef); else void refresh() }}
      onClose={() => { setTemplate(undefined) }} t={t} />}
  </main>
}
