import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { memberAvatarRoot, readMemberAvatar, removeMemberAvatar, replaceMemberAvatar } from '../src/member-avatar.ts'
import type { AgentTeamMemberId } from '../src/types.ts'
import { harness } from './helpers/host-harness.ts'

const memberId = 'member:d14274b3-4671-48ea-bd63-c33bfad1f3c4' as AgentTeamMemberId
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
  it('keeps one picture per Member across replacement and removal', async () => {
    expect(await readMemberAvatar(memberId)).toBeUndefined()
    await replaceMemberAvatar(memberId, 'a.png', 'image/png', Buffer.from([1]))
    await replaceMemberAvatar(memberId, 'b.png', 'image/png', Buffer.from([2]))
    expect((await readMemberAvatar(memberId))?.bytes).toEqual(Buffer.from([2]))
    expect(await readdir(memberAvatarRoot(memberId))).toHaveLength(1)
    await removeMemberAvatar(memberId)
    expect(await readMemberAvatar(memberId)).toBeUndefined()
  })

  it('keeps the previous picture when a replacement is refused', async () => {
    await replaceMemberAvatar(memberId, 'a.png', 'image/png', Buffer.from([1]))
    await expect(replaceMemberAvatar(memberId, 'a.txt', 'text/plain', Buffer.from([2]))).rejects.toThrow('must be an image')
    expect((await readMemberAvatar(memberId))?.bytes).toEqual(Buffer.from([1]))
  })

  it('refuses ids that could leave the store', async () => {
    await expect(readMemberAvatar('member:../outside' as AgentTeamMemberId)).rejects.toThrow('invalid Member id')
  })

  it('refuses a write for an unknown Member through the Remote', async () => {
    const { ctx, close } = await harness({ workspaceIds: [], dshHome: home })
    try {
      await expect(ctx.agentTeam.putMemberAvatar({ memberId, name: 'a.png', mediaType: 'image/png', bytesBase64: 'AQ==' }))
        .rejects.toThrow('unknown Member')
      await expect(ctx.agentTeam.getMemberAvatar({ memberId })).resolves.toEqual({})
    } finally {
      await close()
    }
  })
})
