import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { AgentTeamInboxActor } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamConversationProps } from './slots.ts'
import { mergeInboxRows, rowKey, type InboxSlice, type TeamMainInboxRow, type TeamQueueRow, type TeamThreadInboxRow } from './inbox-rows.ts'
import { claimersLabel, formatTaskStatus, taskActionLabel, taskStatusDot } from './team-formatters.ts'
import { formatAbsoluteTime, formatInboxTime } from './team-time.ts'
import { plainGist } from './text-gist.ts'
import { namedAvatarOwners, TeamAvatarStack, type TeamAvatarHuman } from './TeamAvatarStack.tsx'
import { TeamCountBadge } from './TeamCountBadge.tsx'
import { TeamStateDot } from './TeamStateDot.tsx'
import css from './conversation.module.css'
import inboxCss from './inbox.module.css'

interface TeamInboxPageProps {
  readonly useWorkspaces: TeamConversationProps['useWorkspaces']
  readonly loadInbox: TeamConversationProps['loadInbox']
  /** Wake source while the page is open: one scope-less subscription, shared with the badge poll. */
  readonly subscribeChanges: TeamConversationProps['subscribeChanges']
  readonly selectWorkspace: TeamConversationProps['selectWorkspace']
  readonly selectThread: TeamConversationProps['selectThread']
  readonly selectDiscussion: TeamConversationProps['selectDiscussion']
  readonly selectProject: TeamConversationProps['selectProject']
  readonly humanName: string
  readonly humanAvatarUrl?: string | undefined
  readonly t: TeamConversationProps['t']
}

/**
 * Opening the Inbox acknowledges nothing; only a durable read advances the watermark. The Host keeps unread Threads
 * out of the recent tail, so the page can preserve both slices rather than re-deriving membership.
 */
