// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { AgentTeamClientMemberStatus } from '@contexera/dsh-agent-team/types'
import { en } from '../src/client/locales.ts'
import type { TeamSidebarProps } from '../src/client/slots.ts'
import { attachMemberAvatarHost } from '../src/client/member-avatars.ts'
import { MemberAvatarSection } from '../src/client/MemberAvatarSection.tsx'
import { TeamMemberAvatar } from '../src/client/TeamMemberAvatar.tsx'

afterEach(() => { cleanup(); attachMemberAvatarHost(undefined) })

const t = ((key: keyof typeof en) => en[key]) as TeamSidebarProps['t']
const status = {
  presence: 'available',
  member: { memberId: 'member:d14274b3-4671-48ea-bd63-c33bfad1f3c4', handle: 'builder' },
} as unknown as AgentTeamClientMemberStatus

describe('Member pictures', () => {
  it('shows a chosen picture on the avatar and returns to the initial after removal', async () => {
    let stored: string | undefined
    const replace = vi.fn(async () => { stored = 'data:image/png;base64,AQ==' })
    attachMemberAvatarHost({ load: async () => stored, replace, remove: async () => { stored = undefined } })
    const view = render(<><TeamMemberAvatar status={status} t={t} /><MemberAvatarSection status={status} disabled={false} t={t} /></>)
    const file = new File([new Uint8Array([1])], 'me.png', { type: 'image/png' })
    fireEvent.change(view.container.querySelector('input[type="file"]')!, { target: { files: [file] } })
    await waitFor(() => { expect(view.container.querySelector('img')?.getAttribute('src')).toBe(stored) })
    expect(replace).toHaveBeenCalledWith(status.member.memberId, file)
    fireEvent.click(view.getByText(en.humanSettingsRemoveAvatar))
    await waitFor(() => { expect(view.container.querySelector('img')).toBeNull() })
    expect(view.container.querySelector('[role="img"]')?.textContent).toContain('B')
  })

  it('refuses a file that is not an image without writing', () => {
    const replace = vi.fn(async () => {})
    attachMemberAvatarHost({ load: async () => undefined, replace, remove: async () => {} })
    const view = render(<MemberAvatarSection status={status} disabled={false} t={t} />)
    fireEvent.change(view.container.querySelector('input[type="file"]')!, { target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] } })
    expect(view.getByRole('alert').textContent).toBe(en.humanSettingsAvatarNotImage)
    expect(replace).not.toHaveBeenCalled()
  })
})
