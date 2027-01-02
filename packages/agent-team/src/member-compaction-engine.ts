import type { Agent } from '@deepseek-ai/dsh-agent'
import type { CompactionResult, CompactionTrigger } from '@deepseek-ai/dsh-compaction'
import BasicCompactionEngine from '@deepseek-ai/dsh-compaction-basic'
import type { CommandId } from '@deepseek-ai/dsh-commands'
import { CONTEXT_WINDOW_EXCEEDED_CODE, type Message, type RequestMessage, type ToolSchema } from '@deepseek-ai/dsh-llm'
import type { SessionSeq } from '@deepseek-ai/dsh-session'
import { estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'
import { MEMBER_SUMMARY_INSTRUCTION_TOKENS } from './member-compaction.ts'
import type {} from './index.ts'

/** One provider/model route a summarization call can go to. */
export interface MemberSummaryRoute {
  readonly provider: string
  readonly model: string
}

/** The step's fixed route, captured from `agent/pre-step`. */
export interface MemberStepRoute extends MemberSummaryRoute {
  readonly step: number
}

/** Preflight verdict for whether DSH's summary request (which replays `session.requestHeader()`) can fit. */
export interface MemberSummaryPreflight {
  readonly status: 'fit' | 'blocked-by-old-header' | 'unknown'
  readonly oldHeaderToolsTokens: number
  readonly fixedSummaryInputTokens: number
  readonly summaryInputBudgetTokens: number | undefined
  readonly targetRoute: MemberSummaryRoute | undefined
}

type SummaryInput = {
  readonly tools?: readonly ToolSchema[]
  readonly messages: readonly RequestMessage[]
  readonly inputTokens: number
}

type SummaryDecision =
  | { readonly kind: 'committed' }
  | { readonly kind: 'route'; readonly route: MemberSummaryRoute }

/** Mirrors upstream `BasicCompactionEngine` summary output-cap margin (`min(32768, room / 4)`). */
const SUMMARY_MARGIN_TOKENS = 32_768
const SUMMARY_MARGIN_ROOM_SHARE = 4

const sameRoute = (left: MemberSummaryRoute, right: MemberSummaryRoute): boolean =>
  left.provider === right.provider && left.model === right.model

/** Whether upstream `BasicCompactionEngine` may retry this error after shortening tool results or omitting oldest messages. */
const isRetryableSummarySizeError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false
  const code = (error as { readonly code?: unknown }).code
  return code === 'COMPACTION_SUMMARY_TOO_LARGE' || code === CONTEXT_WINDOW_EXCEEDED_CODE
}

export default class MemberCompactionEngine extends BasicCompactionEngine {
  private stepRoute: MemberStepRoute | undefined
  private alternativeSpent = false
  private readonly manualAgents = new WeakSet<Agent>()
  private readonly summaryFailures = new WeakSet<Agent>()
  private readonly degradedRoutes = new WeakMap<Agent, MemberSummaryRoute>()
  private readonly lastSummaryErrors = new WeakMap<Agent, unknown>()

  override async compactIfNeeded(agent: Agent, trigger: CompactionTrigger, signal: AbortSignal): Promise<CompactionResult | null> {
    if (trigger === 'pressure' && this.ctx.get('agentTeam')?.config.memberCompaction.get().enabled === true) {
      return null
    }
    return this.trackSummaryOutcome(agent, signal, () => super.compactIfNeeded(agent, trigger, signal))
  }

  override compactRegion(start: SessionSeq, end: SessionSeq, agent: Agent, signal?: AbortSignal): Promise<CompactionResult> {
    return this.trackSummaryOutcome(agent, signal, () => super.compactRegion(start, end, agent, signal))
  }

  /** Bind the step's fixed route, or clear it at that step's end. */
  useStepRoute(agent: Agent, route: MemberStepRoute | undefined): void {
    this.stepRoute = route
    if (route === undefined) return
    this.alternativeSpent = false
    // A pause names the route that failed; another route makes it stale, so the Agent's return can try again.
    const failed = this.degradedRoutes.get(agent)
    if (failed !== undefined && !sameRoute(failed, route)) this.degradedRoutes.delete(agent)
  }

  /** Whether a bounded failure opened the circuit for this route. */
  degraded(agent: Agent, route: MemberSummaryRoute): boolean {
    const recorded = this.degradedRoutes.get(agent)
    return recorded !== undefined && sameRoute(recorded, route)
  }

  /** Whether the last automatic attempt failed for a reason other than cancellation. */
  takeSummaryFailure(agent: Agent): boolean {
    const failed = this.summaryFailures.has(agent)
    if (failed) this.summaryFailures.delete(agent)
    return failed
  }

