/** Manager extra-tool discovery, impact previews, and assignment. @module */

import { createHash, randomUUID } from 'node:crypto'
import { recoveryFor } from './recovery-hints.ts'
import type {
  AgentTeamAgentMember,
  AgentTeamExtraToolGrantsResult,
  AgentTeamExtraToolGrantView,
  AgentTeamManagerExtraToolAvailability,
  AgentTeamManagerExtraToolDiagnosis,
  AgentTeamManagerExtraToolItem,
  AgentTeamManagerExtraToolsChange,
  AgentTeamManagerExtraToolServiceView,
  AgentTeamManagerExtraToolsQuery,
  AgentTeamManagerExtraToolsResult,
  AgentTeamManagerExtraToolsWriteReadback,
  AgentTeamManagerMemberExtraToolsSummary,
  AgentTeamManagerNarrowSharedPreview,
  AgentTeamManagerSubscriptionPreview,
  AgentTeamMemberId,
  AgentTeamMemberServiceSubscription,
} from './types.ts'
import type { MemberExtraToolGrantsInput } from './member-tool-policy.ts'
import { isExtraToolGrantCandidate } from './member-tool-policy.ts'
import type { ManagerExtraToolsContextSummary } from './manager-context.ts'

const DEFAULT_PAGE_LIMIT = 20
const MAX_PAGE_LIMIT = 50
const MAX_DESCRIPTION_CHARS = 180
const MAX_STORED_PREVIEWS = 256
const WEB_SETTINGS_HINT = 'Open Team settings → Extra tools in the Web Client to approve, revoke, or change shared scope.'

const SECRET_PATTERNS: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/i,
  /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{8,}\b/,
  /\bsk-[A-Za-z0-9_-]{12,}\b/,
  /\bAIza[0-9A-Za-z_-]{16,}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:token|secret|password|passwd|api[_-]?key|access[_-]?key)\s*[:=]\s*['"]?[^\s,;'"`]{4,}/i,
]

/** A plugin description is untrusted even when it came from a live registration. */
export function sanitizeExtraToolDescription(raw: string | undefined): {
  readonly description?: string
  readonly descriptionStatus: 'provided' | 'unverified'
} {
  const missing = { descriptionStatus: 'unverified' } as const
  if (!raw || /<\/?[a-zA-Z]|[\u202a-\u202e\u2066-\u2069]/u.test(raw) || SECRET_PATTERNS.some(pattern => pattern.test(raw))) return missing
  const text = raw.replace(/[\u0000-\u001F\u007F\s]+/g, ' ').trim()
  if (!text) return missing
  const description = text.length <= MAX_DESCRIPTION_CHARS
    ? text
    : text.slice(0, MAX_DESCRIPTION_CHARS - 1).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + '…'
  return { description, descriptionStatus: 'provided' }
}

interface StoredPreview {
  readonly kind?: 'selection' | 'stop-keep-current' | undefined
  readonly serviceId?: string | undefined
  readonly memberRef?: AgentTeamMemberId
  readonly previewRef: string
  readonly previewVersion: string
  readonly profileName: string
  readonly configId: string
  readonly grantIds: readonly string[]
}

/**
 * Host-owned in-memory store for non-truncated Manager extra-tool previews
 * (`etp:<uuid>`). Committed request idempotency/collision digests are persisted
 * durably on the ledger operation instead of this volatile cache.
 */
export class ManagerExtraToolPreviewStore {
  private readonly previews = new Map<string, StoredPreview>()
  private readonly cursors = new Map<string, { offset: number; selection: string }>()

  pageOffset(cursor: string | undefined, selection: string): number {
    if (cursor === undefined) return 0
    const page = this.cursors.get(cursor)
    if (page?.selection !== selection) throw new Error('Invalid or stale extraTools cursor. Restart the query.')
    return page.offset
  }

  nextPage(offset: number, selection: string): string {
    const key = randomUUID()
    if (this.cursors.size >= MAX_STORED_PREVIEWS) this.cursors.delete(this.cursors.keys().next().value!)
    this.cursors.set(key, { offset, selection })
    return key
  }

  mintPreview(entry: Omit<StoredPreview, 'previewRef'>): string {
    const previewRef = `etp:${randomUUID()}`
    if (this.previews.size >= MAX_STORED_PREVIEWS) {
      const oldest = this.previews.keys().next().value
      if (oldest !== undefined) this.previews.delete(oldest)
    }
    this.previews.set(previewRef, Object.freeze({
      previewRef,
      ...(entry.kind === undefined ? {} : { kind: entry.kind }),
      ...(entry.serviceId === undefined ? {} : { serviceId: entry.serviceId }),
      ...(entry.memberRef === undefined ? {} : { memberRef: entry.memberRef }),
      previewVersion: entry.previewVersion,
      profileName: entry.profileName,
      configId: entry.configId,
      grantIds: Object.freeze([...entry.grantIds]),
    }))
    return previewRef
  }

  getPreview(previewRef: string): StoredPreview | undefined {
    return this.previews.get(previewRef)
  }
}

/** Build the compact counts-only summary injected into `<team-manager-workspace>`. */
export function buildManagerContextExtraToolsSummary(
  snapshot: AgentTeamExtraToolGrantsResult,
): ManagerExtraToolsContextSummary {
  const approvedNames = new Set(snapshot.grants.map(grant => grant.name))
  const assignableCount = snapshot.grants.filter(grant => grant.source === 'pool-member' && !grant.serviceRetired).length
  const sharedCount = snapshot.grants.filter(grant => grant.source === 'legacy-shared' || grant.source === 'pool-shared').length
  const unavailableCount = snapshot.grants.filter(grantUnavailable).length
  const unapprovedCatalogCount = snapshot.catalog.filter(name => !approvedNames.has(name)).length
  const pendingReapprovalCount = snapshot.members.reduce(
    (sum, member) => sum + (member.pendingReapprovalGrantIds?.length ?? 0),
    0,
  )
  return Object.freeze({
    profileScopeAvailable: snapshot.profileScopeAvailable,
    assignableCount,
    sharedCount,
    unavailableCount,
    unapprovedCatalogCount,
    pendingReapprovalCount,
  })
}

/** Build the per-Member extra-tool count summary for `team_overview(memberRef)`. */
export function buildMemberExtraToolsSummary(
  snapshot: AgentTeamExtraToolGrantsResult,
  memberRef: AgentTeamMemberId,
): AgentTeamManagerMemberExtraToolsSummary {
  const memberSummary = snapshot.members.find(member => member.memberId === memberRef)
  const personalIds = new Set(memberSummary?.personalGrantIds ?? [])
  const subscribedIds = new Set(memberSummary?.subscribedGrantIds ?? [])
  const subscriptionCount = memberSummary?.serviceSubscriptions?.length ?? 0
  const pendingReapprovalCount = memberSummary?.pendingReapprovalGrantIds?.length ?? 0
  let sharedCount = 0
  let directCount = 0
  let unavailableCount = 0
  for (const grant of snapshot.grants) {
    if (grant.source === 'legacy-shared' || grant.source === 'pool-shared') {
      sharedCount += 1
      if (grantUnavailable(grant)) unavailableCount += 1
    } else if (grant.source === 'pool-member' && grant.grantId !== undefined) {
      const isDirect = personalIds.has(grant.grantId)
      const isSubscribed = subscribedIds.has(grant.grantId)
      if (isDirect) directCount += 1
      if ((isDirect || isSubscribed) && grantUnavailable(grant)) unavailableCount += 1
    }
  }
  return Object.freeze({
    profileScopeAvailable: snapshot.profileScopeAvailable,
    sharedCount,
    directCount,
    subscriptionCount,
    pendingReapprovalCount,
    unavailableCount,
  })
}

