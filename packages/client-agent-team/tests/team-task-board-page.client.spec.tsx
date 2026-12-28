// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { act, fireEvent, waitFor, within } from '@testing-library/react'
import { usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { runtimeWithTeam } from './harness.tsx'

usePinnedBrowserLanguages('zh-CN')

describe('Team task board page', () => {
  it('filters by current obligations, separately from accountability and eligibility', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true })
    const human = { memberId: 'member:human', name: 'human' }
    const lead = { memberId: 'member:reeve', name: 'Reeve' }
    const review = { workspaceId: 'w1', projectRef: 'project:engineering', projectName: 'engineering', liveClaimOwners: [],
      accountableOwner: lead, lastActivitySequence: 4, lastActivityAt: '2026-10-14T09:00:00.000Z', relation: 'project-owner',
      canAccept: true, needsAcceptance: false }
    const task = { taskRef: 'task:1', projectRef: 'project:engineering', threadRef: 'thread:1', status: 'in_review',
      resolution: 'open', accountable: lead.memberId, sourceThreadRefs: [] }
    b.loadTaskBoard.mockImplementation(async ({ workspaceId }) => ({ ok: true, value: { humanMemberId: human.memberId, open: workspaceId !== 'w1' ? [] : [
      { ...review, task, threadRef: task.threadRef, taskNumber: 1, subject: '修复', reviewRecipient: lead },
      { ...review, task: { ...task, taskRef: 'task:2', threadRef: 'thread:2' }, threadRef: 'thread:2', taskNumber: 2,
        subject: '回归', reviewRecipient: human, needsAcceptance: true, nextAction: 'accept' },
      { ...review, task: { ...task, taskRef: 'task:3', threadRef: 'thread:3', status: 'in_progress', accountable: human.memberId },
        threadRef: 'thread:3', taskNumber: 3, subject: '上线', accountableOwner: human, relation: 'accountable' },
    ], finished: [], finishedTruncated: false } }))
    fireEvent.click(await b.view.findByRole('button', { name: '任务看板' }))
    const pending = await b.view.findByRole('button', { name: '待我处理 (1)' })
    expect(b.view.getByText('待 @Reeve 验收')).toBeTruthy()
    fireEvent.click(pending)
    expect(b.view.getByText('待你验收')).toBeTruthy()
    expect(b.view.queryByText('待 @Reeve 验收')).toBeNull()
    expect(b.view.queryByText(/engineering: 上线/)).toBeNull()
    fireEvent.click(b.view.getByRole('button', { name: '我负责或执行 (1)' }))
    expect(b.view.getByText(/engineering: 上线/)).toBeTruthy()
    expect(b.view.queryByText('待你验收')).toBeNull()
  })

  it('groups every Workspace\'s open Tasks by state, marks itself current, and opens a card at the Thread level', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true, seedTaskStatus: 'todo', seededMessages: [
      { body: '实现 API 网关\n细节在 Thread 里', occurredAt: '2026-10-14T09:00:00.000Z' },
    ] })
    // The board is a global face: its sidebar row sits beside the Inbox and,
    // while the page stands, it — not the Workspace selector — carries
    // aria-current, because no Workspace overview is open underneath.
    const boardButton = await b.view.findByRole('button', { name: '任务看板' })
    fireEvent.click(boardButton)
    const surface = await waitFor(() => {
      const element = b.view.container.querySelector('[data-team-task-board]')
      expect(element).toBeTruthy()
      return element as HTMLElement
    })
    expect(within(surface).getByRole('heading', { name: '任务看板' })).toBeTruthy()
    expect(within(surface).getByText('所有项目中待处理、进行中和待验收的任务')).toBeTruthy()
    await waitFor(() => { expect(boardButton.getAttribute('aria-current')).toBe('page') })
    expect(b.view.getByRole('button', { name: '收件箱' }).getAttribute('aria-current')).toBeNull()
    const trigger = b.view.container.querySelector<HTMLButtonElement>('[data-team-workspace-trigger]')
    expect(trigger?.getAttribute('aria-current')).toBeNull()

    // The seeded Task lands in its state column; the entry names its Project,
    // its opener line, the accountable owner, and nobody executing it. The
    // bounded subject drops the body: the detail lives in the Thread.
    const card = await within(surface).findByRole('button', { name: /Task #1/ })
    expect(card.textContent).toContain('engineering')
    expect(card.textContent).toContain('实现 API 网关')
    expect(card.textContent).not.toContain('细节在 Thread 里')
    expect(card.textContent).toContain('你负责')
    expect(card.textContent).toContain('待认领')
    expect(card.querySelector('time')?.getAttribute('dateTime')).toBe('2026-10-14T09:00:00.000Z')

    // A card opens the Task's own Thread level and leaves the global face,
    // so the sidebar marker moves off the board row.
    fireEvent.click(card)
    expect(await b.view.findByRole('heading', { name: /Task #1/ })).toBeTruthy()
    await waitFor(() => { expect(boardButton.getAttribute('aria-current')).toBeNull() })
    expect(b.view.container.querySelector('[data-team-task-board]')).toBeNull()
  })

  it('states the empty board alone: no column heads stand beside the empty message', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true })
    fireEvent.click(await b.view.findByRole('button', { name: '任务看板' }))
    const surface = await waitFor(() => {
      const element = b.view.container.querySelector('[data-team-task-board]')
      expect(element).toBeTruthy()
      return element as HTMLElement
    })
    expect(await within(surface).findByText('还没有待处理的任务')).toBeTruthy()
    // The empty state is the whole story: the Project board hides its columns
    // when every one of them is empty, and this page answers to the same rule.
    expect(within(surface).queryByText('待处理')).toBeNull()
    expect(within(surface).queryByText('进行中')).toBeNull()
    expect(within(surface).queryByText('待验收')).toBeNull()
  })

  it('reports a failed board load through the Host error and keeps the page alive', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true })
    b.failTaskBoard('看板不可用')
    fireEvent.click(await b.view.findByRole('button', { name: '任务看板' }))
    const surface = await waitFor(() => {
      const element = b.view.container.querySelector('[data-team-task-board]')
      expect(element).toBeTruthy()
      return element as HTMLElement
    })
    expect(await within(surface).findByRole('alert')).toBeTruthy()
    expect(within(surface).getByText('看板不可用')).toBeTruthy()
    b.failTaskBoard()
    fireEvent.click(within(surface).getByRole('button', { name: '重试' }))
    expect(await within(surface).findByText('还没有待处理的任务')).toBeTruthy()
  })

  it('hides stale actions after refresh fails and ignores an older board that arrives after retry', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true, seedTaskStatus: 'in_review',
      seededMessages: [{ body: '旧版导出', occurredAt: '2026-10-14T09:00:00.000Z' }] })
    fireEvent.click(await b.view.findByRole('button', { name: '任务看板' }))
    const board = within(b.view.container.querySelector<HTMLElement>('[data-team-task-board]')!)
    await board.findByText('待你验收')
    await b.changeDispatchesReady()
    const hold = Promise.withResolvers<void>()
    const read = b.loadTaskBoard.getMockImplementation()!
    b.loadTaskBoard.mockImplementationOnce(async input => {
      const value = await read(input)
      await hold.promise
      return value
    })
    b.publishGlobalUpdate()
    await b.changeDispatchesReady()
    b.failTaskBoard('无法更新')
    b.publishGlobalUpdate()
    await board.findByRole('alert')
    expect(board.queryByText('待你验收')).toBeNull()
    b.loadTaskBoard.mockImplementation(async () => ({ ok: true, value: { humanMemberId: 'member:human', open: [], finished: [], finishedTruncated: false } }))
    fireEvent.click(board.getByRole('button', { name: '重试' }))
    await board.findByText('还没有待处理的任务')
    await act(async () => { hold.resolve() })
    expect(board.queryByText('待你验收')).toBeNull()
    await b.runtime.dispose()
  })

  it('stays global by default across Workspaces, displays Workspace provenance on cards, and filters by Workspace', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true })
    b.loadTaskBoard.mockImplementation(async ({ workspaceId }: { workspaceId: string }) => ({
      ok: true,
      value: {
        humanMemberId: 'member:human',
        finishedTruncated: false,
        finished: [],
        open: workspaceId === 'w1'
          ? [{
            workspaceId: 'w1',
            projectRef: 'project:engineering',
            projectName: 'engineering',
            threadRef: 'thread:w1',
            taskNumber: 1,
            subject: '打通多工作区看板',
            lastActivityAt: '2026-10-14T09:00:00.000Z',
            lastActivitySequence: 10,
            relation: 'accountable',
            needsAcceptance: false,
            accountableOwner: { memberId: 'member:human', kind: 'human', name: 'Human', state: 'enabled' },
            liveClaimOwners: [],
            task: { taskRef: 'task:w1', threadRef: 'thread:w1', projectRef: 'project:engineering', status: 'todo', resolution: 'open', accountable: 'member:human', sourceThreadRefs: [] },
          }]
          : [{
            workspaceId: 'w2',
            projectRef: 'project:studio',
            projectName: 'studio',
            threadRef: 'thread:w2',
            taskNumber: 2,
            subject: '校对多语种脚本',
            lastActivityAt: '2026-10-14T10:00:00.000Z',
            lastActivitySequence: 20,
            relation: 'accountable',
            needsAcceptance: true,
            accountableOwner: { memberId: 'member:human', kind: 'human', name: 'Human', state: 'enabled' },
            liveClaimOwners: [],
            task: { taskRef: 'task:w2', threadRef: 'thread:w2', projectRef: 'project:studio', status: 'in_review', resolution: 'open', accountable: 'member:human', sourceThreadRefs: [] },
          }],
      },
    }) as never)

    fireEvent.click(await b.view.findByRole('button', { name: '任务看板' }))
    const surface = await waitFor(() => {
      const element = b.view.container.querySelector('[data-team-task-board]')
      expect(element).toBeTruthy()
      return element as HTMLElement
    })

    const allChip = await within(surface).findByRole('button', { name: '全部工作区 (2)' })
    expect(allChip.getAttribute('aria-pressed')).toBe('true')
    expect(surface.textContent).toContain('Alpha / engineering: 打通多工作区看板')
    expect(surface.textContent).toContain('Beta / studio: 校对多语种脚本')

    const betaChip = within(surface).getByRole('button', { name: 'Beta (1)' })
    fireEvent.click(betaChip)
    expect(betaChip.getAttribute('aria-pressed')).toBe('true')
    expect(surface.textContent).not.toContain('打通多工作区看板')
    expect(surface.textContent).toContain('studio: 校对多语种脚本')

    fireEvent.click(allChip)
    expect(allChip.getAttribute('aria-pressed')).toBe('true')
    expect(surface.textContent).toContain('Alpha / engineering: 打通多工作区看板')
  })
})
