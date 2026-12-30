import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { MarkdownText, Menu, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MarkdownFileMentions, MarkdownLabels, MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { AgentTeamAttachmentApplication, AgentTeamProjectRef, AgentTeamMemberId, AgentTeamMessageAttachment, AgentTeamMessageRef, AgentTeamTaskRef, AgentTeamThreadRef } from '@contexera/dsh-agent-team/types'
import type { TeamConversationProps } from './slots.ts'
import type { ResolvedMemberRef } from './refs.ts'
import { cachedAttachmentDataUrl, formatByteSize, invalidateAttachmentDataUrl, loadAttachmentPreview } from './attachment-preview.ts'
import { copyText } from './clipboard.ts'
import { cachedResolvedTaskRef, resolveUnknownTaskRefs, useResolvedTaskRefVersion, type ResolvedTaskRef } from './refs.ts'
import { cachedResolvedThreadRef, resolveUnknownThreadRefs, useResolvedThreadRefVersion, type ResolvedThreadRef } from './refs.ts'
import { bodyMentionsHuman, splitMentionNames, unshownMentionNames, type MentionHandle } from './message-mentions.ts'
import { formatAbsoluteTime, formatClockTime, formatMessageTime } from './team-time.ts'
import { useMemberAvatarUrl } from './member-avatars.ts'
import { identityInitial, memberHue } from './team-formatters.ts'
import { isSingleBrandedRef, splitBrandedRefs } from './branded-refs.ts'
import { plainGist } from './text-gist.ts'
import { planMessageBody, shouldClampMessage, type PlannedMessageBody } from './message-body.ts'
import { useAvatarImage } from './avatar-image.ts'
import { useChatStyle } from './chat-style.ts'
import css from './conversation.module.css'

/** Bound inline Thread titles more tightly than cards; strip Markdown before truncating. */
const THREAD_CHIP_TITLE_MAX_CHARACTERS = 40

export interface TeamMessageProps {
  readonly senderName: string
  readonly memberId: AgentTeamMemberId
  /** Human input stays literal text; Agent output renders as Markdown. */
  readonly human: boolean
  readonly body: string
  readonly occurredAt?: string
  /** Structured mention handles of this Message; the only names that render as chips. */
  readonly mentionNames?: readonly MentionHandle[]
  readonly senderTitle?: string
  /** Continuation of one same-sender run: suppress repeated identity chrome. */
  readonly grouped?: boolean
  /** The reader's own name, so the trailing fallback row never repeats it; the body chips it in place. */
  readonly readerName?: string
  /** Resolved quote context from the Host, never the body, so a quote cannot drift from the Message it points at. */
  readonly replyTo?: { readonly senderName: string; readonly excerpt: string; readonly messageRef: AgentTeamMessageRef } | undefined
  /** Pass the ref as an argument so every memoized row can share one stable quote callback. */
  readonly onLinkTask?: ((messageRef: AgentTeamMessageRef) => void) | undefined
  readonly onReply?: ((messageRef: AgentTeamMessageRef) => void) | undefined
  /** Jumps to the Message this one quotes, which travels as the argument; absent keeps the quote inert. */
  readonly onOpenReplyTo?: ((messageRef: AgentTeamMessageRef) => void) | undefined
  /** Stable identity of this Message: the anchor a quote line jumps to. */
  readonly messageRef?: AgentTeamMessageRef
  readonly replyTarget?: boolean
  readonly replyFlash?: boolean
  /** Continuation rows show their time in the empty avatar seat; only the Thread asks for it. */
  readonly showGroupedTime?: boolean
  /** Actions open on a surface without hover; the hosting page owns the flag so only one row holds it. */
  readonly cardOpen?: boolean
  /** Touch-card toggle; absent leaves hover/focus visibility to CSS. */
  readonly onToggleCard?: ((messageRef: AgentTeamMessageRef) => void) | undefined
  /**
   * Whether the surface offers row actions (copy, the reader's mention notice). `inherit` offers them when a quote is
   * offered; `always` offers them without one; `never` withholds them.
   */
  readonly rowActions?: 'inherit' | 'always' | 'never'
  readonly attachments?: readonly AgentTeamMessageAttachment[] | undefined
  /** The Human's uploaded avatar; absent or undecodable bytes draw the initial on the tinted chip. */
  readonly avatarUrl?: string | undefined
  /** Cache readback for thumbnails; absent on surfaces without the remotes. */
  readonly loadAttachment?: TeamConversationProps['getAttachment'] | undefined
  /** Native open/reveal; image zoom remains available without it. */
  readonly openAttachment?: TeamConversationProps['openAttachment']
  /** Current OS handlers for the attachment menu; absent omits "Open with". */
  readonly loadAttachmentApplications?: TeamConversationProps['loadAttachmentApplications']
  readonly t?: TeamConversationProps['t'] | undefined
  /** Navigate resolved body refs; also enables the rich-Markdown chip pass. */
  readonly onOpenRef?: ((ref: string) => void) | undefined
  /** Host lookup for Task numbers not already cached. */
  readonly onResolveTaskRefs?: ((taskRefs: readonly AgentTeamTaskRef[]) => Promise<readonly ResolvedTaskRef[]>) | undefined
  /** Host lookup for Thread titles not already cached. */
  readonly onResolveThreadRefs?: ((threadRefs: readonly AgentTeamThreadRef[]) => Promise<readonly ResolvedThreadRef[]>) | undefined
  /** Roster name for one authored project ref; absent or unknown keeps plain text. */
  readonly projectNameOf?: ((ref: AgentTeamProjectRef) => string | undefined) | undefined
  /** Roster facts for one authored member ref; absent or unknown keeps plain text. */
  readonly memberOf?: ((ref: AgentTeamMemberId) => ResolvedMemberRef | undefined) | undefined
  /** Agent-card session jump; absent keeps known Member chips labelled but inert. */
  readonly onOpenMemberSession?: ((sessionId: SessionId) => void) | undefined
  readonly children?: ReactNode
}

function sameMentionHandle(left: MentionHandle, right: MentionHandle): boolean {
  if (left === right) return true
  if (typeof left === 'string' || typeof right === 'string') return left === right
  if (left.name !== right.name || left.also.length !== right.also.length) return false
  for (let index = 0; index < left.also.length; index += 1) {
    if (left.also[index] !== right.also[index]) return false
  }
  return true
}

function sameMentionNames(left: readonly MentionHandle[] | undefined, right: readonly MentionHandle[] | undefined): boolean {
  if (left === right) return true
  if (left === undefined || right === undefined || left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    if (!sameMentionHandle(left[index]!, right[index]!)) return false
  }
  return true
}

function sameReplyTo(left: TeamMessageProps['replyTo'], right: TeamMessageProps['replyTo']): boolean {
  if (left === right) return true
  if (left === undefined || right === undefined) return false
  return left.senderName === right.senderName && left.excerpt === right.excerpt && left.messageRef === right.messageRef
}

function areMessagePropsEqual(previous: TeamMessageProps, next: TeamMessageProps): boolean {
  const keys = Object.keys(next) as (keyof TeamMessageProps)[]
  if (keys.length !== Object.keys(previous).length) return false
  for (const key of keys) {
    if (key === 'mentionNames') {
      if (!sameMentionNames(previous.mentionNames, next.mentionNames)) return false
      continue
    }
    if (key === 'replyTo') {
      if (!sameReplyTo(previous.replyTo, next.replyTo)) return false
      continue
    }
    if (!Object.is(previous[key], next[key])) return false
  }
  return true
}

/**
 * Ref-cache subscriptions live in the memoized row so cache updates can render it independently.
 * Callers must keep mention names and ref callbacks identity-stable.
 */
export const TeamMessage = memo(function TeamMessage({ senderName, memberId, human, avatarUrl, body, occurredAt, mentionNames, senderTitle, grouped, readerName, replyTo, onReply, onLinkTask, onOpenReplyTo, rowActions, messageRef, replyTarget, replyFlash, showGroupedTime, cardOpen, onToggleCard, attachments, loadAttachment, openAttachment, loadAttachmentApplications, t, onOpenRef, onResolveTaskRefs, onResolveThreadRefs, projectNameOf, memberOf, onOpenMemberSession, children }: TeamMessageProps) {
  const avatarStyle = human ? undefined : { '--team-avatar-hue': memberHue(memberId) } as CSSProperties
  const memberUrl = useMemberAvatarUrl(human ? undefined : memberId as AgentTeamMemberId)
  const identityImage = useAvatarImage(human ? avatarUrl : memberUrl)
  // Chat style is a local reading preference: it turns off run grouping so every Message
  // keeps its own name and avatar, and the reader's own rows move to the right seat.
  const chatStyle = useChatStyle()
  const continuation = grouped === true && !chatStyle
  const canOpenRefs = onOpenRef !== undefined
  // The stored body carries machine-facing `[attachment] <path>` prompt lines; the attachment strip renders from message metadata instead.
  const plan = useMemo(
    () => planMessageBody(body, { human, ...(mentionNames === undefined ? {} : { mentionNames }), canOpenRefs }),
    [body, human, mentionNames, canOpenRefs],
  )
  // The chip names what the body names, not what the Host delivered to: a Thread reaches its Human in every row.
  const mentionedInBody = useMemo(() => bodyMentionsHuman(body, readerName), [body, readerName])
  // The fallback row omits the reader's own name and the author the quote line already names.
  const quoteAuthor = replyTo === undefined ? undefined : replyTo.senderName.replace(/^@/, '')
  const fallbackNames = unshownMentionNames(plan.fallbackNames, readerName, quoteAuthor)
  const displayBody = plan.displayBody
  const { attachmentMenu, setAttachmentMenu, attachmentStatus, openAttachmentNow, revealAttachment, openAttachmentWith, openAttachmentMenu } = useAttachmentActions(openAttachment, t)
  const fileMentions = useMemo<MarkdownFileMentions | undefined>(() => {
    if (attachments === undefined || attachments.length === 0 || openAttachment === undefined) return undefined
    return {
      resolve(value) {
        const token = value.trim()
        if (token === '') return undefined
        const base = token.slice(Math.max(token.lastIndexOf('/'), token.lastIndexOf('\\')) + 1)
        const matches = attachments.filter(item => item.name === token || item.name === base)
        if (matches.length !== 1) return undefined
        const attachment = matches[0]!
        return {
          open: () => { openAttachmentNow(attachment) },
          label: t?.('openFileLabel', { name: attachment.name }) ?? `Open ${attachment.name}`,
          title: token,
          contextMenuProps: {
            onContextMenu: (event) => {
              event.preventDefault()
              const rect = event.currentTarget.getBoundingClientRect()
              openAttachmentMenu(attachment, event.clientX || rect.left + rect.width / 2, event.clientY || rect.top + rect.height / 2)
            },
            onKeyDown: (event) => { attachmentMenuKeyDown(event, (x, y) => { openAttachmentMenu(attachment, x, y) }) },
          },
        }
      },
    }
  }, [attachments, openAttachment, openAttachmentNow, openAttachmentMenu, t])
  const quoteExcerpt = replyTo === undefined ? undefined : plainGist(replyTo.excerpt)
  const { markdownRef, markdownLabels, taskLabel, renderRefs } = useResolvedBodyRefs({
    plan,
    mentionNames,
    onOpenRef,
    onOpenMemberSession,
    onResolveTaskRefs,
    onResolveThreadRefs,
    projectNameOf,
    memberOf,
    t,
  })
  const [expanded, setExpanded] = useState(false)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (copyState === 'idle') return
    const timer = setTimeout(() => { setCopyState('idle') }, 1200)
    return () => { clearTimeout(timer) }
  }, [copyState])
  // Copy authored Markdown, not rendered text; report refusal so it cannot look like an untouched button.
  const copyMessage = useCallback((): void => {
    void copyText(body).then(copied => { setCopyState(copied ? 'copied' : 'failed') })
  }, [body])
  // Links and card controls must not also toggle touch actions.
  const toggleCard = useCallback((event: MouseEvent<HTMLElement>): void => {
    if (onToggleCard === undefined || messageRef === undefined) return
    const target = event.target
    if (target instanceof Element && target.closest('[data-message-card], button, a[href]') !== null) return
    onToggleCard(messageRef)
  }, [messageRef, onToggleCard])
  const clampable = shouldClampMessage(displayBody)
  const clamped = clampable && !expanded
  const bodyNode = plan.render === 'inline' && plan.inline !== undefined
    ? <div className={css.messageText}>
        {plan.inline.segments.map((segment, index) => segment.mention
          ? <span key={index} className={css.mention} data-mention-chip="">{segment.text}</span>
          : <Fragment key={index}>{renderRefs(segment.text)}</Fragment>)}
      </div>
    : plan.render === 'literal'
      ? <div className={css.messageText}>{onOpenRef === undefined ? displayBody : renderRefs(displayBody)}</div>
      : <div ref={markdownRef} className={css.messageMarkdown}><MarkdownText key={`${displayBody}:${onOpenRef === undefined ? 'literal' : 'refs'}`} text={displayBody} labels={markdownLabels} fileMentions={fileMentions} /></div>
  // Chat style paints the words in one bubble per Message; the name line, mention chips,
  // attachments and a feed's entry line stay outside it, so a bubble never swallows chrome.
  const messageContent = <>
    {replyTo !== undefined && (onOpenReplyTo === undefined
      ? <span className={css.quoteLine} data-quote-line="">
          <span className={css.quoteLineBar} aria-hidden="true" />
          <span className={css.quoteLineBody}>
            <span className={css.quoteLineAuthor}>{replyTo.senderName}</span>
            <span className={css.quoteLineText}>{quoteExcerpt}</span>
          </span>
        </span>
      : <button type="button" className={css.quoteLine} data-quote-line="" onClick={() => { onOpenReplyTo(replyTo.messageRef) }}
          title={t?.('openRepliedMessage') ?? 'Go to the quoted message'}>
          <span className={css.quoteLineBar} aria-hidden="true" />
          <span className={css.quoteLineBody}>
            <span className={css.quoteLineAuthor}>{replyTo.senderName}</span>
            <span className={css.quoteLineText}>{quoteExcerpt}</span>
          </span>
        </button>)}
    {/* Keep Markdown mounted while toggling the clamp, or its post-render ref/mention chips are lost. */}
    {clampable ? <div data-document="" className={clamped ? css.messageClamp : undefined}>{bodyNode}</div> : bodyNode}
    {clampable && (
      <button type="button" className={css.messageExpand} data-message-expand="true" aria-expanded={expanded} onClick={() => { setExpanded(value => !value) }}>
        {expanded ? (t?.('collapseMessage') ?? 'Show less') : (t?.('expandMessage') ?? 'Show more')}
      </button>
    )}
  </>
  const copyLabel = copyState === 'copied'
    ? (t?.('copiedMessage') ?? 'Copied')
    : copyState === 'failed' ? (t?.('copyMessageFailed') ?? 'Copy failed') : (t?.('copyMessage') ?? 'Copy')
  return (
    <article className={css.messageRow} data-human={human || undefined} data-grouped={continuation || undefined} data-chat-style={chatStyle || undefined} data-chat-own={(chatStyle && human) || undefined} data-mentions-me={mentionedInBody || undefined} data-message-ref={messageRef} data-replying-to={replyTarget || undefined} data-reply-flash={replyFlash || undefined} data-card-open={cardOpen || undefined} onClick={onToggleCard === undefined ? undefined : toggleCard}>
      {identityImage.image.kind === 'initial'
        ? <div className={css.messageIdentity} data-avatar="initial" style={avatarStyle} aria-hidden="true">{identityInitial(senderName)}</div>
        : <img className={css.messageIdentityImage} data-avatar="image" src={identityImage.image.src} alt="" aria-hidden="true" onError={identityImage.failed} />}
      {/* Use time of day in continuation seats; the date already lives on the identity line and day separator. */}
      {continuation && showGroupedTime === true && occurredAt !== undefined && <span className={css.gutterTime} data-gutter-time="" aria-hidden="true" title={formatAbsoluteTime(occurredAt)}>{formatClockTime(occurredAt)}</span>}
      <div className={css.messageBody}>
        {!continuation && (
          <div className={css.nameRow}>
            <strong {...(senderTitle === undefined ? {} : { title: senderTitle })}>{senderName}</strong>
            {occurredAt !== undefined && <span className={css.messageTime}>{formatMessageTime(occurredAt)}</span>}
          </div>
        )}
        {chatStyle ? <div className={css.chatBubble} data-chat-bubble="">{messageContent}</div> : messageContent}
        {(fallbackNames.length > 0 || plan.fallbackRefs.length > 0) && (
          <div className={css.mentionsRow}>
            {fallbackNames.map(name => <span key={name} className={css.mention} data-mention-chip="">@{name}</span>)}
            {plan.fallbackRefs.map(ref => {
              const resolved = cachedResolvedTaskRef(ref as AgentTeamTaskRef)
              const label = resolved !== undefined && ref.startsWith('task:') ? taskLabel(resolved.taskNumber) : ref
              return <button key={ref} type="button" className={css.refLink} title={ref} onClick={() => { onOpenRef!(ref) }}>{label}</button>
            })}
          </div>
        )}
        {attachments !== undefined && attachments.length > 0 && <TeamAttachmentStrip
          attachments={attachments}
          {...(loadAttachment === undefined ? {} : { loadAttachment })}
          {...(openAttachment === undefined ? {} : { onOpen: openAttachmentNow, onMenu: openAttachmentMenu })}
          {...(t === undefined ? {} : { t })}
        />}
        {attachmentStatus !== undefined && <div className={css.attachmentStatus} role="status">{attachmentStatus}</div>}
        {attachmentMenu !== undefined && openAttachment !== undefined && <TeamAttachmentMenu
          attachment={attachmentMenu.attachment}
          point={{ x: attachmentMenu.x, y: attachmentMenu.y }}
          loadApplications={loadAttachmentApplications}
          onOpen={openAttachmentNow}
          onOpenWith={openAttachmentWith}
          onReveal={revealAttachment}
          onClose={() => { setAttachmentMenu(undefined) }}
          {...(t === undefined ? {} : { t })}
        />}
        {/* A feed's entry line is the row's own chrome, outside any per-message surface. */}
        {children}
      </div>
      {(rowActions !== 'never' && (rowActions === 'always' || onReply !== undefined)) && <div className={css.messageCard} data-message-card="">
        {mentionedInBody && <span className={css.cardMention} data-mentions-you="">{t?.('mentionsMe') ?? 'Mentioned you'}</span>}
        <button type="button" className={css.cardAction} data-copy-message="" onClick={copyMessage}
          aria-label={t?.('copyMessageLabel') ?? 'Copy this message'}>
          {copyLabel}
        </button>
        {onReply !== undefined && <button type="button" className={css.cardAction} data-quote-message="" onClick={() => { if (messageRef !== undefined) onReply(messageRef) }}
          aria-label={t?.('replyToMessage') ?? 'Quote this message'}>
          {t?.('replyMessage') ?? 'Quote'}
        </button>}
        {onLinkTask !== undefined && messageRef !== undefined && <button type="button" className={css.cardAction} data-link-task=""
          onClick={() => { onLinkTask(messageRef) }} aria-label={t?.('linkMessageTask')}>
          {t?.('linkTask')}
        </button>}
        <span className={css.cardStatus} role="status" aria-live="polite">{copyState === 'idle' ? '' : copyLabel}</span>
      </div>}
    </article>
  )
}, areMessagePropsEqual)