/** Build the post-write / post-replay Host-authoritative readback for `member_create` / `member_update`. */
export function buildManagerExtraToolsWriteReadback(
  snapshot: AgentTeamExtraToolGrantsResult,
  member: AgentTeamAgentMember,
  effective: MemberExtraToolGrantsInput,
): AgentTeamManagerExtraToolsWriteReadback {
  const catalogSet = new Set([...snapshot.catalog, ...snapshot.grants.filter(g => g.onDemand).map(g => g.name)])
  const memberSummary = snapshot.members.find(entry => entry.memberId === member.memberId)
  const personalCount = memberSummary?.personalGrantIds.length ?? 0
  const subscriptionCount = memberSummary?.serviceSubscriptions?.length ?? 0
  const pendingReapprovalCount = memberSummary?.pendingReapprovalGrantIds?.length ?? 0
  const sharedCount = snapshot.grants.filter(grant => grant.source === 'legacy-shared' || grant.source === 'pool-shared').length
  const effectiveNames = [...new Set([...effective.legacyShared, ...effective.scoped])].sort()
  const unavailableNames = effectiveNames.filter(name => !catalogSet.has(name))
  const note = member.state !== 'enabled'
    ? `Member @${member.handle} is currently '${member.state}', so extra tool grants are inactive until enabled.`
    : !snapshot.profileScopeAvailable
      ? 'Profile scope is unconfirmed; only profile-wide shared grants apply.'
      : unavailableNames.length > 0
        ? `${unavailableNames.length} assigned tool(s) are currently offline/unregistered; they will become available when registered again.`
        : undefined
  return Object.freeze({
    profileScopeAvailable: snapshot.profileScopeAvailable,
    personalCount,
    sharedCount,
    subscriptionCount,
    pendingReapprovalCount,
    unavailableCount: unavailableNames.length,
    effectiveToolNames: Object.freeze(effectiveNames),
    unavailableToolNames: Object.freeze(unavailableNames),
    ...(note === undefined ? {} : { note }),
  })
}

function matchesService(
  item: { readonly name: string; readonly serviceId?: string | undefined },
  serviceFilter: string,
): boolean {
  const needle = serviceFilter.toLowerCase()
  if (item.serviceId !== undefined && item.serviceId.toLowerCase() === needle) return true
  const lowerName = item.name.toLowerCase()
  // Name matching is only a search aid. It cannot establish service identity.
  return lowerName === needle
    || lowerName.startsWith(`mcp__${needle}__`)
    || (needle.startsWith('mcp__') && needle.endsWith('__*') && lowerName.startsWith(needle.slice(0, -1)))
    || lowerName.startsWith(`${needle}_`)
    || lowerName.startsWith(`${needle}.`)
    || lowerName.startsWith(`${needle}:`)
    || lowerName.startsWith(`${needle}-`)
    || lowerName.startsWith(`${needle}/`)
}

function grantUnavailable(grant: AgentTeamExtraToolGrantView): boolean {
  return !!grant.serviceRetired || (!grant.registered && !grant.onDemand)
}

function availabilityForGrant(
  grant: AgentTeamExtraToolGrantView,
  profileScopeAvailable: boolean,
): AgentTeamManagerExtraToolAvailability {
  if (grant.isBaseline && grant.source !== 'legacy-shared') return 'blocked-by-baseline'
  if (grant.source === 'pool-member' && !profileScopeAvailable) return 'profile-scope-unavailable'
  if (grant.serviceRetired) return 'service-retired'
  if (grant.onDemand) return 'on-demand'
  if (!grant.registered) return 'offline'
  return 'available'
}

export interface ManagerExtraToolsQueryContext {
  readonly snapshot: AgentTeamExtraToolGrantsResult
  readonly descriptions: ReadonlyMap<string, string | undefined>
  readonly baselineNames: ReadonlySet<string>
  readonly previews: ManagerExtraToolPreviewStore
  readonly getMember: (memberRef: AgentTeamMemberId) => AgentTeamAgentMember | undefined
}

/**
 * Execute a bounded Manager extra-tools query, diagnosis, or narrow-shared preview.
 * Strictly read-only: never mutates settings or ledger state.
 */
