import { formatTeamTimestamp } from '@contexera/dsh-agent-team/time-format'
import { boundedSubject } from './subject.ts'
import type { AgentTeamThreadTaskCard } from '@contexera/dsh-agent-team/types'

/** A linked Task is a projection of current state and never adds an unread fact. */
export interface TaskCardView {
  readonly taskRef: string
  readonly taskNumber: number
  readonly threadRef: string
  readonly sequence: number
  readonly occurredAt: string
  readonly subject: string
  readonly status: string
  readonly resolution: string
  readonly accountable: string
  readonly reviewRecipient?: string
}

export const TASK_CARD_SCHEMA = {
  type: 'object', additionalProperties: false, properties: {
    taskRef: { type: 'string', required: true }, taskNumber: { type: 'number', required: true }, threadRef: { type: 'string', required: true },
    sequence: { type: 'number', required: true }, occurredAt: { type: 'string', required: true }, subject: { type: 'string', required: true },
    reviewRecipient: { type: 'string' }, status: { type: 'string', required: true }, resolution: { type: 'string', required: true }, accountable: { type: 'string', required: true },
  },
} as const

export function taskCardView(entry: AgentTeamThreadTaskCard): TaskCardView {
  // Flattened from the shared card: the model-facing view keeps its own stable field set, so the Host projection can
  // grow without changing what a tool result declares.
  const card = entry.card
  return { taskRef: card.task.taskRef, taskNumber: card.task.taskNumber, threadRef: card.threadRef, sequence: entry.sequence,
    occurredAt: card.anchor.occurredAt, subject: boundedSubject(card.anchor.preview), status: card.task.status, resolution: card.task.resolution,
    accountable: card.task.accountable,
    ...(card.task.reviewRecipient === undefined ? {} : { reviewRecipient: card.task.reviewRecipient.memberId }) }
}

// A single source can accumulate arbitrarily many links. Keep room for the fact
// being acknowledged and expose the complete projection through read-only history.
const READ_LINK_LIMIT = 8

export function readTaskLinks<T extends { taskCards?: readonly unknown[]; sources?: readonly unknown[] }>(value: T) {
  const cards = value.taskCards ?? []
  const sources = value.sources ?? []
  return {
    ...value,
    ...(cards.length > READ_LINK_LIMIT ? { taskCards: cards.slice(-READ_LINK_LIMIT), omittedTaskCards: cards.length - READ_LINK_LIMIT } : {}),
    ...(sources.length > READ_LINK_LIMIT ? { sources: sources.slice(0, READ_LINK_LIMIT), omittedSources: sources.length - READ_LINK_LIMIT } : {}),
  }
}

export function reviewBy(recipient: string | undefined): string {
  return recipient === undefined ? '' : ` · review by ${recipient}`
}

/** One card line, marked as a projection so it never reads as a fact: where the Task was created, its current state, and the Thread to open it on. */
export function taskCardLine(card: TaskCardView): string {
  return `${card.sequence} ${formatTeamTimestamp(card.occurredAt)} [task card] Task ${card.taskRef} (#${card.taskNumber}), ${card.status}/${card.resolution} · accountable ${card.accountable}${reviewBy(card.reviewRecipient)} — ${card.subject} · ${card.threadRef}`
}
