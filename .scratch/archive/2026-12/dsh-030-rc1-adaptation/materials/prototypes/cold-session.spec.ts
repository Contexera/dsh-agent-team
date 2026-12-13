import { expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { buildSessionHeader, checkSessionLog, SessionId, SessionLogOffset } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import PersistedData from '@deepseek-ai/dsh-session-data-persisted'
import SessionStore, { Session } from '@deepseek-ai/dsh-session-store'
import Projections from '@deepseek-ai/dsh-session-projection'
import TokenMeter from '@deepseek-ai/dsh-token-meter'

it.each([false, true])('prices a detached log without changing the original, seeded=%s', async isSeeded => {
  const ctx = new Context()
  try {
    await ctx.plugin(PersistedData)
    await ctx.plugin(SessionStore)
    await ctx.plugin(Projections)
    await ctx.plugin(TokenMeter)
    const id = SessionId('probe')
    const header = buildSessionHeader(id, { isSeeded })
    const cut = SessionLogOffset(isSeeded ? 1 : 0)
    const parentHeader = buildSessionHeader(SessionId('parent'))
    const parent = Session.fromData(new ArraySessionData(
      checkSessionLog(parentHeader.id, parentHeader, [], SessionLogOffset(0), 'snapshot'), ctx.sessionData,
    ), { mode: 'create' })
    const message = (text: string) => createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })
    parent.append('user/message', message('inherited'), { surfaceOp: 'append' })
    const seed = isSeeded ? parent.ownEvents() : []
    const original = Session.fromData(new ArraySessionData(
      checkSessionLog(id, header, seed, cut, 'snapshot'), ctx.sessionData,
    ), { mode: 'create' })
    original.append('user/message', message('member message'), { surfaceOp: 'append' })
    const events = original.snapshotEvents()
    const before = JSON.stringify(events)
    const log = checkSessionLog(id, header, events, cut, 'snapshot')
    const replay = Session.fromData(new ArraySessionData(log, ctx.sessionData), {
      mode: 'restore', projections: ctx.sessions.messageProjections,
    })
    expect(replay.inheritedEventCount).toBe(cut)
    expect(replay.firstLiveSeq).toBe(events.length)
    expect(replay.seq).toBe(events.length + 1)
    expect(replay.ownEvents().at(-1)?.type).toBe('session/end-seed')
    const cost = ctx.tokenMeter.measure(original).totalTokens
    expect(cost).toBeGreaterThan(0)
    expect(ctx.tokenMeter.measure(replay).totalTokens).toBe(cost)
    expect(ctx.sessions.get(id)).toBeUndefined()
    expect(JSON.stringify(original.snapshotEvents())).toBe(before)
    expect(JSON.stringify(events)).toBe(before)
    expect(() => checkSessionLog(id, header, events, SessionLogOffset(events.length + 1), 'snapshot')).toThrow()
  } finally {
    await ctx.fiber.dispose()
  }
})
