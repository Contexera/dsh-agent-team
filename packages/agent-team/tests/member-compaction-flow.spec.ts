import { Context } from '@deepseek-ai/cordis'
import { installModelSelection, type Agent } from '@deepseek-ai/dsh-agent'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { CONTEXT_WINDOW_EXCEEDED_CODE, createUserMessage, LlmAdapter, type GenerateOptions, type LlmFailure, type LlmResolvedModelInfo, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { BasicCompactionConfig } from '@deepseek-ai/dsh-compaction-basic'
import { estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import { afterEach, describe, expect, it } from 'vitest'
import MemberCompactionEngine from '../src/member-compaction-engine.ts'
import { DEFAULT_MEMBER_COMPACTION, installMemberCompaction, MEMBER_SUMMARY_INSTRUCTION_TOKENS, MEMBER_SUMMARY_TOKENS, type MemberBudgetDiagnostic, type MemberCompactionConfig } from '../src/member-compaction.ts'

class BudgetAdapter extends LlmAdapter {
  readonly requests: GenerateOptions[] = []
  readonly summaries: GenerateOptions[] = []
  outputLimit: number | undefined = 128_000
  overflowAtRequest: number | undefined
  /** Request positions (1-based across `requests`) that answer with a context overflow. */
  readonly overflowRequests = new Set<number>()
  failRequestAt: number | undefined
  summary = 'Durable checkpoint: continue the requested work.'
  /** Routes whose summary spends the whole cap on reasoning and returns no text. */
  readonly silentRoutes = new Set<string>()
  /** Per-model windows that override the defaults below. */
  readonly windows = new Map<string, number>()
  /** Optional usage to emit on non-summary requests (1-based by request count). */
  readonly usageByRequest = new Map<number, { inputTokens: number; outputTokens: number }>()
  /** Optional per-model toolUpdate projection mode. */
  readonly toolUpdates = new Map<string, 'addition-only' | 'in-history'>()
  beforeSummary: (() => void) | undefined

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    const toolUpdate = this.toolUpdates.get(model)
    const base: LlmResolvedModelInfo = { provider, id: model, name: model,
      context: { contextWindow: this.windows.get(model) ?? (model === 'small' ? 272_000 : model === 'tiny' ? 8_000 : 2_000_000) },
      ...(toolUpdate === undefined ? {} : { toolUpdate }),
    }
    return Promise.resolve(this.outputLimit === undefined ? base : { ...base, defaultMaxTokens: this.outputLimit })
  }

  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const summarizing = options.purpose === 'compaction'
    if (summarizing) this.summaries.push(options)
    else this.requests.push(options)
    if (summarizing) {
      this.beforeSummary?.()
      if (this.silentRoutes.has(options.model)) {
        yield { type: 'finish', reason: { kind: 'max-tokens' } }
        return
      }
    }
    if (!summarizing && this.requests.length === this.failRequestAt) {
      yield { type: 'finish', reason: { kind: 'error', failure: { code: 'ADAPTER_FAILURE', message: 'fixture provider failure' } } }
      return
    }
    if (!summarizing && (this.requests.length === this.overflowAtRequest || this.overflowRequests.has(this.requests.length))) {
      yield { type: 'finish', reason: { kind: 'error', failure: { code: CONTEXT_WINDOW_EXCEEDED_CODE, message: 'fixture context overflow' } } }
      return
    }
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: summarizing ? this.summary : 'Acknowledged.' } }
    const usage = summarizing ? undefined : this.usageByRequest.get(this.requests.length)
    if (usage !== undefined) yield { type: 'usage', usage }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

const contexts: Context[] = []
afterEach(async () => { await Promise.all(contexts.splice(0).map(ctx => ctx.fiber.dispose())) })

async function fixture(model = 'large', settings: MemberCompactionConfig = { ...DEFAULT_MEMBER_COMPACTION }, maxTokens?: number, engineConfig: BasicCompactionConfig = { maxTokens: MEMBER_SUMMARY_TOKENS }): Promise<{
  ctx: Context; agent: Agent; adapter: BudgetAdapter; engine: MemberCompactionEngine; escalations: LlmFailure[]; clears: string[]; budgetDiagnostics: MemberBudgetDiagnostic[];
}> {
  const ctx = new Context()
  contexts.push(ctx)
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(TokenMeter)
  const adapter = new BudgetAdapter()
  ctx.llm.registerAdapter(['budget-test'], adapter)
  ctx.provide('agentTeam', { config: { memberCompaction: { get: () => settings } } } as never)
  await ctx.plugin(MemberCompactionEngine, engineConfig)
  const engine = ctx.get('compaction') as MemberCompactionEngine
  const harness = await mountAgentLoopTestHarness(ctx)
  const agent = await harness.create(SessionId(`budget-${model}`), {
    provider: 'budget-test', model, ...maxTokens === undefined ? {} : { maxTokens },
  })
  installModelSelection(agent.ctx)
  const escalations: LlmFailure[] = []
  const clears: string[] = []
  const budgetDiagnostics: MemberBudgetDiagnostic[] = []
  installMemberCompaction(agent.ctx, agent, () => settings, () => engine, () => false, {
    escalate: failure => escalations.push(failure),
    clear: () => clears.push('clear'),
    reportBudgetBlocked: diagnostic => budgetDiagnostics.push(diagnostic),
  })
  return { ctx, agent, adapter, engine, escalations, clears, budgetDiagnostics }
}

async function send(agent: Agent, tokens: number): Promise<void> {
  agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'e'.repeat(tokens * 4) }] }))
  await agent.whenIdle()
}

