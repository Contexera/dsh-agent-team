import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { AgentTeamProjectRef, AgentTeamMemberId, AgentTeamTaskRef, AgentTeamThreadRef } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamConversationProps } from './slots.ts'
import type { TeamDiscussionAnchor } from './navigation.ts'
import type { TeamDraftStore } from './drafts.ts'
import { TeamMainStream } from './TeamMainStream.tsx'
import { TeamSubscriptionsTab } from './TeamSubscriptionsTab.tsx'
import { TeamProjectPanel } from './TeamProjectPanel.tsx'
import { resolvePanelWidth, readPanelWidthPreference } from './panel-width.ts'
import type { TeamAvatarHuman } from './TeamAvatarStack.tsx'
import { TeamProjectBoard } from './TeamTaskBoardView.tsx'
import { hostTaskRefLookup, jumpToTaskThread } from './refs.ts'
import { hostThreadRefLookup, jumpToThread, resolvedThreadDestination } from './refs.ts'
import { rosterProjectName, rosterMember } from './refs.ts'
import { useTeamProjectReads } from './use-team-project-reads.ts'
import projectCss from './project.module.css'
import css from './conversation.module.css'

interface TeamProjectPageProps {
  readonly workspaceId: WorkspaceId
  readonly projectRef: AgentTeamProjectRef
  readonly humanName: string
  readonly humanAvatarUrl?: string | undefined
  readonly loadProjects: TeamConversationProps['loadProjects']
  readonly subscribeChanges: TeamConversationProps['subscribeChanges']
  readonly loadMembers: TeamConversationProps['loadMembers']
  readonly loadInbox: TeamConversationProps['loadInbox']
  readonly loadTaskBoard: TeamConversationProps['loadTaskBoard']
  readonly loadSubscriptions: TeamConversationProps['loadSubscriptions']
  readonly loadSubscriptionLogs: TeamConversationProps['loadSubscriptionLogs']
  readonly pauseSubscription: TeamConversationProps['pauseSubscription']
  readonly resumeSubscription: TeamConversationProps['resumeSubscription']
  readonly deleteSubscription: TeamConversationProps['deleteSubscription']
  readonly drafts: TeamDraftStore
  readonly getAttachment: TeamConversationProps['getAttachment']
  readonly openAttachment?: TeamConversationProps['openAttachment']
  readonly loadAttachmentApplications?: TeamConversationProps['loadAttachmentApplications']
  readonly putAttachment: TeamConversationProps['putAttachment']
  readonly postMainMessage: TeamConversationProps['postMainMessage']
  readonly startThread: TeamConversationProps['startThread']
  readonly readMainStream: TeamConversationProps['readMainStream']
  readonly mainStreamHistory: TeamConversationProps['mainStreamHistory']
  readonly readThread: TeamConversationProps['readThread']
  readonly loadThreadHistory: TeamConversationProps['loadThreadHistory']
  readonly threadObservations: TeamConversationProps['threadObservations']
  readonly reply: TeamConversationProps['reply']
  readonly promoteThread: TeamConversationProps['promoteThread']
  readonly changeAttention: TeamConversationProps['changeAttention']
  readonly selectThread: TeamConversationProps['selectThread']
  readonly selectDiscussion: TeamConversationProps['selectDiscussion']
  readonly closeDiscussion: TeamConversationProps['closeDiscussion']
  readonly selectProject: TeamConversationProps['selectProject']
  /** The open discussion panel, from the persisted navigation fact; a reload reopens the same panel. */
  readonly discussionRef?: AgentTeamThreadRef | undefined
  /** Why that panel was opened, so an Inbox entry lands on its first unread Message naming the Human. */
  readonly discussionAnchor?: TeamDiscussionAnchor | undefined
  readonly resolveTaskRefs: TeamConversationProps['resolveTaskRefs']
  readonly resolveThreadRefs: TeamConversationProps['resolveThreadRefs']
  readonly resolveMessageRefs: TeamConversationProps['resolveMessageRefs']
  readonly openMemberSession: TeamConversationProps['openMemberSession']
  readonly t: TeamConversationProps['t']
}