export function TeamInboxPage({ useWorkspaces, loadInbox, subscribeChanges, selectWorkspace, selectThread, selectDiscussion, selectProject, humanName, humanAvatarUrl, t }: TeamInboxPageProps) {
  const workspaces = useWorkspaces(state => state.items)
  const [snapshot, setSnapshot] = useState<ReturnType<typeof mergeInboxRows>>()
  const rows = snapshot?.rows
  const recentRows = snapshot?.recentRows ?? []
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const loadedRef = useRef(false)
  const keptSlicesRef = useRef(new Map<WorkspaceId, InboxSlice>())

  const refresh = useCallback(async () => {
    if (!loadedRef.current) setLoading(true)
    const reads = await Promise.all(workspaces.map(async ({ workspaceId, title }) => {
      const result = await loadInbox({ workspaceId, limit: 100 })
      const lastGood = keptSlicesRef.current.get(workspaceId)
      if (result.ok) {
        const { items, main, recent, hasMore } = result.value
        keptSlicesRef.current.set(workspaceId, { items, main, recent, hasMore })
      }
      return { workspaceId, workspaceTitle: title, result, lastGood }
    }))
    const failure = reads.find(read => !read.result.ok)?.result
    setSnapshot(mergeInboxRows(reads))
    setError(failure?.ok === false ? failure.error.message : undefined)
    loadedRef.current = true
    setLoading(false)
  }, [loadInbox, workspaces])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => subscribeChanges(undefined, update => {
    if (update.type === 'failed') {
      setError(update.message)
      return
    }
    void refresh()
  }), [subscribeChanges, refresh])

  // A Task keeps the full Thread page; a taskless discussion opens beside its Project's Main stream, landing where an
  // unread row should: the first unread Message naming the reader. The Inbox names a Thread, never a Message, so the
  // panel re-derives that position from its own read.
  const open = (row: TeamQueueRow): void => {
    if (row.kind === 'main') {
      selectWorkspace(row.workspaceId)
      selectProject(row.item.projectRef)
      return
    }
    const { threadRef } = row.item.thread
    if (row.item.task !== undefined) {
      selectWorkspace(row.workspaceId)
      selectThread(threadRef, row.item.projectRef, row.item.task.taskRef, row.item.taskNumber)
      return
    }
    selectDiscussion(threadRef, row.item.projectRef, { workspaceId: row.workspaceId, anchor: 'unread' })
  }

  const totalUnread = rows?.reduce((sum, row) => sum + row.item.unreadCount, 0) ?? 0
  const totalMentions = rows?.reduce((sum, row) => sum + row.item.directCount, 0) ?? 0
  const threadRowCount = rows?.filter(row => row.kind === 'thread').length ?? 0
  const mainRowCount = (rows?.length ?? 0) - threadRowCount
  // A row names its Workspace only while the rows on screen span more than one; a constant segment wastes the row's most readable position.
  const shownWorkspaces = new Set<string>()
  for (const row of rows ?? []) shownWorkspaces.add(row.workspaceTitle)
  for (const row of recentRows) shownWorkspaces.add(row.workspaceTitle)
  const showWorkspace = shownWorkspaces.size > 1
  const humanMemberId = snapshot?.humanMemberId
  const human = humanMemberId === undefined
    ? undefined
    : { memberId: humanMemberId, name: humanName, ...(humanAvatarUrl === undefined ? {} : { avatarUrl: humanAvatarUrl }) } satisfies TeamAvatarHuman
  const renderRow = (row: TeamQueueRow) => {
    const key = `${row.workspaceId} ${rowKey(row)}`
    const props = { t, showWorkspace, human, onOpen: () => { open(row) } }
    return row.kind === 'main' ? <InboxMainRow key={key} row={row} {...props} /> : <InboxQueueRow key={key} row={row} {...props} />
  }
  return <main className={css.surface} data-team-inbox>
    <div className={`${css.surfaceHeader} ${css.surfaceHeaderStacked}`}>
      <header className={css.headerRow}>
        <div className={css.headerCopy}>
          <h1>{t('inboxTitle')}</h1>
          {/* The description line always renders: the counts while there is a queue to count, a sentence naming the face
              while there is not. A band that appeared only with data moved the feed under it on the first arrival. */}
          {rows !== undefined && rows.length > 0
            ? <p className={inboxCss.headerMeta}>
              {threadRowCount > 0 && <span>{t('inboxHeaderThreads', { count: threadRowCount })}</span>}
              {mainRowCount > 0 && <span>{t('inboxHeaderMain', { count: mainRowCount })}</span>}
              <span className={inboxCss.headerUnread}>{t('inboxHeaderUnread', { count: totalUnread })}</span>
              {totalMentions > 0 && <span>{t('inboxHeaderMentions', { count: totalMentions })}</span>}
            </p>
            : <p>{t('inboxHeaderHint')}</p>}
        </div>
      </header>
    </div>
    <div className={css.timeline}>
      <div className={css.timelineContent}>
        {loading && rows === undefined && error === undefined && <div className={css.emptySurface}><p className={css.loadingState}><span className={css.loadingMark} aria-hidden="true" />{t('loadingInbox')}</p></div>}
        {!loading && rows === undefined && error !== undefined && <div className={css.errorState} role="alert"><span>{error}</span><Button size="sm" variant="outline" onClick={() => { void refresh() }}>{t('retry')}</Button></div>}
        {rows !== undefined && (rows.length === 0 && recentRows.length === 0
          ? <div className={css.emptySurface}>
              <div className={css.emptyState}>
                <strong>{t('inboxEmptyTitle')}</strong>
                <span>{t('inboxEmptyHint')}</span>
              </div>
            </div>
          : <>
              {rows.length > 0 && <section className={inboxCss.section}>
                <h2 className={inboxCss.sectionTitle}>{t('inboxSectionNeedsMe')}<span className={inboxCss.sectionCount}>{rows.length}</span></h2>
                <div className={inboxCss.list}>
                  {rows.map(renderRow)}
                </div>
                {snapshot?.truncated && <p className={inboxCss.queueMore} role="status">{t('inboxQueueMore')}</p>}
              </section>}
              {recentRows.length > 0 && <section className={inboxCss.section}>
                <h2 className={inboxCss.sectionTitle}>{t('inboxSectionRecent')}<span className={inboxCss.sectionCount}>{recentRows.length}</span></h2>
                <div className={inboxCss.list}>
                  {recentRows.map(renderRow)}
                </div>
              </section>}
            </>)}
        {rows !== undefined && error !== undefined && <p className={css.error} role="alert">{error}</p>}
      </div>
    </div>
  </main>
}

/**
 * The shared two-line queue row shape: a leading actor cluster, then identity, count and instant, then the gist. The count
 * closes the identity line and only its ink changes: a solid capsule when the row names the reader (a mention, or a reply to
 * them), a hairline otherwise. Unread and mention counts reach assistive tech through the capsule's own name, so no second
 * visible count competes.
 */
