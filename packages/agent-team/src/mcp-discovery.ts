/**
 * Optional managed MCP server discovery, explicit Human-triggered probing,
 * forward `publicToolName` mapping, ambiguity detection, and stable service
 * identity management.
 *
 * Never calls `probe()` automatically on page load or Manager query, never
 * fabricates `toolLoading` mode from `list()`, never infers service ownership
 * from prefixes or prompt text, and never revokes existing grants on probe
 * failure or truncation.
 * @module @contexera/dsh-agent-team/mcp-discovery
 */

import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { MCP_LOADER_RAW_NAME, publicToolName } from './native-mcp-loader.ts'
import { teamRegistrations } from './preset-tools.ts'
import {
  isExtraToolGrantCandidate,
  isKnownBaselineToolName,
  isScopedExtraToolGrantCandidate,
} from './member-tool-policy.ts'
import {
  isFirstApprovalInPool,
  type ExtraToolGrantEntry,
  type ExtraToolGrantPoolConfig,
  type ExtraToolGrantServiceRecord,
} from './member-tool-grants.ts'
import type {
  AgentTeamMcpDiscoveredTool,
  AgentTeamMcpObservedMode,
  AgentTeamMcpServerView,
  AgentTeamMcpServiceSummary,
  AgentTeamMemberId,
} from './types.ts'

/** Structural view of DSH's optional `mcpManager` service (no hard peer dependency). */
export interface OptionalMcpManagerServerView {
  readonly name: string
  readonly configured: boolean
  readonly status: {
    readonly state: string
    readonly [key: string]: unknown
  }
}

export interface OptionalMcpManagerProbeResult {
  readonly ok: boolean
  readonly toolNames?: readonly string[] | undefined
  readonly truncated?: boolean | undefined
  readonly stage?: string | undefined
  readonly message?: string | undefined
  readonly closeConfirmed?: boolean | undefined
  readonly cleanupError?: string | undefined
}

export interface OptionalMcpManager {
  list(): readonly OptionalMcpManagerServerView[]
  probe(name: string, options?: { readonly signal?: AbortSignal }): Promise<OptionalMcpManagerProbeResult>
}

interface ProbeSnapshot {
  readonly serverName: string
  readonly probedAt: string
  readonly ok: boolean
  readonly truncated: boolean
  readonly rawNames: readonly string[]
  readonly error?: string | undefined
  readonly stage?: string | undefined
}

/** Verified MCP attribution resolved from durable pool config for one approved grant. */
export interface VerifiedMcpGrantAttribution {
  readonly serviceId: string
  readonly serverName: string
  readonly rawName: string
  readonly publicName: string
  readonly serviceRetired: boolean
}

export type AttributionVerificationResult =
  | {
    readonly ok: true
    readonly serverName: string
    readonly rawName: string
    readonly publicName: string
  }
  | {
    readonly ok: false
    readonly reason: string
  }

function firstLineSummary(description: string | undefined, maxLength = 120): string {
  if (description === undefined || description.trim() === '') return ''
  const [first = ''] = description.trim().split('\n', 1)
  const line = first.replaceAll(/\s+/g, ' ').trim()
  if (line.length <= maxLength) return line
  const cut = line.slice(0, maxLength - 3).replace(/[\uD800-\uDBFF]$/, '')
  return `${cut}...`
}

/** Read DSH's optional `mcpManager` service without requiring `@deepseek-ai/dsh-mcp-manager`. */
export function optionalMcpManager(ctx: Context): OptionalMcpManager | undefined {
  const candidate = (ctx as unknown as { get(key: string): unknown }).get('mcpManager')
  if (typeof candidate !== 'object' || candidate === null) return undefined
  const list = Reflect.get(candidate, 'list')
  const probe = Reflect.get(candidate, 'probe')
  if (typeof list !== 'function' || typeof probe !== 'function') return undefined
  return candidate as OptionalMcpManager
}

