import { createHash } from 'node:crypto'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { SessionLogOffset } from '@deepseek-ai/dsh-session'
import { activityFact, activityFactDigest, activityIdentity, type ActivityFact, type ActivityIdentity } from './activity-facts.ts'
import { isAgentTeamSource } from './context-source.ts'
import type { AgentTeamMainTimelineEntry, AgentTeamMemberId, AgentTeamProjectRef, AgentTeamThreadReadFact, AgentTeamThreadRef } from './types.ts'

export const NOTIFICATION_TRUNCATION_MARKER = '[Message body truncated; use team_thread read for the full Message.]'
export const NOTIFICATION_BODY_MAX_CHARACTERS = 8 * 1024

export type SurfaceActivityBinding = ActivityIdentity & { readonly factDigest: string }

export type TeamMessageSurface = {
  readonly textDigest: string
  readonly messages: readonly (MessageAddress & { readonly messageRef: string; readonly bodyDigest: string; readonly start?: number; readonly end?: number; readonly total?: number })[]
  readonly activities: readonly SurfaceActivityBinding[]
}

type MessageAddress = { readonly threadRef: string; readonly projectRef?: never }
  | { readonly projectRef: string; readonly threadRef?: never }

export type RenderedTeamMessage = MessageAddress & {
  readonly messageRef: string
  readonly body: string
  readonly part?: { readonly start: number; readonly end: number }
}

const digest = (text: string): string => createHash('sha256').update(text).digest('hex')

/** Bind rendered bodies or exact parts to the producer's complete output text. */
export function teamMessageSurface(text: string, messages: readonly RenderedTeamMessage[], activities: readonly ActivityFact[] = []) {
  const boundActivities = activities.map(fact => ({ ...activityIdentity(fact), factDigest: activityFactDigest(fact) }))
  return { textDigest: digest(text), messages: messages.map(message => ({
    ...(message.threadRef === undefined ? { projectRef: message.projectRef } : { threadRef: message.threadRef }),
    messageRef: message.messageRef, bodyDigest: digest(message.body),
    ...(message.part === undefined ? {} : { ...message.part, total: message.body.length }),
  })), activities: boundActivities }
}

interface SurfaceVisibilityCache {
  generation: number
  scannedNodes: number
  lastNode: number | undefined
  entries: TeamMessageSurface[]
}

const surfaceVisibilityCache = new WeakMap<object, SurfaceVisibilityCache>()

function extractSurfaceEntry(session: Agent['session'], sequence: number): TeamMessageSurface | undefined {
  const event = session.snapshotEvents(SessionLogOffset(sequence), SessionLogOffset(sequence + 1))[0]
  if (event === undefined) return undefined
  const message = session.deriveEventMessage(event)
  if (message === null) return undefined
  let binding: unknown
  if (event.type === 'user/message' && message.role === 'user' && isAgentTeamSource(message.source) && message.source.form === 'notice') {
    binding = message.source.teamFacts
  } else if (event.type === 'tool/result' && message.role === 'tool' && !message.isError) {
    const ownCall = event.sourceEventSeqs?.some(callSeq => {
      const call = session.snapshotEvents(SessionLogOffset(callSeq), SessionLogOffset(callSeq + 1))[0]
      return call?.type === 'tool/call' && call.data.callId === message.toolCallId
        && (call.data.name === 'team_thread' || call.data.name === 'team_message' || call.data.name === 'team_task')
    })
    if (!ownCall) return undefined
    const meta = event.data.meta
    if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) return undefined
    binding = meta['teamFacts']
  }
  const surface = surfaceOf(binding)
  if (surface === undefined || message.content.some(part => part.type !== 'text')) return undefined
  const text = message.content.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n')
  return digest(text) === surface.textDigest ? surface : undefined
}

/**
 * A live projection, not a read receipt. Cropped text cannot attest through retained metadata.
 *
 * Cached incrementally per Session against `surface.contentGeneration` (matching
 * `Session.deriveMessages()`): pure tail appends hash only newly added nodes, while
 * any compaction replacement or message projection bumps `contentGeneration` and
 * forces a full rebuild.
 */
export function visibleTeamSurface(agent: Pick<Agent, 'session'>): readonly TeamMessageSurface[] {
  const session = agent.session
  const nodes = session.surface.nodes
  const generation = (session.surface as { readonly contentGeneration?: unknown }).contentGeneration
  if (typeof generation !== 'number') {
    const entries: TeamMessageSurface[] = []
    for (const sequence of nodes) {
      const entry = extractSurfaceEntry(session, sequence)
      if (entry !== undefined) entries.push(entry)
    }
    return entries
  }
  let cached = surfaceVisibilityCache.get(session)
  const canExtend = cached !== undefined
    && cached.generation === generation
    && nodes.length >= cached.scannedNodes
    && (cached.scannedNodes === 0 || nodes[cached.scannedNodes - 1] === cached.lastNode)
  if (!canExtend) {
    cached = { generation, scannedNodes: 0, lastNode: undefined, entries: [] }
    surfaceVisibilityCache.set(session, cached)
  }
  if (cached!.scannedNodes < nodes.length) {
    for (let index = cached!.scannedNodes; index < nodes.length; index += 1) {
      const entry = extractSurfaceEntry(session, nodes[index]!)
      if (entry !== undefined) cached!.entries.push(entry)
    }
    cached!.scannedNodes = nodes.length
    cached!.lastNode = nodes.length === 0 ? undefined : nodes[nodes.length - 1]
  }
  return cached!.entries
}

