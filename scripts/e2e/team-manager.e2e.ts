import { afterEach, expect, it } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { ReplayEntry } from '@deepseek-ai/dsh-llm-replay'
import type { SessionId } from '@deepseek-ai/dsh-session'
import {
  MANAGER_SHOTS, acknowledgeReloadConnectionLoss, chooseMemberModel, closeScenario, focusRing, openSidebar, openTeamPage, scaffold, settleAnimations, settleLayout,
} from './__external-agent-team-support.ts'

let replayDir: string | undefined

afterEach(async () => {
  try { await closeScenario() } finally {
    if (replayDir !== undefined) await rm(replayDir, { recursive: true, force: true })
    replayDir = undefined
  }
})

type ChunksResponse = Extract<ReplayEntry, { kind: 'chunks' }>

function textResponse(text: string): ChunksResponse {
  return { kind: 'chunks', chunks: [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'usage', usage: { inputTokens: 10, outputTokens: text.length } },
    { type: 'finish', reason: { kind: 'stop' } },
  ] }
}

function questionResponse(): ChunksResponse {
  const id = ToolCallId('team-manager-question')
  const args = JSON.stringify({ questions: [{
    id: 'next-step', header: '下一步', question: '要先检查团队现状，还是直接修改配置？',
    options: [{ label: '只读检查', description: '先读取现状，不做修改。' }, { label: '直接修改' }],
  }] })
  return { kind: 'chunks', chunks: [
    { type: 'block-start', index: 0, blockType: 'tool-call' },
    { type: 'tool-call-delta', index: 0, id, name: 'ask_user_question', argumentsDelta: args },
    { type: 'block-end', index: 0, block: { type: 'tool-call', id, name: 'ask_user_question', arguments: args } },
    { type: 'usage', usage: { inputTokens: 10, outputTokens: 20 } },
    { type: 'finish', reason: { kind: 'tool-calls' } },
  ] }
}

/** Child replay derives its own positional script from recorded streams; the primary override cannot supply it. */
function managerReplayFixture(responses: readonly ChunksResponse[]): string {
  const rows: object[] = [{
    type: 'session', version: 4, id: 'manager', createdAt: 1, cwd: '/tmp/team-manager-replay',
    isSeeded: false, delegationDepth: 0, agentPreset: 'team-manager',
  }]
  for (const [index, response] of responses.entries()) {
    const turn = index + 1
    rows.push(
      { type: 'turn/start', data: { turn } },
      { type: 'step/start', data: { turn, step: 1 } },
      { type: 'assistant/attempt', data: { turn, step: 1,
        stream: response.chunks.map(chunk => ({ type: 'chunk', time: 0, chunk })) } },
      { type: 'step/end', data: { turn, step: 1 } },
      { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } },
    )
  }
  return rows.map(row => JSON.stringify(row)).join('\n') + '\n'
}

async function currentSessionId(page: import('playwright').Page): Promise<string | undefined> {
  return page.evaluate(() => (JSON.parse(localStorage.getItem('dsh.sessions.current') ?? '{}') as { sessionId?: string }).sessionId)
}

async function waitForSession(page: import('playwright').Page, sessionId: string): Promise<void> {
  await expect.poll(() => currentSessionId(page), { timeout: 20_000 }).toBe(sessionId)
  await page.locator(`[data-conversation-session="${sessionId}"]`).waitFor({ timeout: 20_000 })
}

it('drives the manager through shipped Conversation, replacement, reload, and ordinary Session restoration', async () => {
  const replay = await prepareManagerReplay()
  const manager = await openManagerAndReadShippedConversation(replay)
  const replacement = await replaceManagerAndCreateOrdinarySibling(replay, manager)
  const { currentHistoryRow } = await reloadAndInspectManagerHistory(replay, manager.firstManagerId, replacement)
  const { thirdManagerId } = await archiveAndReplaceManager(replay, currentHistoryRow, replacement.secondManagerId)
  await restoreOrdinarySessionOnMobile(replay, thirdManagerId)
}, 240_000)

async function prepareManagerReplay() {
  replayDir = await mkdtemp(join(tmpdir(), 'dsh-team-manager-'))
  const fixture = join(replayDir, 'session.jsonl')
  const override = join(replayDir, 'replay.override.json')
  const managerFixture = join(replayDir, 'session.1.v4.jsonl')
  const secondManagerFixture = join(replayDir, 'session.2.v4.jsonl')
  await writeFile(fixture, '{"type":"session","version":0,"id":"primary","createdAt":0}\n')
  await writeFile(override, JSON.stringify([
    textResponse('普通 DSH 会话已就绪。'),
    textResponse('普通 DSH 会话仍可继续。'),
  ]))
  await writeFile(managerFixture, managerReplayFixture([
    questionResponse(),
    textResponse('已收到选择：只读检查。'),
  ]))
  await writeFile(secondManagerFixture, managerReplayFixture([textResponse('第二代管理会话已就绪。')]))
  const { page, consoleWatch } = await openTeamPage({
    stayInOrdinaryMode: true,
    replay: { fixture, override, childFixtures: [managerFixture, secondManagerFixture] },
  })
  const presetPicker = page.locator('button[title="选择新任务使用的 Agent 预设"]')
  const presetLabel = page.locator('[data-slot="conversation.session.header.actions"] span[title]:has(svg[data-icon="dsw-icon-agent-preset-outline-regular"])')
  const permissionControl = page.getByRole('button', { name: /^访问模式，当前：/ })

  // A staged ordinary preset must survive the manager detour. The manager has no preset picker of its own.
  await page.getByRole('button', { name: '标准模式', exact: true }).click()
  await page.getByRole('menuitem', { name: /^极简模式/ }).click()
  await page.getByRole('button', { name: '极简模式', exact: true }).waitFor()
  const ordinaryId = await currentSessionId(page)
  expect(ordinaryId).toBeDefined()
  const initialOrdinaryComposer = page.locator('[data-composer-input][contenteditable="true"]')
  await initialOrdinaryComposer.fill('先保留一条普通对话')
  await initialOrdinaryComposer.press('Enter')
  await page.getByText('普通 DSH 会话已就绪。', { exact: true }).waitFor({ timeout: 30_000 })
  return { page, presetPicker, presetLabel, permissionControl, ordinaryId, consoleWatch }
}

type ManagerReplay = Awaited<ReturnType<typeof prepareManagerReplay>>

