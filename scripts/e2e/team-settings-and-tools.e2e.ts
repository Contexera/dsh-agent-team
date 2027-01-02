import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type { SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import { defineContentToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import type { Page } from 'playwright'
import {
  EXTRA_TOOL_SHOTS,
  ONE_PIXEL_PNG,
  UI09_SHOTS,
  acknowledgeReloadConnectionLoss,
  browser,
  chooseMemberModel,
  closeScenario,
  connectFreshWorkspaceZh,
  focusRing,
  maxHorizontalScroll,
  openSettings,
  openTeamPage,
  scaffold,
  scenarioHome,
  settleLayout,
} from './__external-agent-team-support.ts'

afterEach(async () => { vi.restoreAllMocks(); await closeScenario() })

const NAMESPACE = 'contexera-agent-team-host'
const FIELD = 'extraToolGrants'
const GROUP = '[data-extra-tool-grants]'
const DSH_INTERNAL_TOOLS = [
  'subagent', 'subagent_fork', 'list_subagent_models', 'list_agents', 'send_message', 'wait_agent',
  'team_task_create', 'team_task_get', 'team_task_list', 'team_task_update',
  'get_goal', 'update_goal', 'create_goal',
  'ask_user_question', 'todo_write', 'plugin_manager', 'present',
]

type SettingsProvider = {
  describe(): readonly {
    readonly ns: string
    readonly value: unknown
    readonly user?: unknown
    readonly revision: number
  }[]
  mutate(ns: string, ops: SettingsPathOpView[], expectedRevision: number | undefined): Promise<unknown>
}

function settingsHost(): SettingsProvider {
  return scaffold!.ctx.settings as unknown as SettingsProvider
}

function namespaceView(): ReturnType<SettingsProvider['describe']>[number] {
  const view = settingsHost().describe().find(candidate => candidate.ns === NAMESPACE)
  if (view === undefined) throw new Error(`missing settings namespace ${NAMESPACE}`)
  return view
}

function hostGrants() {
  return scaffold!.ctx.agentTeam.extraToolGrantsForClient({})
}

async function setLegacyGrantedNames(names: readonly string[]): Promise<void> {
  const view = namespaceView()
  await settingsHost().mutate(
    NAMESPACE,
    [{ op: 'set', path: [FIELD], value: [...names] }],
    view.revision,
  )
}

async function openGrants(page: Page) {
  await openSettings(page)
  const panel = page.getByRole('dialog')
  await panel.getByRole('button', { name: '团队', exact: true }).click()
  const group = panel.locator(GROUP)
  await group.getByRole('button', { name: /额外工具许可/ }).click()
  return { panel, group }
}

async function reload(page: Page, consoleWatch: { warnings: string[]; pageErrors: string[] }): Promise<void> {
  const warningStart = consoleWatch.warnings.length
  await page.reload()
  await settleLayout(page)
  acknowledgeReloadConnectionLoss(consoleWatch, warningStart)
}

async function browserPage(): Promise<Page> {
  const page = await browser!.newPage({
    viewport: { width: 1440, height: 960 },
    locale: 'zh-CN',
  })
  await page.goto(scaffold!.authenticatedUrl)
  await connectFreshWorkspaceZh(page, scaffold!.workspaceCwd, 'team-workspace-conflict')
  return page
}

it('configures the Team page identity from Settings in real Web', async () => {
  const { thresholdRing, page, context, threshold, nameField, panel, nameSave, avatarPath, consoleWatch } = await openIdentitySettingsAndInspectControls()
  await saveIdentityAndInspectNarrowLayout(page, thresholdRing, context, threshold, nameField, panel, nameSave)
  await reconcileAvatarAcrossWindows(page, panel, avatarPath)
  await inspectIdentityInTeamAndOrdinaryShell(page, panel, consoleWatch)
}, 180_000)

async function openIdentitySettingsAndInspectControls() {
  const { page, consoleWatch } = await openTeamPage({ stayInOrdinaryMode: true })

  await openSettings(page)
  const panel = page.getByRole('dialog')
  await panel.getByRole('button', { name: '团队', exact: true }).click()
  const nameField = panel.getByLabel('名字')
  await nameField.waitFor()
  const nameSave = panel.locator('form button[type="submit"]')
  expect(await nameField.inputValue()).toBe('human')
  expect(await panel.textContent()).toContain('个人设置')
  expect(await panel.textContent()).toMatch(/版本 \d+\.\d+\.\d+/)
  expect(await panel.getByRole('link', { name: 'GitHub' }).getAttribute('href')).toBe('https://github.com/Contexera/dsh-agent-team')
  expect(await panel.getByRole('button', { name: '移除头像' }).count()).toBe(0)

  await nameField.fill('Ada')
  await nameField.press('Tab')
  const saveRing = await focusRing(page, '[role="dialog"] form button[type="submit"]')
  expect(saveRing?.focusVisible).toBe(true)
  expect(saveRing?.outlineStyle).not.toBe('none')
  await page.keyboard.press('Enter')
  await expect.poll(() => scaffold!.ctx.agentTeam.humanHandle()).toBe('Ada')
  await expect.poll(async () => await nameSave.isDisabled()).toBe(true)

  const avatarPath = join(scenarioHome(), 'ada-avatar.png')
  await writeFile(avatarPath, Buffer.from(ONE_PIXEL_PNG, 'base64'))
  await expect.poll(() => panel.getByRole('button', { name: '上传头像', exact: true }).isEnabled()).toBe(true)
  await panel.locator('input[type="file"]').setInputFiles(avatarPath)
  const preview = panel.locator('img').first()
  await preview.waitFor()
  await expect.poll(async () => await preview.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(1)
  expect(await preview.getAttribute('src')).toMatch(/^data:image\/png;base64,/)
  await expect.poll(() => scaffold!.ctx.agentTeam.humanProfile().avatarRef !== undefined).toBe(true)
  await settleLayout(page)
  await page.screenshot({ path: join(UI09_SHOTS, 'team-page.png'), fullPage: true })

  const context = panel.getByRole('region', { name: '上下文' })
  const summary = context.getByRole('button', { name: /上下文/ })
  await expect.poll(() => summary.textContent()).toContain('256K')
  expect(await context.getByRole('textbox').count()).toBe(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  await page.screenshot({ path: join(UI09_SHOTS, 'team-overview-narrow.png') })
  await page.emulateMedia({ colorScheme: 'dark' })
  await settleLayout(page)
  await page.screenshot({ path: join(UI09_SHOTS, 'team-overview-dark.png') })
  await page.emulateMedia({ colorScheme: null })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  await summary.press('Enter')
  const threshold = context.getByLabel('默认压缩阈值')
  await threshold.waitFor()
  expect(await threshold.inputValue()).toBe('256K')
  await threshold.fill('512K')
  await threshold.press('Tab')
  const thresholdSave = context.getByRole('button', { name: '保存', exact: true })
  const thresholdRing = await thresholdSave.evaluate((target) => {
    const style = getComputedStyle(target)
    return {
      focusVisible: target.matches(':focus-visible'),
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
    }
  })
  expect(thresholdRing.focusVisible).toBe(true)
  return { thresholdRing, page, context, threshold, nameField, panel, nameSave, avatarPath, consoleWatch }
}

async function saveIdentityAndInspectNarrowLayout(
  page: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['page'],
  thresholdRing: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['thresholdRing'],
  context: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['context'],
  threshold: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['threshold'],
  nameField: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['nameField'],
  panel: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['panel'],
  nameSave: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['nameSave'],
) {
  expect(thresholdRing.outlineStyle).not.toBe('none')
  await page.keyboard.press('Enter')
  await expect.poll(() => {
    const value = scaffold!.ctx.settings.describe().find(row => row.ns === 'contexera-agent-team-host')?.value as
      | { memberCompaction?: { enabled?: boolean; tokens?: number } }
      | undefined
    return value?.memberCompaction
  }).toEqual({ enabled: true, tokens: 512_000 })
  await expect.poll(async () => await context.getByText('已覆盖').count()).toBe(1)

  await threshold.fill('2GB')
  await context.getByText('请填一个大于 0 的整数，例如 256K 或 1M。').waitFor()
  await expect.poll(async () => await context.getByRole('button', { name: '保存', exact: true }).isDisabled()).toBe(true)
  expect(await threshold.inputValue()).toBe('2GB')
  await page.screenshot({ path: join(UI09_SHOTS, 'team-page-compaction-invalid.png'), fullPage: true })
  await threshold.fill('512K')
  await expect.poll(async () => await context.getByRole('button', { name: '保存', exact: true }).isDisabled()).toBe(true)
  await page.screenshot({ path: join(UI09_SHOTS, 'team-page-compaction.png'), fullPage: true })

  await nameField.fill('   ')
  await panel.getByText('名字不能为空。').waitFor()
  expect(await nameSave.isDisabled()).toBe(true)
  await page.screenshot({ path: join(UI09_SHOTS, 'team-page-empty-name.png'), fullPage: true })
  await nameField.fill('Ada')
  await expect.poll(async () => await nameSave.isDisabled()).toBe(true)

  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  await page.screenshot({ path: join(UI09_SHOTS, 'team-page-narrow.png'), fullPage: true })
  const narrow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth)
  expect((await panel.boundingBox())!.width).toBeLessThanOrEqual(390)
  const environmentBlock = panel.locator('[data-environment]')
  await environmentBlock.waitFor()
  await expect.poll(async () => await environmentBlock.getAttribute('data-environment')).toBe('ok')
  const envBox = (await environmentBlock.boundingBox())!
  const panelBox = (await panel.boundingBox())!
  expect(envBox.x + envBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1)
  const narrowContext = await panel.getByRole('region', { name: '上下文' }).evaluate((element) => {
    const label = element.querySelector('label') as HTMLElement
    const input = element.querySelector('input') as HTMLElement
    return {
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      labelWidth: Math.round(label.getBoundingClientRect().width),
      labelHeight: Math.round(label.getBoundingClientRect().height),
      labelLineHeight: Number.parseFloat(getComputedStyle(label).lineHeight),
      inputWidth: Math.round(input.getBoundingClientRect().width),
    }
  })
  expect(narrowContext.scrollWidth).toBeLessThanOrEqual(narrowContext.clientWidth)
  expect(narrowContext.labelWidth).toBeGreaterThan(0)
  expect(narrowContext.labelHeight).toBeLessThanOrEqual(narrowContext.labelLineHeight * 1.5)
  expect(narrowContext.inputWidth).toBeGreaterThan(0)
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)

  await panel.locator('input[type="file"]').setInputFiles([{ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('this is not a PNG') }])
  await expect.poll(() => scaffold!.ctx.agentTeam.humanProfile().avatarRef !== undefined).toBe(true)
  await expect.poll(async () => await panel.locator('[data-avatar="initial"]').textContent()).toBe('A')
  expect(await panel.locator('img').count()).toBe(0)
  await page.screenshot({ path: join(UI09_SHOTS, 'team-page-undecodable-avatar.png'), fullPage: true })
}

async function reconcileAvatarAcrossWindows(
  page: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['page'],
  panel: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['panel'],
  avatarPath: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['avatarPath'],
) {
  const previousAvatar = scaffold!.ctx.agentTeam.humanProfile().avatarRef!
  const staleContext = await browser!.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN' })
  const stalePage = await staleContext.newPage()
  await stalePage.goto(scaffold!.authenticatedUrl)
  await openSettings(stalePage)
  const stalePanel = stalePage.getByRole('dialog')
  await stalePanel.getByRole('button', { name: '团队', exact: true }).click()
  await stalePanel.getByRole('button', { name: '移除头像' }).waitFor()
  await stalePage.setViewportSize({ width: 390, height: 844 })
  await settleLayout(stalePage)

  await panel.getByRole('button', { name: '移除头像' }).click()
  await expect.poll(async () => await panel.locator('img').count()).toBe(0)
  await expect.poll(() => scaffold!.ctx.agentTeam.humanProfile().avatarRef).toBeUndefined()
  await expect.poll(async () => await panel.getByRole('button', { name: '上传头像' }).count()).toBe(1)
  await expect(scaffold!.ctx.agentTeam.getHumanAvatar({ avatarRef: previousAvatar })).resolves.toMatchObject({ name: 'broken.png' })

  await stalePanel.locator('input[type="file"]').setInputFiles(avatarPath)
  await stalePanel.getByText('资料已在别处更新，请重新读取后再试。').waitFor()
  expect(scaffold!.ctx.agentTeam.humanProfile().avatarRef).toBeUndefined()
  await stalePage.screenshot({ path: join(UI09_SHOTS, 'avatar-conflict-narrow.png'), fullPage: true })
  await stalePanel.getByRole('button', { name: '重新读取', exact: true }).press('Enter')
  await expect.poll(() => stalePanel.getByRole('button', { name: '上传头像' }).isEnabled()).toBe(true)

  const lostAvatarRequests: unknown[] = []
  const lostAvatarResponses: unknown[] = []
  await page.route('**/agentTeam/putHumanAvatar', async route => {
    const { rpcId: _transportId, ...request } = route.request().postDataJSON() as { rpcId: string }
    lostAvatarRequests.push(request)
    const response = await route.fetch()
    const envelope = await response.json() as { result: unknown }
    lostAvatarResponses.push(envelope.result)
    if (lostAvatarRequests.length === 1) await route.abort('failed')
    else await route.fulfill({ response })
  })
  await panel.locator('input[type="file"]').setInputFiles(avatarPath)
  const uncertain = panel.getByRole('alert').filter({ hasText: '保存结果未确认' })
  await uncertain.waitFor()
  expect(lostAvatarRequests).toHaveLength(1)
  expect(lostAvatarResponses[0]).toMatchObject({ ok: true, value: { avatarRef: expect.any(String) } })
  const lostWriteAvatar = scaffold!.ctx.agentTeam.humanProfile().avatarRef
  expect(lostWriteAvatar).toBeDefined()
  await expect.poll(async () => await panel.locator('img').count()).toBe(1)

  await stalePanel.locator('input[type="file"]').setInputFiles(avatarPath)
  await stalePanel.getByText('资料已在别处更新，请重新读取后再试。').waitFor()
  expect(scaffold!.ctx.agentTeam.humanProfile().avatarRef).toBe(lostWriteAvatar)
  await stalePanel.getByRole('button', { name: '重新读取', exact: true }).press('Enter')
  await stalePanel.getByRole('button', { name: '移除头像' }).waitFor()
  await stalePanel.getByRole('button', { name: '移除头像' }).click()
  await expect.poll(() => scaffold!.ctx.agentTeam.humanProfile().avatarRef).toBeUndefined()
  expect(await uncertain.isVisible()).toBe(true)
  expect(await panel.locator('img').count()).toBe(1)
  expect(lostAvatarRequests).toHaveLength(1)
  await page.screenshot({ path: join(UI09_SHOTS, 'avatar-uncertain-after-other-window.png'), fullPage: true })

  await uncertain.getByRole('button', { name: '重新读取', exact: true }).press('Enter')
  await expect.poll(async () => await panel.locator('img').count()).toBe(0)
  await expect.poll(async () => await panel.locator('[data-avatar="initial"]').textContent()).toBe('A')
  await expect.poll(async () => await panel.getByRole('alert').count()).toBe(0)
  await expect.poll(async () => await panel.getByRole('button', { name: '上传头像' }).isEnabled()).toBe(true)
  expect(lostAvatarRequests).toHaveLength(1)
  await staleContext.close()

  await panel.locator('input[type="file"]').setInputFiles(avatarPath)
  await expect.poll(async () => await panel.locator('img').count()).toBe(1)
}

async function inspectIdentityInTeamAndOrdinaryShell(
  page: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['page'],
  panel: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['panel'],
  consoleWatch: Awaited<ReturnType<typeof openIdentitySettingsAndInspectControls>>['consoleWatch'],
) {
  await panel.getByRole('button', { name: '关闭', exact: true }).click()

  await page.getByRole('button', { name: '团队', exact: true }).click()
  await page.getByRole('button', { name: '新建项目' }).click()
  const projectDialog = page.getByRole('dialog', { name: '新建项目' })
  await projectDialog.getByLabel('名称').fill('profile-check')
  await projectDialog.getByLabel('说明').fill('renamed human')
  await projectDialog.getByRole('button', { name: '创建项目' }).click()
  await page.getByRole('button', { name: '# profile-check', exact: true }).click()
  const composer = page.getByRole('textbox', { name: '消息内容' })
  await composer.fill('PROFILE-NAME-MARKER hello from the renamed human')
  await page.getByRole('button', { name: '发送', exact: true }).click()
  const row = page.locator('[data-team-project] article').filter({ hasText: 'PROFILE-NAME-MARKER' })
  await row.waitFor()
  const profileWorkspaceId = scaffold!.ctx.workspaceRegistry.list()[0]!.id
  const profileProject = scaffold!.ctx.agentTeam.view({ workspaceId: profileWorkspaceId }).projects.find((entry: { name: string }) => entry.name === 'profile-check')!
  await scaffold!.ctx.agentTeam.startThread({ requestId: 'e2e-profile-thread' as never, workspaceId: profileWorkspaceId,
    projectRef: profileProject.projectRef, kind: 'discussion', body: 'PROFILE-NAME-MARKER hello from the renamed human' })
  await expect.poll(async () => await row.textContent()).toContain('Ada')
  expect(await row.textContent()).not.toContain('Human')
  const humanPicture = row.locator('[data-avatar="image"]')
  await expect.poll(async () => await humanPicture.count()).toBe(1)
  expect(await humanPicture.getAttribute('src')).toMatch(/^data:image\/png;base64,/)
  await page.screenshot({ path: join(UI09_SHOTS, 'renamed-human-in-timeline.png'), fullPage: true })

  await page.locator('button[class*="inboxCard"]').click()
  const identityRow = page.locator('[data-team-inbox] button').filter({ hasText: 'PROFILE-NAME-MARKER' })
  await expect.poll(async () => await identityRow.count(), { timeout: 30_000 }).toBe(1)
  const identityStack = identityRow.locator('[class*="rowActor"] [role="img"]')
  const identityPicture = identityStack.locator('img')
  await expect.poll(async () => await identityPicture.count()).toBe(1)
  expect(await identityPicture.getAttribute('src')).toMatch(/^data:image\/png;base64,/)
  expect(await identityStack.getAttribute('aria-label')).toContain('@Ada')
  const identityGeometry = await identityStack.evaluate(cluster => {
    const rect = cluster.getBoundingClientRect()
    return { width: Math.round(rect.width), height: Math.round(rect.height), radius: getComputedStyle(cluster.firstElementChild!).borderTopLeftRadius }
  })
  expect(identityGeometry).toEqual({ width: 18, height: 18, radius: '50%' })
  await page.screenshot({ path: join(UI09_SHOTS, 'human-identity-in-inbox-stack.png'), fullPage: true })
  expect(consoleWatch).toEqual({ warnings: [], pageErrors: [] })
}

it('grants, revokes, and reconciles profile extra tools in the assembled Web surface', async () => {
  const { page, group, first, second, consoleWatch } = await openExtraToolsAndApproveViaHostRemote()
  await exerciseMemberCreateAndEditAssignment(page, first, second)
  await convertSharedToMemberAndVerifyReloadAndOffline(page, first, second, consoleWatch)
  await reconcileReadFailureRejectionNarrowAndConflict(page, first, second, consoleWatch)
  void group
}, 240_000)

async function openExtraToolsAndApproveViaHostRemote() {
  const { page, consoleWatch } = await openTeamPage({ stayInOrdinaryMode: true })
  await page.getByRole('button', { name: '团队', exact: true }).click()
  await page.getByRole('button', { name: '添加 Agent' }).click()
  const createAgent = page.getByRole('dialog', { name: '添加 Agent' })
  await createAgent.getByLabel('名称').fill('catalog-baseline')
  await createAgent.getByLabel('说明').fill('激活真实 Member preset')
  await chooseMemberModel(page, createAgent)
  await createAgent.getByRole('button', { name: '创建 Agent' }).click()
  await page.getByText('catalog-baseline', { exact: true }).waitFor({ timeout: 20_000 })
  for (const name of ['e2e_external_alpha', 'e2e_external_beta']) {
    scaffold!.ctx.tools.register(defineContentToolFixture({
      name,
      description: 'external plugin fixture',
      parameters: {},
      execute: async () => [{ type: 'text', text: 'ok' }],
    }))
  }
  const catalog = scaffold!.ctx.agentTeam.toolCatalogForClient({}).names
  for (const name of DSH_INTERNAL_TOOLS) expect(catalog).not.toContain(name)
  expect(catalog).toContain('e2e_external_alpha')
  expect(catalog).toContain('e2e_external_beta')
  const first = 'e2e_external_alpha'
  const second = 'e2e_external_beta'
  const { group } = await openGrants(page)

  const catalogList = group.locator('[data-extra-tool-catalog]')
  await catalogList.getByText(first, { exact: true }).waitFor()
  expect(await catalogList.getByText('team_worker', { exact: true }).count()).toBe(0)
  expect(await catalogList.getByText('working_directory', { exact: true }).count()).toBe(0)
  expect(await catalogList.getByText('bash', { exact: true }).count()).toBe(0)
  expect(await catalogList.getByText('read', { exact: true }).count()).toBe(0)
  expect(await catalogList.getByText('web_fetch', { exact: true }).count()).toBe(0)
  expect(await group.textContent()).toContain('不安装插件')
  expect(await group.textContent()).toContain('从下一轮生效')

  // Keyboard navigation + focus ring: search -> Tab -> primary Approve button -> Enter
  const search = group.getByLabel('搜索工具名')
  await search.fill(first)
  const firstRow = catalogList.locator('li').filter({ hasText: first })
  const approveButton = firstRow.getByRole('button', { name: '批准', exact: true })
  await search.focus()
  await page.keyboard.press('Tab')
  expect(await approveButton.evaluate(button => button === document.activeElement)).toBe(true)
  const buttonRing = await approveButton.evaluate((node) => {
    const style = getComputedStyle(node)
    return {
      focusVisible: node.matches(':focus-visible'),
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
    }
  })
  expect(buttonRing.focusVisible).toBe(true)
  expect(buttonRing.outlineStyle).not.toBe('none')

  const operationsBeforeApprove = scaffold!.ctx.agentTeam.status().operationCount
  const workerBeforeApprove = scaffold!.ctx.agentTeam.config.worker.get()
  await page.keyboard.press('Enter')
  await expect.poll(() => hostGrants().grants.find(g => g.name === first)).toMatchObject({
    name: first,
    source: 'pool-member',
    registered: true,
    assignedMemberIds: [],
  })
  expect(scaffold!.ctx.agentTeam.status().operationCount).toBe(operationsBeforeApprove)
  expect(scaffold!.ctx.agentTeam.config.worker.get()).toEqual(workerBeforeApprove)
  await group.getByText('已保存，从下一轮生效。').waitFor()
  expect(await group.locator(`[data-extra-tool-grant="${first}"]`).textContent()).toContain('按成员 · 已分给 0 人')

  await search.fill('pr83-no-such-tool')
  await group.getByText('没有匹配的工具名。').waitFor()
  await search.fill('')

  // Explicit all-Member sharing on second tool
  const secondRow = catalogList.locator('li').filter({ hasText: second })
  await secondRow.getByRole('button', { name: '全员共享', exact: true }).click()
  await expect.poll(() => hostGrants().grants.find(g => g.name === second)).toMatchObject({
    name: second,
    source: 'pool-shared',
    registered: true,
  })
  expect(await group.locator(`[data-extra-tool-grant="${second}"]`).textContent()).toContain('全员共享')
  await settleLayout(page)
  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-desktop.png') })
  return { page, group, first, second, consoleWatch }
}

async function exerciseMemberCreateAndEditAssignment(
  page: Page,
  first: string,
  second: string,
) {
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await expect.poll(async () => await page.getByRole('dialog').count()).toBe(0)

  // Create a new Member and assign the per-Member pool tool
  await page.getByRole('button', { name: '添加 Agent' }).click()
  const createDialog = page.getByRole('dialog', { name: '添加 Agent' })
  await createDialog.getByLabel('名称').fill('tools-member-a')
  await createDialog.getByLabel('说明').fill('Assigned alpha')
  await chooseMemberModel(page, createDialog)
  const createGrants = createDialog.locator('[data-team-create-extra-tools]')
  await createGrants.waitFor()
  expect(await createGrants.textContent()).toContain(first)
  expect(await createGrants.textContent()).not.toContain(second)
  await createGrants.getByRole('checkbox', { name: new RegExp(first) }).click()
  // A concurrent profile change must reject this draft. Reopening with the
  // same selections uses the new fence and must not loop on the old request.
  await setLegacyGrantedNames(['pr83_concurrent'])
  await setLegacyGrantedNames([])
  await createDialog.getByRole('button', { name: '创建 Agent' }).click()
  await createDialog.getByText(/preview is stale/).waitFor()
  expect(hostGrants().members.some(m => m.handle === 'tools-member-a')).toBe(false)
  await page.keyboard.press('Escape')
  await createDialog.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '添加 Agent' }).click()
  await createGrants.waitFor()
  await settleLayout(page)
  await createDialog.getByRole('button', { name: '创建 Agent' }).click()
  await page.getByText('tools-member-a', { exact: true }).waitFor({ timeout: 20_000 })

  const firstGrantId = hostGrants().grants.find(g => g.name === first)!.grantId!
  await expect.poll(() => hostGrants().members.find(m => m.handle === 'tools-member-a')?.personalGrantIds).toEqual([firstGrantId])

  // Open Edit Agent: verify summary is shown by default and details are collapsed
  const memberARow = page.locator('[class*="agentRow"]').filter({ hasText: 'tools-member-a' }).first()
  await memberARow.hover()
  await memberARow.getByRole('button', { name: 'tools-member-a 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑 Agent' }).click()
  let editDialog = page.getByRole('dialog', { name: '编辑 Agent' })
  const summary = editDialog.locator('[data-team-member-extra-tools-summary]')
  await summary.waitFor()
  expect(await summary.textContent()).toContain('单独分配 1 项 · 全员共享 1 项')
  expect(await editDialog.locator('[data-team-member-extra-tools-details]').count()).toBe(0)

  // Normal profile edit must NOT overwrite personal extra tool grants
  await editDialog.getByLabel('说明').fill('Assigned alpha updated')
  await editDialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(async () => await page.getByRole('dialog', { name: '编辑 Agent' }).count()).toBe(0)
  expect(hostGrants().members.find(m => m.handle === 'tools-member-a')?.personalGrantIds).toEqual([firstGrantId])

  // Reopen Edit Agent, expand details, inspect read-only shared tool, and clear personal grants
  await memberARow.hover()
  await memberARow.getByRole('button', { name: 'tools-member-a 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑 Agent' }).click()
  editDialog = page.getByRole('dialog', { name: '编辑 Agent' })
  await editDialog.locator('[data-team-member-extra-tools-summary]').waitFor()
  await editDialog.getByRole('button', { name: '详情', exact: true }).click()
  const details = editDialog.locator('[data-team-member-extra-tools-details]')
  await details.waitFor()
  const sharedCheckbox = details.getByRole('checkbox', { name: new RegExp(second) })
  expect(await sharedCheckbox.isChecked()).toBe(true)
  expect(await sharedCheckbox.isDisabled()).toBe(true)
  const personalCheckbox = details.getByRole('checkbox', { name: new RegExp(first) })
  expect(await personalCheckbox.isChecked()).toBe(true)
  expect(await personalCheckbox.isDisabled()).toBe(false)
  await settleLayout(page)
  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-member-editor.png') })

  await details.getByRole('button', { name: '清空个人分配', exact: true }).click()
  await editDialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(async () => await page.getByRole('dialog', { name: '编辑 Agent' }).count()).toBe(0)
  await expect.poll(() => hostGrants().members.find(m => m.handle === 'tools-member-a')?.personalGrantIds).toEqual([])
}