/** Resolve one approved pool entry's verified MCP attribution against `pool.services`. */
export function resolveVerifiedGrantAttribution(
  pool: ExtraToolGrantPoolConfig,
  entry: ExtraToolGrantEntry,
): VerifiedMcpGrantAttribution | undefined {
  if (entry.serviceId === undefined || entry.rawName === undefined) return undefined
  const service = pool.services?.find(record => record.serviceId === entry.serviceId)
  if (service === undefined) return undefined
  if (entry.rawName === MCP_LOADER_RAW_NAME) return undefined
  const expectedPublic = publicToolName(service.serverName, entry.rawName)
  if (expectedPublic !== entry.name) return undefined
  if (expectedPublic === publicToolName(service.serverName, MCP_LOADER_RAW_NAME)) return undefined
  return Object.freeze({
    serviceId: service.serviceId,
    serverName: service.serverName,
    rawName: entry.rawName,
    publicName: entry.name,
    serviceRetired: service.retiredRevision !== undefined,
  })
}

/**
 * Find the active (non-retired) stable service ID for `serverName`, or mint a
 * brand-new never-reused `mcp-service:<uuid>` record at `revision`.
 */
export function resolveOrMintServiceId(
  pool: ExtraToolGrantPoolConfig,
  serverName: string,
  revision: number,
  mintId: () => string = () => `mcp-service:${randomUUID()}`,
): { readonly serviceId: string; readonly services: readonly ExtraToolGrantServiceRecord[] } {
  const existing = pool.services ?? []
  const active = existing.find(record => record.serverName === serverName && record.retiredRevision === undefined)
  if (active !== undefined) {
    return { serviceId: active.serviceId, services: existing }
  }
  const usedIds = new Set(existing.map(record => record.serviceId))
  let serviceId = mintId()
  while (usedIds.has(serviceId)) serviceId = mintId()
  const created: ExtraToolGrantServiceRecord = Object.freeze({
    serviceId,
    serverName,
    createdRevision: revision,
  })
  return {
    serviceId,
    services: Object.freeze([...existing, created]),
  }
}

/** Retire one active service ID without deleting its record so it can never be reused. */
export function retireServiceId(
  pool: ExtraToolGrantPoolConfig,
  serviceId: string,
  revision: number,
): readonly ExtraToolGrantServiceRecord[] | undefined {
  const existing = pool.services ?? []
  const target = existing.find(record => record.serviceId === serviceId)
  if (target === undefined || target.retiredRevision !== undefined) return undefined
  return Object.freeze(existing.map(record => record.serviceId === serviceId
    ? Object.freeze({ ...record, retiredRevision: revision })
    : record))
}

/**
 * Host-owned optional MCP discovery controller. Keeps explicit Human probe
 * snapshots in memory and computes collision-free forward `publicToolName`
 * projections on demand.
 */
export class McpDiscoveryController {
  private readonly probes = new Map<string, ProbeSnapshot>()

  private readonly pendingProbes = new Map<string, symbol>()

  constructor(private readonly ctx: Context) {}

  invalidateServer(serverName: string): void {
    this.probes.delete(serverName)
    this.pendingProbes.delete(serverName)
  }

  /** Drop cached probe snapshots for servers no longer listed by `mcpManager`. */
  private pruneRemovedProbes(): void {
    const manager = optionalMcpManager(this.ctx)
    if (manager === undefined) return
    const current = new Set(manager.list().map(server => server.name))
    for (const serverName of [...this.probes.keys()]) {
      if (!current.has(serverName)) this.probes.delete(serverName)
    }
  }

  /** Whether DSH's optional `mcpManager` service is available on this Host. */
  isAvailable(): boolean {
    return optionalMcpManager(this.ctx) !== undefined
  }

