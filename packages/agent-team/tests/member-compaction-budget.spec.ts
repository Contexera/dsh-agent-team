import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { canonicalHeader } from '@deepseek-ai/dsh-session-store'
import { testSession } from '../../../scripts/test-session.ts'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { AssistantStreamAccumulator, createAssistantMessage, createSystemMessage, createUserMessage, type LlmCallConfig, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import TokenMeter from '@deepseek-ai/dsh-token-meter'

import { inspectMemberInput, measureMemberInput, memberCompactionThreshold, toolProjectionModeFor } from '../src/member-compaction.ts'

/**
 * These cases run the real meter over a real Session log, because the budget is
 * only as good as the meter's own decision to reuse a provider count: a stub
 * that answers by header identity proves nothing about that decision.
 */

const disposals: Array<() => Promise<void>> = []
afterEach(async () => { await Promise.all(disposals.splice(0).map(dispose => dispose())) })

function harness() {
  const ctx = new Context()
  new MemorySessionDataService(ctx)
  new SessionProjectionRegistry(ctx)
  const meter = new TokenMeter(ctx)
  disposals.push(async () => { await ctx.fiber.dispose() })
  return { ctx, meter }
}

let serial = 0

/** One Session whose last request reported `pressure` prompt tokens and settled. */
function fixture(meter: TokenMeter, pressure = 230_000) {
  const session = testSession(SessionId(`member-budget-${++serial}`))
  const header = canonicalHeader({
    config: { provider: 'review-no-provider', model: 'review-no-model', maxTokens: 68_587 },
    tools: [],
  })
  session.append('system/message', { turn: 1, step: 1, message: createSystemMessage('') }, { surfaceOp: 'append' })
  session.append('user/message', createUserMessage({
    content: [{ type: 'text', text: 'abcd'.repeat(120_000) }], source: { kind: 'user' },
  }), { surfaceOp: 'append' })
  session.append('step/start', { turn: 1, step: 1 })
  session.append('request/header', { header, reason: 'initial' })
  const usage = { inputTokens: pressure - 4, outputTokens: 4 }
  const accumulator = new AssistantStreamAccumulator()
  const chunks: StreamChunk[] = [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text: 'done' },
    { type: 'block-end', index: 0, block: { type: 'text', text: 'done' } },
    { type: 'usage', usage },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
  for (const [index, chunk] of chunks.entries()) accumulator.push({ time: index, chunk })
  session.append('assistant/message', {
    turn: 1, step: 1, stream: [...accumulator.snapshot()], usage,
    message: createAssistantMessage({ content: [{ type: 'text', text: 'done' }], source: header.config }),
  }, { surfaceOp: 'append' })
  session.append('step/end', { turn: 1, step: 1 })
  // This hook clamps `maxTokens` per request, so the proposal never equals the
  // header that request was sent with — the condition that hid the count.
  const proposed: LlmCallConfig = { ...header.config, maxTokens: 128_000 }
  const anchored = meter.measure(session, header)
  expect(anchored.baseline.kind).toBe('usage')
  expect(anchored.totalTokens).toBe(pressure)
  return { session, header, proposed, agent: { session } as never, anchored }
}

const assembly = { sections: [], contexts: [], variables: {}, tools: [], systemUpdates: () => [] }

describe('Agent Team Member context budget', () => {
  it('restores the provider count when only the proposed maxTokens differs', () => {
    const { ctx, meter } = harness()
    const { agent, proposed, anchored } = fixture(meter)
    expect(measureMemberInput(ctx, agent, proposed, [])).toBe(anchored.totalTokens)
  })

  it('adds pending messages to the provider count', () => {
    const { ctx, meter } = harness()
    const { agent, proposed, anchored } = fixture(meter)
    const pending = createUserMessage({ content: [{ type: 'text', text: 'abcd'.repeat(1_000) }], source: { kind: 'user' } })
    expect(measureMemberInput(ctx, agent, proposed, [pending]))
      .toBe(anchored.totalTokens + meter.estimateMessage(pending))
  })

  it('counts a tool set this step declares beyond the anchored one', () => {
    const { ctx, meter } = harness()
    const { session, header, agent, proposed, anchored } = fixture(meter)
    const tools = [{ name: 'large_schema', description: 'abcd'.repeat(20_000), parameters: { type: 'object' } }]
    // The growth is what the meter itself charges for the added declarations.
    const growth = meter.measure(session, { ...header, config: proposed, tools }).totalTokens
      - meter.measure(session, { ...header, config: proposed, tools: [] }).totalTokens
    const threshold = memberCompactionThreshold(256_000, 300_000)!
    // The provider count alone sits under the trigger; the new declarations are
    // what should carry the step over it.
    expect(anchored.totalTokens).toBeLessThan(threshold)
    expect(anchored.totalTokens + growth).toBeGreaterThanOrEqual(threshold)
    expect(measureMemberInput(ctx, agent, proposed, [], assembly, tools as never))
      .toBeGreaterThanOrEqual(anchored.totalTokens + growth)
  })

  it('keeps the provider count after a request that settled no usage', () => {
    const { ctx, meter } = harness()
    const { session, header, agent, proposed, anchored } = fixture(meter, 250_000)
    const before = measureMemberInput(ctx, agent, proposed, [])
    expect(before).toBe(anchored.totalTokens)
    // A failed or aborted attempt logs a header and no usage, so the latest
    // header is not the one the count belongs to.
    session.append('step/start', { turn: 1, step: 2 })
    session.append('request/header', {
      header: canonicalHeader({ ...header, config: { ...header.config, maxTokens: 70_000 } }), reason: 'change',
    })
    session.append('step/end', { turn: 1, step: 2 })
    expect(measureMemberInput(ctx, agent, proposed, [])).toBe(before)
  })

  it('does not borrow the provider count across a model-route change', () => {
    const { ctx, meter } = harness()
    const { session, header, agent, proposed, anchored } = fixture(meter, 250_000)
    const changed: LlmCallConfig = { ...proposed, model: 'different-review-model' }
    // The count belongs to the route that produced it; another route can only be
    // priced from its own header.
    const expected = meter.measure(session, { ...header, config: changed })
    expect(expected.baseline.kind).toBe('estimated')
    const actual = measureMemberInput(ctx, agent, changed, [])
    expect(actual).toBe(expected.totalTokens)
    expect(actual).toBeLessThan(anchored.totalTokens)
  })

  it('keeps the signed reduction after a surface replacement', () => {
    const { ctx, meter } = harness()
    const { session, header, agent, proposed, anchored } = fixture(meter, 250_000)
    const replaced = session.surface.nodes[1]!
    session.append('user/message', createUserMessage({
      content: [{ type: 'text', text: 'short replacement' }], source: { kind: 'user' },
    }), { surfaceOp: { op: 'replace', startSeq: replaced, endSeq: replaced }, sourceEventSeqs: [replaced] })
    // A compaction replaces the surface with something smaller: the count must
    // fall with it instead of pinning the pre-replacement size.
    const expected = meter.measure(session, header)
    expect(expected.baseline.kind).toBe('usage')
    expect(expected.surfaceDeltaTokens).toBeLessThan(0)
    const actual = measureMemberInput(ctx, agent, proposed, [])
    expect(actual).toBe(expected.totalTokens)
    expect(actual).toBeLessThan(anchored.totalTokens)
  })

  it('counts an equal-length instruction change on the first attempt only', async () => {
    const { ctx, meter } = harness()
    await ctx.plugin(SystemPrompt, { includeHarnessIdentity: false })
    const session = testSession(SessionId('member-budget-system-edit'))
    const agent = { session } as never
    const config = { provider: 'test', model: 'test' }
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    let text = 'Mode A'
    ctx.systemPrompt.section({ name: 'mode', order: 1, text: () => text, replacement: 'Use this mode from now on.' })
    const first = await ctx.systemPrompt.assemble({ session })
    for (const { message, intent } of first.systemUpdates(false)) {
      session.append('system/message', { turn: 1, step: 1, message }, intent)
    }
    const same = await ctx.systemPrompt.assemble({ session })
    const baseline = measureMemberInput(ctx, agent, config, [], same)
    text = 'Mode B'
    const edited = await ctx.systemPrompt.assemble({ session })
    const [update] = edited.systemUpdates(false)
    expect(update?.intent.surfaceOp).toBe('append')
    expect(measureMemberInput(ctx, agent, config, [], edited)).toBe(baseline + meter.estimateMessage(update!.message))
    expect(measureMemberInput(ctx, agent, config, [], edited, edited.tools, true)).toBe(baseline)
  })

  it('counts new system text without writing to the Session log', () => {
    const { ctx, meter } = harness()
    const { session, agent, proposed, anchored } = fixture(meter)
    const text = 'abcd'.repeat(1_000)
    const presentation = { ...assembly, systemUpdates: () => [{ message: createSystemMessage(text), intent: { surfaceOp: 'append' as const } }] }
    const revision = session.seq
    const actual = measureMemberInput(ctx, agent, proposed, [], presentation, [])
    expect(actual).toBe(anchored.totalTokens + meter.estimateMessage(createSystemMessage(text)))
    // Pricing a request is a read: the assembled prompt is measured, not logged.
    expect(session.seq).toBe(revision)
  })

  it('prices a first request from the heuristic when no count exists', () => {
    const { ctx, meter } = harness()
    const session = testSession(SessionId(`member-budget-${++serial}`))
    session.append('system/message', { turn: 1, step: 1, message: createSystemMessage('') }, { surfaceOp: 'append' })
    session.append('user/message', createUserMessage({
      content: [{ type: 'text', text: 'abcd'.repeat(1_000) }], source: { kind: 'user' },
    }), { surfaceOp: 'append' })
    const proposed: LlmCallConfig = { provider: 'review-no-provider', model: 'review-no-model', maxTokens: 128_000 }
    const measured = measureMemberInput(ctx, { session } as never, proposed, [])
    expect(measured).toBe(meter.measure(session, { config: proposed }).totalTokens)
  })
})

/** One Session whose last usage-bearing request carried 160 large tools (~130K tokens) plus ~110K body. */
function largeToolsFixture(meter: TokenMeter, inputTokens = 250_000) {
  const session = testSession(SessionId(`member-budget-tools-${++serial}`))
  const tools160 = Array.from({ length: 160 }, (_, index) => ({
    name: `mcp__demo__tool_${String(index).padStart(3, '0')}`,
    description: 'x'.repeat(3_150),
    parameters: { type: 'object', properties: {} },
  }))
  const tools2 = tools160.slice(0, 2)
  const header = canonicalHeader({
    config: { provider: 'review-no-provider', model: 'review-no-model', maxTokens: 50_000 },
    tools: tools160,
  })
  session.append('system/message', { turn: 1, step: 1, message: createSystemMessage('Synthetic') }, { surfaceOp: 'append' })
  session.append('user/message', createUserMessage({
    content: [{ type: 'text', text: 'abcd'.repeat(110_000) }], source: { kind: 'user' },
  }), { surfaceOp: 'append' })
  session.append('step/start', { turn: 1, step: 1 })
  session.append('request/header', { header, reason: 'initial' })
  const usage = { inputTokens, outputTokens: 4 }
  const accumulator = new AssistantStreamAccumulator()
  const chunks: StreamChunk[] = [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text: 'done' },
    { type: 'block-end', index: 0, block: { type: 'text', text: 'done' } },
    { type: 'usage', usage },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
  for (const [index, chunk] of chunks.entries()) accumulator.push({ time: index, chunk })
  session.append('assistant/message', {
    turn: 1, step: 1, stream: [...accumulator.snapshot()], usage,
    message: createAssistantMessage({ content: [{ type: 'text', text: 'done' }], source: header.config }),
  }, { surfaceOp: 'append' })
  session.append('step/end', { turn: 1, step: 1 })
  const pending = createUserMessage({ content: [{ type: 'text', text: 'abcd'.repeat(10_000) }], source: { kind: 'user' } })
  const proposed: LlmCallConfig = { ...header.config, maxTokens: 64_000 }
  return { session, header, tools160, tools2, pending, proposed, agent: { session } as never }
}

describe('Tool-narrowing budget projection across routes', () => {
  it('maps resolved model info to projection modes without guessing on missing metadata', () => {
    expect(toolProjectionModeFor(undefined)).toBe('unknown')
    expect(toolProjectionModeFor({ provider: 'p', model: 'm' } as never)).toBe('replace')
    expect(toolProjectionModeFor({ provider: 'p', model: 'm', toolUpdate: 'addition-only' } as never)).toBe('addition-only')
    expect(toolProjectionModeFor({ provider: 'p', model: 'm', toolUpdate: 'in-history' } as never)).toBe('in-history')
  })

  it.each(['replace', 'addition-only'] as const)(
    'credits provable tool shrinkage on %s routes while preserving provider bias and full-estimate floor',
    (toolUpdate) => {
      const { ctx, meter } = harness()
      const { session, header, tools160, tools2, pending, proposed, agent } = largeToolsFixture(meter, 250_000)
      const full = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools160, false, { toolUpdate })
      const narrowed2 = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, { toolUpdate })
      const narrowed0 = inspectMemberInput(ctx, agent, proposed, [pending], assembly, [], false, { toolUpdate })

      expect(full.basis).toBe('usage')
      expect(full.reclaimedToolShrinkage).toBe(false)
      expect(full.inputTokens).toBeGreaterThanOrEqual(256_000)

      expect(narrowed2.basis).toBe('usage')
      expect(narrowed2.reclaimedToolShrinkage).toBe(true)
      expect(narrowed2.inputTokens).toBeLessThan(256_000)
      expect(narrowed2.inputTokens).toBeGreaterThanOrEqual(narrowed2.fullEstimatedTokens)
      // Preserves positive provider tokenization bias above the raw heuristic estimate.
      expect(narrowed2.inputTokens).toBeGreaterThan(narrowed2.fullEstimatedTokens)

      expect(narrowed0.basis).toBe('usage')
      expect(narrowed0.reclaimedToolShrinkage).toBe(true)
      expect(narrowed0.inputTokens).toBeLessThan(narrowed2.inputTokens)
      expect(narrowed0.inputTokens).toBeGreaterThanOrEqual(narrowed0.fullEstimatedTokens)
      expect(narrowed0.oldHeaderToolsTokens).toBe(full.anchorToolsTokens)
      expect(meter.measure(session, header).baseline.kind).toBe('usage')
    },
  )

  it.each(['in-history', 'unknown'] as const)(
    'refuses to credit tool shrinkage on %s routes',
    (toolUpdate) => {
      const { ctx, meter } = harness()
      const { tools160, tools2, pending, proposed, agent } = largeToolsFixture(meter, 250_000)
      const full = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools160, false, { toolUpdate })
      const narrowed2 = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, { toolUpdate })
      const narrowed0 = inspectMemberInput(ctx, agent, proposed, [pending], assembly, [], false, { toolUpdate })

      expect(narrowed2.reclaimedToolShrinkage).toBe(false)
      expect(narrowed0.reclaimedToolShrinkage).toBe(false)
      expect(narrowed2.inputTokens).toBe(full.inputTokens)
      expect(narrowed0.inputTokens).toBe(full.inputTokens)
      if (toolUpdate === 'in-history') {
        expect(narrowed2.projectedWireToolsTokens).toBe(full.anchorToolsTokens)
        expect(narrowed0.projectedWireToolsTokens).toBe(full.anchorToolsTokens)
      }
    },
  )

  it('prices retained in-history definitions even when starting from an estimate or model switch', () => {
    const { ctx, meter } = harness()
    const { tools160, tools2, pending, proposed, agent } = largeToolsFixture(meter, 10_000)
    // Prior usage (10,000) is lower than the heuristic anchor, so TokenMeter uses `estimated`.
    const replaceEst = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, { toolUpdate: 'replace' })
    const inHistoryEst = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, { toolUpdate: 'in-history' })
    const inHistoryAfterReset = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, { toolUpdate: 'in-history', startsSeries: true })

    expect(replaceEst.basis).toBe('estimated')
    expect(inHistoryEst.basis).toBe('estimated')
    const unknownEst = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, { toolUpdate: 'unknown' })
    expect(unknownEst.inputTokens).toBeGreaterThanOrEqual(inHistoryEst.inputTokens)
    expect(inHistoryEst.projectedWireToolsTokens).toBe(inHistoryEst.oldHeaderToolsTokens)
    expect(inHistoryEst.inputTokens).toBeGreaterThan(replaceEst.inputTokens + 100_000)
    // After a surface replacement starts a new request series, in-history drops the old tools.
    expect(inHistoryAfterReset.inputTokens).toBe(replaceEst.inputTokens)

    // Model switch to another model with in-history still retains the current series' 160 tools.
    const switched: LlmCallConfig = { ...proposed, model: 'other-in-history-model' }
    const switchInHistory = inspectMemberInput(ctx, agent, switched, [pending], assembly, tools2, false, { toolUpdate: 'in-history' })
    const switchReplace = inspectMemberInput(ctx, agent, switched, [pending], assembly, tools2, false, { toolUpdate: 'replace' })
    expect(switchInHistory.basis).toBe('estimated')
    expect(switchInHistory.projectedWireToolsTokens).toBe(switchInHistory.oldHeaderToolsTokens)
    expect(switchInHistory.inputTokens).toBeGreaterThan(switchReplace.inputTokens + 100_000)
    expect(tools160.length).toBe(160)
  })

  it('credits in-history tool shrinkage after a series reset under provider usage, and fails closed for unknown toolUpdate values', () => {
    const { ctx, meter } = harness()
    const { tools2, pending, proposed, agent } = largeToolsFixture(meter, 250_000)
    const beforeReset = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, {
      toolUpdate: 'in-history',
      startsSeries: false,
    })
    const afterReset = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, {
      toolUpdate: 'in-history',
      startsSeries: true,
    })
    const unknownReset = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, {
      toolUpdate: 'unknown',
      startsSeries: true,
    })
    expect(beforeReset.basis).toBe('usage')
    expect(beforeReset.reclaimedToolShrinkage).toBe(false)
    expect(beforeReset.inputTokens).toBeGreaterThanOrEqual(256_000)
    expect(afterReset.basis).toBe('usage')
    expect(afterReset.reclaimedToolShrinkage).toBe(true)
    expect(afterReset.inputTokens).toBeLessThan(256_000)
    expect(unknownReset.reclaimedToolShrinkage).toBe(false)
    expect(unknownReset.inputTokens).toBeGreaterThanOrEqual(256_000)

    expect(toolProjectionModeFor(undefined)).toBe('unknown')
    expect(toolProjectionModeFor({ provider: 'p', model: 'm' } as never)).toBe('replace')
    expect(toolProjectionModeFor({ provider: 'p', model: 'm', toolUpdate: 'addition-only' } as never)).toBe('addition-only')
    expect(toolProjectionModeFor({ provider: 'p', model: 'm', toolUpdate: 'in-history' } as never)).toBe('in-history')
    expect(toolProjectionModeFor({ provider: 'p', model: 'm', toolUpdate: 'future-mode' } as never)).toBe('unknown')
  })

  it('keeps the usage anchor across a failed header with no usage and still credits provable shrinkage', () => {
    const { ctx, meter } = harness()
    const { session, header, tools2, pending, proposed, agent } = largeToolsFixture(meter, 250_000)
    // A failed request logged a narrowed header with no usage-bearing assistant reply.
    session.append('step/start', { turn: 2, step: 1 })
    session.append('request/header', {
      header: canonicalHeader({ ...header, config: { ...header.config, maxTokens: 40_000 }, tools: tools2 }),
      reason: 'change',
    })
    session.append('step/end', { turn: 2, step: 1 })

    const replace = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, { toolUpdate: 'replace' })
    const unknown = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools2, false, { toolUpdate: 'unknown' })
    expect(replace.basis).toBe('usage')
    expect(replace.reclaimedToolShrinkage).toBe(true)
    expect(replace.oldHeaderToolsTokens).toBe(replace.stepToolsTokens)
    expect(replace.anchorToolsTokens).toBeGreaterThan(replace.stepToolsTokens + 100_000)
    expect(replace.inputTokens).toBeLessThan(256_000)
    expect(unknown.reclaimedToolShrinkage).toBe(false)
    expect(unknown.inputTokens).toBeGreaterThanOrEqual(256_000)
  })

  it('charges same-name schema growth on every route and only credits schema shrinkage when reclaimed', () => {
    const { ctx, meter } = harness()
    const { tools160, pending, proposed, agent } = largeToolsFixture(meter, 250_000)
    const grown = [
      { ...tools160[0]!, description: 'y'.repeat(40_000) },
      ...tools160.slice(1),
    ]
    const shrunk = [
      { ...tools160[0]!, description: 'short' },
      ...tools160.slice(1, 2),
    ]

    for (const toolUpdate of ['replace', 'addition-only', 'in-history', 'unknown'] as const) {
      const base = inspectMemberInput(ctx, agent, proposed, [pending], assembly, tools160, false, { toolUpdate })
      const withGrowth = inspectMemberInput(ctx, agent, proposed, [pending], assembly, grown, false, { toolUpdate })
      expect(withGrowth.inputTokens).toBeGreaterThan(base.inputTokens)

      const withShrink = inspectMemberInput(ctx, agent, proposed, [pending], assembly, shrunk, false, { toolUpdate })
      if (toolUpdate === 'replace' || toolUpdate === 'addition-only') {
        expect(withShrink.reclaimedToolShrinkage).toBe(true)
        expect(withShrink.inputTokens).toBeLessThan(base.inputTokens)
      } else {
        expect(withShrink.reclaimedToolShrinkage).toBe(false)
        expect(withShrink.inputTokens).toBe(base.inputTokens)
      }
    }
  })
})
