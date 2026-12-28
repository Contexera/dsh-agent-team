import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type {
  AgentTeamClientMemberStatus, AgentTeamMainTimelineEntry, AgentTeamMemberId, AgentTeamMessageRef,
  AgentTeamProjectRef, AgentTeamTaskRef, AgentTeamThreadRef,
} from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamConversationProps } from './slots.ts'
import type { TeamDraftKey, TeamDraftStore } from './drafts.ts'
import type { ProjectReply, ProjectSendMode, ProjectTaskSource } from './composer-sends.ts'
import { mergeSettledComposerUploads, reconcileComposerUploads, type ComposerUpload } from './requests.ts'
import { mainEntryKey, useMainStream } from './main-stream.ts'
import { mainTimelineRows, renderMainStreamEntry } from './main-stream-entries.tsx'
import { TeamComposer } from './TeamComposer.tsx'
import { TeamThreadStartControls } from './TeamThreadStartControls.tsx'
import type { TeamMessageProps } from './TeamMessage.tsx'
import type { TeamAvatarHuman } from './TeamAvatarStack.tsx'
import { plainGist } from './text-gist.ts'
import { chunkRunsWithDays } from './team-separators.ts'
import { useTimelineScroll } from './timeline-scroll.ts'
import css from './conversation.module.css'
import threadCss from './thread.module.css'

interface TeamMainStreamProps {
  readonly workspaceId: WorkspaceId
  readonly projectRef: AgentTeamProjectRef
  readonly humanName: string
  readonly humanAvatarUrl?: string | undefined
  readonly humanMemberId?: AgentTeamMemberId | undefined
  readonly members: readonly AgentTeamClientMemberStatus[]
  readonly projectMemberIds: ReadonlySet<AgentTeamMemberId>
  readonly projectOwnerIds: ReadonlySet<AgentTeamMemberId>
  readonly drafts: TeamDraftStore
  readonly mainStreamHistory: TeamConversationProps['mainStreamHistory']
  readonly readMainStream: TeamConversationProps['readMainStream']
  readonly postMainMessage: TeamConversationProps['postMainMessage']
  readonly startThread: TeamConversationProps['startThread']
  readonly putAttachment: TeamConversationProps['putAttachment']
  readonly getAttachment: TeamConversationProps['getAttachment']
  readonly openAttachment?: TeamConversationProps['openAttachment']
  readonly loadAttachmentApplications?: TeamConversationProps['loadAttachmentApplications']
  readonly subscribeChanges: TeamConversationProps['subscribeChanges']
  readonly openRef: (ref: string) => void
  readonly onResolveTaskRefs: TeamMessageProps['onResolveTaskRefs']
  readonly onResolveThreadRefs: TeamMessageProps['onResolveThreadRefs']
  readonly projectNameOf: TeamMessageProps['projectNameOf']
  readonly memberOf: TeamMessageProps['memberOf']
  readonly openMemberSession: TeamConversationProps['openMemberSession']
  readonly onOpenDiscussion: (threadRef: AgentTeamThreadRef) => void
  readonly onOpenTask: (threadRef: AgentTeamThreadRef, taskRef: AgentTeamTaskRef, taskNumber: number) => void
  /** A committed Task start: the board is where it lands, and the Task's own card is the landing target. */
  readonly onTaskStarted: (taskRef: AgentTeamTaskRef | undefined) => void
  readonly t: TeamConversationProps['t']
}

type MessageEntry = Extract<AgentTeamMainTimelineEntry, { readonly kind: 'message' }>

function findMessageEntry(entries: readonly AgentTeamMainTimelineEntry[], messageRef: AgentTeamMessageRef | undefined): MessageEntry | undefined {
  if (messageRef === undefined) return undefined
  return entries.find((entry): entry is MessageEntry => entry.kind === 'message' && entry.message.messageRef === messageRef)
}

function replyFromMessage({ message }: MessageEntry, nameOf: (memberId: AgentTeamMemberId) => string): ProjectReply {
  return {
    messageRef: message.messageRef,
    memberId: message.sender,
    senderName: nameOf(message.sender),
    excerpt: plainGist(message.body),
  }
}

