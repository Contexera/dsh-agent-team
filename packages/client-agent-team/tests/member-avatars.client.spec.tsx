// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { AgentTeamClientMemberStatus, AgentTeamMemberId } from '@contexera/dsh-agent-team/types'
import { en } from '../src/client/locales.ts'
import type { TeamSidebarProps } from '../src/client/slots.ts'
import { attachMemberAvatarHost, type MemberAvatarPayload } from '../src/client/member-avatars.ts'
import { MemberAvatarSection } from '../src/client/MemberAvatarSection.tsx'
import { TeamAvatarStack } from '../src/client/TeamAvatarStack.tsx'
import { TeamMemberAvatar } from '../src/client/TeamMemberAvatar.tsx'
import { TeamMessage } from '../src/client/TeamMessage.tsx'

afterEach(() => {
  cleanup()
  attachMemberAvatarHost(undefined)
  vi.restoreAllMocks()
})

const t = ((key: keyof typeof en, params?: Record<string, string>) => {
  let text: string = en[key]
  if (params !== undefined) {
    for (const [name, value] of Object.entries(params)) text = text.replace(`{${name}}`, value)
  }
  return text
}) as TeamSidebarProps['t']

const memberId = 'member:d14274b3-4671-48ea-bd63-c33bfad1f3c4' as AgentTeamMemberId
const emptyMemberId = 'member:8c7e95a3-7383-4205-88c5-ef2545d8b112' as AgentTeamMemberId
const status = {
  presence: 'available',
  member: { memberId, handle: 'builder' },
} as unknown as AgentTeamClientMemberStatus
const emptyStatus = {
  presence: 'available',
  member: { memberId: emptyMemberId, handle: 'reviewer' },
} as unknown as AgentTeamClientMemberStatus