export function queryManagerExtraTools(
  query: AgentTeamManagerExtraToolsQuery,
  fallbackMemberRef: AgentTeamMemberId | undefined,
  context: ManagerExtraToolsQueryContext,
): AgentTeamManagerExtraToolsResult {
  const { snapshot, descriptions, baselineNames, previews, getMember } = context
  if (fallbackMemberRef && query.memberRef && query.memberRef !== fallbackMemberRef) {
    throw new Error('Conflicting memberRef values in team_overview and extraTools')
  }
  const targetMemberRef = query.memberRef ?? fallbackMemberRef
  const targetMember = targetMemberRef === undefined ? undefined : getMember(targetMemberRef)
  if (targetMemberRef !== undefined && targetMember === undefined) {
    throw new Error(`unknown Member '${targetMemberRef}'`)
  }
  const limit = query.limit ?? DEFAULT_PAGE_LIMIT
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT) {
    throw new Error(`extraTools limit must be an integer between 1 and ${MAX_PAGE_LIMIT}`)
  }
  const filter = query.filter ?? 'all'
  const serviceFilter = query.service?.trim()
  const keyword = query.query?.trim().toLowerCase()

  const memberSummary = targetMemberRef === undefined
    ? undefined
    : snapshot.members.find(entry => entry.memberId === targetMemberRef)
  const memberPersonalIds = new Set(memberSummary?.personalGrantIds ?? [])
  const memberSubscribedIds = new Set(memberSummary?.subscribedGrantIds ?? [])
  const memberPendingIds = new Set(memberSummary?.pendingReapprovalGrantIds ?? [])

  const approvedNames = new Set(snapshot.grants.map(grant => grant.name))
  const allItems: AgentTeamManagerExtraToolItem[] = []

  for (const grant of snapshot.grants) {
    const isShared = grant.source === 'legacy-shared' || grant.source === 'pool-shared'
    const isDirect = grant.source === 'pool-member' && grant.grantId !== undefined && memberPersonalIds.has(grant.grantId)
    const isSubscribed = grant.source === 'pool-member' && grant.grantId !== undefined && memberSubscribedIds.has(grant.grantId)
    const isPendingReapproval = grant.source === 'pool-member' && grant.grantId !== undefined && memberPendingIds.has(grant.grantId)
    const assignedToMember = targetMemberRef === undefined
      ? undefined
      : (targetMember?.state === 'enabled' && !grant.serviceRetired && (isShared || isDirect || isSubscribed))
    const desc: { readonly description?: string; readonly descriptionStatus: 'provided' | 'unverified' } = grant.registered
      ? sanitizeExtraToolDescription(descriptions.get(grant.name))
      : Object.freeze({ descriptionStatus: 'unverified' as const })
    const source = isShared
      ? grant.source
      : isDirect
        ? 'direct' as const
        : isSubscribed
          ? 'subscribed' as const
          : isPendingReapproval
            ? 'pending-reapproval' as const
            : 'assignable' as const
    allItems.push(Object.freeze({
      name: grant.name,
      ...(isShared || grant.serviceRetired || grant.isBaseline || grant.grantId === undefined ? {} : { grantRef: grant.grantId }),
      ...(grant.approvedRevision === undefined ? {} : { approvedRevision: grant.approvedRevision }),
      source,
      availability: availabilityForGrant(grant, snapshot.profileScopeAvailable),
      ...(assignedToMember === undefined ? {} : { assignedToMember }),
      ...(desc.description === undefined ? {} : { description: desc.description }),
      descriptionStatus: desc.descriptionStatus,
      ...(grant.serviceId === undefined ? {} : { serviceId: grant.serviceId }),
      ...(grant.rawName === undefined ? {} : { rawName: grant.rawName }),
      assignedMemberCount: grant.assignedMemberIds.length,
    }))
  }

  for (const catalogName of snapshot.catalog) {
    if (approvedNames.has(catalogName)) continue
    allItems.push(Object.freeze({
      name: catalogName,
      source: 'unapproved' as const,
      availability: 'unapproved' as const,
      ...(targetMemberRef === undefined ? {} : { assignedToMember: false }),
      descriptionStatus: 'unverified' as const,
      assignedMemberCount: 0,
    }))
  }

  allItems.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))

  const matched = allItems.filter(item => {
    if (filter === 'assignable' && item.grantRef === undefined) return false
    if (filter === 'assigned' && item.assignedToMember !== true) return false
    if (filter === 'shared' && item.source !== 'legacy-shared' && item.source !== 'pool-shared') return false
    if (filter === 'subscribed' && item.source !== 'subscribed') return false
    if (filter === 'pending-reapproval' && item.source !== 'pending-reapproval') return false
    if (filter === 'unavailable' && item.availability !== 'offline' && item.availability !== 'service-retired') return false
    if (filter === 'unapproved' && item.source !== 'unapproved') return false
    if (serviceFilter !== undefined && serviceFilter !== '' && !matchesService(item, serviceFilter)) return false
    if (keyword !== undefined && keyword !== '') {
      const inName = item.name.toLowerCase().includes(keyword)
      const inDesc = item.description?.toLowerCase().includes(keyword) ?? false
      if (!inName && !inDesc) return false
    }
    return true
  })

  // A page may finish a bulk preview only for the exact result set seen so far.
  const selection = createHash('sha256').update(JSON.stringify([
    snapshot.settingsFence, targetMemberRef, filter, serviceFilter, keyword, matched,
  ])).digest('base64url')
  const offset = previews.pageOffset(query.cursor, selection)
  const page = matched.slice(offset, offset + limit)
  const truncated = offset + page.length < matched.length
  const nextCursor = truncated ? previews.nextPage(offset + page.length, selection) : undefined

  const matchedAssignableGrantIds = matched
    .filter(item => item.grantRef !== undefined)
    .map(item => item.grantRef!)
    .sort()

  // Only mint a matchedSelectionRef when the entire matched set is visible (not truncated)
  // and profile scope + settingsFence are available.
  const matchedSelectionRef = !truncated
    && snapshot.profileScopeAvailable
    && snapshot.profileName !== undefined
    && snapshot.settingsFence !== undefined
    && matchedAssignableGrantIds.length > 0
    ? previews.mintPreview({
      kind: 'selection',
      ...(targetMemberRef === undefined ? {} : { memberRef: targetMemberRef }),
      previewVersion: snapshot.settingsFence,
      profileName: snapshot.profileName,
      configId: snapshot.configId,
      grantIds: matchedAssignableGrantIds,
    })
    : undefined

  const diagnosis = query.diagnoseTool === undefined
    ? undefined
    : diagnoseManagerExtraTool(query.diagnoseTool, targetMember, snapshot, baselineNames)

  const narrowSharedPreview = query.previewNarrowShared === undefined
    ? undefined
    : buildNarrowSharedPreview(query.previewNarrowShared, snapshot, getMember)

  const subscriptionPreview = query.previewSubscription === undefined
    ? undefined
    : buildSubscriptionPreview(query.previewSubscription, targetMember, snapshot, previews)

  const memberSubsByService = new Map((memberSummary?.serviceSubscriptions ?? []).map(sub => [sub.serviceId, sub]))
  const services: AgentTeamManagerExtraToolServiceView[] = (snapshot.mcpServices ?? []).map(svc => {
    const approvedAssignableCount = snapshot.grants.filter(
      grant => grant.source === 'pool-member' && !grant.serviceRetired && grant.serviceId === svc.serviceId,
    ).length
    const memberSub = memberSubsByService.get(svc.serviceId)
    const pendingCount = targetMemberRef === undefined
      ? undefined
      : snapshot.grants.filter(
        grant => grant.source === 'pool-member'
          && grant.serviceId === svc.serviceId
          && grant.grantId !== undefined
          && memberPendingIds.has(grant.grantId),
      ).length
    return Object.freeze({
      serviceId: svc.serviceId,
      serverName: svc.serverName,
      active: svc.active,
      ...(svc.retiredRevision === undefined ? {} : { retiredRevision: svc.retiredRevision }),
      approvedAssignableCount,
      ...(targetMemberRef === undefined ? {} : { subscribedByMember: memberSub !== undefined }),
      ...(memberSub === undefined ? {} : { confirmedRevision: memberSub.confirmedRevision }),
      ...(pendingCount === undefined ? {} : { pendingReapprovalCount: pendingCount }),
    })
  })

  const contextCounts = buildManagerContextExtraToolsSummary(snapshot)
  const note = !snapshot.profileScopeAvailable
    ? 'Profile scope is unconfirmed; per-Member extra-tool assignment is unavailable until the Host runs with a confirmed profileContext. Current shared grants remain visible.'
    : matched.length === 0 && diagnosis === undefined && narrowSharedPreview === undefined && subscriptionPreview === undefined
      ? 'No matching extra tools found. If the tool is not registered or not approved yet, ask the Human to check registration and approve it in Web Team settings.'
      : truncated
        ? `Result truncated (${page.length} of ${matched.length} shown). Narrow the service/query or continue with cursor '${nextCursor}' before selecting all matches.`
        : undefined

  return Object.freeze({
    profileScopeAvailable: snapshot.profileScopeAvailable,
    ...(snapshot.profileName === undefined ? {} : { profileName: snapshot.profileName }),
    ...(snapshot.settingsFence === undefined ? {} : { previewVersion: snapshot.settingsFence }),
    ...(matchedSelectionRef === undefined ? {} : { matchedSelectionRef }),
    matchedAssignableCount: matchedAssignableGrantIds.length,
    totalMatched: matched.length,
    returnedCount: page.length,
    truncated,
    ...(nextCursor === undefined ? {} : { nextCursor }),
    counts: Object.freeze({
      assignable: contextCounts.assignableCount,
      shared: contextCounts.sharedCount,
      unavailable: contextCounts.unavailableCount,
      unapproved: contextCounts.unapprovedCatalogCount,
    }),
    items: Object.freeze(page),
    ...(services.length === 0 ? {} : { services: Object.freeze(services) }),
    ...(diagnosis === undefined ? {} : { diagnosis }),
    ...(narrowSharedPreview === undefined ? {} : { narrowSharedPreview }),
    ...(subscriptionPreview === undefined ? {} : { subscriptionPreview }),
    ...(note === undefined ? {} : { note }),
  })
}

