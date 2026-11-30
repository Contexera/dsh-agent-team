import { describe, expect, it } from 'vitest'
import type { AgentTeamClientMemberStatus, AgentTeamMemberDiagnostic } from '@contexera/dsh-agent-team/types'
import { zh } from '../src/client/locales.ts'
import type { TeamConversationProps } from '../src/client/slots.ts'
import { firstSentence, formatRiskClass, identityInitial, taskStatusDot } from '../src/client/team-formatters.ts'

const t = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
  let value: string = zh[key]
  for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, String(replacement))
  return value
}) as TeamConversationProps['t']

describe('identity initial', () => {
  // Every avatar seat derives its letter here, so one astral handle covers all of them.
  const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

  it('takes one code point, so an astral character is never cut in half', () => {
    expect(identityInitial('🎈builder')).toBe('🎈')
    expect(LONE_SURROGATE.test(identityInitial('🎈builder'))).toBe(false)
  })

  it('strips the handle and member prefixes before reading the first letter', () => {
    expect(identityInitial('@builder')).toBe('B')
    expect(identityInitial('member:reviewer')).toBe('R')
    expect(identityInitial('reviewer')).toBe('R')
  })

  it('answers nothing for text it cannot take a letter from, leaving the fallback to the caller', () => {
    expect(identityInitial('')).toBe('')
    expect(identityInitial('@')).toBe('')
  })
})

describe('Team presentation formatters', () => {
  it('names every diagnostic class instead of showing the Host reason alone', () => {
    const status = (diagnosticClass?: AgentTeamMemberDiagnostic['class']): Pick<AgentTeamClientMemberStatus, 'diagnostic'> =>
      diagnosticClass === undefined ? {} : { diagnostic: { class: diagnosticClass, detail: 'host reason' } }
    expect(formatRiskClass(status('session-refused'), t)).toEqual({ label: '会话被拒绝', sentenceKey: 'riskSessionRefused' })
    expect(formatRiskClass(status('session-unreadable'), t).label).toBe('会话不可读')
    expect(formatRiskClass(status('preset-composition'), t).label).toBe('预设装配失败')
    expect(formatRiskClass(status('rollover'), t).label).toBe('上下文交接中')
    expect(formatRiskClass(status('runtime'), t).label).toBe('运行时故障')
    expect(formatRiskClass(status('activation'), t).label).toBe('激活失败')
    // A Member carrying no diagnostic still gets a class word, never a hole.
    expect(formatRiskClass(status(), t)).toEqual({ label: '运行时故障', sentenceKey: 'riskRuntime' })
    // The sentence key keeps its placeholder so the row can supply the handle.
    expect(zh[formatRiskClass(status('rollover'), t).sentenceKey]).toContain('{member}')
  })

  it('keeps a risk row to the Host diagnostic first sentence', () => {
    expect(firstSentence('context pressure policy: the routed model capacity is unknown; refusing to forward'))
      .toBe('context pressure policy: the routed model capacity is unknown.')
    expect(firstSentence('reason one. more detail here')).toBe('reason one.')
    expect(firstSentence('中文原因。后面还有')).toBe('中文原因。')
    // No terminator: the text is the sentence and stays intact.
    expect(firstSentence('a reason with no terminator')).toBe('a reason with no terminator')
    expect(firstSentence('  padded  ')).toBe('padded')
    expect(firstSentence('')).toBe('')
  })

  it('maps every task status to a status dot variant', () => {
    expect(taskStatusDot('todo')).toBe('todo')
    expect(taskStatusDot('in_progress')).toBe('ongoing')
    expect(taskStatusDot('in_review')).toBe('warning')
    expect(taskStatusDot('done')).toBe('done')
    expect(taskStatusDot('closed')).toBe('quiet')
  })
})
