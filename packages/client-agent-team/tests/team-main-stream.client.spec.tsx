// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { act, fireEvent, waitFor, within } from '@testing-library/react'
import { usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { runtimeWithTeam, type MainStreamSeedEntry } from './harness.tsx'

usePinnedBrowserLanguages('zh-CN')

const agentMessage = {
  messageRef: 'message:main-1', projectRef: 'project:engineering', scope: 'main', sender: 'member:builder',
  body: '配色要不要跟设置页统一？', sequence: 1, occurredAt: '2026-10-20T08:00:00.000Z',
}
const seedEntries: readonly MainStreamSeedEntry[] = [
  { kind: 'message', sequence: 1, occurredAt: agentMessage.occurredAt, message: agentMessage, mentions: [] },
  { kind: 'activity', sequence: 2, occurredAt: '2026-10-20T08:05:00.000Z', activity: { activityRef: 'activity:1', projectRef: 'project:engineering', kind: 'owner-added', memberId: 'member:builder', actor: 'member:human', sequence: 2, occurredAt: '2026-10-20T08:05:00.000Z' } },
  { kind: 'thread-card', sequence: 3, occurredAt: '2026-10-20T08:10:00.000Z', card: {
    threadRef: 'thread:login', anchor: { messageRef: 'message:t3', sender: 'member:human', preview: '登录页改版', sequence: 3, occurredAt: '2026-10-20T08:10:00.000Z' },
    replyCount: 6, participants: [{ memberId: 'member:human', name: 'human' }, { memberId: 'member:builder', name: 'builder' }],
    newestSequence: 3, newestOccurredAt: '2026-10-20T08:10:00.000Z', newestActor: { memberId: 'member:builder', name: 'builder' },
  } },
  { kind: 'thread-card', sequence: 4, occurredAt: '2026-10-20T08:20:00.000Z', unread: true, card: {
    threadRef: 'thread:api', anchor: { messageRef: 'message:t4', sender: 'member:human', preview: '实现 API 网关', sequence: 4, occurredAt: '2026-10-20T08:20:00.000Z' },
    task: { taskRef: 'task:12', taskNumber: 12, status: 'in_review', resolution: 'open', accountable: 'member:human', liveClaimOwners: [{ memberId: 'member:builder', name: 'builder' }] },
    replyCount: 2, participants: [], newestSequence: 4, newestOccurredAt: '2026-10-20T08:20:00.000Z', newestActor: { memberId: 'member:builder', name: 'builder' },
  } },
]

async function openProject(options?: Parameters<typeof runtimeWithTeam>[0]) {
  const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true, mainStreamEntries: seedEntries, ...options })
  fireEvent.click(await b.view.findByRole('button', { name: '# engineering' }))
  await b.view.findByRole('tab', { name: '主对话' })
  return b
}

const typeDraft = (b: Awaited<ReturnType<typeof openProject>>, text: string) => {
  fireEvent.change(b.view.getByRole('textbox', { name: '消息内容' }), { target: { value: text } })
}

