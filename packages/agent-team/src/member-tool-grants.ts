/**
 * The Team Host row's profile-wide extra tool-name grants and per-member grant pool.
 *
 * A grant names a tool exactly as DSH registers it. It is not a plugin origin,
 * a registration instance, or a wildcard; both Host and Client use this rule.
 * @module @contexera/dsh-agent-team/member-tool-grants
 */

import z from '@deepseek-ai/schemastery'

/** The legacy row field holding #82 exact, case-sensitive all-member shared names. */
export const EXTRA_TOOL_GRANTS_FIELD = 'extraToolGrants'

/** The row field holding #163 scoped approvals (assignable per-member or explicitly shared). */
export const EXTRA_TOOL_GRANT_POOL_FIELD = 'extraToolGrantPool'

/** Shape version of the stored grant pool. */
export const EXTRA_TOOL_GRANT_POOL_VERSION = 1

export type ExtraToolGrantScope = 'member' | 'shared'

export interface ExtraToolGrantEntry {
  /** Never-reused approval identifier minted by the Host. */
  readonly grantId: string
  /** Exact public tool name as registered in DSH. */
  readonly name: string
  /** `'member'` enters the assignable pool; `'shared'` applies to every Member. */
  readonly scope: ExtraToolGrantScope
  /** Monotonic revision within `configId` when this entry was approved or converted. */
  readonly approvedRevision: number
  /** Verified service identifier when known (reserved for MCP attribution). */
  readonly serviceId?: string | undefined
  /** Raw tool name within that service when known (reserved for MCP attribution). */
  readonly rawName?: string | undefined
  /**
   * True only when this entry was created by a genuine first approval of a
   * service-attributed per-member tool (never after revocation, legacy #82
   * revocation, shared-to-member conversion, or post-hoc attribution).
   */
  readonly autoFollow?: boolean | undefined
}

export interface ExtraToolGrantNameHistory {
  readonly lastApprovedRevision?: number | undefined
  readonly lastRevokedRevision?: number | undefined
  readonly lastGrantId?: string | undefined
}

export interface ExtraToolGrantServiceRecord {
  /** Never-reused stable service identifier minted by the Host. */
  readonly serviceId: string
  /** Managed MCP server name in DSH. */
  readonly serverName: string
  /** Monotonic revision within `configId` when this service identity was minted. */
  readonly createdRevision: number
  /** Monotonic revision within `configId` when this service identity was retired. */
  readonly retiredRevision?: number | undefined
}

export interface ExtraToolGrantPoolConfig {
  readonly version: number
  /** Profile grant configuration id; empty until the Host's first pool write on this profile. */
  readonly configId: string
  /** Monotonic revision counter for approvals, revocations, and scope conversions. */
  readonly nextRevision: number
  readonly grants: readonly ExtraToolGrantEntry[]
  readonly history: Readonly<Record<string, ExtraToolGrantNameHistory>>
  /** Verified MCP service identities in this profile; omitted when empty. */
  readonly services?: readonly ExtraToolGrantServiceRecord[] | undefined
}

export const DEFAULT_EXTRA_TOOL_GRANT_POOL: ExtraToolGrantPoolConfig = Object.freeze({
  version: EXTRA_TOOL_GRANT_POOL_VERSION,
  configId: '',
  nextRevision: 0,
  grants: Object.freeze([]),
  history: Object.freeze({}),
  services: Object.freeze([]),
})

/** Structural only: settings reconstructs and serializes this schema before the browser reads it. */
export const EXTRA_TOOL_GRANTS_VALUE_SCHEMA = /* @__PURE__ */ z.array(/* @__PURE__ */ z.string().min(1))

const EXTRA_TOOL_GRANT_ENTRY_SCHEMA = /* @__PURE__ */ z.object({
  grantId: /* @__PURE__ */ z.string().min(1),
  name: /* @__PURE__ */ z.string().min(1),
  scope: /* @__PURE__ */ z.union(['member', 'shared'] as const),
  approvedRevision: /* @__PURE__ */ z.number().step(1).min(1),
  serviceId: /* @__PURE__ */ z.string().min(1),
  rawName: /* @__PURE__ */ z.string().min(1),
  autoFollow: /* @__PURE__ */ z.boolean(),
})

