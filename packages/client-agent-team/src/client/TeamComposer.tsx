import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { AgentTeamClientMemberStatus, AgentTeamMemberId } from '@contexera/dsh-agent-team/types'
import { IconPaperclipOutlineMedium, IconSendOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamConversationProps } from './slots.ts'
import type { TeamDraftKey, TeamDraftStore } from './drafts.ts'
import type { ProjectTaskSource, ReplyTarget } from './composer-sends.ts'
import { TeamPresenceDot } from './TeamPresenceDot.tsx'
import { mentionSurfaceOf, type MentionGroupKey } from './mention-presentation.ts'
import { useComposerFiles } from './composer-files.ts'
import { useComposerMentions } from './composer-mentions.ts'
import { HUMAN_MEMBER_ID, mentionedMemberIds } from './message-mentions.ts'
import { plainGist } from './text-gist.ts'
import css from './composer.module.css'
import { formatByteSize } from './attachment-preview.ts'
import { DraftImagePreview } from './DraftImagePreview.tsx'

/** The Human is never delivered to (they read the Thread directly), so quoting them, even oneself, joins no row. */
function deliverableRecipients(
  draft: string,
  members: readonly AgentTeamClientMemberStatus[],
  replyTo: ReplyTarget | undefined,
): readonly AgentTeamMemberId[] {
  return [...new Set<AgentTeamMemberId>([
    ...mentionedMemberIds(draft, members),
    ...(replyTo?.memberId === undefined || replyTo.memberId === HUMAN_MEMBER_ID ? [] : [replyTo.memberId]),
  ])].sort()
}

