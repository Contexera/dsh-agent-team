// Research only. Raw name pairs and approval sets are fixed synthetic inputs.
// Exercise the installed package subpath with tsx. The shipped Host needs compiled JS.
import { Context } from '@deepseek-ai/cordis'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { createScope } from '@deepseek-ai/dsh-scope'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry, ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import { executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'
import { MemberToolPolicy, AGENT_TEAM_TOOL_NAMES } from '../../../../packages/agent-team/src/member-tool-policy.ts'
import { teamRegistrations } from '../../../../packages/agent-team/src/preset-tools.ts'
import assert from 'node:assert/strict'
import { McpToolLoader } from '@deepseek-ai/dsh-mcp-client/src/tool-loading.ts'
import { testSession } from '../../../../scripts/test-session.ts'
import { canonicalHeader } from '@deepseek-ai/dsh-session-store'
import { SessionId } from '@deepseek-ai/dsh-session'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import {
  AssistantStreamAccumulator,
  createAssistantMessage,
  createSystemMessage,
  createUserMessage,
} from '@deepseek-ai/dsh-llm'
import { measureMemberInput } from '../../../../packages/agent-team/src/member-compaction.ts'

async function laboratory() {
  const ctx = new Context()
  new MemorySessionDataService(ctx)
  new SessionProjectionRegistry(ctx)
  await ctx.plugin(SystemPrompt, {})
  new ToolRuntime(ctx)
  ctx.tools.setRoot(new NativeToolRegistry())
  const presetKey = {}
  const preset = createScope(ctx, presetKey)
  preset.ctx.tools.setRoot(new NativeToolRegistry())
  const executed = []
  function tool(name, size = 8) {
    return {
      name,
      description: 'x'.repeat(size),
      parameters: { type: 'object', properties: {} },
      output: { schema: { type: 'string' }, render: (_, value) => [{ type: 'text', text: value }] },
      execute: async (args, exec) => {
        executed.push([exec?.agent?.id, name])
        return 'ran:' + name
      },
    }
  }
  for (const name of [...AGENT_TEAM_TOOL_NAMES, 'read', 'bash', 'skill']) preset.ctx.tools.register(tool(name))
  const scopes = new Map()
  const policy = new MemberToolPolicy({ ctx, liveMemberContext: (id) => scopes.get(id).ctx })
  function member(id, grants = [], capabilities) {
    const agent = { id },
      scope = createScope(ctx, agent, { parent: presetKey })
    scopes.set(id, scope)
    agent.ctx = scope.ctx
    const record = { memberId: id, capabilities }
    const apply = (names) => policy.applyMemberToolPolicy(scope.ctx, record, false, names)
    apply(grants)
    return { agent, scope, apply, record }
  }
  async function snapshot({ agent }) {
    const toolStep = ToolStep.capture(ctx.tools, agent)
    const assembly = await agent.ctx.get('systemPrompt').assemble({ scope: agent, toolStep })
    const names = assembly.tools.map((t) => t.name)
    const extra = assembly.tools.filter((t) => t.name.startsWith('mcp__'))
    return {
      step: toolStep,
      assembly,
      names,
      summary: {
        count: extra.length,
        extraEstimate: estimateToolsTokens({ tools: extra }),
        totalEstimate: estimateToolsTokens({ tools: assembly.tools }),
        base: names.filter((n) => !n.startsWith('mcp__')).length,
      },
    }
  }
  async function call(m, step, name, args = {}) {
    return await executeModelToolFixture(ctx, {
      callId: 'c-' + name,
      name,
      arguments: args,
      agent: m.agent,
      signal: AbortSignal.timeout(4000),
      toolStep: step,
    })
  }

  return { ctx, tool, member, call, snapshot, policy, executed, presetKey }
}

async function loaderOnly() {
  const { ctx, tool, member, call, snapshot, policy, executed } = await laboratory()
  try {
    const server = 'demo'
    const raw = Array.from({ length: 160 }, (_, i) => 'tool_' + String(i).padStart(3, '0'))
    const names = raw.map((s) => 'mcp__demo__' + s)
    const loader = new McpToolLoader(ctx, server, 160, {
      register(c, t) {
        return c.tools.register(t)
      },
    })
    const definitions = new Map(raw.map((s, i) => [s, tool(names[i], 3150)]))
    const unpublished = loader.publish(definitions)
    const a = member('a', [loader.name])
    const b = member('b', [])
    const show = (s) => ({
      catalogLen: s.assembly.sections.find((e) => e.name === 'mcp:demo:tools')?.text.length ?? 0,
      ...s.summary,
      loader: s.names.includes(loader.name),
    })
    const a1 = await snapshot(a),
      b1 = await snapshot(b)
    console.log('initial A', show(a1), 'initial B', show(b1))
    assert(!b1.names.includes(loader.name))
    console.log('load', await call(a, a1.step, loader.name, { tools: raw.slice(0, 4) }))
    const a2 = await snapshot(a)
    console.log('loaded A', show(a2), policy.visibleDeniedToolNames(a.scope.ctx, 'a').length)
    for (const name of names.slice(0, 4)) assert((await call(a, a2.step, name)).isError)

    assert.equal(a2.summary.count, 5)
    assert.equal(policy.visibleDeniedToolNames(a.scope.ctx, 'a').length, 4)
    assert.equal(executed.length, 0)
    console.log('body calls', executed.length)
    unpublished()
  } finally {
    await ctx.fiber.dispose()
  }
}

// Fixed two-item mapping for the synthetic server. Not a discovery or production authorization API.
export function attachTestView(ctx, agent, loader, raw, targets, retain = false) {
  const allowed = new Map([
    [raw[0], targets[0]],
    [raw[1], targets[1]],
  ])
  const grants = new Set([loader.name, ...targets])
  const expectedLoader = teamRegistrations(ctx).get(loader.name, agent)
  const hidden = () =>
    !grants.has(loader.name) || !expectedLoader || ctx.tools.get(loader.name, agent) !== expectedLoader
  const memberCtx = agent.ctx
  const view = new NativeToolRegistry()
  const active = new Set()
  memberCtx.on('tools/result', (exec, result) => {
    if (exec.agent !== agent || exec.definition !== expectedLoader || result.isError || hidden()) return
    for (const name of exec.arguments.tools)
      if (allowed.has(name) && grants.has(allowed.get(name))) active.add(allowed.get(name))
  })
  const visible = (def) =>
    !!def &&
    (!def.name.startsWith('mcp__') || (grants.has(def.name) && (def === expectedLoader || active.has(def.name))))
  memberCtx.tools.setRoot({
    include: view.include.bind(view),
    register: view.register.bind(view),
    get(n, s) {
      const def = view.get(n, s)
      return visible(def) ? def : undefined
    },
    getAll(s) {
      return view.getAll(s).filter(visible)
    },
  })
  memberCtx.get('systemPrompt').section({
    name: 'mcp:demo:tools',
    order: memberCtx.get('systemPrompt').getSectionOrder('MCP_SERVERS'),
    interpolate: false,
    text: () => (hidden() ? '' : 'Load with ' + loader.name + ' before use: ' + [...allowed.keys()].join(', ')),
  })
  memberCtx.tools.guard((exec) => {
    if (exec.agent !== agent || exec.name !== loader.name) return
    const t = exec.arguments?.tools
    if (
      hidden() ||
      !Array.isArray(t) ||
      t.length === 0 ||
      t.some((raw) => !allowed.has(raw) || !grants.has(allowed.get(raw)))
    )
      return 'Only assigned names are loadable'
  })

  memberCtx.on('session/event', (session, event) => {
    if (session === agent.session && event.type === 'turn/start') {
      for (const name of active) if (!retain || !grants.has(name)) active.delete(name)
    }
  })
  return { active, grants }
}

async function scopedLoader() {
  const { ctx, tool, member, call, snapshot, executed, presetKey } = await laboratory()
  try {
    const server = 'demo'
    const raw = Array.from({ length: 160 }, (_, i) => 'tool_' + String(i).padStart(3, '0'))
    const names = raw.map((s) => 'mcp__demo__' + s)
    const targets = [names[0], names[1]]
    const loader = new McpToolLoader(ctx, server, 160, {
      register(c, t) {
        return c.tools.register(t)
      },
    })
    const definitions = new Map(raw.map((s, i) => [s, tool(names[i], 3150)]))
    const unpublished = loader.publish(definitions)
    const a = member('a', [loader.name, ...targets])
    const b = member('b', [])
    const show = (s) => ({
      catalogLen: s.assembly.sections.find((e) => e.name === 'mcp:demo:tools')?.text.length ?? 0,
      ...s.summary,
      loader: s.names.includes(loader.name),
    })

    const normal = { agent: { id: 'ordinary' } }
    normal.agent.ctx = createScope(ctx, normal.agent, { parent: presetKey }).ctx
    const { active, grants } = attachTestView(ctx, a.agent, loader, raw, targets)
    function actualLoaded() {
      return teamRegistrations(ctx)
        .getAll(a.agent)
        .filter((t) => names.includes(t.name)).length
    }
    const before = await snapshot(a),
      other1 = await snapshot(normal)
    console.log('start', show(before), 'other', show(other1))
    assert(!before.assembly.sections.some((s) => s.text.includes(raw[2])))
    const bad = await call(a, before.step, loader.name, { tools: [raw[0], raw[3]] })
    assert(bad.isError)
    assert.equal(actualLoaded(), 0)
    const ok = await call(a, before.step, loader.name, { tools: raw.slice(0, 2) })
    assert(!ok.isError)
    assert.equal(actualLoaded(), 2)
    assert((await call(a, before.step, names[0])).isError)
    const after = await snapshot(a)
    assert.equal(after.summary.count, 3)
    assert(!(await call(a, after.step, names[0])).isError)
    assert((await call(a, after.step, names[3])).isError)
    console.log('after', show(after), 'mixed denied', bad.isError, 'executed', executed)
    unpublished()
    const offline = await snapshot(a)
    console.log('offline', show(offline))
    assert.equal(offline.summary.count, 0)
    assert.equal(show(offline).catalogLen, 0)
    const stop = loader.publish(definitions)
    const reconnected = await snapshot(a)
    console.log('reconnected', show(reconnected))
    assert.equal(reconnected.summary.count, 3)
    active.clear()
    const nextTurn = await snapshot(a)
    assert.equal(nextTurn.summary.count, 1)
    assert((await call(a, nextTurn.step, targets[0])).isError)
    const action = await call(a, nextTurn.step, loader.name, { tools: [raw[1]] })
    assert(!action.isError)
    const resumed = await snapshot(a)
    assert.equal(resumed.summary.count, 2)
    assert(!resumed.names.includes(targets[0]))
    assert(!(await call(a, resumed.step, targets[1])).isError)
    console.log('turn reset', show(nextTurn), 'reselected one', show(resumed), 'loader reply', action.value)
    grants.clear()
    a.apply([])
    const revoked = await snapshot(a),
      other2 = await snapshot(normal),
      none = await snapshot(b)
    assert.equal(revoked.summary.count, 0)
    assert.equal(show(revoked).catalogLen, 0)
    assert((await call(a, reconnected.step, names[0])).isError)
    assert.deepEqual(show(other1), show(other2))
    console.log(
      'removed',
      show(revoked),
      'real registrations',
      actualLoaded(),
      'other',
      show(other2),
      'none',
      show(none),
    )
    stop()
  } finally {
    await ctx.fiber.dispose()
  }
}

// An eager service owns its original registrations. Its per-Member loader
// may expose these exact definitions, but must never register a second copy.
async function eagerNative() {
  const { ctx, tool, member, call, snapshot, executed, presetKey } = await laboratory()
  try {
    const raw = Array.from({ length: 160 }, (_, i) => 'tool_' + String(i).padStart(3, '0'))
    const defs = raw.map(n => tool('mcp__demo__' + n, 3150))
    const unregister = defs.map(d => ctx.tools.register(d))
    const a = member('A'), b = member('B')
    const normal = { agent: { id: 'normal' } }
    normal.agent.ctx = createScope(ctx, normal.agent, { parent: presetKey }).ctx
    const active = new Set()
    const refresh = () => a.apply([loader.name, ...active])
    const loader = new McpToolLoader(a.scope.ctx, 'demo', 90, {
      register(c, d) {
        if (d.name === loader.name) return c.get('tools').register(d)
        if (teamRegistrations(ctx).get(d.name) !== d) throw Error('Source unavailable')
        active.add(d.name)
        refresh()
        return () => { active.delete(d.name); refresh() }
      },
    })
    const stop = loader.publish(new Map(raw.slice(0, 2).map((n, i) => [n, defs[i]])))
    refresh()
    const first = await snapshot(a)
    assert.equal(first.summary.count, 1)
    assert.equal((await snapshot(b)).summary.count, 0)
    assert.equal((await snapshot(normal)).summary.count, 160)
    assert((await call(a, first.step, loader.name, { tools: [raw[0], raw[2]] })).isError)
    assert.equal(active.size, 0)
    assert(!(await call(a, first.step, loader.name, { tools: raw.slice(0, 2) })).isError)
    assert((await call(a, first.step, defs[0].name)).isError)
    const after = await snapshot(a)
    assert.equal(after.summary.count, 3)
    assert.equal(ctx.tools.get(defs[0].name, a.agent), defs[0])
    assert(!(await call(a, after.step, defs[0].name)).isError)
    unregister[0]()
    assert((await call(a, after.step, defs[0].name)).isError)
    const end = await snapshot(a)
    assert.equal(end.summary.count, 2)
    assert((await call(a, end.step, defs[0].name)).isError)
    assert.deepEqual(executed, [['A', defs[0].name]])
    console.log('eager + native loader', first.summary.count, after.summary.count, end.summary.count, executed)
    stop()
  } finally {
    await ctx.fiber.dispose()
  }
}

// Earlier cost comparison only. Superseded by eagerNative for implementation.
async function eager() {
  const { ctx, tool, member, call, snapshot, executed, presetKey } = await laboratory()
  try {
    const names = Array.from({ length: 160 }, (_, i) => 'mcp__demo__tool_' + String(i).padStart(3, '0'))
    for (const name of names) ctx.tools.register(tool(name, 3150))
    const a = member('a', [])
    const b = member('b', [])
    const ordinary = { agent: { id: 'regular' } }
    ordinary.agent.ctx = createScope(ctx, ordinary.agent, { parent: presetKey }).ctx
    const helper = 'team_tools'
    const assigned = new Set(names.slice(0, 159))
    const loaded = new Set()
    function refresh() {
      a.apply(assigned.size ? [helper, ...loaded] : [])
    }
    const helperDef = {
      ...tool(helper),
      description: 'Find available external tools by query or activate exact names for the next step.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' }, load: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
      execute: async ({ query, load }) => {
        if (load === undefined)
          return [...assigned]
            .filter((n) => n.includes(query ?? ''))
            .slice(0, 8)
            .join(' ')
        if (!load.length || load.length > 8 || load.some((n) => !assigned.has(n)))
          throw Error('Select assigned tools from search results')
        for (const n of load) loaded.add(n)
        refresh()
        return 'activated: ' + [...loaded].join(', ')
      },
    }
    const dispose = a.scope.ctx.tools.register(helperDef)
    refresh()
    const src = new NativeToolRegistry()
    const visible = (def) =>
      !!def &&
      (def === helperDef
        ? assigned.size > 0
        : !names.includes(def.name) || (loaded.has(def.name) && assigned.has(def.name)))
    a.scope.ctx.tools.setRoot({
      include: src.include.bind(src),
      register: src.register.bind(src),
      get(name, scope) {
        const d = src.get(name, scope)
        return visible(d) ? d : undefined
      },
      getAll(scope) {
        return src.getAll(scope).filter(visible)
      },
    })
    const describe = (s) => ({
      schemas: s.summary.count,
      helper: s.names.includes(helper),
      toolTokens: estimateToolsTokens({
        tools: s.assembly.tools.filter((t) => t.name === helper || names.includes(t.name)),
      }),
    })
    const before = await snapshot(a)
    const denied = await call(a, before.step, helper, { load: [names[0], names[159]] })
    assert(denied.isError)
    assert.equal(loaded.size, 0)
    const find = await call(a, before.step, helper, { query: 'tool_00' })
    assert.equal(find.value.split(' ').length, 8)
    assert(!(await call(a, before.step, helper, { load: names.slice(0, 2) })).isError)
    assert((await call(a, before.step, names[0])).isError)
    const after = await snapshot(a)
    assert(!(await call(a, after.step, names[1])).isError)
    assert((await call(a, after.step, names[2])).isError)
    assert.equal(after.summary.count, 2)
    const reg = await snapshot(ordinary)
    assert.equal(reg.summary.count, 160)
    assert(!reg.names.includes(helper))
    const none = await snapshot(b)
    assert.equal(none.summary.count, 0)
    assert(!none.names.includes(helper))
    assigned.clear()
    loaded.clear()
    refresh()
    const revoked = await snapshot(a)
    assert.equal(revoked.summary.count, 0)
    assert(!revoked.names.includes(helper))
    assert((await call(a, after.step, names[1])).isError)
    console.log(
      'first',
      describe(before),
      'second',
      describe(after),
      'B',
      describe(none),
      'non-Team',
      describe(reg),
      'revoked',
      describe(revoked),
      'called',
      executed,
    )
    dispose()
  } finally {
    await ctx.fiber.dispose()
  }
}