const EXTRA_TOOL_GRANT_HISTORY_SCHEMA = /* @__PURE__ */ z.object({
  lastApprovedRevision: /* @__PURE__ */ z.number().step(1).min(1),
  lastRevokedRevision: /* @__PURE__ */ z.number().step(1).min(1),
  lastGrantId: /* @__PURE__ */ z.string().min(1),
})

const EXTRA_TOOL_GRANT_SERVICE_SCHEMA = /* @__PURE__ */ z.object({
  serviceId: /* @__PURE__ */ z.string().min(1),
  serverName: /* @__PURE__ */ z.string().min(1),
  createdRevision: /* @__PURE__ */ z.number().step(1).min(1),
  retiredRevision: /* @__PURE__ */ z.number().step(1).min(1),
})

const EXTRA_TOOL_GRANT_POOL_VALUE = /* @__PURE__ */ z.object({
  version: /* @__PURE__ */ z.number().default(EXTRA_TOOL_GRANT_POOL_VERSION),
  configId: /* @__PURE__ */ z.string().default(''),
  nextRevision: /* @__PURE__ */ z.number().step(1).min(0).default(0),
  grants: /* @__PURE__ */ z.array(EXTRA_TOOL_GRANT_ENTRY_SCHEMA).default([]),
  history: /* @__PURE__ */ z.dict(EXTRA_TOOL_GRANT_HISTORY_SCHEMA).default({}),
  services: /* @__PURE__ */ z.array(EXTRA_TOOL_GRANT_SERVICE_SCHEMA).default([]),
})

/** The value form used by Host row migration and validation. */
export const EXTRA_TOOL_GRANT_POOL_VALUE_SCHEMA = /* @__PURE__ */ EXTRA_TOOL_GRANT_POOL_VALUE.default({})

/** Volatile Host row schema for the grant pool. */
export const EXTRA_TOOL_GRANT_POOL_SETTINGS_SCHEMA = /* @__PURE__ */ EXTRA_TOOL_GRANT_POOL_VALUE.default({}).volatile()

/**
 * Validate and copy one stored or submitted list. Duplicates collapse in first
 * occurrence order; case is never folded, because DSH resolves tool names
 * exactly. Normalization belongs to the consumer, not a serialized transform.
 * @param names - the candidate list.
 * @returns one owned list of exact names.
 */
export function sanitizeExtraToolGrants(names: readonly string[]): readonly string[] {
  if (!Array.isArray(names)) throw new TypeError('extraToolGrants must be an array of non-empty strings')
  const seen = new Set<string>()
  for (const name of names) {
    if (typeof name !== 'string' || name.length === 0) {
      throw new TypeError('extraToolGrants entries must be non-empty strings')
    }
    seen.add(name)
  }
  return Object.freeze([...seen])
}

/**
 * Read an untrusted settings value without inventing an empty list. `undefined`
 * means the value is absent or invalid, which a caller must treat as a failed
 * read rather than permission to overwrite it.
 * @param value - the settings layer value.
 * @returns the sanitized list, or `undefined` when the value is not a usable list.
 */
export function extraToolGrantsFrom(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined
  try {
    return sanitizeExtraToolGrants(value)
  } catch {
    return undefined
  }
}

/**
 * Validate and freeze a grant pool value. Rejects malformed entries, duplicate
 * `grantId`s, duplicate active tool names, or non-integer revisions.
 */
