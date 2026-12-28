// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { fireEvent, waitFor, within } from '@testing-library/react'
import { usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { runtimeWithTeam } from './harness.tsx'

usePinnedBrowserLanguages('zh-CN')

describe('Workspace overview, collaboration templates, and cross-Workspace controls', () => {
  it('shows only work the Host assigns to me and jumps straight to the Task', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true, seedTaskStatus: 'todo',
      seededMessages: [{ body: '**恢复同步**\n稍后再安排发布', occurredAt: '2026-10-14T09:00:00.000Z' }] })
    const area = await b.view.findByRole('region', { name: '待我处理 (1)' })
    expect(area.textContent).toContain('待你安排')
    const row = within(area).getByRole('button', { name: /恢复同步/ })
    expect(row.textContent).not.toMatch(/\*\*|稍后再安排发布/)
    expect(row.textContent).toContain('engineering #1')
    expect(b.view.container.querySelector('[data-team-templates-gallery]')).toBeNull()
    expect(b.view.getByRole('button', { name: '团队模板' })).toBeTruthy()
    fireEvent.click(row)
    expect(await b.view.findByRole('heading', { name: /Task #1/ })).toBeTruthy()
  })

  it('never infers a duty from permission, drops stale tasks on failure, and lets the Human retry', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true, seedTaskStatus: 'in_review',
      seededMessages: [{ body: '核对导出', occurredAt: '2026-10-14T09:00:00.000Z' }] })
    const overview = b.view.container.querySelector<HTMLElement>('[data-team-workspace-overview]')!
    expect(await within(overview).findByText('待你验收')).toBeTruthy()
    b.failTaskBoard('看板暂时不可用')
    b.publishWorkspaceUpdate()
    expect((await within(overview).findByRole('alert')).textContent).toContain('看板暂时不可用')
    expect(overview.textContent).not.toContain('核对导出')
    expect(within(overview).getByRole('button', { name: '打开项目 #engineering' })).toBeTruthy()
    expect(overview.textContent).not.toContain('没有未完成的任务')
    b.failTaskBoard()
    const read = b.loadTaskBoard.getMockImplementation()!
    b.loadTaskBoard.mockImplementation(async request => {
      const result = await read(request)
      if (!result.ok) return result
      const open = result.value.open.map(row => ({ ...row, nextAction: undefined, canAccept: true, needsAcceptance: false,
        reviewRecipient: { memberId: 'member:builder', name: 'builder' } }))
      return { ...result, value: { ...result.value, open } }
    })
    fireEvent.click(within(overview).getByRole('button', { name: '重试' }))
    await waitFor(() => expect(within(overview).queryByRole('alert')).toBeNull())
    expect(overview.textContent).toContain('未完成 1 项')
    expect(overview.textContent).not.toContain('待我处理')
  })

  it('renders live Workspace overview, preserves per-template drafts, provisions a template non-optimistically, and opens the created Project', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w2' })
    const overview = await waitFor(() => {
      const el = b.view.container.querySelector('[data-team-workspace-overview]')
      expect(el).toBeTruthy()
      return el as HTMLElement
    })

    expect(within(overview).getByRole('heading', { name: 'Beta' })).toBeTruthy()
    await b.archiveMember({ requestId: 'archive-builder-beta', memberId: 'member:builder-beta' })
    b.publishWorkspaceUpdate()
    expect(await within(overview).findByText('两人互相验收')).toBeTruthy()
    expect(within(overview).queryByText('推荐')).toBeNull()
    expect(within(overview).queryByRole('button', { name: '团队模板' })).toBeNull()
    for (const title of ['同时做几个项目', '跟进外部变化', '让两个模型各想一遍', '一个队友，你来验收']) {
      expect(within(overview).getByText(title)).toBeTruthy()
    }

    const dualPeerCard = overview.querySelector<HTMLButtonElement>('[data-team-template-card="dual-peer"]')!
    fireEvent.click(dualPeerCard)

    const dialog = await b.view.findByRole('dialog', { name: '使用团队模板' })
    expect(dialog.textContent).toContain('怎么配合')
    expect(dialog.textContent).toContain('请选择默认模型。')
    const submitBtn = within(dialog).getByRole('button', { name: '下一步，确认分工' }) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)

    // Each template keeps its own draft until the dialog closes.
    const memberA = dialog.querySelector('[data-team-template-member="peer-a"]') as HTMLElement
    fireEvent.change(within(memberA).getByLabelText('名称'), { target: { value: 'nova-core' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '让两个模型各想一遍' }))
    expect(dialog.textContent).toContain('请为 @vector 选择模型，或改用默认模型。')
    fireEvent.click(within(dialog).getByRole('button', { name: /两人互相验收/ }))
    expect((within(dialog.querySelector('[data-team-template-member="peer-a"]') as HTMLElement).getByLabelText('名称') as HTMLInputElement).value).toBe('nova-core')

    const modelPicker = within(dialog).getByRole('button', { name: '新队友的默认模型' })
    fireEvent.click(modelPicker)
    fireEvent.click(await within(document.body).findByRole('menuitem', { name: 'DeepSeek Reasoner' }))
    await waitFor(() => expect(submitBtn.disabled).toBe(false))

    fireEvent.click(submitBtn)
    expect(b.addMember).not.toHaveBeenCalled()
    expect((within(dialog).getByRole('checkbox', { name: '@nova-core' }) as HTMLInputElement).checked).toBe(true)
    const second = within(dialog).getByRole('checkbox', { name: '@atlas' }) as HTMLInputElement
    expect(second.checked).toBe(false)
    fireEvent.click(second)
    fireEvent.change(within(dialog).getByLabelText('@atlas 的责任'), { target: { value: '打磨导出体验' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '上一步' }))
    fireEvent.click(within(dialog).getByRole('button', { name: '下一步，确认分工' }))
    expect((within(dialog).getByLabelText('@atlas 的责任') as HTMLTextAreaElement).value).toBe('打磨导出体验')
    fireEvent.click(within(dialog).getByRole('button', { name: '创建队友和项目' }))
    await waitFor(() => expect(b.view.queryByRole('dialog', { name: '使用团队模板' })).toBeNull())

    expect(b.addMember).toHaveBeenCalledTimes(2)
    expect(b.addMember).toHaveBeenNthCalledWith(1, expect.objectContaining({
      workspaceId: 'w2',
      handle: 'nova-core',
      presetId: 'team-member',
      model: { provider: 'deepseek-official', model: 'deepseek-reasoner' },
    }))
    expect(b.addMember).toHaveBeenNthCalledWith(2, expect.objectContaining({
      workspaceId: 'w2',
      handle: 'atlas',
      presetId: 'team-member',
      model: { provider: 'deepseek-official', model: 'deepseek-reasoner' },
    }))
    expect(b.createProject).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: 'w2',
      name: 'core',
    }))
    expect(b.addProjectOwner).toHaveBeenCalledTimes(2)
    expect(b.addProjectOwner).toHaveBeenLastCalledWith(expect.objectContaining({ memberId: 'member:new-2', responsibility: '打磨导出体验' }))
    expect(await b.view.findByRole('heading', { name: '# core' })).toBeTruthy()
  })

  it('reuses selected teammates without a model change, grants only the chosen owner, and resumes an interrupted grant', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true })
    fireEvent.click(await b.view.findByRole('button', { name: '团队模板' }))
    const dialog = within(await b.view.findByRole('dialog', { name: '使用团队模板' }))
    fireEvent.click(dialog.getByRole('button', { name: '两人互相验收' }))
    const next = dialog.getByRole('button', { name: '下一步，确认分工' }) as HTMLButtonElement
    const [first, second] = dialog.getAllByRole('combobox') as HTMLSelectElement[]
    expect(first!.value).toBe('')
    expect(next.disabled).toBe(true)
    expect(dialog.queryByRole('option', { name: '@offline' })).toBeNull()
    fireEvent.change(first!, { target: { value: 'member:builder' } })
    expect((within(second!).getByRole('option', { name: '@builder' }) as HTMLOptionElement).disabled).toBe(true)
    fireEvent.change(second!, { target: { value: 'member:worker' } })
    expect(dialog.queryByRole('button', { name: /^(新队友的默认)?模型$/ })).toBeNull()
    fireEvent.click(next)
    expect(dialog.getByText(/未勾选的队友/)).toBeTruthy()
    fireEvent.click(dialog.getByRole('checkbox', { name: '@builder' }))
    fireEvent.click(dialog.getByRole('checkbox', { name: '@worker' }))
    fireEvent.change(dialog.getByLabelText('@worker 的责任'), { target: { value: '维护文档' } })
    b.addProjectOwner.mockRejectedValueOnce(new Error('响应丢失'))
    fireEvent.click(dialog.getByRole('button', { name: '创建项目' }))
    expect((await dialog.findByRole('alert')).textContent).toContain('响应丢失')
    expect(b.addProjectOwner).toHaveBeenCalledWith(expect.objectContaining({ memberId: 'member:worker', responsibility: '维护文档' }))
    fireEvent.click(dialog.getByRole('button', { name: '重试' }))
    await b.view.findByRole('heading', { name: '# core' })
    expect(b.addMember).not.toHaveBeenCalled()
    expect(b.updateMember).not.toHaveBeenCalled()
    expect(b.createProject).toHaveBeenCalledTimes(1)
    expect(b.addProjectOwner).toHaveBeenCalledTimes(2)
    expect(b.addProjectOwner.mock.calls[1]).toEqual(b.addProjectOwner.mock.calls[0])
  })

  it('starts fresh after a refusal but reuses the same request after losing a committed teammate response', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w2' })
    fireEvent.click(await b.view.findByRole('button', { name: '团队模板' }))
    const dialog = within(await b.view.findByRole('dialog', { name: '使用团队模板' }))
    fireEvent.change(dialog.getByRole('combobox'), { target: { value: 'new' } })
    fireEvent.click(await dialog.findByRole('button', { name: '新队友的默认模型' }))
    fireEvent.click(await b.view.findByRole('menuitem', { name: 'DeepSeek Reasoner' }))
    fireEvent.click(dialog.getByRole('button', { name: '下一步，确认分工' }))
    b.addMember.mockResolvedValueOnce({ ok: false, error: new RemoteError('gateway/bad-request', '拒绝创建', {}) } as never)
    fireEvent.click(dialog.getByRole('button', { name: '创建队友和项目' }))
    expect((await dialog.findByRole('alert')).textContent).toBe('拒绝创建')

    const write = b.addMember.getMockImplementation()!
    b.addMember.mockImplementationOnce(async request => {
      const committed = await write(request)
      b.addMember.mockResolvedValueOnce(committed)
      throw new Error('连接中断')
    })
    fireEvent.click(dialog.getByRole('button', { name: '重试' }))
    await dialog.findByText(/结果尚未确认/)
    expect(b.createProject).not.toHaveBeenCalled()
    fireEvent.click(dialog.getByRole('button', { name: '重试' }))
    await b.view.findByRole('heading', { name: '# mainline' })
    expect(b.addMember.mock.calls[1]![0].requestId).not.toBe(b.addMember.mock.calls[0]![0].requestId)
    expect(b.addMember.mock.calls[2]).toEqual(b.addMember.mock.calls[1])
    expect(b.addProjectOwner).toHaveBeenCalledWith(expect.objectContaining({ memberId: 'member:new' }))
  })

  it('keeps Retry usable when a new teammate committed before createProject failed and locks edits on uncertain failures', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w2' })
    fireEvent.click(await b.view.findByRole('button', { name: '团队模板' }))
    const dialog = within(await b.view.findByRole('dialog', { name: '使用团队模板' }))
    fireEvent.change(dialog.getByRole('combobox'), { target: { value: 'new' } })
    fireEvent.click(await dialog.findByRole('button', { name: '新队友的默认模型' }))
    fireEvent.click(await b.view.findByRole('menuitem', { name: 'DeepSeek Reasoner' }))
    fireEvent.click(dialog.getByRole('button', { name: '下一步，确认分工' }))

    // Simulate addMember committing, then createProject throwing an uncertain error while parent roster refresh also fails.
    const realCreateProject = b.createProject.getMockImplementation()!
    b.createProject.mockImplementationOnce(async request => {
      const committed = await realCreateProject(request)
      b.createProject.mockResolvedValueOnce(committed)
      b.members.mockRejectedValueOnce(new Error('刷新失败'))
      throw new Error('网络中断')
    })
    fireEvent.click(dialog.getByRole('button', { name: '创建队友和项目' }))
    await dialog.findByText(/网络中断/)

    // Retry must stay enabled despite the stale parent roster, while Back and owner checkboxes lock until the unconfirmed request settles.
    const retry = dialog.getByRole('button', { name: '重试' }) as HTMLButtonElement
    const back = dialog.getByRole('button', { name: '上一步' }) as HTMLButtonElement
    expect(retry.disabled).toBe(false)
    expect(back.disabled).toBe(true)
    expect((dialog.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true)

    fireEvent.click(retry)
    await b.view.findByRole('heading', { name: '# mainline' })
    expect(b.addMember).toHaveBeenCalledTimes(1)
    expect(b.createProject).toHaveBeenCalledTimes(2)
    expect(b.createProject.mock.calls[1]![0].requestId).toBe(b.createProject.mock.calls[0]![0].requestId)
  })

  it('rechecks a selected identity before writing and never silently replaces someone who left', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w2' })
    fireEvent.click(await b.view.findByRole('button', { name: '团队模板' }))
    const dialog = within(await b.view.findByRole('dialog', { name: '使用团队模板' }))
    fireEvent.change(dialog.getByRole('combobox'), { target: { value: 'member:builder-beta' } })
    fireEvent.click(dialog.getByRole('button', { name: '下一步，确认分工' }))
    await b.archiveMember({ requestId: 'archive', memberId: 'member:builder-beta' })
    fireEvent.click(dialog.getByRole('button', { name: '创建项目' }))
    expect((await dialog.findByRole('alert')).textContent).toContain('请重新选择')
    expect(b.createProject).not.toHaveBeenCalled()
    expect(b.addMember).not.toHaveBeenCalled()
    expect(b.addProjectOwner).not.toHaveBeenCalled()
  })

  it('shows cross-Workspace badge on shared teammates and lets the Human join or leave Workspaces directly in Edit Agent', async () => {
    const b = await runtimeWithTeam({ mode: 'team', workspaceId: 'w1', initialProjects: true })
    await b.view.findByText('worker')
    // Initially single-Workspace: no cross-Workspace badge is rendered.
    expect(b.view.container.querySelector('[data-team-shared-workspaces]')).toBeNull()

    fireEvent.click(b.view.getByRole('button', { name: 'worker 的操作' }))
    fireEvent.click(await within(document.body).findByRole('menuitem', { name: '编辑 Agent' }))
    const dialog = await b.view.findByRole('dialog', { name: '编辑 Agent' })
    const group = within(dialog).getByRole('group', { name: '所属工作区' })
    expect(group.textContent).toContain('Alpha')
    expect(group.textContent).toContain('在此创建')

    // Join Beta directly from the Edit Agent dialog.
    fireEvent.click(within(group).getByRole('button', { name: '加入' }))
    await waitFor(() => expect(b.joinWorkspace).toHaveBeenCalledWith(expect.objectContaining({
      memberId: 'member:worker',
      workspaceId: 'w2',
    })))
    await waitFor(() => expect(group.textContent).toContain('2 个工作区'))
    // The sidebar row now carries the subtle cross-Workspace chip.
    await waitFor(() => {
      const chip = b.view.container.querySelector('[data-team-shared-workspaces]')
      expect(chip?.textContent).toBe('跨 2 区')
    })

    // Leave Beta directly inside the same section; creation Workspace keeps no leave button.
    const leaveBtn = within(group).getByRole('button', { name: '退出' })
    fireEvent.click(leaveBtn)
    // Leaving releases that Workspace's work, so it asks first and Cancel changes nothing.
    expect(group.textContent).toContain('退出「Beta」？')
    expect(b.leaveWorkspace).not.toHaveBeenCalled()
    fireEvent.click(within(group).getByRole('button', { name: '取消' }))
    expect(group.textContent).not.toContain('退出「Beta」？')
    fireEvent.click(within(group).getByRole('button', { name: '退出' }))
    fireEvent.click(within(group).getByRole('button', { name: '确认退出' }))
    await waitFor(() => expect(b.leaveWorkspace).toHaveBeenCalledWith(expect.objectContaining({
      memberId: 'member:worker',
      workspaceId: 'w2',
    })))
    await waitFor(() => expect(b.view.container.querySelector('[data-team-shared-workspaces]')).toBeNull())
  })
})
