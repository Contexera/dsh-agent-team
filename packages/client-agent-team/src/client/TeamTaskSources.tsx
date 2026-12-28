import { useEffect, useState, type ComponentProps } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {
  AgentTeamClientMemberStatus, AgentTeamMainTimelineEntry, AgentTeamMemberId, AgentTeamTask, AgentTeamTaskSource,
} from '@contexera/dsh-agent-team/types'
import type { OpenResolvedThread } from './refs.ts'
import type { TeamConversationProps } from './slots.ts'
import { SubscriptionEvent } from './main-stream-entries.tsx'
import { memberTag } from './team-formatters.ts'
import { stableMentionNames } from './thread-facts.ts'
import { TeamMessage } from './TeamMessage.tsx'
import { TeamLinkedTasks } from './TeamThreadCard.tsx'
import css from './thread.module.css'

type MessageContextProps = Pick<ComponentProps<typeof TeamMessage>,
  'onOpenRef' | 'onResolveTaskRefs' | 'onResolveThreadRefs' | 'projectNameOf' | 'memberOf' | 'onOpenMemberSession'>

interface SourcesProps extends Pick<TeamConversationProps, 't' | 'mainStreamHistory' | 'subscribeChanges' | 'getAttachment' | 'openAttachment' | 'loadAttachmentApplications'>, MessageContextProps {
  readonly workspaceId: WorkspaceId
  readonly task: AgentTeamTask
  readonly sources: readonly AgentTeamTaskSource[]
  readonly openThread: OpenResolvedThread
  readonly memberName: (id: AgentTeamMemberId) => string
  readonly members: readonly AgentTeamClientMemberStatus[]
  readonly humanName: string
  readonly humanAvatarUrl?: string | undefined
  readonly humanMemberId: AgentTeamMemberId | undefined
  readonly mentionHandlesMap?: ReadonlyMap<AgentTeamMemberId, string> | undefined
}

type MainSource = Exclude<AgentTeamTaskSource, { kind: 'thread' }>
type MainEntry = Extract<AgentTeamMainTimelineEntry, { kind: MainSource['kind'] }>

/** A single history window recovers even an old source without reading the Project on the Human's behalf. */
function OriginalEntry({ source, options }: { readonly source: MainSource; readonly options: SourcesProps }) {
  const {
    workspaceId, task, mainStreamHistory, subscribeChanges, memberName, humanName, humanAvatarUrl, humanMemberId,
    mentionHandlesMap, onOpenRef, onResolveTaskRefs, onResolveThreadRefs, projectNameOf, memberOf, onOpenMemberSession,
    getAttachment, openAttachment, loadAttachmentApplications, openThread, t,
  } = options
  const { projectRef } = task
  const [entry, setEntry] = useState<MainEntry>()
  const [error, setError] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => subscribeChanges({ kind: 'project', projectRef }, update => {
    if (update.type === 'changed') setAttempt(n => n + 1)
    else setError(update.message)
  }), [subscribeChanges, projectRef])
  useEffect(() => {
    let current = true
    setError(undefined)
    void mainStreamHistory({ workspaceId, projectRef, beforeSequence: source.sequence + 1, limit: 1 }).then(result => {
      if (!current) return
      if (!result.ok) { setError(result.error.message); return }
      const row = result.value.entries[0]
      if (row?.sequence === source.sequence && row.kind === source.kind
        && (row.kind === 'message' ? row.message.messageRef : row.event.eventRef) === source.ref) setEntry(row)
      else setError(t('sourceUnavailable'))
    }).catch(cause => { if (current) setError(cause instanceof Error ? cause.message : String(cause)) })
    return () => { current = false }
  }, [mainStreamHistory, workspaceId, projectRef, source.ref, source.kind, source.sequence, attempt, t])

  if (error !== undefined) return <div role="alert">{error} <Button size="sm" onClick={() => { setAttempt(n => n + 1) }}>{t('retry')}</Button></div>
  if (!entry) return <p role="status">{t('loadingMainStream')}</p>
  return <div className={css.originalEntry}>
    {entry.kind === 'subscription-event' ? <SubscriptionEvent entry={entry} t={t} />
      : <TeamMessage senderName={memberName(entry.message.sender)} memberId={entry.message.sender}
        human={entry.message.sender === humanMemberId} readerName={humanName}
        {...(entry.message.sender === humanMemberId && humanAvatarUrl !== undefined ? { avatarUrl: humanAvatarUrl } : {})}
        body={entry.message.body} occurredAt={entry.occurredAt}
        {...(mentionHandlesMap === undefined ? {} : { mentionNames: stableMentionNames(entry.mentions, mentionHandlesMap, humanName) })}
        {...(entry.replyTo === undefined || entry.message.replyToMessageRef === undefined ? {} : {
          replyTo: {
            senderName: entry.replyTo.sender === 'human' ? humanName : memberTag(entry.replyTo.sender),
            excerpt: entry.replyTo.excerpt,
            messageRef: entry.message.replyToMessageRef,
          },
        })}
        onOpenRef={onOpenRef} onResolveTaskRefs={onResolveTaskRefs} onResolveThreadRefs={onResolveThreadRefs}
        projectNameOf={projectNameOf} memberOf={memberOf} onOpenMemberSession={onOpenMemberSession}
        attachments={entry.message.attachments} loadAttachment={getAttachment} openAttachment={openAttachment}
        loadAttachmentApplications={loadAttachmentApplications} rowActions="never" t={t} />}
    <TeamLinkedTasks roster={options} cards={entry.taskCards?.filter(link => link.card.task.taskRef !== task.taskRef)} t={t}
      onOpenTask={(threadRef, taskRef, taskNumber) => { openThread({ threadRef, projectRef, taskRef, taskNumber }) }} />
  </div>
}

export function TeamTaskSources(options: SourcesProps) {
  const { sources, openThread, task, t } = options
  const [selected, setSelected] = useState<MainSource>()
  const [open, setOpen] = useState(false)
  const choose = (source: AgentTeamTaskSource) => {
    if (source.kind === 'thread') {
      setOpen(false)
      openThread({ threadRef: source.ref, taskRef: source.taskRef, projectRef: task.projectRef })
    } else {
      setOpen(true)
      setSelected(source)
    }
  }
  const multiple = sources.length > 1
  return <>
    <Button size="sm" aria-haspopup={multiple || sources[0]?.kind !== 'thread' ? 'dialog' : undefined}
      onClick={() => { if (multiple) setOpen(true); else if (sources[0]) choose(sources[0]) }}>
      {t('showTaskSources', { count: sources.length })}
    </Button>
    {open && <Modal open onClose={() => { setOpen(false) }} title={t('taskSource')} closeLabel={t('close')}>
      {multiple && <div className={css.sourceList}>
        {sources.map(source => <button key={source.ref} type="button" aria-pressed={source.kind === 'thread' ? undefined : selected?.ref === source.ref}
          onClick={() => { choose(source) }}>
          <span>{source.kind === 'thread'
            ? t(source.taskRef === undefined ? 'discussionLabel' : 'originalTask')
            : t(source.kind === 'message' ? 'originalMessage' : 'originalEvent')}</span>
          <span>{source.preview}</span>
        </button>)}
      </div>}
      {selected && <OriginalEntry key={selected.ref} source={selected} options={options} />}
    </Modal>}
  </>
}