  override async compactNow(agent: Agent, signal: AbortSignal, sourceCommandId?: CommandId): Promise<CompactionResult | null> {
    // An explicit request from the Human is how the circuit is cleared, so it
    // always gets its attempt.
    this.manualAgents.add(agent)
    try {
      const result = await super.compactNow(agent, signal, sourceCommandId)
      if (result !== null) this.degradedRoutes.delete(agent)
      return result
    } finally {
      this.manualAgents.delete(agent)
    }
  }

  /**
   * Open the route circuit only once the outer compaction transaction exits with
   * a summarization error — after `BasicCompactionEngine` has exhausted its own
   * bounded tool-result shortening and oldest-message omission retries. A shrink
   * rejection after a successful summary leaves the circuit closed.
   */
  private async trackSummaryOutcome<T>(agent: Agent, signal: AbortSignal | undefined, run: () => Promise<T>): Promise<T> {
    this.lastSummaryErrors.delete(agent)
    try {
      return await run()
    } catch (error) {
      if (signal?.aborted !== true && !this.manualAgents.has(agent) && this.lastSummaryErrors.get(agent) === error) {
        this.recordFailure(agent, this.circuitRoute(agent))
      }
      throw error
    } finally {
      this.lastSummaryErrors.delete(agent)
    }
  }

  protected override async summarize(
    input: SummaryInput,
    agent: Agent,
    signal?: AbortSignal,
  ) {
    const decision = await this.summaryDecision(agent, input, signal)
    const route = this.circuitRoute(agent)
    // A route that already cost its summaries is not called again; /compact is the way out.
    if (!this.manualAgents.has(agent) && route !== undefined && this.degraded(agent, route)) {
      throw new Error(`agent-team: summarization is paused for ${route.provider}/${route.model} after a bounded failure`)
    }
    const noteFailure = (error: unknown): void => {
      if (signal?.aborted === true || this.manualAgents.has(agent)) return
      if (isRetryableSummarySizeError(error)) {
        // Defer circuit opening until the outer transaction finishes upstream's
        // bounded tool-result shortening and oldest-message omission retries.
        this.lastSummaryErrors.set(agent, error)
      } else {
        this.recordFailure(agent, route)
      }
    }
    try {
      return await this.attemptSummary(input, agent, decision, signal)
    } catch (error) {
      // Cancellation opens nothing.
      if (signal?.aborted === true) throw error
      if (decision.kind !== 'route' || this.alternativeSpent) {
        noteFailure(error)
        throw error
      }
      // One further route, once per step: no rotation, no second alternative.
      this.alternativeSpent = true
      if (route !== undefined) this.degradedRoutes.delete(agent)
      try {
        return await this.attemptCommittedSummary(input, agent, signal)
      } catch (alternativeError) {
        noteFailure(alternativeError)
        throw alternativeError
      }
    }
  }

  private circuitRoute(agent: Agent): MemberSummaryRoute | undefined {
    const step = this.stepRoute
    if (step !== undefined) return { provider: step.provider, model: step.model }
    return agent.session.requestHeader()?.config
  }

  /** Run the committed route once without upstream's own fallback bouncing back to the failed step route. */
  private attemptCommittedSummary(input: SummaryInput, agent: Agent, signal?: AbortSignal) {
    const committed = agent.session.requestHeader()?.config
    if (committed === undefined || this.config.summarizationProvider !== '' || this.explicitSummaryTarget(committed)) {
      return super.summarize(input, agent, signal)
    }
    return this.attemptRouteSummary(input, agent, { provider: committed.provider, model: committed.model }, signal)
  }

  private attemptSummary(input: SummaryInput, agent: Agent, decision: SummaryDecision, signal?: AbortSignal) {
    if (decision.kind === 'committed') return this.attemptCommittedSummary(input, agent, signal)
    return this.attemptRouteSummary(input, agent, decision.route, signal)
  }

  private attemptRouteSummary(input: SummaryInput, agent: Agent, route: MemberSummaryRoute, signal?: AbortSignal) {
    // DSH chooses the last answered route from a Session projection. Override
    // only this call's summary policy, keeping the real Session and its history.
    const policy = this.policyFor(route)
    const maxTokens = this.summaryCap(route)
    const config = {
      ...this.config,
      modelPolicies: [],
      summarizationProvider: policy?.summarizationProvider || route.provider,
      summarizationModel: policy?.summarizationModel || route.model,
      maxTokens,
      minSummaryTokens: this.summaryMinTokens(route, maxTokens),
    }
    const engine = Object.create(this, { config: { value: config } })
    return super.summarize.call(engine, input, agent, signal)
  }