function diagnoseManagerExtraTool(
  rawToolName: string,
  member: AgentTeamAgentMember | undefined,
  snapshot: AgentTeamExtraToolGrantsResult,
  baselineNames: ReadonlySet<string>,
): AgentTeamManagerExtraToolDiagnosis {
  const toolName = rawToolName.trim()
  if (toolName === '') throw new Error('diagnoseTool must be a non-empty tool name')
  const base = {
    toolName,
    ...(member === undefined ? {} : { memberRef: member.memberId }),
  }

  if (!isExtraToolGrantCandidate(toolName)) {
    return Object.freeze({
      ...base,
      usable: false,
      status: 'blocked-by-protected' as const,
      reasons: Object.freeze([`'${toolName}' is a protected Team or Manager tool name and cannot be assigned as an extra tool.`]),
      nextStep: 'Manage standard Team/Member capabilities separately; protected Team tools are never extra-tool grants.',
    })
  }

  const grant = snapshot.grants.find(entry => entry.name === toolName)
  const inCatalog = snapshot.catalog.includes(toolName)

  if (baselineNames.has(toolName) && grant?.source !== 'legacy-shared') {
    return Object.freeze({
      ...base,
      usable: false,
      status: 'blocked-by-baseline' as const,
      reasons: Object.freeze([`'${toolName}' is a standard preset baseline tool, not an assignable extra tool.`]),
      nextStep: 'Adjust standard tool access through capabilities.tools.allow rather than extra tool grants.',
    })
  }

  if (member !== undefined && member.state !== 'enabled') {
    return Object.freeze({
      ...base,
      usable: false,
      status: 'member-not-enabled' as const,
      reasons: Object.freeze([`Member @${member.handle} is currently '${member.state}', so extra tool grants are inactive.`]),
      nextStep: member.state === 'suspended'
        ? 'Resume the Member if it should become active again.'
        : 'Archived/inactive Members cannot receive or run extra tools.',
    })
  }

  if (grant === undefined) {
    if (inCatalog) {
      return Object.freeze({
        ...base,
        usable: false,
        status: 'unapproved' as const,
        reasons: Object.freeze([`'${toolName}' is registered in the Host catalog but has not been approved by the Human in this profile.`]),
        nextStep: WEB_SETTINGS_HINT,
      })
    }
    return Object.freeze({
      ...base,
      usable: false,
      status: 'not-found' as const,
      reasons: Object.freeze([`'${toolName}' is neither approved in this profile nor currently registered in the Host discovery catalog.`]),
      nextStep: 'Verify the tool name and ensure its plugin or MCP server is connected, then approve it in Web Team settings.',
    })
  }

  if (grant.serviceRetired) {
    return Object.freeze({
      ...base,
      usable: false,
      status: 'service-retired' as const,
      reasons: Object.freeze([`'${toolName}' belongs to retired MCP service '${grant.serviceId}'. Its assignments are inactive.`]),
      nextStep: 'Confirm attribution or re-approve under the rebuilt service in Web Team settings, then review the new assignments.',
    })
  }
  const readiness = grant.onDemand ? 'available to load on demand' : 'currently registered'
  if (grant.source === 'legacy-shared' || grant.source === 'pool-shared') {
    if (grantUnavailable(grant)) {
      return Object.freeze({
        ...base,
        usable: false,
        status: 'offline' as const,
        reasons: Object.freeze([`'${toolName}' is approved as ${grant.source}, but the tool is currently offline/unregistered.`]),
        nextStep: 'Reconnect or restart the tool provider/MCP server; the shared approval stays intact.',
      })
    }
    return Object.freeze({
      ...base,
      usable: true,
      status: 'usable-shared' as const,
      reasons: Object.freeze([`'${toolName}' is approved as ${grant.source} and ${readiness}, so every enabled Member can use it.`]),
      nextStep: 'No assignment needed. To narrow it to specific Members, preview impact and change shared scope in Web Team settings.',
    })
  }

  // pool-member
  if (!snapshot.profileScopeAvailable) {
    return Object.freeze({
      ...base,
      usable: false,
      status: 'profile-scope-unavailable' as const,
      reasons: Object.freeze(['The Host has no confirmed profileContext, so per-Member grants cannot be resolved or assigned.']),
      nextStep: 'Start the Host with a confirmed profile before assigning per-Member extra tools.',
    })
  }

  if (member !== undefined) {
    const memberSummary = snapshot.members.find(entry => entry.memberId === member.memberId)
    const isDirect = grant.grantId !== undefined && (memberSummary?.personalGrantIds.includes(grant.grantId) ?? false)
    const isSubscribed = grant.grantId !== undefined && (memberSummary?.subscribedGrantIds?.includes(grant.grantId) ?? false)
    const isPending = grant.grantId !== undefined && (memberSummary?.pendingReapprovalGrantIds?.includes(grant.grantId) ?? false)
    if (isPending) {
      return Object.freeze({
        ...base,
        usable: false,
        status: 'pending-reapproval' as const,
        reasons: Object.freeze([`'${toolName}' (${grant.grantId}) was re-approved or converted after @${member.handle}'s service subscription confirmation, so the old subscription skips it.`]),
        nextStep: `Either assign grantRef '${grant.grantId}' individually via member_update(mode: 'add'), or preview and re-confirm the subscription to '${grant.serviceId}' via member_update(mode: 'reconfirm-subscription').`,
      })
    }
    if (!isDirect && !isSubscribed) {
      return Object.freeze({
        ...base,
        usable: false,
        status: 'not-assigned' as const,
        reasons: Object.freeze([`'${toolName}' is approved in the assignable pool (${grant.grantId}), but not assigned to @${member.handle}.`]),
        nextStep: `Assign grantRef '${grant.grantId}' to ${member.memberId} via member_update after confirming scope if needed.`,
      })
    }
    if (grantUnavailable(grant)) {
      return Object.freeze({
        ...base,
        usable: false,
        status: 'offline' as const,
        reasons: Object.freeze([`'${toolName}' is ${isDirect ? 'assigned directly' : 'granted via service subscription'} to @${member.handle} (${grant.grantId}), but currently offline/unregistered.`]),
        nextStep: 'Reconnect or restart the tool provider/MCP server; the Member keeps the assignment and will pick it up on the next turn once online.',
      })
    }
    if (!isDirect && isSubscribed) {
      return Object.freeze({
        ...base,
        usable: true,
        status: 'usable-subscribed' as const,
        reasons: Object.freeze([`'${toolName}' is granted to @${member.handle} via active service subscription '${grant.serviceId}' (${grant.grantId}) and ${readiness}.`]),
        nextStep: 'Ready for use on the Member’s next turn.',
      })
    }
    return Object.freeze({
      ...base,
      usable: true,
      status: 'usable-direct' as const,
      reasons: Object.freeze([`'${toolName}' is assigned directly to @${member.handle} (${grant.grantId}) and ${readiness}.`]),
      nextStep: 'Ready for use on the Member’s next turn.',
    })
  }

  if (grantUnavailable(grant)) {
    return Object.freeze({
      ...base,
      usable: false,
      status: 'offline' as const,
      reasons: Object.freeze([`'${toolName}' is approved in the assignable pool (${grant.grantId}), but currently offline/unregistered.`]),
      nextStep: 'Reconnect the tool provider/MCP server.',
    })
  }
  return Object.freeze({
    ...base,
    usable: true,
    status: 'usable-direct' as const,
    reasons: Object.freeze([`'${toolName}' is approved in the assignable pool (${grant.grantId}), ${readiness}, and assigned to ${grant.assignedMemberIds.length} Member(s).`]),
    nextStep: 'Pass memberRef to check or assign this tool for a specific Member.',
  })
}