describe('Member compaction through real requests', () => {
  it('prices the accepted prompt across unchanged, equal-length, and retired instructions', async () => {
    const { agent, ctx, adapter } = await fixture('small', undefined, 270_000)
    let text = 'A'.repeat(8192)
    let reads = 0
    const remove = ctx.systemPrompt.section({
      name: 'changing', order: 1, replacement: 'Use the new instruction.',
      text: () => ++reads === 1 ? text : 'stale'.repeat(100_000),
    })
    for (const change of ['initial', 'unchanged', 'edited', 'retired']) {
      if (change === 'edited') text = 'B'.repeat(8192)
      if (change === 'retired') remove()
      reads = 0
      await send(agent, 2500)
      const request = adapter.requests.at(-1)!
      // LlmService fits the wire cap against the accepted prompt without mutating request/header.
      expect(request.maxTokens, change).toBeLessThan(270_000)
      expect(agent.session.requestHeader()?.config.maxTokens, change).toBe(270_000)
    }
    expect(adapter.requests).toHaveLength(4)
    expect(adapter.summaries).toHaveLength(0)
  })

  it('compacts a 2M model at 256K, including pending input, without a proportional retained tail', async () => {
    const { agent, adapter, ctx } = await fixture()
    await send(agent, 180_000)
    expect(adapter.summaries).toHaveLength(0)
    await send(agent, 85_000)
    expect(adapter.requests).toHaveLength(2)
    expect(adapter.summaries).toHaveLength(1)
    expect(adapter.summaries[0]?.maxTokens).toBe(MEMBER_SUMMARY_TOKENS)
    expect(ctx.tokenMeter.measure(agent.session).totalTokens).toBeLessThan(100_000)
    expect(agent.session.snapshotEvents().filter(event => event.type === 'compaction/start')).toHaveLength(1)
    expect(agent.session.snapshotEvents().filter(event => event.type === 'compaction/end')).toHaveLength(1)
  })

  it('compacts a 272K model only once input reaches the window ratio', async () => {
    const { agent, adapter } = await fixture('small')
    await send(agent, 100_000)
    await send(agent, 90_000)
    expect(adapter.summaries).toHaveLength(0)
    expect(adapter.requests).toHaveLength(2)
    await send(agent, 35_000)
    expect(adapter.summaries).toHaveLength(1)
    expect(adapter.requests).toHaveLength(3)
  })

  it('keeps the original output allowance in request/header while LlmService fits the wire cap', async () => {
    const { agent, adapter, engine } = await fixture('small')
    await send(agent, 190_000)
    expect(adapter.requests[0]!.maxTokens).toBeLessThan(80_000)
    expect(agent.session.requestHeader()?.config.maxTokens).toBe(128_000)
    await engine.compactNow(agent, new AbortController().signal)
    await send(agent, 1_000)
    expect(adapter.requests[1]!.maxTokens).toBe(128_000)
    expect(agent.session.requestHeader()?.config.maxTokens).toBe(128_000)
    expect(agent.session.requestHeader()?.adapterDefaults?.maxTokens).toBe(true)
  })

  it('does not commit a new temporary allowance when preparation is cancelled before the header is logged', async () => {
    const { agent, adapter, engine } = await fixture('small')
    await send(agent, 190_000)
    const logged = agent.session.requestHeader()?.config.maxTokens
    const stop = agent.ctx.on('agent/request', async (_payload, next) => {
      const request = await next()
      agent.cancel({ kind: 'user' })
      return request
    }, { prepend: true })
    await send(agent, 500)
    stop()
    expect(adapter.requests).toHaveLength(1)
    expect(agent.session.requestHeader()?.config.maxTokens).toBe(logged)
    expect(agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason.kind).toBe('aborted')
    await engine.compactNow(agent, new AbortController().signal)
    await send(agent, 1_000)
    expect(adapter.requests[1]!.maxTokens).toBe(128_000)
  })

  it('restores an explicit output allowance after temporarily clamping it', async () => {
    const { agent, adapter, engine } = await fixture('small', { ...DEFAULT_MEMBER_COMPACTION }, 100_000)
    await send(agent, 190_000)
    expect(adapter.requests[0]!.maxTokens).toBeLessThan(100_000)
    await engine.compactNow(agent, new AbortController().signal)
    await send(agent, 1_000)
    expect(adapter.requests[1]!.maxTokens).toBe(100_000)
    expect(agent.session.requestHeader()?.config.maxTokens).toBe(100_000)
  })

  it('does not raise an explicit smaller output cap when a larger default exists', async () => {
    const { agent, adapter, engine } = await fixture('small', { ...DEFAULT_MEMBER_COMPACTION }, 8_192)
    await send(agent, 190_000)
    await engine.compactNow(agent, new AbortController().signal)
    await send(agent, 1_000)
    expect(adapter.requests.map(request => request.maxTokens)).toEqual([8_192, 8_192])
  })

  it('applies a model switch the new window can hold, then budgets from that window', async () => {
    const { agent, adapter } = await fixture()
    await send(agent, 20_000)
    agent.model.select({ provider: 'budget-test', model: 'small' })
    await send(agent, 20_000)
    expect(adapter.requests[1]!.model).toBe('small')
    expect(adapter.requests[1]!.maxTokens).toBe(128_000)
  })

  it('refuses a model switch the new window cannot hold, preserving the previous route', async () => {
    const { agent, adapter } = await fixture()
    await send(agent, 180_000)
    // tiny (8K) cannot hold upstream's 32,768-token headroom, so model-switch compaction refuses before sending.
    agent.model.select({ provider: 'budget-test', model: 'tiny' })
    await send(agent, 1_000)
    expect(adapter.requests).toHaveLength(1)
    expect(adapter.summaries).toHaveLength(0)
    expect(agent.session.requestHeader()?.config.model).toBe('large')
    expect(agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason.kind).toBe('error')
  })

  it('leaves a route without any declared output cap uncapped instead of inflating maxTokens to the window', async () => {
    // Regression for the model-switch deadlock: an invented `window − input − reserve` maxTokens
    // persists in the request header, and compaction-basic validates its message budget against it,
    // so a million-token window route could neither switch away nor produce another turn.
    const { agent, adapter } = await fixture()
    adapter.outputLimit = undefined
    await send(agent, 20_000)
    expect(adapter.requests).toHaveLength(1)
    expect(adapter.requests[0]!.maxTokens).toBeUndefined()
    expect(agent.session.requestHeader()?.config.maxTokens).toBeUndefined()
    expect(agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason.kind).toBe('completed')
  })

  it('applies a model switch away from an uncapped million-window route instead of deadlocking it', async () => {
    const { agent, adapter } = await fixture()
    adapter.outputLimit = undefined
    await send(agent, 20_000)
    agent.model.select({ provider: 'budget-test', model: 'small' })
    adapter.outputLimit = 128_000
    await send(agent, 20_000)
    expect(adapter.requests).toHaveLength(2)
    expect(adapter.requests[1]!.model).toBe('small')
    expect(agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason.kind).toBe('completed')
  })

  it('honors a smaller configured budget with no retained-tail floor', async () => {
    const { agent, adapter } = await fixture('large', { enabled: true, tokens: 100_000 })
    await send(agent, 75_000)
    await send(agent, 30_000)
    expect(adapter.summaries).toHaveLength(1)
    expect(adapter.requests).toHaveLength(2)
  })

  it('stops clearly when a single pending input cannot be made to fit the budget', async () => {
    const { agent, adapter } = await fixture('large', { enabled: true, tokens: 100_000 })
    await send(agent, 110_000)
    expect(adapter.requests).toHaveLength(0)
    expect(adapter.summaries).toHaveLength(0)
    expect(agent.inbox.nextTurn).toHaveLength(1)
    expect(agent.inbox.nextTurn[0]!.content).toEqual([{ type: 'text', text: 'e'.repeat(110_000 * 4) }])
    expect(agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason).toMatchObject({
      kind: 'error', error: { message: expect.stringContaining('shorten the input') },
    })
  })

  it('keeps the upstream pressure policy when the Team boundary is disabled', async () => {
    const { agent, adapter } = await fixture('small', { enabled: false, tokens: 256_000 })
    // Upstream 0.4.0 compacts small (272K) at min(272K * 0.9, 272K - 32768) = 239,232 without deducting O.
    await send(agent, 130_000)
    await send(agent, 115_000)
    await send(agent, 1_000)
    expect(adapter.summaries).toHaveLength(1)
    expect(adapter.requests).toHaveLength(3)
  })

  it('closes a failed compaction and makes no overflowing normal request', async () => {
    const { agent, adapter } = await fixture('large', { enabled: true, tokens: 100_000 })
    await send(agent, 75_000)
    adapter.summary = 'not smaller'.repeat(50_000)
    await send(agent, 30_000)
    expect(adapter.requests).toHaveLength(1)
    expect(adapter.summaries).toHaveLength(1)
    const events = agent.session.snapshotEvents()
    expect(events.filter(event => event.type === 'compaction/start')).toHaveLength(1)
    expect(events.filter(event => event.type === 'compaction/end')).toHaveLength(1)
    expect(events.findLast(event => event.type === 'turn/end')?.data.reason.kind).toBe('error')
    expect(agent.inbox.nextTurn).toHaveLength(1)
  })

  it('keeps upstream overflow recovery and does not count or admit pending input twice on retry', async () => {
    const { agent, adapter } = await fixture()
    await send(agent, 40_000)
    adapter.overflowAtRequest = 2
    await send(agent, 5_000)
    expect(adapter.requests).toHaveLength(3)
    expect(adapter.summaries).toHaveLength(1)
    const offered = agent.session.snapshotEvents().filter(event => event.type === 'user/message'
      && event.data.content.some(block => block.type === 'text' && block.text === 'e'.repeat(20_000)))
    expect(offered).toHaveLength(1)
    expect(agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason.kind).toBe('completed')
  })

  it('can retry retained input after the budget changes without automatically spinning', async () => {
    const settings = { enabled: true, tokens: 100_000 }
    const { agent, adapter } = await fixture('large', settings)
    await send(agent, 110_000)
    expect(adapter.requests).toHaveLength(0)
    expect(agent.inbox.nextTurn).toHaveLength(1)
    settings.tokens = 150_000
    await send(agent, 10)
    expect(adapter.requests).toHaveLength(2)
    expect(agent.inbox.nextTurn).toHaveLength(0)
    expect(adapter.requests[0]!.messages.some(message => message.content.some(block => block.type === 'text'
      && block.text === 'e'.repeat(440_000)))).toBe(true)
  })

  it('leaves a tiny-window route usable instead of failing its requests', async () => {
    const { agent, adapter, engine } = await fixture('tiny')
    await send(agent, 40_000)
    expect(adapter.requests).toHaveLength(1)
    expect(adapter.summaries).toHaveLength(0)
    expect(engine).toBeDefined()
    expect(agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason.kind).toBe('completed')
  })

  it('leaves middleware-served virtual routes usable without a model directory entry', async () => {
    const { ctx, agent } = await fixture()
    let served = 0
    ctx.on('llm/stream', (options, next) => {
      if (options.provider !== 'virtual') return next()
      served += 1
      return (async function* (): AsyncIterable<StreamChunk> {
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    })
    agent.model.select({ provider: 'virtual', model: 'virtual' })
    await send(agent, 10)
    expect(served).toBe(1)
    expect(agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason.kind).toBe('completed')
  })
})

describe('Member summary target and bounded fallback', () => {
  const lastTurn = (agent: Agent) => agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason
  /** Three balanced turns just under the default budget, so a later step has a compactable range. */
  const history = async (agent: Agent): Promise<void> => {
    await send(agent, 85_000)
    await send(agent, 85_000)
    await send(agent, 80_000)
  }

  it('routes a switching step summary to the model the switch names, with the real call envelope', async () => {
    const { agent, adapter } = await fixture()
    await history(agent)
    adapter.windows.set('middle', 1_000_000)
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    await send(agent, 40_000)
    expect(adapter.summaries).toHaveLength(1)
    expect(adapter.summaries[0]!.model).toBe('middle')
    expect(adapter.summaries[0]!.sessionId).toBe(agent.session.id)
    expect(adapter.summaries[0]!.toolHistory).toEqual(agent.session.toolHistory())
    expect(agent.session.requestHeader()?.config.model).toBe('middle')
  })

  it('refuses a proposed window whose fitted summary cap falls below minSummaryTokens', async () => {
    const { agent, adapter, engine, ctx } = await fixture()
    await history(agent)
    const input = { messages: [createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'e'.repeat(160_000) }] })] }
    const need = input.messages.reduce((sum, message) => sum + ctx.tokenMeter.estimateMessage(message), 0)
    const tools = estimateToolsTokens(agent.session.requestHeader())
    const route = { provider: 'budget-test', model: 'edge' }
    // Default minSummaryTokens is 16,384; with upstream's 1/4 room margin that requires ceil(16384 * 4 / 3) = 21,846 tokens of room.
    const requiredRoom = Math.ceil(16_384 * 4 / 3)
    const minWindow = need + tools + MEMBER_SUMMARY_INSTRUCTION_TOKENS + requiredRoom
    adapter.windows.set('edge', minWindow - 1)
    expect(await engine.canHoldSummary(agent, input, route)).toBe(false)
    adapter.windows.set('edge', minWindow)
    expect(await engine.canHoldSummary(agent, input, route)).toBe(true)
  })

  it('prices the capability gate from the route summary cap a model policy resolves', async () => {
    const { agent, adapter, ctx } = await fixture('large', { ...DEFAULT_MEMBER_COMPACTION }, undefined,
      { maxTokens: MEMBER_SUMMARY_TOKENS, modelPolicies: [{ provider: 'budget-test', model: 'middle', maxTokens: 8_192 }] })
    await history(agent)
    const surface = ctx.tokenMeter.measure(agent.session).totalTokens
    // Policy maxTokens=8,192 lowers minSummaryTokens to 8,192, needing ceil(8192 * 4 / 3) = 10,923 tokens of room above input + instruction.
    adapter.windows.set('middle', surface + MEMBER_SUMMARY_INSTRUCTION_TOKENS + Math.ceil(8_192 * 4 / 3) + 1)
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    await send(agent, 40_000)
    expect(adapter.summaries[0]!.model).toBe('middle')
  })

  it('summarizes once more on the committed route after the proposed one cannot write', async () => {
    const { agent, adapter } = await fixture()
    await history(agent)
    adapter.windows.set('middle', 1_000_000)
    adapter.silentRoutes.add('middle')
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['middle', 'large'])
    expect(agent.session.requestHeader()?.config.model).toBe('middle')
  })

  it('passes the request through after a bounded failure and stops summarizing that route', async () => {
    const { agent, adapter } = await fixture()
    await history(agent)
    adapter.silentRoutes.add('large')
    await send(agent, 40_000)
    expect(adapter.summaries).toHaveLength(1)
    expect(adapter.requests).toHaveLength(4)
    expect(lastTurn(agent)?.kind).toBe('completed')
    const failures = agent.session.snapshotEvents()
      .filter(event => event.type === 'compaction/end' && event.data.error !== undefined)
    expect(failures).toHaveLength(1)
    await send(agent, 1_000)
    expect(adapter.summaries).toHaveLength(1)
    expect(adapter.requests).toHaveLength(5)
    expect(lastTurn(agent)?.kind).toBe('completed')
  })

  it('clears the circuit after a successful manual compaction, which still tries while it is open', async () => {
    const { agent, adapter, engine } = await fixture()
    await history(agent)
    adapter.silentRoutes.add('large')
    await send(agent, 40_000)
    expect(adapter.summaries).toHaveLength(1)
    await send(agent, 1_000)
    expect(adapter.summaries).toHaveLength(1)
    expect(lastTurn(agent)?.kind).toBe('completed')
    adapter.silentRoutes.delete('large')
    await engine.compactNow(agent, new AbortController().signal)
    expect(adapter.summaries).toHaveLength(2)
    // Upstream 0.4.0 compacts answered history after a checkpoint, not a bare checkpoint alone.
    await send(agent, 1_000)
    await send(agent, 260_000)
    expect(adapter.summaries).toHaveLength(3)
  })

  it('does not open the circuit when the turn is cancelled mid-summary', async () => {
    const { agent, adapter, engine } = await fixture()
    await history(agent)
    adapter.silentRoutes.add('large')
    adapter.beforeSummary = () => agent.cancel({ kind: 'user' })
    await send(agent, 40_000)
    expect(adapter.summaries).toHaveLength(1)
    expect(lastTurn(agent)?.kind).toBe('aborted')
    expect(engine.degraded(agent, { provider: 'budget-test', model: 'large' })).toBe(false)
    adapter.beforeSummary = undefined
    await send(agent, 40_000)
    expect(adapter.summaries).toHaveLength(2)
  })

  it('does not open the circuit when the turn is cancelled during the alternative summary', async () => {
    const { agent, adapter, engine } = await fixture()
    await history(agent)
    adapter.windows.set('middle', 1_000_000)
    adapter.silentRoutes.add('middle')
    adapter.silentRoutes.add('large')
    adapter.beforeSummary = () => {
      if (adapter.summaries.length === 2) agent.cancel({ kind: 'user' })
    }
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['middle', 'large'])
    expect(lastTurn(agent)?.kind).toBe('aborted')
    expect(engine.degraded(agent, { provider: 'budget-test', model: 'middle' })).toBe(false)
    expect(engine.takeSummaryFailure(agent)).toBe(false)

    adapter.beforeSummary = undefined
    adapter.silentRoutes.delete('middle')
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['middle', 'large', 'middle'])
    expect(lastTurn(agent)?.kind).toBe('completed')
  })

  it('refuses a request whose route left the step selection before summarizing', async () => {
    const { agent, adapter } = await fixture()
    // Leave headroom for DSH's model-switch check before the request hook.
    adapter.windows.set('small', 1_000_000)
    await history(agent)
    agent.model.select({ provider: 'budget-test', model: 'small' })
    agent.ctx.on('agent/request', async (_payload, next) => ({ ...(await next()), model: 'large' }))
    await send(agent, 40_000)
    expect(adapter.summaries).toHaveLength(0)
    expect(lastTurn(agent)).toMatchObject({ kind: 'error', error: { message: expect.stringContaining('disagrees') } })
  })

  it('keeps the step route out of a later manual compaction', async () => {
    const { agent, adapter, engine } = await fixture()
    // Leave headroom for DSH's model-switch check before the request hook.
    adapter.windows.set('small', 1_000_000)
    await history(agent)
    adapter.silentRoutes.add('small')
    agent.model.select({ provider: 'budget-test', model: 'small' })
    agent.ctx.on('agent/request', async (_payload, next) => ({ ...(await next()), model: 'large' }))
    await send(agent, 40_000)
    expect(adapter.summaries).toHaveLength(0)
    await engine.compactNow(agent, new AbortController().signal)
    expect(adapter.summaries.map(options => options.model)).toEqual(['large'])
  })

  it('honours a summary target configured for the step route only', async () => {
    const { agent, adapter } = await fixture('large', { ...DEFAULT_MEMBER_COMPACTION }, undefined,
      { maxTokens: MEMBER_SUMMARY_TOKENS, modelPolicies: [{ provider: 'budget-test', model: 'far', summarizationProvider: 'budget-test', summarizationModel: 'summarizer-far' }] })
    await history(agent)
    adapter.windows.set('far', 1_000_000)
    agent.model.select({ provider: 'budget-test', model: 'far' })
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['summarizer-far'])
  })

  it('keeps a summary target configured for the committed route', async () => {
    const { agent, adapter } = await fixture('large', { ...DEFAULT_MEMBER_COMPACTION }, undefined,
      { maxTokens: MEMBER_SUMMARY_TOKENS, modelPolicies: [{ provider: 'budget-test', model: 'large', summarizationProvider: 'budget-test', summarizationModel: 'summarizer-large' }] })
    await history(agent)
    adapter.windows.set('far', 1_000_000)
    agent.model.select({ provider: 'budget-test', model: 'far' })
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['summarizer-large'])
  })

  it('keeps an operator pin on the summary target without rotating to the conversation model', async () => {
    const { agent, adapter } = await fixture('large', { ...DEFAULT_MEMBER_COMPACTION }, undefined,
      { maxTokens: MEMBER_SUMMARY_TOKENS, summarizationProvider: 'budget-test', summarizationModel: 'summarizer' })
    await history(agent)
    adapter.windows.set('far', 1_000_000)
    adapter.silentRoutes.add('summarizer')
    agent.model.select({ provider: 'budget-test', model: 'far' })
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['summarizer'])
    await send(agent, 1_000)
    expect(adapter.summaries).toHaveLength(1)
  })

  it('uses a summary target configured on a small-window step route ahead of that window', async () => {
    const { agent, adapter } = await fixture('large', { ...DEFAULT_MEMBER_COMPACTION }, 8_192,
      { maxTokens: MEMBER_SUMMARY_TOKENS, modelPolicies: [{ provider: 'budget-test', model: 'far', summarizationProvider: 'budget-test', summarizationModel: 'summarizer-far' }] })
    await history(agent)
    adapter.windows.set('far', 200_000)
    agent.model.select({ provider: 'budget-test', model: 'far' })
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['summarizer-far'])
  })

  it('falls back to the committed route when a configured summary target fails', async () => {
    const { agent, adapter } = await fixture('large', { ...DEFAULT_MEMBER_COMPACTION }, undefined,
      { maxTokens: MEMBER_SUMMARY_TOKENS, modelPolicies: [{ provider: 'budget-test', model: 'far', summarizationProvider: 'budget-test', summarizationModel: 'summarizer-far' }] })
    await history(agent)
    adapter.windows.set('far', 1_000_000)
    adapter.silentRoutes.add('summarizer-far')
    agent.model.select({ provider: 'budget-test', model: 'far' })
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['summarizer-far', 'large'])
  })

  it('prices the call region, not the whole session, when a route has a smaller window', async () => {
    // With retainTail keeping the newest ~80K turn outside the call region, the
    // whole session (~250K) exceeds sw's 230K window while the ~170K call region fits.
    const { agent, adapter } = await fixture('large', { enabled: true, tokens: 2_000_000 }, undefined,
      { maxTokens: MEMBER_SUMMARY_TOKENS, retainTail: true, retainTokens: 90_000 })
    await history(agent)
    adapter.windows.set('sw', 230_000)
    agent.model.select({ provider: 'budget-test', model: 'sw' })
    await send(agent, 1_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['sw'])
  })

  it('lets an explicit summary configuration outrank the step route', async () => {
    const { agent, adapter } = await fixture('large', { ...DEFAULT_MEMBER_COMPACTION }, undefined,
      { maxTokens: MEMBER_SUMMARY_TOKENS, summarizationProvider: 'budget-test', summarizationModel: 'summarizer' })
    await history(agent)
    adapter.windows.set('middle', 1_000_000)
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['summarizer'])
  })

  it('keeps the step route readable for that step overflow recovery', async () => {
    const { agent, adapter } = await fixture('large', { enabled: true, tokens: 2_000_000 })
    await send(agent, 20_000)
    adapter.windows.set('middle', 1_000_000)
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    adapter.overflowAtRequest = 2
    await send(agent, 5_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['middle'])
    expect(lastTurn(agent)?.kind).toBe('completed')
  })

  it('tries the failed route again once another route held the summary', async () => {
    const { agent, adapter, engine } = await fixture()
    await history(agent)
    adapter.silentRoutes.add('large')
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['large'])
    expect(engine.degraded(agent, { provider: 'budget-test', model: 'large' })).toBe(true)
    // Another route writes the checkpoint, so the failure belonged to 'large' alone.
    adapter.silentRoutes.delete('large')
    adapter.windows.set('middle', 1_000_000)
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    await send(agent, 1_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['large', 'middle'])
    agent.model.select({ provider: 'budget-test', model: 'large' })
    await send(agent, 260_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['large', 'middle', 'large'])
    expect(engine.degraded(agent, { provider: 'budget-test', model: 'large' })).toBe(false)
  })

  it('clears the step route when pre-step rejects the step', async () => {
    const { agent, adapter, engine } = await fixture()
    await history(agent)
    adapter.windows.set('middle', 1_000_000)
    let rejecting = false
    agent.ctx.on('agent/pre-step', async (_payload, next) => (rejecting ? { kind: 'reject' as const } : next()))
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    rejecting = true
    await send(agent, 1_000)
    expect(lastTurn(agent)?.kind).toBe('blocked')
    expect(adapter.requests).toHaveLength(3)
    rejecting = false
    await engine.compactNow(agent, new AbortController().signal)
    expect(adapter.summaries.map(options => options.model)).toEqual(['large'])
  })

  it('clears the step route when pre-step throws', async () => {
    const { agent, adapter, engine } = await fixture()
    await history(agent)
    adapter.windows.set('middle', 1_000_000)
    let failing = false
    agent.ctx.on('agent/pre-step', async (_payload, next) => {
      if (failing) throw new Error('fixture pre-step failure')
      return next()
    })
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    failing = true
    await send(agent, 1_000)
    expect(lastTurn(agent)?.kind).toBe('error')
    expect(adapter.requests).toHaveLength(3)
    failing = false
    await engine.compactNow(agent, new AbortController().signal)
    expect(adapter.summaries.map(options => options.model)).toEqual(['large'])
  })

  it('pays for at most one region and its one alternative per step, switching or not', async () => {
    // Per step the shipped paths allow one Team admission region, one model-switch
    // region and maxOverflowRetries overflow regions. The fallback adds one
    // further summary for the step, and a failure then pauses every automatic summary on
    // that route, so two is the ceiling — not two per region, and none on later turns.
    const { agent, adapter, engine } = await fixture()
    await history(agent)
    // 278K puts the 250K history above far's 245,232 upstream switch threshold while
    // leaving enough room above input+instruction for canHoldSummary to try far first.
    adapter.windows.set('far', 278_000)
    adapter.silentRoutes.add('far')
    adapter.silentRoutes.add('large')
    agent.model.select({ provider: 'budget-test', model: 'far' })
    await send(agent, 40_000)
    expect(adapter.summaries.map(options => options.model)).toEqual(['far', 'large'])
    expect(lastTurn(agent)?.kind).toBe('error')
    await send(agent, 1_000)
    expect(adapter.summaries).toHaveLength(2)
    adapter.silentRoutes.delete('large')
    adapter.silentRoutes.delete('far')
    await engine.compactNow(agent, new AbortController().signal)
    expect(adapter.summaries.map(options => options.model)).toEqual(['far', 'large', 'large'])
  })

  it('keeps the route circuit closed while upstream omits oldest messages to recover from a too-large summary', async () => {
    const { agent, adapter, engine } = await fixture('large', { enabled: true, tokens: 200_000 })
    // Build 3 turns (~210K) so the whole region exceeds large's lowered 200K window
    // on the first summary attempt, forcing upstream BasicCompactionEngine to omit oldest
    // messages and retry summarize() within the same compaction transaction.
    await send(agent, 70_000)
    await send(agent, 70_000)
    await send(agent, 55_000)
    adapter.windows.set('large', 200_000)
    await send(agent, 10_000)
    expect(adapter.summaries).toHaveLength(1)
    expect(engine.degraded(agent, { provider: 'budget-test', model: 'large' })).toBe(false)
    expect(lastTurn(agent)?.kind).toBe('completed')
  })
})