function useAttachmentActions(openAttachment: TeamMessageProps['openAttachment'], t: TeamMessageProps['t']) {
  const [attachmentMenu, setAttachmentMenu] = useState<{ readonly attachment: AgentTeamMessageAttachment; readonly x: number; readonly y: number }>()
  const [attachmentStatus, setAttachmentStatus] = useState<string>()
  const runAttachmentAction = useCallback(async (attachment: AgentTeamMessageAttachment, action: 'open' | 'reveal', application?: string): Promise<void> => {
    if (openAttachment === undefined) return
    setAttachmentStatus(t?.('openingFile', { name: attachment.name }) ?? `Opening ${attachment.name}`)
    try {
      const result = await openAttachment({
        attachmentId: attachment.attachmentId,
        action,
        ...(application === undefined ? {} : { application }),
      })
      if (!result.ok) {
        setAttachmentStatus(t?.('openFileFailed', { name: attachment.name }) ?? 'Could not open the file')
      } else if (!result.value.opened) {
        setAttachmentStatus(t?.('openFileUnavailable', { name: attachment.name }) ?? 'The Host has no desktop file opener')
      } else {
        setAttachmentStatus(undefined)
      }
    } catch {
      setAttachmentStatus(t?.('openFileFailed', { name: attachment.name }) ?? 'Could not open the file')
    }
  }, [openAttachment, t])
  const openAttachmentNow = useCallback((attachment: AgentTeamMessageAttachment): void => {
    void runAttachmentAction(attachment, 'open')
  }, [runAttachmentAction])
  const revealAttachment = useCallback((attachment: AgentTeamMessageAttachment): void => {
    void runAttachmentAction(attachment, 'reveal')
  }, [runAttachmentAction])
  const openAttachmentWith = useCallback((attachment: AgentTeamMessageAttachment, application: string): void => {
    void runAttachmentAction(attachment, 'open', application)
  }, [runAttachmentAction])
  const openAttachmentMenu = useCallback((attachment: AgentTeamMessageAttachment, x: number, y: number): void => {
    setAttachmentMenu({ attachment, x, y })
  }, [])
  return { attachmentMenu, setAttachmentMenu, attachmentStatus, openAttachmentNow, revealAttachment, openAttachmentWith, openAttachmentMenu }
}