function buildNarrowSharedPreview(
  input: NonNullable<AgentTeamManagerExtraToolsQuery['previewNarrowShared']>,
  snapshot: AgentTeamExtraToolGrantsResult,
  getMember: (memberRef: AgentTeamMemberId) => AgentTeamAgentMember | undefined,
): AgentTeamManagerNarrowSharedPreview {
  const retainSet = new Set(input.targetMemberRefs)
  for (const ref of retainSet) {
    const member = getMember(ref)
    if (member === undefined || member.state === 'archived' || member.state === 'inactive') {
      throw new Error(`previewNarrowShared target '${ref}' is not an active or suspended Member`)
    }
  }
  const shared = new Map(snapshot.grants
    .filter(grant => grant.source === 'legacy-shared' || grant.source === 'pool-shared')
    .map(grant => [grant.name, grant]))
  const names = input.toolNames?.length ? [...new Set(input.toolNames)] : [...shared.keys()]
  for (const name of names) {
    if (!shared.has(name)) throw new Error(`'${name}' is not currently a shared extra tool in this profile`)
  }
  const tools = names.slice(0, DEFAULT_PAGE_LIMIT).map(name => {
    const grant = shared.get(name)!
    return {
      name, source: grant.source as 'legacy-shared' | 'pool-shared',
      registered: grant.registered, isBaseline: grant.isBaseline,
      ...(grant.onDemand ? { onDemand: true } : {}),
    }
  })

  // One retention decision applies to the entire selection. Never repeat
  // the Member directory for every tool in a large shared pool.
  const members = (retain: boolean) => snapshot.members
    .filter(member => retainSet.has(member.memberId) === retain)
    .slice(0, DEFAULT_PAGE_LIMIT)
    .map(member => ({
      memberRef: member.memberId, handle: member.handle,
      workspaceIds: member.workspaceIds.slice(0, DEFAULT_PAGE_LIMIT),
    }))
  const retainMembers = members(true)
  const losingMembers = members(false)
  const truncated = names.length > tools.length
    || retainMembers.length + losingMembers.length < snapshot.members.length
    || snapshot.members.some(member => member.workspaceIds.length > DEFAULT_PAGE_LIMIT)
  return Object.freeze({
    ...(snapshot.settingsFence === undefined ? {} : { previewVersion: snapshot.settingsFence }),
    tools, retainMembers, losingMembers, truncated,
    toolCount: names.length, retainCount: retainSet.size, loseCount: snapshot.members.length - retainSet.size,
    webActionHint: `Manager cannot change shared scope. Confirm target Members with the Human, then convert shared tools to per-Member in Web Team settings (${WEB_SETTINGS_HINT})`,
  })
}

function buildSubscriptionPreview(
  input: NonNullable<AgentTeamManagerExtraToolsQuery['previewSubscription']>,
  targetMember: AgentTeamAgentMember | undefined,
  snapshot: AgentTeamExtraToolGrantsResult,
  previews: ManagerExtraToolPreviewStore,
): AgentTeamManagerSubscriptionPreview {
  if (input.action !== 'stop-keep-current' && input.excludeToolNames !== undefined) {
    throw new Error(`previewSubscription action '${input.action}' does not accept excludeToolNames; use 'stop-keep-current' to convert a subscription to a fixed list`)
  }
  const service = (snapshot.mcpServices ?? []).find(entry => entry.serviceId === input.serviceId)
  if (service === undefined) {
    throw new Error(`unknown MCP serviceId '${input.serviceId}' in this profile`)
  }
  const memberSummary = targetMember === undefined
    ? undefined
    : snapshot.members.find(entry => entry.memberId === targetMember.memberId)
  const existingSub = memberSummary?.serviceSubscriptions?.find(sub => sub.serviceId === input.serviceId)
  const directIds = new Set(memberSummary?.personalGrantIds ?? [])
  const subscribedIds = new Set(memberSummary?.subscribedGrantIds ?? [])
  const pendingIds = new Set(memberSummary?.pendingReapprovalGrantIds ?? [])
  const serviceGrants = snapshot.grants.filter(
    grant => grant.source === 'pool-member' && grant.serviceId === input.serviceId && grant.grantId !== undefined,
  )
  const nextRevision = snapshot.poolRevision ?? 0

  if (input.action === 'subscribe') {
    if (!service.active) {
      throw new Error(`MCP service '${input.serviceId}' (${service.serverName}) is retired and cannot be subscribed to`)
    }
    if (existingSub !== undefined) {
      throw new Error(`Member '${targetMember!.memberId}' is already subscribed to '${input.serviceId}'. ${recoveryFor('mcp_already_subscribed').sentence({})}`)
    }
    const added = serviceGrants.filter(grant => !directIds.has(grant.grantId!))
    const kept = serviceGrants.filter(grant => directIds.has(grant.grantId!))
    const offlineKeptCount = [...kept, ...added].filter(grantUnavailable).length
    return Object.freeze({
      ...(snapshot.settingsFence === undefined ? {} : { previewVersion: snapshot.settingsFence }),
      action: 'subscribe' as const,
      serviceId: service.serviceId,
      serverName: service.serverName,
      active: service.active,
      ...(targetMember === undefined ? {} : { memberRef: targetMember.memberId }),
      nextConfirmedRevision: nextRevision,
      keptCount: kept.length,
      offlineKeptCount,
      addedCount: added.length,
      removedCount: 0,
      keptTools: Object.freeze(kept.slice(0, DEFAULT_PAGE_LIMIT).map(grant => grant.name)),
      addedTools: Object.freeze(added.slice(0, DEFAULT_PAGE_LIMIT).map(grant => grant.name)),
      removedTools: Object.freeze([]),
      futureFollowAfterChange: true,
      confirmationWarning: `Subscribing to verified service '${service.serverName}' (${service.serviceId}) grants its ${serviceGrants.length} currently approved assignable tool(s) AND future first-approved tools from this service, including write operations. Revoked-and-reapproved tools are skipped until re-confirmed. Confirm continuous authorization with the Human before writing.`,
    })
  }

  if (targetMember === undefined) {
    throw new Error(`previewSubscription action '${input.action}' requires memberRef`)
  }
  if (existingSub === undefined) {
    throw new Error(`Member '${targetMember.memberId}' is not currently subscribed to service '${input.serviceId}'`)
  }

  if (input.action === 'reconfirm') {
    if (!service.active) {
      throw new Error(`MCP service '${input.serviceId}' (${service.serverName}) is retired and cannot be re-confirmed`)
    }
    const pending = serviceGrants.filter(grant => pendingIds.has(grant.grantId!))
    const kept = serviceGrants.filter(grant => subscribedIds.has(grant.grantId!) || directIds.has(grant.grantId!))
    const offlineKeptCount = [...kept, ...pending].filter(grantUnavailable).length
    return Object.freeze({
      ...(snapshot.settingsFence === undefined ? {} : { previewVersion: snapshot.settingsFence }),
      action: 'reconfirm' as const,
      serviceId: service.serviceId,
      serverName: service.serverName,
      active: service.active,
      memberRef: targetMember.memberId,
      currentConfirmedRevision: existingSub.confirmedRevision,
      nextConfirmedRevision: nextRevision,
      keptCount: kept.length,
      offlineKeptCount,
      addedCount: pending.length,
      removedCount: 0,
      keptTools: Object.freeze(kept.slice(0, DEFAULT_PAGE_LIMIT).map(grant => grant.name)),
      addedTools: Object.freeze(pending.slice(0, DEFAULT_PAGE_LIMIT).map(grant => grant.name)),
      removedTools: Object.freeze([]),
      futureFollowAfterChange: true,
      confirmationWarning: `Re-confirming '${service.serverName}' (${service.serviceId}) advances confirmedRevision from ${existingSub.confirmedRevision} to ${nextRevision}, adding ${pending.length} pending re-approved tool(s) known in this preview. Future revocations and re-approvals will still be skipped until re-confirmed again.`,
    })
  }

  if (input.action === 'remove-group') {
    const removed = serviceGrants.filter(grant => subscribedIds.has(grant.grantId!) || directIds.has(grant.grantId!))
    return Object.freeze({
      ...(snapshot.settingsFence === undefined ? {} : { previewVersion: snapshot.settingsFence }),
      action: 'remove-group' as const,
      serviceId: service.serviceId,
      serverName: service.serverName,
      active: service.active,
      memberRef: targetMember.memberId,
      currentConfirmedRevision: existingSub.confirmedRevision,
      keptCount: 0,
      offlineKeptCount: 0,
      addedCount: 0,
      removedCount: removed.length,
      keptTools: Object.freeze([]),
      addedTools: Object.freeze([]),
      removedTools: Object.freeze(removed.slice(0, DEFAULT_PAGE_LIMIT).map(grant => grant.name)),
      futureFollowAfterChange: false,
      confirmationWarning: `Removing service group '${service.serverName}' (${service.serviceId}) unsubscribes @${targetMember.handle} AND removes all ${removed.length} personal/subscribed tool(s) from this service (shared tools stay unaffected). Future approvals will not be followed.`,
    })
  }

  // action === 'stop-keep-current'
  const excludeNames = new Set((input.excludeToolNames ?? []).map(name => name.trim()).filter(name => name.length > 0))
  const sharedNames = new Set(
    snapshot.grants
      .filter(grant => grant.source === 'legacy-shared' || grant.source === 'pool-shared')
      .map(grant => grant.name),
  )
  const sharedBlockers = [...excludeNames].filter(name => sharedNames.has(name)).sort()
  const currentServiceGrants = serviceGrants.filter(grant => subscribedIds.has(grant.grantId!) || directIds.has(grant.grantId!))
  for (const name of excludeNames) {
    if (!sharedNames.has(name) && !currentServiceGrants.some(grant => grant.name === name)) {
      throw new Error(`cannot exclude '${name}' outside the Member's current service grants`)
    }
  }
  const kept = currentServiceGrants.filter(grant => !excludeNames.has(grant.name))
  const removed = currentServiceGrants.filter(grant => excludeNames.has(grant.name))
  const offlineKeptCount = kept.filter(grantUnavailable).length
  const keptGrantIds = kept.map(grant => grant.grantId!).sort()
  const previewRef = sharedBlockers.length === 0
    && snapshot.profileScopeAvailable
    && snapshot.profileName !== undefined
    && snapshot.settingsFence !== undefined
    ? previews.mintPreview({
      kind: 'stop-keep-current',
      serviceId: service.serviceId,
      memberRef: targetMember.memberId,
      previewVersion: snapshot.settingsFence,
      profileName: snapshot.profileName,
      configId: snapshot.configId,
      grantIds: keptGrantIds,
    })
    : undefined

  const confirmationWarning = sharedBlockers.length > 0
    ? `Cannot exclude profile-wide shared tool(s) [${sharedBlockers.join(', ')}] per Member. Ask the Human to narrow shared scope in Web Team settings first (${WEB_SETTINGS_HINT}).`
    : `Stops following '${service.serverName}' (${service.serviceId}) and converts @${targetMember.handle} to a fixed direct list of ${kept.length} tool(s)${offlineKeptCount > 0 ? ` (preserving ${offlineKeptCount} currently offline)` : ''}${removed.length > 0 ? `, removing ${removed.length} excluded tool(s)` : ''}. Future first-approved tools from this service will NO LONGER be added automatically.`

  return Object.freeze({
    ...(snapshot.settingsFence === undefined ? {} : { previewVersion: snapshot.settingsFence }),
    ...(previewRef === undefined ? {} : { previewRef }),
    action: 'stop-keep-current' as const,
    serviceId: service.serviceId,
    serverName: service.serverName,
    active: service.active,
    memberRef: targetMember.memberId,
    currentConfirmedRevision: existingSub.confirmedRevision,
    keptCount: kept.length,
    offlineKeptCount,
    addedCount: 0,
    removedCount: removed.length,
    keptTools: Object.freeze(kept.slice(0, DEFAULT_PAGE_LIMIT).map(grant => grant.name)),
    addedTools: Object.freeze([]),
    removedTools: Object.freeze(removed.slice(0, DEFAULT_PAGE_LIMIT).map(grant => grant.name)),
    ...(sharedBlockers.length === 0 ? {} : { sharedBlockers: Object.freeze(sharedBlockers) }),
    futureFollowAfterChange: false,
    confirmationWarning,
  })
}

