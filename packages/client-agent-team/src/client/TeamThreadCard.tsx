import type { AgentTeamClientMemberStatus, AgentTeamInboxActor, AgentTeamMainThreadCard, AgentTeamMemberId, AgentTeamTaskRef, AgentTeamThreadRef, AgentTeamThreadTaskCard } from '@contexera/dsh-agent-team/types'
import type { TeamConversationProps } from './slots.ts'
import { TeamAvatarStack, namedAvatarOwners, type TeamAvatarHuman } from './TeamAvatarStack.tsx'
import { TeamOwnerSeat } from './TeamOwnerSeat.tsx'
import { TeamStateDot } from './TeamStateDot.tsx'
import { accountableLabel, claimersLabel, formatTaskStatus, reviewLabel, taskClaimCredit, taskStatusDot } from './team-formatters.ts'
import { formatAbsoluteTime, formatInboxTime } from './team-time.ts'
import { rosterAccountableOwner } from './refs.ts'
import { plainGist } from './text-gist.ts'
import streamCss from './main-stream.module.css'

function taskCardStatus(task: NonNullable<AgentTeamMainThreadCard['task']>, humanMemberId: AgentTeamMemberId | undefined, t: TeamConversationProps['t']): string {
  return task.reviewRecipient ? reviewLabel(task.reviewRecipient, t, humanMemberId) : formatTaskStatus(task.status, t)
}

/** One compact row per linked Task. Only the source can carry an unread mark. */
export function TeamLinkedTasks({ cards, onOpenTask, roster, t }: {
  readonly roster: {
    readonly members: readonly AgentTeamClientMemberStatus[]
    readonly humanMemberId: AgentTeamMemberId | undefined
    readonly humanName: string
  }
  readonly cards: readonly AgentTeamThreadTaskCard[] | undefined
  readonly onOpenTask: (threadRef: AgentTeamThreadRef, taskRef: AgentTeamTaskRef, taskNumber: number) => void
  readonly t: TeamConversationProps['t']
}) {
  if (!cards?.length) return null
  const label = t('linkedTasks', { count: cards.length })
  return <div role="group" aria-label={label} className={streamCss.linkedTasks} data-linked-tasks="">
    <span className={streamCss.linkedHeading}>{label}</span>
    {cards.map(({ card }) => {
      const { task } = card
      const title = plainGist(card.anchor.preview)
      const status = taskCardStatus(task, roster.humanMemberId, t)
      const actor = rosterAccountableOwner(roster.members, roster.humanMemberId, roster.humanName, task.accountable)
      const owner = accountableLabel(actor, roster.humanMemberId, t)
      return <button key={task.taskRef} type="button" className={streamCss.linkedTask}
        aria-label={`${t('openTaskCard', { number: task.taskNumber, title })} · ${status} · ${owner}`}
        onClick={() => { onOpenTask(card.threadRef, task.taskRef, task.taskNumber) }}>
        <TeamStateDot size={8} state={taskStatusDot(task.status)} />
        <span>#{task.taskNumber}</span>
        <span className={streamCss.linkedCopy}>
          <span className={streamCss.linkedTitle}>{title}</span>
          <span className={streamCss.linkedOwner}>{owner}</span>
        </span>
        <span className={streamCss.linkedStatus}>{status}</span>
      </button>
    })}
  </div>
}

/**
 * One Thread as a card: the current state of the Thread at the place its anchor was written, rebuilt from the Host's
 * projection on every read. It is the door itself, so it carries no separate row.
 *
 * One component serves every face that shows this projection — the Project's Main stream, a taskless discussion's side
 * panel, and the discussion's own Thread page — because a Task's status, owners or reply count must not depend on which
 * surface the reader happened to open it from.
 */
export function TeamThreadCard({ card, unread, human, humanMemberId, accountableOwner, t, onOpen }: {
  readonly card: AgentTeamMainThreadCard
  readonly unread: boolean
  readonly human: TeamAvatarHuman | undefined
  readonly humanMemberId: AgentTeamMemberId | undefined
  /** The board's own person, resolved by the caller's roster: a Task's card names who holds it. */
  readonly accountableOwner: AgentTeamInboxActor | undefined
  readonly t: TeamConversationProps['t']
  readonly onOpen: () => void
}) {
  const task = card.task
  const status = task && taskCardStatus(task, humanMemberId, t)
  const title = plainGist(card.anchor.preview)
  const resolved = task?.status === 'done' || task?.status === 'closed'
  const owners = namedAvatarOwners(task?.liveClaimOwners ?? [], human)
  // Only a seat that was actually drawn stands for its person; an unresolved owner keeps their face in the group.
  const credit = taskClaimCredit(owners, task?.status, t, accountableOwner?.memberId)
  const replies = t('cardReplies', { count: card.replyCount })
  const people = card.participants.length === 0 || task !== undefined ? undefined : t('cardParticipants', { count: card.participants.length })
  const label = [
    task === undefined ? t('openDiscussionCard', { title }) : t('openTaskCard', { number: task.taskNumber, title }),
    status,
    accountableOwner === undefined ? undefined : accountableLabel(accountableOwner, humanMemberId, t),
    task === undefined || resolved ? undefined : owners.length === 0 ? t('taskAwaitingClaim') : claimersLabel(owners, task.status, t),
    replies,
    people,
    unread ? t('cardUnread') : undefined,
  ].filter((part): part is string => part !== undefined).join(' · ')
  return <button
    type="button"
    className={streamCss.card}
    data-main-card={task === undefined ? 'discussion' : 'task'}
    {...(resolved ? { 'data-resolved': '' } : {})}
    aria-label={label}
    onClick={onOpen}
  >
    <span className={streamCss.cardHead}>
      <span className={streamCss.cardKind}>
        {task === undefined ? t('discussionLabel') : <>
          <TeamStateDot size={8} state={taskStatusDot(task.status)} />
          {t('taskLabel', { number: task.taskNumber })}
        </>}
      </span>
      {task !== undefined && <span className={streamCss.cardStatus}>{status}</span>}
      {accountableOwner !== undefined && <TeamOwnerSeat owner={accountableOwner} delivered={credit.ownerDelivered} human={human} humanMemberId={humanMemberId} t={t} />}
      {task !== undefined && !resolved && owners.length === 0 && <span>{t('taskAwaitingClaim')}</span>}
      {task !== undefined && !resolved && credit.executors.length > 0 && <span className={streamCss.cardExecutor}>
        <TeamAvatarStack owners={credit.executors} label={credit.label} human={human} />
        <span>{credit.role}</span>
      </span>}
      <span className={streamCss.cardMeta}>
        <span>{replies}</span>
        {people !== undefined && <span>{people}</span>}
        <time dateTime={card.newestOccurredAt} title={formatAbsoluteTime(card.newestOccurredAt)}>{formatInboxTime(card.newestOccurredAt, t)}</time>
      </span>
    </span>
    <span className={streamCss.cardTitle}>{title}</span>
  </button>
}