async function convertSharedToMemberAndVerifyReloadAndOffline(
  page: Page,
  first: string,
  second: string,
  consoleWatch: { warnings: string[]; pageErrors: string[] },
) {
  const { group } = await openGrants(page)
  const secondRow = group.locator(`[data-extra-tool-grant="${second}"]`)
  await secondRow.getByRole('button', { name: '改为按成员', exact: true }).click()

  const preview = group.locator('[data-extra-tool-convert-preview]')
  await preview.waitFor()
  const impact = preview.locator('[data-extra-tool-convert-impact]')
  expect(await impact.textContent()).toContain('保留 0 人，2 人将失去此工具')
  const memberACheckbox = preview.getByRole('checkbox', { name: /@tools-member-a/ })
  expect(await memberACheckbox.isChecked()).toBe(false)
  await memberACheckbox.click()
  expect(await impact.textContent()).toContain('保留 1 人，1 人将失去此工具')
  await settleLayout(page)
  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-convert-preview.png') })

  await preview.getByRole('button', { name: '确认改为按成员', exact: true }).click()
  await expect.poll(async () => await group.locator('[data-extra-tool-convert-preview]').count()).toBe(0)
  const memberAId = hostGrants().members.find(m => m.handle === 'tools-member-a')!.memberId
  await expect.poll(() => hostGrants().grants.find(g => g.name === second)).toMatchObject({
    name: second,
    source: 'pool-member',
    assignedMemberIds: [memberAId],
  })
  expect(await secondRow.textContent()).toContain('按成员 · 已分给 1 人')

  // Reload read-back + offline (unregistered) legacy grant badge & revoke
  await setLegacyGrantedNames(['pr83_unregistered_tool'])
  await reload(page, consoleWatch)
  const reloaded = await openGrants(page)
  await reloaded.group.locator(`[data-extra-tool-grant="${first}"]`).waitFor()
  expect(await reloaded.group.locator(`[data-extra-tool-grant="${second}"]`).textContent()).toContain('按成员 · 已分给 1 人')
  const offlineRow = reloaded.group.locator('[data-extra-tool-grant="pr83_unregistered_tool"]')
  await offlineRow.waitFor()
  expect(await offlineRow.textContent()).toContain('旧全员共享')
  expect(await offlineRow.textContent()).toContain('暂不可用')
  await settleLayout(page)
  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-not-grantable.png') })

  await offlineRow.getByRole('button', { name: '撤销', exact: true }).click()
  await expect.poll(() => hostGrants().grants.some(g => g.name === 'pr83_unregistered_tool')).toBe(false)
  await reloaded.group.getByText('已保存，从下一轮生效。').waitFor()
}