function useResolvedBodyRefs({ plan, mentionNames, onOpenRef, onOpenMemberSession, onResolveTaskRefs, onResolveThreadRefs, projectNameOf, memberOf, t }: {
  readonly plan: PlannedMessageBody
  readonly mentionNames?: readonly MentionHandle[] | undefined
  readonly onOpenRef: ((ref: string) => void) | undefined
  readonly onOpenMemberSession: ((sessionId: SessionId) => void) | undefined
  readonly onResolveTaskRefs: ((taskRefs: readonly AgentTeamTaskRef[]) => Promise<readonly ResolvedTaskRef[]>) | undefined
  readonly onResolveThreadRefs: ((threadRefs: readonly AgentTeamThreadRef[]) => Promise<readonly ResolvedThreadRef[]>) | undefined
  readonly projectNameOf: ((ref: AgentTeamProjectRef) => string | undefined) | undefined
  readonly memberOf: ((ref: AgentTeamMemberId) => ResolvedMemberRef | undefined) | undefined
  readonly t: TeamConversationProps['t'] | undefined
}): {
  readonly markdownRef: RefObject<HTMLDivElement | null>
  readonly markdownLabels: MarkdownLabels
  readonly taskLabel: (taskNumber: number) => string
  readonly renderRefs: (text: string) => ReactNode
} {
  const { richAgentBody } = plan
  const taskRefVersion = useResolvedTaskRefVersion()
  const threadRefVersion = useResolvedThreadRefVersion()
  const bodyTaskRefs = plan.taskRefs
  const bodyTaskRefKey = bodyTaskRefs.join(',')
  const bodyThreadRefs = plan.threadRefs
  const bodyThreadRefKey = bodyThreadRefs.join(',')
  useEffect(() => {
    if (onResolveTaskRefs !== undefined && bodyTaskRefKey !== '') void resolveUnknownTaskRefs(bodyTaskRefs, onResolveTaskRefs)
    if (onResolveThreadRefs !== undefined && bodyThreadRefKey !== '') void resolveUnknownThreadRefs(bodyThreadRefs, onResolveThreadRefs)
  }, [onResolveTaskRefs, onResolveThreadRefs, bodyTaskRefKey, bodyThreadRefKey, taskRefVersion, threadRefVersion])
  const taskLabel = useCallback((taskNumber: number): string => t?.('taskLabel', { number: taskNumber }) ?? `Task #${taskNumber}`, [t])
  const threadChipLabel = useCallback((title: string): string => {
    const base = t?.('threadLabel') ?? 'Thread'
    const projected = plainGist(title, THREAD_CHIP_TITLE_MAX_CHARACTERS)
    return projected === '' ? base : `${base} · ${projected}`
  }, [t])
  const projectChipLabel = useCallback((name: string): string => t?.('projectLabel', { name }) ?? `Project · ${name}`, [t])
  // A Member ref names a session destination, not an authored @mention.
  const memberChipLabel = useCallback((name: string): string => t?.('memberLabel', { name }) ?? `Member · @${name}`, [t])
  // Stable per locale revision: a fresh object per render would rebuild the component table every chunk.
  const markdownLabels = useMemo<MarkdownLabels>(() => ({
    code: { copyLabel: t?.('copyCode') ?? 'Copy', copiedLabel: t?.('copiedCode') ?? 'Copied' },
    footnotes: t?.('markdownFootnotes') ?? 'Footnotes',
  }), [t])
  const markdownRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = markdownRef.current
    if (!richAgentBody || root === null || onOpenRef === undefined) return
    const textNodes = markdownProseTextNodes(root)
    const styledRefCodes = markdownStyledRefCodeElements(root)
    const taskRefs = [...new Set([...textNodes.map(node => node.data), ...styledRefCodes.map(code => code.textContent ?? '')]
      .flatMap(text => splitBrandedRefs(text)
        .filter(segment => segment.ref?.startsWith('task:') === true)
        .map(segment => segment.ref as AgentTeamTaskRef)))]
    const threadRefs = [...new Set([...textNodes.map(node => node.data), ...styledRefCodes.map(code => code.textContent ?? '')]
      .flatMap(text => splitBrandedRefs(text)
        .filter(segment => segment.ref?.startsWith('thread:') === true)
        .map(segment => segment.ref as AgentTeamThreadRef)))]
    if (onResolveTaskRefs !== undefined && taskRefs.length > 0) void resolveUnknownTaskRefs(taskRefs, onResolveTaskRefs)
    if (onResolveThreadRefs !== undefined && threadRefs.length > 0) void resolveUnknownThreadRefs(threadRefs, onResolveThreadRefs)
    for (const code of styledRefCodes) renderResolvedMarkdownCodeRef(code, taskLabel, threadChipLabel, projectChipLabel, memberChipLabel, projectNameOf, memberOf)
    for (const node of textNodes) renderResolvedMarkdownText(node, mentionNames ?? [], taskLabel, threadChipLabel, projectChipLabel, memberChipLabel, projectNameOf, memberOf)
    for (const button of root.querySelectorAll<HTMLButtonElement>('button[data-task-ref]')) {
      const taskRef = button.dataset.taskRef as AgentTeamTaskRef | undefined
      const hit = taskRef === undefined ? undefined : cachedResolvedTaskRef(taskRef)
      if (taskRef !== undefined && hit !== undefined) button.textContent = taskLabel(hit.taskNumber)
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>('button[data-thread-ref]')) {
      const threadRef = button.dataset.threadRef as AgentTeamThreadRef | undefined
      const hit = threadRef === undefined ? undefined : cachedResolvedThreadRef(threadRef)
      if (threadRef !== undefined && hit !== undefined) button.textContent = threadChipLabel(hit.title)
    }
  }, [richAgentBody, onOpenRef, onResolveTaskRefs, onResolveThreadRefs, taskRefVersion, threadRefVersion, taskLabel, threadChipLabel, projectChipLabel, memberChipLabel, projectNameOf, memberOf, mentionNames])
  useEffect(() => {
    const root = markdownRef.current
    if (!richAgentBody || root === null || onOpenRef === undefined) return
    const openTask = (event: Event): void => {
      const target = event.target
      if (!(target instanceof Element)) return
      const button = target.closest('button[data-ref], button[data-task-ref], button[data-thread-ref], button[data-member-session]')
      if (button === null || !root.contains(button)) return
      if (button instanceof HTMLElement) {
        const sessionId = button.dataset.memberSession as SessionId | undefined
        if (sessionId !== undefined) {
          onOpenMemberSession?.(sessionId)
          return
        }
        const ref = button.dataset.ref ?? button.dataset.taskRef ?? button.dataset.threadRef
        if (ref !== undefined) onOpenRef(ref)
      }
    }
    root.addEventListener('click', openTask)
    return () => { root.removeEventListener('click', openTask) }
  }, [richAgentBody, onOpenRef, onOpenMemberSession])
  const renderRefs = useCallback((text: string): ReactNode =>
    renderRefsFromText(text, onOpenRef, onOpenMemberSession, taskLabel, threadChipLabel, projectChipLabel, memberChipLabel, projectNameOf, memberOf),
  [onOpenRef, onOpenMemberSession, taskLabel, threadChipLabel, projectChipLabel, memberChipLabel, projectNameOf, memberOf])
  return { markdownRef, markdownLabels, taskLabel, renderRefs }
}

