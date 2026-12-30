import { readdir } from 'node:fs/promises'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { assertHumanAvatarRef, readHumanAvatar, removeHumanAvatar, writeHumanAvatar, type StoredHumanAvatar } from './human-avatar.ts'
import type { AgentTeamMemberId } from './types.ts'

/*
 * Member pictures reuse the avatar entry format, one directory per Member. A
 * replacement writes its new entry before dropping older ones, so a failed
 * write keeps the previous picture.
 */

const MEMBER_ID = /^member:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

/** The store of one Member; rejects any id that is not a Host-minted one before it reaches a path join. */
export function memberAvatarRoot(memberId: AgentTeamMemberId): string {
  const uuid = MEMBER_ID.exec(memberId)?.[1]
  if (uuid === undefined) throw new Error(`invalid Member id '${memberId}'`)
  return dshHomePath('agent-team', 'member-avatars', 'v1', uuid)
}

async function entries(root: string): Promise<string[]> {
  try {
    return (await readdir(root)).filter(name => {
      try {
        assertHumanAvatarRef(name)
        return true
      } catch {
        return false
      }
    })
  } catch (error) {
    if (Reflect.get(error as object, 'code') === 'ENOENT') return []
    throw error
  }
}

export async function replaceMemberAvatar(memberId: AgentTeamMemberId, name: string, mediaType: string, bytes: Buffer): Promise<void> {
  const root = memberAvatarRoot(memberId)
  const previous = await entries(root)
  await writeHumanAvatar(root, name, mediaType, bytes)
  await Promise.all(previous.map(ref => removeHumanAvatar(root, ref)))
}

export async function readMemberAvatar(memberId: AgentTeamMemberId): Promise<StoredHumanAvatar | undefined> {
  const root = memberAvatarRoot(memberId)
  const stored = await Promise.all((await entries(root)).map(ref => readHumanAvatar(root, ref)))
  return stored
    .filter(avatar => avatar !== undefined)
    .sort((left, right) => left.uploadedAt.localeCompare(right.uploadedAt))
    .at(-1)
}

export async function removeMemberAvatar(memberId: AgentTeamMemberId): Promise<void> {
  const root = memberAvatarRoot(memberId)
  await Promise.all((await entries(root)).map(ref => removeHumanAvatar(root, ref)))
}