async function openManagerAndReadShippedConversation({ page, presetPicker, presetLabel, permissionControl }: ManagerReplay) {
  await page.getByRole('button', { name: '团队', exact: true }).click()
  const managerEntry = page.locator('button[data-team-action="manager"]')
  await managerEntry.focus()
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await currentSessionId(page))?.startsWith('agent-team-manager-') ?? false, { timeout: 30_000 }).toBe(true)
  const firstManagerId = (await currentSessionId(page))!
  await waitForSession(page, firstManagerId)
  expect(await page.locator('[data-team-manager-gate]').count()).toBe(0)
  expect(await presetPicker.count()).toBe(0)
  await expect.poll(() => presetLabel.count()).toBe(0)
  await expect.poll(() => permissionControl.count()).toBe(0)
  expect(await page.evaluate(() => {
    const navigation = JSON.parse(localStorage.getItem('dsh.agent-team.navigation') ?? '{}') as Record<string, unknown>
    return navigation.manager === true && !('managerSessionId' in navigation) && !('returnToSessionId' in navigation)
  })).toBe(true)
  const firstAgent = scaffold!.ctx.agents.get(firstManagerId as SessionId)
  expect(firstAgent).toBeDefined()
  expect(firstAgent!.session.header.agentPreset).toBe('team-manager')
  expect(scaffold!.ctx.tools.getAll(firstAgent! as never).some(tool => tool.name === 'ask_user_question')).toBe(true)
  // The manager holds the nine manager Team tools and none of the Member
  // family. The preset's `only` list is the only narrowing that reaches the
  // model, because the visible list is read from the registering scope's
  // schemas — so an exact set here is what proves a Member tool never leaks
  // into the manager composition. The set is named, not filtered by prefix:
  // the seven write tools carry no `team_` prefix, so a prefix filter would
  // quietly drop them and pass on the two reads alone.
  const managerToolNames = scaffold!.ctx.tools.getAll(firstAgent! as never).map(tool => tool.name)
  expect(managerToolNames).toEqual(expect.arrayContaining(['team_overview', 'team_models', 'member_create', 'project_create', 'project_owner', 'project_update', 'member_update', 'member_state', 'member_workspace']))
  expect(managerToolNames.filter(name => ['team_inbox', 'team_attention', 'team_thread', 'team_message', 'team_dm',
    'team_task', 'team_view', 'team_subscription', 'team_reminder', 'team_worker', 'team_switch_workspace', 'working_directory'].includes(name))).toEqual([])
  const directSelectError = await scaffold!.ctx.agentPresets.select(firstAgent!, 'minimal').then(() => undefined, (error: unknown) => error)
  expect(directSelectError).toBeInstanceOf(Error)
  expect(String(directSelectError)).toContain('scope key is already bound')
  expect(firstAgent!.session.header.agentPreset).toBe('team-manager')
  expect(firstAgent!.status).toBe('idle')
  expect(firstAgent!.session.ownEvents().map(event => event.type)).toEqual(['sandbox/mode', 'approval/policy', 'session/title'])
  expect(scaffold!.ctx.agentPresets.composedPreset(firstAgent!.ctx)).toBeUndefined()

  const managerComposer = page.locator('[data-composer-input][contenteditable="true"]')
  await managerComposer.fill('请先问我一个问题')
  await managerComposer.press('Enter')
  const question = page.locator('[data-question-key]')
  await question.waitFor({ timeout: 20_000 })
  const choice = question.getByRole('radio', { name: /只读检查/ })
  await choice.focus()
  await page.keyboard.press('Space')
  await expect.poll(async () => choice.isChecked()).toBe(true)
  await page.mouse.move(1400, 900)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-question-desktop.png'), fullPage: true, animations: 'disabled' })
  const submit = question.getByRole('button', { name: '提交', exact: true })
  await submit.focus()
  await page.keyboard.press('Enter')
  await page.getByText('已收到选择：只读检查。', { exact: true }).waitFor({ timeout: 30_000 })
  expect(JSON.stringify(firstAgent!.session.ownEvents().filter(event => event.type === 'tool/result'))).toContain('只读检查')
  return { firstManagerId, managerEntry }
}

async function replaceManagerAndCreateOrdinarySibling(
  { page, ordinaryId }: ManagerReplay,
  { firstManagerId, managerEntry }: Awaited<ReturnType<typeof openManagerAndReadShippedConversation>>,
) {
  await page.getByRole('button', { name: '新开对话', exact: true }).click()
  await expect.poll(async () => {
    const id = await currentSessionId(page)
    return id !== undefined && id !== firstManagerId && id.startsWith('agent-team-manager-')
  }, { timeout: 30_000 }).toBe(true)
  const secondManagerId = (await currentSessionId(page))!
  await waitForSession(page, secondManagerId)
  // The ordinary creation path must not reuse a blank manager bound to its isolated preset registry.
  await page.locator('button[data-team-action="leave"]').click()
  await waitForSession(page, ordinaryId!)
  await page.locator('button[class*="newSession"][aria-label="新建会话"]').click()
  await expect.poll(async () => {
    const id = await currentSessionId(page)
    return id !== undefined && id !== ordinaryId && !id.startsWith('agent-team-manager-')
  }, { timeout: 10_000 }).toBe(true)
  await expect.poll(() => page.locator('[role="alert"]').count()).toBe(0)
  const newestOrdinaryId = (await currentSessionId(page))!
  await page.locator(`[data-row-key="session:${ordinaryId}"]`).click()
  await waitForSession(page, ordinaryId!)
  await page.getByRole('button', { name: '团队', exact: true }).click()
  await managerEntry.click()
  await waitForSession(page, secondManagerId)
  const secondManagerComposer = page.locator('[data-composer-input][contenteditable="true"]')
  await secondManagerComposer.waitFor()
  await secondManagerComposer.fill('准备第二代管理历史')
  await secondManagerComposer.press('Enter')
  await page.getByText('第二代管理会话已就绪。', { exact: true }).waitFor({ timeout: 30_000 })
  expect(scaffold!.ctx.workspaceRegistry.archivedSessionIds).toContain(firstManagerId)
  expect(await scaffold!.ctx.agentTeam.openManagerSession({})).toMatchObject({ status: 'ready', sessionId: secondManagerId })
  return { secondManagerId, newestOrdinaryId }
}

