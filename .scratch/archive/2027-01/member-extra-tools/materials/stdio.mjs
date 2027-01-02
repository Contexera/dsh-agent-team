// Baseline only. Real DSH stdio + isolated local arithmetic fixture. No saved profile.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import { createScope } from '@deepseek-ai/dsh-scope'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry, ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import { executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { Config, apply } from '@deepseek-ai/dsh-mcp-client/src/index.ts'
import { probeServer } from '@deepseek-ai/dsh-mcp-client/src/probe.ts'
import { publicToolName } from '@deepseek-ai/dsh-mcp-client/src/tools.ts'

const fixture = fileURLToPath(new URL('../../../../node_modules/@deepseek-ai/dsh-mcp-client/tests/fixture-server.ts', import.meta.url))
for (const toolLoading of ['eager', 'on-demand']) {
  const ctx = new Context()
  new MemorySessionDataService(ctx)
  new SessionProjectionRegistry(ctx)
  await ctx.plugin(SystemPrompt, {})
  new ToolRuntime(ctx)
  ctx.tools.setRoot(new NativeToolRegistry())
  const config = Config({ transport: 'stdio', serverName: 'localdemo', command: process.execPath,
    args: [fixture], toolLoading, failOnStartupError: true, startupTimeoutMs: 10000 })
  try {
    const discovery = await probeServer(ctx, config)
    assert.equal(discovery.ok, true, JSON.stringify(discovery))
    assert.equal(discovery.truncated, false)
    const publicNames = discovery.toolNames.map(raw => publicToolName(config.serverName, raw))
    const add = publicToolName(config.serverName, 'add')
    const special = publicToolName(config.serverName, 'admin.reset')
    assert(publicNames.includes(add) && publicNames.includes(special))
    await apply(ctx, config)
    const agent = { id: 'local' }
    agent.ctx = createScope(ctx, agent).ctx
    const capture = () => ToolStep.capture(ctx.tools, agent)
    const toolNames = async step => (await agent.ctx.get('systemPrompt').assemble({ scope: agent, toolStep: step })).tools.map(t => t.name)
    let callId = 0
    const call = (toolStep, name, args) => executeModelToolFixture(ctx, {
      toolStep, agent, name, arguments: args, callId: 'local-'+ ++callId, signal: AbortSignal.timeout(5000),
    })
    const before = capture()
    const first = await toolNames(before)
    const loader = 'mcp__localdemo__load_tools'
    if (toolLoading === 'on-demand') {
      assert.deepEqual(first, [loader])
      const loaded = await call(before, loader, { tools: ['add', 'admin.reset'] })
      assert(!loaded.isError, JSON.stringify(loaded))
      assert((await call(before, add, { a: 2, b: 5 })).isError)
    } else {
      assert.deepEqual(first.toSorted(), publicNames.toSorted())
    }
    const next = capture()
    const names = await toolNames(next)
    assert(names.includes(special) && names.includes(add))
    const result = await call(next, add, { a: 2, b: 5 })
    assert(!result.isError, JSON.stringify(result))
    assert.equal(result.value.content[0].text, '7')
    if (toolLoading === 'on-demand') assert.deepEqual(names.toSorted(), [loader, add, special].toSorted())
    console.log({ toolLoading, discovered: publicNames.length, first: first.length, next: names.length, special, sum: result.value.content[0].text })
  } finally {
    await ctx.fiber.dispose()
  }
}