  /**
   * Explicitly probe one managed MCP server on Human request.
   * Failure or truncation is recorded in the server's probe snapshot and never
   * revokes or modifies existing approvals.
   */
  async probeServer(
    serverName: string,
    pool: ExtraToolGrantPoolConfig,
    baseline: ReadonlySet<string>,
    signal?: AbortSignal,
    subscribersByServiceId?: ReadonlyMap<string, readonly AgentTeamMemberId[]>,
  ): Promise<AgentTeamMcpServerView> {
    const manager = optionalMcpManager(this.ctx)
    if (manager === undefined) {
      throw new Error('managed MCP discovery is unavailable because mcpManager is not mounted on this Host')
    }
    const listed = manager.list().find(server => server.name === serverName)
    if (listed === undefined) {
      throw new Error(`MCP server '${serverName}' is not managed by mcpManager`)
    }
    // A retired service or newer probe must win over an older in-flight response.
    const token = Symbol()
    this.pendingProbes.set(serverName, token)
    let result
    try {
      result = await manager.probe(serverName, signal === undefined ? undefined : { signal })
      if (this.pendingProbes.get(serverName) !== token) throw new Error('MCP probe superseded. Probe the current server again.')
    } finally {
      if (this.pendingProbes.get(serverName) === token) this.pendingProbes.delete(serverName)
    }
    const rawNames = result.ok && Array.isArray(result.toolNames)
      ? Object.freeze([...new Set(result.toolNames.filter((name): name is string => typeof name === 'string' && name.length > 0))])
      : Object.freeze([])
    const snapshot: ProbeSnapshot = Object.freeze({
      serverName,
      probedAt: new Date().toISOString(),
      ok: result.ok,
      truncated: result.truncated === true,
      rawNames,
      ...(result.ok ? {} : {
        error: result.message ?? `probe failed at stage '${result.stage ?? 'unknown'}'`,
        ...(result.stage === undefined ? {} : { stage: result.stage }),
      }),
    })
    this.probes.set(serverName, snapshot)
    const view = this.listServers(pool, baseline, subscribersByServiceId).find(server => server.serverName === serverName)
    if (view !== undefined) return view
    return this.buildServerView(listed, snapshot, pool, baseline, this.publicNameOwners(), subscribersByServiceId)
  }

  /**
   * Read managed MCP servers from `mcpManager.list()` combined with any
   * explicit Human probe snapshots. Never triggers a probe or connects.
   */
  listServers(
    pool: ExtraToolGrantPoolConfig,
    baseline: ReadonlySet<string>,
    subscribersByServiceId?: ReadonlyMap<string, readonly AgentTeamMemberId[]>,
  ): readonly AgentTeamMcpServerView[] {
    const manager = optionalMcpManager(this.ctx)
    if (manager === undefined) return Object.freeze([])
    this.pruneRemovedProbes()
    const listed = manager.list()
    const owners = this.publicNameOwners()
    return Object.freeze(listed.map(server =>
      this.buildServerView(server, this.probes.get(server.name), pool, baseline, owners, subscribersByServiceId)))
  }

  /** List all confirmed (active and retired) stable MCP service identities in this profile. */
  listServices(pool: ExtraToolGrantPoolConfig): readonly AgentTeamMcpServiceSummary[] {
    const services = pool.services ?? []
    if (services.length === 0) return Object.freeze([])
    const manager = optionalMcpManager(this.ctx)
    const byName = new Map((manager?.list() ?? []).map(server => [server.name, server]))
    return Object.freeze(services.map(record => {
      const managed = byName.get(record.serverName)
      return Object.freeze({
        serviceId: record.serviceId,
        serverName: record.serverName,
        createdRevision: record.createdRevision,
        ...(record.retiredRevision === undefined ? {} : { retiredRevision: record.retiredRevision }),
        active: record.retiredRevision === undefined,
        managed: managed !== undefined,
        ...(managed === undefined ? {} : { connectionState: managed.status.state }),
      })
    }))
  }

