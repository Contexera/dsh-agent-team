// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { AgentTeamMemberId } from '@contexera/dsh-agent-team/types'
import { zh } from '../src/client/locales.ts'
import type { TeamConversationProps } from '../src/client/slots.ts'
import { isChatStyleEnabled, setChatStyleEnabled } from '../src/client/chat-style.ts'
import { TeamMessage } from '../src/client/TeamMessage.tsx'

const t = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
  let value: string = zh[key]
  for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, String(replacement))
  return value
}) as TeamConversationProps['t']

const STYLE_KEY = 'dsh.agent-team.chat-style.v1'

beforeEach(() => { localStorage.clear() })
afterEach(cleanup)

describe('chat style', () => {
  it('keeps the shipped reading column when the preference is off', () => {
    expect(isChatStyleEnabled()).toBe(false)
    const { container } = render(
      <TeamMessage senderName="Builder" memberId={'member:builder' as AgentTeamMemberId} human={false} body="续一条" grouped t={t} onReply={() => {}} />,
    )
    const article = container.querySelector('article')!
    expect(article.getAttribute('data-chat-style')).toBeNull()
    // The dense thread hides the continuation row's identity line.
    expect(container.querySelector('strong')).toBeNull()
  })

  it('shows the identity line on every message once enabled', () => {
    setChatStyleEnabled(true)
    expect(isChatStyleEnabled()).toBe(true)
    const { container } = render(
      <TeamMessage senderName="Builder" memberId={'member:builder' as AgentTeamMemberId} human={false} body="续一条" grouped t={t} onReply={() => {}} />,
    )
    const article = container.querySelector('article')!
    expect(article.getAttribute('data-chat-style')).toBe('true')
    // Every Message is its own bubble: no grouped row, so every row keeps its identity line.
    expect(article.getAttribute('data-grouped')).toBeNull()
    expect(container.querySelector('strong')!.textContent).toContain('Builder')
    expect(container.querySelector('[data-chat-bubble]')).not.toBeNull()
  })

  it('marks the reader\'s own messages so they can sit on the trailing side', () => {
    setChatStyleEnabled(true)
    const own = render(
      <TeamMessage senderName="You" memberId={'human:you' as AgentTeamMemberId} human body="hi" t={t} />,
    )
    const ownArticle = own.container.querySelector('article')!
    expect(ownArticle.getAttribute('data-chat-own')).toBe('true')
    expect(ownArticle.getAttribute('data-human')).toBe('true')
    cleanup()

    const member = render(
      <TeamMessage senderName="Builder" memberId={'member:builder' as AgentTeamMemberId} human={false} body="hi" t={t} />,
    )
    const memberArticle = member.container.querySelector('article')!
    expect(memberArticle.getAttribute('data-chat-style')).toBe('true')
    expect(memberArticle.getAttribute('data-chat-own')).toBeNull()
  })

  it('persists the choice locally and falls back to off when storage refuses', () => {
    setChatStyleEnabled(true)
    expect(localStorage.getItem(STYLE_KEY)).toBe('on')
    setChatStyleEnabled(false)
    expect(localStorage.getItem(STYLE_KEY)).toBe('off')
    expect(isChatStyleEnabled()).toBe(false)
  })
})