describe('Unreachable compaction escalation', () => {
  const lastTurn = (agent: Agent) => agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason
  /** Seed history, then pause summaries on the committed route with a bounded failure. */
  const degrade = async (agent: Agent, adapter: BudgetAdapter): Promise<void> => {
    await send(agent, 85_000)
    await send(agent, 85_000)
    await send(agent, 80_000)
    adapter.silentRoutes.add('large')
    await send(agent, 40_000)
    expect(lastTurn(agent)?.kind).toBe('completed')
  }

  it('escalates once after three consecutive provider overflows on a paused route', async () => {
    const { agent, adapter, escalations } = await fixture()
    await degrade(agent, adapter)
    adapter.overflowRequests.add(5).add(6).add(7).add(8)
    for (let turn = 0; turn < 4; turn += 1) {
      await send(agent, 1_000)
      expect(lastTurn(agent)?.kind).toBe('error')
    }
    expect(escalations).toHaveLength(1)
    expect(escalations[0]?.code).toBe(CONTEXT_WINDOW_EXCEEDED_CODE)
  })

  it('does not escalate while a landed response breaks the overflow streak', async () => {
    const { agent, adapter, escalations } = await fixture()
    await degrade(agent, adapter)
    adapter.overflowRequests.add(5).add(7).add(9)
    await send(agent, 1_000)
    expect(lastTurn(agent)?.kind).toBe('error')
    await send(agent, 1_000)
    expect(lastTurn(agent)?.kind).toBe('completed')
    await send(agent, 1_000)
    expect(lastTurn(agent)?.kind).toBe('error')
    await send(agent, 1_000)
    expect(lastTurn(agent)?.kind).toBe('completed')
    await send(agent, 1_000)
    expect(lastTurn(agent)?.kind).toBe('error')
    expect(escalations).toHaveLength(0)
  })

  it('retires the escalation when a response lands on the paused route', async () => {
    const { agent, adapter, escalations, clears } = await fixture()
    await degrade(agent, adapter)
    adapter.overflowRequests.add(5).add(6).add(7)
    await send(agent, 1_000)
    await send(agent, 1_000)
    await send(agent, 1_000)
    expect(escalations).toHaveLength(1)
    expect(clears).toHaveLength(0)
    await send(agent, 1_000)
    expect(lastTurn(agent)?.kind).toBe('completed')
    expect(clears).toEqual(['clear'])
    // A fresh outage escalates again rather than staying silenced by the first.
    adapter.overflowRequests.add(9).add(10).add(11)
    await send(agent, 1_000)
    await send(agent, 1_000)
    await send(agent, 1_000)
    expect(escalations).toHaveLength(2)
  })

  it('never counts an overflow a healthy route could compact through', async () => {
    const { agent, adapter, engine, escalations } = await fixture()
    await send(agent, 85_000)
    await send(agent, 85_000)
    await send(agent, 80_000)
    // Every request from here overflows: overflow recovery writes a checkpoint
    // and retries into another overflow, so each turn errors — but summaries
    // work, so none of it may count toward the unreachable-compaction escalation.
    for (let position = 4; position <= 9; position += 1) adapter.overflowRequests.add(position)
    for (let turn = 0; turn < 3; turn += 1) {
      await send(agent, 1_000)
      expect(lastTurn(agent)?.kind).toBe('error')
    }
    expect(engine.degraded(agent, { provider: 'budget-test', model: 'large' })).toBe(false)
    expect(escalations).toHaveLength(0)
  })

  it('clears the count and the circuit when the route leaves the paused one', async () => {
    const { agent, adapter, engine, escalations } = await fixture()
    await degrade(agent, adapter)
    adapter.overflowRequests.add(5).add(6)
    await send(agent, 1_000)
    await send(agent, 1_000)
    expect(engine.degraded(agent, { provider: 'budget-test', model: 'large' })).toBe(true)
    // The switch's own summaries fail too — 'middle' becomes the paused route —
    // and its first request overflows. Had the count survived the route change
    // this third overflow would escalate; the reset makes it only the first.
    adapter.silentRoutes.add('middle')
    agent.model.select({ provider: 'budget-test', model: 'middle' })
    adapter.overflowRequests.add(7)
    await send(agent, 1_000)
    expect(lastTurn(agent)?.kind).toBe('error')
    expect(engine.degraded(agent, { provider: 'budget-test', model: 'large' })).toBe(false)
    expect(engine.degraded(agent, { provider: 'budget-test', model: 'middle' })).toBe(true)
    expect(escalations).toHaveLength(0)
  })
})

