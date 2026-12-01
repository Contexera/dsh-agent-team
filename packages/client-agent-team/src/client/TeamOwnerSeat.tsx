import type { AgentTeamInboxActor, AgentTeamMemberId } from '@contexera/dsh-agent-team/types'
import type { TeamConversationProps } from './slots.ts'
import { TeamAvatarFace, type TeamAvatarHuman } from './TeamAvatarStack.tsx'
import { accountableLabel, accountableWord } from './team-formatters.ts'
import css from './owner-seat.module.css'

/**
 * Reuse the stack's face instead of adding a visible handle to every Task. The short role word doesn't identify
 * the person on its own, so the seat and the card's accessible name share the full accountable label.
 */
export function TeamOwnerSeat({ owner, human, humanMemberId, t }: {
  readonly owner: AgentTeamInboxActor
  readonly human: TeamAvatarHuman | undefined
  readonly humanMemberId: AgentTeamMemberId | undefined
  readonly t: TeamConversationProps['t']
}) {
  const label = accountableLabel(owner, humanMemberId, t)
  return <span className={css.seat} data-team-owner role="img" aria-label={label} title={label}>
    <TeamAvatarFace owner={owner} human={human} />
    <span className={css.standing}>{accountableWord(owner, humanMemberId, t)}</span>
  </span>
}
