import { useEffect, useSyncExternalStore } from 'react'
import type { AgentTeamMemberId } from '@contexera/dsh-agent-team/types'

/**
 * Member pictures for every avatar seat. Seats are spread across slots, so they
 * read one Client-wide cache instead of threading a loader through props.
 */

export interface MemberAvatarHost {
  /** `undefined` when the Member has no picture; rejects when the read failed. */
  readonly load: (memberId: AgentTeamMemberId) => Promise<string | undefined>
  readonly replace: (memberId: AgentTeamMemberId, file: File) => Promise<void>
  readonly remove: (memberId: AgentTeamMemberId) => Promise<void>
}

/** Only Host-minted Agent ids have a picture store; the Human has its own profile avatar. */
const AGENT_MEMBER_ID = /^member:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let host: MemberAvatarHost | undefined
const urls = new Map<AgentTeamMemberId, string | null>()
const reading = new Set<AgentTeamMemberId>()
const listeners = new Set<() => void>()

function publish(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Point this module at the Host Remotes (once per Client wiring); `undefined` detaches it. */
export function attachMemberAvatarHost(next: MemberAvatarHost | undefined): void {
  host = next
  urls.clear()
  reading.clear()
  publish()
}

async function read(memberId: AgentTeamMemberId): Promise<void> {
  const owner = host
  if (owner === undefined || urls.has(memberId) || reading.has(memberId) || !AGENT_MEMBER_ID.test(memberId)) return
  reading.add(memberId)
  try {
    const url = await owner.load(memberId)
    // A write that landed while this read was in flight is newer than its answer.
    if (host === owner && !urls.has(memberId)) {
      urls.set(memberId, url ?? null)
      publish()
    }
  } catch {
    // The seat keeps its initial; the next mount reads again.
  } finally {
    reading.delete(memberId)
  }
}

export function useMemberAvatarUrl(memberId: AgentTeamMemberId | undefined): string | undefined {
  const url = useSyncExternalStore(subscribe, () => memberId === undefined ? undefined : urls.get(memberId) ?? undefined)
  useEffect(() => {
    if (memberId !== undefined) void read(memberId)
  }, [memberId])
  return url
}

/** Write through the Host, then show what it holds. */
async function write(memberId: AgentTeamMemberId, action: (owner: MemberAvatarHost) => Promise<void>): Promise<void> {
  const owner = host
  if (owner === undefined) throw new Error('the Team Host is unavailable')
  await action(owner)
  const url = await owner.load(memberId)
  urls.set(memberId, url ?? null)
  publish()
}

export function replaceMemberAvatar(memberId: AgentTeamMemberId, file: File): Promise<void> {
  return write(memberId, owner => owner.replace(memberId, file))
}

export function removeMemberAvatar(memberId: AgentTeamMemberId): Promise<void> {
  return write(memberId, owner => owner.remove(memberId))
}
