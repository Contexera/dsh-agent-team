import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HUMAN_AVATAR_MAX_BYTES } from '../src/human-settings.ts'
import {
  listMemberAvatars,
  memberAvatarRoot,
  memberAvatarsRoot,
  readMemberAvatar,
  removeMemberAvatar,
  replaceMemberAvatar,
} from '../src/member-avatar.ts'
import type { AgentTeamMemberId, AgentTeamRequestId } from '../src/types.ts'
import { harness } from './helpers/host-harness.ts'

const memberId = 'member:d14274b3-4671-48ea-bd63-c33bfad1f3c4' as AgentTeamMemberId
const otherMemberId = 'member:2b38c682-6fd5-465c-a12a-e3766c9fd865' as AgentTeamMemberId
const previousHome = process.env.DSH_HOME
let home: string

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'agent-team-member-avatar-'))
  process.env.DSH_HOME = home
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
})

describe('Member avatar store', () => {
  it('keeps one avatar per Member across replacement, index listing, and removal', async () => {
    expect(await readMemberAvatar(memberId)).toBeUndefined()
    expect(await listMemberAvatars()).toEqual({})

    const first = await replaceMemberAvatar(memberId, 'a.png', 'image/png', Buffer.from([1]))
    expect(await listMemberAvatars()).toEqual({ [memberId]: first.avatarRef })

    const second = await replaceMemberAvatar(memberId, 'b.png', 'image/png', Buffer.from([2]))
    expect(second.avatarRef).not.toBe(first.avatarRef)
    expect((await readMemberAvatar(memberId))?.bytes).toEqual(Buffer.from([2]))
    expect(await readdir(memberAvatarRoot(memberId))).toHaveLength(1)
    expect(await listMemberAvatars()).toEqual({ [memberId]: second.avatarRef })

    await removeMemberAvatar(memberId)
    expect(await readMemberAvatar(memberId)).toBeUndefined()
    expect(await listMemberAvatars()).toEqual({})
    await expect(readdir(memberAvatarRoot(memberId))).rejects.toThrow()
  })

  it('keeps the previous avatar and uses Member-facing errors when a replacement is refused', async () => {
    await replaceMemberAvatar(memberId, 'a.png', 'image/png', Buffer.from([1]))
    await expect(replaceMemberAvatar(memberId, 'a.txt', 'text/plain', Buffer.from([2])))
      .rejects.toThrow('Member avatar must be an image')
    await expect(replaceMemberAvatar(memberId, 'empty.png', 'image/png', Buffer.alloc(0)))
      .rejects.toThrow('Member avatar must not be empty')
    await expect(replaceMemberAvatar(memberId, 'huge.png', 'image/png', Buffer.alloc(HUMAN_AVATAR_MAX_BYTES + 1)))
      .rejects.toThrow(`Member avatar exceeds the ${HUMAN_AVATAR_MAX_BYTES} byte limit`)
    expect((await readMemberAvatar(memberId))?.bytes).toEqual(Buffer.from([1]))
  })

  it('refuses ids or symlinks that could escape the store', async () => {
    await expect(readMemberAvatar('member:../outside' as AgentTeamMemberId)).rejects.toThrow('invalid Member id')

    const outside = await mkdtemp(join(tmpdir(), 'agent-team-member-avatar-outside-'))
    try {
      await mkdir(memberAvatarsRoot(), { recursive: true })
      await symlink(outside, memberAvatarRoot(otherMemberId))
      await expect(readMemberAvatar(otherMemberId)).rejects.toThrow('outside the avatar store')
      await expect(replaceMemberAvatar(otherMemberId, 'a.png', 'image/png', Buffer.from([1])))
        .rejects.toThrow('outside the avatar store')
      expect(await listMemberAvatars()).toEqual({})
    } finally {
      await rm(outside, { recursive: true, force: true })
    }
  })

  it('serializes concurrent replacements and removals for one Member', async () => {
    const ops = [
      replaceMemberAvatar(memberId, '1.png', 'image/png', Buffer.from([1])),
      replaceMemberAvatar(memberId, '2.png', 'image/png', Buffer.from([2])),
      replaceMemberAvatar(memberId, '3.png', 'image/png', Buffer.from([3])),
    ]
    const results = await Promise.all(ops)
    const stored = await readMemberAvatar(memberId)
    expect(stored?.avatarRef).toBe(results[2]!.avatarRef)
    expect(stored?.bytes).toEqual(Buffer.from([3]))
    expect(await readdir(memberAvatarRoot(memberId))).toHaveLength(1)

    await Promise.all([
      replaceMemberAvatar(memberId, '4.png', 'image/png', Buffer.from([4])),
      removeMemberAvatar(memberId),
    ])
    expect(await readMemberAvatar(memberId)).toBeUndefined()
    expect(await listMemberAvatars()).toEqual({})
  })

  it('ignores a corrupted entry when a valid entry is present', async () => {
    const good = await replaceMemberAvatar(memberId, 'good.png', 'image/png', Buffer.from([9]))
    const corruptDir = join(memberAvatarRoot(memberId), randomUUID())
    await mkdir(corruptDir, { recursive: true })
    await writeFile(join(corruptDir, 'meta.json'), '{not-json', 'utf8')

    const stored = await readMemberAvatar(memberId)
    expect(stored?.avatarRef).toBe(good.avatarRef)
    expect(stored?.bytes).toEqual(Buffer.from([9]))
    expect(await listMemberAvatars()).toEqual({ [memberId]: good.avatarRef })
  })

  it('enforces Member existence, rejects writes to archived Members, and cleans up on permanent removal', async () => {
    const { ctx, close } = await harness({
      workspaceIds: ['ws-1' as never],
      dshHome: home,
      prepare: ctx => {
        Object.assign(ctx.workspaceRegistry, { archivedSessionIds: [] })
      },
    })
    try {
      await expect(ctx.agentTeam.putMemberAvatar({ memberId, name: 'a.png', mediaType: 'image/png', bytesBase64: 'AQ==' }))
        .rejects.toThrow('unknown Member')
      await expect(ctx.agentTeam.getMemberAvatar({ memberId })).resolves.toEqual({})
      await expect(ctx.agentTeam.listMemberAvatars({})).resolves.toEqual({ avatars: {} })

      const created = await ctx.agentTeam.addMember({
        requestId: 'req-avatar-add' as AgentTeamRequestId,
        workspaceId: 'ws-1' as never,
        handle: 'builder',
        description: 'Builds things',
        presetId: 'team-member',
        projectRefs: [],
        model: { provider: 'mock', model: 'mock' },
      })
      const id = created.status.member.memberId
      const put = await ctx.agentTeam.putMemberAvatar({ memberId: id, name: 'a.png', mediaType: 'image/png', bytesBase64: 'AQ==' })
      expect(put.memberId).toBe(id)
      expect(put.avatarRef).toBeTruthy()
      await expect(ctx.agentTeam.listMemberAvatars({})).resolves.toEqual({ avatars: { [id]: put.avatarRef } })
      await expect(ctx.agentTeam.getMemberAvatar({ memberId: id })).resolves.toEqual({
        avatar: { avatarRef: put.avatarRef, mediaType: 'image/png', bytesBase64: 'AQ==' },
      })

      await ctx.agentTeam.archiveMember({ requestId: 'req-avatar-archive' as AgentTeamRequestId, memberId: id })
      await expect(ctx.agentTeam.putMemberAvatar({ memberId: id, name: 'b.png', mediaType: 'image/png', bytesBase64: 'Ag==' }))
        .rejects.toThrow('archived Member')
      await expect(ctx.agentTeam.removeMemberAvatar({ memberId: id }))
        .rejects.toThrow('archived Member')
      // Historical messages of an archived Member still read its avatar.
      await expect(ctx.agentTeam.getMemberAvatar({ memberId: id })).resolves.toEqual({
        avatar: { avatarRef: put.avatarRef, mediaType: 'image/png', bytesBase64: 'AQ==' },
      })

      await ctx.agentTeam.removeMember({ requestId: 'req-avatar-remove' as AgentTeamRequestId, memberId: id })
      await expect(ctx.agentTeam.getMemberAvatar({ memberId: id })).resolves.toEqual({})
      await expect(ctx.agentTeam.listMemberAvatars({})).resolves.toEqual({ avatars: {} })
    } finally {
      await close()
    }
  })
})