async function reloadAndInspectManagerHistory(
  { page, consoleWatch, presetPicker, ordinaryId, presetLabel, permissionControl }: ManagerReplay,
  firstManagerId: string,
  { secondManagerId, newestOrdinaryId }: Awaited<ReturnType<typeof replaceManagerAndCreateOrdinarySibling>>,
) {
  const warningStart = consoleWatch.warnings.length
  await page.reload()
  await settleLayout(page)
  acknowledgeReloadConnectionLoss(consoleWatch, warningStart)
  await waitForSession(page, secondManagerId)
  await page.locator('[data-composer-input][contenteditable="true"]').waitFor({ timeout: 20_000 })
  expect(await presetPicker.count()).toBe(0)

  // A reload forgets the return target and captures the newest ordinary sibling.
  await page.locator('button[data-team-action="leave"]').click()
  await waitForSession(page, newestOrdinaryId)
  await page.locator(`[data-row-key="session:${ordinaryId}"]`).click()
  await waitForSession(page, ordinaryId!)
  const ordinaryComposer = page.locator('[data-composer-input][contenteditable="true"]')
  await ordinaryComposer.fill('继续普通对话')
  await ordinaryComposer.press('Enter')
  await page.getByText('普通 DSH 会话仍可继续。', { exact: true }).waitFor({ timeout: 30_000 })
  expect(scaffold!.ctx.agentPresets.composedPreset(scaffold!.ctx.agents.get(ordinaryId as SessionId)!.ctx)).toBe('minimal')
  await page.locator('[data-content-phase="active"]').waitFor()
  await expect.poll(() => presetLabel.count()).toBe(1)
  await expect.poll(() => permissionControl.count()).toBe(1)
  await expect.poll(() => page.getByRole('button', { name: '新开对话', exact: true }).count()).toBe(0)
  await page.locator('button[class*="newSession"][aria-label="新建会话"]').click()
  await expect.poll(async () => {
    const id = await currentSessionId(page)
    return id !== undefined && id !== ordinaryId && !id.startsWith('agent-team-manager-')
  }, { timeout: 10_000 }).toBe(true)
  await expect.poll(() => page.locator('[role="alert"]').count()).toBe(0)
  await page.locator(`[data-row-key="session:${ordinaryId}"]`).click()
  await waitForSession(page, ordinaryId!)
  // Replacement moves the old manager out of the active list without deleting
  // its history; the current manager remains an ordinary Workspace Session.
  expect(await page.locator('[role="treeitem"]').filter({ hasText: '团队管理' }).count()).toBeGreaterThan(0)
  const retiredHistoryRow = page.locator(`[data-row-key="session:${firstManagerId}"]`)
  const currentHistoryRow = page.locator(`[data-row-key="session:${secondManagerId}"]`)
  await expect.poll(() => retiredHistoryRow.count()).toBe(0)
  await expect.poll(() => currentHistoryRow.count()).toBe(1)
  await page.getByRole('button', { name: '视图选项', exact: true }).click()
  await page.getByRole('menuitem', { name: '仅显示已归档', exact: true }).click()
  await retiredHistoryRow.waitFor()
  await expect.poll(() => currentHistoryRow.count()).toBe(0)
  await retiredHistoryRow.hover()
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-history-desktop.png'), fullPage: true, animations: 'disabled' })
  await page.getByRole('button', { name: '视图选项', exact: true }).click()
  await page.getByRole('menuitem', { name: '隐藏已归档', exact: true }).click()
  await expect.poll(() => retiredHistoryRow.count()).toBe(0)
  await expect.poll(() => currentHistoryRow.count()).toBe(1)

  // Archiving the current manager through the same ordinary-list action is replacement-eligible.
  return { currentHistoryRow }
}

async function archiveAndReplaceManager(
  { page, ordinaryId, presetPicker }: ManagerReplay,
  currentHistoryRow: Awaited<ReturnType<typeof reloadAndInspectManagerHistory>>['currentHistoryRow'],
  secondManagerId: string,
) {
  await currentHistoryRow.click()
  await waitForSession(page, secondManagerId)
  await currentHistoryRow.hover()
  await currentHistoryRow.getByRole('button', { name: /^会话“.*”的操作$/ }).click()
  await page.getByRole('menuitem', { name: '归档会话', exact: true }).click()
  await expect.poll(() => scaffold!.ctx.workspaceRegistry.archivedSessionIds.includes(secondManagerId as SessionId)).toBe(true)
  await page.locator(`[data-row-key="session:${ordinaryId}"]`).click()
  await waitForSession(page, ordinaryId!)
  await page.getByRole('button', { name: '团队', exact: true }).click()
  await page.getByRole('button', { name: '收起侧边栏' }).click()
  await page.locator('[data-sidebar-collapsed="true"]').waitFor()
  await settleLayout(page)
  const railManager = page.locator('nav[class*="railWorkspace"] button[data-team-action="manager"]')
  await railManager.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  const ring = await focusRing(page, 'nav[class*="railWorkspace"] button[aria-label="团队管理"]:focus')
  expect(ring?.focusVisible).toBe(true)
  expect(ring?.outlineStyle).not.toBe('none')
  await page.keyboard.press('Enter')
  await expect.poll(async () => {
    const id = await currentSessionId(page)
    return id !== undefined && id !== secondManagerId && id.startsWith('agent-team-manager-')
  }, { timeout: 30_000 }).toBe(true)
  const thirdManagerId = (await currentSessionId(page))!
  await waitForSession(page, thirdManagerId)
  await expect.poll(async () => presetPicker.count()).toBe(0)
  await expect.poll(async () => railManager.getAttribute('aria-current')).toBe('page')
  await settleAnimations(page)
  expect(await currentSessionId(page)).toBe(thirdManagerId)
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('dsh.agent-team.navigation') ?? '{}') as { manager?: boolean }).manager)).toBe(true)
  expect(await presetPicker.count()).toBe(0)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-collapsed-rail.png'), fullPage: true })

  // The narrow drawer keeps the same destination and the shipped composer stays inside the viewport.
  return { thirdManagerId }
}

async function restoreOrdinarySessionOnMobile(
  { page, presetPicker, ordinaryId, consoleWatch }: ManagerReplay,
  thirdManagerId: string,
) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-sidebar-collapsed="true"]').waitFor()
  await settleLayout(page)
  expect(await presetPicker.count()).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-mobile.png'), fullPage: true })
  await openSidebar(page)
  await page.locator('button[data-team-action="leave"]').click()
  await waitForSession(page, ordinaryId!)
  if (await page.locator('[data-sidebar-collapsed="true"]').count() > 0) await openSidebar(page)
  await page.getByRole('button', { name: '团队', exact: true }).click()
  const narrowManagerEntry = page.locator('button[data-team-action="manager"]')
  await settleAnimations(page)
  if (!await narrowManagerEntry.isVisible()) await openSidebar(page)
  await narrowManagerEntry.waitFor({ state: 'visible' })
  await settleAnimations(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-narrow-drawer.png'), fullPage: true })
  await narrowManagerEntry.click()
  await waitForSession(page, thirdManagerId)
  await openSidebar(page)
  await page.locator('button[data-team-action="leave"]').click()
  await waitForSession(page, ordinaryId!)
  await page.getByText('普通 DSH 会话仍可继续。', { exact: true }).waitFor()
  expect(consoleWatch).toEqual({ warnings: [], pageErrors: [] })
}

it('keeps failures retryable and ignores a manager resolution that arrives after the reader leaves', async () => {
  const { page, team, original, consoleWatch } = await renderRetryableManagerFailure()
  await retryManagerResolution(page, team, original)
  await ignoreLateManagerReplacement(page, team, original, consoleWatch)
}, 120_000)

