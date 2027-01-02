/**
 * Per-Member on-demand MCP tool loading for both native DSH on-demand servers
 * and ordinary eager MCP servers.
 *
 * - Native on-demand servers reuse DSH's existing `mcp__<server>__load_tools`
 *   registration with a member-scoped bounded catalog, atomic batch parameter
 *   guard, and active declaration tracking.
 * - Eager MCP servers reuse upstream `McpToolLoader` (via `native-mcp-loader.ts`)
 *   per `(memberId, serverName)` with a registrar that registers only the
 *   loader entry in the Member's scope and activates original global sub-tool
 *   definitions without ever registering a second copy.
 * - Ordinary non-Team sessions and unassigned Members are never modified.
 * @module @contexera/dsh-agent-team/member-mcp-loader
 */

import type { Context } from '@deepseek-ai/cordis'
import { createScope, scopeOf, type ScopeKey } from '@deepseek-ai/dsh-scope'
import { defineTool, type ToolDefinition } from '@deepseek-ai/dsh-tools'
import { estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'
import { MCP_LOADER_RAW_NAME, McpToolLoader, publicToolName, type McpToolRegistrar } from './native-mcp-loader.ts'
import { teamRegistrations } from './preset-tools.ts'
import type { AgentTeamMemberId } from './types.ts'

/** Reserved read-only catalog query tool mounted ONLY when a Member's MCP prompt catalog is truncated. */
export const MCP_CATALOG_QUERY_TOOL_NAME = 'team_mcp_catalog'

const MCP_LOADER_NAME_RE = /^mcp__.+__load_tools$/
const MCP_CATALOG_SECTION_RE = /^mcp:.+:tools$/
const DEFAULT_CATALOG_PAGE_LIMIT = 40
const MAX_CATALOG_PAGE_LIMIT = 50

/** Whether a tool name or definition identifies an MCP on-demand loader tool. */
export function isMcpLoaderNameOrDefinition(name: string, definition?: ToolDefinition): boolean {
  if (MCP_LOADER_NAME_RE.test(name)) return true
  const section = definition?.guidance?.section
  return typeof section === 'string' && MCP_CATALOG_SECTION_RE.test(section)
}

export function isNativeMcpLoaderForServer(definition: ToolDefinition, serverName: string): boolean {
  return definition.name === publicToolName(serverName, MCP_LOADER_RAW_NAME)
    && definition.guidance?.section === `mcp:${serverName}:tools`
}

/** Independent MCP resource tools that may still require server context instructions. */
const MCP_RESOURCE_TOOL_NAMES: ReadonlySet<string> = new Set([
  'read_mcp_resource',
  'list_mcp_resources',
  'list_mcp_resource_templates',
])

/** Configurable per-Member MCP catalog and active-definition budgets (shared with compaction/budget consumers). */
export interface MemberMcpBudgetConfig {
  /** Maximum number of tools requested in a single `load_tools` call. */
  readonly maxBatchSize: number
  /** Maximum number of concurrently active MCP sub-tools per Member. */
  readonly maxActiveTools: number
  /** Maximum cumulative estimated tokens of active MCP sub-tool definitions per Member. */
  readonly maxActiveDefinitionTokens: number
  /** Up to this many assigned tools per server show 1-line summaries in the prompt catalog. */
  readonly catalogDetailedLimit: number
  /** Maximum characters per tool summary line in the prompt catalog. */
  readonly catalogSummaryMaxChars: number
  /** Maximum number of raw tool names listed in a compact prompt catalog. */
  readonly catalogMaxListedNames: number
  /** Hard character cap for one server's prompt catalog section. */
  readonly catalogMaxChars: number
}

export const DEFAULT_MEMBER_MCP_BUDGET: MemberMcpBudgetConfig = Object.freeze({
  maxBatchSize: 8,
  maxActiveTools: 24,
  maxActiveDefinitionTokens: 24_000,
  catalogDetailedLimit: 24,
  catalogSummaryMaxChars: 120,
  catalogMaxListedNames: 160,
  catalogMaxChars: 6_000,
})

/** One verified MCP tool assigned to a Member for the current turn. */
export interface AssignedMcpTool {
  readonly grantId?: string
  readonly serviceId: string
  readonly serverName: string
  readonly rawName: string
  readonly publicName: string
}

/** Per-Member MCP turn input resolved by the Host authority. */
export interface MemberMcpTurnInput {
  /** Verified MCP tools currently authorized for this Member (active, non-retired services only). */
  readonly assigned: readonly AssignedMcpTool[]
  /** All known managed or confirmed MCP server names (used to blank unassigned catalogs and server context). */
  readonly knownServers: ReadonlySet<string>
  /** All extra tool names currently authorized for this Member (used to check independent resource tools). */
  readonly allGrantedNames: ReadonlySet<string>
  /** True during mid-turn step refreshes after the current step already captured declarations. */
  readonly refresh?: boolean
}

/** Read-only snapshot of one Member's currently active (declared) MCP sub-tools for budget inspection. */
export interface MemberMcpActiveSnapshot {
  readonly activeCount: number
  readonly activePublicNames: readonly string[]
  readonly estimatedDefinitionTokens: number
  readonly budget: MemberMcpBudgetConfig
}

interface ActiveMcpTool {
  readonly publicName: string
  readonly serviceId: string
  readonly grantId: string | undefined
  readonly serverName: string
  readonly rawName: string
  readonly mode: 'native' | 'eager'
  readonly definition: ToolDefinition
  readonly estimatedTokens: number
}

interface EagerServerMount {
  readonly loaderDef: ToolDefinition
  readonly offered: ReadonlyMap<string, ToolDefinition>
  readonly withdraw: () => void
}

interface MemberMcpState {
  readonly memberId: AgentTeamMemberId
  readonly agentCtx: Context
  readonly scope: ScopeKey
  readonly assignedByServer: Map<string, Map<string, AssignedMcpTool>>
  readonly assignedByPublic: Map<string, AssignedMcpTool>
  readonly nativeLoaders: Map<string, ToolDefinition>
  readonly eagerLoaders: Map<string, EagerServerMount>
  readonly loaderNameToServer: Map<string, string>
  /** LRU-ordered map: oldest active tool first, most recently loaded/used last. */
  readonly active: Map<string, ActiveMcpTool>
  readonly catalogSections: Map<string, () => void>
  readonly serverContextBlankers: Map<string, () => void>
  readonly disposers: Array<() => void>
  catalogQueryDef?: ToolDefinition
  disposeCatalogQuery?: () => void
  hasMcpResourceTool: boolean
  syncingLoaders?: boolean
}

function estimateDefinitionTokens(definition: ToolDefinition): number {
  return estimateToolsTokens({
    config: { provider: 'estimate', model: 'estimate' },
    tools: [{
      name: definition.name,
      description: definition.description,
      parameters: definition.parameters,
    }],
  })
}

function summarizeDescription(description: string, maxChars: number): string {
  const [first = ''] = description.trim().split('\n', 1)
  const line = first.replaceAll(/\s+/g, ' ').trim()
  if (line.length <= maxChars) return line
  const cut = line.slice(0, Math.max(0, maxChars - 3)).replace(/[\uD800-\uDBFF]$/, '')
  return `${cut}...`
}

function sameDefinitionMap(
  left: ReadonlyMap<string, ToolDefinition>,
  right: ReadonlyMap<string, ToolDefinition>,
): boolean {
  if (left.size !== right.size) return false
  for (const [key, value] of left) {
    if (right.get(key) !== value) return false
  }
  return true
}

function parseRequestedTools(args: unknown): readonly string[] | undefined {
  if (typeof args !== 'object' || args === null) return undefined
  const tools = Reflect.get(args, 'tools')
  if (!Array.isArray(tools)) return undefined
  if (tools.some(item => typeof item !== 'string' || item.length === 0)) return undefined
  return tools as readonly string[]
}

export class MemberMcpLoaderController {
  private readonly members = new Map<AgentTeamMemberId, MemberMcpState>()
  readonly budget: MemberMcpBudgetConfig

  constructor(
    private readonly ctx: Context,
    budget: Partial<MemberMcpBudgetConfig> = {},
  ) {
    this.budget = Object.freeze({ ...DEFAULT_MEMBER_MCP_BUDGET, ...budget })
  }

  /**
   * Synchronize one Member's MCP loaders, scoped catalogs, server-context
   * blankers, and active tool set against the Host's current turn authority.
   * Returns the derived loader tool names (`mcp__<server>__load_tools`) that
   * must be admitted into this Member's turn grants.
   */
  syncMemberTurn(
    memberId: AgentTeamMemberId,
    agentCtx: Context,
    input: MemberMcpTurnInput,
  ): readonly string[] {
    const scope = scopeOf(agentCtx)
    if (scope === undefined) return Object.freeze([])

    const state = this.ensureMemberState(memberId, agentCtx, scope)
    // Publishing loaders emits synchronous registry events while the maps are
    // incomplete. Refuse mismatched declarations, but evict only after the swap.
    state.syncingLoaders = true
    try {
      return this.syncLoaders(state, input)
    } finally {
      state.syncingLoaders = false
      this.reverifyActive(state)
    }
  }

  private syncLoaders(state: MemberMcpState, input: MemberMcpTurnInput): readonly string[] {
    state.hasMcpResourceTool = [...MCP_RESOURCE_TOOL_NAMES].some(name => input.allGrantedNames.has(name))

    // Rebuild assigned maps from Host-verified turn input.
    state.assignedByServer.clear()
    state.assignedByPublic.clear()
    for (const item of input.assigned) {
      let byRaw = state.assignedByServer.get(item.serverName)
      if (byRaw === undefined) {
        byRaw = new Map()
        state.assignedByServer.set(item.serverName, byRaw)
      }
      byRaw.set(item.rawName, item)
      state.assignedByPublic.set(item.publicName, item)
    }

    const registrations = teamRegistrations(this.ctx)
    const allServers = new Set<string>([
      ...input.knownServers,
      ...state.assignedByServer.keys(),
      ...state.nativeLoaders.keys(),
      ...state.eagerLoaders.keys(),
      ...state.catalogSections.keys(),
      ...state.serverContextBlankers.keys(),
    ])

    const nextNativeLoaders = new Map<string, ToolDefinition>()
    const nextLoaderNameToServer = new Map<string, string>()
    const derivedLoaders: string[] = []
    const refresh = input.refresh === true

    for (const serverName of allServers) {
      const loaderName = publicToolName(serverName, MCP_LOADER_RAW_NAME)
      nextLoaderNameToServer.set(loaderName, serverName)

      const assigned = state.assignedByServer.get(serverName)
      const hasAssigned = assigned !== undefined && assigned.size > 0
      const hostLoaderDef = registrations.get(loaderName)

      if (!hasAssigned) {
        this.unmountEagerLoader(state, serverName)
        this.ensureCatalogSection(state, serverName)
        this.syncServerContextBlanker(state, serverName, false)
        continue
      }

      // Member has >= 1 assigned verified tool for this server: allow server context instructions.
      this.syncServerContextBlanker(state, serverName, true)

      if (hostLoaderDef !== undefined) {
        if (!isNativeMcpLoaderForServer(hostLoaderDef, serverName)) {
          // A conflicting non-loader registration squats on loaderName: never adopt or overwrite it.
          this.unmountEagerLoader(state, serverName)
          this.ensureCatalogSection(state, serverName)
          this.ctx.logger.warn(`agent-team: skipping MCP loader '${loaderName}' for member '${state.memberId}' because a conflicting registration already exists`)
          continue
        }
        // Case A: Native DSH on-demand server. Reuse hostLoaderDef; never mount a duplicate eager loader.
        this.unmountEagerLoader(state, serverName)
        nextNativeLoaders.set(serverName, hostLoaderDef)
        derivedLoaders.push(loaderName)
        this.ensureCatalogSection(state, serverName)
      } else {
        // Case B: Eager MCP server (or currently offline). Mount per-Member upstream McpToolLoader over live global definitions.
        const offered = new Map<string, ToolDefinition>()
        for (const [rawName, item] of assigned) {
          const liveDef = registrations.get(item.publicName)
          if (liveDef !== undefined) offered.set(rawName, liveDef)
        }
        if (offered.size === 0) {
          this.unmountEagerLoader(state, serverName)
          this.ensureCatalogSection(state, serverName)
        } else {
          if (this.ensureEagerLoader(state, serverName, loaderName, offered, refresh)) derivedLoaders.push(loaderName)
          // Re-register bounded catalog AFTER loader.publish() so it is the latest registration in agentCtx.
          this.replaceCatalogSection(state, serverName)
        }
      }
    }

    state.nativeLoaders.clear()
    for (const [serverName, def] of nextNativeLoaders) state.nativeLoaders.set(serverName, def)
    state.loaderNameToServer.clear()
    for (const [loaderName, serverName] of nextLoaderNameToServer) state.loaderNameToServer.set(loaderName, serverName)

    // Mount the bounded read-only catalog query tool ONLY when at least one server catalog is truncated.
    if (this.hasTruncatedCatalog(state)) {
      if (this.ensureCatalogQueryTool(state)) {
        derivedLoaders.push(MCP_CATALOG_QUERY_TOOL_NAME)
      }
    } else {
      this.unmountCatalogQueryTool(state)
    }

    return Object.freeze([...new Set(derivedLoaders)].sort())
  }

  /**
   * Single declaration gate invoked by `MemberToolPolicy`'s resident
   * `NativeToolRegistry` root view for already-authorized extra tools.
   */
  shouldDeclareTool(memberId: AgentTeamMemberId, definition: ToolDefinition): boolean {
    const name = definition.name
    const state = this.members.get(memberId)
    if (name === MCP_CATALOG_QUERY_TOOL_NAME) {
      return state !== undefined && state.catalogQueryDef === definition && this.hasTruncatedCatalog(state)
    }
    if (state === undefined) {
      return !isMcpLoaderNameOrDefinition(name, definition)
    }

    const serverForLoader = state.loaderNameToServer.get(name)
    if (serverForLoader !== undefined) {
      const eager = state.eagerLoaders.get(serverForLoader)
      if (eager !== undefined) {
        return eager.loaderDef === definition && eager.offered.size > 0
      }
      const nativeLoader = state.nativeLoaders.get(serverForLoader)
      if (nativeLoader !== undefined) {
        const assigned = state.assignedByServer.get(serverForLoader)
        return nativeLoader === definition
          && teamRegistrations(this.ctx).get(name) === definition
          && (assigned?.size ?? 0) > 0
      }
      // Never declare a loader entry when the Member has 0 assigned verified sub-tools for its server.
      return false
    }

    // Block any untracked MCP loader tool that has no verified assigned sub-tools for this Member.
    if (isMcpLoaderNameOrDefinition(name, definition)) {
      return false
    }

    // Verified MCP sub-tool: declare ONLY when active, matching current serviceId & grantId, AND matching live registration.
    const assigned = state.assignedByPublic.get(name)
    if (assigned !== undefined) {
      const active = state.active.get(name)
      if (
        active === undefined
        || active.definition !== definition
        || active.serviceId !== assigned.serviceId
        || active.grantId !== assigned.grantId
        || active.serverName !== assigned.serverName
        || active.rawName !== assigned.rawName
      ) {
        return false
      }
      const live = this.liveSubToolDefinition(state, active)
      if (live !== definition) {
        if (!state.syncingLoaders) state.active.delete(name)
        return false
      }
      return true
    }

    // Non-MCP or unattributed exact-name extra tool: always declared directly.
    return true
  }

  /** Snapshot of one Member's active MCP definitions and token estimate (for budget/compaction consumers). */
  activeSnapshot(memberId: AgentTeamMemberId): MemberMcpActiveSnapshot {
    const state = this.members.get(memberId)
    if (state === undefined) {
      return Object.freeze({
        activeCount: 0,
        activePublicNames: Object.freeze([]),
        estimatedDefinitionTokens: 0,
        budget: this.budget,
      })
    }
    this.reverifyActive(state)
    let tokens = 0
    for (const entry of state.active.values()) tokens += entry.estimatedTokens
    return Object.freeze({
      activeCount: state.active.size,
      activePublicNames: Object.freeze([...state.active.keys()]),
      estimatedDefinitionTokens: tokens,
      budget: this.budget,
    })
  }

  /** Release all active MCP tools for a Member (e.g. when a turn falls back to no-grant baseline). */
  clearMemberActive(memberId: AgentTeamMemberId): void {
    const state = this.members.get(memberId)
    if (state === undefined) return
    state.hasMcpResourceTool = false
    const servers = new Set<string>([...state.assignedByServer.keys(), ...state.catalogSections.keys()])
    state.active.clear()
    for (const serverName of [...state.eagerLoaders.keys()]) {
      this.unmountEagerLoader(state, serverName)
    }
    this.unmountCatalogQueryTool(state)
    state.nativeLoaders.clear()
    state.assignedByServer.clear()
    state.assignedByPublic.clear()
    for (const serverName of servers) {
      this.syncServerContextBlanker(state, serverName, false)
    }
  }

  /** Dispose every per-Member MCP loader, section, and guard when an Agent is retired or disposed. */
  forgetMember(memberId: AgentTeamMemberId): void {
    const state = this.members.get(memberId)
    if (state === undefined) return
    this.members.delete(memberId)
    state.active.clear()
    for (const serverName of [...state.eagerLoaders.keys()]) {
      this.unmountEagerLoader(state, serverName)
    }
    this.unmountCatalogQueryTool(state)
    for (const dispose of state.catalogSections.values()) dispose()
    state.catalogSections.clear()
    for (const dispose of state.serverContextBlankers.values()) dispose()
    state.serverContextBlankers.clear()
    for (const dispose of state.disposers.splice(0)) dispose()
  }

  /** Dispose all Member states on Host shutdown. */
  disposeAll(): void {
    for (const memberId of [...this.members.keys()]) {
      this.forgetMember(memberId)
    }
  }

  private ensureMemberState(memberId: AgentTeamMemberId, agentCtx: Context, scope: ScopeKey): MemberMcpState {
    const existing = this.members.get(memberId)
    if (existing !== undefined && existing.agentCtx === agentCtx && existing.scope === scope) {
      return existing
    }
    if (existing !== undefined) this.forgetMember(memberId)

    const state: MemberMcpState = {
      memberId,
      agentCtx,
      scope,
      assignedByServer: new Map(),
      assignedByPublic: new Map(),
      nativeLoaders: new Map(),
      eagerLoaders: new Map(),
      loaderNameToServer: new Map(),
      active: new Map(),
      catalogSections: new Map(),
      serverContextBlankers: new Map(),
      disposers: [],
      hasMcpResourceTool: false,
    }

    // Execution guard: atomic batch validation + identity + budget check on load_tools,
    // and unconditional block on any untracked MCP loader without assigned sub-tools.
    state.disposers.push(agentCtx.tools.guard((exec) => {
      if (exec.agent !== scope) return undefined
      if (exec.name === MCP_CATALOG_QUERY_TOOL_NAME) {
        if (exec.definition !== state.catalogQueryDef || !this.hasTruncatedCatalog(state)) {
          return `Tool "${MCP_CATALOG_QUERY_TOOL_NAME}" is not available for this Team Member`
        }
        return undefined
      }
      const serverName = state.loaderNameToServer.get(exec.name)
      if (serverName !== undefined) {
        return this.guardLoaderExecution(state, serverName, exec.name, exec.definition, exec.arguments)
      }
      if (isMcpLoaderNameOrDefinition(exec.name, exec.definition)) {
        return `MCP loader "${exec.name}" cannot be called without assigned verified tools from its server`
      }
      return undefined
    }))

    // Post-execute atomic commit: verify every loaded definition exists and fits budget
    // BEFORE activating any item from the batch; block with an actionable error instead of
    // silently succeeding or partially activating when native/eager definitions are missing or oversized.
    state.disposers.push(agentCtx.on('tools/post-execute', async (exec, result, next) => {
      if (exec.agent !== scope || result.isError) return next()
      const serverName = state.loaderNameToServer.get(exec.name)
      if (serverName === undefined) {
        if (isMcpLoaderNameOrDefinition(exec.name, exec.definition)) {
          return {
            kind: 'block',
            feedback: [{ type: 'text', text: `MCP loader "${exec.name}" cannot be called without assigned verified tools from its server` }],
          }
        }
        return next()
      }
      const decision = await next()
      if (decision.kind === 'block') return decision
      const failure = this.commitLoaderResult(state, serverName, exec.name, exec.definition, exec.arguments)
      if (failure !== undefined) {
        return {
          kind: 'block',
          feedback: [{ type: 'text', text: failure }],
        }
      }
      return decision
    }))

    // Result observer: touch LRU recency on successful sub-tool execution.
    state.disposers.push(agentCtx.on('tools/result', (exec, result) => {
      if (exec.agent !== scope || result.isError) return
      const active = state.active.get(exec.name)
      if (active !== undefined) {
        // Touch LRU recency.
        state.active.delete(exec.name)
        state.active.set(exec.name, active)
      }
    }))

    // Registration change observer: immediately prune unregistered or replaced active definitions.
    state.disposers.push(agentCtx.on('tools/change', () => {
      if (!state.syncingLoaders) this.reverifyActive(state)
    }))

    this.members.set(memberId, state)
    return state
  }

  private guardLoaderExecution(
    state: MemberMcpState,
    serverName: string,
    loaderName: string,
    definition: ToolDefinition | undefined,
    args: unknown,
  ): string | undefined {
    const assigned = state.assignedByServer.get(serverName)
    if (assigned === undefined || assigned.size === 0) {
      return `No tools from MCP server "${serverName}" are assigned to this Team Member`
    }

    const eager = state.eagerLoaders.get(serverName)
    const nativeLoader = state.nativeLoaders.get(serverName)
    if (eager !== undefined) {
      if (definition !== eager.loaderDef) {
        return `MCP loader "${loaderName}" registration was replaced or is unavailable`
      }
    } else if (nativeLoader !== undefined) {
      if (definition !== nativeLoader || teamRegistrations(this.ctx).get(loaderName) !== nativeLoader) {
        return `MCP loader "${loaderName}" registration is unavailable or was replaced`
      }
    } else {
      return `MCP server "${serverName}" is currently unavailable`
    }

    const requested = parseRequestedTools(args)
    if (requested === undefined || requested.length === 0) {
      return `${loaderName} requires a non-empty array of assigned tool names`
    }
    const unique = [...new Set(requested)]
    if (unique.length > this.budget.maxBatchSize) {
      return `${loaderName} allows at most ${this.budget.maxBatchSize} tools per call (requested ${unique.length}); narrow your selection`
    }
    if (unique.length > this.budget.maxActiveTools) {
      return `${loaderName} batch (${unique.length} tools) exceeds the active tool budget (${this.budget.maxActiveTools}); narrow your selection`
    }

    // Atomic check: every requested rawName must be assigned to this Member.
    const unauthorized = unique.filter(rawName => !assigned.has(rawName))
    if (unauthorized.length > 0) {
      return `Only assigned tools from MCP server "${serverName}" may be loaded; rejected batch containing unassigned names`
    }

    // Pre-check definition identity and token budget when definitions are already inspectable.
    const registrations = teamRegistrations(this.ctx)
    let batchTokens = 0
    for (const rawName of unique) {
      const item = assigned.get(rawName)!
      const scopedDef = eager === undefined ? registrations.get(item.publicName, state.scope) : undefined
      const def = eager !== undefined
        ? eager.offered.get(rawName)
        : (scopedDef !== undefined && scopedDef !== registrations.get(item.publicName) ? scopedDef : undefined)
      if (eager !== undefined) {
        if (def === undefined || registrations.get(item.publicName) !== def) {
          return `Tool "${rawName}" from MCP server "${serverName}" is no longer available`
        }
      }
      if (def !== undefined) {
        const tokens = estimateDefinitionTokens(def)
        if (tokens > this.budget.maxActiveDefinitionTokens) {
          return `Tool "${rawName}" definition (~${tokens} tokens) exceeds the active MCP tool budget (${this.budget.maxActiveDefinitionTokens} tokens); narrow your selection instead of loading it`
        }
        batchTokens += tokens
      }
    }
    if (batchTokens > this.budget.maxActiveDefinitionTokens) {
      return `Requested MCP tool batch (~${batchTokens} tokens) exceeds the active MCP tool budget (${this.budget.maxActiveDefinitionTokens} tokens); load fewer tools at once`
    }
    return undefined
  }

  private commitLoaderResult(
    state: MemberMcpState,
    serverName: string,
    loaderName: string,
    definition: ToolDefinition | undefined,
    args: unknown,
  ): string | undefined {
    const assigned = state.assignedByServer.get(serverName)
    if (assigned === undefined || assigned.size === 0) {
      return `No tools from MCP server "${serverName}" are assigned to this Team Member; nothing was activated`
    }

    const eager = state.eagerLoaders.get(serverName)
    const nativeLoader = state.nativeLoaders.get(serverName)
    const mode: 'native' | 'eager' | undefined = eager !== undefined && definition === eager.loaderDef
      ? 'eager'
      : nativeLoader !== undefined && definition === nativeLoader && teamRegistrations(this.ctx).get(loaderName) === nativeLoader
        ? 'native'
        : undefined
    if (mode === undefined) {
      return `MCP loader "${loaderName}" registration changed or is unavailable; no tools from this batch were activated`
    }

    const requested = parseRequestedTools(args)
    if (requested === undefined || requested.length === 0) {
      return `${loaderName} requires a non-empty array of assigned tool names; nothing was activated`
    }
    const unique = [...new Set(requested)]
    if (unique.length > this.budget.maxBatchSize) {
      return `${loaderName} allows at most ${this.budget.maxBatchSize} tools per call (requested ${unique.length}); no tools from this batch were activated`
    }
    if (unique.length > this.budget.maxActiveTools) {
      return `${loaderName} batch (${unique.length} tools) exceeds the active tool budget (${this.budget.maxActiveTools}); no tools from this batch were activated`
    }
    const unauthorized = unique.filter(rawName => !assigned.has(rawName))
    if (unauthorized.length > 0) {
      return `Only assigned tools from MCP server "${serverName}" may be loaded; no tools from this batch were activated`
    }

    const registrations = teamRegistrations(this.ctx)
    const resolved: Array<{ readonly item: AssignedMcpTool; readonly def: ToolDefinition }> = []
    const missing: string[] = []
    for (const rawName of unique) {
      const item = assigned.get(rawName)!
      const def = mode === 'eager'
        ? registrations.get(item.publicName)
        : registrations.get(item.publicName, state.scope)
      // A scoped lookup may fall back to an unrelated global tool after a
      // step refresh. Native MCP registers the actual child in the Agent scope.
      if (def === undefined || (mode === 'native' && registrations.get(item.publicName) === def)
        || (mode === 'eager' && eager?.offered.get(rawName) !== def)) {
        missing.push(rawName)
        continue
      }
      resolved.push({ item, def })
    }
    if (missing.length > 0) {
      return `Failed to activate MCP tools from "${serverName}": missing live registration for ${missing.join(', ')}. No tools from this batch were activated`
    }

    const batch: ActiveMcpTool[] = []
    let batchTokens = 0
    for (const { item, def } of resolved) {
      const estimatedTokens = estimateDefinitionTokens(def)
      if (estimatedTokens > this.budget.maxActiveDefinitionTokens) {
        return `Failed to activate MCP tool "${item.rawName}" from "${serverName}": definition (~${estimatedTokens} tokens) exceeds the active MCP tool budget (${this.budget.maxActiveDefinitionTokens} tokens). No tools from this batch were activated; narrow your selection`
      }
      batch.push({
        publicName: item.publicName,
        serviceId: item.serviceId,
        grantId: item.grantId,
        serverName,
        rawName: item.rawName,
        mode,
        definition: def,
        estimatedTokens,
      })
      batchTokens += estimatedTokens
    }
    if (batchTokens > this.budget.maxActiveDefinitionTokens) {
      return `Failed to activate MCP tool batch from "${serverName}" (~${batchTokens} tokens) because it exceeds the active MCP tool budget (${this.budget.maxActiveDefinitionTokens} tokens). No tools from this batch were activated; load fewer tools at once`
    }

    this.activateBatchWithBudget(state, batch)
    return undefined
  }

  private activateBatchWithBudget(state: MemberMcpState, batch: readonly ActiveMcpTool[]): void {
    const batchNames = new Set(batch.map(entry => entry.publicName))
    // Remove and re-append batch items at the MRU end.
    for (const entry of batch) {
      state.active.delete(entry.publicName)
      state.active.set(entry.publicName, entry)
    }

    let totalTokens = 0
    for (const entry of state.active.values()) totalTokens += entry.estimatedTokens

    // Evict least-recently-used active tools outside the current batch until within budget.
    if (state.active.size > this.budget.maxActiveTools || totalTokens > this.budget.maxActiveDefinitionTokens) {
      for (const [publicName, entry] of [...state.active]) {
        if (state.active.size <= this.budget.maxActiveTools && totalTokens <= this.budget.maxActiveDefinitionTokens) {
          break
        }
        if (batchNames.has(publicName)) continue
        state.active.delete(publicName)
        totalTokens -= entry.estimatedTokens
      }
    }
  }

  private ensureEagerLoader(
    state: MemberMcpState,
    serverName: string,
    loaderName: string,
    offered: ReadonlyMap<string, ToolDefinition>,
    refresh = false,
  ): boolean {
    const existing = state.eagerLoaders.get(serverName)
    if (existing !== undefined && (sameDefinitionMap(existing.offered, offered) || refresh)) {
      return true
    }
    this.unmountEagerLoader(state, serverName)

    const registrations = teamRegistrations(this.ctx)
    // Reject mounting if an unrelated global/ancestor tool already occupies loaderName.
    if (registrations.get(loaderName) !== undefined) {
      this.ctx.logger.warn(`agent-team: skipping eager MCP loader '${loaderName}' for member '${state.memberId}' because a conflicting registration already exists`)
      return false
    }

    let capturedLoaderDef: ToolDefinition | undefined
    const registrar: McpToolRegistrar = {
      register: (scopeCtx, definition) => {
        if (definition.name === loaderName) {
          if (registrations.get(loaderName) !== undefined) {
            throw new Error(`Cannot mount eager MCP loader "${loaderName}": name conflicts with an existing registration`)
          }
          capturedLoaderDef = definition
          return scopeCtx.get('tools')!.register(definition)
        }
        // Sub-tool: NEVER register a second copy! Only verify the original global registration
        // is still exact and within budget; atomic batch activation happens in tools/post-execute.
        const liveOriginal = registrations.get(definition.name)
        if (liveOriginal !== definition) {
          throw new Error(`Tool "${definition.name}" is no longer available from its original registration`)
        }
        const assigned = state.assignedByPublic.get(definition.name)
        if (assigned === undefined || assigned.serverName !== serverName) {
          throw new Error(`Tool "${definition.name}" is not assigned to this Team Member`)
        }
        const estimatedTokens = estimateDefinitionTokens(definition)
        if (estimatedTokens > this.budget.maxActiveDefinitionTokens) {
          throw new Error(`Tool "${assigned.rawName}" definition (~${estimatedTokens} tokens) exceeds the active MCP tool budget (${this.budget.maxActiveDefinitionTokens} tokens); narrow your selection`)
        }
        return () => {
          // Withdrawal of a generation is reconciled by `reverifyActive` / `unmountEagerLoader`.
        }
      },
    }

    // Upstream withdrawal preserves per-agent loads and disposal listeners for
    // republishing. This mount has a single generation, so retire its fiber too.
    const generation = createScope(state.agentCtx, state.scope)
    const dispose = () => {
      void generation.dispose().catch(error => this.ctx.logger.warn(
        `agent-team: MCP loader cleanup failed for '${loaderName}': ${String(error)}`,
      ))
    }
    let withdraw: () => void
    try {
      const loader = new McpToolLoader(generation.ctx, serverName, this.budget.catalogSummaryMaxChars, registrar)
      withdraw = loader.publish(offered)
    } catch (error) {
      dispose()
      this.ctx.logger.warn(`agent-team: could not publish eager MCP loader '${loaderName}' for member '${state.memberId}': ${error instanceof Error ? error.message : String(error)}`)
      return false
    }
    if (capturedLoaderDef === undefined) {
      try { withdraw() } finally { dispose() }
      return false
    }
    state.eagerLoaders.set(serverName, {
      loaderDef: capturedLoaderDef,
      offered,
      withdraw: () => {
        try { withdraw() } finally { dispose() }
      },
    })
    return true
  }

  private unmountEagerLoader(state: MemberMcpState, serverName: string): void {
    const existing = state.eagerLoaders.get(serverName)
    if (existing === undefined) return
    state.eagerLoaders.delete(serverName)
    try {
      existing.withdraw()
    } catch {
      // Best-effort cleanup during teardown or swap.
    }
  }

  private ensureCatalogSection(state: MemberMcpState, serverName: string): void {
    if (state.catalogSections.has(serverName)) return
    const systemPrompt = state.agentCtx.get('systemPrompt')
    if (systemPrompt === undefined) return
    const dispose = systemPrompt.section({
      name: `mcp:${serverName}:tools`,
      order: systemPrompt.getSectionOrder('MCP_SERVERS'),
      interpolate: false,
      text: () => this.renderMemberCatalog(state, serverName),
    })
    state.catalogSections.set(serverName, dispose)
  }

  private replaceCatalogSection(state: MemberMcpState, serverName: string): void {
    const previous = state.catalogSections.get(serverName)
    previous?.()
    state.catalogSections.delete(serverName)
    this.ensureCatalogSection(state, serverName)
  }

  private syncServerContextBlanker(state: MemberMcpState, serverName: string, allowServerContext: boolean): void {
    const shouldBlank = !allowServerContext && !state.hasMcpResourceTool
    const existing = state.serverContextBlankers.get(serverName)
    if (shouldBlank) {
      if (existing !== undefined) return
      const systemPrompt = state.agentCtx.get('systemPrompt')
      if (systemPrompt === undefined) return
      const dispose = systemPrompt.section({
        name: `mcp:${serverName}`,
        order: systemPrompt.getSectionOrder('MCP_SERVERS'),
        interpolate: false,
        text: () => '',
      })
      state.serverContextBlankers.set(serverName, dispose)
    } else if (existing !== undefined) {
      existing()
      state.serverContextBlankers.delete(serverName)
    }
  }

  private availableRawNamesForServer(state: MemberMcpState, serverName: string): readonly string[] {
    const assigned = state.assignedByServer.get(serverName)
    if (assigned === undefined || assigned.size === 0) return []
    const loaderName = publicToolName(serverName, MCP_LOADER_RAW_NAME)
    const eager = state.eagerLoaders.get(serverName)
    const nativeLoader = state.nativeLoaders.get(serverName)
    const registrations = teamRegistrations(this.ctx)
    if (eager !== undefined) {
      if (eager.offered.size === 0) return []
      return [...eager.offered.keys()].sort((a, b) => a < b ? -1 : 1)
    }
    if (nativeLoader !== undefined) {
      if (registrations.get(loaderName) !== nativeLoader) return []
      return [...assigned.keys()].sort((a, b) => a < b ? -1 : 1)
    }
    return []
  }

  private buildMemberCatalog(state: MemberMcpState, serverName: string): { text: string; truncated: boolean } {
    const availableRawNames = this.availableRawNamesForServer(state, serverName)
    if (availableRawNames.length === 0) return { text: '', truncated: false }

    const assigned = state.assignedByServer.get(serverName)!
    const loaderName = publicToolName(serverName, MCP_LOADER_RAW_NAME)
    const eager = state.eagerLoaders.get(serverName)
    const registrations = teamRegistrations(this.ctx)

    const header = [
      `### On-demand tools from MCP server ${serverName}`,
      `These tools are not in your tool list. Before calling one, load it with ${loaderName} (max ${this.budget.maxBatchSize} per call; ${availableRawNames.length} assigned).`,
    ].join('\n\n')

    if (availableRawNames.length <= this.budget.catalogDetailedLimit) {
      const lines: string[] = []
      let length = header.length + 2
      let fitsDetailed = true
      for (const rawName of availableRawNames) {
        const item = assigned.get(rawName)!
        const scopedDef = eager === undefined ? registrations.get(item.publicName, state.scope) : undefined
        const def = eager !== undefined
          ? eager.offered.get(rawName)
          : (scopedDef !== undefined && scopedDef !== registrations.get(item.publicName) ? scopedDef : undefined)
        const summary = def === undefined ? '' : summarizeDescription(def.description, this.budget.catalogSummaryMaxChars)
        const line = summary === '' ? `- ${rawName}` : `- ${rawName}: ${summary}`
        if (length + line.length + 1 > this.budget.catalogMaxChars) {
          fitsDetailed = false
          break
        }
        lines.push(line)
        length += line.length + 1
      }
      if (fitsDetailed) {
        return { text: `${header}\n\n${lines.join('\n')}`, truncated: false }
      }
    }

    // Compact mode for large assigned sets or tight char budgets: list raw names within catalogMaxListedNames & catalogMaxChars.
    const prefix = 'Assigned tool names: '
    const footerFor = (omittedCount: number) =>
      `\n... and ${omittedCount} more assigned tools. Call ${MCP_CATALOG_QUERY_TOOL_NAME} with server "${serverName}" (optional query, offset, limit) to browse remaining names, then load them with ${loaderName}.`
    const maxFooterLen = footerFor(availableRawNames.length).length
    const listed: string[] = []
    let usedChars = header.length + 2 + prefix.length
    const limit = Math.min(availableRawNames.length, this.budget.catalogMaxListedNames)
    for (let i = 0; i < limit; i++) {
      const rawName = availableRawNames[i]!
      const piece = listed.length === 0 ? rawName : `, ${rawName}`
      const reserve = i + 1 < availableRawNames.length ? maxFooterLen : 0
      if (usedChars + piece.length + reserve > this.budget.catalogMaxChars) break
      listed.push(rawName)
      usedChars += piece.length
    }
    const omitted = availableRawNames.length - listed.length
    if (omitted > 0) {
      return {
        text: `${header}\n\n${prefix}${listed.join(', ')}${footerFor(omitted)}`,
        truncated: true,
      }
    }
    return {
      text: `${header}\n\n${prefix}${listed.join(', ')}`,
      truncated: false,
    }
  }

  private renderMemberCatalog(state: MemberMcpState, serverName: string): string {
    return this.buildMemberCatalog(state, serverName).text
  }

  private hasTruncatedCatalog(state: MemberMcpState): boolean {
    for (const serverName of state.assignedByServer.keys()) {
      if (this.buildMemberCatalog(state, serverName).truncated) return true
    }
    return false
  }

  private ensureCatalogQueryTool(state: MemberMcpState): boolean {
    if (state.catalogQueryDef !== undefined && state.disposeCatalogQuery !== undefined) {
      return true
    }
    const registrations = teamRegistrations(this.ctx)
    if (registrations.get(MCP_CATALOG_QUERY_TOOL_NAME) !== undefined) {
      return false
    }
    const toolDef = defineTool({
      name: MCP_CATALOG_QUERY_TOOL_NAME,
      description: 'Browse or search remaining assigned on-demand MCP tool names when a server catalog is truncated. Read-only; use the server loader tool to load selected names.',
      parameters: {
        server: { type: 'string', required: true, description: 'MCP server name from your on-demand catalog.' },
        query: { type: 'string', description: 'Optional case-insensitive substring filter on raw tool name.' },
        offset: { type: 'integer', description: 'Zero-based pagination offset (default 0).' },
        limit: { type: 'integer', description: `Maximum raw tool names per page (default ${DEFAULT_CATALOG_PAGE_LIMIT}, max ${MAX_CATALOG_PAGE_LIMIT}).` },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            server: { type: 'string', required: true },
            totalAssigned: { type: 'integer', required: true },
            totalMatched: { type: 'integer', required: true },
            offset: { type: 'integer', required: true },
            limit: { type: 'integer', required: true },
            hasMore: { type: 'boolean', required: true },
            tools: { type: 'array', required: true, items: { type: 'string' } },
          },
        },
        render: (_args, value) => {
          const v = value as {
            server: string
            totalAssigned: number
            totalMatched: number
            offset: number
            hasMore: boolean
            tools: string[]
          }
          const loaderName = publicToolName(v.server, MCP_LOADER_RAW_NAME)
          const header = `MCP server "${v.server}": showing ${v.tools.length} of ${v.totalMatched} matched (${v.totalAssigned} assigned, offset ${v.offset}${v.hasMore ? ', more available' : ''}).`
          const list = v.tools.length > 0 ? `\n${v.tools.join(', ')}\nLoad selected names with ${loaderName}.` : '\nNo matching assigned tools.'
          return [{ type: 'text', text: `${header}${list}` }]
        },
      },
      execute: async (args, exec) => {
        if (exec.agent !== state.scope) {
          throw new Error(`${MCP_CATALOG_QUERY_TOOL_NAME} is scoped to a single Team Member`)
        }
        const server = typeof args.server === 'string' ? args.server : ''
        const available = this.availableRawNamesForServer(state, server)
        if (available.length === 0) {
          throw new Error(`No assigned on-demand tools are currently available for MCP server "${server}"`)
        }
        const rawQuery = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
        const matched = rawQuery === ''
          ? available
          : available.filter(name => name.toLowerCase().includes(rawQuery))
        const offset = typeof args.offset === 'number' && Number.isFinite(args.offset)
          ? Math.max(0, Math.floor(args.offset))
          : 0
        const limit = typeof args.limit === 'number' && Number.isFinite(args.limit)
          ? Math.min(MAX_CATALOG_PAGE_LIMIT, Math.max(1, Math.floor(args.limit)))
          : DEFAULT_CATALOG_PAGE_LIMIT
        const page = matched.slice(offset, offset + limit)
        return {
          server,
          totalAssigned: available.length,
          totalMatched: matched.length,
          offset,
          limit,
          hasMore: offset + page.length < matched.length,
          tools: page,
        }
      },
    })
    const toolsService = state.agentCtx.get('tools')
    if (toolsService === undefined) return false
    state.catalogQueryDef = toolDef
    state.disposeCatalogQuery = toolsService.register(toolDef)
    return true
  }

  private unmountCatalogQueryTool(state: MemberMcpState): void {
    const dispose = state.disposeCatalogQuery
    delete state.disposeCatalogQuery
    delete state.catalogQueryDef
    try {
      dispose?.()
    } catch {
      // Best-effort cleanup during teardown or sync.
    }
  }

  private liveSubToolDefinition(state: MemberMcpState, active: ActiveMcpTool): ToolDefinition | undefined {
    const registrations = teamRegistrations(this.ctx)
    if (active.mode === 'eager') {
      const eager = state.eagerLoaders.get(active.serverName)
      if (eager === undefined || eager.offered.get(active.rawName) !== active.definition) return undefined
      return registrations.get(active.publicName)
    }
    const nativeLoader = state.nativeLoaders.get(active.serverName)
    const loaderName = publicToolName(active.serverName, MCP_LOADER_RAW_NAME)
    if (nativeLoader === undefined || registrations.get(loaderName) !== nativeLoader) return undefined
    return registrations.get(active.publicName, state.scope)
  }

  private reverifyActive(state: MemberMcpState): void {
    for (const [publicName, entry] of [...state.active]) {
      const assigned = state.assignedByPublic.get(publicName)
      if (
        assigned === undefined
        || assigned.serviceId !== entry.serviceId
        || assigned.grantId !== entry.grantId
        || assigned.serverName !== entry.serverName
        || assigned.rawName !== entry.rawName
      ) {
        state.active.delete(publicName)
        continue
      }
      const live = this.liveSubToolDefinition(state, entry)
      if (live !== entry.definition) {
        state.active.delete(publicName)
      }
    }
  }
}
