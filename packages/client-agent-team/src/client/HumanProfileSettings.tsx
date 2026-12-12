import { useId, useRef, useState } from 'react'
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import { HUMAN_AVATAR_MAX_BYTES } from '@contexera/dsh-agent-team/human-settings'
import type { TeamHumanIdentitySnapshot, TeamHumanProfileActionOutcome } from './human-identity.ts'
import type { TeamSettingsProps } from './TeamSettingsSection.tsx'
import { useAvatarImage } from './avatar-image.ts'
import { identityInitial } from './team-formatters.ts'
import css from './team-settings.module.css'

/** A local file-read failure is a refusal; Remote uncertainty is classified by the shared writer. */
async function outcomeOf(action: () => Promise<TeamHumanProfileActionOutcome>): Promise<TeamHumanProfileActionOutcome> {
  try {
    return await action()
  } catch (error) {
    return { kind: 'rejected', message: error instanceof Error ? error.message : String(error) }
  }
}

interface SettingsNotice {
  readonly message: string
  readonly tone: 'error' | 'saved'
  readonly reread: boolean
}

function avatarInitial(name: string | undefined): string {
  return identityInitial((name ?? '').trim()) || 'H'
}

/** `follow` re-syncs the field when the profile changes underneath, without clobbering an in-progress edit. */
type NameDraft =
  | { readonly kind: 'follow' }
  | { readonly kind: 'editing'; readonly text: string }

type HumanProfileSettingsProps = Pick<TeamSettingsProps, 't' | 'identity' | 'saveName' | 'uploadAvatar' | 'removeAvatar'> & {
  readonly profile: TeamHumanIdentitySnapshot
}