async function reconcileReadFailureRejectionNarrowAndConflict(
  page: Page,
  first: string,
  second: string,
  consoleWatch: { warnings: string[]; pageErrors: string[] },
) {
  const team = scaffold!.ctx.agentTeam as unknown as {
    humanProfileForClient: (...args: never[]) => unknown
    extraToolGrantsForClient: (...args: never[]) => unknown
    mutateExtraToolGrants: (...args: never[]) => Promise<unknown>
  }
  const originalProfile = team.humanProfileForClient
  const originalGrants = team.extraToolGrantsForClient
  const originalMutate = team.mutateExtraToolGrants

  // Read failure must never mask with empty list and must recover on retry
  team.humanProfileForClient = () => { throw new Error('pr83 identity unavailable') }
  team.extraToolGrantsForClient = () => { throw new Error('pr83 grants unavailable') }
  let activeGroup: Awaited<ReturnType<typeof openGrants>>['group']
  try {
    await reload(page, consoleWatch)
    const degraded = await openGrants(page)
    activeGroup = degraded.group
    await degraded.panel.getByText('资料读不出来：pr83 identity unavailable').waitFor()
    await degraded.group.getByText(/额外工具读取失败：pr83 grants unavailable/).waitFor()
    expect(await degraded.group.getByText(/已批准 \d+ 个工具/).count()).toBe(0)
    await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-identity-catalog-failure.png') })
    team.humanProfileForClient = originalProfile
    team.extraToolGrantsForClient = originalGrants
    await degraded.group.getByRole('button', { name: '重试' }).first().click()
    await degraded.group.locator(`[data-extra-tool-grant="${first}"]`).waitFor()
    await degraded.group.locator(`[data-extra-tool-grant="${second}"]`).waitFor()
  } finally {
    team.humanProfileForClient = originalProfile
    team.extraToolGrantsForClient = originalGrants
  }

  // Mutation rejection keeps the approved grant intact
  team.mutateExtraToolGrants = async () => {
    throw new RemoteError('settings/rejected', 'pr83 write rejected', { ns: NAMESPACE })
  }
  try {
    await activeGroup.locator(`[data-extra-tool-grant="${first}"]`).getByRole('button', { name: '撤销', exact: true }).click()
    await activeGroup.getByText(/设置写入被拒绝：pr83 write rejected/).waitFor()
    expect(hostGrants().grants.some(g => g.name === first)).toBe(true)
  } finally {
    team.mutateExtraToolGrants = originalMutate
  }

  // Retry revoke succeeds
  await activeGroup.locator(`[data-extra-tool-grant="${first}"]`).getByRole('button', { name: '撤销', exact: true }).click()
  await expect.poll(() => hostGrants().grants.some(g => g.name === first)).toBe(false)
  await activeGroup.getByText('已保存，从下一轮生效。').waitFor()

  // Narrow viewport (390x844) layout check
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  await activeGroup.scrollIntoViewIfNeeded()
  await activeGroup.getByLabel('搜索工具名').fill(first)
  await settleLayout(page)
  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-narrow.png') })
  const narrow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth)
  expect(await maxHorizontalScroll(page, GROUP)).toBe(0)
  const boxes = await activeGroup.evaluate((element) => {
    const group = element.getBoundingClientRect()
    const search = element.querySelector('input[type="search"]')!.getBoundingClientRect()
    return { groupRight: group.right, searchRight: search.right }
  })
  expect(boxes.searchRight).toBeLessThanOrEqual(boxes.groupRight + 1)
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)

  // Two-page settings revision conflict & keyboard focus management
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  const firstPage = await openGrants(page)
  await expect.poll(() => firstPage.group.getByLabel('搜索工具名').inputValue()).toBe('')
  const secondPage = await browserPage()
  const secondSettings = await openGrants(secondPage)

  await firstPage.group.locator('[data-extra-tool-catalog] li').filter({ hasText: first })
    .getByRole('button', { name: '批准', exact: true }).click()
  await expect.poll(() => hostGrants().grants.some(g => g.name === first)).toBe(true)
  await firstPage.group.locator(`[data-extra-tool-grant="${first}"]`).waitFor()

  const conflictReload = Promise.withResolvers<void>()
  team.extraToolGrantsForClient = async (...args: never[]) => {
    await conflictReload.promise
    return originalGrants.apply(team, args)
  }
  try {
    const staleApprove = secondSettings.group.locator('[data-extra-tool-catalog] li').filter({ hasText: first })
      .getByRole('button', { name: '批准', exact: true })
    await staleApprove.focus()
    await secondPage.keyboard.press('Enter')
    await secondSettings.group.getByText('正在重新读取…', { exact: true }).waitFor()
    await expect.poll(async () => await secondSettings.group
      .evaluate(group => group.contains(document.activeElement))).toBe(true)
    expect(await secondSettings.group.getByRole('button', { name: '我已核对，继续编辑' }).isDisabled()).toBe(true)
    await secondSettings.group.locator('[data-extra-tool-conflict]').scrollIntoViewIfNeeded()
    await secondPage.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-conflict-loading.png') })
  } finally {
    conflictReload.resolve()
    team.extraToolGrantsForClient = originalGrants
  }
  await expect.poll(async () => await secondSettings.group.getByRole('button', { name: '我已核对，继续编辑' }).isDisabled()).toBe(false)
  await secondSettings.group.getByText('设置版本冲突').waitFor()
  expect(await secondSettings.group.locator('[data-extra-tool-conflict]').textContent()).toContain(first)
  expect(await secondSettings.group.locator(`[data-extra-tool-grant="${second}"]`)
    .getByRole('button', { name: '撤销', exact: true }).isDisabled()).toBe(true)
  await expect.poll(async () => await secondSettings.group
    .getByRole('button', { name: '我已核对，继续编辑' })
    .evaluate(button => button === document.activeElement)).toBe(true)
  expect(await secondSettings.group.getByRole('button', { name: '我已核对，继续编辑' })
    .evaluate(button => button.matches(':focus-visible'))).toBe(true)
  await secondPage.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-conflict.png') })
  const revisionBeforeReview = namespaceView().revision
  await secondSettings.group.getByRole('button', { name: '我已核对，继续编辑' }).click()
  expect(await secondSettings.group.locator(`[data-extra-tool-grant="${second}"]`)
    .getByRole('button', { name: '撤销', exact: true }).isDisabled()).toBe(false)
  expect(namespaceView().revision).toBe(revisionBeforeReview)
  await secondPage.close()

  // Clean up grants & verify ordinary DSH restore
  await firstPage.group.locator(`[data-extra-tool-grant="${first}"]`).getByRole('button', { name: '撤销', exact: true }).click()
  await expect.poll(() => hostGrants().grants.some(g => g.name === first)).toBe(false)
  await firstPage.group.locator(`[data-extra-tool-grant="${second}"]`).getByRole('button', { name: '撤销', exact: true }).click()
  await expect.poll(() => hostGrants().grants.some(g => g.name === second)).toBe(false)

  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await expect.poll(async () => await page.getByRole('dialog').count()).toBe(0)
  await page.getByRole('button', { name: '对话', exact: true }).click()
  expect(await page.getByRole('button', { name: '团队', exact: true }).count()).toBeGreaterThan(0)
  expect(consoleWatch).toEqual({ warnings: [], pageErrors: [] })
}