function markdownProseTextNodes(root: HTMLElement): Text[] {
  const nodes: Text[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement
    if (parent === null) continue
    if (parent.closest('code, pre, a, button') !== null) continue
    // Skip text already chipped by an earlier pass, or each rerun wraps another chip around the last.
    if (css.mention !== undefined && parent.closest(`[class~="${css.mention}"]`) !== null) continue
    nodes.push(node as Text)
  }
  return nodes
}

/** Code spans whose entire content is one branded ref: model styling around a ref, not code. */
function markdownStyledRefCodeElements(root: HTMLElement): HTMLElement[] {
  const elements: HTMLElement[] = []
  for (const code of root.querySelectorAll<HTMLElement>('code')) {
    if (code.closest('pre, a, button') !== null) continue
    if (!isSingleBrandedRef(code.textContent ?? '')) continue
    elements.push(code)
  }
  return elements
}

function resolvedTaskRefButton(taskRef: AgentTeamTaskRef, label: string): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  if (css.refLink !== undefined) button.className = css.refLink
  button.dataset.taskRef = taskRef
  button.title = taskRef
  button.textContent = label
  return button
}

function resolvedThreadRefButton(threadRef: AgentTeamThreadRef, label: string): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  if (css.refLink !== undefined) button.className = css.refLink
  button.dataset.threadRef = threadRef
  button.title = threadRef
  button.textContent = label
  return button
}