export type ManagerExtraToolsWriteDigestInput =
  | {
      readonly action: 'create'
      readonly workspaceId: string
      readonly handle: string
      readonly description: string
      readonly model: { readonly provider: string; readonly model: string; readonly reasoningEffort?: string | undefined }
      readonly capabilities?: {
        readonly tools?: { readonly allow?: readonly string[] | undefined } | undefined
        readonly skills?: { readonly allow?: readonly string[] | undefined } | undefined
      } | undefined
      readonly extraTools: AgentTeamManagerExtraToolsChange
    }
  | {
      readonly action: 'update'
      readonly memberRef: AgentTeamMemberId
      readonly description?: string | undefined
      readonly model?: { readonly provider: string; readonly model: string; readonly reasoningEffort?: string | undefined } | undefined
      readonly capabilities?: {
        readonly tools?: { readonly allow?: readonly string[] | undefined } | undefined
        readonly skills?: { readonly allow?: readonly string[] | undefined } | undefined
      } | null | undefined
      readonly extraTools: AgentTeamManagerExtraToolsChange
    }

function canonicalModel(
  model: { readonly provider: string; readonly model: string; readonly reasoningEffort?: string | undefined } | undefined,
): unknown {
  if (model === undefined) return null
  return {
    provider: model.provider,
    model: model.model,
    reasoningEffort: model.reasoningEffort ?? null,
  }
}

function canonicalCapabilities(
  capabilities: {
    readonly tools?: { readonly allow?: readonly string[] | undefined } | undefined
    readonly skills?: { readonly allow?: readonly string[] | undefined } | undefined
  } | null | undefined,
): unknown {
  if (capabilities === undefined) return 'absent'
  if (capabilities === null) return 'clear'
  return {
    tools: capabilities.tools === undefined
      ? null
      : { allow: capabilities.tools.allow === undefined ? null : [...capabilities.tools.allow] },
    skills: capabilities.skills === undefined
      ? null
      : { allow: capabilities.skills.allow === undefined ? null : [...capabilities.skills.allow] },
  }
}

function canonicalExtraToolsChange(change: AgentTeamManagerExtraToolsChange): unknown {
  const raw = change as {
    readonly mode: string
    readonly grantRefs?: readonly string[] | undefined
    readonly previewRef?: string | undefined
    readonly serviceId?: string | undefined
    readonly excludeToolNames?: readonly string[] | undefined
    readonly previewVersion?: string | undefined
  }
  return {
    mode: raw.mode,
    grantRefs: raw.grantRefs === undefined ? null : [...new Set(raw.grantRefs)].sort(),
    previewRef: raw.previewRef ?? null,
    serviceId: raw.serviceId ?? null,
    excludeToolNames: raw.excludeToolNames === undefined ? null : [...new Set(raw.excludeToolNames.map(name => name.trim()).filter(Boolean))].sort(),
    previewVersion: raw.previewVersion ?? null,
  }
}

/**
 * Compute a compact, durable SHA-256 digest of all comparable Manager write
 * parameters for requests that include `extraTools`. Persisted on the ledger
 * operation so retries work across restarts and preview-store evictions without
 * keeping large grant lists in the ledger.
 */