export function TeamProjectPage({ workspaceId, projectRef, humanName, humanAvatarUrl, loadProjects, loadTaskBoard, loadSubscriptions, loadSubscriptionLogs, pauseSubscription, resumeSubscription, deleteSubscription, subscribeChanges, loadMembers, loadInbox, drafts, putAttachment, getAttachment, openAttachment, loadAttachmentApplications, postMainMessage, startThread, readMainStream, mainStreamHistory, readThread, loadThreadHistory, threadObservations, reply, promoteThread, changeAttention, selectThread, selectDiscussion, closeDiscussion, selectProject, discussionRef, discussionAnchor, resolveTaskRefs, resolveThreadRefs, resolveMessageRefs, openMemberSession, t }: TeamProjectPageProps) {
  const [tab, setTab] = useState<'main' | 'board' | 'subscriptions'>('main')
  const {
    view, members, unreadByThread, loadError, loading, refresh, handlePanelRead,
    taskBoard, expandingFinished, expandFinished, finishedHasMore,
    subscriptions, subscriptionsLoading, subscriptionsError, refreshSubscriptions,
  } = useTeamProjectReads({
    workspaceId, projectRef, subscriptionsActive: tab === 'subscriptions',
    loadProjects, loadTaskBoard, loadSubscriptions, subscribeChanges, loadMembers, loadInbox,
  })
  // The surface owns the panel-width variable; a drag writes it there so this page never re-renders.
  const [panelSurface, setPanelSurface] = useState<HTMLElement | null>(null)
  const tabIdPrefix = useId()
  const mainTabRef = useRef<HTMLButtonElement>(null)
  const boardTabRef = useRef<HTMLButtonElement>(null)
  const subscriptionsTabRef = useRef<HTMLButtonElement>(null)
  const boardPanelRef = useRef<HTMLElement>(null)
  // Enter and Space need no branch: the button's own activation fires click.
  const onTabKeyDown = (event: React.KeyboardEvent<HTMLElement>): void => {
    const order: readonly { readonly value: 'main' | 'board' | 'subscriptions'; readonly ref: React.RefObject<HTMLButtonElement | null> }[] = [
      { value: 'main', ref: mainTabRef },
      { value: 'board', ref: boardTabRef },
      { value: 'subscriptions', ref: subscriptionsTabRef },
    ]
    const current = order.findIndex(entry => entry.value === tab)
    if (current < 0) return
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = (current + order.length - 1) % order.length; break
      case 'ArrowRight': next = (current + 1) % order.length; break
      case 'Home': next = 0; break
      case 'End': next = order.length - 1; break
      default: return
    }
    event.preventDefault()
    const target = order[next]!
    setTab(target.value)
    target.ref.current?.focus()
  }
  // One destination rule for every `thread:` ref: a loaded row names its own Task, and a ref outside the window resolves
  // through the Host. The resolved ref carries the Project it lives in, so a cross-Project discussion opens beside that
  // Project's feed instead of this page's.
  const openThreadRef = useMemo(() => resolvedThreadDestination(selectThread, selectDiscussion), [selectThread, selectDiscussion])
  const viewRef = useRef(view)
  viewRef.current = view
  // Unresolvable refs never become links (see TeamMessage), so only Host-confirmed refs reach here.
  const openRef = useCallback((ref: string): void => {
    const items = viewRef.current?.items
    if (ref.startsWith('project:')) {
      if (ref !== projectRef) selectProject(ref as AgentTeamProjectRef)
      return
    }
    if (ref.startsWith('thread:')) {
      const match = items?.find(item => item.thread.threadRef === ref)
      if (match !== undefined) {
        openThreadRef(match.task === undefined
          // The row came from this Project's feed, so its own Project is the page's.
          ? { threadRef: match.thread.threadRef, projectRef }
          : { threadRef: match.thread.threadRef, projectRef, taskRef: match.task.taskRef, ...(match.taskNumber === undefined ? {} : { taskNumber: match.taskNumber }) })
        return
      }
      jumpToThread(resolveThreadRefs, workspaceId, ref as AgentTeamThreadRef, openThreadRef)
      return
    }
    if (ref.startsWith('task:')) {
      const match = items?.find(item => item.task?.taskRef === ref)
      if (match !== undefined) {
        selectThread(match.thread.threadRef, projectRef, match.task?.taskRef, match.taskNumber)
        return
      }
      jumpToTaskThread(resolveTaskRefs, workspaceId, ref as AgentTeamTaskRef, selectThread)
    }
  }, [openThreadRef, projectRef, resolveTaskRefs, resolveThreadRefs, selectProject, selectThread, workspaceId])

  const lookupTaskRefs = useMemo(() => hostTaskRefLookup(resolveTaskRefs, workspaceId), [resolveTaskRefs, workspaceId])
  const lookupThreadRefs = useMemo(() => hostThreadRefLookup(resolveThreadRefs, workspaceId), [resolveThreadRefs, workspaceId])
  // Keyed on roster content, not array identity, so memoized rows survive change bursts that leave the roster untouched.
  const rosterKey = useMemo(() => [
    (view?.projects ?? []).map(project => `${project.projectRef}=${project.name}=${project.state}`).join(','),
    members.map(status => `${status.member.memberId}=${status.member.handle}=${status.member.sessionId}=${status.availability}`).join(','),
    view?.humanMemberId ?? '',
  ].join(';'), [view, members])
  const projectNameOf = useMemo(() => {
    const projects = view?.projects ?? []
    return (ref: AgentTeamProjectRef): string | undefined => rosterProjectName(projects, ref)
  }, [rosterKey])
  const memberOf = useMemo(() => {
    const humanMemberId = view?.humanMemberId
    return (ref: AgentTeamMemberId) => rosterMember(members, humanMemberId, humanName, ref)
  }, [rosterKey, humanName])
  const taskNumberOf = useMemo(() => {
    const numbers = view?.taskNumbers ?? []
    return (taskRef: AgentTeamTaskRef): number | undefined => numbers.find(entry => entry.taskRef === taskRef)?.taskNumber
  }, [view])
  // Promotion has no panel to restore: the discussion became the Task, so `selectThread` must drop the panel state
  // explicitly instead of treating this as a same-Project Task cover.
  const handlePanelPromoted = useCallback((taskRef: AgentTeamTaskRef): void => {
    if (discussionRef !== undefined) selectThread(discussionRef, projectRef, taskRef, taskNumberOf(taskRef), { preserveDiscussion: false })
  }, [discussionRef, projectRef, selectThread, taskNumberOf])
  // The composer the reader typed in unmounts with the switch to the board, so focus must land somewhere: the Task's own
  // new card (Enter opens it), taking the same `.boardCard:focus-visible` ring every card takes — no second focus language.
  // A start with no ref, or a board that never produces the card, falls back to the tab so focus is never dropped.
  const focusSettledTaskCard = (taskRef: AgentTeamTaskRef | undefined): void => {
    void refresh().then(() => {
      let attempts = 0
      const land = (): void => {
        const card = taskRef === undefined ? null : boardPanelRef.current?.querySelector<HTMLButtonElement>(`[data-team-task-ref="${taskRef}"]`)
        if (card !== null && card !== undefined) { card.focus(); return }
        // The refreshed board is a fresh React value; it is committed within a frame or two of refresh resolving.
        if (attempts++ < 12) { requestAnimationFrame(land); return }
        boardTabRef.current?.focus()
      }
      requestAnimationFrame(land)
    })
  }
  const handleTaskStarted = (taskRef: AgentTeamTaskRef | undefined): void => {
    setTab('board')
    focusSettledTaskCard(taskRef)
  }
  const handlePanelClose = useCallback((): void => { closeDiscussion() }, [closeDiscussion])
  const humanMemberId = view?.humanMemberId
  const humanIdentity: TeamAvatarHuman | undefined = humanMemberId === undefined
    ? undefined
    : { memberId: humanMemberId, name: humanName, ...(humanAvatarUrl === undefined ? {} : { avatarUrl: humanAvatarUrl }) }

  // The surface is laid out after this effect first runs, so the seat follows its box; a dragged choice is re-clamped, never re-derived.
  useEffect(() => {
    if (panelSurface === null) return
    const seat = () => {
      if (panelSurface.offsetWidth === 0) return
      const width = resolvePanelWidth(panelSurface.offsetWidth, readPanelWidthPreference())
      panelSurface.style.setProperty('--team-panel-width', `${width}px`)
    }
    seat()
    const observer = new ResizeObserver(seat)
    observer.observe(panelSurface)
    return () => { observer.disconnect() }
  }, [panelSurface, discussionRef])
  const project = view?.projects.find(item => item.projectRef === projectRef)
  const projectMemberIds = useMemo(
    () => new Set(view?.members.filter(item => item.projectRef === projectRef).map(item => item.memberId) ?? []),
    [view, projectRef],
  )
  const projectOwnerIds = useMemo(
    () => new Set((view?.owners ?? []).filter(item => item.projectRef === projectRef).map(item => item.memberId)),
    [view, projectRef],
  )

  useEffect(() => { setTab('main') }, [workspaceId, projectRef])

  useEffect(() => {
    if (tab === 'subscriptions') void refreshSubscriptions()
  }, [tab])

  return <main className={css.surface} data-team-project={projectRef} ref={setPanelSurface}>
    <div className={`${css.surfaceHeader} ${css.surfaceHeaderWithTabs}`}>
      <header className={css.headerRow}>
        <div className={css.headerCopy}>
          <div className={projectCss.headerIdentity}>
            <h1 title={project?.name}>{project === undefined ? '# …' : `# ${project.name}`}</h1>
            {project !== undefined && project.description !== '' && <p className={projectCss.headerDescription} title={project.description}>{project.description}</p>}
          </div>
        </div>
      </header>
      <nav className={projectCss.tabs} role="tablist" aria-label={project === undefined ? '# …' : `# ${project.name}`} onKeyDown={onTabKeyDown}>
        <button ref={mainTabRef} id={`${tabIdPrefix}-main`} type="button" role="tab" aria-selected={tab === 'main'} aria-controls={`${tabIdPrefix}-main-panel`} tabIndex={tab === 'main' ? 0 : -1} className={projectCss.tab} onClick={() => { setTab('main') }}>{t('projectTabMain')}</button>
        <button ref={boardTabRef} id={`${tabIdPrefix}-board`} type="button" role="tab" aria-selected={tab === 'board'} aria-controls={`${tabIdPrefix}-board-panel`} tabIndex={tab === 'board' ? 0 : -1} className={projectCss.tab} onClick={() => { setTab('board') }}>{t('projectTabBoard')}</button>
        <button ref={subscriptionsTabRef} id={`${tabIdPrefix}-subscriptions`} type="button" role="tab" aria-selected={tab === 'subscriptions'} aria-controls={`${tabIdPrefix}-subscriptions-panel`} tabIndex={tab === 'subscriptions' ? 0 : -1} className={projectCss.tab} onClick={() => { setTab('subscriptions') }}>{t('projectTabSubscriptions')}</button>
      </nav>
    </div>

    {tab === 'board' && <TeamProjectBoard
      board={taskBoard}
      error={loadError}
      finishedHasMore={finishedHasMore}
      expanding={expandingFinished}
      onExpand={() => { void expandFinished() }}
      unreadByThread={unreadByThread}
      human={humanIdentity}
      humanMemberId={humanMemberId}
      onOpen={item => { selectThread(item.threadRef, projectRef, item.task.taskRef, item.taskNumber) }}
      panelRef={boardPanelRef}
      panelId={`${tabIdPrefix}-board-panel`}
      labelledBy={`${tabIdPrefix}-board`}
      t={t}
    />}

    {tab === 'subscriptions' && <TeamSubscriptionsTab
      workspaceId={workspaceId}
      projectRef={projectRef}
      host={{ loadSubscriptionLogs, pauseSubscription, resumeSubscription, deleteSubscription }}
      entries={subscriptions}
      loading={subscriptionsLoading}
      error={subscriptionsError}
      onRetry={() => { void refreshSubscriptions(true) }}
      onChanged={() => { void refreshSubscriptions() }}
      canManage={project?.state === 'active'}
      memberOf={memberOf}
      panelId={`${tabIdPrefix}-subscriptions-panel`}
      labelledBy={`${tabIdPrefix}-subscriptions`}
      t={t}
    />}

    {tab === 'main' && <div id={`${tabIdPrefix}-main-panel`} role="tabpanel" aria-labelledby={`${tabIdPrefix}-main`} className={projectCss.feedStage} data-panel={discussionRef === undefined ? 'closed' : 'open'}>
      {project !== undefined && view !== undefined ? <TeamMainStream
        workspaceId={workspaceId}
        projectRef={projectRef}
        humanName={humanName}
        humanAvatarUrl={humanAvatarUrl}
        humanMemberId={view.humanMemberId}
        members={members}
        projectMemberIds={projectMemberIds}
        projectOwnerIds={projectOwnerIds}
        drafts={drafts}
        mainStreamHistory={mainStreamHistory}
        readMainStream={readMainStream}
        postMainMessage={postMainMessage}
        startThread={startThread}
        putAttachment={putAttachment}
        getAttachment={getAttachment}
        {...(openAttachment === undefined ? {} : { openAttachment })}
        {...(loadAttachmentApplications === undefined ? {} : { loadAttachmentApplications })}
        subscribeChanges={subscribeChanges}
        openRef={openRef}
        onResolveTaskRefs={lookupTaskRefs}
        onResolveThreadRefs={lookupThreadRefs}
        projectNameOf={projectNameOf}
        memberOf={memberOf}
        openMemberSession={openMemberSession}
        onOpenDiscussion={threadRef => { selectDiscussion(threadRef, projectRef) }}
        onOpenTask={(threadRef, taskRef, taskNumber) => { selectThread(threadRef, projectRef, taskRef, taskNumber) }}
        onTaskStarted={handleTaskStarted}
        t={t}
      /> : <section className={css.timeline} aria-label={t('timelineLabel')}>
        <div className={css.timelineContent}>
          {loading && loadError === undefined && <div className={css.emptySurface}><p className={css.loadingState}><span className={css.loadingMark} aria-hidden="true" />{t('loadingProjects')}</p></div>}
          {!loading && loadError === undefined && <div className={css.emptySurface}><p className={css.emptyState}>{t('emptyProjects')}</p></div>}
          {!loading && loadError !== undefined && <div className={css.errorState} role="alert"><span>{loadError}</span><Button size="sm" variant="outline" onClick={() => { void refresh(true) }}>{t('retry')}</Button></div>}
        </div>
      </section>}
    </div>}

    {tab === 'main' && discussionRef !== undefined && project !== undefined && <TeamProjectPanel
      key={discussionAnchor ?? ''}
      surface={panelSurface}
      workspaceId={workspaceId}
      projectRef={projectRef}
      threadRef={discussionRef}
      {...(discussionAnchor === undefined ? {} : { anchor: discussionAnchor })}
      projectName={project.name}
      humanName={humanName}
      {...(humanAvatarUrl === undefined ? {} : { humanAvatarUrl })}
      {...(view?.humanMemberId === undefined ? {} : { humanMemberId: view.humanMemberId })}
      members={members}
      projectMemberIds={projectMemberIds}
      projectOwnerIds={projectOwnerIds}
      drafts={drafts}
      getAttachment={getAttachment}
      {...(openAttachment === undefined ? {} : { openAttachment })}
      {...(loadAttachmentApplications === undefined ? {} : { loadAttachmentApplications })}
      putAttachment={putAttachment}
      readThread={readThread}
      loadThreadHistory={loadThreadHistory}
      threadObservations={threadObservations}
      reply={reply}
      promoteThread={promoteThread}
      changeAttention={changeAttention}
      subscribeChanges={subscribeChanges}
      selectThread={selectThread}
      selectDiscussion={selectDiscussion}
      selectProject={selectProject}
      resolveTaskRefs={resolveTaskRefs}
      resolveThreadRefs={resolveThreadRefs}
      resolveMessageRefs={resolveMessageRefs}
      openMemberSession={openMemberSession}
      projectNameOf={projectNameOf}
      memberOf={memberOf}
      taskNumberOf={taskNumberOf}
      onRead={handlePanelRead}
      onPromoted={handlePanelPromoted}
      onClose={handlePanelClose}
      t={t}
    />}
  </main>
}