function resolvedProjectRefButton(projectRef: AgentTeamProjectRef, label: string): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  if (css.refLink !== undefined) button.className = css.refLink
  button.dataset.ref = projectRef
  button.title = projectRef
  button.textContent = label
  return button
}

/** Openable Members jump to their session through the delegated click listener; others get an inert span. */
function resolvedMemberRefChip(memberRef: AgentTeamMemberId, label: string, sessionId?: SessionId): HTMLElement {
  if (sessionId === undefined) {
    const span = document.createElement('span')
    span.title = memberRef
    span.textContent = label
    return span
  }
  const button = document.createElement('button')
  button.type = 'button'
  if (css.refLink !== undefined) button.className = css.refLink
  button.dataset.memberSession = sessionId
  button.title = memberRef
  button.textContent = label
  return button
}

function renderResolvedMarkdownCodeRef(code: HTMLElement, taskLabel: (taskNumber: number) => string, threadChipLabel: (title: string) => string, projectChipLabel: (name: string) => string, memberChipLabel: (name: string) => string, projectNameOf: ((ref: AgentTeamProjectRef) => string | undefined) | undefined, memberOf: ((ref: AgentTeamMemberId) => ResolvedMemberRef | undefined) | undefined): void {
  const segments = splitBrandedRefs((code.textContent ?? '').trim())
  const segment = segments.length === 1 ? segments[0]! : undefined
  const ref = segment?.ref
  if (ref === undefined) return
  if (ref.startsWith('task:')) {
    const resolved = cachedResolvedTaskRef(ref as AgentTeamTaskRef)
    if (resolved === undefined) return
    code.replaceWith(resolvedTaskRefButton(ref as AgentTeamTaskRef, taskLabel(resolved.taskNumber)))
    return
  }
  if (ref.startsWith('thread:')) {
    const resolved = cachedResolvedThreadRef(ref as AgentTeamThreadRef)
    if (resolved === undefined) return
    code.replaceWith(resolvedThreadRefButton(ref as AgentTeamThreadRef, threadChipLabel(resolved.title)))
    return
  }
  if (ref.startsWith('project:')) {
    const name = projectNameOf?.(ref as AgentTeamProjectRef)
    if (name === undefined) return
    code.replaceWith(resolvedProjectRefButton(ref as AgentTeamProjectRef, projectChipLabel(name)))
    return
  }
  if (ref.startsWith('member:')) {
    const resolved = memberOf?.(ref as AgentTeamMemberId)
    if (resolved === undefined) return
    code.replaceWith(resolvedMemberRefChip(ref as AgentTeamMemberId, memberChipLabel(resolved.handle), resolved.openable ? resolved.sessionId : undefined))
  }
}