async function renderRetryableManagerFailure() {
  replayDir = await mkdtemp(join(tmpdir(), 'dsh-team-manager-'))
  const fixture = join(replayDir, 'session.jsonl')
  const override = join(replayDir, 'replay.override.json')
  await writeFile(fixture, '{"type":"session","version":0,"id":"primary","createdAt":0}\n')
  await writeFile(override, JSON.stringify([textResponse('管理会话已就绪。')]))
  const { page, consoleWatch } = await openTeamPage({ replay: { fixture, override } })
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  await openSidebar(page)
  const team = scaffold!.ctx.agentTeam
  const original = team.openManagerSession
  team.openManagerSession = async () => ({
    status: 'unavailable',
    // One unbroken token: a Host diagnostic can be a class or a path, and the band has to wrap it
    // rather than let it push the retry control off the surface.
    diagnostic: { class: 'session-refused', detail: 'managerbrowserdiagnostic'.repeat(6), occurredAt: new Date().toISOString() },
  })
  await page.locator('button[data-team-action="manager"]').click()
  await page.getByRole('alert').filter({ hasText: 'managerbrowserdiagnostic' }).waitFor()
  // The gate's failure is the surface failure the rest of this Client already draws:
  // one line, message first, retry at the row's end. A second anatomy would stack the
  // control under the message, which is exactly what these two measurements catch.
  const band = page.locator('[data-team-manager-gate] [role="alert"]')
  const bandText = band.locator('span').first()
  const bandStyle = await bandText.evaluate(element => {
    const style = getComputedStyle(element)
    return { size: style.fontSize, leading: style.lineHeight }
  })
  expect(bandStyle).toEqual({ size: '12px', leading: '18px' })
  const [bandTextBox, bandRetryBox] = await Promise.all([
    bandText.boundingBox(),
    band.getByRole('button', { name: '重试', exact: true }).boundingBox(),
  ])
  expect(bandRetryBox!.y).toBeLessThan(bandTextBox!.y + bandTextBox!.height)
  expect(bandRetryBox!.x).toBeGreaterThan(bandTextBox!.x + bandTextBox!.width)
  // The unbroken diagnostic wraps inside the band: the surface scrolls neither sideways at 390
  // nor inside the band itself, which is what the message's own wrap rule buys.
  const bandOverflow = await band.evaluate(element => ({ scroll: element.scrollWidth, client: element.clientWidth }))
  expect(bandOverflow.scroll).toBeLessThanOrEqual(bandOverflow.client)
  const pageOverflow = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
  expect(pageOverflow.scroll).toBeLessThanOrEqual(pageOverflow.client)
  expect(await page.locator('[data-composer-input]').count()).toBe(0)
  await settleLayout(page)
  return { page, team, original, consoleWatch }
}

async function retryManagerResolution(
  page: Awaited<ReturnType<typeof renderRetryableManagerFailure>>['page'],
  team: Awaited<ReturnType<typeof renderRetryableManagerFailure>>['team'],
  original: Awaited<ReturnType<typeof renderRetryableManagerFailure>>['original'],
) {
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-open-failure.png'), fullPage: true })

  team.openManagerSession = original
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect.poll(async () => (await currentSessionId(page))?.startsWith('agent-team-manager-') ?? false, { timeout: 30_000 }).toBe(true)
  const readyManagerId = (await currentSessionId(page))!
  await waitForSession(page, readyManagerId)
  await expect.poll(() => page.locator('[data-composer-input][contenteditable="true"]')
    .evaluate(element => element === element.ownerDocument.activeElement)).toBe(true)

  const readyManagerComposer = page.locator('[data-composer-input][contenteditable="true"]')
  await readyManagerComposer.fill('请准备一条管理对话')
  await readyManagerComposer.press('Enter')
  await page.getByText('管理会话已就绪。', { exact: true }).waitFor({ timeout: 30_000 })
  await page.locator('[data-content-phase="active"]').waitFor({ timeout: 10_000 })
  await page.getByRole('button', { name: '新开对话', exact: true }).waitFor({ timeout: 10_000 })
}

async function ignoreLateManagerReplacement(
  page: Awaited<ReturnType<typeof renderRetryableManagerFailure>>['page'],
  team: Awaited<ReturnType<typeof renderRetryableManagerFailure>>['team'],
  original: Awaited<ReturnType<typeof renderRetryableManagerFailure>>['original'],
  consoleWatch: Awaited<ReturnType<typeof renderRetryableManagerFailure>>['consoleWatch'],
) {
  const originalReplacement = team.newManagerSession
  team.newManagerSession = async () => ({
    status: 'unavailable',
    diagnostic: { class: 'runtime', detail: 'new manager browser failure', occurredAt: new Date().toISOString() },
  })
  await page.getByRole('button', { name: '新开对话', exact: true }).click()
  const failureToast = page.getByRole('alert').filter({ hasText: 'new manager browser failure' })
  await failureToast.waitFor()
  await expect.poll(() => failureToast.evaluate(element => getComputedStyle(element).opacity)).toBe('1')
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-new-failure-mobile.png'), fullPage: true })
  await expect.poll(() => page.getByRole('button', { name: '新开对话', exact: true }).isDisabled()).toBe(false)
  await expect.poll(() => failureToast.count(), { timeout: 9000 }).toBe(0)
  team.newManagerSession = originalReplacement
  await openSidebar(page)
  await page.getByRole('button', { name: /^收件箱/ }).click()
  await page.locator('[data-team-inbox]').waitFor()

  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let finished = false
  team.openManagerSession = async request => {
    await gate
    try { return await original.call(team, request) } finally { finished = true }
  }
  await openSidebar(page)
  await page.locator('button[data-team-action="manager"]').click()
  await page.getByRole('status').filter({ hasText: '正在打开团队管理' }).waitFor()
  await openSidebar(page)
  await page.getByRole('button', { name: /^收件箱/ }).click()
  release()
  await expect.poll(() => finished, { timeout: 30_000 }).toBe(true)
  await page.locator('[data-team-inbox]').waitFor()
  expect((await currentSessionId(page))?.startsWith('agent-team-manager-') ?? false).toBe(false)
  expect(await page.locator('[data-team-manager-gate]').count()).toBe(0)
  team.openManagerSession = original
  expect(consoleWatch).toEqual({ warnings: [], pageErrors: [] })
}

it('projects manager-written Member and Project owner into the Sidebar and Project dialog', async () => {
  const { page, responsibility, consoleWatch } = await persistManagerWrittenMemberAndOwner()
  await inspectProjectedMemberAndOwner(page, responsibility, consoleWatch)
}, 120_000)

async function persistManagerWrittenMemberAndOwner() {
  const { page, consoleWatch } = await openTeamPage()
  await page.locator('button[data-team-action="manager"]').click()
  await expect.poll(async () => (await currentSessionId(page))?.startsWith('agent-team-manager-') ?? false, { timeout: 30_000 }).toBe(true)
  const managerId = (await currentSessionId(page))!
  await page.locator(`[data-conversation-session="${managerId}"]`).waitFor({ timeout: 20_000 })
  const manager = scaffold!.ctx.agents.get(managerId as SessionId)
  expect(manager).toBeDefined()

  const workspaceId = scaffold!.ctx.workspaceRegistry.list()[0]!.id
  const route = { provider: 'deepseek-official', model: 'deepseek-v4-flash' }
  const call = async (name: string, callId: string, args: Record<string, unknown>) => {
    const batch = await scaffold!.ctx.tools.execute({
      calls: [{ type: 'tool-call', id: ToolCallId(callId), name, arguments: JSON.stringify(args) }],
      agent: manager, signal: new AbortController().signal,
    })
    expect(batch.results).toHaveLength(1)
    expect(batch.results[0]!.result.isError).toBe(false)
    return batch.results[0]!.result.value as Record<string, unknown>
  }

  const memberValue = await call('member_create', 'manager-write-member', {
    workspaceId, handle: 'Iris', description: '长期负责评审与验收', model: route, requestId: 'manager-write-member-1',
  }) as { memberRef: string }
  const projectValue = await call('project_create', 'manager-write-project', {
    workspaceId, name: 'Parser v2', description: '把解析收敛到一个权威实现', memberIds: [memberValue.memberRef],
    requestId: 'manager-write-project-1',
  }) as { projectRef: string }
  const responsibility = '对解析器的交付节奏与评审结论负责'
  await call('project_owner', 'manager-write-owner', {
    action: 'add', workspaceId, projectRef: projectValue.projectRef, memberRef: memberValue.memberRef,
    responsibility, requestId: 'manager-write-owner-1',
  })
  return { page, responsibility, consoleWatch }
}