export function TeamComposer({ members, followerMemberIds, projectMemberIds, ownerMemberIds, drafts, draftKey, pending, notice, error, onEdit, onSubmit, placeholder, pendingFiles, onFilesChange, replyTo, onCancelReply, taskSource, onCancelSource, toolbarExtra, t }: {
  readonly members: readonly AgentTeamClientMemberStatus[]
  /** Current Thread followers; the Thread surface passes them so they form this Thread's group. */
  readonly followerMemberIds?: ReadonlySet<AgentTeamMemberId>
  /** Every Member taking part in the Project; the rest of the roster is a Workspace peer a pick would enroll. */
  readonly projectMemberIds?: ReadonlySet<AgentTeamMemberId>
  /** The Project's Agent owners; they lead the list. */
  readonly ownerMemberIds?: ReadonlySet<AgentTeamMemberId>
  /** Subscribing here, not in the hosting page, keeps a keystroke from re-rendering the timeline. */
  readonly drafts: TeamDraftStore
  readonly draftKey: TeamDraftKey
  readonly pending: boolean
  readonly notice?: string
  readonly error?: string
  /** The Human edited the draft: the hosting page drops its one-shot send state. */
  readonly onEdit?: () => void
  readonly onSubmit: () => void
  readonly placeholder?: string
  /** Upload-capable surfaces pass this to enable the "+" file picker; the reply path omits it. */
  readonly pendingFiles?: readonly File[]
  readonly onFilesChange?: (files: readonly File[]) => void
  readonly taskSource?: ProjectTaskSource | undefined
  readonly onCancelSource?: (() => void) | undefined
  readonly replyTo?: ReplyTarget | undefined
  readonly onCancelReply?: (() => void) | undefined
  /** Extra controls after the attach button, for surfaces whose send has modes. */
  readonly toolbarExtra?: ReactNode
  readonly t: TeamConversationProps['t']
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const rootRef = useRef<HTMLFormElement>(null)
  const composingRef = useRef(false)
  // Subscribing per key keeps a keystroke off both the timeline and sibling composers.
  const subscribeDraft = useCallback((listener: () => void) => drafts.subscribeKey(draftKey, listener), [drafts, draftKey])
  const { draft } = useSyncExternalStore(subscribeDraft, () => drafts.getSnapshot(draftKey))
  const writeDraft = (nextDraft: string): void => {
    drafts.writeDraft(draftKey, nextDraft)
    onEdit?.()
  }
  const { menuRef, menuMaxHeight, menuOpen, groups, options, activeOption, activeOptionRef, optionIndexById, highlight, updateMention, selectOption, handleKeyDown } =
    useComposerMentions({
      draft,
      surface: mentionSurfaceOf(draftKey),
      members,
      roster: { followers: followerMemberIds, projectMembers: projectMemberIds, owners: ownerMemberIds },
      rootRef,
      inputRef,
      writeDraft,
    })
  const listId = 'team-mention-suggestions'

  useLayoutEffect(() => {
    const input = inputRef.current
    if (input === null) return
    input.style.height = 'auto'
    input.style.height = `${Math.min(input.scrollHeight, 180)}px`
  }, [draft])

  // Team data can load after navigation, so another control may already own focus; do not steal it.
  useEffect(() => {
    const active = document.activeElement
    if (active !== document.body && active?.closest('[aria-current="page"]') === null) return
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  useLayoutEffect(() => {
    if (taskSource) inputRef.current?.focus({ preventScroll: true })
  }, [taskSource])

  // A notice settles after a read-only submission span; restore focus so the Human can keep typing.
  useEffect(() => {
    if (notice === undefined || pending) return
    inputRef.current?.focus({ preventScroll: true })
  }, [notice, pending])

  const { fileInputRef, dropHover, onPickerChange, onPaste, dropHandlers } = useComposerFiles(pending, pendingFiles, onFilesChange)
  const canSubmit = !pending && draft.trim() !== ''

  const memberHandles = useMemo(() => new Map(members.map(status => [status.member.memberId, status.member.handle])), [members])

  const notifiedIds = useMemo(() => deliverableRecipients(draft, members, replyTo), [draft, members, replyTo])

  const groupLabel = (key: MentionGroupKey): string =>
    key === 'owner' ? t('mentionGroupOwner')
      : key === 'thread' ? t('mentionGroupThread')
        : key === 'project' ? t('mentionGroupProject')
          : t('mentionGroupOther')

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    const composing = composingRef.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229
    const sendKey = event.key === 'Enter' && !event.shiftKey && !composing && !event.repeat
    if (handleKeyDown(event, sendKey) || !sendKey) return
    event.preventDefault()
    if (canSubmit) onSubmit()
  }

  return <form ref={rootRef} className={css.root} onSubmit={event => {
    event.preventDefault()
    if (canSubmit) onSubmit()
  }}>
    <div className={css.card} data-team-composer {...dropHandlers}>
      {dropHover && <p className={css.notice} role="status" data-drop-active>{t('composerDropHint')}</p>}
      {notice !== undefined && <p className={css.notice} role="status">{notice}</p>}
      {taskSource !== undefined && <div className={css.replyBanner} data-task-source-banner="" role="status">
        <span className={css.replyBannerBody}>
          <span className={css.replyBannerAuthor}>{t('taskSource')}</span>
          <span className={css.replyBannerText}>{taskSource.preview}</span>
        </span>
        <button type="button" className={css.replyBannerCancel} onClick={onCancelSource} disabled={pending}
          aria-label={t('removeTaskSource')} title={t('removeTaskSource')}>×</button>
      </div>}
      {replyTo !== undefined && <div className={css.replyBanner} data-reply-banner="">
        <span className={css.replyBannerBody}>
          <span className={css.replyBannerAuthor}>{t('replyingTo', { name: replyTo.senderName })}</span>
          <span className={css.replyBannerText}>{plainGist(replyTo.excerpt)}</span>
        </span>
        {onCancelReply !== undefined && <button type="button" className={css.replyBannerCancel} onClick={onCancelReply}
          aria-label={t('cancelReply')} title={t('cancelReply')}>×</button>}
      </div>}
      <div className={css.inputArea}>
        {menuOpen && <div id={listId} ref={menuRef} className={css.mentionMenu} role="listbox" aria-label={t('mentionSuggestions')} style={{ maxHeight: menuMaxHeight }}>
          {options.length === 0
            ? <p className={css.mentionEmpty} role="presentation">{t('mentionNoMatch')}</p>
            : groups.map(group => (
              <div key={group.key} className={css.mentionGroup} role="group" aria-label={groupLabel(group.key)}>
                <p className={css.mentionGroupLabel} aria-hidden="true">{groupLabel(group.key)}</p>
                {group.options.map(status => {
                  const index = optionIndexById.get(status.member.memberId) ?? 0
                  const selected = index === highlight
                  return <button
                    key={status.member.memberId}
                    id={`${listId}-${status.member.memberId}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={css.mentionOption}
                    ref={selected ? activeOptionRef : undefined}
                    onMouseDown={event => { event.preventDefault() }}
                    onClick={() => { selectOption(status) }}
                    data-mention-group={group.key}
                    data-mention-inside={String(group.key !== 'other')}
                  >
                    <TeamPresenceDot status={status} t={t} />
                    <span className={css.mentionName}>@{status.member.handle}</span>
                    <span className={css.mentionDescription}>{status.member.description}</span>
                  </button>
                })}
              </div>
            ))}
        </div>}
        <textarea
          ref={inputRef}
          aria-label={t('messageDraft')}
          aria-autocomplete="list"
          aria-controls={menuOpen ? listId : undefined}
          aria-activedescendant={menuOpen && activeOption !== undefined ? `${listId}-${activeOption.member.memberId}` : undefined}
          aria-expanded={menuOpen}
          value={draft}
          readOnly={pending}
          placeholder={placeholder ?? t('messagePlaceholder')}
          rows={1}
          onChange={event => {
            const nextDraft = event.target.value
            writeDraft(nextDraft)
            updateMention(nextDraft, event.target.selectionStart ?? nextDraft.length)
          }}
          onPaste={onPaste}
          onKeyDown={onKeyDown}
          onSelect={event => { updateMention(event.currentTarget.value, event.currentTarget.selectionStart ?? event.currentTarget.value.length) }}
          onCompositionStart={() => { composingRef.current = true }}
          onCompositionEnd={() => { setTimeout(() => { composingRef.current = false }, 10) }}
        />
      </div>
      {notifiedIds.length > 0 && <p className={css.notifyRow} data-team-notify>{t('composerNotify', { ids: notifiedIds.map(memberId => `@${memberHandles.get(memberId) ?? memberId}`).join(', ') })}</p>}
      {onFilesChange !== undefined && pendingFiles !== undefined && pendingFiles.length > 0 && (
        <ul className={css.fileChips} aria-label={t('attachFiles')}>
          {pendingFiles.map((file, index) => {
            const image = file.type.startsWith('image/')
            return <li key={`${file.name}-${index}`} className={`${css.fileChip} ${image ? css.imageChip! : ''}`}>
              {image && <DraftImagePreview file={file} />}
              <span className={css.fileChipName} title={file.name}>{file.name}<span className={css.fileChipSize}>{formatByteSize(file.size)}</span></span>
              <button type="button" className={css.fileChipRemove} aria-label={t('removeFile', { name: file.name })} disabled={pending}
                onClick={() => { onFilesChange(pendingFiles.filter((_, candidate) => candidate !== index)) }}>×</button>
            </li>
          })}
        </ul>
      )}
      <div className={css.toolbar}>
        {onFilesChange !== undefined && (
          <>
            <input ref={fileInputRef} type="file" multiple className={css.fileInput} aria-hidden="true" tabIndex={-1}
              onChange={onPickerChange} />
            <Tooltip label={t('attachFiles')} side="top" delayMs={500}>
              <button type="button" className={css.attachButton} aria-label={t('attachFiles')}
                disabled={pending} onClick={() => { fileInputRef.current?.click() }}>
                <IconPaperclipOutlineMedium size={14} />
              </button>
            </Tooltip>
          </>
        )}
        {toolbarExtra}
        <button
          type="submit"
          className={css.sendButton}
          aria-label={pending ? t('sendingMessage') : t('sendMessage')}
          disabled={!canSubmit}
          onMouseDown={event => {
            // Keep the composer focused when the send control is clicked.
            event.preventDefault()
            inputRef.current?.focus({ preventScroll: true })
          }}
        >
          <IconSendOutlineRegular size={16} />
        </button>
      </div>
    </div>
    {error !== undefined && <p className={css.error} role="alert">{error}</p>}
  </form>
}
