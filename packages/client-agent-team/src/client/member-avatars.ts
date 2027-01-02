import { useEffect, useSyncExternalStore } from 'react'
import type { AgentTeamMemberId } from '@contexera/dsh-agent-team/types'

/**
 * Member avatars for every avatar seat. Seats are spread across slots, so they
 * read one Client-wide cache instead of threading a loader through props.
 *
 * When the Host offers a metadata-only index (`list`), the Client reads it once
 * and skips byte fetches for Members without an avatar. Payloads decode into
 * object URLs so repeated message rows share one short `blob:` handle instead
 * of copying multi-megabyte data URLs across DOM nodes.
 */

export interface MemberAvatarPayload {
  readonly avatarRef?: string | undefined
  readonly mediaType: string
  readonly bytesBase64: string
}

export interface MemberAvatarHost {
  /** Metadata-only index (`memberId -> avatarRef`) so Members without an avatar skip byte fetches. */
  readonly list?: () => Promise<Readonly<Record<string, string>>>
  /** `undefined` when the Member has no avatar; rejects when the read failed. */
  readonly load: (memberId: AgentTeamMemberId) => Promise<MemberAvatarPayload | string | undefined>
  readonly replace: (memberId: AgentTeamMemberId, file: File) => Promise<void>
  readonly remove: (memberId: AgentTeamMemberId) => Promise<void>
}

export type MemberAvatarWriteOutcome =
  | { readonly kind: 'saved' }
  | { readonly kind: 'saved-refresh-failed'; readonly message: string }

interface CachedAvatar {
  readonly url: string | null
  readonly revoke: boolean
}

/** Only Host-minted Agent ids have an avatar store; the Human has its own profile avatar. */
const AGENT_MEMBER_ID = /^member:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let host: MemberAvatarHost | undefined
let indexState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle'
let indexPromise: Promise<void> | undefined
const indexRefs = new Map<AgentTeamMemberId, string>()
const entries = new Map<AgentTeamMemberId, CachedAvatar>()
const reading = new Set<AgentTeamMemberId>()
const generations = new Map<AgentTeamMemberId, number>()
const listeners = new Set<() => void>()

function publish(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function generationOf(memberId: AgentTeamMemberId): number {
  return generations.get(memberId) ?? 0
}

function bumpGeneration(memberId: AgentTeamMemberId): number {
  const next = generationOf(memberId) + 1
  generations.set(memberId, next)
  return next
}

function revokeUrl(entry: CachedAvatar | undefined): void {
  if (entry?.revoke && entry.url !== null && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(entry.url)
  }
}

function setEntry(memberId: AgentTeamMemberId, next: CachedAvatar): void {
  const previous = entries.get(memberId)
  if (previous !== undefined && previous.url !== next.url) revokeUrl(previous)
  entries.set(memberId, next)
}

function clearEntry(memberId: AgentTeamMemberId): void {
  revokeUrl(entries.get(memberId))
  entries.delete(memberId)
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const buffer = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buffer)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function toDisplayEntry(loaded: MemberAvatarPayload | string | undefined): CachedAvatar | undefined {
  if (loaded === undefined) return undefined
  if (typeof loaded === 'string') return { url: loaded, revoke: false }
  if (!loaded.mediaType.startsWith('image/')) return undefined
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof atob === 'function') {
    const blob = new Blob([base64ToBytes(loaded.bytesBase64)], { type: loaded.mediaType })
    return { url: URL.createObjectURL(blob), revoke: true }
  }
  return { url: `data:${loaded.mediaType};base64,${loaded.bytesBase64}`, revoke: false }
}

/** Point this module at the Host Remotes (once per Client wiring); `undefined` detaches it. */
export function attachMemberAvatarHost(next: MemberAvatarHost | undefined): void {
  for (const entry of entries.values()) revokeUrl(entry)
  host = next
  indexState = 'idle'
  indexPromise = undefined
  indexRefs.clear()
  entries.clear()
  reading.clear()
  generations.clear()
  publish()
}

