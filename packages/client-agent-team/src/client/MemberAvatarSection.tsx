import { useId, useRef, useState, type CSSProperties } from 'react'
import type { AgentTeamClientMemberStatus } from '@contexera/dsh-agent-team/types'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { HUMAN_AVATAR_MAX_BYTES } from '@contexera/dsh-agent-team/human-settings'
import { useAvatarImage } from './avatar-image.ts'
import {
  removeMemberAvatar,
  replaceMemberAvatar,
  useMemberAvatarUrl,
  type MemberAvatarWriteOutcome,
} from './member-avatars.ts'
import { identityInitial, memberHue } from './team-formatters.ts'
import type { TeamSidebarProps } from './slots.ts'
import createCss from './create.module.css'

interface AvatarNotice {
  readonly tone: 'error' | 'saved'
  readonly message: string
}

/** One Agent's avatar: mirrors Human Settings (preview beside actions), saved as soon as a file is chosen. */
export function MemberAvatarSection({ status, disabled, t }: {
  readonly status: AgentTeamClientMemberStatus
  readonly disabled: boolean
  readonly t: TeamSidebarProps['t']
}) {
  const headingId = useId()
  const picker = useRef<HTMLInputElement>(null)
  const uploadButton = useRef<HTMLButtonElement>(null)
  const [action, setAction] = useState<'uploading' | 'removing'>()
  const [notice, setNotice] = useState<AvatarNotice>()
  const memberId = status.member.memberId
  const avatarUrl = useMemberAvatarUrl(memberId)
  const avatar = useAvatarImage(avatarUrl)
  const hasAvatar = avatarUrl !== undefined
  const busy = action !== undefined
  const hue = { '--team-avatar-hue': memberHue(memberId) } as CSSProperties

  const run = async (
    kind: 'uploading' | 'removing',
    execute: () => Promise<MemberAvatarWriteOutcome>,
  ): Promise<void> => {
    setAction(kind)
    setNotice(undefined)
    try {
      const outcome = await execute()
      if (outcome.kind === 'saved-refresh-failed') {
        setNotice({ tone: 'saved', message: t('humanSettingsSavedRefreshFailed', { message: outcome.message }) })
      } else if (kind === 'removing') {
        queueMicrotask(() => { uploadButton.current?.focus() })
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      setNotice({
        tone: 'error',
        message: t(kind === 'removing' ? 'memberAvatarRemoveFailed' : 'memberAvatarFailed', { message }),
      })
    } finally {
      setAction(undefined)
    }
  }

  const pick = (file: File | undefined): void => {
    if (file === undefined) return
    if (!file.type.startsWith('image/')) setNotice({ tone: 'error', message: t('humanSettingsAvatarNotImage') })
    else if (file.size === 0) setNotice({ tone: 'error', message: t('memberAvatarEmpty') })
    else if (file.size > HUMAN_AVATAR_MAX_BYTES) setNotice({ tone: 'error', message: t('humanSettingsAvatarTooLarge') })
    else void run('uploading', () => replaceMemberAvatar(memberId, file))
  }

  return (
    <div className={createCss.avatarSection} role="group" aria-labelledby={headingId} data-team-member-photo>
      <div className={createCss.avatarRow}>
        <div className={createCss.avatarInfo}>
          <h3 className={createCss.groupHeading} id={headingId}>{t('memberAvatarTitle')}</h3>
          <p className={createCss.avatarHint}>{t('memberAvatarHint')}</p>
        </div>
        <div className={createCss.avatarControls}>
          {avatar.image.kind === 'initial'
            ? <span className={`${createCss.avatarPreview} ${createCss.avatarPreviewFallback}`} style={hue} data-avatar="initial" aria-hidden="true">
                {identityInitial(status.member.handle)}
              </span>
            : <img className={`${createCss.avatarPreview} ${createCss.avatarPreviewImage}`} style={hue} data-avatar="image" src={avatar.image.src} alt="" aria-hidden="true" onError={avatar.failed} />}
          <input ref={picker} type="file" accept="image/*" tabIndex={-1} aria-hidden="true" hidden
            onChange={event => { pick(event.target.files?.[0]); event.target.value = '' }} />
          <Button ref={uploadButton} size="sm" variant="outline" disabled={disabled || busy} onClick={() => { picker.current?.click() }}>
            {action === 'uploading' ? t('humanSettingsUploading') : hasAvatar ? t('humanSettingsReplace') : t('humanSettingsUpload')}
          </Button>
          {hasAvatar && <Button size="sm" disabled={disabled || busy}
            onClick={() => { void run('removing', () => removeMemberAvatar(memberId)) }}>
            {action === 'removing' ? t('humanSettingsRemovingAvatar') : t('humanSettingsRemoveAvatar')}
          </Button>}
        </div>
      </div>
      {notice !== undefined && (
        <p className={notice.tone === 'error' ? createCss.error : createCss.notice} role={notice.tone === 'error' ? 'alert' : 'status'}>
          {notice.message}
        </p>
      )}
    </div>
  )
}