function surfaceOf(value: unknown): TeamMessageSurface | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const surface = value as Partial<TeamMessageSurface> & { readonly activities?: unknown }
  if (typeof surface.textDigest !== 'string' || !Array.isArray(surface.messages)) return undefined
  if (!surface.messages.every(message => message !== null && typeof message === 'object'
    && ((typeof message.threadRef === 'string' && message.projectRef === undefined)
      || (typeof message.projectRef === 'string' && message.threadRef === undefined))
    && typeof message.messageRef === 'string' && typeof message.bodyDigest === 'string')) return undefined
  const activities = surface.activities
  if (activities !== undefined && (!Array.isArray(activities) || !activities.every(isSurfaceActivityBinding))) return undefined
  return { ...(surface as TeamMessageSurface), activities: (activities ?? []) as readonly SurfaceActivityBinding[] }
}

function isSurfaceActivityBinding(value: unknown): value is SurfaceActivityBinding {
  if (typeof value !== 'object' || value === null) return false
  const item = value as { readonly scope?: unknown; readonly activityRef?: unknown; readonly threadRef?: unknown; readonly projectRef?: unknown; readonly factDigest?: unknown }
  if (typeof item.activityRef !== 'string' || typeof item.factDigest !== 'string') return false
  return (item.scope === 'thread' && typeof item.threadRef === 'string' && item.projectRef === undefined)
    || (item.scope === 'main' && typeof item.projectRef === 'string' && item.threadRef === undefined)
}

export function isFactOnSurface(entries: readonly TeamMessageSurface[], fact: AgentTeamThreadReadFact, threadRef: AgentTeamThreadRef): boolean {
  if (fact.fact.kind === 'activity') {
    return fact.fact.activity.threadRef === threadRef && isActivityOnSurface(entries, activityFact(fact.fact.activity))
  }
  if (fact.fact.kind !== 'message' || fact.fact.message.body === '') return false
  const { messageRef, body } = fact.fact.message
  return missingMessageRange(entries, { threadRef, messageRef, body }) === undefined
}

export function isMainEntryOnSurface(entries: readonly TeamMessageSurface[], entry: AgentTeamMainTimelineEntry, projectRef: AgentTeamProjectRef): boolean {
  if (entry.kind === 'activity') {
    return entry.activity.projectRef === projectRef && isActivityOnSurface(entries, activityFact(entry.activity))
  }
  if (entry.kind !== 'message' || entry.message.body === '') return false
  return missingMessageRange(entries, { projectRef, messageRef: entry.message.messageRef, body: entry.message.body }) === undefined
}

/** A Command or Remote projection is not a Session output: only the bound activity text attests. */
function isActivityOnSurface(entries: readonly TeamMessageSurface[], fact: ActivityFact): boolean {
  const identity = activityIdentity(fact)
  const factDigest = activityFactDigest(fact)
  return entries.some(entry => entry.activities.some(activity => activity.factDigest === factDigest
    && activity.activityRef === identity.activityRef
    && (identity.scope === 'thread'
      ? activity.scope === 'thread' && activity.threadRef === identity.threadRef
      : activity.scope === 'main' && activity.projectRef === identity.projectRef)))
}

export function missingMessageRange(entries: readonly TeamMessageSurface[], target: RenderedTeamMessage): { start: number; end: number } | undefined {
  const bodyDigest = digest(target.body)
  const ranges = entries.flatMap(entry => entry.messages.filter(message => message.threadRef === target.threadRef
    && message.projectRef === target.projectRef && message.messageRef === target.messageRef && message.bodyDigest === bodyDigest)
    .flatMap(message => message.start === undefined && message.end === undefined && message.total === undefined
      ? [{ start: 0, end: target.body.length }]
      : Number.isInteger(message.start) && Number.isInteger(message.end) && message.total === target.body.length
        && message.start! >= 0 && message.end! > message.start! && message.end! <= target.body.length
        ? [{ start: message.start!, end: message.end! }] : []))
    .sort((left, right) => left.start - right.start)
  let start = 0
  for (const range of ranges) {
    if (range.start > start) return { start, end: range.start }
    start = Math.max(start, range.end)
  }
  return start >= target.body.length ? undefined : { start, end: target.body.length }
}

export function surfaceVisibilityProbe(agentFor: (memberId: AgentTeamMemberId) => Agent | undefined) {
  return (memberId: AgentTeamMemberId, facts: readonly AgentTeamThreadReadFact[], threadRef: AgentTeamThreadRef): boolean => {
    const agent = agentFor(memberId)
    if (agent === undefined) return false
    const entries = visibleTeamSurface(agent)
    return facts.every(fact => isFactOnSurface(entries, fact, threadRef))
  }
}
