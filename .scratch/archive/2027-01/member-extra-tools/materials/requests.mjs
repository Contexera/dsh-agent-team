// Research only. See experiments.md. From the repository root, run with node --import tsx.
// Uses temporary homes and the real Team test Host with a scripted adapter. No network or provider.
import {
  mountTeamMemberHost,
  drainCleanups,
  provideQuietTokenMeter,
} from '../../../../packages/agent-team/tests/helpers/team-host-fixture.ts'
import {
  ScriptedAdapter,
  toolCallResponse,
  textResponse,
} from '../../../../packages/agent-team/tests/helpers/member-harness.ts'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { AGENT_TEAM_TOOL_NAMES } from '../../../../packages/agent-team/src/member-tool-policy.ts'
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import { estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'
import { teamRegistrations } from '../../../../packages/agent-team/src/preset-tools.ts'
import { createMcpToolDefinition } from '../../../../../deepseek-harness/packages/mcp/mcp-client/src/tools.ts'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { McpToolLoader } from '../../../../../deepseek-harness/packages/mcp/mcp-client/src/tool-loading.ts'
import { attachTestView } from './loading.mjs'
async function check(mode, update, onDemand = false, repeatMode) {
  const cleanups = []
  let testRoot
  try {
    const { ctx, workspaceId, root } = await mountTeamMemberHost({
      toolExecutor: mode,
      cleanups,
      prepare: provideQuietTokenMeter,
      presetPlugins: [
        { id: 'team-tools', name: '@contexera/dsh-agent-team/tools', config: { only: [...AGENT_TEAM_TOOL_NAMES] } },
      ],
    })
    testRoot = root
    const adapter = new ScriptedAdapter()
    if (update) {
      const info = adapter.resolveModel.bind(adapter)
      adapter.resolveModel = async (...args) => ({
        ...(await info(...args)),
        toolUpdate: update,
        systemPromptUpdate: 'in-history',
      })
    }
    ctx.llm.registerAdapter(['mock'], adapter)
    const names = Array.from({ length: 160 }, (_, i) => 'mcp__demo__tool_' + String(i).padStart(3, '0'))
    // Simulate the output of a future member selector at the existing policy boundary.
    let grants = [...names]
    const exec = []
    const defs = names.map((name) =>
      createMcpToolDefinition(ctx, {
        name,
        rawName: name.slice(11),
        description: 'x'.repeat(3150),
        inputSchema: { type: 'object', properties: {} },
        call: async (args, ex) => {
          exec.push(name)
          return { content: [{ type: 'text', text: 'done' }] }
        },
      }),
    )
    const raw = names.map((n) => n.slice('mcp__demo__'.length))
    const loader = onDemand
      ? new McpToolLoader(ctx, 'demo', 160, {
          register(c, t) {
            return c.get('tools').register(t)
          },
        })
      : undefined
    const unreg = loader
      ? [loader.publish(new Map(raw.map((n, i) => [n, defs[i]])))]
      : defs.map((def) => ctx.tools.register(def))
    if (loader) grants = [loader.name, ...names.slice(0, 2)]

    ctx.agentTeam.config.extraToolGrants = { get: () => [...grants] }
    const result = await ctx.agentTeam.addMember({
      requestId: 'probe-163',
      workspaceId,
      handle: 'sam',
      description: 'simulated tool policies',
      presetId: 'team-member',
      projectRefs: [],
      model: { provider: 'mock', model: 'mock' },
    })
    assert.equal(result.status.availability, 'active', JSON.stringify(result.status.diagnostic))
    const agent = ctx.agents.get(result.status.member.sessionId)
    const originalId = agent.session.id
    let seq = 0
    const runTurn = async (label, calls) => {
      const before = adapter.requests.length
      for (const [name, args] of calls) adapter.enqueue(toolCallResponse('fixture-call-' + ++seq, name, args))
      adapter.enqueue(textResponse('done'))
      let dispose = () => {},
        timer
      const idle = new Promise((resolve, reject) => {
        dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
          if (subject === agent && status === 'idle') resolve()
        })
        timer = setTimeout(() => reject(Error('timed out: ' + label)), 6500)
      })
      try {
        agent.followup(createUserMessage({ content: [{ type: 'text', text: label }], source: { kind: 'user' } }))
        await idle
      } finally {
        clearTimeout(timer)
        dispose()
      }
      assert.equal(agent.session.id, originalId)
      return adapter.requests.slice(before)
    }
    if (loader) {
      const control = attachTestView(ctx, agent, loader, raw, names.slice(0, 2), repeatMode === 'retain')
      if (repeatMode) {
        // Every turn asks for the same single tool. Count model calls and projected history, not KV hits.
        const retain = repeatMode === 'retain'
        for (let turn = 0; turn < 5; turn++) {
          const load = turn === 0 || !retain ? [[loader.name, { tools: [raw[0]] }]] : []
          await runTurn('repeat-' + turn, [...load, [names[0], {}]])
        }
        assert.equal(exec.length, 5)
        assert.equal(adapter.requests.length, retain ? 11 : 15)
        const blocks = adapter.requests.at(-1).messages.flatMap((m) => m.content)
        const additions = blocks.filter((x) => x.type === 'tool-addition').length
        const removals = blocks.filter((x) => x.type === 'tool-removal').length
        if (update === 'in-history') assert.deepEqual([additions, removals], retain ? [1, 0] : [5, 4])
        console.log(
          '5 turns',
          update ?? 'default',
          repeatMode,
          'requests',
          adapter.requests.length,
          'additions',
          additions,
          'removals',
          removals,
        )
        grants = []
        control.grants.clear()
        await runTurn('revoked', [[names[0], {}]])
        assert.equal(exec.length, 5)
        unreg[0]()
        return
      }

      const demandTurn = async (label, calls, expected) => {
        const requests = await runTurn(label, calls)
        const selected = requests.map((req) => req.tools.filter((t) => t.name.startsWith('mcp__')).map((t) => t.name))
        assert.deepEqual(
          selected.map((names) => names.length),
          expected,
        )
        assert(!requests.some((req) => JSON.stringify(req.messages).includes('tool_159')))
        console.log(mode, 'on-demand', label, expected, 'executed', exec.length)
      }
      await demandTurn('mixed', [[loader.name, { tools: [raw[0], raw[2]] }]], [1, 1])
      await demandTurn(
        'normal',
        [
          [loader.name, { tools: raw.slice(0, 2) }],
          [names[1], {}],
        ],
        [1, 3, 3],
      )
      assert.deepEqual(exec, [names[1]])
      await demandTurn(
        'repeat',
        [
          [loader.name, { tools: [raw[0]] }],
          [names[0], {}],
        ],
        [1, 2, 2],
      )
      assert.deepEqual(exec, [names[1], names[0]])
      control.grants.clear()
      grants = []
      await demandTurn('revoked', [[names[0], {}]], [0, 0])
      assert.deepEqual(exec, [names[1], names[0]])
      unreg[0]()
      return
    }
    const step = async (label, expected, callIndex) => {
      const requests = await runTurn(label, callIndex === undefined ? [] : [[names[callIndex], {}]])

      assert.equal(requests.length, callIndex === undefined ? 1 : 2, 'unexpected model request count ' + label)
      for (const req of requests) {
        const extra = req.tools.filter((t) => t.name.startsWith('mcp__'))
        if (update !== 'in-history') assert.equal(extra.length, expected)
        assert.equal(
          req.tools.some((t) => t.name === 'team_task'),
          true,
        )
        assert.equal(
          req.tools.some((t) => t.name === 'run_code'),
          false,
        )
      }
      const header = agent.session.requestHeader()
      assert.equal(header.tools.filter((t) => t.name.startsWith('mcp__')).length, expected)
      const sample = requests[0].tools.filter((t) => t.name.startsWith('mcp__'))
      assert.equal(agent.session.id, originalId)
      if (update === 'in-history' && ['shared', 'subset', 'withdraw'].includes(label)) {
        assert.equal(sample.length, 160)
        assert.equal(
          requests[0].messages.flatMap((m) => m.content).filter((x) => x.type === 'tool-removal').length,
          160 - expected,
        )
      }
      console.log(
        mode,
        update ?? 'default',
        label,
        JSON.stringify({
          header: expected,
          wire: sample.length,
          removals: requests[0].messages.flatMap((m) => m.content).filter((x) => x.type === 'tool-removal').length,
          price: estimateToolsTokens({ tools: sample }),
          requests: requests.length,
          executed: exec.length,
          sessionUnchanged: agent.session.id === originalId,
        }),
      )
    }
    await step('shared', 160)
    grants = names.slice(0, 2)
    await step('subset', 2, 0)
    await step('refused', 2, 2)
    assert.deepEqual(exec, [names[0]])
    grants = []
    await step('withdraw', 0)
    for (const f of unreg) f()
    const own = defs.map((d) => agent.ctx.tools.register(d))
    grants = names.slice(0, 2)
    await step('own existing', 160, 2)
    assert.deepEqual(exec, [names[0]])
    const native = new NativeToolRegistry()
    // Only synthetic mcp__demo__ definitions are under test. This predicate is not a production policy.
    const accept = (def) => !!def && (!def.name.startsWith('mcp__') || grants.includes(def.name))
    agent.ctx.tools.setRoot({
      register: native.register.bind(native),
      include: native.include.bind(native),
      get(name, scope) {
        const def = native.get(name, scope)
        return accept(def) ? def : undefined
      },
      getAll(scope) {
        return native.getAll(scope).filter(accept)
      },
    })
    await step('own filtered', 2, 1)
    await step('own refused', 2, 3)
    assert.deepEqual(exec, [names[0], names[1]])
    console.log(
      'catalog original, independent discovery',
      ctx.agentTeam.toolCatalogForClient({}).names.filter((t) => t.startsWith('mcp__')).length,
      teamRegistrations(ctx)
        .getAll(agent)
        .filter((t) => t.name.startsWith('mcp__')).length,
    )
    grants = []
    await step('own revoke', 0, 0)
    assert.deepEqual(exec, [names[0], names[1]])
    for (const f of own) f()
  } finally {
    await drainCleanups(cleanups)
    assert(!testRoot || !existsSync(testRoot), 'temporary home not cleaned up')
  }
}
await check('native')
await check('ptc')
await check('native', 'addition-only')
await check('native', 'in-history')

await check('native', undefined, true)
await check('ptc', undefined, true)

for (const route of [undefined, 'addition-only', 'in-history'])
  for (const behavior of ['reset', 'retain']) await check('native', route, true, behavior)