describe('Member avatars', () => {
  it('shows a chosen avatar across seats and returns to the initial after removal', async () => {
    let stored: string | undefined
    const replace = vi.fn(async () => { stored = 'data:image/png;base64,AQ==' })
    attachMemberAvatarHost({ load: async () => stored, replace, remove: async () => { stored = undefined } })
    const view = render(
      <>
        <TeamMemberAvatar status={status} t={t} />
        <TeamMessage senderName="builder" memberId={memberId} human={false} body="Ready" />
        <TeamAvatarStack owners={[{ memberId, name: 'builder' }]} label="Owners" />
        <MemberAvatarSection status={status} disabled={false} t={t} />
      </>,
    )
    const file = new File([new Uint8Array([1])], 'me.png', { type: 'image/png' })
    fireEvent.change(view.container.querySelector('input[type="file"]')!, { target: { files: [file] } })
    await waitFor(() => {
      const images = [...view.container.querySelectorAll('img')]
      expect(images).toHaveLength(4)
      expect(images.every(node => node.getAttribute('src') === stored)).toBe(true)
    })
    expect(replace).toHaveBeenCalledWith(memberId, file)
    fireEvent.click(view.getByText(en.humanSettingsRemoveAvatar))
    await waitFor(() => { expect(view.container.querySelectorAll('img')).toHaveLength(0) })
    expect(view.container.querySelector('[role="img"]')?.textContent).toContain('B')
    expect(view.container.querySelector('[data-team-member-photo] [data-avatar="initial"]')?.textContent).toBe('B')
  })

  it('uses the metadata index to skip byte loads for Members without an avatar and manages object URLs', async () => {
    let createdCount = 0
    const createdUrls: string[] = []
    const revokedUrls: string[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      createdCount += 1
      const url = `blob:member-avatar-${createdCount}`
      createdUrls.push(url)
      return url
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(url => { revokedUrls.push(url) })

    let payload: MemberAvatarPayload | undefined = { avatarRef: 'ref-1', mediaType: 'image/png', bytesBase64: 'AQ==' }
    const list = vi.fn(async () => ({ [memberId]: 'ref-1' }))
    const load = vi.fn(async (id: AgentTeamMemberId) => (id === memberId ? payload : undefined))
    attachMemberAvatarHost({
      list,
      load,
      replace: async () => { payload = { avatarRef: 'ref-2', mediaType: 'image/png', bytesBase64: 'Ag==' } },
      remove: async () => { payload = undefined },
    })

    const view = render(
      <>
        <TeamMemberAvatar status={status} t={t} />
        <TeamMemberAvatar status={emptyStatus} t={t} />
        <MemberAvatarSection status={status} disabled={false} t={t} />
      </>,
    )

    await waitFor(() => {
      expect(view.container.querySelector('img')?.getAttribute('src')).toBe('blob:member-avatar-1')
    })
    expect(list).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith(memberId)

    // Replacing revokes the previous object URL and adopts the new one.
    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [new File([new Uint8Array([2])], 'next.png', { type: 'image/png' })] },
    })
    await waitFor(() => {
      expect(view.container.querySelector('img')?.getAttribute('src')).toBe('blob:member-avatar-2')
    })
    expect(revokedUrls).toContain('blob:member-avatar-1')

    // Detaching revokes the active object URL.
    attachMemberAvatarHost(undefined)
    expect(revokedUrls).toContain('blob:member-avatar-2')
    expect(createdUrls).toEqual(['blob:member-avatar-1', 'blob:member-avatar-2'])
  })

  it('refuses non-image and empty files without writing', () => {
    const replace = vi.fn(async () => {})
    attachMemberAvatarHost({ load: async () => undefined, replace, remove: async () => {} })
    const view = render(<MemberAvatarSection status={status} disabled={false} t={t} />)

    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] },
    })
    expect(view.getByRole('alert').textContent).toBe(en.humanSettingsAvatarNotImage)

    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [new File([], 'empty.png', { type: 'image/png' })] },
    })
    expect(view.getByRole('alert').textContent).toBe(en.memberAvatarEmpty)
    expect(replace).not.toHaveBeenCalled()
  })

  it('shows Removing on the remove button without switching Replace to Uploading', async () => {
    let finishRemove!: () => void
    const remove = vi.fn(() => new Promise<void>(resolve => { finishRemove = resolve }))
    let stored: string | undefined = 'data:image/png;base64,AQ=='
    attachMemberAvatarHost({
      load: async () => stored,
      replace: async () => {},
      remove: async () => { await remove(); stored = undefined },
    })

    const view = render(<MemberAvatarSection status={status} disabled={false} t={t} />)
    await waitFor(() => { expect(view.getByText(en.humanSettingsRemoveAvatar)).toBeTruthy() })

    fireEvent.click(view.getByText(en.humanSettingsRemoveAvatar))
    expect(view.getByText(en.humanSettingsRemovingAvatar)).toBeTruthy()
    expect(view.getByText(en.humanSettingsReplace)).toBeTruthy()
    expect(view.queryByText(en.humanSettingsUploading)).toBeNull()

    finishRemove()
    await waitFor(() => { expect(view.getByText(en.humanSettingsUpload)).toBeTruthy() })
  })

  it('reports a saved refresh warning instead of a save failure when post-write readback fails', async () => {
    let loads = 0
    attachMemberAvatarHost({
      load: async () => {
        loads += 1
        if (loads === 1) return undefined
        throw new Error('connection dropped')
      },
      replace: async () => {},
      remove: async () => {},
    })

    const view = render(<MemberAvatarSection status={status} disabled={false} t={t} />)
    await waitFor(() => { expect(loads).toBe(1) })
    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [new File([new Uint8Array([1])], 'me.png', { type: 'image/png' })] },
    })
    await waitFor(() => {
      expect(view.getByRole('status').textContent).toContain('connection dropped')
    })
    expect(view.queryByRole('alert')).toBeNull()
  })

  it('ignores non-image media types returned from the Host', async () => {
    attachMemberAvatarHost({
      load: async () => ({ avatarRef: 'bad', mediaType: 'text/html', bytesBase64: 'PGgxPmhpPC9oMT4=' }),
      replace: async () => {},
      remove: async () => {},
    })
    const view = render(<TeamMemberAvatar status={status} t={t} />)
    await waitFor(() => {
      expect(view.container.querySelector('img')).toBeNull()
      expect(view.container.querySelector('[role="img"]')?.textContent).toContain('B')
    })
  })
})
