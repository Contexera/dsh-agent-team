/**
 * Whether an idle Member generation is swapped before anything is delivered into it. Past the provider's prompt-cache TTL a resumed context is rewritten at cache-write prices, so a large generation is cheaper to replace than resume. Every uncertain fact resolves to `resume`: a wrongful swap costs the Member its working trail, a wrongful resume only tokens.
 * @module @contexera/dsh-agent-team/wake-recycle
 */

import { createHash } from 'node:crypto'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { SessionId as SessionIdBrand } from '@deepseek-ai/dsh-session'
import type { AgentTeamRequestId } from './types.ts'

export interface WakeRecycleConfig {
  readonly enabled: boolean
  /** Measured prompt-cache TTL; past it a resume pays the full context again. */
  readonly idleMs: number
  /** Below this the context is cheap to resume, so continuity wins. */
  readonly minContextTokens: number
  /**
   * Hard ceiling on the generation's own durable events. Resident memory
   * grows with the log itself — every event stays loaded and the tool-history
   * projection keeps one schema entry per request header — so a Member that
   * never goes idle would otherwise grow without bound. Past this ceiling the
   * idle gate is waived: continuity no longer outweighs the host's survival.
   */
  readonly maxEvents: number
}

/** Schema defaults: the fleet-measured TTL, the cost-insensitive waterline, and the event count at which resident logs passed a gigabyte in the field report. */
export const DEFAULT_WAKE_RECYCLE: WakeRecycleConfig = Object.freeze({
  enabled: true,
  idleMs: 60 * 60_000,
  minContextTokens: 128_000,
  maxEvents: 20_000,
})

export interface WakeRecycleFacts {
  /** Whether a generation exists to swap away from. */
  readonly hasPriorGeneration: boolean
  /** Epoch ms of the generation's last durable activity; null when unreadable. */
  readonly lastActivityAtMs: number | null
  /** Measured context of that generation; null when it has not been priced yet. */
  readonly contextTokens: number | null
  /** Events this generation wrote itself (excluding any inherited prefix); null when unreadable. */
  readonly eventCount: number | null
}

export type WakeRecycleResumeReason =
  | 'disabled'
  | 'no_prior_generation'
  | 'facts_unavailable'
  | 'cache_possibly_warm'
  | 'context_below_threshold'

export type WakeRecyclePlan =
  | { readonly action: 'resume'; readonly reason: WakeRecycleResumeReason }
  /**
   * Every cheap gate passed and only the context size is unknown: pricing it
   * needs a full replay, so the caller may only now spend that read.
   */
  | { readonly action: 'measure-context' }
  | {
      readonly action: 'recycle'
      readonly reason: 'cold_gap_large_context'
      readonly idleMs: number
      readonly contextTokens: number
      readonly thresholds: WakeRecycleConfig
    }
  | {
      readonly action: 'recycle'
      /** The generation's own log passed the hard event ceiling: resident memory, not price, is what forces the swap. */
      readonly reason: 'oversized_log'
      readonly idleMs: number
      readonly eventCount: number
      readonly thresholds: WakeRecycleConfig
    }

export interface WakeRecycleInput {
  readonly config: WakeRecycleConfig
  readonly facts: WakeRecycleFacts
  readonly nowMs: number
}

/** Pure gate ladder; the first failing gate is the reason. */
export function decideWakeRecycle(input: WakeRecycleInput): WakeRecyclePlan {
  const { config, facts } = input
  if (!config.enabled) return { action: 'resume', reason: 'disabled' }
  if (!facts.hasPriorGeneration) return { action: 'resume', reason: 'no_prior_generation' }
  if (facts.lastActivityAtMs === null) return { action: 'resume', reason: 'facts_unavailable' }
  const idleMs = input.nowMs - facts.lastActivityAtMs
  // The memory ceiling outranks cache warmth: a warm cache is a price
  // argument, and no price argument survives the host running out of heap.
  // An unreadable count takes the conservative resume path like every other
  // missing fact.
  if (facts.eventCount !== null && facts.eventCount > config.maxEvents) {
    return {
      action: 'recycle',
      reason: 'oversized_log',
      idleMs,
      eventCount: facts.eventCount,
      thresholds: config,
    }
  }
  if (idleMs <= config.idleMs) return { action: 'resume', reason: 'cache_possibly_warm' }
  if (facts.contextTokens === null) return { action: 'measure-context' }
  if (facts.contextTokens <= config.minContextTokens) return { action: 'resume', reason: 'context_below_threshold' }
  return {
    action: 'recycle',
    reason: 'cold_gap_large_context',
    idleMs,
    contextTokens: facts.contextTokens,
    thresholds: config,
  }
}

export interface TransitionIdentity {
  readonly newSessionId: SessionId
  readonly requestId: AgentTeamRequestId
}

/** Durable identity of one wake swap, derived from the retired Session alone so recovery after a crash between commit and activation converges on the same successor. */
export function wakeRecycleIdentity(previousSessionId: SessionId): TransitionIdentity {
  const digest = createHash('sha256').update(JSON.stringify(['wake-recycle', previousSessionId])).digest('hex')
  return { newSessionId: SessionIdBrand(`agent-team-recycle-${digest}`), requestId: `agent-team:recycle:${digest}` as AgentTeamRequestId }
}
