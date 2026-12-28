import { Fragment } from 'react'
import type {
  AgentTeamClientMemberStatus, AgentTeamMainTimelineEntry, AgentTeamMemberId, AgentTeamMessageRef,
  AgentTeamOwnerActivity, AgentTeamSubscriptionActivity, AgentTeamTaskRef, AgentTeamThreadRef,
} from '@contexera/dsh-agent-team/types'
import type { ProjectTaskSource } from './composer-sends.ts'
import type { TeamKey } from './locales.ts'
import type { TeamConversationProps } from './slots.ts'
import { mainEntryKey } from './main-stream.ts'
import type { TeamAvatarHuman } from './TeamAvatarStack.tsx'
import { TeamMessage, type TeamMessageProps } from './TeamMessage.tsx'
import { TeamRunDivider } from './TeamRunDivider.tsx'
import { TeamThreadCard, TeamLinkedTasks } from './TeamThreadCard.tsx'
import { rosterAccountableOwner } from './refs.ts'
import { formatAbsoluteTime, formatInboxTime } from './team-time.ts'
import { memberTag } from './team-formatters.ts'
import { mentionNamesOf } from './message-mentions.ts'
import { isRunGap } from './team-separators.ts'
import threadCss from './thread.module.css'
import streamCss from './main-stream.module.css'

type EntryOf<Kind extends AgentTeamMainTimelineEntry['kind']> = Extract<AgentTeamMainTimelineEntry, { readonly kind: Kind }>
type NameOf = (memberId: AgentTeamMemberId) => string
type Translate = TeamConversationProps['t']

interface EntryContext {
  readonly marked: ReadonlySet<string>
  readonly t: Translate
  readonly nameOf: NameOf
  readonly members: readonly AgentTeamClientMemberStatus[]
  readonly handleByMember: ReadonlyMap<AgentTeamMemberId, string>
  readonly human: TeamAvatarHuman | undefined
  readonly humanMemberId: AgentTeamMemberId | undefined
  readonly humanName: string
  readonly openCard: AgentTeamMessageRef | undefined
  readonly replyTarget: AgentTeamMessageRef | undefined
  readonly flashedMessage: AgentTeamMessageRef | undefined
  readonly onLinkEvent: ((source: ProjectTaskSource) => void) | undefined
  readonly onOpenDiscussion: (threadRef: AgentTeamThreadRef) => void
  readonly onOpenTask: (threadRef: AgentTeamThreadRef, taskRef: AgentTeamTaskRef, taskNumber: number) => void
  readonly messageProps: Pick<TeamMessageProps,
    'avatarUrl' | 'loadAttachment' | 'openAttachment' | 'loadAttachmentApplications' | 'onOpenRef'
    | 'onResolveTaskRefs' | 'onResolveThreadRefs' | 'projectNameOf' | 'memberOf' | 'onOpenMemberSession'
    | 'onToggleCard' | 'onReply' | 'onLinkTask' | 'onOpenReplyTo'>
}

const SUBSCRIPTION_ACTIVITY_KEYS = {
  'subscription-created': 'mainSubscriptionCreated',
  'subscription-updated': 'mainSubscriptionUpdated',
  'subscription-paused': 'mainSubscriptionPaused',
  'subscription-resumed': 'mainSubscriptionResumed',
  'subscription-webhook-reset': 'mainSubscriptionWebhookReset',
  'subscription-deleted': 'mainSubscriptionDeleted',
} satisfies Record<AgentTeamSubscriptionActivity['kind'], TeamKey>

const OWNER_ACTIVITY_KEYS = {
  'owner-added': 'mainOwnerAdded',
  'owner-removed': 'mainOwnerRemoved',
  'owner-responsibility-updated': 'mainOwnerResponsibilityUpdated',
} satisfies Record<AgentTeamOwnerActivity['kind'], TeamKey>