async function inspectProjectedMemberAndOwner(
  page: Awaited<ReturnType<typeof persistManagerWrittenMemberAndOwner>>['page'],
  responsibility: Awaited<ReturnType<typeof persistManagerWrittenMemberAndOwner>>['responsibility'],
  consoleWatch: Awaited<ReturnType<typeof persistManagerWrittenMemberAndOwner>>['consoleWatch'],
) {
  await page.getByText('Iris', { exact: true }).first().waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: '# Parser v2', exact: true }).hover()
  await page.getByRole('button', { name: 'Parser v2 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑项目', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '编辑项目' })
  await editor.waitFor()
  const owners = editor.getByRole('group', { name: '负责人' })
  await owners.getByRole('button', { name: '移除负责人 @Iris' }).waitFor({ timeout: 20_000 })
  await owners.getByText(responsibility).waitFor()
  await editor.getByRole('button', { name: '关闭', exact: true }).click()
  await settleAnimations(page)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-writes-desktop.png'), fullPage: true, animations: 'disabled' })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-sidebar-collapsed="true"]').waitFor()
  await openSidebar(page)
  await page.getByRole('button', { name: '# Parser v2', exact: true }).hover()
  await page.getByRole('button', { name: 'Parser v2 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑项目', exact: true }).click()
  const narrowEditor = page.getByRole('dialog', { name: '编辑项目' })
  await narrowEditor.waitFor()
  await narrowEditor.getByRole('group', { name: '负责人' }).getByText(responsibility).waitFor()
  await settleAnimations(page)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-writes-mobile.png'), fullPage: true, animations: 'disabled' })
  await narrowEditor.getByRole('button', { name: '关闭', exact: true }).click()
  expect(consoleWatch).toEqual({ warnings: [], pageErrors: [] })
}

it('isolates manager sessions per Workspace and disambiguates cross-Workspace Agent import and copy', async () => {
  const ctx = await prepareMultiWorkspaceScenario()
  const { devManagerId, videoManagerId } = await verifyPerWorkspaceManagersAndHeroSwitch(ctx)
  await verifyCrossWorkspaceImportCopyAndEditor(ctx, devManagerId, videoManagerId)
}, 240_000)

async function prepareMultiWorkspaceScenario() {
  replayDir = await mkdtemp(join(tmpdir(), 'dsh-team-manager-multi-'))
  const videoCwd = join(replayDir, 'video-studio')
  await mkdir(videoCwd, { recursive: true })
  const fixture = join(replayDir, 'session.jsonl')
  const override = join(replayDir, 'replay.override.json')
  const videoManagerFixture = join(replayDir, 'session.1.v4.jsonl')
  await writeFile(fixture, '{"type":"session","version":0,"id":"primary","createdAt":0}\n')
  await writeFile(override, JSON.stringify([textResponse('这是开发工作区的独立管理会话。')]))
  await writeFile(videoManagerFixture, managerReplayFixture([textResponse('这是视频工作区的独立管理会话。')]))
  const { page, consoleWatch } = await openTeamPage({
    replay: { fixture, override, childFixtures: [videoManagerFixture] },
  })
  const devWorkspace = scaffold!.ctx.workspaceRegistry.list()[0]!
  const videoWorkspace = await scaffold!.ctx.workspaceRegistry.create(videoCwd, 'video-studio')
  await page.locator('[data-team-workspace-trigger]').waitFor()
  return { page, consoleWatch, devWorkspace, videoWorkspace }
}

type MultiWorkspaceContext = Awaited<ReturnType<typeof prepareMultiWorkspaceScenario>>

async function verifyPerWorkspaceManagersAndHeroSwitch({ page, devWorkspace, videoWorkspace }: MultiWorkspaceContext) {
  // Open Team manager in the first Workspace (team-workspace).
  const managerEntry = page.locator('button[data-team-action="manager"]')
  await managerEntry.click()
  await expect.poll(async () => (await currentSessionId(page))?.startsWith('agent-team-manager-') ?? false, { timeout: 30_000 }).toBe(true)
  const devManagerId = (await currentSessionId(page))!
  await waitForSession(page, devManagerId)
  const devMainDir = scaffold!.ctx.workspaceRegistry.environments.mainDirectory(devWorkspace.defaultEnvironmentId)
  expect(scaffold!.ctx.agents.get(devManagerId as SessionId)?.session.header.cwd).toBe(devMainDir)
  await expect.poll(() => managerEntry.getAttribute('aria-current')).toBe('page')

  // While blank, the Hero WorkspaceChip switches directly to the other Workspace's manager Session
  // rather than dropping into an ordinary blank Session.
  const heroWorkspaceChip = page.locator('[data-conversation-content] button[aria-label="选择工作区"]')
  await heroWorkspaceChip.waitFor()
  await heroWorkspaceChip.click()
  await page.locator('[role="menu"]').last().getByRole('menuitem', { name: 'video-studio', exact: true }).click()
  await expect.poll(async () => {
    const id = await currentSessionId(page)
    return id !== undefined && id !== devManagerId && id.startsWith('agent-team-manager-')
  }, { timeout: 30_000 }).toBe(true)
  const videoManagerId = (await currentSessionId(page))!
  await waitForSession(page, videoManagerId)
  const videoMainDir = scaffold!.ctx.workspaceRegistry.environments.mainDirectory(videoWorkspace.defaultEnvironmentId)
  expect(scaffold!.ctx.agents.get(videoManagerId as SessionId)?.session.header.cwd).toBe(videoMainDir)
  await expect.poll(() => managerEntry.getAttribute('aria-current')).toBe('page')
  await expect.poll(() => page.locator('[data-team-workspace-trigger]').textContent()).toContain('video-studio')

  // Switch back to team-workspace via the Hero chip and verify the same manager Session is resumed.
  await heroWorkspaceChip.click()
  await page.locator('[role="menu"]').last().getByRole('menuitem', { name: 'team-workspace', exact: true }).click()
  await waitForSession(page, devManagerId)

  // Send a Dev-specific turn and capture the desktop screenshot.
  const composer = page.locator('[data-composer-input][contenteditable="true"]')
  await composer.fill('整理开发工作区的模块边界')
  await composer.press('Enter')
  await page.getByText('这是开发工作区的独立管理会话。', { exact: true }).waitFor({ timeout: 30_000 })
  await settleAnimations(page)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-workspace-dev-desktop.png'), fullPage: true, animations: 'disabled' })

  // Switch Workspace via the sidebar selector while in Team manager: stays in manager and opens video-studio's Session.
  await page.locator('[data-team-workspace-trigger]').click()
  await page.locator('[role="menu"]').last().getByRole('menuitem', { name: 'video-studio', exact: true }).click()
  await waitForSession(page, videoManagerId)
  expect(await page.getByText('这是开发工作区的独立管理会话。', { exact: true }).count()).toBe(0)
  await expect.poll(() => managerEntry.getAttribute('aria-current')).toBe('page')

  await composer.fill('规划本期视频脚本与剪辑排期')
  await composer.press('Enter')
  await page.getByText('这是视频工作区的独立管理会话。', { exact: true }).waitFor({ timeout: 30_000 })
  await settleAnimations(page)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-workspace-video-desktop.png'), fullPage: true, animations: 'disabled' })

  // Replacing the video-studio manager archives only video-studio's old manager; team-workspace's manager stays intact.
  await page.getByRole('button', { name: '新开对话', exact: true }).click()
  await expect.poll(async () => {
    const id = await currentSessionId(page)
    return id !== undefined && id !== videoManagerId && id !== devManagerId && id.startsWith('agent-team-manager-')
  }, { timeout: 30_000 }).toBe(true)
  const secondVideoManagerId = (await currentSessionId(page))!
  await waitForSession(page, secondVideoManagerId)
  expect(scaffold!.ctx.workspaceRegistry.archivedSessionIds).toContain(videoManagerId)
  expect(scaffold!.ctx.workspaceRegistry.archivedSessionIds).not.toContain(devManagerId)

  // Return to team-workspace and confirm its conversation is still right there.
  await page.locator('[data-team-workspace-trigger]').click()
  await page.locator('[role="menu"]').last().getByRole('menuitem', { name: 'team-workspace', exact: true }).click()
  await waitForSession(page, devManagerId)
  await page.getByText('这是开发工作区的独立管理会话。', { exact: true }).waitFor({ timeout: 10_000 })
  return { devManagerId, videoManagerId: secondVideoManagerId }
}