function InboxRowShell({ row, showWorkspace, actor, crumbEnd, reminder, t, onOpen }: {
  readonly row: TeamQueueRow
  readonly showWorkspace: boolean
  readonly actor: ReactNode
  readonly crumbEnd: ReactNode
  readonly reminder?: string | undefined
  readonly t: TeamConversationProps['t']
  readonly onOpen: () => void
}) {
  const { projectName, unreadCount, directCount, newestOccurredAt, previewText } = row.item
  const preview = reminder ?? (previewText === undefined ? undefined : plainGist(previewText))
  const named = directCount > 0
  const countLabel = named
    ? t('inboxRowUnreadMentions', { count: unreadCount, mentions: directCount })
    : t('inboxRowUnread', { count: unreadCount })
  return <button type="button" className={inboxCss.row} data-team-inbox-row data-named={named || undefined} onClick={onOpen}>
    <span className={inboxCss.rowActor}>{actor}</span>
    <span className={inboxCss.rowLine}>
      <span className={inboxCss.rowCrumb}>
        {showWorkspace && <><span className={inboxCss.rowWorkspace}>{row.workspaceTitle}</span>{' / '}</>}
        <span className={inboxCss.rowProject}>#{projectName}</span>
        {crumbEnd}
      </span>
      <TeamCountBadge count={unreadCount} tone={named ? 'solid' : 'hairline'} label={countLabel} />
      <time className={inboxCss.rowTime} dateTime={newestOccurredAt} title={formatAbsoluteTime(newestOccurredAt)}>{formatInboxTime(newestOccurredAt, t)}</time>
    </span>
    <span className={inboxCss.rowPreview}>{preview}</span>
  </button>
}

function InboxNewestActor({ actor, human, reminder, t }: {
  readonly actor: AgentTeamInboxActor
  readonly human: TeamAvatarHuman | undefined
  readonly reminder?: boolean
  readonly t: TeamConversationProps['t']
}) {
  const profile = reminder ? undefined : human
  const namedActor = namedAvatarOwners([actor], profile)[0]!
  return <TeamAvatarStack owners={[namedActor]} label={reminder ? t('inboxReminderActor') : t('inboxRowActor', { name: `@${namedActor.name}` })} human={profile} />
}

function InboxQueueRow({ row, t, showWorkspace, human, onOpen }: {
  readonly row: TeamThreadInboxRow
  readonly t: TeamConversationProps['t']
  readonly showWorkspace: boolean
  readonly human: TeamAvatarHuman | undefined
  readonly onOpen: () => void
}) {
  const { item } = row
  const owners = namedAvatarOwners(item.liveClaimOwners, human)
  const lastReminder = item.reminders.at(-1)
  const reminder = lastReminder?.sequence === item.newestSequence ? lastReminder : undefined
  return <InboxRowShell
    row={row}
    showWorkspace={showWorkspace}
    // Match the Thread entry: who is on the work takes precedence over who last moved it.
    actor={owners.length > 0
      ? <TeamAvatarStack owners={owners} label={claimersLabel(owners, item.task?.status, t)} human={human} />
      : <InboxNewestActor actor={item.newestActor} human={human} reminder={reminder !== undefined} t={t} />}
    crumbEnd={<>
      {' '}
      {item.taskNumber !== undefined && <span className={inboxCss.rowTask}>{t('taskLabel', { number: item.taskNumber })}</span>}
      {item.task !== undefined && <>
        {' '}
        <span className={inboxCss.rowTaskState} data-team-task-state={item.task.status}>
          <TeamStateDot size={8} state={taskStatusDot(item.task.status)} />
          {taskActionLabel(item.responsibility, t) ?? formatTaskStatus(item.task.status, t)}
        </span>
      </>}
    </>}
    reminder={reminder === undefined ? undefined : t(reminder.kind === 'review-backlog' ? 'inboxReviewReminder' : 'inboxStalledReminder')}
    t={t}
    onOpen={onOpen}
  />
}

function InboxMainRow({ row, t, showWorkspace, human, onOpen }: {
  readonly row: TeamMainInboxRow
  readonly t: TeamConversationProps['t']
  readonly showWorkspace: boolean
  readonly human: TeamAvatarHuman | undefined
  readonly onOpen: () => void
}) {
  return <InboxRowShell
    row={row}
    showWorkspace={showWorkspace}
    actor={<InboxNewestActor actor={row.item.newestActor} human={human} t={t} />}
    crumbEnd={<>
      {' · '}
      <span>{t('inboxMainLabel')}</span>
    </>}
    t={t}
    onOpen={onOpen}
  />
}
