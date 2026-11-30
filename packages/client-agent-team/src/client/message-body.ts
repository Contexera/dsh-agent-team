import type { AgentTeamTaskRef, AgentTeamThreadRef } from '@contexera/dsh-agent-team/types'
import { splitBrandedRefs } from './branded-refs.ts'
import { mentionNameOf, splitMentionNames, type MentionHandle } from './message-mentions.ts'

const MARKDOWN_BLOCK_CONSTRUCT = /(^|\n)[ \t]{0,3}(?:#{1,6}[ \t]|>[ \t]|[-*+][ \t]|\d+[.)][ \t])|^[ \t]*\|.+\|/m
const MARKDOWN_INLINE_CONSTRUCT = /[`*_[\]!]|~~~|```/

/**
* Whether an Agent body survives literal rendering unchanged. Only such bodies may use inline
* mention chips; richer Markdown cannot interleave them and keeps the trailing chip row.
*/
export function isPlainTextBody(text: string): boolean {
  return !(MARKDOWN_BLOCK_CONSTRUCT.test(text) || MARKDOWN_INLINE_CONSTRUCT.test(text))
}

function stripAttachmentLines(body: string): string {
  return body.replaceAll(/^\[attachment\] .*$(\n)?/gm, '').replace(/\n+$/, '')
}

/** Bodies past this length render clamped; derived from the body alone so every surface agrees. */
const MESSAGE_COLLAPSE_CHARS = 600

export function shouldClampMessage(displayBody: string): boolean {
  return displayBody.length > MESSAGE_COLLAPSE_CHARS
}

type MessageBodyRender = 'inline' | 'literal' | 'markdown'

export interface PlannedMessageBody {
  readonly displayBody: string
  /** Rich Agent Markdown: only such bodies get the post-render chipify pass. */
  readonly richAgentBody: boolean
  readonly render: MessageBodyRender
  readonly inline?: ReturnType<typeof splitMentionNames>
  readonly fallbackNames: readonly string[]
  /** Non-Task branded refs for the trailing fallback row; rich Agent bodies keep the legacy row. */
  readonly fallbackRefs: readonly string[]
  readonly taskRefs: readonly AgentTeamTaskRef[]
  readonly threadRefs: readonly AgentTeamThreadRef[]
}

/**
* Decide how one Message body renders. Rich Agent Markdown keeps unmatched mentions and
* non-Task refs in the trailing fallback row; surfaces without ref navigation render literally.
*/
export function planMessageBody(body: string, options: {
  readonly human: boolean
  readonly mentionNames?: readonly MentionHandle[]
  readonly canOpenRefs: boolean
}): PlannedMessageBody {
  const stripped = stripAttachmentLines(body)
  const displayBody = stripped === '' ? body : stripped
  const richAgentBody = !options.human && !isPlainTextBody(displayBody)
  const inline = (options.human || isPlainTextBody(displayBody)) && options.mentionNames !== undefined && options.mentionNames.length > 0
    ? splitMentionNames(displayBody, options.mentionNames)
    : undefined
  const fallbackNames = inline !== undefined ? inline.unmatched
    : richAgentBody && options.canOpenRefs && options.mentionNames !== undefined
      // Rich Markdown with ref navigation chips mentions in place from the
      // rendered DOM (renderResolvedMarkdownText), so the names it painted must
      // not also be listed below: the reader would see the same @name twice.
      ? splitMentionNames(displayBody, options.mentionNames).unmatched
      : (options.mentionNames ?? []).map(mentionNameOf)
  const refs = splitBrandedRefs(displayBody).flatMap(segment => segment.ref === undefined ? [] : [segment.ref])
  const render: MessageBodyRender = inline !== undefined ? 'inline'
    : options.human || (options.canOpenRefs && !richAgentBody && refs.length > 0) ? 'literal'
    : 'markdown'
  return {
    displayBody,
    richAgentBody,
    render,
    ...(inline === undefined ? {} : { inline }),
    fallbackNames,
    // Rich Markdown refs are painted at their authored position after the
    // Markdown primitive has built its DOM; do not duplicate them in the
    // trailing chip row when navigation is available.
    fallbackRefs: richAgentBody && !options.canOpenRefs ? refs : [],
    taskRefs: options.canOpenRefs && !richAgentBody
      ? refs.filter(ref => ref.startsWith('task:')).map(ref => ref as AgentTeamTaskRef)
      : [],
    threadRefs: options.canOpenRefs && !richAgentBody
      ? refs.filter(ref => ref.startsWith('thread:')).map(ref => ref as AgentTeamThreadRef)
      : [],
  }
}
