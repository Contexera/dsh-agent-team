import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { CONTEXT_WINDOW_EXCEEDED_CODE, LlmError, type LlmCallConfig, type LlmFailure, type LlmResolvedModelInfo, type Message, type ToolSchema, type UserMessage } from '@deepseek-ai/dsh-llm'
import { SessionSeq, type EpochHeader } from '@deepseek-ai/dsh-session'
import { estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'
import type { CompactionEngine } from '@deepseek-ai/dsh-compaction'
import type ToolResultPruner from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import type { AssembleContext, PromptAssembly, PromptPresentation } from '@deepseek-ai/dsh-system-prompt'
import MemberCompactionEngine, { type MemberStepRoute, type MemberSummaryPreflight } from './member-compaction-engine.ts'
import type { MemberMcpActiveSnapshot } from './member-mcp-loader.ts'

export interface MemberCompactionConfig {
  readonly enabled: boolean
  readonly tokens: number
}

/** Resolved route tool-update capability for budget projection. `'unknown'` keeps conservative accounting. */
export type MemberToolProjectionMode = 'replace' | 'addition-only' | 'in-history' | 'unknown'

/** Optional route projection context for `measureMemberInput` and `inspectMemberInput`. */
export interface MeasureMemberInputOptions {
  /** Resolved route tool projection mode. Omitting it defaults to `'unknown'` (no shrinkage credit). */
  readonly toolUpdate?: MemberToolProjectionMode
  /** Whether the upcoming request starts a fresh tool-history series (for example after a surface replacement). */
  readonly startsSeries?: boolean
}

/** Breakdown of one Member preflight input measurement, separating confirmed facts from estimates. */
export interface MemberInputMeasurement {
  /** Final conservative input token count compared against the compaction threshold. */
  readonly inputTokens: number
  /** Whether the base count came from provider usage, heuristic estimation, or an empty session. */
  readonly basis: 'usage' | 'estimated' | 'none'
  /** Route tool projection mode verified from model metadata, or `'unknown'`. */
  readonly toolProjection: MemberToolProjectionMode
  /** True only when tool shrinkage relative to the usage anchor is provably reclaimed on the wire. */
  readonly reclaimedToolShrinkage: boolean
  /** Estimated tokens of the usage-anchored request header's tools, when comparable usage exists. */
  readonly anchorToolsTokens: number | undefined
  /** Estimated tokens of the latest logged `session.requestHeader()` tools (replayed by DSH summaries). */
  readonly oldHeaderToolsTokens: number
  /** Estimated tokens of the current step's declared tools. */
  readonly stepToolsTokens: number
  /** Estimated tokens of the wire tools after route projection (including retained `in-history` definitions). */
  readonly projectedWireToolsTokens: number
  /** Estimated tokens of the current session surface (conversation history + system head). */
  readonly surfaceTokens: number
  /** Estimated tokens of pending unadmitted messages for this step. */
  readonly pendingTokens: number
  /** Estimated positive token growth from unlogged system-prompt updates on this attempt. */
  readonly systemUpdateTokens: number
  /** Full heuristic estimate of current surface + projected wire tools + pending + system updates. */
  readonly fullEstimatedTokens: number
  /** Provider-usage-anchored estimate before taking the max with `fullEstimatedTokens`, when `basis === 'usage'`. */
  readonly anchoredTokens: number | undefined
}

/** Structured budget-blocked diagnostic surfaced to both Host logs and Manager/Web status. */
export interface MemberBudgetDiagnostic {
  readonly kind: 'old-header-blocks-summary' | 'post-compaction-over-budget'
  readonly detail: string
  readonly source: string
  readonly threshold: number
  readonly measurement: MemberInputMeasurement
  readonly summaryPreflight?: MemberSummaryPreflight
}

/** Tagged error thrown when Member preflight/post-compaction budget blocks a turn after publishing `failures.compaction`. */
const MEMBER_BUDGET_BLOCKED_MARK = Symbol.for('agent-team.member-budget-blocked')

class MemberBudgetBlockedError extends Error {
  readonly [MEMBER_BUDGET_BLOCKED_MARK] = true
  constructor(message: string) {
    super(message)
    this.name = 'MemberBudgetBlockedError'
  }
}

/** Whether `error` was thrown by Member compaction budget preflight/post-compaction block. */
export function isMemberBudgetBlockedError(error: unknown): boolean {
  return error instanceof Error && Reflect.get(error, MEMBER_BUDGET_BLOCKED_MARK) === true
}

/** Map resolved model metadata to its tool-update projection mode; missing or unrecognized metadata stays `'unknown'`. */
export function toolProjectionModeFor(info: LlmResolvedModelInfo | undefined): MemberToolProjectionMode {
  if (info === undefined) return 'unknown'
  if (info.toolUpdate === undefined) return 'replace'
  if (info.toolUpdate === 'in-history') return 'in-history'
  if (info.toolUpdate === 'addition-only') return 'addition-only'
  return 'unknown'
}

export const MEMBER_COMPACT_TOKENS = 256_000
/** Consecutive provider-overflow refusals while the route's summaries are paused that the Host escalates to the operator. */
export const MEMBER_UNREACHABLE_OVERFLOW_LIMIT = 3
const MEMBER_WINDOW_RATIO = 0.8
const MEMBER_CONTEXT_RESERVE = 16_384
const MEMBER_OUTPUT_RESERVE = 4_096
export const MEMBER_SUMMARY_TOKENS = 32_768
/** Conservative price of the instruction the shipped summarizer appends after the replayed region. */
export const MEMBER_SUMMARY_INSTRUCTION_TOKENS = 2_048

export const DEFAULT_MEMBER_COMPACTION: MemberCompactionConfig = Object.freeze({
  enabled: true,
  tokens: MEMBER_COMPACT_TOKENS,
})

export function memberCompactionThreshold(tokens: number, contextWindow: number | undefined): number | undefined {
  if (contextWindow === undefined) return tokens
  if (contextWindow < MEMBER_CONTEXT_RESERVE + MEMBER_OUTPUT_RESERVE) return undefined
  return Math.floor(Math.min(tokens, contextWindow * MEMBER_WINDOW_RATIO, contextWindow - MEMBER_CONTEXT_RESERVE))
}

/**
 * The header the newest provider count belongs to: the `request/header` in force
 * when the last usage-bearing `assistant/message` settled. A failed, aborted, or
 * still-streaming attempt logs a header and no usage, so the latest header is
 * not necessarily that one.
 */
function anchorHeaderOf(session: Agent['session']): EpochHeader | undefined {
  let settled = false
  for (let seq = Number(session.seq) - 1; seq >= 0; seq -= 1) {
    const event = session.eventAt(SessionSeq(seq))
    if (event === undefined) continue
    if (!settled) {
      if (event.type === 'assistant/message' && event.data.usage !== undefined) settled = true
      continue
    }
    if (event.type === 'request/header') return event.data.header
  }
  return undefined
}

/** Latest logged `request/header`, falling back to a reverse log scan when state projections are unmounted. */
function latestLoggedHeaderOf(session: Agent['session']): EpochHeader | undefined {
  const projected = session.requestHeader()
  if (projected !== undefined) return projected
  for (let seq = Number(session.seq) - 1; seq >= 0; seq -= 1) {
    const event = session.eventAt(SessionSeq(seq))
    if (event?.type === 'request/header') return event.data.header
  }
  return undefined
}

/**
 * Resolve the tool definitions DSH `projectToolUpdates` will send on the wire
 * for this step. On `in-history` routes without a series reset or schema
 * redeclaration, historical definitions from `session.toolHistory()` remain on
 * the wire even after tools are removed from the active header.
 */
function projectedToolsForStep(
  session: Agent['session'],
  stepTools: readonly ToolSchema[] | undefined,
  toolProjection: MemberToolProjectionMode,
  startsSeries: boolean,
): readonly ToolSchema[] | undefined {
  if (stepTools === undefined) return undefined
  // Without route metadata even an estimate-only session may retain history.
  if (toolProjection === 'replace' || toolProjection === 'addition-only' || startsSeries) return stepTools
  let history: ReturnType<Agent['session']['toolHistory']> | undefined
  if (typeof session.toolHistory === 'function') {
    try {
      history = session.toolHistory()
    } catch {
      history = undefined
    }
  }
  const retained = new Map<string, ToolSchema>()
  if (history !== undefined && (history.tools.length > 0 || history.updates.length > 0)) {
    for (const tool of history.tools) retained.set(tool.name, tool)
    for (const update of history.updates) {
      for (const tool of update.additions) retained.set(tool.name, tool)
    }
  } else {
    const logged = latestLoggedHeaderOf(session)
    for (const tool of logged?.tools ?? []) retained.set(tool.name, tool)
  }
  if (retained.size === 0) return stepTools

  // Mirrors `tool-history.ts`: a same-name schema change resets the series.
  for (const tool of stepTools) {
    const prior = retained.get(tool.name)
    if (prior !== undefined && JSON.stringify(prior) !== JSON.stringify(tool)) {
      return stepTools
    }
  }
  const combined: ToolSchema[] = [...retained.values()]
  for (const tool of stepTools) {
    if (!retained.has(tool.name)) combined.push(tool)
  }
  return combined
}

/**
 * Measure one Member's next-step input with a structured breakdown of confirmed
 * facts versus heuristic estimates.
 *
 * Tool shrinkage below a provider usage anchor is credited ONLY when the route's
 * resolved `toolUpdate` mode provably reclaims removed definitions (`replace` or
 * `addition-only`), and the result is never lower than the full heuristic
 * estimate of the current visible surface, projected wire tools, pending
 * messages, and unlogged system updates.
 */
export function inspectMemberInput(
  ctx: Context,
  agent: Agent,
  config: LlmCallConfig,
  pending: readonly Message[],
  assembly?: PromptAssembly,
  stepTools: readonly ToolSchema[] | undefined = assembly?.tools,
  retry = false,
  options?: MeasureMemberInputOptions,
): MemberInputMeasurement {
  const meter = ctx.get('tokenMeter')
  if (meter === undefined) throw new Error('agent-team: token meter unavailable')
  const toolProjection: MemberToolProjectionMode = options?.toolUpdate ?? 'unknown'
  const startsSeries = options?.startsSeries === true
  const header = latestLoggedHeaderOf(agent.session)
  const declaredTools = assembly !== undefined && stepTools !== undefined ? stepTools : undefined
  const wireTools = projectedToolsForStep(agent.session, declaredTools, toolProjection, startsSeries)

  const oldHeaderToolsTokens = estimateToolsTokens(header)
  const stepToolsTokens = declaredTools !== undefined ? estimateToolsTokens({ config, tools: [...declaredTools] }) : oldHeaderToolsTokens
  const projectedWireToolsTokens = wireTools !== undefined ? estimateToolsTokens({ config, tools: [...wireTools] }) : oldHeaderToolsTokens

  // The header names the previous request's tools; a captured step replaces them with the wire tools the next request will actually send.
  const projectedStepHeader: EpochHeader = {
    ...header,
    config,
    ...(wireTools !== undefined ? { tools: [...wireTools] } : {}),
  }

  const estimatedMeasurement = meter.measure(agent.session, projectedStepHeader)
  const pendingTokens = pending.reduce((sum, message) => sum + meter.estimateMessage(message), 0)
  let systemUpdateTokens = 0
  if (assembly !== undefined) {
    for (const { message, intent } of assembly.systemUpdates(retry)) {
      const op = intent.surfaceOp
      const original = typeof op === 'object' && op.op === 'replace' ? agent.session.eventAt(op.startSeq) : undefined
      const previous = original?.type === 'system/message' ? meter.estimateMessage(original.data.message) : 0
      systemUpdateTokens += Math.max(0, meter.estimateMessage(message) - previous)
    }
  }
  const fullEstimatedTokens = estimatedMeasurement.totalTokens + pendingTokens + systemUpdateTokens

  // Clamp changes spoil a header match, so price the settled request under its original header.
  const anchor = anchorHeaderOf(agent.session)
  const comparable = anchor !== undefined
    && anchor.config.provider === config.provider && anchor.config.model === config.model
  const anchored = comparable ? meter.measure(agent.session, anchor) : undefined

  if (anchored !== undefined && anchored.baseline?.kind === 'usage') {
    const anchorToolsTokens = estimateToolsTokens(anchor)
    const toolDelta = projectedWireToolsTokens - anchorToolsTokens
    // Only confirmed `replace` (ordinary), `addition-only`, or an `in-history`
    // route whose surface generation just reset the series (`startsSeries`)
    // provably reclaims removed tool definitions on the wire.
    const canCreditShrinkage = declaredTools !== undefined
      && (toolProjection === 'replace'
        || toolProjection === 'addition-only'
        || (toolProjection === 'in-history' && startsSeries))
    const reclaimedToolShrinkage = canCreditShrinkage && toolDelta < 0
    const effectiveDelta = canCreditShrinkage ? toolDelta : Math.max(0, toolDelta)
    const anchoredTokens = Math.max(0, anchored.totalTokens + effectiveDelta) + pendingTokens + systemUpdateTokens
    const inputTokens = Math.max(fullEstimatedTokens, anchoredTokens)
    return {
      inputTokens,
      basis: 'usage',
      toolProjection,
      reclaimedToolShrinkage,
      anchorToolsTokens,
      oldHeaderToolsTokens,
      stepToolsTokens,
      projectedWireToolsTokens,
      surfaceTokens: estimatedMeasurement.surfaceTokens,
      pendingTokens,
      systemUpdateTokens,
      fullEstimatedTokens,
      anchoredTokens,
    }
  }

  return {
    inputTokens: fullEstimatedTokens,
    basis: estimatedMeasurement.baseline?.kind ?? 'estimated',
    toolProjection,
    reclaimedToolShrinkage: false,
    anchorToolsTokens: undefined,
    oldHeaderToolsTokens,
    stepToolsTokens,
    projectedWireToolsTokens,
    surfaceTokens: estimatedMeasurement.surfaceTokens,
    pendingTokens,
    systemUpdateTokens,
    fullEstimatedTokens,
    anchoredTokens: undefined,
  }
}

export function measureMemberInput(
  ctx: Context,
  agent: Agent,
  config: LlmCallConfig,
  pending: readonly Message[],
  assembly?: PromptAssembly,
  stepTools: readonly ToolSchema[] | undefined = assembly?.tools,
  retry = false,
  options?: MeasureMemberInputOptions,
): number {
  return inspectMemberInput(ctx, agent, config, pending, assembly, stepTools, retry, options).inputTokens
}

function largestToolOf(config: LlmCallConfig, tools: readonly ToolSchema[] | undefined): { readonly name: string; readonly estimatedTokens: number } | undefined {
  if (tools === undefined || tools.length === 0) return undefined
  let best: { readonly name: string; readonly estimatedTokens: number } | undefined
  for (const tool of tools) {
    const tokens = estimateToolsTokens({ config, tools: [tool] })
    if (best === undefined || tokens > best.estimatedTokens) {
      best = { name: tool.name, estimatedTokens: tokens }
    }
  }
  return best
}

function formatBudgetDiagnostic({
  kind,
  request,
  threshold,
  measurement,
  stepTools,
  summaryPreflight,
  mcpSnapshot,
}: {
  readonly kind: MemberBudgetDiagnostic['kind']
  readonly request: LlmCallConfig
  readonly threshold: number
  readonly measurement: MemberInputMeasurement
  readonly stepTools: readonly ToolSchema[] | undefined
  readonly summaryPreflight?: MemberSummaryPreflight
  readonly mcpSnapshot: MemberMcpActiveSnapshot | undefined
}): MemberBudgetDiagnostic {
  const confirmed: string[] = []
  const estimates: string[] = []
  const narrowSources: string[] = []

  if (kind === 'old-header-blocks-summary' && summaryPreflight !== undefined) {
    const target = summaryPreflight.targetRoute
      ? `${summaryPreflight.targetRoute.provider}/${summaryPreflight.targetRoute.model}`
      : `${request.provider}/${request.model}`
    confirmed.push(
      `next request (${measurement.inputTokens} tokens, basis=${measurement.basis}, route projection=${measurement.toolProjection}) meets threshold ${threshold}`,
    )
    confirmed.push(
      `DSH compaction summary replays the previous logged request header (est. ${summaryPreflight.oldHeaderToolsTokens} tool tokens; fixed summary prefix est. ${summaryPreflight.fixedSummaryInputTokens} tokens), which exceeds ${target}'s summary input budget (${summaryPreflight.summaryInputBudgetTokens ?? 'unknown'} tokens)`,
    )
  } else {
    confirmed.push(
      `input still exceeds Member budget after compaction (${measurement.inputTokens} >= ${threshold}, basis=${measurement.basis}, route projection=${measurement.toolProjection})`,
    )
    if (measurement.toolProjection === 'in-history' && measurement.projectedWireToolsTokens > measurement.stepToolsTokens) {
      confirmed.push(
        `route toolUpdate=in-history retains historical tool definitions on the wire (projected est. ${measurement.projectedWireToolsTokens} vs current declared est. ${measurement.stepToolsTokens})`,
      )
    } else if (
      measurement.toolProjection === 'unknown'
      && measurement.basis === 'usage'
      && measurement.anchorToolsTokens !== undefined
      && measurement.stepToolsTokens < measurement.anchorToolsTokens
    ) {
      confirmed.push(
        `route toolUpdate metadata is unavailable (unknown), so prior anchored tools (est. ${measurement.anchorToolsTokens}) are conservatively not discounted`,
      )
    }
  }

  estimates.push(
    `body/surface ~${measurement.surfaceTokens}`,
    `pending ~${measurement.pendingTokens}`,
    `declared tools ~${measurement.stepToolsTokens}`,
  )
  if (measurement.projectedWireToolsTokens !== measurement.stepToolsTokens) {
    estimates.push(`projected wire tools ~${measurement.projectedWireToolsTokens}`)
  }
  if (measurement.oldHeaderToolsTokens !== measurement.stepToolsTokens) {
    estimates.push(`previous header tools ~${measurement.oldHeaderToolsTokens}`)
  }
  if (measurement.systemUpdateTokens > 0) {
    estimates.push(`system updates ~${measurement.systemUpdateTokens}`)
  }

  const largest = largestToolOf(request, stepTools)
  if (largest !== undefined && (largest.estimatedTokens >= 4_096 || (measurement.stepToolsTokens > 0 && largest.estimatedTokens * 4 >= measurement.stepToolsTokens))) {
    estimates.push(`largest single tool ${largest.name} ~${largest.estimatedTokens}`)
    narrowSources.push(`tool ${largest.name} (~${largest.estimatedTokens} est. tokens)`)
  }
  if (mcpSnapshot !== undefined && mcpSnapshot.activeCount > 0) {
    estimates.push(`active on-demand MCP tools: ${mcpSnapshot.activeCount} (~${mcpSnapshot.estimatedDefinitionTokens})`)
    narrowSources.push(`${mcpSnapshot.activeCount} active MCP tools (~${mcpSnapshot.estimatedDefinitionTokens} est. tokens)`)
  }
  if (measurement.pendingTokens >= Math.max(4_096, Math.floor(threshold / 4))) {
    narrowSources.push(`pending input (~${measurement.pendingTokens} est. tokens)`)
  }
  if (measurement.surfaceTokens >= Math.floor(threshold / 2)) {
    narrowSources.push(`conversation history (~${measurement.surfaceTokens} est. tokens)`)
  }

  const narrowHint = narrowSources.length > 0
    ? `Narrowable sources: ${narrowSources.join(', ')}. `
    : ''
  const manualOptions = kind === 'old-header-blocks-summary'
    ? 'Manual recovery options: shorten the input or narrow extra tools so the next request fits without summarization, switch to a larger-window model or summary target, or run a manual generation swap (recycleMember) / Member recovery.'
    : 'Manual recovery options: shorten the input, narrow extra/MCP tools, increase memberCompaction.tokens within the model window, switch to a larger-window or non-in-history model route, or run a manual generation swap (recycleMember) / Member recovery.'

  const detail = `Confirmed: ${confirmed.join('; ')}. Estimates (tokens): ${estimates.join(', ')}. ${narrowHint}${manualOptions}`
  const source = kind === 'old-header-blocks-summary'
    ? `compaction preflight: old header blocks summary (${request.provider}/${request.model})`
    : `compaction budget: ${measurement.inputTokens} >= ${threshold} (${request.provider}/${request.model})`

  return {
    kind,
    detail,
    source,
    threshold,
    measurement,
    ...(summaryPreflight === undefined ? {} : { summaryPreflight }),
  }
}

/** How the Host learns an unreachable-compaction or budget-blocked episode opened or closed; `clear` is idempotent. */
export interface MemberUnreachableCompaction {
  readonly escalate: (failure: LlmFailure) => void
  readonly clear: () => void
  readonly reportBudgetBlocked?: (diagnostic: MemberBudgetDiagnostic) => void
  readonly mcpActiveSnapshot?: () => MemberMcpActiveSnapshot | undefined
}

async function requestModelInfo(ctx: Context, request: LlmCallConfig, signal: AbortSignal): Promise<LlmResolvedModelInfo | undefined> {
  const llm = ctx.get('llm')
  if (llm === undefined) throw new Error('agent-team: LLM runtime unavailable')
  try {
    return await llm.resolveModelInfo(request.provider, request.model, signal)
  } catch (error) {
    // Middleware can serve a virtual route that has no adapter in the directory.
    if (!(error instanceof LlmError) || error.code !== 'NO_ADAPTER') throw error
    return undefined
  }
}

function pruneMemberInput(
  ctx: Context,
  agent: Agent,
  inspect: () => MemberInputMeasurement,
  measured: MemberInputMeasurement,
): MemberInputMeasurement {
  const prune = (ctx.get('agentPresets')?.serviceFor(agent, 'toolResultPruner') as ToolResultPruner | undefined)
    ?? ctx.get('toolResultPruner')
  if (prune === undefined) return measured
  try {
    prune.pruneSession(agent.session)
    return inspect()
  } catch {
    // A failed best-effort prune still leaves the summary path available.
    return measured
  }
}

async function compactMemberInput({
  ctx, agent, request, signal, engineFor, threshold, inspect, measured, stepTools, mcpActiveSnapshot, onBudgetBlocked,
}: {
  readonly ctx: Context
  readonly agent: Agent
  readonly request: LlmCallConfig
  readonly signal: AbortSignal
  readonly engineFor: () => CompactionEngine | undefined
  readonly threshold: number
  readonly inspect: () => MemberInputMeasurement
  readonly measured: MemberInputMeasurement
  readonly stepTools: readonly ToolSchema[] | undefined
  readonly mcpActiveSnapshot: (() => MemberMcpActiveSnapshot | undefined) | undefined
  readonly onBudgetBlocked?: (diagnostic: MemberBudgetDiagnostic) => void
}): Promise<MemberInputMeasurement> {
  const engine = engineFor()
  if (engine === undefined) throw new Error('agent-team: Member reached its context budget without a compaction engine')
  const member = memberEngineFor(engineFor)
  if (member !== undefined && member.degraded(agent, request)) {
    ctx.logger.warn(`agent-team: ${request.provider}/${request.model} summarized nothing after a bounded attempt; passing this request through without a checkpoint (${measured.inputTokens} tokens) until its route or summary configuration changes`)
    return measured
  }

  let current = pruneMemberInput(ctx, agent, inspect, measured)
  if (!(current.inputTokens >= threshold)) return current

  // DSH's BasicCompactionEngine replays the latest logged `session.requestHeader()`
  // tools in its summary request. When that old header's fixed prefix alone
  // cannot fit any candidate summary route, fail fast with a clear diagnostic
  // instead of looping or opening a misleading route circuit.
  if (member !== undefined && typeof member.preflightSummaryFit === 'function') {
    const summaryPreflight = await member.preflightSummaryFit(agent, request, signal)
    signal.throwIfAborted()
    if (summaryPreflight.status === 'blocked-by-old-header') {
      const diagnostic = formatBudgetDiagnostic({
        kind: 'old-header-blocks-summary',
        request,
        threshold,
        measurement: current,
        stepTools,
        summaryPreflight,
        mcpSnapshot: mcpActiveSnapshot?.(),
      })
      onBudgetBlocked?.(diagnostic)
      throw new MemberBudgetBlockedError(`agent-team: ${diagnostic.detail}`)
    }
  }

  let summaryFailed = false
  try {
    await engine.compactIfNeeded(agent, 'context-overflow', signal)
  } catch (error) {
    signal.throwIfAborted()
    if (member === undefined || !member.takeSummaryFailure(agent)) throw error
    summaryFailed = true
    ctx.logger.warn(`agent-team: summarization failed for ${request.provider}/${request.model} (${error instanceof Error ? error.message : String(error)}); passing this request through without a checkpoint and stopping further attempts for this route`)
  }
  signal.throwIfAborted()
  current = inspect()
  if (!summaryFailed && current.inputTokens >= threshold) {
    const diagnostic = formatBudgetDiagnostic({
      kind: 'post-compaction-over-budget',
      request,
      threshold,
      measurement: current,
      stepTools,
      mcpSnapshot: mcpActiveSnapshot?.(),
    })
    onBudgetBlocked?.(diagnostic)
    throw new MemberBudgetBlockedError(`agent-team: ${diagnostic.detail}`)
  }
  return current
}

function memberEngineFor(engineFor: () => CompactionEngine | undefined): MemberCompactionEngine | undefined {
  // Structural, not instanceof: a preset isolate loads the engine module with
  // its own identity, so the shipped composition fails a class test while the
  // object is still the Member engine.
  const engine = engineFor() as MemberCompactionEngine | undefined
  return engine !== undefined && typeof engine.degraded === 'function' ? engine : undefined
}

export function installMemberCompaction(
  ctx: Context,
  agent: Agent,
  config: () => MemberCompactionConfig,
  engineFor: () => CompactionEngine | undefined,
  retiring: () => boolean,
  unreachableCompaction?: MemberUnreachableCompaction,
): void {
  let pending: readonly Message[] = []
  let claimed: readonly UserMessage[] = []
  let accepted: { context: AssembleContext; presentation: PromptPresentation } | undefined
  let assembly: PromptAssembly | undefined
  let retry = false
  let stepRoute: MemberStepRoute | undefined
  // `stepRoute` clears at every step end, so it cannot witness a route change:
  // the last route a step actually bound survives across steps for the compare.
  let lastBoundStepRoute: MemberStepRoute | undefined
  /** Mirrors `Agent.requestSurfaceGeneration` so `in-history` projection knows when a series reset will occur. */
  let baselineSurfaceGeneration = agent.session.surface.contentGeneration
  /** Provider overflows in a row while the route's summaries are paused, and whether the operator was already told. */
  const unreachable = { overflows: 0, reported: false }
  let budgetBlockedReported = false

  const bindStepRoute = (route: MemberStepRoute | undefined): void => {
    stepRoute = route
    memberEngineFor(engineFor)?.useStepRoute(agent, route)
    if (route === undefined) return
    // The step's route changing is the same moment the circuit forgets a paused
    // route: an escalation pinned to it no longer names this generation.
    if (lastBoundStepRoute !== undefined
      && (lastBoundStepRoute.provider !== route.provider || lastBoundStepRoute.model !== route.model)) {
      unreachable.overflows = 0
      unreachable.reported = false
      budgetBlockedReported = false
      unreachableCompaction?.clear()
    }
    lastBoundStepRoute = route
  }

  ctx.on('session/event', (session, event) => {
    if (session !== agent.session) return
    if (event.type === 'request/header') {
      baselineSurfaceGeneration = session.surface.contentGeneration
      return
    }
    if (event.type === 'step/end') {
      bindStepRoute(undefined)
      return
    }
    // A response that landed proves the route still fits; the unreachable-overflow
    // count tracks only the sequence since the last one, and a settled reply also
    // retires an open escalation or budget-blocked diagnostic so the Member does
    // not stay in error after recovery succeeds.
    if (event.type === 'assistant/message') {
      unreachable.overflows = 0
      if (unreachable.reported || budgetBlockedReported) unreachableCompaction?.clear()
      unreachable.reported = false
      budgetBlockedReported = false
    }
  })
  ctx.on('system-prompt/assemble', async (_assembly, context, next) => {
    if (context.toolStep?.agent !== agent) return next()
    // The pricing pass reuses this exact context. Dynamic sections and middleware
    // must describe the prompt accepted for the step, even if providers now differ.
    if (context === accepted?.context) return accepted.presentation
    const presentation = await next()
    accepted = { context, presentation }
    return presentation
  }, { prepend: true })
  ctx.on('agent/pre-step', async (payload, next) => {
    // The step's route is frozen before this waterfall; a hook may only adjust
    // controls, so the same route must reach every summary.
    bindStepRoute({ step: payload.step, provider: payload.modelSelection.provider, model: payload.modelSelection.model })
    let decision
    try {
      decision = await next()
    } catch (error) {
      bindStepRoute(undefined)
      throw error
    }
    if (decision.kind !== 'enter') bindStepRoute(undefined)
    assembly = undefined
    retry = false
    pending = decision.kind === 'enter' ? decision.messages : []
    claimed = decision.kind === 'enter' ? payload.messages : []
    return decision
  }, { prepend: true })

  const prepareBudget = async (proposed: LlmCallConfig, offered: readonly Message[], signal: AbortSignal): Promise<LlmCallConfig> => {
    signal.throwIfAborted()
    if (retiring()) throw new Error('agent-team: cannot prepare a request for a retiring Member')
    const request = { ...proposed }
    const step = stepRoute
    // One frozen selection: a hook rewriting the request makes the target a guess.
    if (step !== undefined && (step.provider !== request.provider || step.model !== request.model)) {
      throw new Error(`agent-team: the step's fixed route ${step.provider}/${step.model} disagrees with this request's ${request.provider}/${request.model}; refusing to summarize before the route contract is restored`)
    }
    const settings = config()
    if (!settings.enabled) return request
    const info = await requestModelInfo(ctx, request, signal)
    signal.throwIfAborted()
    const window = info?.context?.contextWindow
    const threshold = memberCompactionThreshold(settings.tokens, window)
    // Windows smaller than the reserves stay under the Agent's upstream policy.
    if (threshold === undefined) return request
    // The assembly waterfall ends before the registry computes system updates.
    // Reuse the step's frozen declarations and compare against live history after compaction.
    if (assembly === undefined && accepted !== undefined) assembly = await ctx.systemPrompt.assemble(accepted.context)
    const toolUpdate = toolProjectionModeFor(info)
    const inspect = (): MemberInputMeasurement => inspectMemberInput(
      ctx,
      agent,
      request,
      offered,
      assembly,
      assembly?.tools,
      retry,
      { toolUpdate, startsSeries: agent.session.surface.contentGeneration !== baselineSurfaceGeneration },
    )
    const measured = inspect()
    if (measured.inputTokens >= threshold) {
      await compactMemberInput({
        ctx,
        agent,
        request,
        signal,
        engineFor,
        threshold,
        inspect,
        measured,
        stepTools: assembly?.tools,
        mcpActiveSnapshot: unreachableCompaction?.mcpActiveSnapshot,
        onBudgetBlocked: (diagnostic) => {
          budgetBlockedReported = true
          unreachableCompaction?.reportBudgetBlocked?.(diagnostic)
        },
      })
    }
    // Output-cap fitting belongs to DSH's LlmService.stream() (`fitOutputCap`),
    // which lowers only the adapter call without mutating `request/header` and
    // lets BasicCompactionEngine retry replies cut at the lowered cap.
    return request
  }

  // Count provider overflows on a route whose summaries are paused: each real
  // 413 is proof the dead zone is not self-healing, and the third in a row hands
  // the Member to the operator instead of spending turns on retries that cannot
  // write a checkpoint. A route the circuit no longer names — a switch, a cleared
  // failure — starts over, matching the circuit's own reset. This observes only;
  // the waterfall's action stays with the compaction engine.
  ctx.on('agent/request-finish', ({ reason }, next) => {
    if (reason.kind !== 'error' && reason.kind !== 'aborted') return next()
    const { failure } = reason
    if (failure.code !== CONTEXT_WINDOW_EXCEEDED_CODE) return next()
    const route = agent.session.requestHeader()?.config
    const member = memberEngineFor(engineFor)
    if (route === undefined || member === undefined || !member.degraded(agent, route)) {
      unreachable.overflows = 0
      unreachable.reported = false
      return next()
    }
    unreachable.overflows += 1
    if (unreachable.overflows >= MEMBER_UNREACHABLE_OVERFLOW_LIMIT && !unreachable.reported) {
      unreachable.reported = true
      unreachableCompaction?.escalate(failure)
    }
    return next()
  })

  ctx.on('agent/request', async ({ signal }, next) => {
    const proposed = await next()
    const offered = pending
    const claimedNow = claimed
    pending = []
    claimed = []
    try {
      const budget = await prepareBudget(proposed, offered, signal)
      retry = true
      return budget
    } catch (error) {
      // A cancel or dispose owns its own inbox semantics; never resurrect input.
      if (!signal.aborted && !retiring() && claimedNow.length > 0) {
        agent.inbox.splice('next-turn', 0, 0, [...claimedNow])
      }
      throw error
    }
  }, { prepend: true })
}