function renderResolvedMarkdownText(node: Text, mentionNames: readonly MentionHandle[], taskLabel: (taskNumber: number) => string, threadChipLabel: (title: string) => string, projectChipLabel: (name: string) => string, memberChipLabel: (name: string) => string, projectNameOf: ((ref: AgentTeamProjectRef) => string | undefined) | undefined, memberOf: ((ref: AgentTeamMemberId) => ResolvedMemberRef | undefined) | undefined): void {
  let changed = false
  const fragment = document.createDocumentFragment()
  for (const refSegment of splitBrandedRefs(node.data)) {
    if (refSegment.ref === undefined) {
      for (const mentionSegment of splitMentionNames(refSegment.text, mentionNames).segments) {
        if (!mentionSegment.mention) {
          fragment.append(mentionSegment.text)
          continue
        }
        changed = true
        const chip = document.createElement('span')
        if (css.mention !== undefined) chip.className = css.mention
        chip.setAttribute('data-mention-chip', '')
        chip.textContent = mentionSegment.text
        fragment.append(chip)
      }
      continue
    }
    if (refSegment.ref.startsWith('task:')) {
      const resolved = cachedResolvedTaskRef(refSegment.ref as AgentTeamTaskRef)
      if (resolved === undefined) {
        fragment.append(refSegment.text)
        continue
      }
      changed = true
      fragment.append(resolvedTaskRefButton(refSegment.ref as AgentTeamTaskRef, taskLabel(resolved.taskNumber)))
    } else if (refSegment.ref.startsWith('thread:')) {
      const resolved = cachedResolvedThreadRef(refSegment.ref as AgentTeamThreadRef)
      if (resolved === undefined) {
        fragment.append(refSegment.text)
        continue
      }
      changed = true
      fragment.append(resolvedThreadRefButton(refSegment.ref as AgentTeamThreadRef, threadChipLabel(resolved.title)))
    } else if (refSegment.ref.startsWith('project:')) {
      const name = projectNameOf?.(refSegment.ref as AgentTeamProjectRef)
      if (name === undefined) {
        fragment.append(refSegment.text)
        continue
      }
      changed = true
      fragment.append(resolvedProjectRefButton(refSegment.ref as AgentTeamProjectRef, projectChipLabel(name)))
    } else if (refSegment.ref.startsWith('member:')) {
      const resolved = memberOf?.(refSegment.ref as AgentTeamMemberId)
      if (resolved === undefined) {
        fragment.append(refSegment.text)
        continue
      }
      changed = true
      fragment.append(resolvedMemberRefChip(refSegment.ref as AgentTeamMemberId, memberChipLabel(resolved.handle), resolved.openable ? resolved.sessionId : undefined))
    } else {
      fragment.append(refSegment.text)
    }
  }
  if (changed) node.replaceWith(fragment)
}

