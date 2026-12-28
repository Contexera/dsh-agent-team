import type { ReactNode, Ref } from 'react'
import type { AgentTeamMemberId, AgentTeamTaskBoard, AgentTeamTaskBoardItem, AgentTeamThreadRef } from '@contexera/dsh-agent-team/types'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamConversationProps } from './slots.ts'
import { namedAvatarOwners, type TeamAvatarHuman } from './TeamAvatarStack.tsx'
import { BoardCardFoot } from './BoardCardFoot.tsx'
import { TeamCountBadge } from './TeamCountBadge.tsx'
import { TeamStateDot } from './TeamStateDot.tsx'
import { plainGist } from './text-gist.ts'
import { claimersLabel, formatTaskStatus, taskActionLabel, taskStatusDot } from './team-formatters.ts'
import projectCss from './project.module.css'
import css from './conversation.module.css'

type Translate = TeamConversationProps['t']

const OPEN_COLUMNS = [
  ['todo', 'taskStatusTodo'],
  ['in_progress', 'taskStatusInProgress'],
  ['in_review', 'taskStatusInReview'],
] as const

const FINISHED_COLUMN = 'boardFinished'

interface TaskBoardColumn {
  readonly label: (typeof OPEN_COLUMNS)[number][1] | typeof FINISHED_COLUMN
  readonly items: readonly AgentTeamTaskBoardItem[]
}

function isResolved(item: AgentTeamTaskBoardItem): boolean {
  return item.task.status === 'done' || item.task.status === 'closed'
}

export function taskBoardColumns(items: readonly AgentTeamTaskBoardItem[], includeFinished = false): readonly TaskBoardColumn[] {
  const open = OPEN_COLUMNS.map(([status, label]) => ({ label, items: items.filter(item => item.task.status === status) }))
  return includeFinished ? [...open, { label: FINISHED_COLUMN, items: items.filter(isResolved) }] : open
}

export function TaskBoardColumns({ columns, renderCard, finishedAction, t }: {
  readonly columns: readonly TaskBoardColumn[]
  readonly renderCard: (item: AgentTeamTaskBoardItem) => ReactNode
  readonly finishedAction?: ReactNode
  readonly t: Translate
}) {
  return <div className={projectCss.boardColumns}>
    {columns.map(column => <div className={projectCss.boardColumn} key={column.label}>
      <div className={projectCss.boardColumnHead}>{t(column.label)}<span className={projectCss.boardColumnCount}>{column.items.length}</span></div>
      {column.label === FINISHED_COLUMN && finishedAction}
      {column.items.map(renderCard)}
    </div>)}
  </div>
}

export function TaskBoardCard({ item, project, workspaceTitle, humanMemberId, t, onOpen }: {
  readonly item: AgentTeamTaskBoardItem
  readonly project?: { readonly unread: number; readonly human: TeamAvatarHuman | undefined }
  readonly workspaceTitle?: string | undefined
  readonly humanMemberId: AgentTeamMemberId | undefined
  readonly t: Translate
  readonly onOpen: () => void
}) {
  const number = project === undefined ? item.taskNumber : item.taskNumber ?? 0
  const subject = plainGist(item.subject)
  const unread = project?.unread ?? 0
  const outcome = isResolved(item) ? formatTaskStatus(item.task.status, t) : undefined
  const action = outcome ?? taskActionLabel(item, t)
  const label = project === undefined ? undefined
    : `${unread > 0 ? t('openTaskUnread', { number, count: unread }) : t('openTask', { number })}${(item.reviewRecipient || outcome) && action ? ` · ${action}` : ''}`
  const description = project === undefined ? undefined : [
    item.reviewRecipient || outcome ? undefined : action,
    item.liveClaimOwners.length ? claimersLabel(namedAvatarOwners(item.liveClaimOwners, project.human), item.task.status, t) : undefined,
  ].filter(Boolean).join(' · ') || undefined
  const scopePrefix = workspaceTitle === undefined ? item.projectName : `${workspaceTitle} / ${item.projectName}`
  return <button
    type="button"
    className={projectCss.boardCard}
    data-team-task-ref={project === undefined ? undefined : item.task.taskRef}
    data-resolved={project !== undefined && isResolved(item) ? '' : undefined}
    aria-label={label}
    aria-description={description}
    onClick={onOpen}
  >
    <span className={projectCss.boardCardNum}>
      <TeamStateDot size={8} state={taskStatusDot(item.task.status)} />
      {t('taskLabel', { number })}
      {action && <span className={item.nextAction ? projectCss.boardAcceptBadge : projectCss.boardReviewBy}>{action}</span>}
      {project !== undefined && <TeamCountBadge count={unread} />}
    </span>
    <span className={projectCss.boardCardTitle}>{project === undefined ? `${scopePrefix}: ${subject}` : subject}</span>
    <BoardCardFoot item={item} human={project?.human} humanMemberId={humanMemberId} t={t} />
  </button>
}

export function TeamProjectBoard({ board, error, finishedHasMore, expanding, onExpand, unreadByThread, human, humanMemberId, onOpen, panelRef, panelId, labelledBy, t }: {
  readonly board: AgentTeamTaskBoard | undefined
  readonly error: string | undefined
  readonly finishedHasMore: boolean
  readonly expanding: boolean
  readonly onExpand: () => void
  readonly unreadByThread: ReadonlyMap<AgentTeamThreadRef, number>
  readonly human: TeamAvatarHuman | undefined
  readonly humanMemberId: AgentTeamMemberId | undefined
  readonly onOpen: (item: AgentTeamTaskBoardItem) => void
  readonly panelRef: Ref<HTMLElement>
  readonly panelId: string
  readonly labelledBy: string
  readonly t: Translate
}) {
  const columns = taskBoardColumns([...(board?.open ?? []), ...(board?.finished ?? [])], true)
  const hasCards = columns.some(column => column.items.length > 0)
  return <section ref={panelRef} id={panelId} role="tabpanel" aria-labelledby={labelledBy} className={projectCss.board}>
    {error !== undefined && <p className={css.error} role="alert">{error}</p>}
    {error === undefined && board === undefined && <div className={css.emptySurface}><p className={css.loadingState}><span className={css.loadingMark} aria-hidden="true" />{t('boardLoading')}</p></div>}
    {error === undefined && board !== undefined && !hasCards && <div className={css.emptySurface}><p className={css.emptyState}>{t('boardEmpty')}</p></div>}
    {hasCards && <TaskBoardColumns
      columns={columns}
      finishedAction={finishedHasMore && <div className={projectCss.boardColumnExpand}><Button size="sm" variant="outline" disabled={expanding} onClick={onExpand}>{t('boardShowAllFinished')}</Button></div>}
      renderCard={item => <TaskBoardCard
        key={item.task.taskRef}
        item={item}
        project={{ unread: unreadByThread.get(item.threadRef) ?? 0, human }}
        humanMemberId={humanMemberId}
        t={t}
        onOpen={() => { onOpen(item) }}
      />}
      t={t}
    />}
  </section>
}