export function digestManagerExtraToolsRequest(input: ManagerExtraToolsWriteDigestInput): string {
  const payload = input.action === 'create'
    ? {
        action: 'create',
        workspaceId: input.workspaceId,
        handle: input.handle.trim(),
        description: input.description.trim(),
        model: canonicalModel(input.model),
        capabilities: canonicalCapabilities(input.capabilities),
        extraTools: canonicalExtraToolsChange(input.extraTools),
      }
    : {
        action: 'update',
        memberRef: input.memberRef,
        description: input.description === undefined ? null : input.description.trim(),
        model: canonicalModel(input.model),
        capabilities: canonicalCapabilities(input.capabilities),
        extraTools: canonicalExtraToolsChange(input.extraTools),
      }
  return `sha256:${createHash('sha256').update(JSON.stringify(payload)).digest('hex')}`
}

export interface ResolveManagerExtraToolsWriteInput {
  readonly action: 'create' | 'update'
  readonly targetMemberRef?: AgentTeamMemberId | undefined
  readonly change: AgentTeamManagerExtraToolsChange
  readonly currentPersonalGrantIds: readonly string[]
  readonly currentServiceSubscriptions: readonly AgentTeamMemberServiceSubscription[]
  readonly snapshot: AgentTeamExtraToolGrantsResult
  readonly previews: ManagerExtraToolPreviewStore
}

/**
 * Resolve a new (non-replay) Manager `extraTools` change into exact
 * `extraToolGrantIds` and/or `serviceSubscriptions` for `addMemberInternal` /
 * `updateMemberInternal`, enforcing:
 * - profileContext availability and readable Host settings fence
 * - mandatory `previewVersion` freshness for all modes
 * - `previewRef` target Member binding (when bound) and profile/config/version match
 * - strict `clear` validation (clears both direct grants and subscriptions, never shared)
 * - strict `remove` validation (rejects unknown / non-removable grant IDs)
 * - explicit verified service subscription modes (`subscribe`, `reconfirm-subscription`,
 *   `unsubscribe-keep-current`, `unsubscribe-remove`)
 */
