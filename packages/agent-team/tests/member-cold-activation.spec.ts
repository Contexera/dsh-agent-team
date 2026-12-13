import { describe, expect, it, vi } from 'vitest'
// Slow CI machines (windows lane) can stretch multi-generation rollover
// chains past the default per-test budget. Every test here boots a real
// Host harness and waits on asynchronous session transitions, so both this
// per-test budget and the waitFor deadline below (kept equal) need headroom.
import AgentTeam from '../src/index.ts'
import { createUserMessage } from '@deepseek-ai/dsh-llm'

import { Session } from '@deepseek-ai/dsh-session-store'

import { realHarness, ScriptedAdapter, textResponse, waitForArchive, requestId } from './helpers/member-harness.ts'

describe('Agent Team cold-generation activation (ticket 05)', () => {
  it('resumes a cold, large Session at startup and preserves its history', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-10-20T08:00:00Z'))
      const adapter = new ScriptedAdapter()
      const { ctx, workspaceId, pressureState, teamFiber } = await realHarness(adapter)
      const added = await ctx.agentTeam.addMember({ requestId: requestId('boot-wake-add'), workspaceId, handle: 'builder', description: 'Builds changes', presetId: 'team-member', projectRefs: [], model: { provider: 'mock', model: 'mock' }})
      const memberId = added.status.member.memberId
      const sessionId = added.status.member.sessionId
      const agent = ctx.agents.get(sessionId)!
      adapter.enqueue(textResponse('First look done.'))
      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Take a first look.' }], source: { kind: 'user' } }))
      await agent.whenIdle()

      pressureState.bySession.set(sessionId, 130_000)
      await vi.advanceTimersByTimeAsync(61 * 60_000)

      // Startup restores the bound Session without applying the wake recycle
      // policy. The history remains attached to the same visible Session.
      await teamFiber.dispose()
      await ctx.plugin(AgentTeam)

      const restored = await vi.waitFor(() => {
        const live = ctx.agents.get(sessionId)
        if (live === undefined) throw new Error('not reactivated yet')
        return live
      }, { timeout: 20_000 })
      expect(ctx.agentTeam.members().find(entry => entry.member.memberId === memberId)?.member.sessionId).toBe(sessionId)
      expect(ctx.agents.get(sessionId)).toBeDefined()
      expect(JSON.stringify(restored.session.ownEvents())).toContain('First look done.')
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps a cold Session that holds pending ordinary input instead of retiring it at startup', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-10-20T08:00:00Z'))
      const adapter = new ScriptedAdapter()
      const { ctx, workspaceId, pressureState, teamFiber } = await realHarness(adapter)
      const added = await ctx.agentTeam.addMember({ requestId: requestId('boot-pending-add'), workspaceId, handle: 'builder', description: 'Builds changes', presetId: 'team-member', projectRefs: [], model: { provider: 'mock', model: 'mock' }})
      const memberId = added.status.member.memberId
      const sessionId = added.status.member.sessionId
      const agent = ctx.agents.get(sessionId)!
      adapter.enqueue(textResponse('First look done.'))
      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Take a first look.' }], source: { kind: 'user' } }))
      await agent.whenIdle()

      pressureState.bySession.set(sessionId, 130_000)
      await vi.advanceTimersByTimeAsync(61 * 60_000)

      // The Host stops with one ordinary message still pending in the durable
      // inbox: the input was accepted, has no owning turn yet, and the swap must
      // not discard it. Written through the persistence seam so the log stays a
      // legal stored Session rather than a hand-built fixture.
      await teamFiber.dispose()
      const pending = createUserMessage({ content: [{ type: 'text', text: 'pending ordinary input across the restart' }], source: { kind: 'user' } })
      const handle = await ctx.sessionPersistence.open(sessionId, 'write')
      try {
        const stored = await handle.read()
        await handle.append([{
          type: 'agent/inbox/spliced', seq: stored.events.length, time: Date.now(),
          data: { target: 'next-turn', start: 0, removedCount: 0, inserted: [pending] },
        } as never])
        await handle.flush()
      } finally {
        await handle.close()
      }

      await ctx.plugin(AgentTeam)

      const resumed = await vi.waitFor(() => {
        const live = ctx.agents.get(sessionId)
        if (live === undefined) throw new Error('not reactivated yet')
        return live
      }, { timeout: 20_000 })
      // The pending input is the reason this cold, large Session was kept: a
      // generation holding accepted work is never swapped away from it.
      expect(ctx.agentTeam.members().find(entry => entry.member.memberId === memberId)?.member.sessionId).toBe(sessionId)
      expect(resumed.inbox.nextTurn.map(message => JSON.stringify(message.content))).toContain(JSON.stringify([{ type: 'text', text: 'pending ordinary input across the restart' }]))
      expect(ctx.agentTeam['ledger']!.lastTransitionForMember(memberId)).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each(['interrupted', 'interrupted-closed', 'oversized', 'oversized-empty'] as const)(
    'checks recoverable input before replacing a stored Session on resume (%s)', async scenario => {
      vi.useFakeTimers()
      try {
        const largeLog = scenario.startsWith('oversized')
        const adapter = new ScriptedAdapter()
        const h = await realHarness(adapter, 'jsonl', undefined, false, undefined, 'memory',
          largeLog ? { wakeRecycle: { maxEvents: 3 } } : undefined)
        const { ctx } = h
        const builder = await h.human.addMember('builder', { description: 'Builds changes' })
        const { memberId, sessionId } = builder
        adapter.enqueue(textResponse('Done'))
        builder.agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Start' }], source: { kind: 'user' } }))
        await builder.waitForIdle()
        await ctx.agentTeam.suspendMember({ requestId: requestId('suspend'), memberId })
        h.pressureState.bySession.set(sessionId, 130_000)
        const pending = createUserMessage({ content: [{ type: 'text', text: 'Do not lose this' }], source: { kind: 'user' } })
        const data = await ctx.sessionData.open(sessionId, { mode: 'write' })
        try {
          const session = Session.fromData(data, { mode: 'restore', projections: ctx.sessions.messageProjections })
          if (scenario !== 'oversized-empty') {
            session.append('agent/inbox/spliced', { target: 'next-turn', start: 0, inserted: [pending] })
          }
          if (!largeLog) {
            // Crash after the claim and before step/start. A previous recovery may already have persisted the closer.
            session.append('turn/start', { turn: 2 })
            session.append('agent/inbox/spliced', { target: 'next-turn', start: 0, removedCount: 1, inserted: [] })
            if (scenario === 'interrupted-closed') session.append('turn/end', { turn: 2, reason: { kind: 'interrupted' } })
          }
          await data.flush()
        } finally {
          await data.close()
        }
        if (!largeLog) await vi.advanceTimersByTimeAsync(61 * 60_000)
        adapter.enqueue(textResponse('Resumed'))
        await ctx.agentTeam.resumeMember({ requestId: requestId('resume'), memberId })
        const current = ctx.agentTeam.members().find(entry => entry.member.memberId === memberId)!.member
        if (scenario === 'oversized-empty') {
          expect(current.sessionId).not.toBe(sessionId)
          expect(ctx.agents.get(current.sessionId)).toBeDefined()
          return
        }
        expect(current.sessionId).toBe(sessionId)
        const agent = ctx.agents.get(sessionId)!
        await agent.whenIdle()
        const waiting = [...agent.inbox.nextTurn, ...agent.inbox.nextStep].filter(message => message.id === pending.id)
        const accepted = agent.session.ownEvents().filter(event => event.type === 'user/message' && event.data.id === pending.id)
        expect(waiting.length + accepted.length).toBe(1)
      } finally {
        vi.useRealTimers()
      }
    },
  )

  it('swaps a cold generation reached through resume, inside that request\'s own lifecycle chain', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-10-20T08:00:00Z'))
      const adapter = new ScriptedAdapter()
      const h = await realHarness(adapter)
      const builder = await h.human.addMember('builder', { description: 'Builds changes' })
      const memberId = builder.memberId
      const sessionId = builder.sessionId
      adapter.enqueue(textResponse('First look done.'))
      builder.agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Take a first look.' }], source: { kind: 'user' } }))
      await builder.waitForIdle()

      h.pressureState.bySession.set(sessionId, 130_000)
      await vi.advanceTimersByTimeAsync(61 * 60_000)
      await h.ctx.agentTeam.suspendMember({ requestId: requestId('resume-wake-suspend'), memberId })
      adapter.enqueue(textResponse('Resumed into a fresh context.'))

      // Resume activates the stored, cold Session from inside its own lifecycle
      // chain; the swap that activation requests must run in that frame rather
      // than queue behind the operation awaiting it.
      const resumed = await h.ctx.agentTeam.resumeMember({ requestId: requestId('resume-wake'), memberId })
      const successor = await vi.waitFor(() => {
        const current = h.ctx.agentTeam.members().find(entry => entry.member.memberId === memberId)
        if (current === undefined || current.member.sessionId === sessionId) throw new Error('swap not applied yet')
        return current.member.sessionId
      }, { timeout: 20_000 })
      expect(String(successor)).toMatch(/^agent-team-recycle-[0-9a-f]{64}$/)
      expect(h.ctx.agents.get(successor)).toBeDefined()
      await waitForArchive(h.ctx, sessionId)
      expect(resumed.status.member.sessionId).toBe(sessionId)
    } finally {
      vi.useRealTimers()
    }
  })

  it('resumes the stored Session at startup while the cache may still be warm', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-10-20T08:00:00Z'))
      const adapter = new ScriptedAdapter()
      const h = await realHarness(adapter)
      const builder = await h.human.addMember('builder', { description: 'Builds changes' })
      const memberId = builder.memberId
      const sessionId = builder.sessionId
      adapter.enqueue(textResponse('First look done.'))
      builder.agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Take a first look.' }], source: { kind: 'user' } }))
      await builder.waitForIdle()

      h.pressureState.bySession.set(sessionId, 130_000)
      await vi.advanceTimersByTimeAsync(10 * 60_000)

      await h.teamFiber.dispose()
      await h.ctx.plugin(AgentTeam)

      await vi.waitFor(() => {
        const live = h.ctx.agents.get(sessionId)
        if (live === undefined) throw new Error('not reactivated yet')
      }, { timeout: 20_000 })
      expect(h.ctx.agentTeam.members().find(entry => entry.member.memberId === memberId)?.member.sessionId).toBe(sessionId)
    } finally {
      vi.useRealTimers()
    }
  })
})