  /**
   * Verify that a Human approval or attribution confirmation for
   * `(serverName, rawName) -> publicName` is backed by an explicit probe,
   * matches upstream `publicToolName`, is not a loader/reserved/baseline tool,
   * and does not collide with another probed server.
   */
  verifyHumanAttribution(
    serverName: string,
    rawName: string,
    publicName: string,
    baseline: ReadonlySet<string>,
  ): AttributionVerificationResult {
    if (typeof serverName !== 'string' || serverName.length === 0) {
      return { ok: false, reason: 'MCP serverName must be a non-empty string' }
    }
    if (typeof rawName !== 'string' || rawName.length === 0) {
      return { ok: false, reason: 'MCP rawName must be a non-empty string' }
    }
    const loaderPublicName = publicToolName(serverName, MCP_LOADER_RAW_NAME)
    if (rawName === MCP_LOADER_RAW_NAME || publicName === loaderPublicName) {
      return { ok: false, reason: `MCP loader '${loaderPublicName}' cannot be approved as a service-attributed business tool` }
    }
    const computed = publicToolName(serverName, rawName)
    if (computed !== publicName) {
      return {
        ok: false,
        reason: `public name '${publicName}' does not match upstream publicToolName('${serverName}', '${rawName}') = '${computed}'`,
      }
    }
    if (!isScopedExtraToolGrantCandidate(publicName, baseline)) {
      return { ok: false, reason: `tool '${publicName}' is protected or part of the Member preset baseline` }
    }
    this.pruneRemovedProbes()
    const snapshot = this.probes.get(serverName)
    if (snapshot === undefined || !snapshot.ok) {
      return { ok: false, reason: `MCP server '${serverName}' must be explicitly probed before confirming attribution` }
    }
    if (!snapshot.rawNames.includes(rawName)) {
      return { ok: false, reason: `MCP server '${serverName}' probe did not report raw tool '${rawName}'` }
    }
    const owners = this.publicNameOwners().get(publicName)
    if (owners !== undefined && owners.size > 1) {
      const others = [...owners].filter(owner => owner !== serverName).sort()
      return {
        ok: false,
        reason: `public name '${publicName}' is ambiguous across MCP servers (${[serverName, ...others].join(', ')}); approve it only as an unattributed registered tool if needed`,
      }
    }
    return { ok: true, serverName, rawName, publicName }
  }

  /** Known managed or confirmed server names (for blanking unassigned server catalogs/sections). */
  knownServerNames(pool: ExtraToolGrantPoolConfig): ReadonlySet<string> {
    this.pruneRemovedProbes()
    const names = new Set<string>()
    const manager = optionalMcpManager(this.ctx)
    if (manager !== undefined) {
      for (const server of manager.list()) names.add(server.name)
    }
    for (const service of pool.services ?? []) names.add(service.serverName)
    for (const serverName of this.probes.keys()) names.add(serverName)
    return names
  }

  /** Map every probed publicName to the set of probed serverNames that produce it. */
  private publicNameOwners(): ReadonlyMap<string, ReadonlySet<string>> {
    this.pruneRemovedProbes()
    const owners = new Map<string, Set<string>>()
    for (const snapshot of this.probes.values()) {
      if (!snapshot.ok) continue
      for (const rawName of snapshot.rawNames) {
        if (rawName === MCP_LOADER_RAW_NAME) continue
        const pub = publicToolName(snapshot.serverName, rawName)
        let set = owners.get(pub)
        if (set === undefined) {
          set = new Set()
          owners.set(pub, set)
        }
        set.add(snapshot.serverName)
      }
    }
    return owners
  }

