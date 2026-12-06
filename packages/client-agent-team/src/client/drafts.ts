import type { AgentTeamPostMainMessageResult, AgentTeamProjectRef, AgentTeamReplyResult, AgentTeamStartThreadResult, AgentTeamThreadRef } from '@contexera/dsh-agent-team/types'
import { ComposerSends, type ProjectAddress, type ReplyAddress } from './composer-sends.ts'

/** Drafts are local UI convenience state, never Host-authoritative, so localStorage is their home. */
export type TeamDraftKey = `project:${AgentTeamProjectRef}` | `thread:${AgentTeamThreadRef}`

export type TeamDraftKind = 'project' | 'thread'

/** The key format is this module's contract, so parsing it belongs here. */
export function draftKindOf(key: TeamDraftKey): TeamDraftKind {
  return key.startsWith('project:') ? 'project' : 'thread'
}

/** One cached composer state. */
export interface TeamDraftState {
  readonly draft: string
}

interface StoredDraft {
  draft: string
  savedAt: number
}

/** Rewriting identical content must not bump `savedAt` or notify: convergence effects re-run freely and would loop through persistence. */
function sameDraftEntry(previous: StoredDraft | undefined, next: StoredDraft): boolean {
  return previous !== undefined && previous.draft === next.draft
}

const STORAGE_KEY = 'dsh.agent-team.drafts.v1'
/** Retention ceiling; the oldest savedAt entries fall out first. */
const LIMIT = 50

const EMPTY: TeamDraftState = Object.freeze({ draft: '' })

function isTeamDraftKey(value: string): value is TeamDraftKey {
  return value.startsWith('project:') || value.startsWith('thread:')
}

function readStored(): Map<TeamDraftKey, StoredDraft> {
  if (typeof localStorage === 'undefined') return new Map()
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '') as Record<string, unknown>
    const restored = new Map<TeamDraftKey, StoredDraft>()
    for (const [storedKey, value] of Object.entries(parsed)) {
      // Projects were called Channels; their drafts were keyed `channel:channel:<id>`.
      const key = storedKey.replace(/^channel:channel:/, 'project:project:')
      if (!isTeamDraftKey(key) || typeof value !== 'object' || value === null) continue
      const candidate = value as Partial<StoredDraft>
      if (typeof candidate.draft !== 'string' || typeof candidate.savedAt !== 'number') continue
      // Legacy drafts carried `recipientIds`; ignore it — body mentions are now the sole authority.
      restored.set(key, { draft: candidate.draft, savedAt: candidate.savedAt })
    }
    return restored
  } catch {
    // Local persistence is a convenience; malformed content just starts empty.
    return new Map()
  }
}

function persistStored(payload: Record<string, StoredDraft>): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Private mode and quota failures do not block composing.
  }
}

function toPayload(entries: ReadonlyMap<TeamDraftKey, StoredDraft>): Record<string, StoredDraft> {
  const payload: Record<string, StoredDraft> = {}
  for (const [key, entry] of entries) payload[key] = entry
  return payload
}

/** One instance per Client context (created in `applyUi`), never a module singleton. */
export class TeamDraftStore {
  readonly replies = new ComposerSends<ReplyAddress, AgentTeamReplyResult>(this)
  readonly projectSends = new ComposerSends<ProjectAddress, AgentTeamPostMainMessageResult | AgentTeamStartThreadResult>(this)
  private entries = readStored()
  private payload: Record<string, StoredDraft> = toPayload(this.entries)
  private readonly snapshots = new Map<TeamDraftKey, TeamDraftState>()
  private readonly listeners = new Set<() => void>()
  private readonly keyListeners = new Map<TeamDraftKey, Set<() => void>>()

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Subscribe to a single draft key so typing in one composer does not wake sibling composers. */
  readonly subscribeKey = (key: TeamDraftKey, listener: () => void): (() => void) => {
    let bucket = this.keyListeners.get(key)
    if (bucket === undefined) {
      bucket = new Set()
      this.keyListeners.set(key, bucket)
    }
    bucket.add(listener)
    return () => {
      bucket!.delete(listener)
      if (bucket!.size === 0) this.keyListeners.delete(key)
    }
  }

  dispose(): void {
    this.listeners.clear()
    this.keyListeners.clear()
    this.replies.dispose()
    this.projectSends.dispose()
  }

  /** Stable per-key snapshot identity for useSyncExternalStore. */
  readonly getSnapshot = (key: TeamDraftKey): TeamDraftState => {
    const cached = this.snapshots.get(key)
    if (cached !== undefined) return cached
    const entry = this.entries.get(key)
    if (entry === undefined) return EMPTY
    const snapshot: TeamDraftState = Object.freeze({ draft: entry.draft })
    this.snapshots.set(key, snapshot)
    return snapshot
  }

  writeDraft(key: TeamDraftKey, draft: string): void {
    this.write(key, { draft })
  }

  clear(key: TeamDraftKey): void {
    if (!this.entries.delete(key)) return
    delete this.payload[key]
    this.snapshots.delete(key)
    persistStored(this.payload)
    this.notify(key)
  }

  /** Test seam: forget everything, including what localStorage still holds. */
  reset(): void {
    this.entries = new Map()
    this.payload = {}
    this.snapshots.clear()
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY)
    this.notifyAll()
  }

  reload(): void {
    this.entries = readStored()
    this.payload = toPayload(this.entries)
    this.snapshots.clear()
    this.notifyAll()
  }

  private write(key: TeamDraftKey, patch: Partial<Pick<StoredDraft, 'draft'>>): void {
    const previous = this.entries.get(key)
    const next: StoredDraft = {
      draft: patch.draft ?? previous?.draft ?? '',
      savedAt: Date.now(),
    }
    if (sameDraftEntry(previous, next)) return
    if (next.draft === '') {
      this.clear(key)
      return
    }
    this.entries.set(key, next)
    this.payload[key] = next
    const evicted = this.evict()
    this.snapshots.delete(key)
    persistStored(this.payload)
    this.notify(key)
    for (const evictedKey of evicted) this.notifyKey(evictedKey)
  }

  private evict(): readonly TeamDraftKey[] {
    const evicted: TeamDraftKey[] = []
    while (this.entries.size > LIMIT) {
      let oldestKey: TeamDraftKey | undefined
      let oldestSavedAt = Number.POSITIVE_INFINITY
      for (const [key, entry] of this.entries) {
        if (entry.savedAt < oldestSavedAt) {
          oldestSavedAt = entry.savedAt
          oldestKey = key
        }
      }
      if (oldestKey === undefined) break
      this.entries.delete(oldestKey)
      delete this.payload[oldestKey]
      this.snapshots.delete(oldestKey)
      evicted.push(oldestKey)
    }
    return evicted
  }

  private notifyKey(key: TeamDraftKey): void {
    const bucket = this.keyListeners.get(key)
    if (bucket !== undefined) {
      for (const listener of bucket) listener()
    }
  }

  private notify(key: TeamDraftKey): void {
    for (const listener of this.listeners) listener()
    this.notifyKey(key)
  }

  private notifyAll(): void {
    for (const listener of this.listeners) listener()
    for (const bucket of this.keyListeners.values()) {
      for (const listener of bucket) listener()
    }
  }
}

export { STORAGE_KEY as TEAM_DRAFTS_STORAGE_KEY }