async function verifyCrossWorkspaceImportCopyAndEditor(
  { page, consoleWatch, devWorkspace, videoWorkspace }: MultiWorkspaceContext,
  devManagerId: string,
  videoManagerId: string,
) {
  const devManager = scaffold!.ctx.agents.get(devManagerId as SessionId)!
  const callManagerTool = async (name: string, callId: string, args: Record<string, unknown>) => {
    const batch = await scaffold!.ctx.tools.execute({
      calls: [{ type: 'tool-call', id: ToolCallId(callId), name, arguments: JSON.stringify(args) }],
      agent: devManager, signal: new AbortController().signal,
    })
    expect(batch.results).toHaveLength(1)
    expect(batch.results[0]!.result.isError).toBe(false)
    return batch.results[0]!.result.value as Record<string, unknown>
  }
  const modelsResult = await callManagerTool('team_models', 'multi-models', {}) as {
    default: { provider: string; model: string }
  }
  const route = { provider: modelsResult.default.provider, model: modelsResult.default.model }

  // Seed two Members in team-workspace (one with scoped tool capabilities) and a colliding @Coder in video-studio.
  await scaffold!.ctx.agentTeam.addMember({
    requestId: 'multi-dev-coder' as never, workspaceId: devWorkspace.id,
    handle: 'Coder', description: '负责核心代码实现与单元测试', model: route,
    presetId: 'team-member', capabilities: { tools: { allow: ['read', 'grep'] } },
  })
  await scaffold!.ctx.agentTeam.addMember({
    requestId: 'multi-dev-reviewer' as never, workspaceId: devWorkspace.id,
    handle: 'Reviewer', description: '负责代码审查与质量把关', model: route,
    presetId: 'team-member',
  })
  await scaffold!.ctx.agentTeam.addMember({
    requestId: 'multi-video-coder' as never, workspaceId: videoWorkspace.id,
    handle: 'Coder', description: '负责视频转码与字幕脚本', model: route,
    presetId: 'team-member',
  })

  // Switch sidebar to video-studio and open「添加 Agent」→「引入已有 Agent」.
  await page.locator('[data-team-workspace-trigger]').click()
  await page.locator('[role="menu"]').last().getByRole('menuitem', { name: 'video-studio', exact: true }).click()
  await expect.poll(() => page.locator('[data-team-workspace-trigger]').textContent()).toContain('video-studio')
  await page.locator('[data-agent-row]').filter({ hasText: '负责视频转码与字幕脚本' }).waitFor({ timeout: 20_000 })

  await page.getByRole('button', { name: '添加 Agent' }).click()
  const addDialog = page.getByRole('dialog', { name: '添加 Agent' })
  await addDialog.waitFor()
  await addDialog.getByRole('tab', { name: '引入已有 Agent' }).click()

  const coderRow = addDialog.locator('[data-team-member-row]').filter({ hasText: '负责核心代码实现与单元测试' })
  const reviewerRow = addDialog.locator('[data-team-member-row]').filter({ hasText: '负责代码审查与质量把关' })
  await coderRow.waitFor({ timeout: 20_000 })
  await reviewerRow.waitFor({ timeout: 20_000 })

  // Verify origin provenance, upfront handle-collision guard, and dual actions.
  await coderRow.getByText('来自：team-workspace（在此创建）', { exact: true }).waitFor()
  await coderRow.getByText('当前工作区已有同名 @Coder，无法直接引入；可复制配置并改名新建。', { exact: true }).waitFor()
  expect(await coderRow.getByRole('button', { name: '引入', exact: true }).isDisabled()).toBe(true)
  const copyCoderButton = coderRow.getByRole('button', { name: '复制 @Coder 的配置以创建新 Agent', exact: true })
  expect(await copyCoderButton.isDisabled()).toBe(false)
  await reviewerRow.getByText('来自：team-workspace（在此创建）', { exact: true }).waitFor()
  expect(await reviewerRow.getByRole('button', { name: '引入', exact: true }).isDisabled()).toBe(false)

  await settleAnimations(page)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'agent-import-provenance-desktop.png'), fullPage: true, animations: 'disabled' })

  // Capture mobile layout of the import dialog and verify zero horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'agent-import-provenance-mobile.png'), fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)

  // Click「复制配置」on colliding @Coder → prefills into「创建新 Agent」with blank handle and capabilities banner.
  await copyCoderButton.click()
  await expect.poll(() => addDialog.getByRole('tab', { name: '创建新 Agent' }).getAttribute('aria-selected')).toBe('true')
  await addDialog.getByText('已从 @Coder（team-workspace）复制配置。当前工作区已有同名成员，请填写新名称以创建独立 Agent。', { exact: true }).waitFor()
  await addDialog.getByText('已带入原成员的工具/技能范围限制。', { exact: true }).waitFor()
  expect(await addDialog.getByLabel('名称').inputValue()).toBe('')
  expect(await addDialog.getByLabel('说明').inputValue()).toBe('负责核心代码实现与单元测试')

  await settleAnimations(page)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'agent-copy-setup-desktop.png'), fullPage: true, animations: 'disabled' })

  await addDialog.getByLabel('名称').fill('VideoCoder')
  await addDialog.getByRole('button', { name: '创建 Agent', exact: true }).click()
  await page.getByText('VideoCoder', { exact: true }).first().waitFor({ timeout: 20_000 })

  // Verify VideoCoder is a brand-new independent Member (distinct memberId & sessionId) carrying copied capabilities.
  const allMembers = await scaffold!.ctx.agentTeam.members({})
  const devCoderEntry = allMembers.find(entry => entry.member.workspaceId === devWorkspace.id && entry.member.handle === 'Coder')
  const videoCoder = allMembers.find(entry => entry.member.handle === 'VideoCoder')
  expect(devCoderEntry).toBeDefined()
  expect(videoCoder).toBeDefined()
  expect(videoCoder!.member.memberId).not.toBe(devCoderEntry!.member.memberId)
  expect(videoCoder!.member.sessionId).not.toBe(devCoderEntry!.member.sessionId)
  expect(videoCoder!.member.workspaceId).toBe(videoWorkspace.id)
  expect(videoCoder!.member.capabilities).toEqual({ tools: { allow: ['read', 'grep'] } })

  // Now deliberately bring @Reviewer into video-studio and inspect its「所属工作区」section in「编辑 Agent」.
  await page.getByRole('button', { name: '添加 Agent' }).click()
  const secondAddDialog = page.getByRole('dialog', { name: '添加 Agent' })
  await secondAddDialog.waitFor()
  await secondAddDialog.getByRole('tab', { name: '引入已有 Agent' }).click()
  const reviewerCandidate = secondAddDialog.locator('[data-team-member-row]').filter({ hasText: '负责代码审查与质量把关' })
  await reviewerCandidate.getByRole('button', { name: '引入', exact: true }).click()
  await page.getByText('Reviewer', { exact: true }).first().waitFor({ timeout: 20_000 })

  const reviewerSidebarRow = page.locator('[data-agent-row]').filter({ hasText: 'Reviewer' }).first()
  await reviewerSidebarRow.waitFor({ timeout: 10_000 })
  // Cross-Workspace membership is visible in Edit Agent's「所属工作区」section below; the sidebar row keeps no extra badge.
  expect(await reviewerSidebarRow.locator('[data-team-shared-workspaces]').count()).toBe(0)
  await reviewerSidebarRow.hover()
  await reviewerSidebarRow.getByRole('button', { name: /Reviewer 的操作/ }).click()
  await page.getByRole('menuitem', { name: '编辑 Agent', exact: true }).click()
  const editDialog = page.getByRole('dialog', { name: '编辑 Agent' })
  await editDialog.waitFor()
  const workspacesGroup = editDialog.getByRole('group', { name: '所属工作区' })
  await workspacesGroup.waitFor()
  await workspacesGroup.getByText('team-workspace', { exact: true }).waitFor()
  await workspacesGroup.getByText('在此创建', { exact: true }).waitFor()
  await workspacesGroup.getByText('video-studio', { exact: true }).waitFor()
  await workspacesGroup.getByText('这个 Agent 在这些工作区里沿用同一段会话和自己的记忆。', { exact: true }).waitFor()
  expect(await workspacesGroup.getByRole('button', { name: '退出', exact: true }).count()).toBe(1)

  await settleAnimations(page)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'agent-editor-workspaces-desktop.png'), fullPage: true, animations: 'disabled' })

  await workspacesGroup.getByRole('button', { name: '退出', exact: true }).click()
  const leaveConfirm = workspacesGroup.getByRole('group', { name: '确认退出' })
  await leaveConfirm.getByText('退出「video-studio」？', { exact: false }).waitFor()
  await expect.poll(() => leaveConfirm.getByRole('button', { name: '取消', exact: true }).evaluate(button => button === document.activeElement)).toBe(true)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'agent-editor-leave-confirm-desktop.png'), fullPage: true, animations: 'disabled' })
  await leaveConfirm.getByRole('button', { name: '取消', exact: true }).click()
  await leaveConfirm.waitFor({ state: 'detached' })

  // A shared Member opens the Manager of the current Workspace. Only a
  // draft is prepared, even when its creation Workspace has another Manager.
  const reviewer = allMembers.find(entry => entry.member.handle === 'Reviewer')!.member
  await editDialog.getByRole('button', { name: '让 Manager 调整' }).click()
  await waitForSession(page, videoManagerId)
  const draft = page.locator('[data-composer-input][contenteditable="true"]')
  await expect.poll(() => draft.textContent()).toContain(reviewer.memberId)
  expect(await draft.textContent()).toContain('@Reviewer')
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'manager-adjust-tools-draft.png'), animations: 'disabled' })
  await draft.fill('')

  // A populated Workspace keeps the template entry without showing the entire gallery.
  await page.getByRole('button', { name: '收件箱' }).click()
  await page.locator('[data-team-inbox]').waitFor()
  await page.locator('[data-team-workspace-trigger]').click()
  await page.locator('[role="menu"]').last().getByRole('menuitem', { name: 'video-studio', exact: true }).click()
  const overview = page.locator('[data-team-workspace-overview]')
  await overview.waitFor({ timeout: 20_000 })
  await overview.getByRole('button', { name: '团队模板', exact: true }).waitFor()
  expect(await overview.locator('[data-team-template-card]').count()).toBe(0)
  await settleAnimations(page)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'workspace-overview-desktop.png'), fullPage: true, animations: 'disabled' })

  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'workspace-overview-mobile.png'), fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)

  expect(consoleWatch).toEqual({ warnings: [], pageErrors: [] })
}