  private recordFailure(agent: Agent, route: MemberSummaryRoute | undefined): void {
    if (route === undefined) return
    this.summaryFailures.add(agent)
    this.degradedRoutes.set(agent, { provider: route.provider, model: route.model })
  }

  private async summaryDecision(agent: Agent, input: SummaryInput, signal?: AbortSignal): Promise<SummaryDecision> {
    const committed = agent.session.requestHeader()?.config
    const step = this.stepRoute
    if (committed === undefined || step === undefined) return { kind: 'committed' }
    const stepRoute = { provider: step.provider, model: step.model }
    // The shipped resolution for the committed route already reaches a global
    // target and one configured for that route, so only a target configured for
    // the step's own route needs an explicit target.
    if (this.config.summarizationProvider !== '' || this.explicitSummaryTarget(committed)) return { kind: 'committed' }
    // An overflow already logged the new header, but the last answered route
    // still belongs to the previous model until this step succeeds.
    if (stepRoute.provider === committed.provider && stepRoute.model === committed.model) {
      const reply = agent.session.snapshotEvents().findLast(event => event.type === 'assistant/message')
      if (reply === undefined || sameRoute(reply.data.message.source, stepRoute)) return { kind: 'committed' }
    }
    // A target on the step's policy outranks that route's window: the route is only
    // its key, and the shipped switch path reaches this branch first.
    if (this.explicitSummaryTarget(stepRoute)) return { kind: 'route', route: stepRoute }
    if (!await this.canHoldSummary(agent, input, stepRoute, signal)) return { kind: 'committed' }
    return { kind: 'route', route: stepRoute }
  }

  /** Whether `route` leaves at least `minSummaryTokens` of output after upstream's room margin. */
  async canHoldSummary(
    agent: Agent,
    input: { readonly messages: readonly RequestMessage[]; readonly inputTokens?: number | undefined },
    route: MemberSummaryRoute,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const llm = this.ctx.get('llm')
    const meter = this.ctx.get('tokenMeter')
    if (llm === undefined || meter === undefined) return false
    let window: number | undefined
    try {
      window = (await llm.resolveModelInfo(route.provider, route.model, signal)).context?.contextWindow
    } catch {
      return false
    }
    if (window === undefined) return false
    const inputTokens = input.inputTokens
      ?? (input.messages.reduce((sum, message) => sum + meter.estimateMessage(message as Message), 0)
        + estimateToolsTokens(agent.session.requestHeader()))
    const cap = this.summaryCap(route)
    const room = window - (inputTokens + MEMBER_SUMMARY_INSTRUCTION_TOKENS)
    const fitted = Math.min(cap, Math.floor(room - Math.min(SUMMARY_MARGIN_TOKENS, room / SUMMARY_MARGIN_ROOM_SHARE)))
    return fitted >= this.summaryMinTokens(route, cap)
  }

