import { lstat, mkdir, readdir, realpath, rmdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { sanitizeMediaType } from './attachments.ts'
import {
  assertHumanAvatarRef,
  readHumanAvatar,
  readHumanAvatarMeta,
  removeHumanAvatar,
  writeHumanAvatar,
  type StoredHumanAvatar,
} from './human-avatar.ts'
import { HUMAN_AVATAR_MAX_BYTES } from './human-settings.ts'
import type { AgentTeamMemberId } from './types.ts'

/*
 * Member avatars reuse the immutable avatar entry format, one directory per
 * Member. Writes serialize per Member and write the new entry before dropping
 * older ones, so a failed or concurrent write never leaves a partial picture.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MEMBER_ID = /^member:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

const writeQueues = new Map<string, Promise<void>>()

function serializeMemberAvatarWrite<T>(key: string, work: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(key) ?? Promise.resolve()
  const run = previous.then(work, work)
  const tail = run.then(() => undefined, () => undefined)
  writeQueues.set(key, tail)
  void tail.finally(() => {
    if (writeQueues.get(key) === tail) writeQueues.delete(key)
  })
  return run
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && Reflect.get(error, 'code') === 'ENOENT'
}

function isIgnorableEntryError(error: unknown): boolean {
  if (isMissing(error)) return true
  return error instanceof Error && error.message.includes('has invalid metadata')
}

export function memberAvatarsRoot(): string {
  return dshHomePath('agent-team', 'member-avatars', 'v1')
}

/** The store of one Member; rejects any id that is not a Host-minted one before it reaches a path join. */
export function memberAvatarRoot(memberId: AgentTeamMemberId): string {
  const uuid = MEMBER_ID.exec(memberId)?.[1]
  if (uuid === undefined) throw new Error(`invalid Member id '${memberId}'`)
  return join(memberAvatarsRoot(), uuid)
}

/** Resolve one existing Member directory and reject a symlink or a real path outside the store. */
async function existingMemberDir(memberId: AgentTeamMemberId): Promise<string | undefined> {
  const storeRoot = memberAvatarsRoot()
  const lexical = memberAvatarRoot(memberId)
  try {
    const [storePath, dirPath, info] = await Promise.all([realpath(storeRoot), realpath(lexical), lstat(lexical)])
    if (info.isSymbolicLink() || !info.isDirectory() || dirname(dirPath) !== storePath) {
      throw new Error(`Member avatar directory for '${memberId}' is outside the avatar store`)
    }
    return dirPath
  } catch (error) {
    if (isMissing(error)) return undefined
    throw error
  }
}

async function ensureMemberDir(memberId: AgentTeamMemberId): Promise<string> {
  const storeRoot = memberAvatarsRoot()
  const lexical = memberAvatarRoot(memberId)
  await mkdir(storeRoot, { recursive: true })
  await mkdir(lexical, { recursive: true })
  const [storePath, dirPath, info] = await Promise.all([realpath(storeRoot), realpath(lexical), lstat(lexical)])
  if (info.isSymbolicLink() || !info.isDirectory() || dirname(dirPath) !== storePath) {
    throw new Error(`Member avatar directory for '${memberId}' is outside the avatar store`)
  }
  return dirPath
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
    if (isMissing(error)) return []
    throw error
  }
}

function assertMemberAvatarPayload(mediaType: string, bytes: Buffer): string {
  if (bytes.byteLength === 0) throw new Error('Member avatar must not be empty')
  if (bytes.byteLength > HUMAN_AVATAR_MAX_BYTES) throw new Error(`Member avatar exceeds the ${HUMAN_AVATAR_MAX_BYTES} byte limit`)
  const sanitized = sanitizeMediaType(mediaType)
  if (!sanitized.startsWith('image/')) throw new Error(`Member avatar must be an image (got '${mediaType}')`)
  return sanitized
}

function compareEntries(left: { readonly uploadedAt: string; readonly avatarRef: string }, right: { readonly uploadedAt: string; readonly avatarRef: string }): number {
  return left.uploadedAt.localeCompare(right.uploadedAt) || left.avatarRef.localeCompare(right.avatarRef)
}

export interface StoredMemberAvatar extends StoredHumanAvatar {
  readonly avatarRef: string
}

export async function replaceMemberAvatar(
  memberId: AgentTeamMemberId,
  name: string,
  mediaType: string,
  bytes: Buffer,
): Promise<{ readonly avatarRef: string; readonly mediaType: string }> {
  const key = memberAvatarRoot(memberId)
  const storedMediaType = assertMemberAvatarPayload(mediaType, bytes)
  return serializeMemberAvatarWrite(key, async () => {
    const dir = await ensureMemberDir(memberId)
    const previous = await entries(dir)
    const written = await writeHumanAvatar(dir, name, storedMediaType, bytes)
    await Promise.all(previous.map(ref => removeHumanAvatar(dir, ref).catch(() => {})))
    return { avatarRef: written.avatarRef, mediaType: written.mediaType }
  })
}

export async function readMemberAvatar(memberId: AgentTeamMemberId): Promise<StoredMemberAvatar | undefined> {
  const dir = await existingMemberDir(memberId)
  if (dir === undefined) return undefined
  const refs = await entries(dir)
  const loaded = await Promise.all(refs.map(async avatarRef => {
    try {
      const stored = await readHumanAvatar(dir, avatarRef)
      return stored === undefined ? undefined : { ...stored, avatarRef }
    } catch (error) {
      if (isIgnorableEntryError(error)) return undefined
      throw error
    }
  }))
  return loaded
    .filter((entry): entry is StoredMemberAvatar => entry !== undefined)
    .sort(compareEntries)
    .at(-1)
}

/** Lightweight metadata-only index of every Member that currently holds a readable avatar. */
export async function listMemberAvatars(): Promise<Readonly<Record<string, string>>> {
  const storeRoot = memberAvatarsRoot()
  let names: string[]
  try {
    names = await readdir(storeRoot)
  } catch (error) {
    if (isMissing(error)) return Object.freeze({})
    throw error
  }
  const index: Record<string, string> = {}
  await Promise.all(names.map(async name => {
    if (!UUID_PATTERN.test(name)) return
    const memberId = `member:${name}` as AgentTeamMemberId
    let dir: string | undefined
    try {
      dir = await existingMemberDir(memberId)
    } catch {
      return
    }
    if (dir === undefined) return
    const refs = await entries(dir)
    const metas = await Promise.all(refs.map(async avatarRef => {
      try {
        const meta = await readHumanAvatarMeta(dir, avatarRef)
        return meta === undefined ? undefined : { avatarRef, uploadedAt: meta.uploadedAt }
      } catch (error) {
        if (isIgnorableEntryError(error)) return undefined
        return undefined
      }
    }))
    const latest = metas
      .filter((entry): entry is { readonly avatarRef: string; readonly uploadedAt: string } => entry !== undefined)
      .sort(compareEntries)
      .at(-1)
    if (latest !== undefined) index[memberId] = latest.avatarRef
  }))
  return Object.freeze(index)
}

export async function removeMemberAvatar(memberId: AgentTeamMemberId): Promise<void> {
  const key = memberAvatarRoot(memberId)
  await serializeMemberAvatarWrite(key, async () => {
    const dir = await existingMemberDir(memberId)
    if (dir === undefined) return
    await Promise.all((await entries(dir)).map(ref => removeHumanAvatar(dir, ref)))
    await rmdir(dir).catch(() => {})
  })
}