/** Rules version 2 Project reading: the Main stream timeline and its composer. Message, activity and card entries arrive from the Host already ordered. */
export function TeamMainStream({
  workspaceId, projectRef, humanName, humanAvatarUrl, humanMemberId, members, projectMemberIds, projectOwnerIds, drafts,
  mainStreamHistory, readMainStream, postMainMessage, startThread, putAttachment, getAttachment, openAttachment, loadAttachmentApplications, subscribeChanges,
  openRef, onResolveTaskRefs, onResolveThreadRefs, projectNameOf, memberOf, openMemberSession, onOpenDiscussion, onOpenTask, onTaskStarted, t,
}: TeamMainStreamProps) {
  const stream = useMainStream({ workspaceId, projectRef, mainStreamHistory, readMainStream, subscribeChanges })
  const { entries } = stream
  const [pending, setPending] = useState(false)
  const [pendingFiles, setPendingFiles] = useState<readonly File[]>([])
  const [actionError, setActionError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [mode, setMode] = useState<ProjectSendMode>('main')
  const startingThread = mode !== 'main'
  const asTask = mode === 'task'
  const [taskSource, setTaskSource] = useState<ProjectTaskSource>()
  const [reply, setReply] = useState<ProjectReply>()
  const [openCard, setOpenCard] = useState<AgentTeamMessageRef>()
  const [flashedMessage, setFlashedMessage] = useState<AgentTeamMessageRef>()
  const draftKey: TeamDraftKey = `project:${projectRef}`
  const sending = useRef(false)
  const activeOpen = useRef<symbol>(undefined)
  const uploads = useRef<readonly ComposerUpload[]>([])
  const lastEntry = entries.at(-1)
  const timeline = useTimelineScroll(`${entries.length}:${lastEntry === undefined ? '' : mainEntryKey(lastEntry)}`)
  const error = actionError ?? stream.error

  const clearSelection = (): void => {
    uploads.current = []
    setPendingFiles([])
    setTaskSource(undefined)
    setReply(undefined)
    setMode('main')
  }
  useLayoutEffect(() => {
    const open = Symbol()
    activeOpen.current = open
    const previous = drafts.projectSends.restore(draftKey)
    uploads.current = previous?.uploads ?? []
    setPendingFiles(uploads.current.map(upload => upload.file))
    setMode(previous?.address.mode ?? 'main')
    setReply(previous?.address.replyTo)
    setTaskSource(previous?.address.taskSource)
    void previous?.pending?.then(settled => {
      if (activeOpen.current === open && settled.kind === 'answered' && settled.clearedDraft && drafts.getSnapshot(draftKey).draft === '') {
        clearSelection()
      }
    })
    return () => { activeOpen.current = undefined }
  }, [drafts, draftKey])

  const handleByMember = useMemo(() => new Map(members.map(status => [status.member.memberId, status.member.handle.replace(/^@/, '')])), [members])
  const human: TeamAvatarHuman | undefined = humanMemberId === undefined
    ? undefined
    : { memberId: humanMemberId, name: humanName, ...(humanAvatarUrl === undefined ? {} : { avatarUrl: humanAvatarUrl }) }
  const nameOf = useCallback((memberId: AgentTeamMemberId): string => {
    if (memberId === humanMemberId) return humanName
    const handle = handleByMember.get(memberId)
    return handle === undefined ? memberId : `@${handle}`
  }, [handleByMember, humanMemberId, humanName])

  const clearSendFeedback = useCallback((): void => {
    setNotice(undefined)
    setActionError(undefined)
  }, [])
  const changePendingFiles = useCallback((files: readonly File[]): void => {
    uploads.current = reconcileComposerUploads(files, uploads.current)
    drafts.projectSends.changeSelection(draftKey)
    setPendingFiles(files)
  }, [drafts, draftKey])
  const entriesRef = useRef(entries)
  entriesRef.current = entries
  const changeSource = useCallback((source?: ProjectTaskSource): void => {
    if (sending.current) return
    drafts.projectSends.changeSelection(draftKey)
    clearSendFeedback()
    setTaskSource(source)
    setOpenCard(undefined)
    setReply(undefined)
    setMode('task')
  }, [drafts, draftKey, clearSendFeedback])
  const handleLinkTask = useCallback((ref: AgentTeamMessageRef): void => {
    const entry = findMessageEntry(entriesRef.current, ref)
    if (entry) changeSource({ ref, preview: plainGist(entry.message.body) })
  }, [changeSource])
  const handleReply = useCallback((messageRef: AgentTeamMessageRef | undefined): void => {
    drafts.projectSends.changeSelection(draftKey)
    setMode('main')
    setTaskSource(undefined)
    if (messageRef === undefined) {
      setReply(undefined)
      return
    }
    const entry = findMessageEntry(entriesRef.current, messageRef)
    if (entry === undefined) return
    setReply(replyFromMessage(entry, nameOf))
  }, [drafts, draftKey, nameOf])
  const handleToggleCard = useCallback((messageRef: AgentTeamMessageRef): void => {
    setOpenCard(current => current === messageRef ? undefined : messageRef)
  }, [])
  // A quoted line names a Message already in this timeline, so the jump is a scroll and a pulse rather than a route:
  // the Thread page's own gesture, wired here because the row's quote falls back to inert text without it.
  const timelineOnScroll = timeline.onScroll
  const jumpToMessage = useCallback((messageRef: AgentTeamMessageRef): void => {
    const node = document.querySelector(`[data-message-ref="${messageRef}"]`)
    if (node === null) return
    node.scrollIntoView({ block: 'center', behavior: 'smooth' })
    // Tell the shared scroll policy the reader is off the tail, or the next arriving Message counts them as pinned and
    // undoes the jump.
    timelineOnScroll()
    setFlashedMessage(messageRef)
  }, [timelineOnScroll])
  useEffect(() => {
    if (flashedMessage === undefined) return
    // The pulse is the jump's lifetime: releasing it releases the mark, so a settling jump never outlives its highlight.
    const timer = setTimeout(() => { setFlashedMessage(undefined) }, 1200)
    return () => { clearTimeout(timer) }
  }, [flashedMessage])
  const handleOpenReplyTo = useCallback((messageRef: AgentTeamMessageRef): void => { jumpToMessage(messageRef) }, [jumpToMessage])
  const toggleThreadStart = (open: boolean): void => {
    drafts.projectSends.changeSelection(draftKey)
    setTaskSource(undefined)
    setMode(open ? 'discussion' : 'main')
    if (open) setReply(undefined)
  }
  const changeAsTask = (next: boolean): void => {
    drafts.projectSends.changeSelection(draftKey)
    if (!next) setTaskSource(undefined)
    setMode(next ? 'task' : 'discussion')
  }

  const replyTarget = reply?.messageRef
  const replyEntry = findMessageEntry(entries, replyTarget)
  const replyTo = replyEntry === undefined ? reply : replyFromMessage(replyEntry, nameOf)

  const send = async (): Promise<void> => {
    // Read at send time: this page does not subscribe to the draft.
    const open = activeOpen.current
    const { draft } = drafts.getSnapshot(draftKey)
    if (open === undefined || sending.current || draft.trim() === '') return
    sending.current = true
    setPending(true); setActionError(undefined); setNotice(undefined)
    try {
      uploads.current = reconcileComposerUploads(pendingFiles, uploads.current)
      const settled = await drafts.projectSends.send(draftKey, {
        workspaceId, projectRef, mode, body: draft.trim(),
        ...(asTask && taskSource ? { taskSource } : {}),
        ...(mode !== 'main' || reply === undefined ? {} : { replyTo: reply }),
      }, uploads.current, {
        putAttachment,
        submit: ({ mode: kind, replyTo: replySnapshot, taskSource: origin, ...request }) => kind === 'main'
          ? postMainMessage({ ...request, ...(replySnapshot === undefined ? {} : { replyToMessageRef: replySnapshot.messageRef }) })
          : startThread({ ...request, kind, ...(kind === 'task' && origin ? { sourceMainRefs: [origin.ref] } : {}) }),
      })
      if (activeOpen.current !== open) return
      uploads.current = mergeSettledComposerUploads(uploads.current, settled.uploads)
      if (settled.kind === 'superseded') return
      if (settled.kind === 'failed') { setActionError(settled.error); return }
      const { result } = settled
      if (!result.ok) {
        setActionError(result.error.message)
      } else if (result.value.kind === 'committed') {
        if (settled.clearedDraft && drafts.getSnapshot(draftKey).draft === '') {
          clearSelection()
          timeline.scrollToBottom()
          if (mode === 'task') onTaskStarted('task' in result.value ? result.value.task?.taskRef : undefined)
        }
        await stream.refresh()
      } else {
        setNotice(t('mainUnreadRequired'))
        await stream.refresh()
        if (activeOpen.current === open) await stream.markRead()
      }
    } catch (cause) {
      if (activeOpen.current === open) setActionError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      sending.current = false
      if (activeOpen.current === open) setPending(false)
    }
  }

  const entryContext = {
    marked: stream.marked, t, nameOf, members, handleByMember, human, humanMemberId, humanName,
    openCard, replyTarget, flashedMessage, onOpenDiscussion, onOpenTask, onLinkEvent: pending ? undefined : changeSource,
    messageProps: {
      ...(humanAvatarUrl === undefined ? {} : { avatarUrl: humanAvatarUrl }),
      loadAttachment: getAttachment,
      ...(openAttachment === undefined ? {} : { openAttachment }),
      ...(loadAttachmentApplications === undefined ? {} : { loadAttachmentApplications }),
      onOpenRef: openRef, onResolveTaskRefs, onResolveThreadRefs, projectNameOf, memberOf,
      onLinkTask: pending ? undefined : handleLinkTask,
      onOpenMemberSession: openMemberSession, onToggleCard: handleToggleCard, onReply: handleReply, onOpenReplyTo: handleOpenReplyTo,
    },
  }

  const blocks = chunkRunsWithDays(
    mainTimelineRows(entries),
    entry => entry.kind === 'message' ? entry.message.sender : mainEntryKey(entry),
    entry => entry.occurredAt,
  )

  return <>
    <section ref={timeline.ref} onScroll={timeline.onScroll} className={css.timeline} aria-label={t('timelineLabel')}>
      <div className={css.timelineContent}>
        {stream.loading && entries.length === 0 && stream.error === undefined && <div className={css.emptySurface}><p className={css.loadingState}><span className={css.loadingMark} aria-hidden="true" />{t('loadingMainStream')}</p></div>}
        {!stream.loading && entries.length === 0 && stream.error !== undefined && <div className={css.errorState} role="alert"><span>{stream.error}</span><Button size="sm" variant="outline" onClick={() => { void stream.refresh() }}>{t('retry')}</Button></div>}
        {stream.hasMore && <div className={css.timelineAction}><Button size="sm" disabled={stream.loadingOlder} onClick={() => { void stream.loadOlder() }}>{t('loadOlder')}</Button></div>}
        {!stream.loading && entries.length === 0 && stream.error === undefined && <div className={css.emptySurface}>
          <div className={css.emptyState}>
            <strong>{t('mainEmpty')}</strong>
            <span>{t('mainEmptyHint')}</span>
          </div>
        </div>}
        {blocks.map((block, blockIndex) => block.kind === 'day'
          ? <p className={threadCss.daySeparator} key={`day-${blockIndex}-${block.label}`}><span>{block.label}</span></p>
          : <div className={css.messageRun} key={`run-${mainEntryKey(block.items[0]!)}`}>
            {block.items.map((entry, index) => renderMainStreamEntry(entry, block.items[index - 1], entryContext))}
          </div>)}
      </div>
    </section>
    <TeamComposer
      key={draftKey}
      members={members}
      projectMemberIds={projectMemberIds}
      ownerMemberIds={projectOwnerIds}
      drafts={drafts}
      draftKey={draftKey}
      pending={pending}
      placeholder={startingThread ? t(asTask ? 'startTaskPlaceholder' : 'startThreadPlaceholder') : t('messagePlaceholder')}
      {...(notice === undefined ? {} : { notice })}
      {...(error === undefined ? {} : { error })}
      onEdit={clearSendFeedback}
      onSubmit={() => { void send() }}
      pendingFiles={pendingFiles}
      onFilesChange={changePendingFiles}
      {...(replyTo === undefined ? {} : {
        replyTo,
        onCancelReply: () => { handleReply(undefined) },
      })}
      taskSource={taskSource}
      onCancelSource={() => { changeSource() }}
      toolbarExtra={<TeamThreadStartControls open={startingThread} asTask={asTask} pending={pending} onOpenChange={toggleThreadStart} onAsTaskChange={changeAsTask} t={t} />}
      t={t}
    />
  </>
}