  /**
   * Preflight check for whether DSH's summary request — which replays the latest
   * logged `session.requestHeader()` tools for KV-cache alignment — can fit even
   * its irreducible fixed prefix (old header tools + system head) in at least
   * one candidate summary route's context window.
   */
  async preflightSummaryFit(
    agent: Agent,
    stepRoute: MemberSummaryRoute | undefined,
    signal?: AbortSignal,
  ): Promise<MemberSummaryPreflight> {
    const oldHeader = agent.session.requestHeader()
    if (oldHeader === undefined) {
      return { status: 'unknown', oldHeaderToolsTokens: 0, fixedSummaryInputTokens: 0, summaryInputBudgetTokens: undefined, targetRoute: undefined }
    }
    const oldHeaderToolsTokens = estimateToolsTokens(oldHeader)
    if (oldHeaderToolsTokens === 0) {
      return { status: 'fit', oldHeaderToolsTokens: 0, fixedSummaryInputTokens: 0, summaryInputBudgetTokens: undefined, targetRoute: stepRoute ?? oldHeader.config }
    }
    const llm = this.ctx.get('llm')
    const meter = this.ctx.get('tokenMeter')
    if (llm === undefined || meter === undefined) {
      return { status: 'unknown', oldHeaderToolsTokens, fixedSummaryInputTokens: 0, summaryInputBudgetTokens: undefined, targetRoute: stepRoute ?? oldHeader.config }
    }
    const measurement = meter.measure(agent.session)
    const head = measurement.nodes[0]
    const systemHeadTokens = head !== undefined && agent.session.eventAt(head.seq)?.type === 'system/message'
      ? head.tokens
      : 0
    const fixedTokens = oldHeaderToolsTokens + systemHeadTokens
    const denom = oldHeaderToolsTokens + measurement.surfaceTokens
    const inputScale = denom > 0 ? Math.max(1, measurement.totalTokens / denom) : 1
    const fixedSummaryInputTokens = Math.ceil(inputScale * fixedTokens)

    const candidates = this.candidateSummaryRoutes(agent, stepRoute)
    if (candidates.length === 0) {
      return { status: 'unknown', oldHeaderToolsTokens, fixedSummaryInputTokens, summaryInputBudgetTokens: undefined, targetRoute: undefined }
    }

    let bestBudget: number | undefined
    for (const candidate of candidates) {
      let window: number | undefined
      try {
        window = (await llm.resolveModelInfo(candidate.provider, candidate.model, signal)).context?.contextWindow
      } catch {
        return { status: 'unknown', oldHeaderToolsTokens, fixedSummaryInputTokens, summaryInputBudgetTokens: bestBudget, targetRoute: candidate }
      }
      if (window === undefined) {
        return { status: 'unknown', oldHeaderToolsTokens, fixedSummaryInputTokens, summaryInputBudgetTokens: bestBudget, targetRoute: candidate }
      }
      const cap = this.summaryCap(candidate)
      const minSummary = this.summaryMinTokens(candidate, cap)
      const requiredRoom = minSummary <= SUMMARY_MARGIN_TOKENS * (SUMMARY_MARGIN_ROOM_SHARE - 1)
        ? Math.ceil(minSummary * SUMMARY_MARGIN_ROOM_SHARE / (SUMMARY_MARGIN_ROOM_SHARE - 1))
        : minSummary + SUMMARY_MARGIN_TOKENS
      const budget = window - requiredRoom - MEMBER_SUMMARY_INSTRUCTION_TOKENS
      if (fixedSummaryInputTokens <= budget) {
        return { status: 'fit', oldHeaderToolsTokens, fixedSummaryInputTokens, summaryInputBudgetTokens: budget, targetRoute: candidate }
      }
      if (bestBudget === undefined || budget > bestBudget) bestBudget = budget
    }

    return {
      status: 'blocked-by-old-header',
      oldHeaderToolsTokens,
      fixedSummaryInputTokens,
      summaryInputBudgetTokens: bestBudget,
      targetRoute: candidates[0],
    }
  }

  /** Ordered candidate summary routes matching `summaryDecision` and its single alternative. */
  private candidateSummaryRoutes(agent: Agent, stepRoute: MemberSummaryRoute | undefined): MemberSummaryRoute[] {
    if (this.config.summarizationProvider !== '' && this.config.summarizationModel !== '') {
      return [{ provider: this.config.summarizationProvider, model: this.config.summarizationModel }]
    }
    const committed = agent.session.requestHeader()?.config
    if (committed !== undefined && this.explicitSummaryTarget(committed)) {
      const policy = this.policyFor(committed)
      if (policy?.summarizationProvider && policy.summarizationModel) {
        return [{ provider: policy.summarizationProvider, model: policy.summarizationModel }]
      }
    }
    const candidates: MemberSummaryRoute[] = []
    if (stepRoute !== undefined) {
      const policy = this.policyFor(stepRoute)
      if (policy?.summarizationProvider && policy.summarizationModel) {
        candidates.push({ provider: policy.summarizationProvider, model: policy.summarizationModel })
      } else {
        candidates.push({ provider: stepRoute.provider, model: stepRoute.model })
      }
    }
    if (committed !== undefined && !candidates.some(route => sameRoute(route, committed))) {
      candidates.push({ provider: committed.provider, model: committed.model })
    }
    return candidates
  }

  /** A configured summary target outranks the step's route. */
  private explicitSummaryTarget(route: MemberSummaryRoute): boolean {
    return (this.policyFor(route)?.summarizationProvider ?? this.config.summarizationProvider) !== ''
  }

  /** The cap this route resolves to: its own override, else the shared default. */
  private summaryCap(route: MemberSummaryRoute): number {
    return this.policyFor(route)?.maxTokens ?? this.config.maxTokens
  }

  /** Minimum output tokens upstream's summarizer requires for this route's policy. */
  private summaryMinTokens(route: MemberSummaryRoute, cap: number): number {
    return Math.min(this.policyFor(route)?.minSummaryTokens ?? this.config.minSummaryTokens, cap)
  }

  private policyFor(route: MemberSummaryRoute) {
    return this.config.modelPolicies.find(policy => policy.provider === route.provider && policy.model === route.model)
  }
}