function renderRefsFromText(text: string, onOpenRef: ((ref: string) => void) | undefined, onOpenMemberSession: ((sessionId: SessionId) => void) | undefined, taskLabel: (taskNumber: number) => string, threadChipLabel: (title: string) => string, projectChipLabel: (name: string) => string, memberChipLabel: (name: string) => string, projectNameOf: ((ref: AgentTeamProjectRef) => string | undefined) | undefined, memberOf: ((ref: AgentTeamMemberId) => ResolvedMemberRef | undefined) | undefined): ReactNode {
  if (onOpenRef === undefined) return text
  return splitBrandedRefs(text).map((segment, index) => {
    if (segment.ref === undefined) return <Fragment key={index}>{segment.text}</Fragment>
    if (segment.ref.startsWith('task:')) {
      const resolved = cachedResolvedTaskRef(segment.ref as AgentTeamTaskRef)
      if (resolved === undefined) return <Fragment key={index}>{segment.text}</Fragment>
      return <button key={index} type="button" className={css.refLink} title={segment.ref} onClick={() => { onOpenRef(segment.ref!) }}>{taskLabel(resolved.taskNumber)}</button>
    }
    if (segment.ref.startsWith('thread:')) {
      const resolved = cachedResolvedThreadRef(segment.ref as AgentTeamThreadRef)
      if (resolved === undefined) return <Fragment key={index}>{segment.text}</Fragment>
      return <button key={index} type="button" className={css.refLink} title={segment.ref} onClick={() => { onOpenRef(segment.ref!) }}>{threadChipLabel(resolved.title)}</button>
    }
    if (segment.ref.startsWith('project:')) {
      const name = projectNameOf?.(segment.ref as AgentTeamProjectRef)
      if (name === undefined) return <Fragment key={index}>{segment.text}</Fragment>
      return <button key={index} type="button" className={css.refLink} title={segment.ref} onClick={() => { onOpenRef(segment.ref!) }}>{projectChipLabel(name)}</button>
    }
    if (segment.ref.startsWith('member:')) {
      const resolved = memberOf?.(segment.ref as AgentTeamMemberId)
      if (resolved === undefined) return <Fragment key={index}>{segment.text}</Fragment>
      // Known but not openable (suspended Members, the Human): a labelled span that promises no jump.
      if (!resolved.openable || resolved.sessionId === undefined || onOpenMemberSession === undefined) {
        return <span key={index} title={segment.ref}>{memberChipLabel(resolved.handle)}</span>
      }
      const sessionId = resolved.sessionId
      return <button key={index} type="button" className={css.refLink} title={segment.ref} onClick={() => { onOpenMemberSession(sessionId) }}>{memberChipLabel(resolved.handle)}</button>
    }
    return <Fragment key={index}>{segment.text}</Fragment>
  })
}

/** Shipped context-menu trigger keys (ContextMenu / Shift+F10) seat the menu at the element, like the pointer fallback. */
function attachmentMenuKeyDown(event: KeyboardEvent<HTMLElement>, openAt: (x: number, y: number) => void): void {
  if (event.defaultPrevented || event.repeat || event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return
  if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
  event.preventDefault()
  const rect = event.currentTarget.getBoundingClientRect()
  openAt(rect.left, rect.bottom)
}

function TeamAttachmentStrip({ attachments, loadAttachment, onOpen, onMenu, t }: {
  readonly attachments: readonly AgentTeamMessageAttachment[]
  readonly loadAttachment?: TeamConversationProps['getAttachment'] | undefined
  /** Left click / Enter opens the cached payload in the Host's default application. */
  readonly onOpen?: ((attachment: AgentTeamMessageAttachment) => void) | undefined
  /** Right click / keyboard context gesture asks the owning Message to seat the menu at this point. */
  readonly onMenu?: ((attachment: AgentTeamMessageAttachment, x: number, y: number) => void) | undefined
  readonly t?: TeamConversationProps['t'] | undefined
}) {
  const [zoomed, setZoomed] = useState<{ readonly attachment: AgentTeamMessageAttachment; readonly dataUrl: string }>()
  return <div className={css.attachmentStrip}>
    {attachments.map(attachment => <TeamAttachment
      key={attachment.attachmentId}
      attachment={attachment}
      {...(loadAttachment === undefined ? {} : { loadAttachment })}
      {...(onOpen === undefined ? {} : { onOpen })}
      {...(onMenu === undefined ? {} : { onMenu })}
      {...(t === undefined ? {} : { t })}
      onZoom={(dataUrl) => { setZoomed({ attachment, dataUrl }) }}
    />)}
    {zoomed !== undefined && <Modal open {...(css.attachmentModal === undefined ? {} : { className: css.attachmentModal })} title={zoomed.attachment.name} closeLabel={t?.('close') ?? 'Close'} onClose={() => { setZoomed(undefined) }}>
      <img className={css.attachmentZoom} src={zoomed.dataUrl} alt={zoomed.attachment.name} />
    </Modal>}
  </div>
}

function TeamAttachmentMenu({ attachment, point, loadApplications, onOpen, onOpenWith, onReveal, onClose, t }: {
  readonly attachment: AgentTeamMessageAttachment
  readonly point: { readonly x: number; readonly y: number }
  readonly loadApplications?: TeamConversationProps['loadAttachmentApplications']
  readonly onOpen: (attachment: AgentTeamMessageAttachment) => void
  readonly onOpenWith: (attachment: AgentTeamMessageAttachment, application: string) => void
  readonly onReveal: (attachment: AgentTeamMessageAttachment) => void
  readonly onClose: () => void
  readonly t?: TeamConversationProps['t'] | undefined
}) {
  const [applications, setApplications] = useState<readonly AgentTeamAttachmentApplication[]>()
  useEffect(() => {
    if (loadApplications === undefined) {
      setApplications([])
      return
    }
    let mounted = true
    void loadApplications({ attachmentId: attachment.attachmentId }).then(result => {
      if (mounted) setApplications(result.ok ? result.value : [])
    }).catch(() => {
      if (mounted) setApplications([])
    })
    return () => { mounted = false }
  }, [attachment.attachmentId, loadApplications])
  const items: MenuEntry[] = [{ id: 'open', label: t?.('openFile') ?? 'Open' }]
  if (applications !== undefined && applications.length > 0) {
    items.push({
      id: 'open-with',
      label: t?.('openFileWith') ?? 'Open with',
      submenu: applications.map(application => ({ id: `application:${application.id}`, label: application.name })),
    })
  }
  items.push({ type: 'separator', id: 'separator' }, { id: 'reveal', label: t?.('revealFile') ?? 'Show in folder' })
  return <Menu
    open
    contextual
    portal
    anchorPoint={point}
    anchor={<span />}
    items={items}
    onClose={onClose}
    onSelect={id => {
      onClose()
      if (id === 'open') onOpen(attachment)
      else if (id === 'reveal') onReveal(attachment)
      else if (id.startsWith('application:')) onOpenWith(attachment, id.slice('application:'.length))
    }}
  />
}

type AttachmentPreviewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'decoding'; readonly dataUrl: string }
  | { readonly kind: 'ready'; readonly dataUrl: string }
  | { readonly kind: 'missing' }
  | { readonly kind: 'failed' }