export function resolveManagerExtraToolsWrite(input: ResolveManagerExtraToolsWriteInput): {
  readonly extraToolGrantIds?: readonly string[] | undefined
  readonly serviceSubscriptions?: readonly AgentTeamMemberServiceSubscription[] | undefined
  readonly expectedSettingsFence: string
} {
  const { action, targetMemberRef, change, currentPersonalGrantIds, currentServiceSubscriptions, snapshot, previews } = input
  const mode = (change as { readonly mode: string }).mode
  const validModes = new Set([
    'add', 'remove', 'replace', 'clear',
    'subscribe', 'reconfirm-subscription', 'unsubscribe-keep-current', 'unsubscribe-remove',
  ])
  if (!validModes.has(mode)) {
    throw new Error(`extraTools mode '${mode}' is not supported`)
  }
  if (action === 'create' && (mode === 'remove' || mode === 'reconfirm-subscription' || mode === 'unsubscribe-keep-current' || mode === 'unsubscribe-remove')) {
    throw new Error(`member_create extraTools does not support mode '${mode}'; use 'add', 'replace', 'subscribe', or 'clear'`)
  }

  if (!snapshot.profileScopeAvailable || snapshot.profileName === undefined) {
    throw new Error('per-member extra tool grants require a confirmed profile context')
  }

  const rawPreviewVersion = (change as { readonly previewVersion?: unknown }).previewVersion
  if (typeof rawPreviewVersion !== 'string' || rawPreviewVersion.trim() === '') {
    throw new Error('extraTools write requires previewVersion from team_overview(extraTools)')
  }
  if (snapshot.settingsFence === undefined) {
    throw new Error('extraTools write requires readable Host settings state; settings fence is unavailable')
  }
  if (rawPreviewVersion !== snapshot.settingsFence) {
    throw new Error('extraTools preview is stale because grants or Member assignments changed; re-run team_overview with extraTools to refresh and confirm')
  }

  const rawChange = change as {
    readonly grantRefs?: readonly string[] | undefined
    readonly previewRef?: string | undefined
    readonly serviceId?: string | undefined
    readonly excludeToolNames?: readonly string[] | undefined
  }
  const disallowedFields: Record<string, readonly (keyof typeof rawChange)[]> = {
    clear: ['grantRefs', 'previewRef', 'serviceId', 'excludeToolNames'],
    add: ['serviceId', 'excludeToolNames'],
    remove: ['serviceId', 'excludeToolNames'],
    replace: ['serviceId', 'excludeToolNames'],
    subscribe: ['grantRefs', 'previewRef', 'excludeToolNames'],
    'reconfirm-subscription': ['grantRefs', 'previewRef', 'excludeToolNames'],
    'unsubscribe-remove': ['grantRefs', 'previewRef', 'excludeToolNames'],
    'unsubscribe-keep-current': ['grantRefs'],
  }
  const conflicts = (disallowedFields[mode] ?? []).filter(field => rawChange[field] !== undefined)
  if (conflicts.length > 0) {
    throw new Error(`extraTools mode '${mode}' does not accept ${conflicts.join(', ')}`)
  }
  if (change.mode === 'clear') {
    return Object.freeze({
      extraToolGrantIds: Object.freeze([]),
      serviceSubscriptions: Object.freeze([]),
      expectedSettingsFence: snapshot.settingsFence,
    })
  }

  if (change.mode === 'subscribe' || change.mode === 'reconfirm-subscription' || change.mode === 'unsubscribe-keep-current' || change.mode === 'unsubscribe-remove') {
    const serviceId = change.serviceId
    if (typeof serviceId !== 'string' || serviceId.trim() === '') {
      throw new Error(`extraTools mode '${change.mode}' requires a non-empty verified serviceId`)
    }
    const service = (snapshot.mcpServices ?? []).find(entry => entry.serviceId === serviceId)
    if (service === undefined) {
      throw new Error(`MCP serviceId '${serviceId}' is unknown in this profile`)
    }
    const existingSub = currentServiceSubscriptions.find(sub => sub.serviceId === serviceId)
    const nextRevision = snapshot.poolRevision ?? 0

    if (change.mode === 'subscribe') {
      if (!service.active) {
        throw new Error(`MCP service '${serviceId}' (${service.serverName}) is retired and cannot be subscribed to`)
      }
      if (nextRevision < 1) {
        throw new Error(`MCP service '${serviceId}' has no confirmed grant pool revision yet`)
      }
      if (existingSub !== undefined) {
        throw new Error(`Member is already subscribed to '${serviceId}'. ${recoveryFor('mcp_already_subscribed').sentence({})}`)
      }
      const nextSubs = [...currentServiceSubscriptions, Object.freeze({ serviceId, confirmedRevision: nextRevision })]
        .sort((left, right) => (left.serviceId < right.serviceId ? -1 : left.serviceId > right.serviceId ? 1 : 0))
      return Object.freeze({
        serviceSubscriptions: Object.freeze(nextSubs),
        expectedSettingsFence: snapshot.settingsFence,
      })
    }

    if (existingSub === undefined) {
      throw new Error(`Member is not currently subscribed to MCP service '${serviceId}'`)
    }

    if (change.mode === 'reconfirm-subscription') {
      if (!service.active) {
        throw new Error(`MCP service '${serviceId}' (${service.serverName}) is retired and cannot be re-confirmed`)
      }
      const nextSubs = currentServiceSubscriptions.map(sub =>
        sub.serviceId === serviceId ? Object.freeze({ serviceId, confirmedRevision: nextRevision }) : sub,
      )
      return Object.freeze({
        serviceSubscriptions: Object.freeze(nextSubs),
        expectedSettingsFence: snapshot.settingsFence,
      })
    }

    const serviceGrantIds = new Set(
      snapshot.grants
        .filter(grant => grant.source === 'pool-member' && grant.serviceId === serviceId && grant.grantId !== undefined)
        .map(grant => grant.grantId!),
    )
    const remainingSubs = currentServiceSubscriptions.filter(sub => sub.serviceId !== serviceId)

    if (change.mode === 'unsubscribe-remove') {
      const nextGrantIds = currentPersonalGrantIds.filter(id => !serviceGrantIds.has(id)).sort()
      return Object.freeze({
        extraToolGrantIds: Object.freeze(nextGrantIds),
        serviceSubscriptions: Object.freeze(remainingSubs),
        expectedSettingsFence: snapshot.settingsFence,
      })
    }

    if (change.mode !== 'unsubscribe-keep-current') {
      throw new Error(`unexpected extraTools mode '${change.mode}'`)
    }
    // unsubscribe-keep-current
    const excludeNames = new Set((change.excludeToolNames ?? []).map(name => name.trim()).filter(Boolean))
    const sharedNames = new Set(
      snapshot.grants
        .filter(grant => grant.source === 'legacy-shared' || grant.source === 'pool-shared')
        .map(grant => grant.name),
    )
    const sharedBlockers = [...excludeNames].filter(name => sharedNames.has(name)).sort()
    if (sharedBlockers.length > 0) {
      throw new Error(`cannot exclude profile-wide shared tool(s) [${sharedBlockers.join(', ')}] per Member; ask the Human to narrow shared scope in Web Team settings first`)
    }
    const memberSummary = targetMemberRef === undefined
      ? undefined
      : snapshot.members.find(entry => entry.memberId === targetMemberRef)
    const currentSubscribedIds = new Set(memberSummary?.subscribedGrantIds ?? [])

    const currentServiceGrants = snapshot.grants.filter(grant =>
      grant.grantId !== undefined && serviceGrantIds.has(grant.grantId)
      && (currentSubscribedIds.has(grant.grantId) || currentPersonalGrantIds.includes(grant.grantId)))
    for (const name of excludeNames) {
      if (!currentServiceGrants.some(grant => grant.name === name)) {
        throw new Error(`cannot exclude '${name}' outside the Member's current service grants`)
      }
    }
    let keptServiceGrantIds = currentServiceGrants
      .filter(grant => !excludeNames.has(grant.name))
      .map(grant => grant.grantId!)
      .sort()
    if (change.previewRef !== undefined) {
      const stored = previews.getPreview(change.previewRef)
      if (stored === undefined) {
        throw new Error(`extraTools previewRef '${change.previewRef}' is unknown or expired; re-run team_overview with extraTools to refresh`)
      }
      if (stored.kind !== 'stop-keep-current' || stored.serviceId !== serviceId) {
        throw new Error(`extraTools previewRef '${change.previewRef}' does not match stop-keep-current for service '${serviceId}'`)
      }
      if (stored.memberRef !== undefined && stored.memberRef !== targetMemberRef) {
        throw new Error(`extraTools previewRef '${change.previewRef}' is bound to Member '${stored.memberRef}' and cannot be applied to Member '${targetMemberRef}'`)
      }
      if (stored.previewVersion !== rawPreviewVersion
        || stored.previewVersion !== snapshot.settingsFence
        || stored.profileName !== snapshot.profileName
        || stored.configId !== snapshot.configId) {
        throw new Error('extraTools preview is stale because grants or Member assignments changed; re-run team_overview with extraTools to refresh and confirm')
      }
      if (change.excludeToolNames !== undefined && (stored.grantIds.length !== keptServiceGrantIds.length
        || stored.grantIds.some((id, index) => id !== keptServiceGrantIds[index]))) {
        throw new Error('excluded tools do not match the confirmed preview')
      }
      keptServiceGrantIds = [...stored.grantIds]
    }

    const nextGrantSet = new Set(currentPersonalGrantIds.filter(id => !serviceGrantIds.has(id)))
    for (const id of keptServiceGrantIds) nextGrantSet.add(id)
    return Object.freeze({
      extraToolGrantIds: Object.freeze([...nextGrantSet].sort()),
      serviceSubscriptions: Object.freeze(remainingSubs),
      expectedSettingsFence: snapshot.settingsFence,
    })
  }

  if (change.mode !== 'add' && change.mode !== 'remove' && change.mode !== 'replace') {
    throw new Error(`unexpected extraTools mode '${String((change as { readonly mode: string }).mode)}'`)
  }
  const hasGrantRefs = change.grantRefs !== undefined
  const hasPreviewRef = change.previewRef !== undefined
  if (hasGrantRefs === hasPreviewRef) {
    throw new Error(`extraTools mode '${change.mode}' requires exactly one of grantRefs or previewRef`)
  }

  let selectedGrantIds: readonly string[]
  if (hasPreviewRef) {
    const stored = previews.getPreview(change.previewRef!)
    if (stored === undefined) {
      throw new Error(`extraTools previewRef '${change.previewRef}' is unknown or expired; re-run team_overview with extraTools to refresh`)
    }
    if (stored.kind === 'stop-keep-current') {
      throw new Error(`extraTools previewRef '${change.previewRef}' is a stop-keep-current preview and must be used with mode 'unsubscribe-keep-current'`)
    }
    if (stored.memberRef !== undefined && stored.memberRef !== targetMemberRef) {
      throw new Error(
        `extraTools previewRef '${change.previewRef}' is bound to Member '${stored.memberRef}' and cannot be applied to ${
          targetMemberRef === undefined ? 'a new Member' : `Member '${targetMemberRef}'`
        }`,
      )
    }
    if (stored.previewVersion !== rawPreviewVersion
      || stored.previewVersion !== snapshot.settingsFence
      || stored.profileName !== snapshot.profileName
      || stored.configId !== snapshot.configId) {
      throw new Error('extraTools preview is stale because grants or Member assignments changed; re-run team_overview with extraTools to refresh and confirm')
    }
    selectedGrantIds = stored.grantIds
  } else {
    for (const id of change.grantRefs!) {
      if (typeof id !== 'string' || id.trim() === '') {
        throw new Error('extraTools grantRefs entries must be non-empty strings')
      }
    }
    selectedGrantIds = Object.freeze([...new Set(change.grantRefs!)].sort())
  }

  const assignableIds = new Set(
    snapshot.grants
      .filter(grant => grant.source === 'pool-member' && !grant.serviceRetired && !grant.isBaseline && grant.grantId !== undefined)
      .map(grant => grant.grantId!),
  )
  const currentSet = new Set(currentPersonalGrantIds)
  if (change.mode === 'remove') {
    for (const id of selectedGrantIds) {
      if (!assignableIds.has(id) && !currentSet.has(id)) {
        throw new Error(`extra tool grantRef '${id}' is unknown or not removable from this Member`)
      }
    }
  } else {
    for (const id of selectedGrantIds) {
      if (!assignableIds.has(id)) {
        throw new Error(`extra tool grantRef '${id}' is not an active assignable grant in this profile; approve it in Web Team settings first`)
      }
    }
  }

  let nextIds: string[]
  if (change.mode === 'replace') {
    nextIds = [...selectedGrantIds]
  } else if (change.mode === 'add') {
    for (const id of selectedGrantIds) currentSet.add(id)
    nextIds = [...currentSet]
  } else {
    for (const id of selectedGrantIds) currentSet.delete(id)
    nextIds = [...currentSet]
  }
  nextIds.sort()
  return Object.freeze({ extraToolGrantIds: Object.freeze(nextIds), expectedSettingsFence: snapshot.settingsFence })
}
