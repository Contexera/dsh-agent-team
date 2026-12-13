import { expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { createUnpublishedSession, MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { createSystemMessage } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import Projections from '@deepseek-ai/dsh-session-projection'
import SystemPrompt, { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import TokenMeter from '@deepseek-ai/dsh-token-meter'

it('an equal-length prompt edit still appends a billable update after the assembly hook', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(Projections)
    await ctx.plugin(SystemPrompt, { includeHarnessIdentity: false })
    await ctx.plugin(TokenMeter)
    const session = await createUnpublishedSession(ctx, { id: SessionId('pricing') })
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    let text = 'Mode A'
    ctx.systemPrompt.section({ name: 'mode', order: 1, text: () => text, replacement: 'Use this mode from now on.' })
    const seen: boolean[] = []
    ctx.on('system-prompt/assemble', async (_presentation, _context, next) => {
      const result = await next()
      seen.push('systemUpdates' in result)
      return result
    })
    const first = await ctx.systemPrompt.assemble({ session })
    const initial = first.systemUpdates(false)
    for (const { message, intent } of initial) {
      session.append('system/message', { turn: 1, step: 1, message }, intent)
    }
    expect((await ctx.systemPrompt.assemble({ session })).systemUpdates(false)).toEqual([])
    text = 'Mode B'
    const edited = await ctx.systemPrompt.assemble({ session })
    expect(seen).toEqual([false, false, false])
    expect(renderPrompt(edited).length).toBe(renderPrompt(first).length)
    const previous = ctx.tokenMeter.estimateMessage(initial[0]!.message)
    const full = ctx.tokenMeter.estimateMessage(createSystemMessage(renderPrompt(edited)))
    expect(Math.max(0, full - previous)).toBe(0)
    const updates = edited.systemUpdates(false)
    expect(updates).toHaveLength(1)
    expect(updates[0]!.intent.surfaceOp).toBe('append')
    expect(ctx.tokenMeter.estimateMessage(updates[0]!.message)).toBeGreaterThan(0)
    expect(edited.systemUpdates(true)).toEqual([])
  } finally {
    await ctx.fiber.dispose()
  }
})