function subscriptionActivityText(activity: AgentTeamSubscriptionActivity, t: Translate, nameOf: NameOf): string {
  // A subscription lifecycle line names a script, not a Task. The Host
  // writes the automatic pause after repeated failures without an actor of
  // its own, so that line says who acted instead of guessing a Member.
  if (activity.kind === 'subscription-paused' && activity.reason === 'failures') {
    return t('mainSubscriptionPausedByHost', { name: activity.subscriptionName })
  }
  return t(SUBSCRIPTION_ACTIVITY_KEYS[activity.kind], {
    actor: activity.actor === undefined ? t('mainSubscriptionHostActor') : nameOf(activity.actor), name: activity.subscriptionName,
  })
}

function renderActivityRow(entry: EntryOf<'activity'>, key: string, unread: string | undefined, { t, nameOf }: EntryContext) {
  const { activity } = entry
  const subscription = 'subscriptionRef' in activity
  // Three owner facts share this row: the grant, the withdrawal, and the edit
  // that replaces what the owner answers for without touching the grant.
  const text = subscription
    ? subscriptionActivityText(activity, t, nameOf)
    : t(OWNER_ACTIVITY_KEYS[activity.kind], { actor: nameOf(activity.actor), member: nameOf(activity.memberId) })
  return <div className={streamCss.entry} data-main-entry={subscription ? 'subscription' : 'activity'} data-unread={unread} key={key}>
    <p className={threadCss.activityRow} ><span className={threadCss.activityMark} aria-hidden="true" /><span className={threadCss.activityText}>{text}</span></p>
  </div>
}

export function SubscriptionEvent({ entry, t, onLinkEvent }: {
  readonly entry: EntryOf<'subscription-event'>
  readonly t: Translate
  readonly onLinkEvent?: EntryContext['onLinkEvent']
}) {
  // What a script printed is data. It is rendered as text, never parsed for
  // mentions or Markdown, and the marker states that boundary on screen.
  // The block is content, not a system notice: its mark seats where a Message's identity seats and the head,
  // title and detail share the feed's text column. The head states the three facts that never change — which
  // subscription, when, and how much to trust it — so the warning is a clause there instead of a sentence
  // repeated under every event, and the title is the one place a reader aims at, so a link is the title.
  const { event } = entry.event
  return <div className={streamCss.subscriptionEvent}>
    <p className={streamCss.subscriptionEventHead}>
      <span className={streamCss.subscriptionEventLabel}>{entry.event.subscriptionName}</span>
      <time className={streamCss.subscriptionEventTime} dateTime={entry.occurredAt} title={formatAbsoluteTime(entry.occurredAt)}>{formatInboxTime(entry.occurredAt, t)}</time>
      <span className={streamCss.subscriptionEventWarning}>{t('mainSubscriptionEventUntrusted')}</span>
      {onLinkEvent && <button className={streamCss.linkEvent} type="button" aria-label={t('linkEventTask')}
        onClick={() => { onLinkEvent({ ref: entry.event.eventRef, preview: event.title }) }}>{t('linkTask')}</button>}
    </p>
    <div className={streamCss.subscriptionEventBody}>
      <p className={streamCss.subscriptionEventTitle}>
        {event.url === undefined ? event.title : <a href={event.url} target="_blank" rel="noreferrer noopener">{event.title}</a>}
      </p>
      {event.detail === undefined ? null : <p className={streamCss.subscriptionEventDetail}>{event.detail}</p>}
    </div>
  </div>
}

function renderThreadCard(entry: EntryOf<'thread-card'>, key: string, unread: string | undefined, {
  human, humanMemberId, members, humanName, onOpenDiscussion, onOpenTask, t,
}: EntryContext) {
  // The accent states the arrival; the card's accessible name states the durable standing a read clears. A name that
  // expired with the accent would be unstable to a screen reader.
  return <div className={streamCss.entry} data-main-entry="thread-card" data-unread={unread} key={key}>
    <TeamThreadCard
      card={entry.card}
      unread={entry.unread}
      human={human}
      humanMemberId={humanMemberId}
      accountableOwner={entry.card.task === undefined ? undefined : rosterAccountableOwner(members, humanMemberId, humanName, entry.card.task.accountable)}
      t={t}
      onOpen={() => {
        if (entry.card.task === undefined) onOpenDiscussion(entry.card.threadRef)
        else onOpenTask(entry.card.threadRef, entry.card.task.taskRef, entry.card.task.taskNumber)
      }}
    />
  </div>
}

