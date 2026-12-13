import { expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { createScope, type Scope } from '@deepseek-ai/dsh-scope'
import PersistedData from '@deepseek-ai/dsh-session-data-persisted'
import Projections from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import { PtcToolRegistry } from '@deepseek-ai/dsh-tool-registry-ptc'
import { executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import Tools, { type ToolDefinition } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry, ToolStep } from '@deepseek-ai/dsh-tools/pipeline'

function tool(name: string) {
  return {
    name, description: name, parameters: { type: 'object', properties: {} },
    output: { schema: { type: 'string' }, render: () => [{ type: 'text', text: 'ok' }] },
    execute: vi.fn(async () => 'ok'),
  } satisfies ToolDefinition
}

async function scope(ctx: Context, key: object, parent?: object) {
  let result!: Scope
  await ctx.plugin(Object.assign((inner: Context) => {
    result = createScope(inner, key, parent ? { parent } : {})
  }, { inject: ['tools', 'systemPrompt'] }))
  return result.ctx
}

it.each(['native', 'ptc'])('identifies inherited tools with a %s Host and a native preset', async mode => {
  const ctx = new Context()
  try {
    await ctx.plugin(PersistedData)
    await ctx.plugin(Projections)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(Tools)
    if (mode === 'ptc') new PtcToolRegistry(ctx, { name: 'run_code' }).mountRoot()
    else ctx.tools.setRoot(new NativeToolRegistry())

    const inherited = tool('foreign_global')
    ctx.tools.register(inherited)
    const preset = {}
    const presetCtx = await scope(ctx, preset)
    const root = new NativeToolRegistry()
    presetCtx.tools.setRoot(root)
    const own = tool('team_example')
    const remove = presetCtx.tools.register(own)
    const agent = { id: 'probe' } as Agent
    const member = await scope(ctx, agent, preset)

    // Under PTC, comparing against the Host's model entry loses the origin.
    const names = (lookup: (name: string) => ToolDefinition | undefined) =>
      ctx.tools.getAll(preset).filter(entry => entry !== lookup(entry.name)).map(entry => entry.name).sort()
    expect(names(name => ctx.tools.get(name))).toEqual(mode === 'ptc' ? ['foreign_global', 'team_example'] : ['team_example'])
    expect(names(name => root.get(name))).toEqual(['team_example'])
    expect(root.getAll().map(entry => entry.name)).toEqual(['foreign_global'])
    expect(ctx.tools.getAll().map(entry => entry.name)).toEqual(mode === 'ptc' ? ['run_code'] : ['foreign_global'])

    member.tools.restrict({ allow: ['team_example'] })
    const step = ToolStep.capture(ctx.tools, agent)
    expect(step.declarations.map(entry => entry.name)).toEqual(['team_example'])
    const call = (name: string) => executeModelToolFixture(ctx, {
      name, agent, toolStep: step, arguments: {}, signal: new AbortController().signal, callId: ToolCallId(name),
    })
    await call('foreign_global')
    expect(inherited.execute).not.toHaveBeenCalled()
    await call('team_example')
    expect(own.execute).toHaveBeenCalledTimes(1)
    remove()
    const replacement = tool('team_example')
    presetCtx.tools.register(replacement)
    await call('team_example')
    expect(replacement.execute).not.toHaveBeenCalled()
    expect(ToolStep.capture(ctx.tools, agent).declares(replacement)).toBe(true)
  } finally {
    await ctx.fiber.dispose()
  }
})