async function budget() {
  const { ctx, tool, member, snapshot, policy } = await laboratory()
  try {
    const names = Array.from({ length: 160 }, (_, i) => 'mcp__demo__tool_' + String(i).padStart(3, '0'))
    for (const name of names) ctx.tools.register(tool(name, 3150))
    const a = member('a', names)
    const b = member('b', names, { tools: { allow: ['read', names[0]] } })
    assert.equal((await snapshot(b)).summary.count, 160)
    assert.equal(policy.capabilityWarningsFor('b').length, 1)
    const c = member('c', names.slice(0, 2))
    const d = member('d', [])
    const meter = new TokenMeter(ctx)
    const full = (await snapshot(a)).assembly,
      smaller = (await snapshot(c)).assembly,
      empty = (await snapshot(d)).assembly
    function budgetProbe(inputTokens) {
      const session = testSession(SessionId('budget-test-' + inputTokens))
      const header = canonicalHeader({
        config: { provider: 'test', model: 'text', maxTokens: 50000 },
        tools: full.tools,
      })
      session.append(
        'system/message',
        { turn: 1, step: 1, message: createSystemMessage('Synthetic') },
        { surfaceOp: 'append' },
      )
      session.append(
        'user/message',
        createUserMessage({ content: [{ type: 'text', text: 'abcd'.repeat(110000) }], source: { kind: 'user' } }),
        { surfaceOp: 'append' },
      )
      session.append('step/start', { turn: 1, step: 1 })
      session.append('request/header', { header, reason: 'initial' })
      const usage = { inputTokens, outputTokens: 4 }
      const acc = new AssistantStreamAccumulator()
      const chunks = [
        { type: 'block-start', index: 0, blockType: 'text' },
        { type: 'text-delta', index: 0, text: 'done' },
        { type: 'block-end', index: 0, block: { type: 'text', text: 'done' } },
        { type: 'usage', usage },
        { type: 'finish', reason: { kind: 'stop' } },
      ]
      for (const [i, chunk] of chunks.entries()) acc.push({ time: i, chunk })
      session.append(
        'assistant/message',
        {
          turn: 1,
          step: 1,
          stream: [...acc.snapshot()],
          usage,
          message: createAssistantMessage({ content: [{ type: 'text', text: 'done' }], source: header.config }),
        },
        { surfaceOp: 'append' },
      )
      session.append('step/end', { turn: 1, step: 1 })
      const pending = [
        createUserMessage({ content: [{ type: 'text', text: 'abcd'.repeat(10000) }], source: { kind: 'user' } }),
      ]
      const prior = meter.measure(session, header)
      const output = []
      for (const assembly of [full, smaller, empty]) {
        const current = meter.measure(session, { ...header, tools: assembly.tools })
        const charged = measureMemberInput(ctx, { session }, header.config, pending, assembly, assembly.tools)
        const repriced = current.totalTokens + meter.estimateMessage(pending[0])
        const retainedDelta = Math.max(0, prior.totalTokens - prior.surfaceTokens - estimateToolsTokens(header))
        const conservative = Math.max(
          repriced,
          prior.totalTokens +
            estimateToolsTokens({ tools: assembly.tools }) -
            estimateToolsTokens(header) +
            meter.estimateMessage(pending[0]),
        )
        output.push({
          prior: prior.baseline.kind,
          tools: assembly.tools.length - 13,
          charged,
          repriced,
          retainedDelta,
          conservative,
        })
      }
      if (inputTokens === 250000) {
        assert.deepEqual(
          output.map((o) => o.charged),
          [260012, 260012, 260012],
        )
        assert.equal(output[1].repriced, 121966)
      }
      console.log(output)
    }
    budgetProbe(250000)
    budgetProbe(10000)
  } finally {
    await ctx.fiber.dispose()
  }
}
if (import.meta.main) {
  await loaderOnly()
  await scopedLoader()
  await eager()
  await eagerNative()
  await budget()
}