describe('Narrowed existing sessions preflight outcomes', () => {
  const lastTurn = (agent: Agent) => agent.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason

  function registerSyntheticTools(ctx: Context, count: number, descriptionChars = 3_150) {
    return Array.from({ length: count }, (_, index) => ctx.tools.register({
      name: `mcp__demo__tool_${String(index).padStart(3, '0')}`,
      description: 'x'.repeat(descriptionChars),
      parameters: { type: 'object', properties: {} },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
      execute: async () => 'ok',
    }))
  }

  it('distinguishes direct-send after narrowing 160 tools to 2 without summarizing', async () => {
    const { ctx, agent, adapter, budgetDiagnostics } = await fixture('large')
    const unregs = registerSyntheticTools(ctx, 160)
    // Turn 1: 160 tools (~130K) + ~110K body -> settled usage 250K (next 10K turn would exceed 256K).
    adapter.usageByRequest.set(1, { inputTokens: 250_000, outputTokens: 4 })
    await send(agent, 110_000)
    expect(adapter.requests[0]!.tools?.length).toBe(160)
    expect(adapter.summaries).toHaveLength(0)

    // Narrow to 2 tools on the same Session.
    for (const dispose of unregs.slice(2)) dispose()
    await send(agent, 10_000)

    expect(adapter.summaries).toHaveLength(0)
    expect(adapter.requests).toHaveLength(2)
    expect(adapter.requests[1]!.tools?.length).toBe(2)
    expect(lastTurn(agent)?.kind).toBe('completed')
    expect(budgetDiagnostics).toHaveLength(0)
  })

  it('distinguishes compact-and-send when body still exceeds budget and old header fits summary window', async () => {
    const { ctx, agent, adapter, budgetDiagnostics } = await fixture('large', { enabled: true, tokens: 180_000 })
    const unregs = registerSyntheticTools(ctx, 160)
    // Turn 1: 160 tools (~130K) + 40K body (~170K < 180K).
    await send(agent, 40_000)
    expect(adapter.requests[0]!.tools?.length).toBe(160)
    expect(adapter.summaries).toHaveLength(0)

    // Narrow to 2 tools, but send a 150K pending message so total (~192K) still exceeds 180K.
    // The 2M window easily fits the summary request even though DSH replays the old 160-tool header.
    for (const dispose of unregs.slice(2)) dispose()
    await send(agent, 150_000)

    expect(adapter.summaries).toHaveLength(1)
    expect(adapter.summaries[0]!.tools?.length).toBe(160)
    expect(adapter.requests).toHaveLength(2)
    expect(adapter.requests[1]!.tools?.length).toBe(2)
    expect(lastTurn(agent)?.kind).toBe('completed')
    expect(budgetDiagnostics).toHaveLength(0)
  })

  it('distinguishes old-header-blocks-summary without looping compaction or losing queued input', async () => {
    const { ctx, agent, adapter, engine, budgetDiagnostics, clears } = await fixture('large', { enabled: true, tokens: 256_000 })
    const unregs = registerSyntheticTools(ctx, 160)
    // Turn 1 on a 2M window establishes a 160-tool (~130K) request/header.
    await send(agent, 20_000)
    expect(adapter.requests[0]!.tools?.length).toBe(160)
    const originalHistoryCount = agent.session.surface.nodes.length

    // Narrow to 2 tools (~1.6K) and tighten the model window to 140K:
    // threshold = floor(min(256K, 140K * 0.8, 140K - 16384)) = 112,000.
    // Summary input budget on 140K window = 140,000 - ceil(16384 * 4 / 3) - 2048 = 116,106 < 130K old header!
    for (const dispose of unregs.slice(2)) dispose()
    adapter.windows.set('large', 140_000)
    await send(agent, 100_000)

    // Preflight proves the old 160-tool header cannot fit the summary window:
    // 0 summary calls, 0 overflowing normal requests, circuit stays closed, history & inbox preserved.
    expect(adapter.summaries).toHaveLength(0)
    expect(adapter.requests).toHaveLength(1)
    expect(engine.degraded(agent, { provider: 'budget-test', model: 'large' })).toBe(false)
    expect(lastTurn(agent)?.kind).toBe('error')
    expect(agent.session.surface.nodes.length).toBe(originalHistoryCount)
    expect(agent.inbox.nextTurn).toHaveLength(1)
    expect(budgetDiagnostics).toHaveLength(1)
    expect(budgetDiagnostics[0]!.kind).toBe('old-header-blocks-summary')
    expect(budgetDiagnostics[0]!.detail).toContain('Confirmed:')
    expect(budgetDiagnostics[0]!.detail).toContain('Estimates (tokens):')
    expect(budgetDiagnostics[0]!.detail).toContain('recycleMember')

    // Once the operator switches to a larger window and sends a fitting message, the diagnostic clears.
    agent.inbox.splice('next-turn', 0, agent.inbox.nextTurn.length, [])
    adapter.windows.set('large', 2_000_000)
    await send(agent, 1_000)
    expect(lastTurn(agent)?.kind).toBe('completed')
    expect(clears).toEqual(['clear'])
  })

  it('reports a single oversized remaining tool after compaction with confirmed cause and recovery options', async () => {
    const { ctx, agent, adapter, budgetDiagnostics } = await fixture('large', { enabled: true, tokens: 120_000 })
    // One massive tool (~125K tokens) exceeds the 120K budget on its own.
    const dispose = ctx.tools.register({
      name: 'mcp__demo__giant_schema',
      description: 'z'.repeat(500_000),
      parameters: { type: 'object', properties: {} },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
      execute: async () => 'ok',
    })
    try {
      await send(agent, 1_000)
      expect(adapter.requests).toHaveLength(0)
      expect(lastTurn(agent)?.kind).toBe('error')
      expect(budgetDiagnostics).toHaveLength(1)
      expect(budgetDiagnostics[0]!.kind).toBe('post-compaction-over-budget')
      expect(budgetDiagnostics[0]!.detail).toContain('mcp__demo__giant_schema')
      expect(budgetDiagnostics[0]!.detail).toContain('Confirmed:')
      expect(budgetDiagnostics[0]!.detail).toContain('Estimates (tokens):')
      expect(budgetDiagnostics[0]!.detail).toContain('Manual recovery options:')
    } finally {
      dispose()
    }
  })
})
