import type { AgentTeamInboxActor, AgentTeamMemberId } from '@contexera/dsh-agent-team/types'
import type { TeamConversationProps } from './slots.ts'
import { TeamAvatarFace, type TeamAvatarHuman } from './TeamAvatarStack.tsx'
import { accountableLabel, accountableWord } from './team-formatters.ts'
import css from './owner-seat.module.css'

/**
 * Reuse the stack's face instead of adding a visible handle to every Task. The short role word doesn't identify
 * the person on its own, so the seat and the card's accessible name share the full accountable label.
 */
export function TeamOwnerSeat({ owner, human, humanMemberId, delivered, t }: {
  readonly delivered?: boolean
  readonly owner: AgentTeamInboxActor
  readonly human: TeamAvatarHuman | undefined
  readonly humanMemberId: AgentTeamMemberId | undefined
  readonly t: TeamConversationProps['t']
}) {
  const suffix = delivered ? ` · ${t('taskDeliveredRole')}` : ''
  const label = accountableLabel(owner, humanMemberId, t) + suffix
  return <span className={css.seat} data-team-owner role="img" aria-label={label} title={label}>
    <TeamAvatarFace owner={owner} human={human} />
    <span className={css.standing}>{accountableWord(owner, humanMemberId, t)}{suffix}</span>
  </span>
}
