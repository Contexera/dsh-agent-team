import type { CSSProperties } from 'react'
import type { AgentTeamMemberId } from '@contexera/dsh-agent-team/types'
import { useAvatarImage } from './avatar-image.ts'
import { useMemberAvatarUrl } from './member-avatars.ts'
import { identityInitial, memberHue } from './team-formatters.ts'
import css from './avatar-stack.module.css'

/** Distinct owners past this count collapse into one `+N` chip. */
const MAX_VISIBLE = 3

interface TeamAvatarOwner {
  readonly memberId: AgentTeamMemberId
  readonly name: string
}

/** The Human's picture comes from the Client identity; the chip falls back to this name's initial. */
export interface TeamAvatarHuman {
  readonly memberId: AgentTeamMemberId
  readonly name: string
  readonly avatarUrl?: string | undefined
}

/** The Client's Human identity outranks the Host-projected name, so a rename moves label and initial together. */
export function namedAvatarOwners(owners: readonly TeamAvatarOwner[], human: TeamAvatarHuman | undefined): readonly TeamAvatarOwner[] {
  if (human === undefined) return owners
  return owners.map(owner => owner.memberId === human.memberId ? { memberId: owner.memberId, name: human.name } : owner)
}

/** The circles are presentational, so the stack is one `role="img"` whose label carries the whole roster. */
export function TeamAvatarStack({ owners, label, human }: {
  readonly owners: readonly TeamAvatarOwner[]
  readonly label: string
  readonly human?: TeamAvatarHuman | undefined
}) {
  if (owners.length === 0) return null
  const shown = owners.slice(0, MAX_VISIBLE)
  const overflow = owners.length - shown.length
  return <span className={css.stack} role="img" aria-label={label}>
    {shown.map(owner => <TeamAvatarFace key={owner.memberId} owner={owner} human={human} />)}
    {overflow > 0 && <span className={css.overflow}>{`+${overflow}`}</span>}
  </span>
}

/**
 * One face at the size a row draws people, so a stack's circles and a seat's person are the same mark. An absent or
 * undecodable picture keeps the initial.
 */
export function TeamAvatarFace({ owner, human }: {
  readonly owner: TeamAvatarOwner
  readonly human: TeamAvatarHuman | undefined
}) {
  const isHuman = human !== undefined && owner.memberId === human.memberId
  const memberUrl = useMemberAvatarUrl(isHuman ? undefined : owner.memberId)
  const image = useAvatarImage(isHuman ? human.avatarUrl : memberUrl)
  const hue = { '--team-avatar-hue': memberHue(owner.memberId) } as CSSProperties
  if (image.image.kind === 'initial') return <span className={css.avatar} style={hue}>{identityInitial(owner.name)}</span>
  return <img className={css.avatarImage} style={hue} src={image.image.src} alt="" aria-hidden="true" onError={image.failed} />
}
