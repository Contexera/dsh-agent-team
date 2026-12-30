import { useId, useRef, useState } from 'react'
import type { AgentTeamClientMemberStatus } from '@contexera/dsh-agent-team/types'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { HUMAN_AVATAR_MAX_BYTES } from '@contexera/dsh-agent-team/human-settings'
import { removeMemberAvatar, replaceMemberAvatar, useMemberAvatarUrl } from './member-avatars.ts'
import type { TeamSidebarProps } from './slots.ts'
import createCss from './create.module.css'

/** One Agent's picture: its own write, saved as soon as the file is chosen. */
export function MemberAvatarSection({ status, disabled, t }: {
  readonly status: AgentTeamClientMemberStatus
  readonly disabled: boolean
  readonly t: TeamSidebarProps['t']
}) {
  const headingId = useId()
  const picker = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const memberId = status.member.memberId
  const hasAvatar = useMemberAvatarUrl(memberId) !== undefined
  const run = async (action: () => Promise<void>): Promise<void> => {
    setPending(true)
    setError(undefined)
    try {
      await action()
    } catch (cause) {
      setError(t('memberAvatarFailed', { message: cause instanceof Error ? cause.message : String(cause) }))
    } finally {
      setPending(false)
    }
  }
  const pick = (file: File | undefined): void => {
    if (file === undefined) return
    if (!file.type.startsWith('image/')) setError(t('humanSettingsAvatarNotImage'))
    else if (file.size > HUMAN_AVATAR_MAX_BYTES) setError(t('humanSettingsAvatarTooLarge'))
    else void run(() => replaceMemberAvatar(memberId, file))
  }
  return (
    <div className={createCss.section} role="group" aria-labelledby={headingId} data-team-member-photo>
      <div className={createCss.recycleRow}>
        <div className={createCss.recycleInfo}>
          <h3 className={createCss.groupHeading} id={headingId}>{t('memberAvatarTitle')}</h3>
          <p className={createCss.notice}>{t('memberAvatarHint')}</p>
        </div>
        <div className={createCss.recycleActions}>
          <input ref={picker} type="file" accept="image/*" tabIndex={-1} aria-hidden="true" hidden
            onChange={event => { pick(event.target.files?.[0]); event.target.value = '' }} />
          <Button size="sm" variant="outline" disabled={disabled || pending} onClick={() => { picker.current?.click() }}>
            {pending ? t('humanSettingsUploading') : hasAvatar ? t('humanSettingsReplace') : t('humanSettingsUpload')}
          </Button>
          {hasAvatar && <Button size="sm" variant="outline" disabled={disabled || pending}
            onClick={() => { void run(() => removeMemberAvatar(memberId)) }}>
            {t('humanSettingsRemoveAvatar')}
          </Button>}
        </div>
      </div>
      {error !== undefined && <p className={createCss.error} role="alert">{error}</p>}
    </div>
  )
}