export function sanitizeExtraToolGrantPool(raw: unknown): ExtraToolGrantPoolConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new TypeError('extraToolGrantPool must be an object')
  }
  const obj = raw as Record<string, unknown>
  const version = obj.version ?? EXTRA_TOOL_GRANT_POOL_VERSION
  if (version !== EXTRA_TOOL_GRANT_POOL_VERSION) {
    throw new TypeError(`unsupported extraToolGrantPool version: ${String(version)}`)
  }
  const configId = obj.configId ?? ''
  if (typeof configId !== 'string') throw new TypeError('extraToolGrantPool.configId must be a string')
  const nextRevision = obj.nextRevision ?? 0
  if (typeof nextRevision !== 'number' || !Number.isSafeInteger(nextRevision) || nextRevision < 0) {
    throw new TypeError('extraToolGrantPool.nextRevision must be a non-negative integer')
  }
  const rawGrants = obj.grants ?? []
  if (!Array.isArray(rawGrants)) throw new TypeError('extraToolGrantPool.grants must be an array')
  const seenIds = new Set<string>()
  const seenNames = new Set<string>()
  const grants: ExtraToolGrantEntry[] = []
  for (const item of rawGrants) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new TypeError('extraToolGrantPool.grants entries must be objects')
    }
    const entry = item as Record<string, unknown>
    if (typeof entry.grantId !== 'string' || entry.grantId.length === 0) {
      throw new TypeError('extraToolGrantPool entry grantId must be a non-empty string')
    }
    if (typeof entry.name !== 'string' || entry.name.length === 0) {
      throw new TypeError('extraToolGrantPool entry name must be a non-empty string')
    }
    if (entry.scope !== 'member' && entry.scope !== 'shared') {
      throw new TypeError('extraToolGrantPool entry scope must be "member" or "shared"')
    }
    if (typeof entry.approvedRevision !== 'number' || !Number.isSafeInteger(entry.approvedRevision) || entry.approvedRevision < 1) {
      throw new TypeError('extraToolGrantPool entry approvedRevision must be a positive integer')
    }
    if (entry.serviceId !== undefined && (typeof entry.serviceId !== 'string' || entry.serviceId.length === 0)) {
      throw new TypeError('extraToolGrantPool entry serviceId must be a non-empty string when present')
    }
    if (entry.rawName !== undefined && (typeof entry.rawName !== 'string' || entry.rawName.length === 0)) {
      throw new TypeError('extraToolGrantPool entry rawName must be a non-empty string when present')
    }
    if (entry.autoFollow !== undefined && typeof entry.autoFollow !== 'boolean') {
      throw new TypeError('extraToolGrantPool entry autoFollow must be a boolean when present')
    }
    if (seenIds.has(entry.grantId)) throw new TypeError(`duplicate extraToolGrantPool grantId '${entry.grantId}'`)
    if (seenNames.has(entry.name)) throw new TypeError(`duplicate extraToolGrantPool tool name '${entry.name}'`)
    seenIds.add(entry.grantId)
    seenNames.add(entry.name)
    grants.push(Object.freeze({
      grantId: entry.grantId,
      name: entry.name,
      scope: entry.scope,
      approvedRevision: entry.approvedRevision,
      ...(entry.serviceId === undefined ? {} : { serviceId: entry.serviceId }),
      ...(entry.rawName === undefined ? {} : { rawName: entry.rawName }),
      ...(entry.autoFollow === undefined ? {} : { autoFollow: entry.autoFollow }),
    }))
  }
  const rawHistory = obj.history ?? {}
  if (typeof rawHistory !== 'object' || rawHistory === null || Array.isArray(rawHistory)) {
    throw new TypeError('extraToolGrantPool.history must be an object')
  }
  const history: Record<string, ExtraToolGrantNameHistory> = {}
  for (const [name, value] of Object.entries(rawHistory as Record<string, unknown>)) {
    if (name.length === 0 || typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new TypeError('extraToolGrantPool.history entries must be objects keyed by non-empty tool names')
    }
    const rec = value as Record<string, unknown>
    if (rec.lastApprovedRevision !== undefined && (typeof rec.lastApprovedRevision !== 'number' || !Number.isSafeInteger(rec.lastApprovedRevision) || rec.lastApprovedRevision < 1)) {
      throw new TypeError('extraToolGrantPool history lastApprovedRevision must be a positive integer')
    }
    if (rec.lastRevokedRevision !== undefined && (typeof rec.lastRevokedRevision !== 'number' || !Number.isSafeInteger(rec.lastRevokedRevision) || rec.lastRevokedRevision < 1)) {
      throw new TypeError('extraToolGrantPool history lastRevokedRevision must be a positive integer')
    }
    if (rec.lastGrantId !== undefined && (typeof rec.lastGrantId !== 'string' || rec.lastGrantId.length === 0)) {
      throw new TypeError('extraToolGrantPool history lastGrantId must be a non-empty string')
    }
    history[name] = Object.freeze({
      ...(rec.lastApprovedRevision === undefined ? {} : { lastApprovedRevision: rec.lastApprovedRevision }),
      ...(rec.lastRevokedRevision === undefined ? {} : { lastRevokedRevision: rec.lastRevokedRevision }),
      ...(rec.lastGrantId === undefined ? {} : { lastGrantId: rec.lastGrantId }),
    })
  }
  const parsedServices: ExtraToolGrantServiceRecord[] = []
  if (obj.services !== undefined) {
    if (!Array.isArray(obj.services)) {
      throw new TypeError('extraToolGrantPool.services must be an array')
    }
    const seenServiceIds = new Set<string>()
    const activeServerNames = new Set<string>()
    for (const item of obj.services) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        throw new TypeError('extraToolGrantPool.services entries must be objects')
      }
      const svc = item as Record<string, unknown>
      if (typeof svc.serviceId !== 'string' || svc.serviceId.length === 0) {
        throw new TypeError('extraToolGrantPool service serviceId must be a non-empty string')
      }
      if (typeof svc.serverName !== 'string' || svc.serverName.length === 0) {
        throw new TypeError('extraToolGrantPool service serverName must be a non-empty string')
      }
      if (typeof svc.createdRevision !== 'number' || !Number.isSafeInteger(svc.createdRevision) || svc.createdRevision < 1) {
        throw new TypeError('extraToolGrantPool service createdRevision must be a positive integer')
      }
      if (svc.retiredRevision !== undefined && (typeof svc.retiredRevision !== 'number' || !Number.isSafeInteger(svc.retiredRevision) || svc.retiredRevision < svc.createdRevision)) {
        throw new TypeError('extraToolGrantPool service retiredRevision must be an integer >= createdRevision')
      }
      if (seenServiceIds.has(svc.serviceId)) {
        throw new TypeError(`duplicate extraToolGrantPool serviceId '${svc.serviceId}'`)
      }
      seenServiceIds.add(svc.serviceId)
      if (svc.retiredRevision === undefined) {
        if (activeServerNames.has(svc.serverName)) {
          throw new TypeError(`duplicate active extraToolGrantPool service for server '${svc.serverName}'`)
        }
        activeServerNames.add(svc.serverName)
      }
      parsedServices.push(Object.freeze({
        serviceId: svc.serviceId,
        serverName: svc.serverName,
        createdRevision: svc.createdRevision,
        ...(svc.retiredRevision === undefined ? {} : { retiredRevision: svc.retiredRevision }),
      }))
    }
  }
  return Object.freeze({
    version: EXTRA_TOOL_GRANT_POOL_VERSION,
    configId,
    nextRevision,
    grants: Object.freeze(grants),
    history: Object.freeze(history),
    services: Object.freeze(parsedServices),
  })
}