async function ensureIndex(owner: MemberAvatarHost): Promise<void> {
  if (owner.list === undefined) return
  if (indexState === 'ready' || indexState === 'failed') return
  if (indexPromise !== undefined) {
    await indexPromise
    return
  }
  indexState = 'loading'
  const run = (async () => {
    try {
      const listed = await owner.list!()
      if (host !== owner) return
      indexRefs.clear()
      for (const [id, ref] of Object.entries(listed)) {
        if (AGENT_MEMBER_ID.test(id) && typeof ref === 'string' && ref !== '') {
          indexRefs.set(id as AgentTeamMemberId, ref)
        }
      }
      indexState = 'ready'
    } catch {
      if (host === owner) indexState = 'failed'
    }
  })().finally(() => {
    if (indexPromise === run) indexPromise = undefined
  })
  indexPromise = run
  await run
}

async function read(memberId: AgentTeamMemberId): Promise<void> {
  const owner = host
  if (owner === undefined || entries.has(memberId) || reading.has(memberId) || !AGENT_MEMBER_ID.test(memberId)) return
  const generation = generationOf(memberId)
  reading.add(memberId)
  try {
    await ensureIndex(owner)
    if (host !== owner || generationOf(memberId) !== generation || entries.has(memberId)) return
    if (indexState === 'ready' && !indexRefs.has(memberId)) {
      setEntry(memberId, { url: null, revoke: false })
      return
    }
    const loaded = await owner.load(memberId)
    const display = toDisplayEntry(loaded)
    if (host !== owner || generationOf(memberId) !== generation || entries.has(memberId)) {
      revokeUrl(display)
      return
    }
    setEntry(memberId, display ?? { url: null, revoke: false })
    publish()
  } catch {
    // The seat keeps its initial; the next mount reads again.
  } finally {
    reading.delete(memberId)
  }
}

export function useMemberAvatarUrl(memberId: AgentTeamMemberId | undefined): string | undefined {
  const url = useSyncExternalStore(
    subscribe,
    () => memberId === undefined ? undefined : entries.get(memberId)?.url ?? undefined,
    () => memberId === undefined ? undefined : entries.get(memberId)?.url ?? undefined,
  )
  useEffect(() => {
    if (memberId !== undefined) void read(memberId)
  }, [memberId])
  return url
}

/** Write through the Host, then confirm by re-reading what it holds; a committed write is never reported as a save failure. */
async function write(memberId: AgentTeamMemberId, action: (owner: MemberAvatarHost) => Promise<void>): Promise<MemberAvatarWriteOutcome> {
  const owner = host
  if (owner === undefined) throw new Error('the Team Host is unavailable')
  const generation = bumpGeneration(memberId)
  await action(owner)
  try {
    const loaded = await owner.load(memberId)
    const display = toDisplayEntry(loaded)
    if (host !== owner || generationOf(memberId) !== generation) {
      revokeUrl(display)
      return { kind: 'saved' }
    }
    if (display === undefined) {
      indexRefs.delete(memberId)
      setEntry(memberId, { url: null, revoke: false })
    } else {
      if (typeof loaded === 'object' && loaded !== null && loaded.avatarRef !== undefined) {
        indexRefs.set(memberId, loaded.avatarRef)
      }
      setEntry(memberId, display)
    }
    publish()
    return { kind: 'saved' }
  } catch (cause) {
    if (host === owner && generationOf(memberId) === generation) {
      indexRefs.delete(memberId)
      clearEntry(memberId)
      publish()
    }
    return { kind: 'saved-refresh-failed', message: cause instanceof Error ? cause.message : String(cause) }
  }
}

export function replaceMemberAvatar(memberId: AgentTeamMemberId, file: File): Promise<MemberAvatarWriteOutcome> {
  return write(memberId, owner => owner.replace(memberId, file))
}

export function removeMemberAvatar(memberId: AgentTeamMemberId): Promise<MemberAvatarWriteOutcome> {
  return write(memberId, owner => owner.remove(memberId))
}