it('probes a managed MCP server only on explicit click and approves an unloaded special-name tool in Web Settings', async () => {
  const { page, consoleWatch } = await openTeamPage({ stayInOrdinaryMode: true })
  let probeCalls = 0
  const manager = scaffold!.ctx.get('mcpManager') as unknown as {
    list(): unknown[]
    probe(): Promise<unknown>
  }
  vi.spyOn(manager, 'list').mockReturnValue([{ name: 'local.demo', configured: true, status: { state: 'ready' } }])
  vi.spyOn(manager, 'probe').mockImplementation(async () => {
    probeCalls += 1
    return { ok: true, truncated: true, toolNames: ['admin.reset', 'issues.create', 'load_tools'] }
  })

  const { group } = await openGrants(page)
  const serverCard = group.locator('[data-extra-tool-mcp-server="local.demo"]')
  await serverCard.waitFor()
  expect(probeCalls).toBe(0)

  await serverCard.getByRole('button', { name: '探测工具', exact: true }).click()
  const resetRow = serverCard.locator('[data-extra-tool-mcp-tool="admin.reset"]')
  await resetRow.waitFor()
  expect(probeCalls).toBe(1)
  expect(await serverCard.textContent()).toContain('列表已截断')
  const filter = group.getByLabel('搜索工具名')
  await filter.fill('admin.reset')
  await expect.poll(() => serverCard.locator('[data-extra-tool-mcp-tool]').count()).toBe(1)
  expect(await resetRow.isVisible()).toBe(true)
  await filter.fill('')
  await expect.poll(() => serverCard.locator('[data-extra-tool-mcp-tool]').count()).toBe(2)
  expect(probeCalls).toBe(1)

  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-mcp-probe.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  await resetRow.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-mcp-probe-mobile.png') })
  await resetRow.getByRole('button', { name: '批准', exact: true }).click()
  await expect.poll(() => hostGrants().grants.some(g => g.serverName === 'local.demo' && g.rawName === 'admin.reset')).toBe(true)

  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  await page.getByRole('button', { name: '团队', exact: true }).click()
  await page.getByRole('button', { name: '添加 Agent' }).click()
  const create = page.getByRole('dialog', { name: '添加 Agent' })
  await create.getByLabel('名称').fill('subscriber')
  await create.getByLabel('说明').fill('MCP subscription test')
  await chooseMemberModel(page, create)
  await create.getByRole('button', { name: '创建 Agent' }).click()
  const row = page.locator('[class*="agentRow"]').filter({ hasText: 'subscriber' }).first()
  await row.hover()
  await row.getByRole('button', { name: 'subscriber 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑 Agent' }).click()
  const edit = page.getByRole('dialog', { name: '编辑 Agent' })
  await edit.getByRole('button', { name: '详情', exact: true }).click()
  const approved = hostGrants().grants.find(g => g.rawName === 'admin.reset')!
  const serviceId = approved.serviceId!
  await edit.locator(`[data-team-member-subscribe="${serviceId}"]`).click()
  const member = () => hostGrants().members.find(m => m.handle === 'subscriber')!
  expect(member().serviceSubscriptions ?? []).toHaveLength(0)
  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-subscription-draft.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await edit.locator(`[data-team-member-service="${serviceId}"]`).scrollIntoViewIfNeeded()
  expect(await edit.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0)
  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-subscription-mobile.png') })
  await page.setViewportSize({ width: 1440, height: 960 })
  await edit.getByRole('button', { name: '保存', exact: true }).click()
  await edit.waitFor({ state: 'hidden' })
  await expect.poll(() => member().subscribedGrantIds).toEqual([approved.grantId])

  const reloaded = await openGrants(page)
  const card = reloaded.group.locator('[data-extra-tool-mcp-server="local.demo"]')
  const createRow = card.locator('[data-extra-tool-mcp-tool="issues.create"]')
  const impact = createRow.locator('[data-extra-tool-subscriber-impact="issues.create"]')
  await impact.scrollIntoViewIfNeeded()
  expect(await impact.textContent()).toContain('1 位订阅者')
  expect(await impact.textContent()).toContain('subscriber')
  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-subscription-impact.png') })
  await createRow.getByRole('button', { name: '批准', exact: true }).click()
  await expect.poll(() => member().subscribedGrantIds?.length).toBe(2)
  await reloaded.group.locator(`[data-extra-tool-grant="${approved.name}"]`).getByRole('button', { name: '撤销', exact: true }).click()
  await expect.poll(() => member().subscribedGrantIds?.length).toBe(1)
  await card.locator('[data-extra-tool-reapproval-notice="admin.reset"]').waitFor()
  await card.locator('[data-extra-tool-mcp-tool="admin.reset"]').getByRole('button', { name: '批准', exact: true }).click()
  await expect.poll(() => member().pendingReapprovalGrantIds?.length).toBe(1)
  expect(member().subscribedGrantIds).toHaveLength(1)
  await card.locator(`[data-extra-tool-retire-service="${serviceId}"]`).click()
  expect(hostGrants().mcpServices?.find(s => s.serviceId === serviceId)?.active).toBe(true)
  const confirmRetirement = card.getByRole('group', { name: '确认停用' })
  expect(await confirmRetirement.textContent()).toContain('@subscriber')
  await page.screenshot({ path: join(EXTRA_TOOL_SHOTS, 'extra-tools-retire-preview.png') })
  await confirmRetirement.getByRole('button', { name: '确认停用' }).click()
  await expect.poll(() => hostGrants().mcpServices?.find(s => s.serviceId === serviceId)?.active).toBe(false)
  expect(member().subscribedGrantIds ?? []).toHaveLength(0)
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  expect(consoleWatch).toEqual({ warnings: [], pageErrors: [] })
}, 120_000)