it('creates a team from a template in an empty Workspace and tells Workspaces apart on the global Task board', async () => {
  const { page, consoleWatch } = await openTeamPage()
  const team = scaffold!.ctx.agentTeam
  const devWorkspace = scaffold!.ctx.workspaceRegistry.list()[0]!
  replayDir = await mkdtemp(join(tmpdir(), 'dsh-team-template-'))
  const videoCwd = join(replayDir, 'video-studio')
  await mkdir(videoCwd, { recursive: true })
  const videoWorkspace = await scaffold!.ctx.workspaceRegistry.create(videoCwd, 'video-studio')
  const switchWorkspace = async (name: string) => {
    await page.locator('[data-team-workspace-trigger]').click()
    await page.locator('[role="menu"]').last().getByRole('menuitem', { name, exact: true }).click()
    await expect.poll(() => page.locator('[data-team-workspace-trigger]').textContent()).toContain(name)
    await page.locator('[data-team-workspace-overview]').getByRole('heading', { name, exact: true }).waitFor()
    await page.mouse.move(900, 900)
  }

  await switchWorkspace('video-studio')
  const overview = page.locator('[data-team-workspace-overview]')
  await overview.getByText('还没有队友和项目。', { exact: false }).waitFor()
  await expect.poll(() => overview.locator('[data-team-template-card]').count()).toBe(5)
  expect(await page.locator('button[data-team-action="manager"]').getAttribute('aria-current')).toBeNull()
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'workspace-overview-empty-desktop.png'), fullPage: true, animations: 'disabled' })

  await overview.locator('[data-team-template-card="dual-peer"]').click()
  const dialog = page.getByRole('dialog', { name: '使用团队模板' })
  await dialog.waitFor()
  const next = dialog.getByRole('button', { name: '下一步，确认分工', exact: true })
  expect(await next.isDisabled()).toBe(true)
  await chooseMemberModel(page, dialog, '新队友的默认模型')
  await expect.poll(() => next.isDisabled()).toBe(false)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'template-dialog-desktop.png'), fullPage: true, animations: 'disabled' })
  await dialog.getByRole('button', { name: '单独选模型', exact: true }).first().press('Tab')
  expect(await focusRing(page, '[data-team-template-member] summary:focus'))
    .toMatchObject({ focusVisible: true, outlineStyle: 'solid', outlineWidth: '2px' })
  await page.screenshot({ path: join(MANAGER_SHOTS, 'template-description-focus-desktop.png'), fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'template-dialog-mobile.png'), fullPage: true, animations: 'disabled' })
  await next.press('Enter')
  await expect.poll(() => dialog.getByRole('heading', { name: '核对项目和分工' }).evaluate(node => document.activeElement === node)).toBe(true)
  await page.keyboard.press('Tab')
  expect(await focusRing(page, '[data-team-template-dialog] input[type="checkbox"]:focus'))
    .toMatchObject({ focusVisible: true, outlineStyle: 'solid', outlineWidth: '2px' })
  await page.screenshot({ path: join(MANAGER_SHOTS, 'template-owner-focus-mobile.png'), fullPage: true, animations: 'disabled' })
  expect(team.members({ workspaceId: videoWorkspace.id })).toHaveLength(0)
  expect(await dialog.getByRole('checkbox', { name: '@nova' }).isChecked()).toBe(true)
  const atlas = dialog.getByRole('checkbox', { name: '@atlas' })
  expect(await atlas.isChecked()).toBe(false)
  await atlas.press('Space')
  await dialog.getByLabel('@atlas 的责任').fill('独立复核脚本和成片')
  await settleLayout(page)
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'template-owners-mobile.png'), fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'template-owners-desktop.png'), fullPage: true, animations: 'disabled' })
  await dialog.getByRole('button', { name: '创建队友和项目', exact: true }).click()
  await dialog.waitFor({ state: 'hidden', timeout: 30_000 })
  await page.getByRole('heading', { name: '# core', exact: true }).waitFor()
  const view = team.view({ workspaceId: videoWorkspace.id })
  const project = view.projects.find(entry => entry.name === 'core')!
  const members = team.members({ workspaceId: videoWorkspace.id }).map(entry => entry.member)
  expect(members.map(member => member.handle).sort()).toEqual(['atlas', 'nova'])
  expect(new Set(members.map(member => member.sessionId)).size).toBe(2)
  expect((view.owners ?? []).filter(owner => owner.projectRef === project.projectRef).map(owner => owner.memberId))
    .toEqual(expect.arrayContaining(members.map(member => member.memberId)))
  expect(view.owners.find(owner => owner.memberId === members.find(member => member.handle === 'atlas')!.memberId)?.responsibility)
    .toBe('独立复核脚本和成片')
  expect(team.members({ workspaceId: devWorkspace.id })).toHaveLength(0)

  // One Task in each Workspace: the shared board has to say which is which.
  const devProject = await team.createProject({
    requestId: 'e2e-template-dev-project' as never, workspaceId: devWorkspace.id, name: 'gateway', description: '',
  })
  await team.startThread({
    requestId: 'e2e-template-dev-task' as never, workspaceId: devWorkspace.id,
    projectRef: devProject.project.projectRef, kind: 'task', body: '修复登录超时',
  })
  await team.startThread({
    requestId: 'e2e-template-video-task' as never, workspaceId: videoWorkspace.id,
    projectRef: project.projectRef, kind: 'task', body: '写第一期视频脚本',
  })

  await page.locator('[data-team-workspace-trigger]').click()
  await page.locator('[role="menu"]').last().getByRole('menuitem', { name: 'video-studio', exact: true }).click()
  await overview.getByText('1 个项目 · 2 位队友 · 未完成 1 项', { exact: true }).waitFor()
  await page.mouse.move(900, 900)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'workspace-overview-team-desktop.png'), fullPage: true, animations: 'disabled' })
  expect(await overview.getByText('修复登录超时').count()).toBe(0)
  const pending = overview.getByRole('region', { name: '待我处理 (1)' })
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  expect(await pending.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'workspace-overview-team-mobile.png'), fullPage: true, animations: 'disabled' })
  await pending.getByRole('button', { name: /写第一期视频脚本/ }).press('Enter')
  await page.getByRole('heading', { name: /Task #1/ }).waitFor()
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  await switchWorkspace('video-studio')
  await overview.getByRole('button', { name: '团队模板' }).click()
  await dialog.getByRole('combobox').selectOption({ label: '@atlas' })
  await dialog.getByLabel('项目名称').fill('editions')
  expect(await dialog.getByRole('button', { name: /^(新队友的默认)?模型$/ }).count()).toBe(0)
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'template-reuse-desktop.png'), fullPage: true, animations: 'disabled' })
  await next.click()
  await dialog.getByRole('button', { name: '创建项目', exact: true }).click()
  await page.getByRole('heading', { name: '# editions', exact: true }).waitFor()
  const afterReuse = team.view({ workspaceId: videoWorkspace.id })
  const editions = afterReuse.projects.find(entry => entry.name === 'editions')!
  expect(afterReuse.owners.filter(entry => entry.projectRef === editions.projectRef).map(entry => entry.memberId))
    .toEqual([members.find(entry => entry.handle === 'atlas')!.memberId])
  expect(team.members({ workspaceId: videoWorkspace.id }).map(entry => entry.member.sessionId).sort())
    .toEqual(members.map(entry => entry.sessionId).sort())

  await page.getByRole('button', { name: '任务看板', exact: true }).click()
  const board = page.locator('[data-team-task-board]')
  const cards = board.locator('button[class*="boardCard"]')
  await expect.poll(() => cards.count()).toBe(2)
  await board.getByText('team-workspace / gateway: 修复登录超时', { exact: true }).waitFor()
  await board.getByText('video-studio / core: 写第一期视频脚本', { exact: true }).waitFor()
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'global-board-desktop.png'), fullPage: true, animations: 'disabled' })
  await board.getByRole('button', { name: 'video-studio (1)', exact: true }).click()
  await expect.poll(() => cards.count()).toBe(1)
  await board.getByText('core: 写第一期视频脚本', { exact: true }).waitFor()
  await settleLayout(page)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'global-board-filtered-desktop.png'), fullPage: true, animations: 'disabled' })
  await page.setViewportSize({ width: 390, height: 844 })
  await board.getByRole('button', { name: '全部工作区 (2)', exact: true }).click()
  await settleLayout(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: join(MANAGER_SHOTS, 'global-board-mobile.png'), fullPage: true, animations: 'disabled' })

  expect(consoleWatch).toEqual({ warnings: [], pageErrors: [] })
}, 180_000)