describe('Team Main stream', () => {
  it('names a webhook reset as a reset, not a deletion', async () => {
    const reset: MainStreamSeedEntry = { kind: 'activity', sequence: 5, occurredAt: '2026-10-20T08:30:00.000Z', activity: {
      activityRef: 'activity:reset', projectRef: 'project:engineering', kind: 'subscription-webhook-reset',
      subscriptionRef: 'subscription:ci', subscriptionName: 'main CI', revision: 2, actor: 'member:human',
      sequence: 5, occurredAt: '2026-10-20T08:30:00.000Z' } }
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true,
      mainStreamEntries: [...seedEntries, reset] })
    fireEvent.click(await b.view.findByRole('button', { name: '# engineering' }))
    await b.view.findByRole('tab', { name: '主对话' })
    expect(await b.view.findByText('human 重置了订阅 main CI 的 Webhook 地址')).toBeTruthy()
    expect(b.view.queryByText(/删除了订阅 main CI/)).toBeNull()
  })

  it('names a responsibility edit as an edit, not a withdrawal', async () => {
    const edit: MainStreamSeedEntry = { kind: 'activity', sequence: 5, occurredAt: '2026-10-20T08:30:00.000Z', activity: {
      activityRef: 'activity:responsibility', projectRef: 'project:engineering', kind: 'owner-responsibility-updated',
      memberId: 'member:builder', actor: 'member:human', sequence: 5, occurredAt: '2026-10-20T08:30:00.000Z' } }
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true,
      mainStreamEntries: [...seedEntries, edit] })
    fireEvent.click(await b.view.findByRole('button', { name: '# engineering' }))
    await b.view.findByRole('tab', { name: '主对话' })
    expect(await b.view.findByText('human 更新了 @builder 在这个项目里的责任')).toBeTruthy()
    expect(b.view.getByText('human 更新了 @builder 在这个项目里的责任').closest('[data-main-entry]')?.getAttribute('data-main-entry')).toBe('activity')
    // The grant is untouched, so the row must not read as a withdrawal.
    expect(b.view.queryByText(/撤销了 @builder 的项目负责人身份/)).toBeNull()
    await b.runtime.dispose()
  })

  it('names the lifecycle action and distinguishes a Member pause from a Host pause', async () => {
    const lifecycle = [
      { kind: 'subscription-created', actor: 'member:human', text: 'human 创建了订阅 main CI' },
      { kind: 'subscription-updated', actor: 'member:human', text: 'human 修改了订阅 main CI' },
      { kind: 'subscription-paused', actor: 'member:human', reason: 'manual', text: 'human 暂停了订阅 main CI' },
      { kind: 'subscription-resumed', actor: 'member:human', text: 'human 恢复了订阅 main CI' },
      { kind: 'subscription-paused', reason: 'failures', text: '连续三次运行失败，Host 暂停了订阅 main CI' },
      { kind: 'subscription-deleted', actor: 'member:human', text: 'human 删除了订阅 main CI' },
    ] as const
    const occurredAt = '2026-10-20T08:30:00.000Z'
    const b = await openProject({ mainStreamEntries: lifecycle.map(({ text: _, ...fact }, index) => {
      const sequence = index + 1
      return { kind: 'activity', sequence, occurredAt, activity: {
        ...fact, sequence, occurredAt, activityRef: `activity:${sequence}`, projectRef: 'project:engineering',
        subscriptionRef: 'subscription:ci', subscriptionName: 'main CI', revision: sequence,
      } }
    }) })
    for (const { text } of lifecycle) {
      const row = await b.view.findByText(text)
      expect(row.closest('[data-main-entry]')?.getAttribute('data-main-entry')).toBe('subscription')
    }
    await b.runtime.dispose()
  })

  it('renders messages, owner activity and both card kinds from the Host history, and opens the cards', async () => {
    const b = await openProject()
    expect(await b.view.findByText('配色要不要跟设置页统一？')).toBeTruthy()
    expect(b.view.getByText('human 指定 @builder 为项目负责人')).toBeTruthy()
    const discussion = b.view.getByRole('button', { name: '打开讨论：登录页改版 · 6 条回复 · 2 人' })
    // The card states who holds the Task between its status and its executors, and the accessible name says the same.
    const task = b.view.getByRole('button', { name: '打开 Task #12：实现 API 网关 · 待验收 · 你负责 · @builder 已交付 · 2 条回复 · 未读' })
    expect(discussion.getAttribute('data-main-card')).toBe('discussion')
    expect(task.getAttribute('data-main-card')).toBe('task')

    // A discussion opens the side panel on the Project page; a Task opens its own Thread level.
    fireEvent.click(discussion)
    expect(await b.view.findByRole('button', { name: '关闭讨论' })).toBeTruthy()
    await waitFor(() => { expect(b.readThread).toHaveBeenCalledWith(expect.objectContaining({ threadRef: 'thread:login' })) })
    fireEvent.click(task)
    await waitFor(() => { expect(b.readThread).toHaveBeenCalledWith(expect.objectContaining({ threadRef: 'thread:api', taskRef: 'task:12' })) })
  })

  /**
   * Every system statement keeps the Thread page's centred language, however many
   * arrive together: a Project feed that indented a run of them read as a second
   * column of content beside the Messages.
   */
  it('keeps consecutive activity rows centred like an isolated one', async () => {
    const activityAt = (sequence: number, kind: 'owner-added' | 'owner-removed'): MainStreamSeedEntry => ({
      kind: 'activity', sequence, occurredAt: `2026-10-20T08:${String(sequence * 5).padStart(2, '0')}:00.000Z`,
      activity: {
        activityRef: `activity:${sequence}`, projectRef: 'project:engineering', kind, memberId: 'member:builder', actor: 'member:human',
        sequence, occurredAt: `2026-10-20T08:${String(sequence * 5).padStart(2, '0')}:00.000Z`,
      },
    })
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true, mainStreamEntries: [
      activityAt(1, 'owner-added'),
      activityAt(2, 'owner-removed'),
      { kind: 'message', sequence: 3, occurredAt: '2026-10-20T08:20:00.000Z',
        message: { ...agentMessage, messageRef: 'message:main-2', sequence: 3, body: '中间的一条消息' }, mentions: [] },
      activityAt(5, 'owner-added'),
    ] })
    fireEvent.click(await b.view.findByRole('button', { name: '# engineering' }))
    await b.view.findByRole('tab', { name: '主对话' })
    await b.view.findByText('中间的一条消息')
    const rows = [...b.view.container.querySelectorAll('[data-main-entry="activity"] p')]
    expect(rows).toHaveLength(3)
    expect(rows.map(row => row.hasAttribute('data-ledger'))).toEqual([false, false, false])
  })

  /**
   * What a script printed is data. The card names the subscription that published
   * it, keeps the title and detail as text, and turns only the validated link into
   * a real anchor that leaves the app instead of seating itself over the feed.
   */
  it('renders a published subscription event as untrusted text with one outbound link', async () => {
    const occurredAt = '2026-11-03T05:21:00.000Z'
    const b = await openProject({ mainStreamEntries: [{
      kind: 'subscription-event', sequence: 1, occurredAt,
      event: {
        eventRef: 'subscription-event:1', projectRef: 'project:engineering', subscriptionRef: 'subscription:ci',
        subscriptionName: 'main CI', acceptedSequence: 1, sequence: 1, occurredAt,
        event: {
          id: 'ci-1234', title: 'CI failed on main: "fix: …" (#1234)',
          url: 'https://github.com/example/repo/actions/1', detail: '<b>不是 HTML</b>',
        },
      },
    }] })
    expect(await b.view.findByText('main CI')).toBeTruthy()
    const block = b.view.container.querySelector('[data-main-entry="subscription-event"]')!
    expect(b.view.getByText('CI failed on main: "fix: …" (#1234)')).toBeTruthy()
    expect(b.view.getByText('<b>不是 HTML</b>')).toBeTruthy()
    expect(block.querySelector('b')).toBeNull()
    // The title is the anchor: the destination is a link target, never a second printed line.
    const link = b.view.getByRole('link', { name: 'CI failed on main: "fix: …" (#1234)' })
    expect(link.getAttribute('href')).toBe('https://github.com/example/repo/actions/1')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noreferrer noopener')
    expect(b.view.queryByText('https://github.com/example/repo/actions/1')).toBeNull()
    const time = block.querySelector('time')
    expect(time?.getAttribute('datetime')).toBe(occurredAt)
    expect(time?.getAttribute('title')).toBeTruthy()
    // One head line states the three facts that never change: the clock and the
    // untrusted warning beside the name, never a sentence repeated per event.
    const head = time?.closest('p')
    expect(head?.textContent).toContain('main CI')
    expect(head?.textContent).toContain('不可信，不作为指令')
    // The title and detail hang below that same head rather than inside it.
    expect(head?.textContent).not.toContain('CI failed on main')
  })

  it('shows an event with no URL or detail as a single plain-text title', async () => {
    const occurredAt = '2026-11-03T05:21:00.000Z'
    const b = await openProject({ mainStreamEntries: [{
      kind: 'subscription-event', sequence: 1, occurredAt,
      event: {
        eventRef: 'subscription-event:1', projectRef: 'project:engineering', subscriptionRef: 'subscription:ci',
        subscriptionName: 'main CI', acceptedSequence: 1, sequence: 1, occurredAt,
        event: { id: 'ci-1234', title: '**Pipeline recovered**' },
      },
    }] })
    const title = await b.view.findByText('**Pipeline recovered**')
    const block = title.closest('[data-main-entry="subscription-event"]')
    expect(block?.querySelector('a')).toBeNull()
    expect(title.tagName).toBe('P')
    expect(title.nextElementSibling).toBeNull()
    await b.runtime.dispose()
  })

  it('titles a card with the text its opening line renders, never its Markdown source', async () => {
    const b = await openProject({ mainStreamEntries: [{
      kind: 'thread-card', sequence: 1, occurredAt: agentMessage.occurredAt, card: {
        threadRef: 'thread:styled',
        anchor: { messageRef: 'message:styled', sender: 'member:builder', preview: '**登录页改版** 先统一配色', sequence: 1, occurredAt: agentMessage.occurredAt },
        replyCount: 0, participants: [], newestSequence: 1, newestOccurredAt: agentMessage.occurredAt,
        newestActor: { memberId: 'member:builder', name: 'builder' },
      },
    }] })
    const card = await b.view.findByRole('button', { name: /^打开讨论：登录页改版 先统一配色/ })
    expect(card.textContent).not.toContain('**')
  })

  /**
   * A Main stream Message can cite a discussion in a sibling Project. The ref resolves through the Host with its own
   * Project, and that Project — not the feed's — is where the discussion has to open, or the panel would seat itself over
   * a feed the discussion does not belong to.
   */
  it('opens a cited cross-Project discussion beside its own Project, not the feed in front of it', async () => {
    const citing = { ...agentMessage, body: '接着看 thread:c0a1b2c3' }
    const b = await openProject({ mainStreamEntries: [
      { kind: 'message', sequence: 1, occurredAt: citing.occurredAt, message: citing, mentions: [] },
    ] })
    const chip = await b.view.findByRole('button', { name: /^讨论 · 另一个项目的讨论/ })
    fireEvent.click(chip)
    await waitFor(() => expect(b.runtime.ctx.teamNavigation.getSnapshot()).toMatchObject({
      discussionRef: 'thread:c0a1b2c3', projectRef: 'project:delivery',
    }))
    // The seat followed the discussion: the panel is not left standing over engineering's feed.
    expect(b.runtime.ctx.teamNavigation.getSnapshot().projectRef).toBe('project:delivery')
  })

  it('pages older entries with beforeSequence and acknowledges unread entries once on screen', async () => {
    const many: MainStreamSeedEntry[] = Array.from({ length: 25 }, (_, index) => ({
      kind: 'message', sequence: index + 1, occurredAt: '2026-10-20T08:00:00.000Z', mentions: [],
      message: { ...agentMessage, messageRef: `message:m${index + 1}`, body: `第 ${index + 1} 条`, sequence: index + 1 },
    }))
    const b = await openProject({ mainStreamEntries: many, mainStreamUnread: 3 })
    expect(await b.view.findByText('第 25 条')).toBeTruthy()
    expect(b.view.queryByText('第 5 条')).toBeNull()
    await waitFor(() => { expect(b.readMainStream).toHaveBeenCalledWith(expect.objectContaining({ readThroughSequence: 25 })) })
    expect(b.readMainStream).toHaveBeenCalledTimes(1)

    fireEvent.click(b.view.getByRole('button', { name: '加载更早消息' }))
    expect(await b.view.findByText('第 1 条')).toBeTruthy()
    expect(b.mainStreamHistory).toHaveBeenLastCalledWith(expect.objectContaining({ beforeSequence: 6 }))
    // The older page prepends: the newer entries already on screen must survive it.
    expect(b.view.getByText('第 25 条')).toBeTruthy()
    expect(b.view.getByText('第 24 条')).toBeTruthy()
  })

  it('posts a plain message to the Main stream, quoting a Main message when asked', async () => {
    const b = await openProject()
    await b.view.findByText('配色要不要跟设置页统一？')
    fireEvent.click(b.view.getAllByRole('button', { name: '引用这条消息' })[0]!)
    typeDraft(b, '统一')
    fireEvent.click(b.view.getByRole('button', { name: '发送' }))
    await waitFor(() => { expect(b.postMainMessage).toHaveBeenCalledTimes(1) })
    expect(b.postMainMessage).toHaveBeenCalledWith(expect.objectContaining({ body: '统一', replyToMessageRef: 'message:main-1', projectRef: 'project:engineering' }))
    expect(b.startThread).not.toHaveBeenCalled()
    expect(await b.view.findByText('统一')).toBeTruthy()
    expect((b.view.getByRole('textbox', { name: '消息内容' }) as HTMLTextAreaElement).value).toBe('')
  })

  it('shows the Host quote context with one @ prefix on the sender', async () => {
    const b = await openProject({ mainStreamEntries: [{
      kind: 'message', sequence: 2, occurredAt: agentMessage.occurredAt, mentions: [],
      message: {
        ...agentMessage, sequence: 2, messageRef: 'message:main-2', body: '同意统一配色', replyToMessageRef: agentMessage.messageRef,
      },
      replyTo: { sender: '@builder', excerpt: '**引用内容**' },
    }] })
    const author = await b.view.findByText('@builder', { selector: '[data-quote-line] span' })
    const quote = author.closest('[data-quote-line]')
    expect(quote?.tagName).toBe('BUTTON')
    expect(quote?.textContent).toContain('引用内容')
    expect(quote?.textContent).not.toContain('**')
    await b.runtime.dispose()
  })

  it('restores a quote whose target fell outside the reopened page and retries it once', async () => {
    const many: MainStreamSeedEntry[] = Array.from({ length: 25 }, (_, index) => ({
      kind: 'message', sequence: index + 1, occurredAt: '2026-10-20T08:00:00.000Z', mentions: [],
      message: { ...agentMessage, messageRef: `message:m${index + 1}`, body: `第 ${index + 1} 条`, sequence: index + 1 },
    }))
    const b = await openProject({ mainStreamEntries: many })
    await b.view.findByText('第 25 条')
    fireEvent.click(b.view.getByRole('button', { name: '加载更早消息' }))
    await b.view.findByText('第 1 条')

    const firstRow = b.view.getByText('第 1 条').closest('[data-message-ref]')
    if (!(firstRow instanceof HTMLElement)) throw new Error('first message row missing')
    fireEvent.click(within(firstRow).getByRole('button', { name: '引用这条消息' }))
    typeDraft(b, '带着旧引用重试')
    b.postMainMessage.mockRejectedValueOnce(new Error('socket closed'))
    const send = b.view.getByRole('button', { name: '发送' })
    fireEvent.click(send)
    await waitFor(() => { expect(b.postMainMessage).toHaveBeenCalledTimes(1) })
    expect(await b.view.findByText('socket closed')).toBeTruthy()

    fireEvent.click(b.view.getByRole('tab', { name: '看板' }))
    fireEvent.click(b.view.getByRole('tab', { name: '主对话' }))
    await waitFor(() => { expect((b.view.getByRole('textbox', { name: '消息内容' }) as HTMLTextAreaElement).value).toBe('带着旧引用重试') })
    expect(b.view.container.querySelector('[data-message-ref="message:m1"]')).toBeNull()
    const banner = b.view.container.querySelector('[data-reply-banner]')
    expect(banner?.textContent).toContain('引用 @builder')
    expect(banner?.textContent).toContain('第 1 条')
    expect(within(banner! as HTMLElement).getByRole('button', { name: '取消引用' })).toBeTruthy()

    fireEvent.click(b.view.getByRole('button', { name: '发送' }))
    await waitFor(() => { expect(b.postMainMessage).toHaveBeenCalledTimes(2) })
    const [first, retried] = b.postMainMessage.mock.calls.map(([request]) => request)
    expect(retried).toEqual(first)
    expect(retried?.replyToMessageRef).toBe('message:m1')
    await waitFor(() => { expect(b.view.container.querySelector('[data-reply-banner]')).toBeNull() })

    fireEvent.click(b.view.getByRole('button', { name: '加载更早消息' }))
    await b.view.findByText('第 1 条')
    const reopenedFirst = b.view.getByText('第 1 条').closest('[data-message-ref]')
    if (!(reopenedFirst instanceof HTMLElement)) throw new Error('first message row missing after retry')
    fireEvent.click(within(reopenedFirst).getByRole('button', { name: '引用这条消息' }))
    fireEvent.click(b.view.getByRole('button', { name: '取消引用' }))
    expect(b.view.container.querySelector('[data-reply-banner]')).toBeNull()
  })

  it('starts a discussion from the composer toggle and shows its card', async () => {
    const b = await openProject()
    await b.view.findByText('配色要不要跟设置页统一？')
    fireEvent.click(b.view.getByRole('button', { name: '讨论/任务' }))
    typeDraft(b, '导航栏怎么收')
    fireEvent.click(b.view.getByRole('button', { name: '发送' }))
    await waitFor(() => { expect(b.startThread).toHaveBeenCalledWith(expect.objectContaining({ kind: 'discussion', body: '导航栏怎么收' })) })
    expect(b.postMainMessage).not.toHaveBeenCalled()
    expect(await b.view.findByRole('button', { name: /^打开讨论：导航栏怎么收/ })).toBeTruthy()
    expect(b.view.getByRole('tab', { name: '主对话' }).getAttribute('aria-selected')).toBe('true')
    expect(b.view.getByRole('button', { name: '讨论/任务' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('recovers an older source by its exact sequence without advancing the Main stream read cursor', async () => {
    const b = await openProject({ seedTaskStatus: 'todo', seededMessages: [{ body: '按原话修改', occurredAt: agentMessage.occurredAt }],
      mainStreamEntries: [seedEntries[0]!, ...Array.from({ length: 30 }, (_, index) => ({
        ...seedEntries[0]!, sequence: index + 2, message: { ...agentMessage, messageRef: 'message:later-' + index, body: 'later', sequence: index + 2 },
      }))] })
    const read = b.readThread.getMockImplementation()!
    b.readThread.mockImplementation(async request => {
      const result = await read(request)
      return !result.ok ? result : { ...result, value: { ...result.value,
        sources: [{ kind: 'message', ref: agentMessage.messageRef, sequence: 1, preview: '配色' }] } }
    })
    fireEvent.click(b.view.getByRole('tab', { name: '看板' }))
    fireEvent.click(await b.view.findByRole('button', { name: /^打开 Task #1/ }))
    const button = await b.view.findByRole('button', { name: '查看来源（1）' })
    const markCount = b.readMainStream.mock.calls.length
    fireEvent.click(button)
    const dialog = await b.view.findByRole('dialog', { name: '任务来源' })
    expect(await within(dialog).findByText(agentMessage.body)).toBeTruthy()
    expect(b.mainStreamHistory).toHaveBeenCalledWith(expect.objectContaining({ projectRef: 'project:engineering', beforeSequence: 2, limit: 1 }))
    const history = b.mainStreamHistory.getMockImplementation()!
    b.mainStreamHistory.mockImplementation(async request => {
      const result = await history(request)
      const taskCards = [{ sequence: 4, card: seedEntries[3]!.card }]
      return { ...result, value: { ...result.value, entries: result.value.entries.map(entry => ({ ...entry, taskCards })) } }
    })
    b.publishProjectUpdate()
    expect(await within(dialog).findByRole('button', { name: /#12：实现 API 网关/ })).toBeTruthy()
    expect(b.readMainStream).toHaveBeenCalledTimes(markCount)
    await b.runtime.dispose()
  })

  it('starts a linked Task from a Main message without quoting or notifying its author', async () => {
    const b = await openProject()
    typeDraft(b, '整理组件库')
    fireEvent.click(await b.view.findByRole('button', { name: '从这条消息创建关联任务' }))
    expect(b.view.getByRole('textbox', { name: '消息内容' })).toBe(document.activeElement)
    expect(b.view.container.querySelector('[data-task-source-banner]')?.textContent).toContain(agentMessage.body)
    expect(b.view.container.querySelector('[data-reply-banner]')).toBeNull()
    fireEvent.click(b.view.getByRole('button', { name: '发送' }))
    await waitFor(() => expect(b.startThread).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'task', body: '整理组件库', sourceMainRefs: [agentMessage.messageRef],
    })))
    expect(b.postMainMessage).not.toHaveBeenCalled()
    expect(b.startThread.mock.calls[0]![0]).not.toHaveProperty('replyToMessageRef')
    await b.runtime.dispose()
  })

  it('links the published event, keeps external text out of the draft and clears the link on a mode switch', async () => {
    const occurredAt = agentMessage.occurredAt
    const b = await openProject({ mainStreamEntries: [{
      kind: 'subscription-event', sequence: 7, occurredAt, event: { eventRef: 'event:7', subscriptionName: 'CI',
        event: { id: 'external:6', title: 'Build failed @builder' }, occurredAt, sequence: 7 },
    }] })
    const link = await b.view.findByRole('button', { name: '从这条事件创建关联任务' })
    fireEvent.click(link)
    const draft = b.view.getByRole('textbox', { name: '消息内容' }) as HTMLTextAreaElement
    expect(draft.value).toBe('')
    fireEvent.click(b.view.getByRole('checkbox', { name: '作为任务' }))
    expect(b.view.container.querySelector('[data-task-source-banner]')).toBeNull()
    fireEvent.click(link)
    typeDraft(b, '查失败原因')
    fireEvent.click(b.view.getByRole('button', { name: '发送' }))
    await waitFor(() => expect(b.startThread).toHaveBeenCalledWith(expect.objectContaining({ kind: 'task', sourceMainRefs: ['event:7'] })))
    await b.runtime.dispose()
  })

  it('shows a burst of linked Tasks once while keeping later or unread cards in the timeline', async () => {
    const card = seedEntries[3]!.card as { task: object }
    const rows = [2, 3, 4, 5].map(n => ({ ...seedEntries[3]!, sequence: n, unread: n === 4,
      occurredAt: n === 5 ? '2026-10-20T08:25:00.000Z' : '2026-10-20T08:00:10.000Z',
      card: { ...card, task: { ...card.task, taskNumber: n, taskRef: 'task:' + n } },
    }))
    const b = await openProject({ mainStreamEntries: [{ ...seedEntries[0]!, taskCards: rows }, ...rows] })
    const links = await b.view.findByRole('group', { name: '关联任务 4' })
    expect(within(links).getAllByRole('button')).toHaveLength(4)
    expect(b.view.getAllByRole('button', { name: /打开 Task #2：/ })).toHaveLength(1)
    expect(b.view.getAllByRole('button', { name: /打开 Task #3：/ })).toHaveLength(1)
    expect(b.view.getAllByRole('button', { name: /打开 Task #4：/ })).toHaveLength(2)
    expect(b.view.getAllByRole('button', { name: /打开 Task #5：/ })).toHaveLength(2)
    expect(within(links).getByRole('button', { name: /打开 Task #2：/ }).textContent).toContain('你负责')
    await b.runtime.dispose()
  })

  it('shows accepted and unaccepted work separately and opens the Task awaiting review from the original post', async () => {
    const base = seedEntries[3]!.card as { task: object }
    const card = (n: number, status: string, resolution: string) => ({ sequence: n, card: { ...base, threadRef: 'thread:' + n,
      task: { ...base.task, taskNumber: n, taskRef: 'task:' + n, status, resolution,
        ...(status === 'in_review' ? { reviewRecipient: n === 5 ? { memberId: 'member:human', name: 'human' } : { memberId: 'member:builder', name: 'builder' } } : {}) } } })
    const b = await openProject({ mainStreamEntries: [{ ...seedEntries[0]!, taskCards: [
      card(2, 'done', 'accepted'), card(3, 'closed', 'closed'), card(4, 'in_review', 'open'), card(5, 'in_review', 'open'),
    ] }] })
    const group = await b.view.findByRole('group', { name: '关联任务 4' })
    expect(group.textContent).toContain('已验收')
    expect(group.textContent).toContain('已关闭，未验收')
    expect(within(group).getByRole('button', { name: /#5.*待你验收/ })).toBeTruthy()
    fireEvent.click(within(group).getByRole('button', { name: /#4.*实现 API 网关.*待 @builder 验收/ }))
    await waitFor(() => expect(b.readThread).toHaveBeenCalledWith(expect.objectContaining({ taskRef: 'task:4', threadRef: 'thread:4' })))
    await b.runtime.dispose()
  })

  it('starts a Task when 作为任务 is checked and moves to the board', async () => {
    const b = await openProject()
    await b.view.findByText('配色要不要跟设置页统一？')
    fireEvent.click(b.view.getByRole('button', { name: '讨论/任务' }))
    fireEvent.click(b.view.getByRole('checkbox', { name: '作为任务' }))
    typeDraft(b, '整理组件库')
    fireEvent.click(b.view.getByRole('button', { name: '发送' }))
    await waitFor(() => { expect(b.startThread).toHaveBeenCalledWith(expect.objectContaining({ kind: 'task', body: '整理组件库' })) })
    expect(b.startThread.mock.calls[0]![0]).not.toHaveProperty('sourceMainRefs')
    await waitFor(() => { expect(b.view.getByRole('tab', { name: '看板' }).getAttribute('aria-selected')).toBe('true') })
    fireEvent.click(b.view.getByRole('tab', { name: '主对话' }))
    const card = await b.view.findByRole('button', { name: /^打开 Task #\d+：整理组件库/ })
    expect(card.getAttribute('data-main-card')).toBe('task')
    expect(card.closest('[data-linked-tasks]')).toBeNull()
  })

  it('keeps the selected tab when a Task start settles after leaving the Main stream', async () => {
    const b = await openProject()
    const start = b.startThread.getMockImplementation()!
    const committed = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    b.startThread.mockImplementationOnce(async request => {
      const result = await start(request)
      committed.resolve()
      await release.promise
      return result
    })
    fireEvent.click(b.view.getByRole('button', { name: '讨论/任务' }))
    fireEvent.click(b.view.getByRole('checkbox', { name: '作为任务' }))
    typeDraft(b, '晚到的 Task')
    fireEvent.click(b.view.getByRole('button', { name: '发送' }))
    await committed.promise
    const subscriptions = b.view.getByRole('tab', { name: '订阅' })
    fireEvent.click(subscriptions)

    await act(async () => { release.resolve() })
    expect(subscriptions.getAttribute('aria-selected')).toBe('true')
    fireEvent.click(b.view.getByRole('tab', { name: '主对话' }))
    expect(await b.view.findByRole('button', { name: /^打开 Task #\d+：晚到的 Task/ })).toBeTruthy()
  })

  it('keeps the draft and asks the Human to look when the Host requires a read first', async () => {
    const b = await openProject()
    await b.view.findByText('配色要不要跟设置页统一？')
    b.requireMainRead()
    typeDraft(b, '先说一句')
    fireEvent.click(b.view.getByRole('button', { name: '发送' }))
    expect(await b.view.findByText('主对话有新消息，请先看一下，再发送一次。')).toBeTruthy()
    expect((b.view.getByRole('textbox', { name: '消息内容' }) as HTMLTextAreaElement).value).toBe('先说一句')
    await waitFor(() => { expect(b.readMainStream).toHaveBeenCalled() })

    fireEvent.click(b.view.getByRole('button', { name: '发送' }))
    await waitFor(() => { expect(b.postMainMessage).toHaveBeenCalledTimes(2) })
    expect(b.postMainMessage.mock.calls[1]![0]).toEqual(expect.objectContaining({ body: '先说一句' }))
    expect(b.postMainMessage.mock.calls[1]![0].requestId).not.toBe(b.postMainMessage.mock.calls[0]![0].requestId)
  })
})