function renderMessageEntry(entry: EntryOf<'message'>, previous: AgentTeamMainTimelineEntry | undefined, key: string, unread: string | undefined, {
  members, humanMemberId, humanName, handleByMember, openCard, replyTarget, flashedMessage, t, messageProps, onOpenTask,
}: EntryContext) {
  const { message } = entry
  const senderStatus = members.find(status => status.member.memberId === message.sender)
  const isHuman = message.sender === humanMemberId
  const turnGap = isRunGap(previous?.occurredAt, entry.occurredAt)
  return <Fragment key={key}>
    {turnGap && <TeamRunDivider />}
    <div className={streamCss.entry} data-main-entry="message" data-unread={unread}>
      <TeamMessage
        {...messageProps}
        senderName={isHuman ? humanName : senderStatus?.member.handle ?? message.sender}
        memberId={message.sender}
        human={isHuman}
        readerName={humanName}
        body={message.body}
        attachments={message.attachments}
        t={t}
        occurredAt={message.occurredAt}
        mentionNames={mentionNamesOf(entry.mentions, handleByMember, humanName)}
        grouped={previous?.kind === 'message' && !previous.taskCards?.length}
        showGroupedTime
        cardOpen={openCard === message.messageRef}
        messageRef={message.messageRef}
        {...(entry.replyTo === undefined || message.replyToMessageRef === undefined ? {} : {
          replyTo: {
            senderName: entry.replyTo.sender === 'human' ? humanName : memberTag(entry.replyTo.sender),
            excerpt: entry.replyTo.excerpt,
            messageRef: message.replyToMessageRef,
          },
        })}
        rowActions="always"
        replyTarget={replyTarget === message.messageRef}
        replyFlash={flashedMessage === message.messageRef}
        {...(senderStatus === undefined ? {} : { senderTitle: senderStatus.member.description })}
      />
      <TeamLinkedTasks cards={entry.taskCards} roster={{ members, humanName, humanMemberId }} t={t} onOpenTask={onOpenTask} />
    </div>
  </Fragment>
}

/** A burst of Tasks just beneath its source already has one row per Task.
 * Keep the standalone card after a gap, intervening conversation, or a page boundary. */
export function mainTimelineRows(entries: readonly AgentTeamMainTimelineEntry[]) {
  let group: { at: string; tasks: Set<AgentTeamTaskRef> } | undefined
  return entries.filter(entry => {
    if (entry.kind === 'thread-card' && entry.card.task && !entry.unread && !entry.direct
      && group?.tasks.has(entry.card.task.taskRef) && !isRunGap(group.at, entry.occurredAt)) return false
    group = entry.taskCards?.length
      ? { at: entry.occurredAt, tasks: new Set(entry.taskCards.map(link => link.card.task.taskRef)) } : undefined
    return true
  })
}

export function renderMainStreamEntry(entry: AgentTeamMainTimelineEntry, previous: AgentTeamMainTimelineEntry | undefined, context: EntryContext) {
  // The accent states an arrival, not a standing: it holds for a few seconds after the entry is first shown and then
  // releases on its own clock, so a reader who stays on the page is not left with a mark that never goes away.
  const key = mainEntryKey(entry)
  const unread = context.marked.has(key) ? '' : undefined
  switch (entry.kind) {
    case 'activity': return renderActivityRow(entry, key, unread, context)
    case 'subscription-event': return <div className={streamCss.entry} data-main-entry="subscription-event" data-unread={unread} key={key}>
      <SubscriptionEvent entry={entry} t={context.t} onLinkEvent={context.onLinkEvent} />
      <TeamLinkedTasks cards={entry.taskCards} roster={context} t={context.t} onOpenTask={context.onOpenTask} />
    </div>
    case 'thread-card': return renderThreadCard(entry, key, unread, context)
    case 'message': return renderMessageEntry(entry, previous, key, unread, context)
  }
}