export function HumanProfileSettings(props: HumanProfileSettingsProps) {
  const { t, identity, profile } = props
  const [draft, setDraft] = useState<NameDraft>({ kind: 'follow' })
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [rereading, setRereading] = useState(false)
  const [notice, setNotice] = useState<SettingsNotice | null>(null)
  const filePicker = useRef<HTMLInputElement | null>(null)
  const nameId = useId()
  const hintId = useId()

  const name = draft.kind === 'editing' ? draft.text : profile.name ?? ''
  const dirty = draft.kind === 'editing' && draft.text.trim() !== (profile.name ?? '')
  const emptyName = draft.kind === 'editing' && draft.text.trim() === ''
  const hasAvatar = profile.avatarRef !== undefined
  const avatar = useAvatarImage(profile.avatarUrl)
  const writesAvailable = profile.settingsFence !== undefined
  const writesBlocked = notice?.reread === true

  const report = (outcome: TeamHumanProfileActionOutcome, rejected: (message: string) => string): void => {
    if (outcome === undefined) {
      setNotice(null)
      return
    }
    if (outcome.kind === 'saved') {
      setNotice({ message: t('humanSettingsSavedRefreshFailed', { message: outcome.warning }), tone: 'saved', reread: true })
      return
    }
    if (outcome.kind === 'conflict') {
      setNotice({ message: t('humanSettingsProfileConflict'), tone: 'error', reread: true })
      return
    }
    if (outcome.kind === 'uncertain') {
      setNotice({ message: t('humanSettingsResultUnconfirmed', { message: outcome.message }), tone: 'error', reread: true })
      return
    }
    setNotice({ message: rejected(outcome.message), tone: 'error', reread: false })
  }

  const rereadProfile = async (): Promise<void> => {
    setRereading(true)
    await identity.refreshAfterWrite()
    setRereading(false)
    const error = identity.getSnapshot().error
    setNotice(error === undefined ? null : {
      message: t('humanSettingsRereadFailed', { message: error }), tone: 'error', reread: true,
    })
  }

  const submitName = async (): Promise<void> => {
    if (!dirty || emptyName || saving || writesBlocked || !writesAvailable) return
    setSaving(true)
    setNotice(null)
    const outcome = await outcomeOf(() => props.saveName(name.trim()))
    setSaving(false)
    report(outcome, message => t('humanSettingsNameFailed', { message }))
    if (outcome === undefined) setDraft({ kind: 'follow' })
  }

  const pickAvatar = async (file: File | undefined): Promise<void> => {
    if (file === undefined || writesBlocked || !writesAvailable) return
    setNotice(null)
    if (!file.type.startsWith('image/')) {
      setNotice({ message: t('humanSettingsAvatarNotImage'), tone: 'error', reread: false })
      return
    }
    if (file.size > HUMAN_AVATAR_MAX_BYTES) {
      setNotice({ message: t('humanSettingsAvatarTooLarge'), tone: 'error', reread: false })
      return
    }
    setUploading(true)
    const outcome = await outcomeOf(() => props.uploadAvatar(file))
    setUploading(false)
    report(outcome, message => t('humanSettingsAvatarFailed', { message }))
  }

  const removeAvatar = async (): Promise<void> => {
    if (removing || writesBlocked || !writesAvailable) return
    setNotice(null)
    setRemoving(true)
    const outcome = await outcomeOf(() => props.removeAvatar())
    setRemoving(false)
    report(outcome, message => t('humanSettingsAvatarFailed', { message }))
  }

  const identityContent = profile.status === 'loading' && profile.name === undefined
    ? <p className={css.state} role="status">{t('humanSettingsLoading')}</p>
    : profile.name === undefined
      ? <div className={css.noticeBlock}>
        <p className={css.state} role="alert">{t('humanSettingsUnavailable', { message: profile.error ?? '' })}</p>
        <div className={css.stateAction}>
          <Button variant="outline" onClick={() => { void identity.refresh() }}>{t('retry')}</Button>
        </div>
      </div>
      : <div className={css.rows}>
        <div className={css.row}>
          <div className={css.rowText}>
            <label className={css.title} htmlFor={nameId}>{t('humanSettingsName')}</label>
            <div id={hintId} className={emptyName ? css.notice : css.desc}>
              {emptyName ? t('humanSettingsNameEmpty') : t('humanSettingsNameHint')}
            </div>
          </div>
          <form
            className={css.nameForm}
            onSubmit={(event) => {
              event.preventDefault()
              void submitName()
            }}
          >
            <Input
              className={css.nameInput!}
              id={nameId}
              aria-describedby={hintId}
              aria-invalid={emptyName || undefined}
              value={name}
              disabled={saving || rereading || writesBlocked}
              onChange={(event) => { setDraft({ kind: 'editing', text: event.target.value }) }}
            />
            <Button type="submit" variant="primary" disabled={saving || rereading || writesBlocked || !writesAvailable || !dirty || emptyName}>
              {saving ? t('humanSettingsSaving') : t('humanSettingsSave')}
            </Button>
          </form>
        </div>
        <div className={css.row}>
          <div className={css.rowText}>
            <div className={css.title}>{t('humanSettingsAvatar')}</div>
            <div className={css.desc}>{t('humanSettingsAvatarHint')}</div>
          </div>
          <div className={css.controls}>
            {avatar.image.kind === 'initial'
              ? <span className={`${css.identity} ${css.identityFallback}`} data-avatar="initial" aria-hidden="true">{avatarInitial(profile.name)}</span>
              : <img className={`${css.identity} ${css.identityImage}`} data-avatar="image" src={avatar.image.src} alt="" onError={avatar.failed} />}
            <input
              ref={filePicker}
              type="file"
              accept="image/*"
              tabIndex={-1}
              aria-hidden="true"
              hidden
              onChange={(event) => {
                void pickAvatar(event.target.files?.[0])
                event.target.value = ''
              }}
            />
            <Button
              variant="outline"
              disabled={uploading || removing || rereading || writesBlocked || !writesAvailable}
              onClick={() => { filePicker.current?.click() }}
            >
              {uploading ? t('humanSettingsUploading') : hasAvatar ? t('humanSettingsReplace') : t('humanSettingsUpload')}
            </Button>
            {hasAvatar && <Button disabled={uploading || removing || rereading || writesBlocked || !writesAvailable} onClick={() => { void removeAvatar() }}>{removing ? t('humanSettingsRemovingAvatar') : t('humanSettingsRemoveAvatar')}</Button>}
          </div>
        </div>
      </div>

  return <>
    {identityContent}
    {notice === null ? null : <div className={`${css.notice} ${notice.tone === 'saved' ? css.noticeSaved : ''}`} role={notice.tone === 'saved' ? 'status' : 'alert'}>
      <span>{notice.message}</span>
      {notice.reread && <Button variant="outline" disabled={rereading} onClick={() => { void rereadProfile() }}>
        {rereading ? t('humanSettingsRereading') : t('humanSettingsReread')}
      </Button>}
    </div>}
  </>
}
