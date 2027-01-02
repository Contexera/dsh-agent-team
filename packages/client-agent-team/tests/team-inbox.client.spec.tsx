// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { fireEvent, waitFor, within } from '@testing-library/react'
import { usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { runtimeWithTeam } from './harness.tsx'
import { flushRefreshes, useRefreshClock } from './bench/refresh-clock.ts'
import { STORAGE_KEY } from '../src/client/navigation.ts'

usePinnedBrowserLanguages('zh-CN')

/** One Inbox row as the Host emits it; workspaceId tags the source Workspace. */
function inboxRow(workspaceId: string, threadRef: string, overrides: Record<string, unknown> = {}): { readonly workspaceId: string } & Record<string, unknown> {
  return {
    workspaceId,
    projectRef: 'project:engineering',
    projectName: 'engineering',
    taskNumber: 1,
    task: { taskRef: 'task:1', projectRef: 'project:engineering', threadRef, status: 'in_progress', resolution: 'open', accountable: 'member:human' },
    thread: { threadRef, taskRef: 'task:1', revision: 5 },
    unreadCount: 1,
    directCount: 1,
    previewText: 'Decision needed on the rollout',
    newestSequence: 9,
    newestOccurredAt: '2026-09-13T04:00:00.000Z',
    // The Host resolves who the row's instant came from, so a row never needs a
    // Member view of its own to name them.
    newestActor: { memberId: 'member:iris', name: 'iris' },
    // Nor a roster to draw a Task's live owners: the Host resolves those too, and
    // an Inbox row leads with them the same way the Project feed's entry does.
    liveClaimOwners: [], reminders: [],
    ...overrides,
  }
}

/** One Main stream Inbox row as the Host emits it. */
function mainInboxRow(workspaceId: string, overrides: Record<string, unknown> = {}): { readonly workspaceId: string } & Record<string, unknown> {
  return {
    workspaceId,
    projectRef: 'project:engineering',
    projectName: 'engineering',
    unreadCount: 3,
    directCount: 0,
    previewText: 'Anyone seen the build?',
    newestSequence: 15,
    newestOccurredAt: '2026-09-13T04:00:00.000Z',
    newestActor: { memberId: 'member:iris', name: 'iris' },
    ...overrides,
  }
}

/** The one count capsule a queue row may hold, by the attribute every capsule carries. */
function capsuleOf(row: HTMLElement): HTMLElement | null {
  return row.querySelector('[data-team-count-badge]')
}

/** The one unread dot the Inbox entry may hold, by the attribute the mark carries. */
function dotOf(card: HTMLElement): HTMLElement | null {
  return card.querySelector('[data-team-inbox-dot]')
}

/**
 * The Inbox entry's visible statement is a dot, so the quantity a spec used to
 * wait on moved to the one place it still is: the control's own name. Waiting on
 * the name is the stronger sync point — it fails while the count is stale — and
 * the dot is asserted with it, since a name that says "unread" over a sidebar
 * showing nothing is exactly the drift this pair catches. Count zero is the
 * absence of both.
 */
async function waitForEntryUnread(entry: HTMLElement, count: number): Promise<void> {
  await waitFor(() => expect(entry.getAttribute('aria-label')).toBe(count === 0 ? '收件箱' : `收件箱，${count} 条未读`))
  expect(dotOf(entry) === null).toBe(count === 0)
}

/** The leading Member circle every row holds, whatever it does or does not count. */
function actorOf(row: HTMLElement): HTMLElement | null {
  return row.querySelector('[role="img"][aria-label^="最新来自"]')
}

describe('Team Inbox surfaces', () => {
  it('marks the cross-Workspace unread on the wide card with a dot and hides it at zero', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    expect(card.getAttribute('aria-current')).toBeNull()
    // Zero is the absence of a mark rather than a mark standing there empty, and
    // the quantity the dot replaced is not gone: it is the control's own name, so
    // the sidebar stays quiet and still answers "how much" when asked.
    expect(dotOf(card)).toBeNull()
    expect(card.getAttribute('aria-label')).toBe('收件箱')
    // Waiting for the parked probe to register keeps the first publish a
    // wake the badge sees, so no sacrificial seed is needed.
    // The second row carries more unread than mentions, so the name can only
    // read 6 by counting the whole unread slice rather than the mentions.
    await b.changeSubscriptionsReady()
    b.seedInbox([inboxRow('w1', 'thread:w1'), inboxRow('w2', 'thread:w2', { directCount: 2, unreadCount: 5 })])
    await waitForEntryUnread(card, 6)
  })

  it('opens the Inbox page from the card with rows and marks the card as the current page', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    await b.changeSubscriptionsReady()
    b.seedInbox([inboxRow('w2', 'thread:w2')])
    await waitForEntryUnread(card, 1)
    fireEvent.click(card)
    // The rows replace the empty state: one merged row for the seeded Workspace.
    // The row addresses the reader by Project, not by Workspace: with a single
    // Workspace on screen that name is the same on every row, so the identity
    // line spends its first position on what actually varies.
    const row = await b.view.findByRole('button', { name: /#engineering/ })
    expect(row.textContent).not.toContain('Beta')
    expect(row.textContent).toContain('Task #1')
    expect(row.textContent).toContain('Decision needed on the rollout')
    // Every row leads with the person its instant came from, and the row that
    // named the reader closes its identity line with the queue's own quantity:
    // the mention split behind that count is not a second visible count, it
    // rides the capsule's name, which the control's accessible name inherits.
    expect(actorOf(row)?.getAttribute('aria-label')).toBe('最新来自 @iris')
    const capsule = capsuleOf(row)!
    expect(capsule.textContent).toBe('1')
    expect(capsule.getAttribute('aria-label')).toBe('1 条未读，其中 1 条直接通知')
    expect(capsule.getAttribute('title')).toBe('1 条未读，其中 1 条直接通知')
    expect(row.textContent).not.toContain('提及')
    expect(row.textContent).not.toContain('@1')
    expect(b.view.container.querySelector('[data-team-inbox] time')?.getAttribute('dateTime')).toBe('2026-09-13T04:00:00.000Z')
    expect(b.view.queryByText('收件箱是空的')).toBeNull()
    // The queue carries the same header band as Project and Thread: its name
    // plus what the queue currently holds, as segments the reader scans rather
    // than a clause to parse.
    expect(b.view.getByRole('heading', { name: '收件箱' })).toBeTruthy()
    expect(b.view.getByText('1 个 Thread')).toBeTruthy()
    expect(b.view.getByText('1 条未读')).toBeTruthy()
    expect(b.view.getByText('1 条直接通知')).toBeTruthy()
    await waitFor(() => expect(card.getAttribute('aria-current')).toBe('page'))
  })

  it('shows the person expected to review even when the Human may also accept', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    await b.changeSubscriptionsReady()
    b.seedInbox([inboxRow('w1', 'thread:review', {
      task: { taskRef: 'task:1', projectRef: 'project:engineering', threadRef: 'thread:review', status: 'in_review', resolution: 'open', accountable: 'member:iris' },
      liveClaimOwners: [{ memberId: 'member:builder', name: 'builder' }],
      responsibility: { canAccept: true, reviewRecipient: { memberId: 'member:iris', name: 'Iris' } },
    })])
    await waitForEntryUnread(card, 1)
    fireEvent.click(card)
    const row = await b.view.findByRole('button', { name: /待 @Iris 验收/ })
    expect(row.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('@builder 已交付')
  })

  it('shows a private Task reminder as a direct notification without calling it a mention', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    await b.changeSubscriptionsReady()
    b.seedInbox([inboxRow('w1', 'thread:reminder', {
      reminders: [{ taskRef: 'task:1', kind: 'review-backlog', recipient: 'member:human', baselineSequence: 8, sequence: 9, occurredAt: '2026-09-13T04:00:00.000Z' }],
    })])
    await waitForEntryUnread(card, 1)
    fireEvent.click(card)
    const row = await b.view.findByRole('button', { name: /待验收提醒/ })
    expect(row.textContent).toContain('请验收结果或说明还需修改的内容')
    expect(row.textContent).not.toContain('Decision needed on the rollout')
    expect(row.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Team 提醒')
    expect(capsuleOf(row)?.getAttribute('aria-label')).toBe('1 条未读，其中 1 条直接通知')
    expect(b.view.getByText('1 条直接通知')).toBeTruthy()
  })

  it("draws each Task's own standing behind its number, and nothing on a Thread that is only a discussion", async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const standing = [
      ['待处理', 'todo'],
      ['进行中', 'in_progress'],
      ['待验收', 'in_review'],
      ['已验收', 'done'],
      ['已关闭，未验收', 'closed'],
    ] as const
    // One row per Task status plus the taskless control: the standing is the
    // Task's own fact, so no row may borrow its neighbour's, and a Thread that
    // is only a discussion must not grow one at all.
    const rows = standing.map(([, status], index) => inboxRow('w1', `thread:${status}`, {
      projectName: status,
      previewText: `${status} row`,
      taskNumber: index + 1,
      task: { taskRef: `task:${index + 1}`, projectRef: 'project:engineering', threadRef: `thread:${status}`, status, resolution: status === 'done' ? 'accepted' : status === 'closed' ? 'closed' : 'open', accountable: 'member:human' },
    }))
    const tasklessRow = (): ReturnType<typeof inboxRow> => inboxRow('w1', 'thread:taskless', { projectName: 'taskless', previewText: 'taskless row', task: undefined, taskNumber: undefined })
    await b.changeSubscriptionsReady()
    b.seedInbox([...rows, tasklessRow()])
    await waitForEntryUnread(card, 6)
    fireEvent.click(card)
    const rowOf = async (preview: string): Promise<HTMLElement> => await b.view.findByRole('button', { name: new RegExp(preview) })
    for (const [word, status] of standing) {
      const mark = (await rowOf(`${status} row`)).querySelector('[data-team-task-state]')
      expect(mark?.getAttribute('data-team-task-state')).toBe(status)
      // The standing is a dot plus the word every Task surface prints, so the
      // two never drift into separate vocabularies.
      expect(mark?.textContent).toBe(word)
      expect(mark?.querySelector('[aria-hidden="true"]')).not.toBeNull()
    }
    const taskless = await rowOf('taskless row')
    expect(taskless.querySelector('[data-team-task-state]')).toBeNull()
    for (const [word] of standing) expect(taskless.textContent).not.toContain(word)
  })

  it('drops the header count line while the queue is empty', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    fireEvent.click(await b.view.findByRole('button', { name: '收件箱' }))
    expect(await b.view.findByText('收件箱是空的')).toBeTruthy()
    expect(b.view.getByRole('heading', { name: '收件箱' })).toBeTruthy()
    expect(b.view.queryByText(/条未读/)).toBeNull()
    expect(b.view.queryByText(/个 Thread/)).toBeNull()
  })

  it("draws the reader's own picture and name where a row names the Human", async () => {
    // The Host projects the row's actor, and for the Human that projection can
    // only ever carry the durable id: the Agent roster it resolves handles from
    // does not hold them. The Client's identity projection is what every other
    // seat draws the Human from, so the row reads it too — the same face the
    // timeline shows, and the profile's own initial when those bytes fail.
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', humanProfile: { name: 'Ada', avatarRef: 'avatar:1' } })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const rows = [inboxRow('w1', 'thread:human', { newestActor: { memberId: 'member:human', name: 'member:human' } })]
    await b.changeSubscriptionsReady()
    b.seedInbox(rows)
    await waitForEntryUnread(card, 1)
    fireEvent.click(card)
    const row = await b.view.findByRole('button', { name: /#engineering/ })
    const actor = actorOf(row)!
    expect(actor.getAttribute('aria-label')).toBe('最新来自 @Ada')
    const image = await waitFor(() => {
      const node = actor.querySelector('img')
      if (node === null) throw new Error('row avatar image not mounted')
      return node
    })
    expect(image.getAttribute('src')).toBe('data:image/png;base64,AAAA')
    expect(b.getHumanAvatar).toHaveBeenCalledWith({ avatarRef: 'avatar:1' })
    fireEvent.error(image)
    await waitFor(() => { expect(actor.textContent).toBe('A') })
    expect(actor.querySelector('img')).toBeNull()
  })

  it('marks the Thread that named the reader with the shared capsule, and one that merely moved with a hairline', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const rows = [
      inboxRow('w1', 'thread:named', { previewText: 'named row' }),
      inboxRow('w1', 'thread:ambient', { projectName: 'delivery', previewText: 'ambient row', task: undefined, taskNumber: undefined, directCount: 0, unreadCount: 4, newestSequence: 12 }),
      inboxRow('w1', 'thread:capped', { projectName: 'general', previewText: 'capped row', task: undefined, taskNumber: undefined, directCount: 3, unreadCount: 150, newestSequence: 13 }),
    ]
    await b.changeSubscriptionsReady()
    b.seedInbox(rows)
    await waitFor(() => expect(card.getAttribute('aria-label')).toBe('收件箱，155 条未读'))
    fireEvent.click(card)
    const named = await b.view.findByRole('button', { name: /#engineering/ })
    const ambient = await b.view.findByRole('button', { name: /#delivery/ })
    const capped = await b.view.findByRole('button', { name: /#general/ })
    // The ink is the whole difference: the row that names the reader wears the
    // solid fill the sidebar's unread dot and the Project entry's count both
    // speak, and the row that merely moved keeps a hairline in the same geometry.
    expect(named.hasAttribute('data-named')).toBe(true)
    expect(ambient.hasAttribute('data-named')).toBe(false)
    expect(capsuleOf(named)?.getAttribute('aria-label')).toBe('1 条未读，其中 1 条直接通知')
    expect(capsuleOf(ambient)?.getAttribute('aria-label')).toBe('4 条未读')
    expect(ambient.textContent).not.toContain('提及')
    // A queue's counts are unbounded; the capsule is not.
    expect(capsuleOf(capped)?.textContent).toBe('99+')
    expect(capsuleOf(capped)?.getAttribute('aria-label')).toBe('150 条未读，其中 3 条直接通知')
    // The header counts the whole slice and drops the mention segment when the
    // queue holds no mention at all.
    expect(b.view.getByText('3 个 Thread')).toBeTruthy()
    expect(b.view.getByText('155 条未读')).toBeTruthy()
    expect(b.view.getByText('4 条直接通知')).toBeTruthy()
  })

  it('lists a Project Main stream as one row among the Thread rows, ordered with them and inked by the same rule', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    await b.changeSubscriptionsReady()
    b.seedInbox([
      inboxRow('w1', 'thread:ambient', { projectName: 'delivery', previewText: 'ambient row', task: undefined, taskNumber: undefined, directCount: 0, unreadCount: 4, newestSequence: 12 }),
    ])
    b.seedMainInbox([
      mainInboxRow('w1', { projectRef: 'project:engineering', projectName: 'engineering', unreadCount: 5, directCount: 2, previewText: '@human 晚上发版吗', newestSequence: 20 }),
      mainInboxRow('w1', { projectRef: 'project:ops', projectName: 'ops', unreadCount: 3, directCount: 0, previewText: '日志已经归档', newestSequence: 30 }),
    ])
    // The sidebar total counts the Main streams with the Thread rows.
    await waitFor(() => expect(card.getAttribute('aria-label')).toBe('收件箱，12 条未读'))
    fireEvent.click(card)
    const named = await b.view.findByRole('button', { name: /#engineering · 主对话/ })
    const ambientMain = await b.view.findByRole('button', { name: /#ops · 主对话/ })
    const thread = await b.view.findByRole('button', { name: /#delivery/ })
    // A row that names the reader leads; the rest follow by newest activity, whichever kind they are.
    const order = [...b.view.container.querySelectorAll('button[data-named], button[class*="row"]')].filter(node => [named, ambientMain, thread].includes(node as HTMLElement))
    expect(order).toEqual([named, ambientMain, thread])
    expect(named.hasAttribute('data-named')).toBe(true)
    expect(ambientMain.hasAttribute('data-named')).toBe(false)
    expect(capsuleOf(named)?.getAttribute('data-team-count-badge')).toBe('solid')
    expect(capsuleOf(named)?.getAttribute('aria-label')).toBe('5 条未读，其中 2 条直接通知')
    expect(capsuleOf(ambientMain)?.getAttribute('data-team-count-badge')).toBe('hairline')
    expect(capsuleOf(ambientMain)?.getAttribute('aria-label')).toBe('3 条未读')
    expect(named.textContent).toContain('@human 晚上发版吗')
    expect(named.querySelector('time')?.getAttribute('dateTime')).toBe('2026-09-13T04:00:00.000Z')
    expect(actorOf(named)?.textContent).toBeTruthy()
    expect(b.view.getByText('1 个 Thread')).toBeTruthy()
    expect(b.view.getByText('2 个主对话')).toBeTruthy()
    expect(b.view.getByText('12 条未读')).toBeTruthy()
  })

  it('opens the Project page on its Main stream from a Main stream row', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    await b.changeSubscriptionsReady()
    b.seedMainInbox([mainInboxRow('w1', { projectRef: 'project:engineering', projectName: 'engineering' })])
    await waitFor(() => expect(card.getAttribute('aria-label')).toBe('收件箱，3 条未读'))
    fireEvent.click(card)
    const row = await b.view.findByRole('button', { name: /#engineering · 主对话/ })
    // Showing the queue acknowledges nothing; only the Main stream itself, once read, does.
    expect(b.readMainStream).not.toHaveBeenCalled()
    fireEvent.click(row)
    expect(await b.view.findByRole('heading', { name: '# engineering' })).toBeTruthy()
    expect(b.view.getByRole('tab', { name: '主对话' }).getAttribute('aria-selected')).toBe('true')
  })

  /**
   * A Main stream read moves the same private watermark a Thread read does, and
   * the Host derives both Inbox slices from it. Only a Thread read announced
   * itself to the badge, though, so a Project's unread survived the read that
   * consumed it: the Inbox emptied while the sidebar kept the dot. The two read
   * paths answer the reader with one rule, so the assertion is that the badge
   * reaches the same zero the queue does.
   */
  it('clears the sidebar badge from the Main stream read that consumed it, as a Thread read does', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true, mainStreamUnread: 3, mainStreamEntries: [
      { kind: 'message', sequence: 1, occurredAt: '2026-09-13T04:00:00.000Z', mentions: [], message: {
        messageRef: 'message:main-1', projectRef: 'project:engineering', scope: 'main', sender: 'member:builder',
        body: 'Anyone seen the build?', sequence: 1, occurredAt: '2026-09-13T04:00:00.000Z',
      } },
    ] })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    await b.changeSubscriptionsReady()
    b.seedMainInbox([mainInboxRow('w1', { projectRef: 'project:engineering', projectName: 'engineering' })])
    await waitFor(() => expect(card.getAttribute('aria-label')).toBe('收件箱，3 条未读'))
    fireEvent.click(card)
    fireEvent.click(await b.view.findByRole('button', { name: /#engineering · 主对话/ }))
    // The page's own read is what acknowledges it; nothing else on this path may.
    await waitFor(() => { expect(b.readMainStream).toHaveBeenCalled() })
    await waitFor(() => expect(card.getAttribute('aria-label')).toBe('收件箱'))
    expect(dotOf(card)).toBeNull()
    // The queue agrees: the read emptied it, so it comes back with no unread at all.
    fireEvent.click(card)
    await waitFor(() => expect(b.view.queryByRole('button', { name: /#engineering · 主对话/ })).toBeNull())
  })

  it('leads a row with the Task\'s live owners in the Project feed\'s own words, and with its newest actor when there are none', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const rows = [
      inboxRow('w1', 'thread:owned', { previewText: 'owner stack row', liveClaimOwners: [
        { memberId: 'member:reviewer', name: 'reviewer' },
        { memberId: 'member:builder', name: 'builder' },
      ] }),
      inboxRow('w1', 'thread:taskless', { projectName: 'delivery', previewText: 'taskless row', task: undefined, taskNumber: undefined }),
      // The tail answers 「谁在这个 Task 上」 exactly as the queue does: which cluster
      // a row leads with is the Thread's own fact, never the section's, or a
      // Thread would change shape on its way from the queue into the tail.
      inboxRow('w1', 'thread:read', { projectName: 'general', previewText: 'read tail row', directCount: 0, unreadCount: 0, newestSequence: 2,
        liveClaimOwners: [{ memberId: 'member:vera', name: 'vera' }] }),
    ]
    await b.changeSubscriptionsReady()
    b.seedInbox(rows)
    await waitForEntryUnread(card, 2)
    fireEvent.click(card)
    // One language for 「谁在这个 Task 上」 across both surfaces: the same stack, the
    // same rule, and the same words the Project feed's Thread entry row uses.
    const owned = await b.view.findByRole('button', { name: /owner stack row/ })
    expect(owned.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('由 @reviewer, @builder 认领')
    expect(owned.querySelectorAll('[role="img"] > span')).toHaveLength(2)
    // A Thread nobody has claimed has no roster to lead with, so the row falls
    // back to the one person it can always name: whoever moved it last.
    const taskless = b.view.getByRole('button', { name: /taskless row/ })
    expect(taskless.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('最新来自 @iris')
    const tail = b.view.getByRole('button', { name: /read tail row/ })
    expect(tail.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('由 @vera 认领')
  })

  it('drops the mention segment from the header when no row names the reader', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const rows = [inboxRow('w1', 'thread:ambient', { directCount: 0, unreadCount: 2 })]
    await b.changeSubscriptionsReady()
    b.seedInbox(rows)
    await waitForEntryUnread(card, 2)
    fireEvent.click(card)
    expect(await b.view.findByText('1 个 Thread')).toBeTruthy()
    expect(b.view.getByText('2 条未读')).toBeTruthy()
    expect(b.view.queryByText(/条直接通知/)).toBeNull()
  })

  it('renders the unread queue and the recently-active tail as two sections, and a read row carries no count', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const rows = [
      inboxRow('w1', 'thread:open', { previewText: 'still waiting' }),
      // Nothing unread can only come from the tail: the Host admitted this row
      // for participation, so the page renders a Thread rather than a quantity.
      inboxRow('w1', 'thread:read', { projectName: 'delivery', previewText: 'already handled', taskNumber: undefined, directCount: 0, unreadCount: 0, newestSequence: 3 }),
    ]
    await b.changeSubscriptionsReady()
    b.seedInbox(rows)
    await waitForEntryUnread(card, 1)
    fireEvent.click(card)
    expect(await b.view.findByText('需要我')).toBeTruthy()
    expect(b.view.getByText('最近活跃')).toBeTruthy()
    // Each heading carries its own section's count, so a reader never counts
    // rows to find out how much a section holds — and the capped tail says how
    // much of itself is on screen.
    expect(b.view.getByText('需要我').textContent).toBe('需要我1')
    expect(b.view.getByText('最近活跃').textContent).toBe('最近活跃1')
    const open = b.view.getByRole('button', { name: /#engineering/ })
    expect(capsuleOf(open)?.textContent).toBe('1')
    // Zero is the absence of a badge, not a badge reading zero — the rule the
    // Project feed's own Thread entry already follows. The row still names who
    // moved it: the leading circle is what every row has, the count is not.
    const read = b.view.getByRole('button', { name: /already handled/ })
    expect(capsuleOf(read)).toBeNull()
    expect(actorOf(read)?.getAttribute('aria-label')).toBe('最新来自 @iris')
    // The header counts the queue; the tail is a way back in, not work waiting.
    expect(b.view.getByText('1 个 Thread')).toBeTruthy()
    expect(b.view.getByText('1 条未读')).toBeTruthy()
  })

  it('keeps the tail at five rows across Workspaces', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    fireEvent.click(await b.view.findByRole('button', { name: '收件箱' }))
    const tailRows = (workspaceId: string, prefix: string) => Array.from({ length: 6 }, (_, index) =>
      inboxRow(workspaceId, `thread:${prefix}${index}`, { projectName: prefix, previewText: `${prefix} ${index}`, taskNumber: undefined, directCount: 0, unreadCount: 0,
        newestSequence: index + 1, newestOccurredAt: `2026-09-13T0${index}:00:00.000Z` }))
    const rows = [...tailRows('w1', 'a'), ...tailRows('w2', 'b')]
    await b.changeSubscriptionsReady()
    b.seedInbox(rows)
    const section = await waitFor(() => {
      const heading = b.view.getByText('最近活跃').closest('section')
      expect(heading).toBeTruthy()
      return heading as HTMLElement
    })
    // The tail is a way back into work rather than a second queue: five rows is
    // the whole of it, however many Workspaces are feeding it.
    expect(within(section).getAllByRole('button')).toHaveLength(5)
  })

  it('names the Workspace on a row only while the rows on screen span more than one', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const one = [inboxRow('w1', 'thread:only', { previewText: 'only workspace' })]
    await b.changeSubscriptionsReady()
    b.seedInbox(one)
    await waitForEntryUnread(card, 1)
    fireEvent.click(card)
    const single = await b.view.findByRole('button', { name: /only workspace/ })
    // One Workspace in the list: the segment would be a constant printed down
    // every row, so the identity line leads with the Project instead.
    expect(single.textContent).not.toContain('Alpha')
    expect(single.textContent).toContain('#engineering')
    // A second Workspace reaching the list brings it back — two rows now have to
    // be tellable apart — and the separator keeps its spaces in the accessible
    // name, which is why the crumb stays one run with a text node between its
    // styled parts.
    const both = [inboxRow('w1', 'thread:only', { previewText: 'only workspace' }),
      inboxRow('w2', 'thread:other', { previewText: 'other workspace' })]
    await b.changeSubscriptionsReady()
    b.seedInbox(both)
    const alpha = await b.view.findByRole('button', { name: /Alpha \/ #engineering/ })
    expect(alpha.textContent).toContain('only workspace')
    expect(b.view.getByRole('button', { name: /Beta \/ #engineering/ })).toBeTruthy()
  })

  it('shows the empty state while nothing needs the Human', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    fireEvent.click(await b.view.findByRole('button', { name: '收件箱' }))
    expect(await b.view.findByText('收件箱是空的')).toBeTruthy()
    expect(b.view.getByText('你参与的 Thread 或项目主对话有新活动、或有人提到你时，会出现在这里')).toBeTruthy()
  })

  it('says the unread queue continues past a capped page, and stays quiet on a complete one', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    fireEvent.click(await b.view.findByRole('button', { name: '收件箱' }))
    b.seedInbox([inboxRow('w1', 'thread:complete', { previewText: 'Complete queue' })])
    await b.view.findByRole('button', { name: /Complete queue/ })
    expect(b.view.queryByText(/未读 Thread 多于本页显示的上限/)).toBeNull()
    // The Host caps the queue and says so; a capped page must not read as all
    // of it — the rows above are the newest unread Threads, nothing more.
    b.seedInbox([inboxRow('w1', 'thread:capped')], { hasMore: true })
    expect(await b.view.findByText('未读 Thread 多于本页显示的上限；读完上面的之后，其余的会继续出现在这里')).toBeTruthy()
  })

  it('opens the row Thread through selectWorkspace + selectThread, drops the unread dot, and lands Back on its Project', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', seededMessages: [{ body: 'Thread opener', occurredAt: '2026-09-13T03:00:00.000Z' }], remainingUnreadCounts: [0], initialProjects: true, seedThreadRef: 'thread:w2' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    await b.changeSubscriptionsReady()
    b.seedInbox([inboxRow('w2', 'thread:w2')])
    await waitForEntryUnread(card, 1)
    fireEvent.click(card)
    const row = await b.view.findByRole('button', { name: /#engineering/ })
    fireEvent.click(row)
    // The row's own Workspace is selected first, then the Thread: the durable
    // read consumes the mention, and the persisted location is Thread + its
    // Project — never the Inbox.
    await waitFor(() => expect(b.readThread).toHaveBeenCalled())
    // The dot drops from the completed read itself — reads never ride a
    // changes wake.
    await waitForEntryUnread(card, 0)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toMatchObject({ mode: 'team', workspaceId: 'w2', projectRef: 'project:engineering', threadRef: 'thread:w2' })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).not.toHaveProperty('inbox')
    // Back goes to the Thread's Project, not the Inbox.
    fireEvent.click(await b.view.findByRole('button', { name: '返回项目' }))
    await waitFor(() => expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).not.toHaveProperty('threadRef'))
    expect(b.view.container.querySelector('[data-team-inbox]')).toBeNull()
  })

  /**
   * A taskless discussion is not a Task: opening its row must leave the Inbox for the Project's Main stream with the
   * discussion beside it, never the full Thread page. The Inbox names a Thread, never a Message, so the panel derives the
   * landing position itself — the first unread Message that names the Human, centred, with the boundary above it.
   */
  it('opens a taskless discussion row beside its Project feed, centred on the first unread Message naming the Human', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true, seedTaskless: true, seededMessages: [
      { body: '讨论起点', occurredAt: '2026-09-13T03:00:00.000Z' },
    ] })
    await b.changeSubscriptionsReady()
    b.seedInbox([inboxRow('w1', 'thread:1', {
      // A discussion row carries no Task, which is exactly what routes it to the panel.
      task: undefined, taskNumber: undefined,
      previewText: '@human 看这里', unreadCount: 2, directCount: 1,
    })])
    const addressed = { messageRef: 'message:addressed', projectRef: 'project:engineering', threadRef: 'thread:1', sender: 'member:iris', body: '@human 看这里', topLevel: false, sequence: 2, occurredAt: '2026-09-13T03:01:00.000Z' }
    const quiet = { ...addressed, messageRef: 'message:quiet', body: '普通进展', sequence: 3 }
    const baseRead = b.readThread.getMockImplementation()!
    let reads = 0
    b.readThread.mockImplementation(async request => {
      const result = await baseRead(request)
      // The opening read carries the unread facts; every later read reflects the acknowledgement it committed.
      const opening = reads++ === 0
      return result.ok ? { ok: true as const, value: { ...result.value, facts: [
        { fact: { kind: 'message' as const, sequence: 2, message: addressed, mentions: ['member:human'] }, unread: opening, direct: opening },
        { fact: { kind: 'message' as const, sequence: 3, message: quiet, mentions: [] }, unread: opening, direct: false },
      ] } } : result
    })
    // jsdom has no layout: record the centring request instead of moving a box.
    const original = window.HTMLElement.prototype.scrollIntoView
    const centred: string[] = []
    window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) { centred.push(this.dataset.messageRef ?? '') }
    try {
      fireEvent.click(await b.view.findByRole('button', { name: '收件箱' }))
      fireEvent.click(await b.view.findByRole('button', { name: /#engineering/ }))
      // The Project page is the seat: the Main stream and the panel, never the Thread page's surface.
      await waitFor(() => expect(b.view.container.querySelector('[data-team-panel="thread:1"]')).not.toBeNull())
      expect(b.view.container.querySelector('[data-team-project]')).not.toBeNull()
      // The full Thread page is a `<main data-team-thread>`; the panel reuses the attribute inside the aside only.
      expect(b.view.container.querySelector('main[data-team-thread]')).toBeNull()
      await waitFor(() => expect(centred).toContain('message:addressed'))
      const centredOnOpen = centred.filter(ref => ref === 'message:addressed').length
      // The unread boundary marks where the opening landed, exactly once, as it does on the full page.
      const panel = b.view.container.querySelector('[data-team-panel="thread:1"]')!
      const boundaries = [...panel.querySelectorAll('[role="separator"]')].filter(node => node.textContent !== '')
      expect(boundaries.map(node => node.textContent)).toEqual(['以下是本次打开收到的更新'])
      // The persisted location is the panel, not a Thread page — a reload lands here.
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toMatchObject({
        mode: 'team', workspaceId: 'w1', projectRef: 'project:engineering', discussionRef: 'thread:1', discussionAnchor: 'unread',
      })
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).not.toHaveProperty('threadRef')
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).not.toHaveProperty('inbox')
      // A same-Project Task page covers the panel; returning restores it and must not re-pulse the
      // unread landing the first open already acknowledged.
      b.runtime.ctx.teamNavigation.actions().selectThread('thread:derived' as never, 'project:engineering' as never, 'task:derived' as never, 2)
      await waitFor(() => expect(b.runtime.ctx.teamNavigation.getSnapshot().threadRef).toBe('thread:derived'))
      fireEvent.click(await b.view.findByRole('button', { name: '返回项目' }))
      // The panel can mount before its messages arrive. A second flash must fail immediately once the row appears.
      const restored = await waitFor(() => {
        const row = b.view.container.querySelector('[data-team-panel="thread:1"] [data-message-ref="message:addressed"]')
        expect(row).not.toBeNull()
        return row!
      })
      expect(centred.filter(ref => ref === 'message:addressed')).toHaveLength(centredOnOpen)
      expect(restored.getAttribute('data-reply-flash')).toBeNull()
    } finally {
      if (original === undefined) Reflect.deleteProperty(window.HTMLElement.prototype, 'scrollIntoView')
      else window.HTMLElement.prototype.scrollIntoView = original
    }
  })

  it('orders the narrow rail Conversations → Inbox → Task board → Team manager → Projects → Agents with the unread dot on the Inbox icon', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    // Collapse the fixture sidebar to the narrow rail.
    fireEvent.click(b.view.container.querySelector('[data-test-control]')!)
    const rail = await waitFor(() => {
      const nav = b.view.container.querySelector('nav[class*="railWorkspace"]')
      expect(nav).toBeTruthy()
      return nav as HTMLElement
    })
    const labels = [...rail.querySelectorAll('button')].map(button => button.getAttribute('aria-label'))
    // The mode's way back to the conversation leads the rail, above the
    // destinations: an exit is not a page inside the mode. The Task board is
    // the Inbox's sibling cross-Workspace destination and sits right after it.
    expect(labels).toEqual(['对话', '收件箱', '任务看板', '团队管理', '项目', 'Agents'])
    await b.changeSubscriptionsReady()
    b.seedInbox([inboxRow('w1', 'thread:w1')])
    const inboxButton = within(rail).getByRole('button', { name: '收件箱' })
    await waitForEntryUnread(inboxButton, 1)
    // The rail icon is a destination: clicking it opens the Inbox page and
    // asks the shell to expand the sidebar again.
    fireEvent.click(inboxButton)
    await waitFor(() => expect(b.view.container.querySelector('[data-team-inbox]')).toBeTruthy())
  })

  it('reads the whole unread slice — no mention-only flag — for the dot and the Inbox page', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    await b.changeSubscriptionsReady()
    b.seedInbox([inboxRow('w1', 'thread:w1')])
    await waitForEntryUnread(card, 1)
    fireEvent.click(card)
    await waitFor(() => expect(b.view.getByRole('button', { name: /#engineering/ })).toBeTruthy())
    // The Host projects one unread slice now; a caller that still narrowed the
    // call to mentions would fail here, and so would the dot, which counts
    // every unread fact the slice reports.
    expect(b.inbox.mock.calls.length).toBeGreaterThan(0)
    for (const [request] of b.inbox.mock.calls) expect((request as { directOnly?: boolean }).directOnly).toBeUndefined()
    // The fan-out still covers every visible Workspace: the dot reads one
    // slice per Workspace and merges the totals.
    expect(new Set(b.inbox.mock.calls.map(([request]) => request.workspaceId))).toEqual(new Set(['w1', 'w2']))
  })

  it('merges the Workspace slices in the Host order, mentions before merely newer rows', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    // The mentioned row is the oldest of the three, so a recency merge would
    // sink it to the bottom; it also sits in w1 with another row, so a
    // Workspace-order merge would keep both above Beta. This order is neither.
    await b.changeSubscriptionsReady()
    b.seedInbox([
      inboxRow('w1', 'thread:w1-old', { previewText: 'mentioned', directCount: 2, newestSequence: 3, newestOccurredAt: '2026-09-01T02:00:00.000Z' }),
      inboxRow('w2', 'thread:w2-new', { previewText: 'newest', directCount: 0, newestSequence: 40, newestOccurredAt: '2026-09-13T02:00:00.000Z' }),
      inboxRow('w1', 'thread:w1-mid', { previewText: 'middle', directCount: 0, newestSequence: 9, newestOccurredAt: '2026-09-10T02:00:00.000Z' }),
    ])
    await waitForEntryUnread(card, 3)
    fireEvent.click(card)
    await waitFor(() => expect(b.view.container.querySelectorAll('[data-team-inbox] button[class*="row"]').length).toBe(3))
    const previews = [...b.view.container.querySelectorAll('[data-team-inbox] button[class*="row"] [class*="rowPreview"]')].map(node => node.textContent)
    expect(previews).toEqual(['mentioned', 'newest', 'middle'])
  })

  it('names today and yesterday on a row and dates older mentions', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const today = new Date()
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 14, 5)
    const older = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6, 9, 30)
    await b.changeSubscriptionsReady()
    b.seedInbox([
      inboxRow('w1', 'thread:w1-today', { previewText: 'today row', newestSequence: 3, newestOccurredAt: today.toISOString() }),
      inboxRow('w1', 'thread:w1-yesterday', { previewText: 'yesterday row', newestSequence: 4, newestOccurredAt: yesterday.toISOString() }),
      inboxRow('w1', 'thread:w1-older', { previewText: 'older row', newestSequence: 5, newestOccurredAt: older.toISOString() }),
    ])
    await waitForEntryUnread(card, 3)
    fireEvent.click(card)
    const rowFor = async (preview: string): Promise<HTMLElement> => await b.view.findByRole('button', { name: new RegExp(preview) })
    const clock = (date: Date): string => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    expect((await rowFor('today row')).querySelector('time')?.textContent).toBe(clock(today))
    expect((await rowFor('yesterday row')).querySelector('time')?.textContent).toBe(`昨天 ${clock(yesterday)}`)
    const olderTime = (await rowFor('older row')).querySelector('time')
    const sameYear = older.getFullYear() === today.getFullYear()
    expect(olderTime?.textContent).toMatch(sameYear ? /^\d{2}-\d{2} 09:30$/ : /^\d{4}-\d{2}-\d{2} 09:30$/)
    // The precise instant stays on the element behind the relative label.
    expect(olderTime?.getAttribute('title')).toMatch(/^\d{4}-\d{2}-\d{2} 09:30$/)
    expect(olderTime?.getAttribute('dateTime')).toBe(older.toISOString())
  })

  it('keeps the last successful unread total when a background refresh fails', async () => {
    useRefreshClock()
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const seeded = (): ReturnType<typeof inboxRow>[] => [
      inboxRow('w1', 'thread:w1', { unreadCount: 2 }),
      inboxRow('w2', 'thread:w2', { unreadCount: 1 }),
    ]
    await b.changeSubscriptionsReady()
    b.seedInbox(seeded())
    await waitForEntryUnread(card, 3)

    // A background refresh failure is not data: the badge keeps the last
    // successful total instead of folding the failure into zero (issue 03,
    // criterion 6 — a read that did not land must never read as "no
    // unread"). The failure stays inspectable on the read layer's per-key
    // counters, not on a new visual state.
    const healthy = b.inbox.getMockImplementation()
    ;(b.inbox as unknown as { mockImplementation(fn: () => Promise<unknown>): void })
      .mockImplementation(async () => ({ ok: false, error: { message: 'inbox down' } }))
    const callsBeforeFailure = b.inbox.mock.calls.length
    b.publishWorkspaceUpdate()
    await flushRefreshes(b)
    // Positive control: the failing refresh really ran against both Workspaces.
    expect(b.inbox.mock.calls.length).toBeGreaterThan(callsBeforeFailure)
    await waitForEntryUnread(card, 3)
    const diagnostics = b.runtime.ctx.teamQueries.diagnostics()['inbox:w1:1']
    expect(diagnostics?.failed).toBeGreaterThanOrEqual(1)

    // Recovery follows up: the next successful read overwrites the kept
    // value — a failure must freeze nothing.
    ;(b.inbox as unknown as { mockImplementation(fn: () => Promise<unknown>): void })
      .mockImplementation(healthy as unknown as () => Promise<unknown>)
    const grown = (): ReturnType<typeof inboxRow>[] => [
      inboxRow('w1', 'thread:w1', { unreadCount: 4, directCount: 0 }),
      inboxRow('w2', 'thread:w2', { unreadCount: 2, directCount: 0 }),
    ]
    await b.changeSubscriptionsReady()
    b.seedInbox(grown())
    await waitForEntryUnread(card, 6)
  })

  it('updates the sidebar unread total from a healthy Workspace without dropping a failed one', async () => {
    useRefreshClock()
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    await b.changeSubscriptionsReady()
    b.seedInbox([
      inboxRow('w1', 'thread:w1', { unreadCount: 2 }),
      inboxRow('w2', 'thread:w2', { unreadCount: 1 }),
    ])
    await waitForEntryUnread(card, 3)

    const healthy = b.inbox.getMockImplementation()!
    b.inbox.mockImplementation(async request => request.workspaceId === 'w1'
      ? { ok: false, error: { message: 'w1 unavailable' } } as never
      : healthy(request))
    b.seedInbox([
      inboxRow('w1', 'thread:w1', { unreadCount: 9 }),
      inboxRow('w2', 'thread:w2', { unreadCount: 4 }),
    ])
    await waitForEntryUnread(card, 6)
    expect(b.runtime.ctx.teamQueries.diagnostics()['inbox:w1:1']?.failed).toBeGreaterThanOrEqual(1)
  })

  it('keeps a failed Workspace slice on the Inbox page instead of dropping it', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const seeded = (): ReturnType<typeof inboxRow>[] => [
      inboxRow('w1', 'thread:w1', { previewText: 'w1 waiting' }),
      inboxRow('w2', 'thread:w2', { previewText: 'w2 waiting' }),
    ]
    await b.changeSubscriptionsReady()
    b.seedInbox(seeded())
    await waitForEntryUnread(card, 2)
    fireEvent.click(card)
    await b.view.findByRole('button', { name: /w1 waiting/ })
    await b.view.findByRole('button', { name: /w2 waiting/ })

    // One Workspace's read now fails: this action queue keeps that slice's
    // last successful rows — the same keep-last-good policy the badge holds —
    // while the failure surfaces on the error face. A failed read must not
    // empty the queue for that Workspace.
    const healthy = b.inbox.getMockImplementation()!
    ;(b.inbox as unknown as { mockImplementation(fn: (request: { workspaceId: string }) => Promise<unknown>): void })
      .mockImplementation(async request => request.workspaceId === 'w2'
        ? { ok: false, error: { message: 'inbox w2 down' } }
        : await healthy(request))
    b.publishGlobalUpdate()

    const alerts = await b.view.findAllByRole('alert')
    expect(alerts.some(node => node.textContent?.includes('inbox w2 down'))).toBe(true)
    await b.view.findByRole('button', { name: /w1 waiting/ })
    await b.view.findByRole('button', { name: /w2 waiting/ })
  })

  it('keeps the truncation notice when the capped Workspace fails and another refreshes uncapped', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1' })
    const card = await b.view.findByRole('button', { name: '收件箱' })
    const notice = /未读 Thread 多于本页显示的上限/
    const healthy = b.inbox.getMockImplementation()!
    let cappedWorkspaceFailed = false
    b.inbox.mockImplementation(async request => {
      if (request.workspaceId === 'w1' && cappedWorkspaceFailed) {
        return { ok: false, error: new RemoteError('gateway/internal', 'capped Workspace unavailable', {}) } as never
      }
      const response = await healthy(request)
      return request.workspaceId === 'w1' ? response : { ...response, value: { ...response.value, hasMore: false } }
    })

    await b.changeSubscriptionsReady()
    b.seedInbox([
      inboxRow('w1', 'thread:w1', { previewText: 'Capped Workspace row' }),
      inboxRow('w2', 'thread:w2', { previewText: 'Uncapped Workspace row' }),
    ], { hasMore: true })
    await waitForEntryUnread(card, 2)
    fireEvent.click(card)
    await b.view.findByText(notice)

    cappedWorkspaceFailed = true
    const updatedUncapped = inboxRow('w2', 'thread:w2', { previewText: 'Updated uncapped row' })
    b.seedInbox([updatedUncapped])
    expect((await b.view.findByRole('alert')).textContent).toContain('capped Workspace unavailable')
    await b.view.findByRole('button', { name: /Updated uncapped row/ })
    expect(b.view.getByRole('button', { name: /Capped Workspace row/ })).toBeTruthy()
    expect(b.view.queryByText(notice)).not.toBeNull()

    cappedWorkspaceFailed = false
    b.seedInbox([inboxRow('w1', 'thread:w1', { previewText: 'Recovered uncapped row' }), updatedUncapped])
    await b.view.findByRole('button', { name: /Recovered uncapped row/ })
    expect(b.view.queryByText(notice)).toBeNull()
  })
})
