import type { CSSProperties } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AgentTeamClientMemberStatus } from '@contexera/dsh-agent-team/types'
import { useAvatarImage } from './avatar-image.ts'
import { useMemberAvatarUrl } from './member-avatars.ts'
import type { TeamSidebarProps } from './slots.ts'
import { identityInitial, memberHue } from './team-formatters.ts'
import { presenceDotState, presenceLabel } from './TeamPresenceDot.tsx'
import { TeamStateDot } from './TeamStateDot.tsx'
import css from './sidebar.module.css'

export function TeamMemberAvatar({ status, t }: {
  readonly status: AgentTeamClientMemberStatus
  readonly t: TeamSidebarProps['t']
}) {
  const label = presenceLabel(status, t)
  const state = presenceDotState(status.presence)
  const avatar = useAvatarImage(useMemberAvatarUrl(status.member.memberId))
  return (
    <Tooltip label={label} delayMs={300}>
      <span
        className={css.agentAvatar}
        style={{ '--team-avatar-hue': memberHue(status.member.memberId) } as CSSProperties}
        role="img"
        aria-label={label}
      >
        {avatar.image.kind === 'initial'
          ? identityInitial(status.member.handle)
          : <img className={css.agentAvatarImage} src={avatar.image.src} alt="" onError={avatar.failed} />}
        <span className={css.agentAvatarBadge} aria-hidden="true">
          <TeamStateDot state={state} />
        </span>
      </span>
    </Tooltip>
  )
}