function TeamAttachment({ attachment, loadAttachment, onOpen, onMenu, t, onZoom }: {
  readonly attachment: AgentTeamMessageAttachment
  readonly loadAttachment?: TeamConversationProps['getAttachment'] | undefined
  readonly onOpen?: ((attachment: AgentTeamMessageAttachment) => void) | undefined
  readonly onMenu?: ((attachment: AgentTeamMessageAttachment, x: number, y: number) => void) | undefined
  readonly t?: TeamConversationProps['t'] | undefined
  readonly onZoom: (dataUrl: string) => void
}) {
  const wantsPreview = loadAttachment !== undefined && attachment.mediaType.startsWith('image/')
  const cached = wantsPreview ? cachedAttachmentDataUrl(attachment.attachmentId) : undefined
  const [preview, setPreview] = useState<AttachmentPreviewState>(() => cached === undefined ? { kind: 'loading' } : { kind: 'decoding', dataUrl: cached })
  const chipRef = useRef<HTMLElement | null>(null)
  const thumbRef = useRef<HTMLButtonElement>(null)
  const retryRef = useRef<HTMLButtonElement>(null)
  const retryPending = useRef(false)
  useEffect(() => {
    if (!wantsPreview || preview.kind !== 'loading') return
    let mounted = true
    void loadAttachmentPreview(loadAttachment, attachment).then(outcome => {
      if (!mounted) return
      setPreview(outcome.kind === 'ready' ? { kind: 'decoding', dataUrl: outcome.dataUrl } : outcome.kind === 'missing' ? { kind: 'missing' } : { kind: 'failed' })
    })
    return () => { mounted = false }
  }, [attachment, loadAttachment, preview.kind, wantsPreview])
  useEffect(() => {
    if (!retryPending.current) return
    if (preview.kind === 'ready') {
      retryPending.current = false
      thumbRef.current?.focus()
    } else if (preview.kind === 'failed') {
      retryPending.current = false
      retryRef.current?.focus()
    } else if (preview.kind === 'missing') {
      retryPending.current = false
      chipRef.current?.focus()
    } else if (preview.kind === 'loading' || preview.kind === 'decoding') {
      chipRef.current?.focus()
    }
  }, [preview.kind])
  const openMenu = (event: MouseEvent<HTMLElement>): void => {
    if (onMenu === undefined) return
    event.preventDefault()
    const rect = event.currentTarget.getBoundingClientRect()
    onMenu(attachment, event.clientX || rect.left + rect.width / 2, event.clientY || rect.top + rect.height / 2)
  }
  const menuKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (onMenu === undefined) return
    attachmentMenuKeyDown(event, (x, y) => { onMenu(attachment, x, y) })
  }
  const expired = t?.('attachmentExpired') ?? 'File no longer cached'
  if (wantsPreview && preview.kind === 'ready') {
    return <button ref={thumbRef} type="button" className={css.attachmentThumb} aria-label={t?.('viewImage', { name: attachment.name }) ?? attachment.name} title={attachment.name} onClick={() => { onZoom(preview.dataUrl) }} onContextMenu={openMenu} onKeyDown={menuKeyDown}>
      <img src={preview.dataUrl} alt={attachment.name} onError={() => {
        invalidateAttachmentDataUrl(attachment.attachmentId)
        retryPending.current = true
        setPreview({ kind: 'failed' })
      }} />
    </button>
  }
  const imageStatus = preview.kind === 'missing'
    ? expired
    : preview.kind === 'failed'
      ? t?.('attachmentUnavailable') ?? 'Image unavailable'
      : t?.('attachmentLoading') ?? 'Loading image'
  const chipTitle = wantsPreview ? `${attachment.name} · ${imageStatus}` : `${attachment.name} · ${formatByteSize(attachment.byteSize)}`
  const contents = <>
    <span className={css.attachmentChipName}>{attachment.name}</span>
    <span className={css.attachmentChipSize}>{wantsPreview ? imageStatus : formatByteSize(attachment.byteSize)}</span>
    {preview.kind === 'decoding' && <img className={css.attachmentDecodeProbe} src={preview.dataUrl} alt="" aria-hidden onLoad={() => { setPreview({ kind: 'ready', dataUrl: preview.dataUrl }) }} onError={() => {
      invalidateAttachmentDataUrl(attachment.attachmentId)
      retryPending.current = true
      setPreview({ kind: 'failed' })
    }} />}
    {preview.kind === 'failed' && <button ref={retryRef} type="button" className={css.attachmentRetry} onClick={() => {
      retryPending.current = true
      setPreview({ kind: 'loading' })
    }}>{t?.('attachmentRetry') ?? 'Retry reading'}</button>}
  </>
  // A document chip is the open target itself; an image chip stays a thumbnail and only offers open through its menu.
  if (onOpen !== undefined && !wantsPreview) {
    return <button
      ref={(node) => { chipRef.current = node }}
      type="button"
      className={`${css.attachmentChip} ${css.attachmentChipInteractive}`}
      aria-label={t?.('openFileLabel', { name: attachment.name }) ?? `Open ${attachment.name}`}
      title={chipTitle}
      onClick={() => { onOpen(attachment) }}
      onContextMenu={openMenu}
      onKeyDown={menuKeyDown}
    >{contents}</button>
  }
  return <span ref={(node) => { chipRef.current = node }} tabIndex={wantsPreview ? -1 : undefined} aria-live={wantsPreview ? 'polite' : undefined} className={css.attachmentChip} title={chipTitle} onContextMenu={openMenu} onKeyDown={menuKeyDown}>
    {contents}
  </span>
}