/** Read an untrusted grant pool value; returns `undefined` when absent or invalid. */
export function extraToolGrantPoolFrom(value: unknown): ExtraToolGrantPoolConfig | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  try {
    return sanitizeExtraToolGrantPool(value)
  } catch {
    return undefined
  }
}

export type ServiceSubscriptionGrantMatch = 'matched' | 'pending-reconfirmation' | 'unmatched'

/**
 * Single Host authority deciding whether one approved pool entry is matched by
 * a Member's service subscription, skipped pending re-confirmation, or
 * unrelated. Retired services, shared entries, and unattributed entries never
 * match. First approvals (`autoFollow === true`) match future subscriptions;
 * re-approvals, shared conversions, and post-hoc attributions match only when
 * `approvedRevision <= subscription.confirmedRevision`.
 */
export function subscriptionGrantMatchStatus(
  pool: ExtraToolGrantPoolConfig,
  entry: ExtraToolGrantEntry,
  subscription: { readonly serviceId: string; readonly confirmedRevision: number },
): ServiceSubscriptionGrantMatch {
  if (entry.scope !== 'member') return 'unmatched'
  if (entry.serviceId === undefined || entry.rawName === undefined) return 'unmatched'
  if (entry.serviceId !== subscription.serviceId) return 'unmatched'
  const service = pool.services?.find(record => record.serviceId === entry.serviceId)
  if (service === undefined || service.retiredRevision !== undefined) return 'unmatched'
  if (entry.autoFollow === true || entry.approvedRevision <= subscription.confirmedRevision) {
    return 'matched'
  }
  return 'pending-reconfirmation'
}

/** Whether approving `name` in `pool` would be a genuine first approval (never previously approved or revoked). */
export function isFirstApprovalInPool(pool: ExtraToolGrantPoolConfig, name: string): boolean {
  const rec = pool.history[name]
  return rec === undefined || (rec.lastApprovedRevision === undefined && rec.lastRevokedRevision === undefined)
}