  private buildServerView(
    server: OptionalMcpManagerServerView,
    snapshot: ProbeSnapshot | undefined,
    pool: ExtraToolGrantPoolConfig,
    baseline: ReadonlySet<string>,
    owners: ReadonlyMap<string, ReadonlySet<string>>,
    subscribersByServiceId?: ReadonlyMap<string, readonly AgentTeamMemberId[]>,
  ): AgentTeamMcpServerView {
    const registrations = teamRegistrations(this.ctx)
    const loaderName = publicToolName(server.name, MCP_LOADER_RAW_NAME)
    const hasNativeLoader = registrations.get(loaderName) !== undefined
    const activeService = pool.services?.find(
      record => record.serverName === server.name && record.retiredRevision === undefined,
    )
    const activeSubscribers = activeService === undefined
      ? Object.freeze([])
      : Object.freeze([...(subscribersByServiceId?.get(activeService.serviceId) ?? [])])
    const tools: AgentTeamMcpDiscoveredTool[] = []
    let anyRegisteredDirectly = false
    if (snapshot?.ok === true) {
      for (const rawName of snapshot.rawNames) {
        const publicName = publicToolName(server.name, rawName)
        const isLoader = rawName === MCP_LOADER_RAW_NAME || publicName === loaderName
        const def = registrations.get(publicName)
        const registered = def !== undefined
        if (registered && !isLoader) anyRegisteredDirectly = true
        const colliding = owners.get(publicName)
        const ambiguousWith = colliding === undefined
          ? []
          : [...colliding].filter(name => name !== server.name).sort()
        const ambiguous = ambiguousWith.length > 0
        let ineligibleReason: 'baseline' | 'reserved' | 'loader' | undefined
        if (isLoader) ineligibleReason = 'loader'
        else if (!isExtraToolGrantCandidate(publicName)) ineligibleReason = 'reserved'
        else if (isKnownBaselineToolName(publicName) || baseline.has(publicName)) ineligibleReason = 'baseline'
        const eligible = ineligibleReason === undefined && !ambiguous
        const firstApproval = isFirstApprovalInPool(pool, publicName)
        const subscriberMemberIds = eligible && firstApproval && activeSubscribers.length > 0
          ? activeSubscribers
          : undefined
        tools.push(Object.freeze({
          rawName,
          publicName,
          description: registered ? firstLineSummary(def.description) : '',
          registered,
          ambiguous,
          ...(ambiguous ? { ambiguousWith: Object.freeze(ambiguousWith) } : {}),
          eligible,
          ...(ineligibleReason === undefined ? {} : { ineligibleReason }),
          ...(!firstApproval ? { previouslyRevokedOrApproved: true } : {}),
          ...(subscriberMemberIds === undefined ? {} : { subscriberMemberIds }),
        }))
      }
      tools.sort((left, right) => left.rawName < right.rawName ? -1 : left.rawName > right.rawName ? 1 : 0)
    }

    // Never fabricate toolLoading mode from `list()` alone; report only what live registrations prove.
    let observedMode: AgentTeamMcpObservedMode = 'unknown'
    if (hasNativeLoader) {
      observedMode = 'on-demand'
    } else if (anyRegisteredDirectly) {
      observedMode = 'eager'
    } else if (activeService !== undefined) {
      const hasRegisteredGrant = pool.grants.some(
        entry => entry.serviceId === activeService.serviceId && registrations.get(entry.name) !== undefined,
      )
      if (hasRegisteredGrant) observedMode = 'eager'
    }

    return Object.freeze({
      serverName: server.name,
      configured: server.configured,
      connectionState: server.status.state,
      observedMode,
      ...(activeService === undefined ? {} : { serviceId: activeService.serviceId }),
      probed: snapshot !== undefined,
      ...(snapshot === undefined ? {} : {
        probedAt: snapshot.probedAt,
        probeOk: snapshot.ok,
        probeTruncated: snapshot.truncated,
        ...(snapshot.error === undefined ? {} : { probeError: snapshot.error }),
        ...(snapshot.stage === undefined ? {} : { probeStage: snapshot.stage }),
      }),
      tools: Object.freeze(tools),
    })
  }
}
