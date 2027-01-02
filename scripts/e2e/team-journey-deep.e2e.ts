import { afterEach, it, expect } from 'vitest'
import { chromium } from 'playwright'
import type { Browser, Locator, Page } from 'playwright'
import { BROWSER_ARTIFACTS, CHROME, UI01_SHOTS, UI02_SHOTS, UI03_SHOTS, UI04_SHOTS, UI05_SHOTS, UI06_SHOTS, actionBandGeometry, closeScenario, connectFreshWorkspaceZh, entryClusterEdges, entryUnreadCapsule, focusRing, inkContrast, installLocalBundle, launchWebScaffold, maxHorizontalScroll, openSidebar, resolveAliasColor, settleAnimations, settleLayout, taskEntryClusterLefts, taskEntryLineSelector, taskEntryRow, visibleSidebarWidth, watchConsole, chooseMemberModel } from './__external-agent-team-support.ts'
import type { WebScaffold } from './__external-agent-team-support.ts'

let scaffold: WebScaffold | undefined
let browser: Browser | undefined

afterEach(async () => {
  try {
    await browser?.close(); browser = undefined
  } finally {
    try {
      await scaffold?.close(); scaffold = undefined
    } finally {
      await closeScenario()
    }
  }
})

it('drives the complete opt-in Agent Team journey in real Web', async () => {
  const { page, scaffold, brandButton, teamCurrentPage, newSessionButton, consoleWatch } = await enterTeamShell()
  await createMembersAndConfigureProjects(page, scaffold)
  const { shippedRowRadius } = await editMemberAndOpenSession(page, scaffold, brandButton, teamCurrentPage)
  const { projectComposer, refMessage, startToggle } = await sendProjectMessages(page, shippedRowRadius)
  const pngBytes = await uploadProjectAttachments(page, projectComposer, refMessage)
  await inspectProjectLayoutAndStartDiscussion(page, projectComposer, startToggle)
  await openAndResizeDiscussionPanel(page, scaffold)
  const { boardTab } = await switchProjectToTaskBoard(page)
  const taskThread = await followTaskAndInviteReviewer(page, scaffold, boardTab)
  await renderThreadContentAndUploadReply(page, scaffold, taskThread, pngBytes)
  const { unreadLineSelector } = await drainUnreadBacklog(page, scaffold, taskThread)
  await inspectMessageActionsAndQuote(page)
  await verifyDirectedMentionAndReadReceipt(page, scaffold, taskThread, unreadLineSelector)
  await claimTaskAndReviewMentions(page, scaffold, taskThread)
  await acceptTaskAndConfirmEarlyAcceptance(page, scaffold, taskThread)
  await transferCloseAndMendTask(page, scaffold, taskThread)
  await restoreProjectThenOrdinaryConversation(page, newSessionButton, brandButton)
  await archiveProjectAndMember(page, scaffold)
  await switchFromPluginPanelByKeyboard(page, consoleWatch)
}, 120_000)

async function enterTeamShell() {
  const { home, stagedBundle } = await installLocalBundle()
  scaffold = await launchWebScaffold({ harnessHome: home, profile: { packages: [{ dir: stagedBundle, enabled: true }] } })
  browser = await chromium.launch({ headless: true, executablePath: CHROME })
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN' })
  const consoleWatch = watchConsole(page)
  // The web server gates the browser surface behind a process-token exchange;
  // authenticatedUrl sets the session cookie.
  await page.goto(scaffold.authenticatedUrl)
  await connectFreshWorkspaceZh(page, scaffold.workspaceCwd, 'team-workspace')
  const ordinaryComposer = page.locator('[data-composer-input][contenteditable="true"][data-placeholder="描述你想要构建的内容, / 调用指令, @ 文件或对话"]')
  await expect.poll(() => ordinaryComposer.count()).toBe(1)
  // Scoped to the Team browser's marked row: the shell's rail marks the panel
  // that owns the column above it.
  const teamCurrentPage = page.locator('[data-slot="sidebar.workspaces"] [aria-current="page"]')

  expect(scaffold.ctx.clientModules.graph().entries.some(entry => entry.id === '@contexera/dsh-agent-team')).toBe(true)
  const panelRail = page.locator('nav[class*="panelList"]')
  const pluginsTrigger = panelRail.getByRole('button', { name: '插件' })
  const teamTrigger = panelRail.getByRole('button', { name: '团队', exact: true })
  const settingsTrigger = page.locator('[data-slot="sidebar.settings"] button').first()
  // Measured while on screen: Team mode's stand-down rule hides this bar.
  const shippedBarBox = await page.locator('button[class*="newSession"]').boundingBox()
  expect(shippedBarBox).not.toBeNull()
  const [teamBox, pluginsBox, settingsBox] = await Promise.all([teamTrigger.boundingBox(), pluginsTrigger.boundingBox(), settingsTrigger.boundingBox()])
  expect(teamBox).not.toBeNull()
  expect(pluginsBox).not.toBeNull()
  expect(settingsBox).not.toBeNull()
  expect(teamBox!.height).toBeCloseTo(pluginsBox!.height, 0)
  // Every launcher sits on the list's one pitch. The last row is not Team's to
  // claim: a shipped release may append its own launcher after the registered
  // panels, so the assertion is that Team lands on the same grid as the rest,
  // not that it terminates it. Only the row buttons are launchers: 0.2.2-rc.2
  // adds a per-row unpin action inside the row's own wrapper, and that action
  // sits 2px into its row rather than on the pitch.
  const railRows = await panelRail.evaluate(el => [...el.querySelectorAll('button[class*="panelRow"]')]
    .map(b => b.getBoundingClientRect().y))
  expect(railRows.length).toBeGreaterThan(1)
  const pitch = railRows[1]! - railRows[0]!
  expect(pitch).toBeGreaterThan(0)
  for (let index = 1; index < railRows.length; index += 1) {
    expect(railRows[index]! - railRows[index - 1]!, `row ${index} leaves the list's pitch`).toBeCloseTo(pitch, 0)
  }
  // Team must occupy a real row of that grid, not float between two.
  expect(railRows.some(row => Math.abs(row - teamBox!.y) <= 0.5), 'Team sits off the list grid').toBe(true)
  await teamTrigger.click()
  // The return control takes over the shipped New Session bar's slot (the mode
  // hides that bar), so it is measured against the bar's box in ordinary mode.
  // The footer's Settings row stays in both modes.
  const conversationTrigger = page.getByRole('button', { name: '对话' })
  const [conversationBox, brandRowBox, topInboxBox, teamSettingsBox] = await Promise.all([
    conversationTrigger.boundingBox(),
    page.locator('[class*="logoRow"]').boundingBox(),
    page.locator('button[class*="inboxCard"]').boundingBox(),
    settingsTrigger.boundingBox(),
  ])
  expect(conversationBox).not.toBeNull()
  expect(brandRowBox).not.toBeNull()
  expect(topInboxBox).not.toBeNull()
  expect(conversationBox!.y).toBeGreaterThanOrEqual(brandRowBox!.y + brandRowBox!.height)
  expect(conversationBox!.y).toBeLessThan(topInboxBox!.y)
  // The exit slab is the browsing column's first row, standing where the hidden
  // New Session bar stood: 0.2.2-rc.2 starts that column one shell gap below the
  // brand row (the scroll region's own margin and grid rows), so the slab lands
  // inside the bar's band rather than on its exact top edge.
  expect(conversationBox!.y).toBeGreaterThanOrEqual(shippedBarBox!.y)
  expect(conversationBox!.y).toBeLessThan(shippedBarBox!.y + shippedBarBox!.height)
  expect(conversationBox!.height).toBeCloseTo(shippedBarBox!.height, 0)
  // Same box as the hidden shipped bar: 12px to 268px in the 280px sidebar.
  // `width: 100%` would add the margin and overshoot by 4px; the seat states no
  // trailing inset, so the stretched slab's own 4px margin lands it there.
  expect(conversationBox!.x).toBeCloseTo(shippedBarBox!.x, 0)
  expect(conversationBox!.width).toBeCloseTo(shippedBarBox!.width, 0)
  // Nothing in the browsing column may scroll sideways, though section headers
  // overhang the scrollport by their margin.
  expect(await maxHorizontalScroll(page, 'section[class*="workspaceBrowser"]')).toBe(0)
  // Centring is measured on the label's ink, not the whole control: the chevron
  // hangs off the label's leading edge out of flow. Assembled-bundle only: jsdom
  // loads no CSS.
  const labelCentreOffset = await page.evaluate(async () => {
    const label = document.querySelector('button[data-team-action="leave"] span[class*="leaveCardLabel"]')
    const control = label?.closest('button')
    if (label == null || control == null) return null
    const labelBox = label.getBoundingClientRect()
    const controlBox = control.getBoundingClientRect()
    return (labelBox.left + labelBox.width / 2) - (controlBox.left + controlBox.width / 2)
  })
  expect(labelCentreOffset).not.toBeNull()
  expect(Math.abs(labelCentreOffset!)).toBeLessThanOrEqual(1)
  const glyphBeforeLabel = await page.evaluate(() => {
    const glyph = document.querySelector('button[data-team-action="leave"] svg')
    const label = document.querySelector('button[data-team-action="leave"] span[class*="leaveCardLabel"]')
    if (glyph == null || label == null) return null
    return glyph.getBoundingClientRect().right <= label.getBoundingClientRect().left
  })
  expect(glyphBeforeLabel).toBe(true)
  // The shipped Settings row is not shadowed and keeps its position.
  expect(teamSettingsBox!.y).toBeCloseTo(settingsBox!.y, 0)
  expect(teamSettingsBox!.height).toBeCloseTo(settingsBox!.height, 0)
  // The shell owns the sidebar's bottom fade since DSH 0.2.2-rc.2: its scroll region paints one over the slot content, so
  // the browsing seat must not paint a second. Two 24px gradients over the same seam double the alpha mid-fade and stop at
  // different inline edges. The guard is the fade's shape — an absolutely positioned gradient band across the seat — so a
  // renamed copy still fails it.
  const seatFades = await page.evaluate(() => {
    const seat = document.querySelector('section[class*="workspaceBrowser"]')
    if (seat === null) return null
    const seatWidth = seat.getBoundingClientRect().width
    return [...seat.querySelectorAll('*')].filter(element => {
      const style = getComputedStyle(element)
      if (style.position !== 'absolute' || !style.backgroundImage.includes('linear-gradient')) return false
      const box = element.getBoundingClientRect()
      return box.width >= seatWidth / 2 && box.height > 0 && box.height <= 48
    }).map(element => element.className).join(' ')
  })
  expect(seatFades).not.toBeNull()
  expect(seatFades).toBe('')
  await expect.poll(() => page.getByRole('button', { name: '成员', exact: true }).count()).toBe(0)
  const newSessionButtons = page.locator('button[aria-label="新建会话"]')
  const newSessionButton = page.locator('button[class*="newSession"][aria-label="新建会话"]')
  const brandButton = page.locator('button[class*="brand"][aria-label="新建会话"]')
  await expect.poll(() => newSessionButtons.count()).toBe(2)
  await expect.poll(() => newSessionButton.count()).toBe(1)
  await expect.poll(() => newSessionButton.isVisible()).toBe(false)
  await expect.poll(() => brandButton.count()).toBe(1)
  // Known defect: the mode's stand-down hides the `.newSession` bar and the panel
  // rail but not the wide brand row, a second live New Session button on non-
  // macOS. The journey uses it to stage the Human's own session.
  await expect.poll(() => brandButton.isVisible()).toBe(true)
  return { page, scaffold, brandButton, teamCurrentPage, newSessionButton, consoleWatch }
}

async function createMembersAndConfigureProjects(page: Page, scaffold: WebScaffold) {
  await page.getByRole('button', { name: '新建项目' }).click()
  const initialProjectDialog = page.getByRole('dialog', { name: '新建项目' })
  await initialProjectDialog.getByLabel('名称').fill('engineering')
  await initialProjectDialog.getByLabel('说明').fill('Agent membership')
  await initialProjectDialog.getByRole('button', { name: '创建项目' }).click()
  for (const [name, description] of [['builder', '实现功能'], ['reviewer', '检查结果']] as const) {
    await page.getByRole('button', { name: '添加 Agent' }).click()
    const dialog = page.getByRole('dialog', { name: '添加 Agent' })
    await dialog.getByLabel('名称').fill(name)
    await dialog.getByLabel('说明').fill(description)
    expect(await dialog.getByRole('button', { name: '初始项目' }).count()).toBe(0)
    if (name === 'builder') {
      // The import entry shares the create dialog; toggling reveals the (empty)
      // global Member roster, and toggling back restores the form with its input.
      const createTab = dialog.getByRole('tab', { name: '创建新 Agent' })
      await createTab.press('ArrowRight')
      await dialog.getByText('没有可引入的 Agent。').waitFor()
      await settleAnimations(page)
      await page.screenshot({ path: join(UI03_SHOTS, 'agent-import-empty.png'), fullPage: true })
      await dialog.getByRole('tab', { name: '引入已有 Agent' }).press('ArrowLeft')
      await expect.poll(() => dialog.getByLabel('名称').inputValue()).toBe('builder')
      expect(await dialog.getByLabel('说明').inputValue()).toBe(description)
      await settleAnimations(page)
      await page.screenshot({ path: join(UI03_SHOTS, 'agent-create-modal.png'), fullPage: true })
      await dialog.getByRole('button', { name: '模型' }).click()
      const createModelMenu = page.locator('[role="menu"]').last()
      await createModelMenu.waitFor()
      const createModelRows = createModelMenu.getByRole('menuitem')
      await expect.poll(() => createModelRows.count()).toBeGreaterThan(0)
      expect(await createModelRows.filter({ hasText: '跟随全局默认' }).count()).toBe(0)
      await settleAnimations(page)
      await page.screenshot({ path: join(UI03_SHOTS, 'agent-create-model-menu.png'), fullPage: true })
      await page.keyboard.press('Escape')
      await createModelMenu.waitFor({ state: 'hidden' })
      const model = dialog.getByRole('button', { name: '模型' })
      expect(await model.evaluate(button => button === document.activeElement)).toBe(true)
      await model.press('Enter')
      await createModelRows.first().click()
      // The Input atoms sit evenly inside the dialog card (no lopsided right
      // gutter).
      const inputBox = await dialog.getByLabel('名称').boundingBox()
      const cardBox = await dialog.boundingBox()
      expect(inputBox).not.toBeNull()
      expect(cardBox).not.toBeNull()
      const leftGap = inputBox!.x - cardBox!.x
      const rightGap = cardBox!.x + cardBox!.width - (inputBox!.x + inputBox!.width)
      expect(Math.abs(leftGap - rightGap)).toBeLessThanOrEqual(2)
    }
    if (name !== 'builder') await chooseMemberModel(page, dialog)
    await dialog.getByRole('button', { name: '创建 Agent' }).click()
    await page.getByText(name, { exact: true }).waitFor({ timeout: 20_000 })
  }
  await page.getByRole('button', { name: '# engineering' }).hover()
  await page.getByRole('button', { name: 'engineering 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑项目' }).click()
  const joinEditor = page.getByRole('dialog', { name: '编辑项目' })
  await joinEditor.waitFor()
  // Rules version 2 replaces the v1 join editor with Project owners: the Human
  // owns it outright and both Agents wait as addable candidates.
  await joinEditor.getByRole('button', { name: '添加负责人 @builder' }).waitFor()
  await joinEditor.getByRole('button', { name: '添加负责人 @reviewer' }).waitFor()
  expect(await joinEditor.locator('[data-team-project-owner-human]').count()).toBe(1)
  await joinEditor.getByRole('button', { name: '关闭', exact: true }).click()
  // Also exercise opening from the narrow drawer after the sidebar collapses.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-sidebar-collapsed="true"]').waitFor()
  await openSidebar(page)
  await page.getByRole('button', { name: '添加 Agent' }).click()
  const narrowDialog = page.getByRole('dialog', { name: '添加 Agent' })
  await narrowDialog.getByLabel('名称').waitFor()
  const narrowBox = await narrowDialog.boundingBox()
  expect(narrowBox).not.toBeNull()
  expect(narrowBox!.x).toBeGreaterThanOrEqual(0)
  expect(narrowBox!.x + narrowBox!.width).toBeLessThanOrEqual(390)
  await settleAnimations(page)
  await page.screenshot({ path: join(UI03_SHOTS, 'agent-create-modal-narrow.png'), fullPage: true })
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 960 })
  await expect.poll(() => page.getByLabel('可用').count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(2)
  // A centred or over-wide identity pushes the avatar right and the row past the
  // sidebar, which a hover-only glance misses.
  const agentRowBoxes = await page.locator('[data-agent-row]').evaluateAll(rows => rows.map(row => {
    const select = row.querySelector('button')
    const avatar = row.querySelector('[role="img"]')
    const handle = row.querySelector('strong')
    const padding = select === null ? 0 : Number.parseFloat(getComputedStyle(select).paddingLeft)
    return {
      avatarInset: avatar === null || select === null ? -1 : Math.round(avatar.getBoundingClientRect().left - select.getBoundingClientRect().left),
      handleGap: avatar === null || handle === null ? -1 : Math.round(handle.getBoundingClientRect().left - avatar.getBoundingClientRect().right),
      rowOverflow: Math.round(row.getBoundingClientRect().right - (row.parentElement?.getBoundingClientRect().right ?? 0)),
      padding,
    }
  }))
  expect(agentRowBoxes.length).toBeGreaterThanOrEqual(2)
  for (const box of agentRowBoxes) {
    expect(Math.abs(box.avatarInset - box.padding)).toBeLessThanOrEqual(1)
    expect(box.handleGap).toBeGreaterThanOrEqual(6)
    expect(box.rowOverflow).toBeLessThanOrEqual(0)
  }
  await page.screenshot({ path: join(UI02_SHOTS, 'sidebar-agents.png'), fullPage: true })

  await page.getByRole('button', { name: '新建项目' }).click()
  const projectDialog = page.getByRole('dialog', { name: '新建项目' })
  await projectDialog.getByLabel('名称').fill('delivery')
  await projectDialog.getByLabel('说明').fill('M2 完整协作验收')
  // v9 dropped initial-member selection from project creation; a new Project
  // starts with only the Human and Members enter by owner grant or work.
  expect(await projectDialog.getByRole('button', { name: /初始成员/ }).count()).toBe(0)
  await settleAnimations(page)
  await page.screenshot({ path: join(UI03_SHOTS, 'project-create-modal.png'), fullPage: true })
  await projectDialog.getByRole('button', { name: '创建项目' }).click()
  // Reopen from the narrow-expanded sidebar after the collapse settles.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-sidebar-collapsed="true"]').waitFor()
  await openSidebar(page)
  await page.getByRole('button', { name: '新建项目' }).click()
  const narrowProjectDialog = page.getByRole('dialog', { name: '新建项目' })
  await narrowProjectDialog.getByLabel('名称').waitFor()
  const dialogBox = await narrowProjectDialog.boundingBox()
  expect(dialogBox).not.toBeNull()
  expect(dialogBox!.x).toBeGreaterThanOrEqual(0)
  expect(dialogBox!.y).toBeGreaterThanOrEqual(0)
  expect(dialogBox!.x + dialogBox!.width).toBeLessThanOrEqual(390)
  expect(dialogBox!.y + dialogBox!.height).toBeLessThanOrEqual(844)
  await settleAnimations(page)
  await page.screenshot({ path: join(UI03_SHOTS, 'project-create-modal-narrow.png'), fullPage: true })
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.getByRole('button', { name: '# delivery' }).click()
  await page.getByText('主对话还没有内容', { exact: true }).waitFor()
  await page.screenshot({ path: join(UI02_SHOTS, 'sidebar-projects.png'), fullPage: true })

  // Whole-row native drag: a before/after insertion marker and one commit per
  // gesture; the personal order lives in this browser only.
  const projectOrder = (): Promise<string[]> => page.evaluate(() =>
    [...document.querySelectorAll('[class*="projectSelect"] strong')].map(node => node.textContent?.trim().replace(/^#\s*/, '') ?? ''))
  await expect.poll(projectOrder).toEqual(['engineering', 'delivery'])
  const deliveryRow = page.getByRole('button', { name: '# delivery' })
  const dropBelowTopHalfOf = async (locator: ReturnType<typeof page.getByRole>): Promise<void> => {
    const box = await locator.boundingBox()
    if (box === null) throw new Error('drop target vanished')
    const dataTransfer = await page.evaluateHandle(() => new DataTransfer())
    const draggingRow = page.getByRole('button', { name: '# engineering' })
    await draggingRow.dispatchEvent('dragstart', { dataTransfer })
    await locator.dispatchEvent('dragover', { dataTransfer, clientY: box.y + box.height * 0.75 })
    // The lower half of the target row must paint the drop-after line before
    // anything commits.
    const deliveryWrapper = locator.locator('xpath=ancestor::div[1]')
    await expect.poll(async () =>
      await deliveryWrapper.evaluate(element => element.className.includes('sidebarRowDropAfter'))).toBe(true)
    await page.screenshot({ path: join(UI02_SHOTS, 'project-drop-marker.png'), fullPage: true })
    await locator.dispatchEvent('drop', { dataTransfer, clientY: box.y + box.height * 0.75 })
    await draggingRow.dispatchEvent('dragend', { dataTransfer })
  }
  await dropBelowTopHalfOf(deliveryRow)
  await expect.poll(projectOrder).toEqual(['delivery', 'engineering'])
  // Boot restore folds the saved order over the freshly loaded Remote default.
  await page.reload()
  await page.getByRole('heading', { name: '# delivery' }).waitFor({ timeout: 20_000 })
  await expect.poll(projectOrder, { timeout: 20_000 }).toEqual(['delivery', 'engineering'])
  await expect.poll(() => Object.keys(scaffold.ctx.agentTeam.sidebarOrderForClient({}).lists).length, { timeout: 20_000 }).toBe(1)
  await page.evaluate(() => { localStorage.removeItem('dsh.agent-team.sidebar-order') })
  expect(await page.evaluate(() => localStorage.getItem('dsh.agent-team.sidebar-order'))).toBeNull()
  await page.reload()
  await page.getByRole('heading', { name: '# delivery' }).waitFor({ timeout: 20_000 })
  await expect.poll(projectOrder, { timeout: 20_000 }).toEqual(['delivery', 'engineering'])
  // A brand-new project appends after the user's saved entries.
  await page.getByRole('button', { name: '新建项目' }).click()
  const rampDialog = page.getByRole('dialog', { name: '新建项目' })
  await rampDialog.getByLabel('名称').fill('ramp')
  await rampDialog.getByRole('button', { name: '创建项目' }).click()
  await expect.poll(projectOrder).toEqual(['delivery', 'engineering', 'ramp'])

  await page.getByRole('button', { name: '# ramp' }).click()
  await page.getByRole('heading', { name: '# ramp', exact: true }).waitFor()
  const rampComposer = page.getByRole('textbox', { name: '消息内容' })
  await rampComposer.fill('@')
  const rampMenu = page.getByRole('listbox', { name: '提及成员建议' })
  await rampMenu.waitFor()
  const rampWide = await rampMenu.evaluate((element: Element) => [...element.querySelectorAll<HTMLElement>('[role="option"][data-mention-group]')]
    .map(row => {
      const name = row.querySelector<HTMLElement>('[class*="mentionName"]')!
      return {
        group: row.getAttribute('data-mention-group') ?? '',
        inside: row.getAttribute('data-mention-inside') ?? '',
        nameColor: getComputedStyle(name).color,
      }
    }))
  expect(rampWide.length).toBeGreaterThan(0)
  // Rules version 9 retired Project membership: a mention addresses any
  // enabled Workspace Member, so every candidate here lands in the 'project'
  // ('本 Workspace') group — none dimmed, none named as joining.
  for (const row of rampWide) {
    expect(row.group).toBe('project')
    expect(row.inside).toBe('true')
  }
  expect(await rampMenu.textContent()).toContain('本 Workspace')
  expect(await rampMenu.textContent()).not.toContain('加入本项目')
  // Resolve the alias the rule names so the expectation follows a theme swap.
  const labelPrimary = await resolveAliasColor(page, '--dsw-alias-label-primary')
  expect([...new Set(rampWide.map(row => row.nameColor))]).toEqual([labelPrimary])
  await page.screenshot({ path: join(UI04_SHOTS, 'mention-rows-workspace.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  // Measure used values: the element never answers a container query about its
  // own visibility.
  const rampNarrow = await rampMenu
    .evaluate((element: Element) => [...element.querySelectorAll<HTMLElement>('[role="option"][data-mention-group]')]
      .map(row => ({
        nameColor: getComputedStyle(row.querySelector<HTMLElement>('[class*="mentionName"]')!).color,
        descriptionDisplay: getComputedStyle(row.querySelector<HTMLElement>('[class*="mentionDescription"]')!).display,
      })))
  expect(rampNarrow.length).toBeGreaterThan(0)
  for (const row of rampNarrow) {
    expect(row.descriptionDisplay).toBe('none')
    expect(row.nameColor).toBe(labelPrimary)
  }
  await page.screenshot({ path: join(UI04_SHOTS, 'mention-rows-workspace-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.keyboard.press('Escape')
  await expect.poll(projectOrder, { timeout: 20_000 }).toEqual(['delivery', 'engineering', 'ramp'])

  await page.getByRole('button', { name: '# engineering' }).hover()
  await page.getByRole('button', { name: 'engineering 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑项目' }).click()
  const projectEditor = page.getByRole('dialog', { name: '编辑项目' })
  await projectEditor.waitFor()
  expect(await projectEditor.locator('[data-team-project-owner-human]').count()).toBe(1)
  const projectSave = projectEditor.getByRole('button', { name: '保存' })
  await expect.poll(async () => await projectSave.isDisabled()).toBe(true)
  await projectEditor.getByLabel('说明').fill('Platform delivery work')
  await expect.poll(async () => await projectSave.isDisabled()).toBe(false)
  await settleAnimations(page)
  await page.screenshot({ path: join(UI04_SHOTS, 'project-edit-modal.png'), fullPage: true })
  await projectSave.click()
  await expect.poll(() => page.getByRole('dialog', { name: '编辑项目' }).count()).toBe(0)
  await page.getByRole('button', { name: '# engineering' }).hover()
  await page.getByRole('button', { name: 'engineering 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑项目' }).click()
  const projectRecheck = page.getByRole('dialog', { name: '编辑项目' })
  await projectRecheck.waitFor()
  await expect.poll(async () => projectRecheck.getByLabel('说明').inputValue()).toBe('Platform delivery work')
  await projectRecheck.getByRole('button', { name: '关闭', exact: true }).click()
  await expect.poll(() => page.getByRole('dialog', { name: '编辑项目' }).count()).toBe(0)
  const projectsToggle = page.getByRole('button', { name: '项目', exact: true })
  await projectsToggle.click()
  await expect.poll(() => page.getByRole('button', { name: '# engineering' }).count()).toBe(0)
  // Collapse is a browser-local preference that survives reload; the section
  // header stays reachable while collapsed.
  await page.reload()
  await projectsToggle.waitFor({ timeout: 20_000 })
  await expect.poll(() => page.getByRole('button', { name: '# engineering' }).count()).toBe(0)
  await projectsToggle.click()
  await page.getByRole('button', { name: '# engineering' }).waitFor()

  const workspaceTrigger = page.getByRole('button', { name: '工作区，team-workspace', exact: true })
  await expect.poll(async () => (await workspaceTrigger.textContent())?.trim() ?? '').toBe('team-workspace')
  await expect.poll(() => workspaceTrigger.getAttribute('aria-haspopup')).toBe('menu')
  await expect.poll(() => workspaceTrigger.getAttribute('aria-expanded')).toBe('false')
  await workspaceTrigger.click()
  await expect.poll(() => workspaceTrigger.getAttribute('aria-expanded')).toBe('true')
  await page.getByRole('menuitem', { name: 'team-workspace' }).waitFor()
  await page.keyboard.press('Escape')
  await expect.poll(() => workspaceTrigger.getAttribute('aria-expanded')).toBe('false')
  // Opening from the keyboard focuses the first row; Escape returns focus to the
  // trigger.
  await workspaceTrigger.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('role') ?? '')).toBe('menuitem')
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => document.activeElement?.matches('[data-team-workspace-trigger]') ?? false)).toBe(true)
  // The Inbox crosses Workspaces (its total sums all of them), so it sits above
  // the selector that scopes the sections.
  const [workspaceTriggerBox, inboxCardBox] = await Promise.all([
    workspaceTrigger.boundingBox(),
    page.locator('button[class*="inboxCard"]').boundingBox(),
  ])
  expect(workspaceTriggerBox).not.toBeNull()
  expect(inboxCardBox).not.toBeNull()
  expect(workspaceTriggerBox!.y).toBeGreaterThan(inboxCardBox!.y)
}

async function editMemberAndOpenSession(
  page: Page,
  scaffold: WebScaffold,
  brandButton: Locator,
  teamCurrentPage: Awaited<ReturnType<typeof enterTeamShell>>['teamCurrentPage'],
) {
  const builderRow = page.locator('[class*="agentRow"]').filter({ hasText: 'builder' }).first()
  await builderRow.getByRole('button', { name: '打开 builder 的会话' }).press('Tab')
  const actions = builderRow.getByRole('button', { name: 'builder 的操作' })
  expect(await actions.evaluate(button => button === document.activeElement)).toBe(true)
  await actions.press('Enter')
  await page.getByRole('menuitem', { name: '编辑 Agent' }).click()
  const agentEditor = page.getByRole('dialog', { name: '编辑 Agent' })
  await agentEditor.waitFor()
  await expect.poll(() => agentEditor.getByRole('button', { name: '移除' }).count()).toBe(0)
  await expect.poll(() => agentEditor.getByRole('button', { name: '添加' }).count()).toBe(0)
  // The picker lists the Host catalog grouped by provider with no live Session
  // round-trip.
  const modelTrigger = agentEditor.getByRole('button', { name: '模型', exact: true })
  await modelTrigger.waitFor()
  await expect.poll(() => modelTrigger.textContent()).not.toBe('选择模型')
  await modelTrigger.click()
  const modelMenu = page.locator('[role="menu"]').last()
  await modelMenu.waitFor()
  const modelRows = modelMenu.getByRole('menuitem')
  expect(await modelRows.count()).toBeGreaterThanOrEqual(2)
  expect(await modelRows.filter({ hasText: '跟随全局默认' }).count()).toBe(0)
  // The shared Menu's row radius, measured live; the mention popover below must
  // match it.
  const shippedRowRadius = await modelRows.first()
    .evaluate(row => getComputedStyle(row).borderTopLeftRadius)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-model-menu.png'), fullPage: true })
  const replacementLabel = (await modelRows.nth(1).textContent())?.trim() ?? ''
  await modelRows.nth(1).click()
  await expect.poll(() => page.locator('[role="menu"]').count()).toBe(0)
  await expect.poll(() => modelTrigger.textContent()).toBe(replacementLabel)
  await settleAnimations(page)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-edit-modal.png'), fullPage: true })
  // An avatar is chosen, drawn on the dialog header and sidebar row, verified at
  // desktop and narrow viewports, and removed again.
  const picture = agentEditor.locator('[data-team-member-photo]')
  await picture.locator('input[type="file"]').setInputFiles({
    name: 'builder.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAA2klEQVR4nO3asRHCQAxEUXdCQBc0Q3d0SO4CsLGkk7Ty7M5sfv+llrfH633rbfACAdAFAqALBEAXCIAuGAr4fp6/mw44jD7bLIArPZexCginZzHigJT0dUYQkF4fNkQARfUxgxtQWh8w+AAN9V6DA9BW7zLQAJrr7QYOAKTeaCAAAOstBgEEqAXA6y8NAggggACjARMM//MEEKAcgDVctnEAUAZLGA2g32CsYgJ0GuxJZF+nGwzeGMoLTZEhlkF8pUxhrD+tS70HU/GQ/lZBTwD0BEBPAPRuD9gBE8fCrsS+p/AAAAAASUVORK5CYII=', 'base64'),
  })
  await expect.poll(() => agentEditor.getByRole('img').locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(64)
  await expect.poll(() => picture.locator('[data-avatar="image"]').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(64)
  await expect.poll(() => builderRow.getByRole('img').locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(64)
  expect(Object.keys((await scaffold.ctx.agentTeam.listMemberAvatars({})).avatars)).toHaveLength(1)
  await picture.scrollIntoViewIfNeeded()
  await settleAnimations(page)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-picture.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await picture.scrollIntoViewIfNeeded()
  await settleAnimations(page)
  const narrowPictureBox = await picture.boundingBox()
  expect(narrowPictureBox).not.toBeNull()
  expect(narrowPictureBox!.x).toBeGreaterThanOrEqual(0)
  expect(narrowPictureBox!.x + narrowPictureBox!.width).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-picture-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await picture.getByRole('button', { name: '移除' }).click()
  await expect.poll(() => agentEditor.getByRole('img').locator('img').count()).toBe(0)
  await expect.poll(() => builderRow.getByRole('img').locator('img').count()).toBe(0)
  expect((await scaffold.ctx.agentTeam.listMemberAvatars({})).avatars).toEqual({})
  // The Member's own reminders read under the form through the Human Remote. This
  // Agent has set none, so the block states that rather than rendering an empty list.
  const reminders = agentEditor.getByRole('group', { name: '提醒' })
  await reminders.waitFor()
  // Both record blocks stand a rank above the form's field labels: each opens on the
  // settings page's group heading over a hairline. The assertion is the rendered rank
  // and the break itself, so a heading restyled back into the label grade fails here.
  const ranks = await agentEditor.evaluate(editor => {
    const read = (selector: string) => {
      const style = getComputedStyle(editor.querySelector(selector) as Element)
      return { size: parseFloat(style.fontSize), weight: style.fontWeight }
    }
    return {
      heading: read('[data-team-member-reminders] h3'),
      label: read('form label > span'),
      border: getComputedStyle(editor.querySelector('[data-team-member-reminders]') as Element).borderTopWidth,
    }
  })
  expect(ranks).toEqual({
    heading: { size: 13, weight: '600' },
    label: { size: 12, weight: '400' },
    border: '1px',
  })
  expect(await agentEditor.getByRole('heading', { name: '提醒', level: 3 }).count()).toBe(1)
  expect(await agentEditor.getByRole('heading', { name: 'Worker 执行记录', level: 3 }).count()).toBe(1)
  await expect.poll(() => reminders.textContent()).toContain('暂无生效中的提醒')
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-reminders-empty.png'), fullPage: true })
  // The same block at the narrow lane: the dialog reflows inside the 390px viewport
  // instead of overflowing it, exactly as the create and Project dialogs do.
  await page.setViewportSize({ width: 390, height: 844 })
  const narrowRemindersBox = await reminders.boundingBox()
  expect(narrowRemindersBox).not.toBeNull()
  expect(narrowRemindersBox!.x).toBeGreaterThanOrEqual(0)
  expect(narrowRemindersBox!.x + narrowRemindersBox!.width).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-reminders-empty-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await agentEditor.getByRole('button', { name: '关闭', exact: true }).click()

  // A reminder the Member set for itself, read back as rows: the note leads, the
  // schedule and state share one line of facts, and no badge repeats them.
  const reminderWorkspace = scaffold.ctx.workspaceRegistry.list()[0]!
  const reminderBuilder = scaffold.ctx.agentTeam.members({ workspaceId: reminderWorkspace.id })
    .find(status => status.member.handle === 'builder')!
  await scaffold.ctx.agentTeam.createMemberReminderForAgent(scaffold.ctx.agents.get(reminderBuilder.member.sessionId)!, {
    requestId: 'req:journey-reminder' as never,
    workspaceId: reminderWorkspace.id,
    reminderRef: 'reminder:journey' as never,
    schedule: { kind: 'every', minutes: 30 },
    note: '每半小时看一眼 CI 队列',
  })
  await builderRow.hover()
  await builderRow.getByRole('button', { name: 'builder 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑 Agent' }).click()
  const reminderSection = page.locator('[data-team-member-reminders]')
  await reminderSection.getByText('每半小时看一眼 CI 队列').waitFor()
  const reminderRow = reminderSection.locator('li').first()
  expect(await reminderRow.textContent()).toContain('每 30 分钟')
  expect(await reminderRow.textContent()).toContain('生效中')
  expect(await reminderRow.getByRole('button', { name: '取消提醒 · 每半小时看一眼 CI 队列' }).count()).toBe(1)
  await settleAnimations(page)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-reminders-filled.png'), fullPage: true })
  // Withdrawing the last reminder leaves the management block empty: a cancelled
  // record stays in the ledger but no longer occupies a row here.
  await reminderRow.getByRole('button', { name: '取消提醒 · 每半小时看一眼 CI 队列' }).click()
  await expect.poll(() => reminderSection.textContent()).toContain('暂无生效中的提醒')
  await settleAnimations(page)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-reminders-after-cancel.png'), fullPage: true })
  // A note long enough to be a wall folds to a three-line preview. The fold has to be
  // real geometry rather than a class name that clips nothing — an inline box ignores
  // max-height — so the preview is measured against its own text, before and after.
  await agentEditor.getByRole('button', { name: '关闭', exact: true }).click()
  const longNote = '每十五分钟看一眼 CI 队列的排队情况，需要时重跑失败的那一条集成测试任务，并把结论同步到 Thread 里给同组的人看，避免同一件事被两个人同时问起；连续三次都是同一个用例失败就先把它标记为已知不稳定，再开一条讨论把它定性下来，不要每次都从头查一遍，并把这次排查的结论写进那个用例所在文件的顶部注释里'
  await scaffold.ctx.agentTeam.createMemberReminderForAgent(scaffold.ctx.agents.get(reminderBuilder.member.sessionId)!, {
    requestId: 'req:journey-reminder-long' as never,
    workspaceId: reminderWorkspace.id,
    reminderRef: 'reminder:journey-long' as never,
    schedule: { kind: 'every', minutes: 15 },
    note: longNote,
  })
  await builderRow.hover()
  await builderRow.getByRole('button', { name: 'builder 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑 Agent' }).click()
  const longRow = page.locator('[data-team-member-reminders] li').first()
  await longRow.getByRole('button', { name: '展开全文' }).waitFor()
  const longNoteBox = longRow.locator('[data-reminder-note]')
  const folded = await longNoteBox.evaluate(node => ({ client: node.clientHeight, scroll: node.scrollHeight }))
  expect(folded.scroll).toBeGreaterThan(folded.client + 1)
  expect(folded.client).toBeLessThanOrEqual(61)
  await settleAnimations(page)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-reminders-long.png'), fullPage: true })
  await longRow.getByRole('button', { name: '展开全文' }).click()
  await expect.poll(() => longRow.getByRole('button', { name: '收起' }).count()).toBe(1)
  const opened = await longNoteBox.evaluate(node => ({ client: node.clientHeight, scroll: node.scrollHeight }))
  expect(opened.client).toBeGreaterThan(folded.client)
  expect(opened.scroll).toBeLessThanOrEqual(opened.client + 1)
  // The narrow row keeps the withdraw control on its own line instead of pushing the
  // dialog past the viewport, and nothing inside the block scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  const longRowBox = await longRow.boundingBox()
  const longCancelBox = await longRow.getByRole('button', { name: `取消提醒 · ${longNote}` }).boundingBox()
  expect(longRowBox).not.toBeNull()
  expect(longCancelBox).not.toBeNull()
  expect(longRowBox!.x + longRowBox!.width).toBeLessThanOrEqual(390)
  expect(longCancelBox!.x + longCancelBox!.width).toBeLessThanOrEqual(longRowBox!.x + longRowBox!.width + 1)
  expect(await maxHorizontalScroll(page, '[data-team-member-reminders]')).toBe(0)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-reminders-long-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await longRow.getByRole('button', { name: `取消提醒 · ${longNote}` }).click()
  await expect.poll(() => reminderSection.textContent()).toContain('暂无生效中的提醒')
  await agentEditor.getByRole('button', { name: '关闭', exact: true }).click()

  // Row menus omit any clear-context entry: the Host recycles a Member's
  // generation at its wake boundary.
  await builderRow.hover()
  await builderRow.getByRole('button', { name: 'builder 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑 Agent' }).waitFor()
  expect(await page.getByRole('menuitem', { name: '从全新上下文开始' }).count()).toBe(0)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-row-menu-fresh-only.png'), fullPage: true })
  await page.keyboard.press('Escape')
  await expect.poll(() => page.locator('[role="menu"]').count()).toBe(0)

  const memberWorkspace = scaffold.ctx.workspaceRegistry.list()[0]!
  const memberStatuses = scaffold.ctx.agentTeam.members({ workspaceId: memberWorkspace.id })
  const builderMember = memberStatuses.find((status: { member: { handle: string } }) => status.member.handle === 'builder')!
  const builderAgent = scaffold.ctx.agents.get(builderMember.member.sessionId)!

  // Opening an Agent card keeps Team mode mounted and swaps only the right pane:
  // the shipped root renders the Member Session's blank-session hero composer
  // with the workspace and `team-member` preset chips.
  // The Human's own session is staged first so the embedded view has a return
  // target.
  await brandButton.click()
  await expect.poll(() => scaffold.ctx.sessions.list().length).toBeGreaterThanOrEqual(3)
  await builderRow.getByRole('button', { name: '打开 builder 的会话' }).click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.agentTeamMode ?? null)).toBe('team')
  await expect.poll(() => page.locator('[data-team-project]').count()).toBe(0)
  // The Team manages no member-session input surface; only the shipped composer
  // is asserted.
  const memberInput = page.locator('[data-composer-input][contenteditable="true"]')
  await expect.poll(() => memberInput.count()).toBe(1)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-session-composer.png'), fullPage: true })

  await expect.poll(() => page.evaluate(() => ({
    project: document.querySelectorAll('[data-team-project]').length,
    mode: document.documentElement.dataset.agentTeamMode ?? null,
  })), { timeout: 10_000 }).toEqual({ project: 0, mode: 'team' })
  await expect.poll(() => memberInput.isEnabled()).toBe(true)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-session-live.png'), fullPage: true })
  // Host side: the Member is still bound to its original Session id.
  const liveStatuses = scaffold.ctx.agentTeam.members({ workspaceId: memberWorkspace.id })
  const liveBuilder = liveStatuses.find((status: { member: { handle: string } }) => status.member.handle === 'builder')!
  expect(liveBuilder.member.sessionId).toBe(builderMember.member.sessionId)
  expect(scaffold.ctx.workspaceRegistry.archivedSessionIds).not.toContain(builderMember.member.sessionId)

  // A plain prompt through the shipped composer lands on the Member's live
  // Session.
  await memberInput.click()
  await page.keyboard.type('member session hello')
  await page.keyboard.press('Enter')
  const isPlainMemberPrompt = (event: ReturnType<typeof builderAgent.session.snapshotEvents>[number]): boolean => event.type === 'user/message'
    && event.data.source.kind === 'user'
    && event.data.content.some(block => block.type === 'text' && block.text === 'member session hello')
  await expect.poll(() => builderAgent.session.snapshotEvents().some(isPlainMemberPrompt)).toBe(true)
  await builderAgent.whenIdle()
  await expect.poll(() => page.locator('[class*="agentRow"]').count()).toBeGreaterThan(0)
  // The single highlight sits on the selected Agent card, not on the workspace
  // overview row.
  await expect.poll(() => teamCurrentPage.count()).toBe(1)
  await expect.poll(() => teamCurrentPage.getAttribute('aria-label')).toBe('打开 builder 的会话')
  await expect.poll(() => page.getByRole('button', { name: '# delivery' }).count()).toBe(1)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-session-dm.png'), fullPage: true })
  await builderRow.hover()
  await builderRow.getByRole('button', { name: 'builder 的操作' }).click()
  await page.getByRole('menuitem', { name: '编辑 Agent' }).waitFor()
  await expect.poll(() => page.evaluate(() => {
    const el = document.querySelector('[data-slot="sidebar.workspaces"] [aria-current="page"]')
    return el === null ? 'missing' : getComputedStyle(el).backgroundColor
  })).toBe('rgba(0, 0, 0, 0)')
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-session-dm-row-menu.png'), fullPage: true })
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI04_SHOTS, 'agent-session-dm-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.getByRole('button', { name: '# delivery' }).click()
  await page.getByRole('heading', { name: '# delivery' }).waitFor()
  await expect.poll(() => page.locator('[data-team-project]').count()).toBe(1)
  return { shippedRowRadius }
}

async function sendProjectMessages(page: Page, shippedRowRadius: string) {
  await page.getByText('主对话还没有内容', { exact: true }).waitFor()
  await page.screenshot({ path: join(UI02_SHOTS, 'sidebar-projects.png'), fullPage: true })
  await page.screenshot({ path: join(UI01_SHOTS, 'empty-project.png'), fullPage: true })
  const projectComposer = page.getByRole('textbox', { name: '消息内容' })
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('消息内容')
  await page.getByRole('tab', { name: '看板' }).focus()
  const idleComposerBorder = await page.locator('[data-team-composer]').evaluate(element => {
    const style = getComputedStyle(element)
    return `${style.borderColor} ${style.boxShadow}`
  })
  await projectComposer.click()
  expect(await page.locator('[data-team-composer]').evaluate(element => {
    const style = getComputedStyle(element)
    return `${style.borderColor} ${style.boxShadow}`
  })).toBe(idleComposerBorder)
  await projectComposer.fill('请协作完成验收 @')
  // The menu surface token is translucent, so the popup must blur what is behind
  // it to stay legible. Radii are read from the running `--dsw-radius-*` tiers
  // (lg surface, md rows).
  const menuSurface = await page.getByRole('listbox', { name: '提及成员建议' }).evaluate(element => {
    const style = getComputedStyle(element)
    const firstRow = element.querySelector('[role="option"]')
    return {
      blur: style.backdropFilter,
      fill: style.backgroundColor,
      radius: style.borderTopLeftRadius,
      rowRadius: firstRow === null ? '' : getComputedStyle(firstRow).borderTopLeftRadius,
      surfaceTier: getComputedStyle(document.documentElement).getPropertyValue('--dsw-radius-lg').trim() || '16px',
    }
  })
  expect(menuSurface.blur).toContain('blur')
  expect(menuSurface.fill).toContain('rgba(')
  expect(menuSurface.radius).toBe(menuSurface.surfaceTier)
  expect(menuSurface.rowRadius).toBe(shippedRowRadius)
  // Each row states its relation to this Project on `data-mention-group`; only a
  // Member the Project does not carry is dimmed (the 'other' group).
  const projectMentionRows = await page.getByRole('listbox', { name: '提及成员建议' })
    .evaluate((element: Element) => [...element.querySelectorAll('[role="option"][data-mention-group]')].map(row => ({
      group: row.getAttribute('data-mention-group') ?? '',
      inside: row.getAttribute('data-mention-inside') ?? '',
      text: row.textContent ?? '',
    })))
  expect(projectMentionRows.length).toBeGreaterThan(1)
  // Every candidate already takes part in this Project, so none is dimmed; the
  // outside group is driven by the ramp case and the component spec.
  for (const row of projectMentionRows) {
    expect(row.inside).toBe(String(row.group !== 'other'))
    expect(row.text).not.toContain('需确认')
  }
  expect([...new Set(projectMentionRows.map(row => row.inside))]).toEqual(['true'])
  await page.getByRole('option', { name: /@builder/ }).click()
  await page.screenshot({ path: join(UI04_SHOTS, 'mention-menu-selected.png'), fullPage: true })
  const startToggle = page.getByRole('button', { name: '讨论/任务' })
  await expect.poll(() => startToggle.getAttribute('aria-pressed')).toBe('false')
  await startToggle.focus()
  await page.keyboard.press('Space')
  await expect.poll(() => startToggle.getAttribute('aria-pressed')).toBe('true')
  // The pressed state must be visible on its own: primary fill, unchanged by hover.
  const pressedFill = await startToggle.evaluate(element => getComputedStyle(element).backgroundColor)
  await startToggle.hover()
  expect(await startToggle.evaluate(element => getComputedStyle(element).backgroundColor)).toBe(pressedFill)
  await page.screenshot({ path: join(UI04_SHOTS, 'thread-start-pressed.png'), fullPage: true })
  // The label stays at every width; the narrow branch tightens the toolbar gaps.
  // Runs in the settled collapsed layout.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-sidebar-collapsed="true"]').waitFor()
  await expect.poll(async () => (await page.locator('[data-team-project]').boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(330)
  // The pill's accessible name is its label text, which the role locator above
  // already resolves; the pressed state is what must stay explicit.
  expect(await startToggle.getAttribute('aria-pressed')).toBe('true')
  const modeLabel = (element: Element) => {
    const label = element.querySelector('[class*="asTaskLabel"]')
    const toolbar = element.closest('[class*="toolbar"]')
    return {
      display: label === null ? 'missing' : getComputedStyle(label).display,
      gap: toolbar === null ? 'missing' : getComputedStyle(toolbar).gap,
    }
  }
  const narrow = await startToggle.evaluate(modeLabel)
  expect(narrow.display).not.toBe('none')
  expect(narrow.display).not.toBe('missing')
  expect(narrow.gap).toBe('8px')
  await page.setViewportSize({ width: 1440, height: 960 })
  const wide = await startToggle.evaluate(modeLabel)
  expect(wide.display).not.toBe('none')
  expect(wide.display).not.toBe('missing')
  expect(wide.gap).toBe('12px')
  // The checked 作为任务 turns the send into a Task; the mention rides along.
  await page.getByRole('checkbox', { name: '作为任务' }).check()
  await page.getByRole('button', { name: '发送' }).click()
  await page.getByRole('tab', { name: '看板' }).waitFor()
  await expect.poll(() => page.getByRole('tab', { name: '看板' }).getAttribute('aria-selected')).toBe('true')
  const committedTask = page.getByRole('button', { name: '打开 Task #1', exact: true })
  await committedTask.waitFor()
  await page.getByRole('tab', { name: '主对话' }).click()
  await expect.poll(() => startToggle.getAttribute('aria-pressed')).toBe('false')
  await expect.poll(() => page.getByRole('textbox', { name: '消息内容' }).inputValue()).toBe('')
  await page.getByRole('button', { name: '发送', exact: true }).waitFor()

  // A hand-typed handle is delivered like a menu pick, so the notify row reports
  // it and follows the text when it is deleted.
  await projectComposer.fill('再确认一次 @reviewer')
  await expect.poll(() => page.getByText(/将通知/).textContent()).toContain('@reviewer')
  await page.screenshot({ path: join(UI04_SHOTS, 'mention-typed-notify.png'), fullPage: true })
  await projectComposer.fill('')
  await expect.poll(() => page.getByText(/将通知/).count()).toBe(0)

  // The composer picks no @all at version 2: the menu is proven live by a real
  // handle's row, and '@a' — which prefixes "all" and no handle here — then
  // matches nothing.
  await projectComposer.fill('全员同步 @r')
  await page.getByRole('option', { name: /@reviewer/ }).waitFor()
  await projectComposer.fill('全员同步 @a')
  await expect.poll(() => page.getByRole('option').count()).toBe(0)
  await projectComposer.fill('')
  // A plain post with the same words stays a Main stream message: no Thread is
  // opened, so the stream article carries it without a card.
  await projectComposer.fill('全员同步，今天截止')
  await page.getByRole('button', { name: '发送' }).click()
  const allMessage = page.locator('[data-team-project] article').filter({ hasText: '全员同步' })
  await allMessage.waitFor()
  expect((await allMessage.textContent())?.includes('全员同步，今天截止')).toBe(true)

  // Only refs the Host resolves become links; unknown UUID-shaped task refs and
  // non-UUID `project:` prose stay literal.
  await projectComposer.fill('请复核 task:c0ffee00-1234-4c05-8a9e-6f2b1c9d7e21 与 project:engineering 的口径')
  await page.getByRole('button', { name: '发送' }).click()
  const refMessage = page.locator('[data-team-project] article').filter({ hasText: '请复核' })
  await refMessage.waitFor()
  expect(await refMessage.getByRole('button', { name: /task:c0ffee00|project:engineering/ }).count()).toBe(0)
  await expect.poll(() => refMessage.textContent()).toContain('task:c0ffee00-1234-4c05-8a9e-6f2b1c9d7e21')
  expect(await refMessage.textContent()).toContain('project:engineering')
  await page.screenshot({ path: join(UI04_SHOTS, 'message-ref-linkify.png'), fullPage: true })

  // A body past the character threshold starts clamped behind 展开全文, expands in
  // place under an alpha fade, and collapses via the same control.
  const longBody = '这是一条超长验收消息。'.repeat(60)
  await projectComposer.fill(longBody)
  await page.getByRole('button', { name: '发送' }).click()
  const longMessage = page.locator('[data-team-project] article').filter({ hasText: '这是一条超长验收消息' })
  await longMessage.waitFor()
  const expandControl = longMessage.getByRole('button', { name: '展开全文' })
  await expandControl.waitFor()
  expect(await expandControl.getAttribute('aria-expanded')).toBe('false')
  await page.screenshot({ path: join(UI04_SHOTS, 'message-clamp-preview.png'), fullPage: true })
  await expandControl.focus()
  await page.keyboard.press('Enter')
  const collapseControl = longMessage.getByRole('button', { name: '收起' })
  await collapseControl.waitFor()
  expect(await collapseControl.getAttribute('aria-expanded')).toBe('true')
  expect(await longMessage.locator('[class*="messageClamp"]').count()).toBe(0)
  await page.screenshot({ path: join(UI04_SHOTS, 'message-clamp-expanded.png'), fullPage: true })
  await collapseControl.click()
  await expect.poll(() => longMessage.locator('[class*="messageClamp"]').count()).toBe(1)
  await expect.poll(async () => await longMessage.getByRole('button', { name: '展开全文' }).getAttribute('aria-expanded')).toBe('false')
  await page.setViewportSize({ width: 390, height: 844 })
  const narrowClamp = longMessage.locator('[class*="messageClamp"]')
  await page.locator('[data-sidebar-collapsed="true"]').waitFor()
  await expect.poll(async () => (await narrowClamp.boundingBox())?.x ?? 999).toBeGreaterThanOrEqual(0)
  await expect.poll(async () => {
    const box = await narrowClamp.boundingBox()
    return box === null ? 999 : box.x + box.width
  }).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI04_SHOTS, 'message-clamp-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  return { projectComposer, refMessage, startToggle }
}

async function uploadProjectAttachments(page: Page, projectComposer: Locator, refMessage: Locator) {
  // The "+" picker takes real files, chips confirm the selection, and the sent
  // message renders the thumbnail from the Host cache.
  // A screenshot-sized PNG, so thumbnails and zoom show real scaling.
  const pngBytes = await readFile(join(UI02_SHOTS, 'sidebar-projects.png'))
  const uploadPath = join(BROWSER_ARTIFACTS, 'upload-fixture.png')
  await writeFile(uploadPath, pngBytes)
  // The "+" control must open the real file picker (not a command menu).
  const pickerPromise = page.waitForEvent('filechooser', { timeout: 5000 })
  await page.getByRole('button', { name: '添加附件' }).click()
  await pickerPromise
  await page.locator('[data-team-composer] input[type="file"]').setInputFiles([{ name: '验收截图.png', mimeType: 'image/png', buffer: pngBytes }])
  await page.getByText('验收截图.png').waitFor()

  // Dragging a file onto the composer is the same intake as the picker: the
  // composer states what releasing does, then takes the file instead of letting
  // the browser navigate to it.
  const dragging = await page.evaluate(() => {
    const target = document.querySelector('[data-team-composer]')
    if (target === null) throw new Error('the Team composer is not on screen')
    const canvas = document.createElement('canvas')
    canvas.width = 4
    canvas.height = 4
    const painted = canvas.getContext('2d')
    painted!.fillStyle = '#f59e0b'
    painted!.fillRect(0, 0, 4, 4)
    return new Promise<boolean>(resolve => {
      canvas.toBlob(blob => {
        const transfer = new DataTransfer()
        transfer.items.add(new File([blob!], '拖进来的截图.png', { type: 'image/png' }))
        const fire = (type: string): boolean => target.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }))
        fire('dragenter')
        resolve(fire('dragover') === false)
      }, 'image/png')
    })
  })
  // A drag the composer accepts cancels the default, which is what stops the tab
  // from opening the file.
  expect(dragging).toBe(true)
  await page.getByText('松开即可把文件加进这条消息').waitFor()
  const dropped = await page.evaluate(() => {
    const target = document.querySelector('[data-team-composer]')
    if (target === null) throw new Error('the Team composer is not on screen')
    const transfer = new DataTransfer()
    transfer.items.add(new File(['dropped'], '拖进来的截图.png', { type: 'image/png' }))
    return target.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true })) === false
  })
  expect(dropped).toBe(true)
  await page.getByText('拖进来的截图.png').waitFor()
  await page.screenshot({ path: join(UI04_SHOTS, 'composer-drop-chip.png'), fullPage: true })
  await page.getByRole('button', { name: '移除 拖进来的截图.png' }).click()
  await expect.poll(async () => await page.getByText('拖进来的截图.png').count()).toBe(0)

  await projectComposer.fill('这是带附件的验收消息')
  await page.screenshot({ path: join(UI04_SHOTS, 'composer-attachment-chip.png'), fullPage: true })
  await page.getByRole('button', { name: '发送' }).click()
  // One text column and no hover layer in Project feed rows; that language
  // belongs to the Thread.
  const projectRows = page.locator('[data-team-project] article')
  await expect.poll(() => projectRows.count()).toBeGreaterThanOrEqual(2)
  const projectColumns = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-team-project] article')]
    const columnOf = (row: Element): number => {
      const body = row.querySelector('[class*="messageBody"]')
      return body === null ? -1 : Math.round(body.getBoundingClientRect().left)
    }
    return {
      columns: [...new Set(rows.map(columnOf))],
      sides: rows.filter(row => row.hasAttribute('data-side')).length,
      cards: document.querySelectorAll('[data-team-project] [data-message-card]').length,
      seats: document.querySelectorAll('[data-team-project] [data-card-time]').length,
    }
  })
  expect(projectColumns.columns.length).toBe(1)
  expect(projectColumns.sides).toBe(0)
  // The Main stream shows each row's actions card unconditionally, so the
  // invariant is one card per row, never more.
  expect(projectColumns.cards).toBe(await projectRows.count())
  expect(projectColumns.seats).toBe(0)
  const feedRow = projectRows.filter({ hasText: '这是一条超长验收消息' }).first()
  await feedRow.hover()
  await settleAnimations(page)
  expect(await feedRow.evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)')

  const attachmentMessage = page.locator('[data-team-project] article').filter({ hasText: '这是带附件的验收消息' })
  await attachmentMessage.waitFor()
  await expect.poll(() => page.locator('[data-team-project] article img[src^="data:image/png"]').count()).toBeGreaterThanOrEqual(1)
  await expect.poll(() => page.getByText('验收截图.png', { exact: true }).count()).toBe(0)
  await page.screenshot({ path: join(UI04_SHOTS, 'message-attachment-thumbnail.png'), fullPage: true })
  await page.locator('[data-team-project] article img[src^="data:image/png"]').first().click()
  await page.getByRole('dialog').waitFor()
  await expect.poll(() => page.getByRole('dialog').locator('img').count()).toBe(1)
  await page.screenshot({ path: join(UI04_SHOTS, 'message-attachment-zoom.png'), fullPage: true })
  await page.keyboard.press('Escape')
  await expect.poll(() => page.getByRole('dialog').count()).toBe(0)

  // A real Chromium paste carrying an image file is intercepted before native
  // handling and joins the chip flow.
  await projectComposer.focus()
  await projectComposer.evaluate((el, bytes) => {
    const file = new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' })
    const data = new DataTransfer()
    data.items.add(file)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, [...pngBytes])
  await page.getByText('image.png').first().waitFor()
  await projectComposer.fill('这是粘贴上传的截图')
  await page.getByRole('button', { name: '发送' }).click()
  const pastedMessage = page.locator('[data-team-project] article').filter({ hasText: '这是粘贴上传的截图' })
  await pastedMessage.waitFor()
  await expect.poll(() => pastedMessage.locator('img[src^="data:image/png"]').count()).toBeGreaterThanOrEqual(1)

  // Unresolvable refs stay plain text without horizontal overflow at narrow
  // width.
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await refMessage.getByRole('button', { name: /task:c0ffee00|project:engineering/ }).count()).toBe(0)
  expect((await refMessage.textContent())?.includes('task:c0ffee00-1234-4c05-8a9e-6f2b1c9d7e21')).toBe(true)
  await page.screenshot({ path: join(UI04_SHOTS, 'message-ref-linkify-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI04_SHOTS, 'message-attachment-thumbnail-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  return pngBytes
}

async function inspectProjectLayoutAndStartDiscussion(page: Page, projectComposer: Locator, startToggle: Locator) {
  // Stacked bands: header, feed stage (one child holding timeline and composer),
  // composer.
  const projectGeometry = await page.locator('[data-team-project]').evaluate(element => {
    const children = [...element.children].map(child => child.getBoundingClientRect())
    return children.map(rect => ({ top: rect.top, bottom: rect.bottom, height: rect.height }))
  })
  expect(projectGeometry).toHaveLength(2)
  expect(projectGeometry[0]!.bottom).toBeLessThanOrEqual(projectGeometry[1]!.top + 1)
  expect(projectGeometry[1]!.height).toBeGreaterThan(200)
  // The header band sits near the pane's left edge while entry rows stay in the
  // centred reading column; the tab strip takes the band's edge.
  const projectColumnEdges = await page.evaluate(() => {
    const root = document.querySelector('[data-team-project]')
    const round = (value: number) => Math.round(value)
    const box = (node: Element | null) => node === null ? null : round(node.getBoundingClientRect().x)
    return {
      pane: root === null || root === undefined ? null : round(root.getBoundingClientRect().x),
      header: box(root?.querySelector('header')),
      tabs: box(root?.querySelector('[role="tablist"]')),
      entry: box(root?.querySelector('article [class*="messageBody"]')),
    }
  })
  expect(projectColumnEdges.header).not.toBeNull()
  expect(projectColumnEdges.tabs).toBe(projectColumnEdges.header)
  expect(projectColumnEdges.header! - projectColumnEdges.pane!).toBeLessThanOrEqual(32)
  expect(projectColumnEdges.entry).toBeGreaterThan(projectColumnEdges.header!)
  // Shipped session header shape: one identity row (title with the description
  // beside it) and the tab strip beneath, its 2px bar on the band's closing rule.
  // The description shares the title's line so the band height does not depend on
  // it.
  const projectBand = await page.evaluate(() => {
    const round = (value: number) => Math.round(value)
    const root = document.querySelector('[data-team-project]')
    const band = root?.querySelector('[class*="surfaceHeader"]')
    const title = root?.querySelector('h1')
    const description = root?.querySelector('h1 + p')
    const strip = root?.querySelector('[role="tablist"]')
    const active = strip?.querySelector('[aria-selected="true"]')
    if (band === null || band === undefined || title === null || title === undefined
      || strip === null || strip === undefined || active === null || active === undefined) return null
    const strip$ = strip.getBoundingClientRect()
    const bar = getComputedStyle(active, '::after')
    return {
      bandHeight: round(band.getBoundingClientRect().height),
      titleBottom: round(title.getBoundingClientRect().bottom),
      descriptionTop: description === null || description === undefined ? null : round(description.getBoundingClientRect().top),
      descriptionLines: description === null || description === undefined ? 0 : round(description.getBoundingClientRect().height / parseFloat(getComputedStyle(description).lineHeight)),
      stripBottom: round(strip$.bottom),
      ruleBottom: round(band.getBoundingClientRect().bottom),
      barColor: bar.backgroundColor,
      backRows: root === null ? -1 : [...root.querySelectorAll('button')].filter(node => (node.textContent ?? '').includes('返回项目列表')).length,
    }
  })
  expect(projectBand).not.toBeNull()
  expect(Math.abs(projectBand!.stripBottom - projectBand!.ruleBottom)).toBeLessThanOrEqual(1)
  expect(projectBand!.descriptionLines).toBe(1)
  expect(projectBand!.backRows).toBe(0)
  expect(projectBand!.descriptionTop).toBeLessThan(projectBand!.titleBottom)
  expect(projectBand!.barColor).not.toBe('rgba(0, 0, 0, 0)')
  // One 76px band at the shipped header's top inset.
  expect(projectBand!.bandHeight).toBeLessThanOrEqual(80)
  // The feed reads the shared conversation surface's seat declaration off the
  // Project root (custom properties inherit, never re-resolve there). The face is
  // measured too, since a fallback equal to the declaration would satisfy it.
  const projectSeat = await page.evaluate(() => {
    const root = document.querySelector('[data-team-project]')
    const face = document.querySelector('[data-team-project] article [class*="messageIdentity"], [data-team-project] article [class*="messageIdentityImage"]')
    return {
      declared: root === null ? null : getComputedStyle(root).getPropertyValue('--team-identity-seat').trim(),
      face: face === null ? null : Math.round(face.getBoundingClientRect().width),
    }
  })
  expect(projectSeat.declared).toBe('34px')
  expect(projectSeat.face).toBe(34)
  await page.screenshot({ path: join(UI01_SHOTS, 'desktop-project.png'), fullPage: true })
  await expect.poll(async () => await page.getByRole('button', { name: '管理成员' }).count()).toBe(0)
  await expect.poll(async () => await page.getByRole('dialog', { name: '项目成员' }).count()).toBe(0)
  await page.screenshot({ path: join(UI04_SHOTS, 'project-members-retired.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  const narrowProjectFrame = page.locator('[data-sidebar-collapsed="true"]')
  await narrowProjectFrame.waitFor()
  await expect.poll(async () => await visibleSidebarWidth(page)).toBeLessThanOrEqual(56)
  await expect.poll(async () => (await page.locator('[data-team-project]').boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(330)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI04_SHOTS, 'narrow-project.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })

  await startToggle.click()
  await projectComposer.fill('这是一条不作为任务的讨论')
  await page.getByRole('button', { name: '发送' }).click()
}

async function openAndResizeDiscussionPanel(page: Page, scaffold: WebScaffold) {
  const tasklessCard = page.getByRole('button', { name: /^打开讨论：这是一条不作为任务的讨论/ })
  await tasklessCard.waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  const tasklessProjectFrame = page.locator('[data-sidebar-collapsed="true"]')
  await tasklessProjectFrame.waitFor()
  await expect.poll(async () => await visibleSidebarWidth(page)).toBeLessThanOrEqual(56)
  await expect.poll(async () => (await page.locator('[data-team-project]').boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(330)
  await tasklessCard.click()
  // A taskless discussion opens beside its feed; the Project page, timeline, and
  // the discussion's door stay.
  const panel = page.locator('[data-team-panel]')
  await panel.waitFor()
  const discussionPanelRef = await panel.getAttribute('data-team-panel')
  await expect.poll(async () => await page.getByRole('heading', { name: '# delivery' }).count()).toBe(1)
  await expect.poll(async () => await page.locator('[data-team-project]').count()).toBe(1)
  // A Task derived from this discussion is the panel's other door: opening it
  // covers the Project face, and Back restores the panel the reader left open.
  const panelWorkspace = scaffold.ctx.workspaceRegistry.list()[0]!
  const panelProjectRef = scaffold.ctx.agentTeam.view({ workspaceId: panelWorkspace.id })
    .projects.find((project: { name: string }) => project.name === 'delivery')!.projectRef
  const derivedStart = await scaffold.ctx.agentTeam.startThread({
    requestId: 'm2-04-panel-derived-task' as never,
    workspaceId: panelWorkspace.id,
    projectRef: panelProjectRef,
    kind: 'task',
    body: '由讨论派生的 Task',
    sourceThreadRefs: [discussionPanelRef as never],
  })
  if (derivedStart.kind !== 'committed') throw new Error(`derived Task was rejected: ${derivedStart.kind}`)
  const derivedNumber = scaffold.ctx.agentTeam.view({ workspaceId: panelWorkspace.id })
    .taskNumbers.find((entry: { taskRef: string }) => entry.taskRef === derivedStart.task!.taskRef)!.taskNumber
  // Creation reaches the discussion's projection on its next read, not through a
  // fact on the open panel; reopen the card as a reader arriving later would.
  await page.getByRole('button', { name: '关闭讨论' }).click()
  await expect.poll(async () => await page.locator('[data-team-panel]').count()).toBe(0)
  await tasklessCard.click()
  await panel.waitFor()
  const derivedCard = panel.getByRole('button', { name: new RegExp(`^打开 Task #${derivedNumber}：`) })
  await derivedCard.waitFor()
  // A Task card names who holds it: the Human started this one, so card and accessible name both say so in the second
  // person, and the face beside the words is the owner's own.
  expect(await derivedCard.textContent()).toContain('你负责')
  expect(await derivedCard.getAttribute('aria-label')).toContain('你负责')
  expect(await derivedCard.locator('[data-team-owner]').count()).toBe(1)
  await derivedCard.click()
  await page.getByRole('heading', { name: `Task #${derivedNumber}` }).waitFor()
  await expect.poll(async () => await page.locator('[data-team-panel]').count()).toBe(0)
  await page.getByRole('button', { name: '返回项目' }).click()
  await panel.waitFor()
  await expect.poll(async () => await panel.getAttribute('data-team-panel')).toBe(discussionPanelRef)
  // A discussion has no acceptance control; the feed beside it holds a Task's
  // door.
  expect(await panel.getByRole('button', { name: '验收' }).count()).toBe(0)
  const promote = page.getByRole('button', { name: '转为 Task' })
  await promote.waitFor()
  // At 390px the panel covers the feed and neither overflows. The band keeps its
  // own width (the panel must not reserve a column there); it is measured against
  // the surface because a clipped surface hides this from page-level overflow
  // checks.
  await expect.poll(async () => Math.round((await panel.boundingBox())?.width ?? 0))
    .toBeGreaterThanOrEqual(Math.round((await page.locator('[data-team-project]').boundingBox())?.width ?? 0) - 2)
  const narrowBand = await page.evaluate(() => {
    const box = (node: Element | null | undefined) => node?.getBoundingClientRect()
    const surface = box(document.querySelector('[data-team-project]'))
    const headerRow = box(document.querySelector('[data-team-project] [class*="headerRow"]'))
    if (surface === undefined || headerRow === undefined) return null
    return { surfaceWidth: Math.round(surface.width), headerRowWidth: Math.round(headerRow.width) }
  })
  expect(narrowBand).not.toBeNull()
  expect(narrowBand!.headerRowWidth).toBe(narrowBand!.surfaceWidth - 24)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI04_SHOTS, 'taskless-panel-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  // At desktop width the panel opens right of the feed without overlap, leaving a
  // readable reading column.
  const panelSplit = await page.evaluate(() => {
    const round = (value: number) => Math.round(value)
    const panelBox = document.querySelector('[data-team-panel]')?.getBoundingClientRect()
    const timelineBox = document.querySelector('[data-team-project] section[aria-label]')?.getBoundingClientRect()
    return panelBox === undefined || timelineBox === undefined ? null : {
      panelLeft: round(panelBox.left), panelWidth: round(panelBox.width),
      timelineRight: round(timelineBox.right), timelineWidth: round(timelineBox.width),
    }
  })
  expect(panelSplit).not.toBeNull()
  expect(panelSplit!.timelineRight).toBeLessThanOrEqual(panelSplit!.panelLeft + 1)
  expect(panelSplit!.timelineWidth).toBeGreaterThanOrEqual(520)
  // The panel head shares the band's identity row (same top and height) and its
  // foot the composer's line; each is an equation between boxes measured in one
  // render.
  const bandEdges = await page.evaluate(() => {
    const box = (node: Element | null | undefined) => node?.getBoundingClientRect()
    const surface = box(document.querySelector('[data-team-project]'))
    const headerRow = box(document.querySelector('[data-team-project] [class*="headerRow"]'))
    const panel = box(document.querySelector('[data-team-panel]'))
    const panelHead = box(document.querySelector('[data-team-panel] [class*="panelHead"]'))
    const panelFoot = box(document.querySelector('[data-team-panel] [data-team-composer]'))
    const feedFoot = box(document.querySelector('[data-team-project] [data-panel] [data-team-composer]'))
    if (surface === undefined || headerRow === undefined || panel === undefined || panelHead === undefined) return null
    return {
      surfaceTop: Math.round(surface.top), surfaceBottom: Math.round(surface.bottom),
      panelTop: Math.round(panel.top), panelBottom: Math.round(panel.bottom),
      headerRowTop: Math.round(headerRow.top), headerRowHeight: Math.round(headerRow.height),
      panelHeadTop: Math.round(panelHead.top), panelHeadHeight: Math.round(panelHead.height),
      panelFootBottom: panelFoot === undefined ? null : Math.round(panelFoot.bottom),
      feedFootBottom: feedFoot === undefined ? null : Math.round(feedFoot.bottom),
    }
  })
  expect(bandEdges).not.toBeNull()
  expect(bandEdges!.panelTop).toBe(bandEdges!.surfaceTop)
  expect(bandEdges!.panelBottom).toBe(bandEdges!.surfaceBottom)
  expect(bandEdges!.panelHeadTop).toBe(bandEdges!.headerRowTop)
  expect(bandEdges!.panelHeadHeight).toBe(bandEdges!.headerRowHeight)
  expect(bandEdges!.panelFootBottom).toBe(bandEdges!.feedFootBottom)
  // The seam is a separator control; a drag re-seats the panel while the feed
  // gives up exactly what it takes.
  const handle = page.locator('[data-team-panel-handle]')
  await handle.waitFor()
  expect(await handle.getAttribute('role')).toBe('separator')
  const seam = async (): Promise<{ panel: number, feed: number }> => await page.evaluate(() => {
    const box = (node: Element | null | undefined) => node?.getBoundingClientRect()
    const panel = box(document.querySelector('[data-team-panel]'))
    const feed = box(document.querySelector('[data-team-project] [data-panel] section[aria-label]'))
    return { panel: Math.round(panel?.width ?? 0), feed: Math.round(feed?.width ?? 0) }
  })
  const before = await seam()
  const handleBox = await handle.boundingBox()
  expect(handleBox).not.toBeNull()
  await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + 200)
  await page.mouse.down()
  await page.mouse.move(handleBox!.x + handleBox!.width / 2 - 40, handleBox!.y + 200)
  await page.mouse.move(handleBox!.x + handleBox!.width / 2 - 120, handleBox!.y + 200)
  await page.mouse.up()
  await expect.poll(async () => (await seam()).panel).toBeGreaterThan(before.panel + 100)
  const dragged = await seam()
  expect(Math.abs((before.panel + before.feed) - (dragged.panel + dragged.feed))).toBeLessThanOrEqual(2)
  await page.screenshot({ path: join(UI04_SHOTS, 'taskless-panel-resized.png'), fullPage: true })
  // The seat survives reload and is reachable by keyboard. The stored seat is the
  // clamped integer; the painted box may differ by its border, hence the
  // tolerance.
  const storedWidth = await page.evaluate(() => Number(localStorage.getItem('dsh.agent-team.panel-width.v1')))
  expect(Math.abs(storedWidth - dragged.panel)).toBeLessThanOrEqual(1)
  await page.reload()
  await page.locator('[data-team-project]').first().waitFor()
  const reopened = page.getByRole('button', { name: /^打开讨论：这是一条不作为任务的讨论/ })
  await reopened.click()
  await page.locator('[data-team-panel]').waitFor()
  await expect.poll(async () => (await seam()).panel).toBe(dragged.panel)
  await page.locator('[data-team-panel-handle]').focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await seam()).panel).toBeLessThan(dragged.panel)
  // The panel's Messages carry the Thread page's hover card: copy and quote.
  const panelRow = page.locator('[data-team-panel] article').first()
  await panelRow.hover()
  await settleAnimations(page)
  const panelCard = panelRow.locator('[data-message-card]')
  await expect.poll(() => panelCard.evaluate(element => getComputedStyle(element).opacity)).toBe('1')
  // It hangs off the Message's own top-right corner here too — the panel is a narrower seat, not a different card language,
  // so the same anchoring holds and its lower edge still stops 2px above this Message's first line.
  const panelCardPlacement = await panelRow.evaluate(element => {
    const card = element.querySelector('[data-message-card]')!
    const cardBox = card.getBoundingClientRect()
    const rowBox = element.getBoundingClientRect()
    const body = element.querySelector('[class*="messageBody"]')!
    return {
      cardPosition: getComputedStyle(card).position,
      cardTop: getComputedStyle(card).top,
      riseAboveRow: Math.round(rowBox.top - cardBox.top),
      clearanceAboveWords: Math.round(
        (body.querySelector('[class*="nameRow"]')?.nextElementSibling ?? body).getBoundingClientRect().top - cardBox.bottom,
      ),
      gapToRowEdge: Math.round(cardBox.right - rowBox.right),
    }
  })
  expect(panelCardPlacement.cardPosition).toBe('absolute')
  expect(panelCardPlacement.riseAboveRow).toBe(0)
  // The same anchoring as the Thread page: never above its own row, never on the words it acts on.
  expect(panelCardPlacement.clearanceAboveWords).toBeGreaterThanOrEqual(2)
  expect(Math.abs(panelCardPlacement.gapToRowEdge)).toBeLessThanOrEqual(1)
  await panelCard.locator('[data-quote-message]').click()
  const replyBanner = page.locator('[data-team-panel] [data-reply-banner]')
  await replyBanner.waitFor()
  await expect.poll(async () => await replyBanner.textContent()).toContain('引用')
  await page.getByRole('button', { name: '取消引用' }).click()
  await expect.poll(async () => await replyBanner.count()).toBe(0)
  await page.mouse.move(4, 4)
  await expect.poll(() => panelCard.evaluate(element => getComputedStyle(element).opacity)).toBe('0')
  await settleAnimations(page)
  await page.screenshot({ path: join(UI04_SHOTS, 'taskless-panel-desktop.png'), fullPage: true })
  await promote.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: /^Task #\d+$/ }).waitFor()
  await page.getByText('Human 为此讨论创建了 Task').waitFor()
  expect(await page.getByRole('button', { name: '转为 Task' }).count()).toBe(0)
  await page.getByRole('button', { name: '返回项目' }).click()
  await page.getByRole('heading', { name: '# delivery' }).waitFor()
  // Promotion ends the panel's job, so this Back lands on a bare Project.
  await expect.poll(async () => await page.locator('[data-team-panel]').count()).toBe(0)
}

async function switchProjectToTaskBoard(page: Page) {
  // The Project's two readings form one tab stop; arrow keys move selection with
  // focus.
  const feedTab = page.getByRole('tab', { name: '主对话' })
  const boardTab = page.getByRole('tab', { name: '看板' })
  await feedTab.waitFor()
  expect(await feedTab.getAttribute('aria-selected')).toBe('true')
  expect(await boardTab.getAttribute('tabindex')).toBe('-1')
  await feedTab.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => await boardTab.getAttribute('aria-selected')).toBe('true')
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent ?? '')).toBe('看板')
  await settleLayout(page)
  // The board is a full-content switch: four status columns, and no composer (a
  // status view has no send).
  const boardPanel = page.locator('[role="tabpanel"]')
  const boardHeadings = await boardPanel.locator('[class*="boardColumnHead"]').allTextContents()
  expect(boardHeadings.map(text => text.replace(/\d+$/, ''))).toEqual(['待处理', '进行中', '待验收', '已结束'])
  expect(await page.getByRole('textbox', { name: '消息内容' }).count()).toBe(0)
  const boardGeometry = await page.evaluate(() => {
    const round = (value: number) => Math.round(value)
    const scrollport = document.querySelector('[role="tabpanel"]')
    const columns = [...document.querySelectorAll('[role="tabpanel"] > div > div')].map(node => node.getBoundingClientRect())
    return {
      count: columns.length,
      tops: [...new Set(columns.map(box => round(box.top)))],
      widths: columns.map(box => round(box.width)),
      lefts: columns.map(box => round(box.left)),
      right: round(columns.at(-1)?.right ?? 0),
      scrollport: scrollport === null ? null : { left: round(scrollport.getBoundingClientRect().left), right: round(scrollport.getBoundingClientRect().right), width: round(scrollport.getBoundingClientRect().width) },
      pageWidth: document.documentElement.clientWidth,
    }
  })
  expect(boardGeometry.count).toBe(4)
  // Four equal columns: `flex: 1` with `min-width: 0` stops a wide card taking
  // room from its neighbours.
  expect(boardGeometry.tops).toHaveLength(1)
  expect(new Set(boardGeometry.widths).size).toBe(1)
  expect(boardGeometry.widths[0]).toBeGreaterThanOrEqual(150)
  // Columns span the content box rather than huddling at one edge.
  expect(boardGeometry.lefts[0]! - boardGeometry.scrollport!.left).toBeLessThanOrEqual(boardGeometry.lefts[1]! - boardGeometry.lefts[0]!)
  await page.screenshot({ path: join(UI04_SHOTS, 'project-board.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  // Four columns cannot fit 390px, so the board scrolls sideways and keeps cards
  // readable; squeezing would break titles to one character per line while still
  // passing an overflow check.
  const narrowBoard = await page.evaluate(() => {
    const round = (value: number) => Math.round(value)
    const track = document.querySelector('[role="tabpanel"] > div')
    const cards = [...document.querySelectorAll('[role="tabpanel"] button')].map(node => node.getBoundingClientRect())
    return {
      cardWidths: cards.map(box => round(box.width)),
      track: track === null ? null : {
        overflowX: getComputedStyle(track).overflowX,
        scrollWidth: round(track.scrollWidth),
        clientWidth: round(track.clientWidth),
      },
    }
  })
  expect(narrowBoard.cardWidths.length).toBeGreaterThanOrEqual(1)
  expect(Math.min(...narrowBoard.cardWidths)).toBeGreaterThanOrEqual(190)
  // The overflow lives in the track's own horizontal scroll, not the page;
  // `hidden` would clip the last columns with nothing to reach them.
  expect(narrowBoard.track!.overflowX).toBe('auto')
  expect(narrowBoard.track!.scrollWidth).toBeGreaterThan(narrowBoard.track!.clientWidth)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI04_SHOTS, 'narrow-project-board.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => await feedTab.getAttribute('aria-selected')).toBe('true')
  await expect.poll(async () => await page.getByRole('textbox', { name: '消息内容' }).count()).toBeGreaterThanOrEqual(1)
  await feedTab.focus()
  await page.keyboard.press('End')
  await expect.poll(async () => await page.getByRole('tab', { name: /^订阅/ }).getAttribute('aria-selected')).toBe('true')
  await page.keyboard.press('Home')
  await expect.poll(async () => await feedTab.getAttribute('aria-selected')).toBe('true')
  return { boardTab }
}

async function followTaskAndInviteReviewer(page: Page, scaffold: WebScaffold, boardTab: Locator) {
  const workspace = scaffold.ctx.workspaceRegistry.list()[0]!
  const projection = scaffold.ctx.agentTeam.view({ workspaceId: workspace.id })
  const task = projection.tasks[0]!
  const statuses = scaffold.ctx.agentTeam.members({ workspaceId: workspace.id })
  const builder = statuses.find((status: { member: { handle: string } }) => status.member.handle === 'builder')!
  const reviewer = statuses.find((status: { member: { handle: string } }) => status.member.handle === 'reviewer')!
  const agent = scaffold.ctx.agents.get(builder.member.sessionId)!
  const reviewerAgent = scaffold.ctx.agents.get(reviewer.member.sessionId)!
  expect(scaffold.ctx.agentTeam.inboxForAgent(agent, { workspaceId: workspace.id })).toMatchObject({
    totalUnreadCount: 1,
    totalDirectCount: 1,
    items: [expect.objectContaining({ task: expect.objectContaining({ taskRef: task.taskRef }), directCount: 1 })],
  })

  // The Human's own follow control on the Thread page: its pressed state is read
  // from the Host observation, and the write goes through the Human Remote. The
  // Thread was started by the Human, so it starts followed.
  await page.getByRole('tab', { name: '看板' }).click()
  await expect.poll(async () => await boardTab.getAttribute('aria-selected')).toBe('true')
  await taskEntryRow(page, 1).click()
  await page.getByRole('heading', { name: /Task #1/ }).waitFor()
  const followControl = page.getByRole('button', { name: '取消关注此 Thread' })
  await followControl.waitFor()
  expect(await followControl.getAttribute('aria-pressed')).toBe('true')
  // Uniformity as equations over one band, not an impression of the row: one height, one radius,
  // one inline inset, one outlined stroke, one step between the controls, and no two action
  // containers. The width of each control is deliberately absent — a label's length is content —
  // and so is every conditional control, since which of them may stand together is the Host's
  // answer about this Task, not a styling fact.
  const followedBand = (await actionBandGeometry(page))!
  expect(followedBand.bands).toBe(1)
  expect(followedBand.groups).toBe(2)
  expect(followedBand.heights).toEqual(['28px'])
  expect(followedBand.radii.length).toBe(1)
  expect(followedBand.insets).toEqual(['10px'])
  // Chromium rounds a `0.5px` border up to a whole pixel, so the value read back is `1px`; the
  // equation this holds is that every outlined control in the band reports the same one.
  expect(followedBand.outlineWidths).toEqual(['1px'])
  // Followed: the control's own on-state stroke joins the neutral one, so the band carries exactly
  // the two stroke colours a pressed control and an idle one take.
  expect(followedBand.outlineColors.length).toBe(2)
  expect(followedBand.outlineColors).toContain(await resolveAliasColor(page, '--dsw-alias-border-l3'))
  expect(followedBand.outlineColors).toContain(await resolveAliasColor(page, '--dsw-alias-button-ghost-active-border'))
  expect(followedBand.steps).toEqual(['6px'])
  expect(followedBand.labels).toContain('取消关注此 Thread')
  expect(followedBand.overflowing).toEqual([])
  // The pressed state is visible on its own: the followed control paints a fill the unfollowed one does
  // not, which is the one distinction the shipped outline variant does not draw. The pointer is parked
  // off the band first, so this reads the resting state rather than a hover wash.
  await page.mouse.move(4, 4)
  const followedFill = await followControl.evaluate(element => getComputedStyle(element).backgroundColor)
  expect(followedFill).not.toBe('rgba(0, 0, 0, 0)')
  const humanMemberId = scaffold.ctx.agentTeam.status().humanMemberId
  // One reply from a Project peer, ordinary (no mention) or a direct mention, written through the
  // Host exactly as an Agent writes it. Only the Inbox projection is asserted: the page's own
  // acknowledgement is covered by the open-onto-unread beat below, and an open Thread page
  // acknowledges arrivals durably, so the gate is read from the Project feed instead.
  const peerReply = async (label: string, mention: boolean): Promise<void> => {
    const read = await scaffold.ctx.agentTeam.readThreadForAgent(reviewerAgent, {
      requestId: `m2-06-follow-${label}-read` as never, workspaceId: workspace.id, taskRef: task.taskRef,
    })
    const reply = await scaffold.ctx.agentTeam.replyForAgent(reviewerAgent, {
      requestId: `m2-06-follow-${label}-reply` as never,
      workspaceId: workspace.id, taskRef: task.taskRef, body: mention ? `关注切换验收 ${label} @human` : `关注切换验收 ${label}`,
      baseRevision: read.thread.revision,
    })
    if (reply.kind !== 'committed') throw new Error(`follow-journey reply rejected: ${reply.kind}`)
  }
  const publishOrdinaryReply = (label: string) => peerReply(label, false)
  const publishDirectMention = (label: string) => peerReply(label, true)
  const humanUnread = () => (scaffold.ctx.agentTeam.inbox({ workspaceId: workspace.id }).items
    .find(item => item.task?.taskRef === task.taskRef)?.unreadCount ?? 0)
  const humanDirect = () => (scaffold.ctx.agentTeam.inbox({ workspaceId: workspace.id }).items
    .find(item => item.task?.taskRef === task.taskRef)?.directCount ?? 0)
  const leaveThread = async (): Promise<void> => {
    await page.getByRole('button', { name: '返回项目' }).click()
    await page.getByRole('heading', { name: '# delivery' }).waitFor()
    // The board is the only face that carries a Task's door, so every return lands on it.
    if (await page.getByRole('tab', { name: '看板' }).getAttribute('aria-selected') !== 'true') {
      await page.getByRole('tab', { name: '看板' }).click()
      await expect.poll(async () => await page.getByRole('tab', { name: '看板' }).getAttribute('aria-selected')).toBe('true')
    }
  }
  // The control is keyboard-reachable and states itself on the accessible name.
  await followControl.focus()
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-pressed'))).toBe('true')
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI04_SHOTS, 'thread-follow-control-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  // While the reader follows, one ordinary reply is their unread work.
  await leaveThread()
  await publishOrdinaryReply('follow-baseline')
  await expect.poll(humanUnread).toBe(1)
  // Unfollowing stops the ordinary updates from reaching the Human's Inbox, while a direct mention
  // still arrives: Attention decides what notifies a reader, not what they took part in.
  await taskEntryRow(page, 1).click()
  await page.getByRole('heading', { name: /Task #1/ }).waitFor()
  // Opening the Thread acknowledged the baseline reply, so the gate is measured from there.
  await expect.poll(humanUnread).toBe(0)
  await page.getByRole('button', { name: '取消关注此 Thread' }).click()
  await expect.poll(async () => await page.getByRole('button', { name: '关注此 Thread' }).count()).toBe(1)
  // The same control in its other standing: the two states differ by a fill, not by a stroke alone,
  // which is what made "followed" and "not followed" read alike before.
  await page.mouse.move(4, 4)
  const unfollowedFill = await page.getByRole('button', { name: '关注此 Thread' }).evaluate(element => getComputedStyle(element).backgroundColor)
  expect(unfollowedFill).toBe('rgba(0, 0, 0, 0)')
  expect(followedFill).not.toBe(unfollowedFill)
  await expect.poll(() => scaffold.ctx.agentTeam.threadObservations({ workspaceId: workspace.id, taskRef: task.taskRef }).followers.includes(humanMemberId)).toBe(false)
  await leaveThread()
  await publishOrdinaryReply('after-unfollow')
  // The reply is on the Thread and in its history, so this is a notification gate rather than a
  // missing fact: the reader's own unread count stays where the unfollow left it.
  await expect.poll(() => scaffold.ctx.agentTeam.threadHistory({ workspaceId: workspace.id, taskRef: task.taskRef, limit: 100 })
    .facts.some(fact => fact.kind === 'message' && fact.message.body === '关注切换验收 after-unfollow')).toBe(true)
  expect(humanUnread()).toBe(0)
  expect(humanDirect()).toBe(0)
  await publishDirectMention('after-unfollow-mention')
  await expect.poll(humanDirect).toBe(1)
  expect(humanUnread()).toBe(1)
  // Following again puts the ordinary updates back on the Human's own queue.
  await taskEntryRow(page, 1).click()
  await page.getByRole('heading', { name: /Task #1/ }).waitFor()
  await page.getByRole('button', { name: '关注此 Thread' }).click()
  await expect.poll(async () => await page.getByRole('button', { name: '取消关注此 Thread' }).count()).toBe(1)
  await expect.poll(() => scaffold.ctx.agentTeam.threadObservations({ workspaceId: workspace.id, taskRef: task.taskRef }).followers.includes(humanMemberId)).toBe(true)
  // Reopening the Thread to press follow acknowledged the mention, so the queue starts empty again;
  // the refollow reply is the one ordinary fact that lands as the follower's unread work.
  await expect.poll(humanUnread).toBe(0)
  await leaveThread()
  await publishOrdinaryReply('after-refollow')
  await expect.poll(humanUnread).toBe(1)
  // Leave the queue as the journey below expects to find it: unread, with one direct marker inside.
  await taskEntryRow(page, 1).click()
  await page.getByRole('heading', { name: /Task #1/ }).waitFor()

  // A v2 mention delivers a marker, not a following: attention is an explicit
  // choice, so builder follows the Thread through the Host before the menu
  // below ranks it in the follower tier.
  const builderFollow = await scaffold.ctx.agentTeam.changeAttentionForAgent(agent, {
    requestId: 'm2-05-builder-follow' as never, action: 'follow', workspaceId: workspace.id, taskRef: task.taskRef,
  })
  expect(builderFollow.attention?.memberId).toBe(builder.member.memberId)
  // The control's standing is the Human's own row in that follower set, not the set's size. This is the
  // defect's own scenario: the Human unfollows while builder keeps following, and a control that asked
  // "is anyone following?" kept `aria-pressed` true while its word read 「关注」 — the visible name hid
  // the state, so the attribute and the fill are both asserted here. The page re-reads the observation
  // on the Thread's own change, so the unfollowed standing has to survive an answer that now holds
  // builder rather than the snapshot that was on screen when the write landed.
  await page.getByRole('button', { name: '取消关注此 Thread' }).click()
  await expect.poll(async () => await page.getByRole('button', { name: '关注此 Thread' }).count()).toBe(1)
  await page.mouse.move(4, 4)
  const agentFollowingFill = await page.getByRole('button', { name: '关注此 Thread' }).evaluate(element => getComputedStyle(element).backgroundColor)
  expect(await page.getByRole('button', { name: '关注此 Thread' }).getAttribute('aria-pressed')).toBe('false')
  expect(agentFollowingFill).toBe('rgba(0, 0, 0, 0)')
  // And the Human can still follow from there: a control that believed it was followed already would
  // send an unfollow the Host refuses. Following again is also what the notification gate below needs.
  await page.getByRole('button', { name: '关注此 Thread' }).click()
  await expect.poll(async () => await page.getByRole('button', { name: '取消关注此 Thread' }).count()).toBe(1)
  expect(await page.getByRole('button', { name: '取消关注此 Thread' }).getAttribute('aria-pressed')).toBe('true')
  await expect.poll(() => scaffold.ctx.agentTeam.threadObservations({ workspaceId: workspace.id, taskRef: task.taskRef }).followers.includes(humanMemberId)).toBe(true)
  // builder's follow stays in the set: the follower tier the menu below ranks from is the whole set,
  // and this control is the only thing that reads the Human's row out of it.
  const invitationComposer = page.getByRole('textbox', { name: '消息内容' })
  // The page mounts with the composer focused, which is what the reply flow below
  // relies on; the follow control's own focus check above left it elsewhere.
  await invitationComposer.focus()
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('消息内容')
  // Authored with '@': a bare name is prose the Host does not deliver to.
  await invitationComposer.fill('@')
  // reviewer does not follow Task #1's Thread, so it lands outside the Thread
  // group. Read the unfiltered menu: a query would leave one row, which cannot
  // show that two groups differ.
  const invitationMenu = page.getByRole('listbox', { name: '提及成员建议' })
  await invitationMenu.waitFor()
  const invitationRowState = (element: Element) => [...element.querySelectorAll<HTMLElement>('[role="option"][data-mention-group]')]
    .map(row => {
      const name = row.querySelector<HTMLElement>('[class*="mentionName"]')!
      const description = row.querySelector<HTMLElement>('[class*="mentionDescription"]')
      return {
        group: row.getAttribute('data-mention-group') ?? '',
        inside: row.getAttribute('data-mention-inside') ?? '',
        nameColor: getComputedStyle(name).color,
        text: row.textContent ?? '',
        descriptionDisplay: description === null ? 'missing' : getComputedStyle(description).display,
      }
    })
  // The follower set arrives with the page's observation read, so the menu may
  // open before grouping lands; poll until a Thread group and a sibling exist.
  await expect.poll(() => invitationMenu.evaluate((element: Element) => [...element.querySelectorAll('[role="option"][data-mention-group]')].some(row => row.getAttribute('data-mention-group') === 'thread')
    && [...element.querySelectorAll('[role="option"][data-mention-group]')].some(row => row.getAttribute('data-mention-group') !== 'thread')), { timeout: 10_000 }).toBe(true)
  const invitationRows = await invitationMenu.evaluate(invitationRowState)

  expect(invitationRows.some(row => row.group !== 'thread')).toBe(true)
  const invitationSecondary = await resolveAliasColor(page, '--dsw-alias-label-secondary')
  const invitationPrimary = await resolveAliasColor(page, '--dsw-alias-label-primary')
  for (const row of invitationRows) {
    // Only a Member the Project does not carry ('other') drops a weight; a Project
    // member outside this Thread is grouped apart, not dimmed.
    expect(row.inside).toBe(String(row.group !== 'other'))
    expect(row.nameColor).toBe(row.group === 'other' ? invitationSecondary : invitationPrimary)
    expect(row.text).not.toContain('需确认')
  }
  await page.screenshot({ path: join(UI04_SHOTS, 'thread-mention-weight.png'), fullPage: true })
  // The narrow branch drops the description, not the grouping. Measure used values:
  // the element never answers a container query about its own visibility.
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  const invitationNarrow = await invitationMenu.evaluate(invitationRowState)
  expect(invitationNarrow.every(row => row.descriptionDisplay === 'none')).toBe(true)
  expect(invitationNarrow.some(row => row.group === 'thread')).toBe(true)
  expect(invitationNarrow.some(row => row.group !== 'thread')).toBe(true)
  for (const row of invitationNarrow) {
    expect(row.nameColor).toBe(row.group === 'other' ? invitationSecondary : invitationPrimary)
  }
  await page.screenshot({ path: join(UI04_SHOTS, 'thread-mention-weight-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await invitationComposer.fill('请 @re')
  await invitationMenu.waitFor()
  await page.getByRole('option', { name: /@reviewer/ }).click()
  await invitationComposer.fill(`${await invitationComposer.inputValue()}加入这个已有 Thread 并回复 Human @reviewer `)
  // Version 2 delivers a mention directly: one Enter commits, no confirmation
  // step, and the composer keeps focus for the next reply.
  await invitationComposer.press('Enter')
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('消息内容')
  await page.locator('[data-team-thread] article').filter({ hasText: '请 @reviewer 加入这个已有 Thread 并回复 Human @reviewer' }).waitFor()
  const reviewerInbox = scaffold.ctx.agentTeam.inboxForAgent(reviewerAgent, { workspaceId: workspace.id })
  expect(reviewerInbox).toMatchObject({ totalDirectCount: 1, items: [expect.objectContaining({
    task: expect.objectContaining({ taskRef: task.taskRef }), directCount: 1,
  })] })
  const reviewerRead = await scaffold.ctx.agentTeam.readThreadForAgent(reviewerAgent, {
    requestId: 'm2-06-reviewer-read' as never, workspaceId: workspace.id, taskRef: task.taskRef,
  })
  const reviewerReply = await scaffold.ctx.agentTeam.replyForAgent(reviewerAgent, {
    requestId: 'm2-06-reviewer-reply' as never,
    workspaceId: workspace.id,
    taskRef: task.taskRef,
    body: `reviewer 已读取邀请并回复 @human，关联 **${task.taskRef}**；风格记录 \`task::${task.taskRef.slice('task:'.length)}\`\n\n- 已核实邀请`,
    baseRevision: reviewerRead.thread.revision,
  })
  expect(reviewerReply.kind).toBe('committed')

  // Branded refs in rich Markdown become inline Task links labelled with the
  // human-facing number (canonical full ref on hover), and no doubled colon
  // survives in the DOM.
  const agentRefLinks = page.locator('[data-team-thread] article').filter({ hasText: 'reviewer 已读取邀请' }).getByRole('button', { name: /Task #\d+/ })
  await agentRefLinks.first().waitFor()
  expect(await agentRefLinks.count()).toBe(2)
  await expect.poll(() => agentRefLinks.first().textContent()).toBe('Task #1')
  await expect.poll(() => agentRefLinks.nth(1).textContent()).toBe('Task #1')
  expect(await agentRefLinks.first().getAttribute('title')).toBe(task.taskRef)
  expect(await agentRefLinks.nth(1).getAttribute('title')).toBe(task.taskRef)
  expect(await page.getByText(`task::${task.taskRef.slice('task:'.length)}`).count()).toBe(0)
  return { agentRefLinks, reviewerAgent, workspace, task, agent, reviewer, humanMemberId }
}

type TaskThread = Awaited<ReturnType<typeof followTaskAndInviteReviewer>>

async function renderThreadContentAndUploadReply(
  page: Page,
  scaffold: WebScaffold,
  { agentRefLinks, reviewerAgent, workspace, task }: TaskThread,
  pngBytes: Buffer,
) {
  expect(await agentRefLinks.first().locator('xpath=ancestor::strong').count()).toBe(1)
  expect(await page.getByText('已核实邀请', { exact: true }).count()).toBe(1)

  const longRead = await scaffold.ctx.agentTeam.readThreadForAgent(reviewerAgent, {
    requestId: 'm2-07-long-read' as never, workspaceId: workspace.id, taskRef: task.taskRef,
  })
  const longReply = await scaffold.ctx.agentTeam.replyForAgent(reviewerAgent, {
    requestId: 'm2-07-long-markdown-reply' as never,
    workspaceId: workspace.id,
    taskRef: task.taskRef,
    body: `## 长文折叠回归验收\n\n这一条 Agent Markdown 回复用于验证限高预览与展开态共用同一文字网格。${'折叠回归验证段落。'.repeat(60)}\n\n- 第一条:预览态按共享文字网格渲染，底部渐隐；\n- 第二条:展开态与预览态字号一致；\n- 第三条:收起后回到限高预览。\n\n\`task::${task.taskRef.slice('task:'.length)}\` 与 **加粗片段** 穿插在长正文里。`,
    baseRevision: longRead.thread.revision,
  })
  expect(longReply.kind).toBe('committed')
  const longMarkdownRow = page.locator('[data-team-thread] article').filter({ hasText: '长文折叠回归验收' })
  await longMarkdownRow.waitFor()
  const markdownClamp = longMarkdownRow.locator('[class*="messageClamp"]')
  await markdownClamp.waitFor()
  const markdownRootFont = async (): Promise<string> =>
    await longMarkdownRow.locator('[class*="messageMarkdown"] > div').first().evaluate(node => getComputedStyle(node).fontSize)
  await expect.poll(markdownRootFont).toBe('14px')
  await longMarkdownRow.getByRole('button', { name: '展开全文' }).click()
  await expect.poll(async () => await longMarkdownRow.locator('[class*="messageClamp"]').count()).toBe(0)
  await expect.poll(markdownRootFont).toBe('14px')
  // The doubled-colon ref still resolves while the row is expanded: clamping must
  // not break the post-render pass.
  await expect.poll(async () => await longMarkdownRow.getByRole('button', { name: /Task #\d+/ }).count()).toBeGreaterThanOrEqual(1)
  await page.screenshot({ path: join(UI04_SHOTS, 'message-clamp-markdown-expanded.png'), fullPage: true })
  await longMarkdownRow.getByRole('button', { name: '收起' }).click()
  await expect.poll(async () => await longMarkdownRow.locator('[class*="messageClamp"]').count()).toBe(1)

  // A wide Markdown table scrolls inside the reading column instead of painting
  // past it. The wrapper must be exactly as wide as the body column, stop at its
  // edge, and the wider table must scroll within it. Both body chain shapes are
  // walked: the Markdown box directly under the column, or under a `[data-
  // document]` wrapper when the body folds; either level left uncapped reopens
  // the overflow.
  // The tool list in the last cell is what makes the table overflow; the
  // assertion only means something while `scrollWidth` exceeds `clientWidth`.
  const wideTableHead = '| 序号 | 会话 | 耗时 | 工具 | 读取 | 写入 | 命中 |'
  const wideTableRule = '| --- | --- | --- | --- | --- | --- | --- |'
  const wideTableBody = '| 182 | pulse | 26.7 min | 83 | 0 | 0 | skill,bash,write,team_message,read,team_attention |'
  const wideTable = `${wideTableHead}\n${wideTableRule}\n${wideTableBody}`
  const wideTableCases = [
    { marker: '宽表回归验收', body: `### 宽表回归验收\n\n${wideTable}` },
    { marker: '宽表折叠回归验收', body: `### 宽表折叠回归验收\n\n${wideTable}\n\n${'折叠态宽表回归验证段落。'.repeat(40)}` },
  ]
  for (const [index, variant] of wideTableCases.entries()) {
    const wideRead = await scaffold.ctx.agentTeam.readThreadForAgent(reviewerAgent, {
      requestId: `m2-08-wide-table-read-${index}` as never, workspaceId: workspace.id, taskRef: task.taskRef,
    })
    const wideReply = await scaffold.ctx.agentTeam.replyForAgent(reviewerAgent, {
      requestId: `m2-08-wide-table-reply-${index}` as never,
      workspaceId: workspace.id, taskRef: task.taskRef, body: variant.body,
      baseRevision: wideRead.thread.revision,
    })
    expect(wideReply.kind).toBe('committed')
    const wideTableRow = page.locator('[data-team-thread] article').filter({ hasText: variant.marker })
    await wideTableRow.waitFor()
    await wideTableRow.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(UI04_SHOTS, `message-wide-table-${index === 0 ? 'plain' : 'clamped'}.png`), fullPage: true })
    const tableFit = await wideTableRow.evaluate(element => {
      const wrapper = element.querySelector('[class*="tableScroll"]') as HTMLElement
      const body = element.querySelector('[class*="messageBody"]') as HTMLElement
      const column = element.closest('[class*="timelineContent"]') as HTMLElement
      const edges = (node: HTMLElement) => node.getBoundingClientRect()
      return {
        wrapperWidth: Math.round(edges(wrapper).width),
        bodyWidth: Math.round(edges(body).width),
        wrapperPastBody: Math.round(edges(wrapper).right - edges(body).right),
        wrapperPastColumn: Math.round(edges(wrapper).right - edges(column).right),
        clientWidth: wrapper.clientWidth,
        scrollWidth: wrapper.scrollWidth,
      }
    })
    expect(Math.abs(tableFit.wrapperWidth - tableFit.bodyWidth)).toBeLessThanOrEqual(1)
    expect(tableFit.wrapperPastBody).toBeLessThanOrEqual(1)
    expect(tableFit.wrapperPastColumn).toBeLessThanOrEqual(1)
    expect(tableFit.scrollWidth).toBeGreaterThan(tableFit.clientWidth)
  }

  // The sender line is the secondary grade: size − 1 up to 14px and size − 2
  // above it, so 22px reads 20px/27px and 10px reads 9px/16px, while the 11px
  // time stays fixed. Overriding the body variable the theme bootstrap publishes
  // follows the same path as raising the Settings size.
  const senderName = page.locator('[data-team-thread] article [class*="nameRow"] strong').first()
  await senderName.waitFor()
  const senderMetrics = async (): Promise<string> => await senderName.evaluate(node => {
    const { fontSize, lineHeight } = getComputedStyle(node)
    return `${fontSize}/${lineHeight}`
  })
  const setAxis = async (size: string): Promise<void> => {
    await page.evaluate(value => { document.body.style.setProperty('--dsh-content-font-size', value) }, size)
  }
  await expect.poll(senderMetrics).toBe('13px/20px')

  // The face is chrome at a fixed 34px, dropped 5px from the name row's top,
  // where the author line's capitals begin (at 13px/20px: 2.5px half-leading plus
  // 3px between ascent and cap height). This is a fact about our type, pinned
  // against all three tiers. All three numbers are read in one pass: the timeline
  // scrolls and each row is its own offsetParent, so separate reads could fake a
  // match.
  const faceGeometry = async (): Promise<[number, number, number]> => await page.evaluate(() => {
    const row = document.querySelector('[data-team-thread] article')
    const face = row?.querySelector('[class*="messageIdentity"], [class*="messageIdentityImage"]')
    const line = row?.querySelector('[class*="nameRow"]')
    if (face === null || face === undefined || line === null || line === undefined) return [Number.NaN, Number.NaN, Number.NaN]
    const faceBox = face.getBoundingClientRect()
    const lineBox = line.getBoundingClientRect()
    return [faceBox.width, faceBox.height, faceBox.top - lineBox.top]
  })
  const axisBefore = await page.evaluate(() => document.body.style.getPropertyValue('--dsh-content-font-size'))
  for (const [size, expected] of [['', '13px/20px'], ['22px', '20px/27px'], ['10px', '9px/16px']] as const) {
    await setAxis(size)
    await expect.poll(senderMetrics).toBe(expected)
    if (size !== '') await page.screenshot({ path: join(UI04_SHOTS, `content-axis-${size}.png`) })
    const [width, height, drop] = await faceGeometry()
    expect(Number.isNaN(width)).toBe(false)
    expect([width, height, drop]).toEqual([34, 34, 5])
  }
  await page.evaluate(value => {
    if (value === '') document.body.style.removeProperty('--dsh-content-font-size')
    else document.body.style.setProperty('--dsh-content-font-size', value)
  }, axisBefore)
  await expect.poll(senderMetrics).toBe('13px/20px')

  const codeRead = await scaffold.ctx.agentTeam.readThreadForAgent(reviewerAgent, {
    requestId: 'm2-09-code-axis-read' as never, workspaceId: workspace.id, taskRef: task.taskRef,
  })
  const codeReply = await scaffold.ctx.agentTeam.replyForAgent(reviewerAgent, {
    requestId: 'm2-09-code-axis-reply' as never, workspaceId: workspace.id, taskRef: task.taskRef,
    body: `代码字号轴验收\n\n\`\`\`ts\nconst codeSizeAxis = 'fence follows the code size setting'\n\`\`\``,
    baseRevision: codeRead.thread.revision,
  })
  expect(codeReply.kind).toBe('committed')
  const codeRow = page.locator('[data-team-thread] article').filter({ hasText: '代码字号轴验收' })
  await codeRow.waitFor()
  await codeRow.scrollIntoViewIfNeeded()
  const codeMetrics = async (): Promise<string> => await codeRow.locator('pre').first().evaluate(node => {
    const { fontSize, lineHeight, paddingTop, paddingBottom } = getComputedStyle(node)
    // The content box of a one-line fence is one line: independent of padding,
    // and it still fails on a block that never painted (height 0).
    const content = Math.round(node.getBoundingClientRect().height - parseFloat(paddingTop) - parseFloat(paddingBottom))
    return `${fontSize}/${lineHeight}/${content}`
  })
  await expect.poll(codeMetrics).toBe('13px/19px/19')
  const codeAxisBefore = await page.evaluate(() => document.body.style.getPropertyValue('--dsh-code-font-size'))
  for (const [size, expected] of [['', '13px/19px/19'], ['16px', '18px/24px/24'], ['10px', '12px/18px/18']] as const) {
    await page.evaluate(value => { document.body.style.setProperty('--dsh-code-font-size', value) }, size)
    await expect.poll(codeMetrics).toBe(expected)
    if (size !== '') await page.screenshot({ path: join(UI04_SHOTS, `code-axis-${size}.png`), fullPage: true })
  }
  await page.evaluate(value => {
    if (value === '') document.body.style.removeProperty('--dsh-code-font-size')
    else document.body.style.setProperty('--dsh-code-font-size', value)
  }, codeAxisBefore)
  await expect.poll(codeMetrics).toBe('13px/19px/19')

  await agentRefLinks.first().click()
  await page.getByRole('heading', { name: /Task #1/ }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-sidebar-collapsed="true"]').waitFor()
  await agentRefLinks.first().scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI04_SHOTS, 'message-ref-inline-markdown-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })

  // The Task Thread reply composer offers the same "+" upload chain as the
  // Project composer.
  const replyPicker = page.waitForEvent('filechooser', { timeout: 5000 })
  await page.getByRole('button', { name: '添加附件' }).click()
  await replyPicker
  await page.locator('[data-team-composer] input[type="file"]').setInputFiles([{ name: 'thread-evidence.png', mimeType: 'image/png', buffer: pngBytes }])
  await page.getByText('thread-evidence.png').waitFor()
  await page.getByRole('textbox', { name: '消息内容' }).fill('这是带附件的 Thread 回复')
  await page.getByRole('button', { name: '发送' }).click()
  const replyWithFile = page.locator('article').filter({ hasText: '这是带附件的 Thread 回复' })
  await replyWithFile.waitFor()
  await expect.poll(() => replyWithFile.locator('img[src^="data:image/png"]').count()).toBeGreaterThanOrEqual(1)
  await expect.poll(() => page.getByText('thread-evidence.png', { exact: true }).count()).toBe(0)
  await page.screenshot({ path: join(UI04_SHOTS, 'thread-reply-attachment.png'), fullPage: true })

  await page.getByRole('button', { name: '返回项目' }).click()
  await page.getByRole('button', { name: /Task #1/ }).waitFor()
  await page.reload()
  await page.getByRole('button', { name: '# delivery' }).click()
  await page.getByRole('button', { name: /Task #1/ }).click()
  // The authored @human mention renders as the canonical chip at the position the
  // Host delivery scan resolves.
  await page.getByText('reviewer 已读取邀请并回复 @human，关联', { exact: false }).waitFor()
}

async function drainUnreadBacklog(
  page: Page,
  scaffold: WebScaffold,
  { reviewerAgent, workspace, task }: TaskThread,
) {
  // Open-onto-unread: after agents publish a multi-batch backlog while the Human
  // is away, reopening lands at the latest fact, drains every batch
  // automatically, keeps the unread boundary as information, and leaves no unread
  // in the ledger.
  await page.getByRole('button', { name: '返回项目' }).click()
  await page.getByRole('heading', { name: '# delivery' }).waitFor()
  const backlogBatch = async (label: string): Promise<void> => {
    const backlogRead = await scaffold.ctx.agentTeam.readThreadForAgent(reviewerAgent, {
      requestId: `m2-open-unread-${label}-read` as never, workspaceId: workspace.id, taskRef: task.taskRef,
    })
    const backlogReply = await scaffold.ctx.agentTeam.replyForAgent(reviewerAgent, {
      requestId: `m2-open-unread-${label}-reply` as never,
      workspaceId: workspace.id, taskRef: task.taskRef,
      body: `离线期间的批量更新 ${label}`,
      baseRevision: backlogRead.thread.revision,
    })
    if (backlogReply.kind !== 'committed') throw new Error(`backlog reply rejected: ${backlogReply.kind}`)
  }
  for (const label of ['一', '二', '三']) await backlogBatch(label)
  await page.getByRole('tab', { name: '看板' }).click()
  const preOpenInbox = scaffold.ctx.agentTeam.inbox({ workspaceId: workspace.id })
  const preOpenThread = preOpenInbox.items.find(item => item.task?.taskRef === task.taskRef)
  expect(preOpenThread?.unreadCount ?? 0).toBeGreaterThanOrEqual(3)
  // The row's accessible name carries the reader's unread count (not only the
  // capsule's pixels) and updates without reload because a Thread reply wakes the
  // Project scope.
  const unreadLineSelector = taskEntryLineSelector(1)
  const unreadEntryRow = taskEntryRow(page, 1)
  const unreadTotal = preOpenThread!.unreadCount
  await expect.poll(async () => await unreadEntryRow.getAttribute('aria-label'), { timeout: 10_000 })
    .toBe(`打开 Task #1（${unreadTotal} 条新动态）`)
  await expect.poll(async () => (await entryUnreadCapsule(page, unreadLineSelector))?.text ?? 'missing', { timeout: 10_000 })
    .toBe(unreadTotal > 99 ? '99+' : String(unreadTotal))
  // A live Task's card reports when work last moved, which the stream order (by
  // anchor Message) cannot say.
  await expect.poll(async () => await unreadEntryRow.locator('[class*="boardCardFoot"] time').count()).toBeGreaterThan(0)
  const unreadCapsule = await entryUnreadCapsule(page, unreadLineSelector)
  // The capsule is decoration inside a labeled control, and it is a capsule:
  // a filled 18px pill whose radius covers its own height.
  expect(unreadCapsule?.hidden).toBe('true')
  expect(unreadCapsule?.shape.height).toBe('18px')
  expect(unreadCapsule?.background).not.toBe('rgba(0, 0, 0, 0)')
  expect(Number.parseFloat(unreadCapsule?.shape.radius ?? '0')).toBeGreaterThanOrEqual(9)
  // The number cluster opens every card at the same inset from the card's own
  // left edge, instead of trailing variable content.
  const clusterEdges = await entryClusterEdges(page, unreadLineSelector)
  expect(clusterEdges).not.toBeNull()
  expect(clusterEdges!.cluster - clusterEdges!.row).toBe(11)
  const stateColumn = await taskEntryClusterLefts(page)
  expect(stateColumn.length).toBeGreaterThanOrEqual(2)
  expect(new Set(stateColumn).size).toBe(1)
  // A board card is a target, so the pointer answers on its surface. Lightening the border was the wrong answer twice
  // over — it left the fill untouched and made the one reacting edge fainter — which is the defect the Human reported
  // on this board after naming the same thing on a Thread card.
  await unreadEntryRow.hover()
  await settleAnimations(page)
  const boardHover = await unreadEntryRow.evaluate(element => {
    const style = getComputedStyle(element)
    return { fill: style.backgroundColor, border: style.borderColor, shadow: style.boxShadow }
  })
  expect(boardHover.fill).toBe(await resolveAliasColor(page, '--dsw-alias-interactive-bg-hover'))
  expect(boardHover.border).toBe(await resolveAliasColor(page, '--dsw-alias-border-l2'))
  // The column behind a card is the module ground, so a fill that did not move is the failure this pins.
  const boardColumnGround = await page.evaluate(() => {
    const column = document.querySelector('[data-team-project] [class*="boardColumn"]')!
    return getComputedStyle(column).backgroundColor
  })
  expect(boardHover.fill).not.toBe(boardColumnGround)
  await page.mouse.move(4, 4)
  await settleAnimations(page)
  const boardRest = await unreadEntryRow.evaluate(element => getComputedStyle(element).backgroundColor)
  expect(boardRest).toBe(await resolveAliasColor(page, '--dsw-alias-bg-base'))
  await unreadEntryRow.scrollIntoViewIfNeeded()
  await settleAnimations(page)
  await page.screenshot({ path: join(UI05_SHOTS, 'board-card-unread.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  await unreadEntryRow.scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await unreadEntryRow.focus()
  await settleAnimations(page)
  await page.screenshot({ path: join(UI05_SHOTS, 'board-card-unread-narrow.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  // The focus ring is the only chrome the entry grows. Tab first: a script
  // `focus()` leaves the browser's focus-visible heuristic cold, so no ring would
  // paint.
  await page.keyboard.press('Tab')
  await unreadEntryRow.focus()
  await unreadEntryRow.scrollIntoViewIfNeeded()
  await settleAnimations(page)
  const ring = await focusRing(page, taskEntryLineSelector(1))
  expect(ring?.focusVisible).toBe(true)
  expect(ring?.outlineStyle).toBe('solid')
  expect(ring?.outlineWidth).toBe('2px')
  await page.screenshot({ path: join(UI05_SHOTS, 'board-card-unread-focus.png'), fullPage: true })
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: /Task #1/ }).waitFor()
  await page.getByText('离线期间的批量更新 三', { exact: true }).waitFor()
  await page.getByText('以下是本次打开收到的更新').waitFor()
  await expect.poll(() => page.getByRole('button', { name: '继续阅读' }).count()).toBe(0)
  await expect.poll(() => page.getByRole('button', { name: '标记为已读' }).count()).toBe(0)
  const humanThreadScroller = page.locator('section[aria-label="消息时间线"]')
  await expect.poll(async () => {
    const box = await humanThreadScroller.boundingBox()
    if (box === null) return -1
    const atBottom = await humanThreadScroller.evaluate(element =>
      element.scrollHeight - element.scrollTop - element.clientHeight < 48)
    return atBottom ? 1 : 0
  }, { timeout: 10_000 }).toBe(1)
  await expect.poll(() => {
    const openInbox = scaffold.ctx.agentTeam.inbox({ workspaceId: workspace.id })
    const openThread = openInbox.items.find(item => item.task?.taskRef === task.taskRef)
    return openThread?.unreadCount ?? 0
  }, { timeout: 10_000 }).toBe(0)
  await page.screenshot({ path: join(UI05_SHOTS, 'open-onto-unread-drained.png'), fullPage: true })

  const replayedThread = scaffold.ctx.agentTeam.threadHistory({ workspaceId: workspace.id, taskRef: task.taskRef, limit: 100 })
  expect(JSON.stringify(replayedThread)).toContain('请 @reviewer 加入这个已有 Thread 并回复 Human @reviewer')
  expect(JSON.stringify(replayedThread)).toContain('reviewer 已读取邀请并回复 @human')
  return { unreadLineSelector }
}

async function inspectMessageActionsAndQuote(page: Page) {
  // Hover reveals one flat layer on the row, its own time in the avatar seat for
  // continuations, and the floating actions; at rest all stay quiet.
  const hoveredRow = page.locator('article').filter({ hasText: '离线期间的批量更新 二' })
  await hoveredRow.scrollIntoViewIfNeeded()
  const actionCard = hoveredRow.locator('[data-message-card]')
  await expect.poll(() => actionCard.count()).toBe(1)
  expect(await hoveredRow.evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  expect(await actionCard.evaluate(element => getComputedStyle(element).opacity)).toBe('0')
  const seatTime = hoveredRow.locator('[data-gutter-time]')
  await expect.poll(() => seatTime.count()).toBe(1)
  expect(await seatTime.evaluate(element => getComputedStyle(element).opacity)).toBe('0')
  await hoveredRow.hover()
  await settleAnimations(page)
  await expect.poll(() => actionCard.evaluate(element => getComputedStyle(element).opacity)).toBe('1')
  await expect.poll(() => seatTime.evaluate(element => getComputedStyle(element).opacity)).toBe('1')
  // The only instants on the page are the unread boundary (information) and
  // waiting gaps stated by the row itself.
  expect(await page.locator('[role="separator"] time').count()).toBe(0)
  const hoverFacts = await hoveredRow.evaluate(element => {
    const row = getComputedStyle(element)
    const cardElement = element.querySelector('[data-message-card]') as HTMLElement
    const card = getComputedStyle(cardElement)
    const action = getComputedStyle(cardElement.querySelector('[data-copy-message]')!)
    return {
      rowFill: row.backgroundColor, rowRadius: row.borderRadius, rowShadow: row.boxShadow,
      cardRadius: card.borderRadius, cardShadow: card.boxShadow, cardFill: card.backgroundColor,
      cardHeight: Math.round(cardElement.getBoundingClientRect().height),
      cardTransition: `${card.transitionDuration} ${card.transitionTimingFunction}`,
      actionHeight: Math.round(Number.parseFloat(action.height)),
      actionRadius: action.borderRadius,
      // The hover block has to sit inside the card: an action as tall as the card paints from edge to edge at the card's
      // own radius, so the pointer state reads as the card being cut open instead of one control lighting up.
      actionInsets: (() => {
        const cardBox = cardElement.getBoundingClientRect()
        const actionBox = (cardElement.querySelector('[data-copy-message]') as HTMLElement).getBoundingClientRect()
        return {
          top: Math.round(actionBox.top - cardBox.top),
          bottom: Math.round(cardBox.bottom - actionBox.bottom),
        }
      })(),
      // The seat is the row's own avatar-seat column, a sibling of the body column the card now closes.
      seatWidth: Math.round(Number.parseFloat(getComputedStyle(element.querySelector('[data-gutter-time]')!).width)),
      // Painted width: the box is 28px by construction, so only a Range over the
      // text sees overflow the box does not clip.
      seatInk: (() => {
        const label = element.querySelector('[data-gutter-time]')!
        const range = document.createRange()
        range.selectNodeContents(label)
        return Math.round(range.getBoundingClientRect().width)
      })(),
      seatText: element.querySelector('[data-gutter-time]')!.textContent,
      seatScrollWidth: (element.querySelector('[data-gutter-time]') as HTMLElement).scrollWidth,
      seatClientWidth: (element.querySelector('[data-gutter-time]') as HTMLElement).clientWidth,
    }
  })
  expect(hoverFacts.rowFill).not.toBe('rgba(0, 0, 0, 0)')
  expect(hoverFacts.rowRadius).toBe('12px')
  expect(hoverFacts.rowShadow).toBe('none')
  // The one raised surface: the shipped floating-card shadow on an opaque surface
  // (radius pinned against the live 验收 control below).
  expect(hoverFacts.cardShadow).not.toBe('none')
  expect(hoverFacts.cardFill).not.toBe('rgba(0, 0, 0, 0)')
  // Same 28px height and corner radius as the header 验收 Button, measured against
  // the live control in this render.
  const acceptButton = page.getByRole('button', { name: '验收' }).first()
  const acceptFacts = await acceptButton.evaluate(element => {
    const style = getComputedStyle(element)
    return { height: Math.round(element.getBoundingClientRect().height), radius: style.borderRadius }
  })
  expect(hoverFacts.cardHeight).toBe(acceptFacts.height)
  expect(hoverFacts.cardRadius).toBe(acceptFacts.radius)
  // The action is one 24px control inside the 28px card, not the card's full height.
  expect(hoverFacts.actionHeight).toBe(24)
  expect(hoverFacts.actionRadius).toBe('4px')
  // Inset on both sides, so the card's own surface still frames the control.
  expect(hoverFacts.actionInsets.top).toBeGreaterThanOrEqual(2)
  expect(hoverFacts.actionInsets.bottom).toBeGreaterThanOrEqual(2)
  expect(hoverFacts.cardTransition).toBe('0.16s ease-out')
  expect(hoverFacts.seatWidth).toBe(34)
  // A dated label (57px within the year, 87px across it) would paint over the
  // adjacent words since the box does not clip. The seat states the time of day;
  // the date belongs to the identity line and the precise instant rides the
  // title.
  expect(hoverFacts.seatText).toMatch(/^\d{2}:\d{2}$/)
  expect(hoverFacts.seatInk).toBeLessThanOrEqual(hoverFacts.seatWidth)
  expect(hoverFacts.seatScrollWidth).toBeLessThanOrEqual(hoverFacts.seatClientWidth)
  // The card hangs off the top-right corner of the Message it acts on, and its lower edge stops 2px above that Message's
  // first line — measured against the body's own box, so it holds at any body length.
  const cardPlacement = await hoveredRow.evaluate(element => {
    const card = element.querySelector('[data-message-card]')!
    const cardBox = card.getBoundingClientRect()
    const rowBox = element.getBoundingClientRect()
    const body = element.querySelector('[class*="messageBody"]')!
    // The words start after the author line on a run head and at the body's own top on a continuation, so the first line
    // the card must clear is the author line's successor — measured, not assumed.
    const nameRow = body.querySelector('[class*="nameRow"]')
    const firstWordsTop = (nameRow?.nextElementSibling ?? body).getBoundingClientRect().top
    return {
      // A continuation row has no author line to hang beside, so its card rises over its run's previous line.
      grouped: element.hasAttribute('data-grouped'),
      clearanceAboveWords: Math.round(firstWordsTop - cardBox.bottom),
      // One equation instead of a hand-picked number: the card hangs from the row's top edge, so what is left between its
      // lower edge and the first words is the row's own top padding plus whatever line came before those words, minus the
      // card's height, plus however far the card rises above the row.
      expectedClearance: Math.round(
        Number.parseFloat(getComputedStyle(element).paddingTop)
        + (nameRow?.getBoundingClientRect().height ?? 0)
        - cardBox.height
        + Math.max(0, rowBox.top - cardBox.top),
      ),
      // How far the card reaches above its own row's top edge. Zero for a run head means the card never lands in the band
      // the row above owns — the defect the Human reported as a card that had clearly left its own Message.
      riseAboveRow: Math.round(rowBox.top - cardBox.top),
      gapToRowEdge: Math.round(cardBox.right - rowBox.right),
      cardPosition: getComputedStyle(card).position,
      cardTop: getComputedStyle(card).top,
    }
  })
  expect(cardPlacement.grouped).toBe(true)
  expect(cardPlacement.cardPosition).toBe('absolute')
  // The accepted continuation geometry: over the run's own previous line, lower edge 2px clear of the words it acts on.
  expect(cardPlacement.cardTop).toBe('-28px')
  // Measuring the equation is what proves the anchoring: it holds only while the card hangs off this row's own top edge and
  // clears the words it acts on rather than covering them.
  expect(cardPlacement.clearanceAboveWords).toBe(cardPlacement.expectedClearance)
  expect(cardPlacement.clearanceAboveWords).toBeGreaterThanOrEqual(2)
  expect(Math.abs(cardPlacement.gapToRowEdge)).toBeLessThanOrEqual(1)
  // The defect itself: a Message that opens a run hangs its card beside its own author line and never above its own row, so
  // the card can not appear over the words (or the empty gutter) of the Message before it. Both row kinds stop their card's
  // lower edge on the same 2px above the body, which is why the two assertions above and below agree on one number.
  const headRow = page.locator('article').filter({ hasText: '离线期间的批量更新 一' }).first()
  await headRow.hover()
  await settleAnimations(page)
  const headPlacement = await headRow.evaluate(element => {
    const card = element.querySelector('[data-message-card]')!
    const cardBox = card.getBoundingClientRect()
    const rowBox = element.getBoundingClientRect()
    const body = element.querySelector('[class*="messageBody"]')!
    const nameRow = body.querySelector('[class*="nameRow"]')
    return {
      grouped: element.hasAttribute('data-grouped'),
      riseAboveRow: Math.round(rowBox.top - cardBox.top),
      clearanceAboveWords: Math.round(
        (nameRow?.nextElementSibling ?? body).getBoundingClientRect().top - cardBox.bottom,
      ),
      expectedClearance: Math.round(
        Number.parseFloat(getComputedStyle(element).paddingTop)
        + (nameRow?.getBoundingClientRect().height ?? 0)
        - cardBox.height,
      ),
      cardTop: getComputedStyle(card).top,
    }
  })
  expect(headPlacement.grouped).toBe(false)
  expect(headPlacement.cardTop).toBe('0px')
  expect(headPlacement.riseAboveRow).toBe(0)
  expect(headPlacement.clearanceAboveWords).toBe(headPlacement.expectedClearance)
  expect(headPlacement.clearanceAboveWords).toBeGreaterThanOrEqual(2)
  // The row the Human reported: one that opens a run, whose card used to sit over the row above it.
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-row-run-head-hover.png') })
  await hoveredRow.hover()
  await settleAnimations(page)
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-row-hover.png') })
  // The reveal follows the pointer and focus ring, never sticky state: off the
  // row it returns to rest...
  await page.mouse.move(4, 4)
  await expect.poll(() => actionCard.evaluate(element => getComputedStyle(element).opacity)).toBe('0')
  // ...and keyboard focus into the row reveals it (a :focus-visible rule, not
  // :focus-within).
  await hoveredRow.locator('[data-quote-message]').focus()
  await expect.poll(() => actionCard.evaluate(element => getComputedStyle(element).opacity)).toBe('1')
  await page.mouse.move(4, 4)
  // A pressed action button holds DOM focus, so a :focus-within layer would stay
  // shaded; with the pointer off the row the layer must be gone.
  await hoveredRow.locator('[data-copy-message]').click()
  await page.mouse.move(4, 4)
  await settleAnimations(page)
  expect(await hoveredRow.evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  expect(await seatTime.evaluate(element => getComputedStyle(element).opacity)).toBe('0')
  await expect.poll(() => actionCard.evaluate(element => getComputedStyle(element).opacity)).toBe('0')
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-row-after-action.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  await hoveredRow.scrollIntoViewIfNeeded()
  await hoveredRow.hover()
  await settleAnimations(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-row-hover-narrow.png') })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)

  // The seat's label must hold across the calendar: a Thread read a day later
  // dates every Message. The page clock is the only lever on the Client's `now`,
  // so shift it a day, re-read, and restore it. A dated label (57px) in the 28px
  // unclipped box would paint over the words.
  const pageNow = await page.evaluate(() => Date.now())
  await page.clock.setFixedTime(pageNow + 86_400_000)
  await page.getByRole('button', { name: '返回项目' }).click()
  await page.getByRole('tab', { name: '看板' }).click()
  await taskEntryRow(page, 1).click()
  const agedRow = page.locator('article').filter({ hasText: '离线期间的批量更新 二' })
  await agedRow.waitFor()
  await agedRow.scrollIntoViewIfNeeded()
  await agedRow.hover()
  await settleAnimations(page)
  const agedSeat = await agedRow.evaluate(element => {
    const label = element.querySelector('[data-gutter-time]')!
    const range = document.createRange()
    range.selectNodeContents(label)
    const style = getComputedStyle(label)
    return {
      text: label.textContent,
      title: label.getAttribute('title'),
      ink: Math.round(range.getBoundingClientRect().width * 100) / 100,
      width: Math.round(Number.parseFloat(style.width) * 100) / 100,
    }
  })
  expect(agedSeat.title).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
  expect(agedSeat.text).toMatch(/^\d{2}:\d{2}$/)
  expect(agedSeat.width).toBe(34)
  expect(agedSeat.ink).toBeLessThanOrEqual(agedSeat.width)
  const seatToBody = await agedRow.evaluate(element => {
    const seat = element.querySelector('[data-gutter-time]')!.getBoundingClientRect()
    const body = element.querySelector('[class*="messageBody"]')!.getBoundingClientRect()
    return Math.round(body.left - seat.right)
  })
  expect(seatToBody).toBeGreaterThan(0)
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-seat-time-aged.png') })
  const agedHead = await page.locator('article').filter({ hasText: '离线期间的批量更新 一' }).first().evaluate(element => {
    const time = element.querySelector('[class*="messageTime"]')
    return time === null ? null : time.textContent
  })
  expect(agedHead).toMatch(/^\d{2}-\d{2} \d{2}:\d{2}$/)
  await page.clock.setFixedTime(pageNow)
  await page.getByRole('button', { name: '返回项目' }).click()
  await page.getByRole('tab', { name: '看板' }).click()
  await taskEntryRow(page, 1).click()
  await page.getByText('离线期间的批量更新 二', { exact: false }).first().waitFor()

  // Quote: the card's action puts the Message in the composer, the banner states
  // who the quote reaches, and the sent Message leads with a quote line that
  // jumps back to the original.
  // First match: the quoting Message repeats the text inside its quote line, and
  // the original always comes first.
  const quotedRow = page.locator('article').filter({ hasText: '离线期间的批量更新 一' }).first()
  await quotedRow.hover()
  await quotedRow.locator('[data-quote-message]').click()
  const quoteBanner = page.locator('[data-reply-banner]')
  await expect.poll(() => quoteBanner.count()).toBe(1)
  await expect.poll(async () => await quoteBanner.textContent() ?? '').toContain('引用')
  await expect.poll(async () => await quoteBanner.textContent() ?? '').toContain('离线期间的批量更新 一')
  // The quoted author appears in the same 「将通知」 row as any recipient, so the
  // delivery is stated once.
  const quoteNotify = page.locator('[data-team-notify]')
  await expect.poll(async () => await quoteNotify.textContent() ?? '').toContain('@reviewer')
  // The banner is a line: no fill, border, radius, or rule of its own (the card
  // frames it; the quote's 2px bar belongs inside a Message).
  const bannerFacts = await quoteBanner.evaluate(element => {
    const style = getComputedStyle(element)
    const author = element.querySelector('[class*="replyBannerAuthor"]')!.getBoundingClientRect()
    const cancel = element.querySelector('[class*="replyBannerCancel"]')!.getBoundingClientRect()
    const draft = element.parentElement!.querySelector('textarea')!.getBoundingClientRect()
    const draftStyle = getComputedStyle(element.parentElement!.querySelector('textarea')!)
    const notify = getComputedStyle(document.querySelector('[data-team-notify]')!)
    const body = element.querySelector('[class*="replyBannerBody"]')!.getBoundingClientRect()
    return {
      fill: style.backgroundColor, border: style.borderTopWidth, radius: style.borderTopLeftRadius,
      bar: element.querySelector('[class*="replyBannerBar"]') === null,
      // The words sit in the composer's text column: the same left inset as the
      // draft and the same right inset as the notify row.
      leftInset: Math.round(body.left - element.getBoundingClientRect().left),
      draftLeftInset: Math.round(Number.parseFloat(draftStyle.paddingLeft)),
      rightInset: Math.round(Number.parseFloat(style.paddingRight)),
      notifyRightInset: Math.round(Number.parseFloat(notify.paddingRight)),
      centerDelta: Math.abs((cancel.top + cancel.height / 2) - (author.top + author.height / 2)),
      cancelRight: Math.round(draft.right - cancel.right),
    }
  })
  expect(bannerFacts.fill).toBe('rgba(0, 0, 0, 0)')
  expect(bannerFacts.border).toBe('0px')
  expect(bannerFacts.radius).toBe('0px')
  expect(bannerFacts.bar).toBe(true)
  expect(bannerFacts.leftInset).toBe(bannerFacts.draftLeftInset)
  expect(bannerFacts.rightInset).toBe(bannerFacts.notifyRightInset)
  expect(bannerFacts.centerDelta).toBeLessThanOrEqual(0.5)
  expect(bannerFacts.cancelRight).toBe(bannerFacts.rightInset)
  await page.screenshot({ path: join(UI05_SHOTS, 'composer-quote-banner.png') })
  const bannerBox = (await quoteBanner.boundingBox())!
  await page.screenshot({ path: join(UI05_SHOTS, 'composer-quote-banner-crop.png'), clip: {
    x: Math.max(0, bannerBox.x - 8), y: Math.max(0, bannerBox.y - 8), width: bannerBox.width + 16, height: bannerBox.height + 16,
  } })
  // The reader is never delivered to, so quoting their own Message still names
  // what is answered but leaves the notify row empty. Read the banner first: it
  // resolves only after the Host lookup, so an absent notify row alone could mean
  // nothing had resolved.
  const ownRow = page.locator('article').filter({ hasText: '这是带附件的 Thread 回复' }).first()
  await ownRow.scrollIntoViewIfNeeded()
  await ownRow.hover()
  await ownRow.locator('[data-quote-message]').click()
  await expect.poll(async () => await quoteBanner.textContent() ?? '').toContain('这是带附件的 Thread 回复')
  expect(await quoteNotify.count()).toBe(0)
  await page.screenshot({ path: join(UI05_SHOTS, 'composer-quote-self.png') })
  // Restore the reviewer quote: the send below asserts its line.
  await quotedRow.hover()
  await quotedRow.locator('[data-quote-message]').click()
  await expect.poll(async () => await quoteNotify.textContent() ?? '').toContain('@reviewer')
  await page.getByRole('textbox', { name: '消息内容' }).fill('引用这条，确认引用管道')
  await page.getByRole('button', { name: '发送' }).click()
  const quotedMessage = page.locator('article').filter({ hasText: '引用这条，确认引用管道' })
  await quotedMessage.waitFor()
  const quoteLine = quotedMessage.locator('[data-quote-line]')
  await expect.poll(() => quoteLine.count()).toBe(1)
  await expect.poll(async () => await quoteLine.textContent() ?? '').toContain('离线期间的批量更新 一')
  expect(await quotedMessage.evaluate(element =>
    [...element.querySelector('[class*="messageBody"]')!.children].indexOf(element.querySelector('[data-quote-line]')!))).toBe(1)
  const quoteLineFacts = await quoteLine.evaluate(element => {
    const style = getComputedStyle(element)
    const bar = getComputedStyle(element.querySelector('[class*="quoteLineBar"]')!)
    return {
      fill: style.backgroundColor, radius: style.borderTopLeftRadius,
      barWidth: Math.round(Number.parseFloat(bar.width)), barOpacity: Number(bar.opacity),
    }
  })
  expect(quoteLineFacts.fill).toBe('rgba(0, 0, 0, 0)')
  expect(quoteLineFacts.radius).toBe('0px')
  expect(quoteLineFacts.barWidth).toBe(2)
  expect(quoteLineFacts.barOpacity).toBeLessThan(1)
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-quote.png') })
  // At narrow width the quote stays one line behind the 2px rule and never widens
  // the timeline.
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  await quotedMessage.scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  expect(await quoteLine.evaluate(element =>
    Math.round(Number.parseFloat(getComputedStyle(element.querySelector('[class*="quoteLineBar"]')!).width)))).toBe(2)
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-quote-narrow.png') })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  await quoteLine.click()
  await expect.poll(async () => await quotedRow.getAttribute('data-reply-flash')).toBe('true')
}

async function verifyDirectedMentionAndReadReceipt(
  page: Page,
  scaffold: WebScaffold,
  { agent, workspace, task }: TaskThread,
  unreadLineSelector: string,
) {
  // Opening onto a mention: the Thread centres on that Message with one pulse of
  // the row layer, not on the latest fact, and never again once the mention is
  // read.
  await page.getByRole('button', { name: '返回项目' }).click()
  const mentionRead = await scaffold.ctx.agentTeam.readThreadForAgent(agent, {
    requestId: 'm2-06-mention-read' as never, workspaceId: workspace.id, taskRef: task.taskRef,
  })
  const mentionReply = await scaffold.ctx.agentTeam.replyForAgent(agent, {
    requestId: 'm2-06-mention-reply' as never, workspaceId: workspace.id, taskRef: task.taskRef,
    body: '需要你拍板：@human 这条要你定方向', baseRevision: mentionRead.thread.revision,
  })
  if (mentionReply.kind !== 'committed') throw new Error(`mention reply rejected: ${mentionReply.kind}`)
  // Centring needs half a viewport of content below the target; at the very end
  // the browser can only clamp to the bottom.
  for (const label of ['一', '二', '三', '四', '五', '六', '七', '八']) {
    const afterRead = await scaffold.ctx.agentTeam.readThreadForAgent(agent, {
      requestId: `m2-06-mention-after-read-${label}` as never, workspaceId: workspace.id, taskRef: task.taskRef,
    })
    const afterReply = await scaffold.ctx.agentTeam.replyForAgent(agent, {
      requestId: `m2-06-mention-after-${label}` as never, workspaceId: workspace.id, taskRef: task.taskRef,
      body: `跳转留白 ${label}：这条不点名，只用来给居中留出下方空间。`, baseRevision: afterRead.thread.revision,
    })
    if (afterReply.kind !== 'committed') throw new Error(`trailing reply rejected: ${afterReply.kind}`)
  }
  await page.getByRole('tab', { name: '看板' }).click()
  await taskEntryRow(page, 1).click()
  const addressedRow = page.locator('article').filter({ hasText: '需要你拍板' })
  await addressedRow.waitFor()
  await expect.poll(async () => await addressedRow.getAttribute('data-reply-flash')).toBe('true')
  // The mention is stated on the row's card, never on the reading path.
  await addressedRow.hover()
  await settleAnimations(page)
  const mentionLine = addressedRow.locator('[data-mentions-you]')
  await expect.poll(() => mentionLine.count()).toBe(1)
  await expect.poll(async () => await mentionLine.textContent()).toBe('提到了你')
  // The notice uses the card's type tier, no smaller than the actions beside it;
  // the card draws its edge in two declared layers.
  const noticeFacts = await addressedRow.evaluate(element => {
    const card = element.querySelector('[data-message-card]')!
    return {
      noticeSize: Math.round(Number.parseFloat(getComputedStyle(element.querySelector('[data-mentions-you]')!).fontSize)),
      actionSize: Math.round(Number.parseFloat(getComputedStyle(card.querySelector('[data-copy-message]')!).fontSize)),
      cardShadow: getComputedStyle(card).boxShadow,
    }
  })
  expect(noticeFacts.noticeSize).toBe(noticeFacts.actionSize)
  // Every chip is one recipe, the reader's own included, stated as an equation
  // over every chip on the timeline: the self-chip sits in one row and plain ones
  // in another, so painted ink and fill have to come out identical.
  expect(await addressedRow.locator('[data-mention-human]').count()).toBe(0)
  const chipInks = await page.evaluate(() => [...document.querySelectorAll('[data-team-thread] [data-mention-chip]')].map((chip) => {
    const style = getComputedStyle(chip)
    return {
      own: chip.closest('[data-mentions-me]') !== null,
      ink: style.color,
      fill: style.backgroundColor,
    }
  }))
  // A page with no self-chip would pass the equality vacuously.
  expect(chipInks.some(chip => chip.own)).toBe(true)
  expect(chipInks.some(chip => !chip.own)).toBe(true)
  expect([...new Set(chipInks.map(chip => `${chip.ink}|${chip.fill}`))]).toHaveLength(1)
  // Legibility is a measurement, not a token name: the bare aliases measured
  // 3.66:1 and 2.79:1 here in the light theme, so both mixed inks must clear the
  // 4.5:1 body-text floor as painted.
  expect(await inkContrast(page, '[data-team-thread]', '[data-mention-chip]')).toBeGreaterThanOrEqual(4.5)
  expect(await inkContrast(page, '[data-team-thread]', '[data-mentions-you]')).toBeGreaterThanOrEqual(4.5)
  // The elevation hairline keeps the chip legible over white code blocks and
  // screenshots; beneath it sits the lightest shipped elevation (--dsw-elevation-
  // panel), one step below the composer card's (--dsw-elevation-soft).
  expect(noticeFacts.cardShadow).toContain('0px 0px 0px 0.5px')
  expect(noticeFacts.cardShadow).not.toContain('rgba(0, 0, 0, 0) 0px 0px 0px 0.5px')
  expect(noticeFacts.cardShadow).toContain('rgba(0, 0, 0, 0.03) 0px 3px 8px 0px')
  expect(noticeFacts.cardShadow).toContain('rgba(0, 0, 0, 0.02) 0px 0px 16px 0px')
  const cardBox = (await addressedRow.locator('[data-message-card]').boundingBox())!
  await page.screenshot({ path: join(UI05_SHOTS, 'message-card.png'), clip: {
    x: Math.max(0, cardBox.x - 28), y: Math.max(0, cardBox.y - 28), width: cardBox.width + 56, height: cardBox.height + 56,
  } })
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-open-on-mention.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  await addressedRow.scrollIntoViewIfNeeded()
  await addressedRow.hover()
  await settleAnimations(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-open-on-mention-narrow.png') })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)

  // The badge answers for the reader alone: a row the reader wrote calling on
  // @reviewer raises its card without one. Prove the card exists first so the
  // badge's absence means something.
  const otherRow = page.locator('article').filter({ hasText: '请 @reviewer 加入这个已有 Thread' }).first()
  await otherRow.scrollIntoViewIfNeeded()
  await otherRow.hover()
  await settleAnimations(page)
  await expect.poll(async () => await otherRow.locator('[data-message-card]').count()).toBe(1)
  expect(await otherRow.locator('[data-mentions-you]').count()).toBe(0)
  await page.screenshot({ path: join(UI05_SHOTS, 'message-card-other-mention.png') })

  await page.getByRole('button', { name: '返回项目' }).click()
  await page.getByRole('button', { name: '# delivery' }).click()
  await page.getByRole('tab', { name: '看板' }).click()
  // The durable read clears the unread: the card drops the capsule.
  await expect.poll(async () => await taskEntryRow(page, 1).getAttribute('aria-label'), { timeout: 10_000 }).toBe('打开 Task #1')
  await expect.poll(async () => await entryUnreadCapsule(page, unreadLineSelector), { timeout: 10_000 }).toBeNull()
}

async function claimTaskAndReviewMentions(page: Page, scaffold: WebScaffold, { reviewerAgent, workspace, task, reviewer, agent }: TaskThread) {
  // reviewer has been replying through the Host without following; a follow write
  // still lands on a taskful Thread, and the transfer beat below reads its effect.
  const reviewerFollow = await scaffold.ctx.agentTeam.changeAttentionForAgent(reviewerAgent, {
    requestId: 'm2-06-reviewer-follow' as never, action: 'follow', workspaceId: workspace.id, taskRef: task.taskRef,
  })
  expect(reviewerFollow.attention?.memberId).toBe(reviewer.member.memberId)
  await taskEntryRow(page, 1).click()
  const agentRead = await scaffold.ctx.agentTeam.readThreadForAgent(agent, {
    requestId: 'm2-06-agent-read' as never, workspaceId: workspace.id, taskRef: task.taskRef,
  })
  const agentClaim = await scaffold.ctx.agentTeam.changeClaimForAgent(agent, {
    requestId: 'm2-06-agent-claim' as never, workspaceId: workspace.id,
    taskRef: task.taskRef, action: 'claim', direction: '实现验收功能', baseRevision: agentRead.thread.revision,
  })
  if (agentClaim.kind !== 'committed') throw new Error(`Agent Claim was rejected: ${agentClaim.kind}`)

  // A Claim reaches this page only as the activity line that recorded it.
  expect(await page.getByRole('button', { name: /Claims/ }).count()).toBe(0)
  await page.getByText(/认领了「实现验收功能」/).waitFor()
  await page.screenshot({ path: join(UI05_SHOTS, 'active-thread.png'), fullPage: true })

  const threadComposer = page.getByRole('textbox', { name: '消息内容' })
  // Both Members here follow this Thread, so every row sits in the Thread group.
  await threadComposer.fill('@')
  const mentionMenu = page.getByRole('listbox', { name: '提及成员建议' })
  await mentionMenu.waitFor()
  const rowState = (element: Element) => [...element.querySelectorAll('[role="option"][data-mention-group]')].map(row => {
    const description = row.querySelector('[class*="mentionDescription"]')
    return {
      group: row.getAttribute('data-mention-group') ?? '',
      inside: row.getAttribute('data-mention-inside') ?? '',
      text: row.textContent ?? '',
      descriptionDisplay: description === null ? 'missing' : getComputedStyle(description).display,
    }
  })
  const threadRows = await mentionMenu.evaluate(rowState)
  expect(threadRows.length).toBeGreaterThan(1)
  for (const row of threadRows) {
    expect(row.inside).toBe(String(row.group !== 'other'))
    expect(row.text).not.toContain('需确认')
  }
  // Both Members follow this Thread, so all sit in one group; the outside case
  // needs a Member the Thread does not carry (invitation step above, component spec).
  expect([...new Set(threadRows.map(row => row.group))]).toEqual(['thread'])
  expect(new Set(threadRows.map(row => row.inside))).toEqual(new Set(['true']))
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-mention-rows.png'), fullPage: true })
  // Below 600px the description drops but the grouping must survive; both groups
  // were covered at the invitation step.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-sidebar-collapsed="true"]').waitFor()
  const narrowRows = await mentionMenu.evaluate(rowState)
  expect(narrowRows.some(row => row.descriptionDisplay === 'none')).toBe(true)
  expect(new Set(narrowRows.map(row => row.inside))).toEqual(new Set(['true']))
  await page.setViewportSize({ width: 1440, height: 960 })
  await threadComposer.fill('@re')
  await page.getByRole('option', { name: /@reviewer/ }).click()
  await page.screenshot({ path: join(UI05_SHOTS, 'thread-mention-menu.png'), fullPage: true })
  await threadComposer.fill('Human 已检查 Thread')
  await page.getByRole('button', { name: '发送' }).click()
  await page.getByText('Human 已检查 Thread', { exact: true }).waitFor()
  const agentReviewRead = await scaffold.ctx.agentTeam.readThreadForAgent(agent, {
    requestId: 'm2-06-agent-review-read' as never, workspaceId: workspace.id, taskRef: task.taskRef,
  })
  await scaffold.ctx.agentTeam.changeClaimForAgent(agent, {
    requestId: 'm2-06-agent-done' as never, workspaceId: workspace.id, taskRef: task.taskRef,
    claimRef: agentClaim.claim.claimRef, action: 'done', baseRevision: agentReviewRead.thread.revision,
  })
  await scaffold.ctx.agentTeam.readThread({
    requestId: 'm2-06-human-review-read' as never, workspaceId: workspace.id, taskRef: task.taskRef,
  })
}

async function acceptTaskAndConfirmEarlyAcceptance(page: Page, scaffold: WebScaffold, { workspace, task, agent }: TaskThread) {
  // Press the live 验收 control while the Task is open, then wait for the ledger to
  // show the acceptance.
  const acceptButtonsState = (): Promise<readonly { readonly text: string | null; readonly disabled: boolean }[]> =>
    page.evaluate(() => [...document.querySelectorAll('button')]
      .map(button => ({ text: button.textContent?.trim(), disabled: button.disabled }))
      .filter(entry => entry.text === '验收'))
  await acceptButtonsState().then(buttons => expect(buttons.length).toBeGreaterThan(0))
  await expect.poll(async () => {
    for (const state of await acceptButtonsState()) {
      if (!state.disabled) await page.locator(`button:text-is("${state.text}")`).first().click()
    }
    const currentProjection = scaffold!.ctx.agentTeam.view({ workspaceId: workspace.id })
    const currentTask = currentProjection.tasks.find(candidate => candidate.taskRef === task.taskRef)
    const currentClaims = currentProjection.claims.filter(candidate => candidate.taskRef === task.taskRef)
    const alert = await page.getByRole('alert').allTextContents()
    return JSON.stringify({ task: currentTask, claims: currentClaims, alert })
  }).toContain('"resolution":"accepted"')
  await page.getByRole('button', { name: '重新打开' }).waitFor()
  const acceptedComposer = page.getByRole('textbox', { name: '消息内容' })
  await acceptedComposer.waitFor()
  await acceptedComposer.fill('验收后继续讨论')
  await page.getByRole('button', { name: '发送' }).click()
  await page.getByText('验收后继续讨论', { exact: true }).waitFor()
  await page.screenshot({ path: join(UI01_SHOTS, 'desktop-thread.png'), fullPage: true })
  await page.screenshot({ path: join(UI05_SHOTS, 'accepted-thread.png'), fullPage: true })
  // Early acceptance drill: reopen sets in_progress, and a fresh Agent Claim
  // recreates the precondition for accepting over open work.
  await page.getByRole('button', { name: '重新打开' }).click()
  // Direct Host calls must observe the committed open state.
  await expect.poll(async () =>
    JSON.stringify(scaffold!.ctx.agentTeam.view({ workspaceId: workspace.id }).tasks.find(candidate => candidate.taskRef === task.taskRef)))
    .toContain('"resolution":"open"')
  const reopenRead = await scaffold.ctx.agentTeam.readThreadForAgent(agent, {
    requestId: 'm2-06-agent-reopen-read' as never, workspaceId: workspace.id, taskRef: task.taskRef,
  })
  const reclaim = await scaffold.ctx.agentTeam.changeClaimForAgent(agent, {
    requestId: 'm2-06-agent-reclaim' as never, workspaceId: workspace.id,
    taskRef: task.taskRef, action: 'claim', direction: '补齐回归清单', baseRevision: reopenRead.thread.revision,
  })
  if (reclaim.kind !== 'committed') throw new Error(`Agent re-Claim was rejected: ${reclaim.kind}`)
  await page.getByRole('button', { name: '验收', exact: true }).click()
  const acceptDialog = page.getByRole('dialog', { name: '提前验收任务' })
  await expect.poll(() => acceptDialog.count()).toBe(1)
  await expect.poll(() => acceptDialog.getByText(/将验收本 Task，并把以下 1 个未完成的 Claim 一并标记为完成/).count()).toBe(1)
  await expect.poll(() => acceptDialog.getByText('@builder · 补齐回归清单').count()).toBe(1)
  await page.screenshot({ path: join(UI05_SHOTS, 'accept-confirm-dialog.png'), fullPage: true })
  // Snapshot before any interaction; compared after the Escape cancels below.
  const tasksBeforeCancel = JSON.stringify(scaffold.ctx.agentTeam.view({ workspaceId: workspace.id }).tasks.find(candidate => candidate.taskRef === task.taskRef))

  const escapeDialog = async (): Promise<void> => {
    await page.keyboard.press('Escape')
    await expect.poll(() => page.getByRole('dialog', { name: '提前验收任务' }).count()).toBe(0)
  }
  await escapeDialog()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '验收', exact: true }).click()
  await expect.poll(() => acceptDialog.count()).toBe(1)
  await page.screenshot({ path: join(UI05_SHOTS, 'narrow-accept-confirm-dialog.png'), fullPage: true })
  await escapeDialog()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.setViewportSize({ width: 1440, height: 960 })

  expect(JSON.stringify(scaffold.ctx.agentTeam.view({ workspaceId: workspace.id }).tasks.find(candidate => candidate.taskRef === task.taskRef))).toBe(tasksBeforeCancel)

  // Confirm completes the open Claim inside the same accept operation.
  await page.getByRole('button', { name: '验收', exact: true }).click()
  await expect.poll(() => acceptDialog.count()).toBe(1)
  await acceptDialog.locator('button').filter({ hasText: '验收' }).last().click()
  await expect.poll(async () =>
    JSON.stringify(scaffold.ctx.agentTeam.view({ workspaceId: workspace.id }).claims.filter(candidate => candidate.taskRef === task.taskRef && candidate.direction === '补齐回归清单')))
    .toContain('"state":"done"')
  await expect.poll(async () =>
    JSON.stringify(scaffold.ctx.agentTeam.view({ workspaceId: workspace.id }).tasks.find(candidate => candidate.taskRef === task.taskRef)))
    .toContain('"resolution":"accepted"')
  await page.screenshot({ path: join(UI05_SHOTS, 'early-accepted-thread.png'), fullPage: true })
  await page.getByRole('button', { name: '重新打开' }).waitFor()

  // The header offers only one of 打开/关闭 per resolution, so this reopen restores
  // the open state before the close beat.
  await page.getByRole('button', { name: '重新打开' }).click()
  await page.getByRole('button', { name: '关闭任务' }).waitFor()
}

async function transferCloseAndMendTask(page: Page, scaffold: WebScaffold, { workspace, task, reviewer, humanMemberId }: TaskThread) {
  // The Human hands this open Task to the reviewer: the dialog offers the enabled Workspace roster,
  // and the reviewer is on it — the current accountable, the Human, is the one seat it never offers.
  // The board is the only face that carries a Task's door, and the Project page restores whichever
  // tab stood last.
  await page.getByRole('button', { name: '返回项目' }).click()
  await page.getByRole('heading', { name: '# delivery' }).waitFor()
  if (await page.getByRole('tab', { name: '看板' }).getAttribute('aria-selected') !== 'true') {
    await page.getByRole('tab', { name: '看板' }).click()
    await expect.poll(async () => await page.getByRole('tab', { name: '看板' }).getAttribute('aria-selected')).toBe('true')
  }
  // The board names the accountable on the same card: still the Human's Task here, so the foot reads in the second person.
  expect(await taskEntryRow(page, 1).textContent()).toContain('你负责')
  // All live Claims are done. Credit delivery while the Task still awaits independent acceptance.
  const claimedFoot = taskEntryRow(page, 1)
  const claimMarks = await claimedFoot.locator('[class*="boardCardExecutor"] [role="img"]').evaluate(cluster => ({
    shadows: Array.from(cluster.children, child => getComputedStyle(child).boxShadow),
    label: cluster.getAttribute('aria-label'),
  }))
  expect(claimMarks.label).toBe('@builder 已交付')
  expect(await claimedFoot.getAttribute('aria-description')).toContain('@builder 已交付')
  expect(await claimedFoot.textContent()).toContain('待你验收')
  expect(await claimedFoot.textContent()).toContain('已交付')
  expect(claimMarks.shadows).toEqual(claimMarks.shadows.map(() => 'none'))
  await page.screenshot({ path: join(UI05_SHOTS, 'board-card-claimed.png'), fullPage: true })
  await taskEntryRow(page, 1).click()
  await page.getByRole('heading', { name: /Task #1/ }).waitFor()
  const transferTrigger = page.getByRole('button', { name: '转交负责人' })
  await transferTrigger.waitFor()
  // The one render that carries every conditional control at once: the Thread's own group (follow,
  // transfer) and the lifecycle group (accept, close) in one band, in that order, with one box.
  const fullBand = (await actionBandGeometry(page))!
  expect(fullBand.bands).toBe(1)
  expect(fullBand.groups).toBe(2)
  expect(fullBand.labels).toEqual(['取消关注此 Thread', '转交负责人', '验收', '关闭任务'])
  expect(fullBand.heights).toEqual(['28px'])
  expect(fullBand.radii.length).toBe(1)
  expect(fullBand.insets).toEqual(['10px'])
  expect(fullBand.outlineWidths).toEqual(['1px'])
  expect(fullBand.steps).toEqual(['6px'])
  expect(fullBand.overflowing).toEqual([])
  await transferTrigger.click()
  const transferDialog = page.getByRole('dialog', { name: '转交负责人' })
  await transferDialog.waitFor()
  // What taking it on means is stated where the choice is made: responsibility is independent acceptance, so a reader
  // handing work away knows what they are handing over — and the line above the list names whose responsibility it is.
  expect(await transferDialog.textContent()).toContain('独立验收这条 Task')
  expect(await transferDialog.textContent()).toContain('现负责人')
  // The Workspace roster is the whole offer: builder and reviewer are both enabled, and the Human
  // is its current accountable, which a transfer never offers back to itself. A row draws the roster
  // identity, so the offer's own verb lives on each row's accessible name.
  const transferCandidates = transferDialog.locator('li button')
  expect(await transferCandidates.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')))).toEqual(['转交给 @builder', '转交给 @reviewer'])
  await settleAnimations(page)
  await page.screenshot({ path: join(UI05_SHOTS, 'transfer-dialog.png') })
  // The same list at 390×844: the card stays inside the viewport and the page gains no horizontal scroll,
  // so a candidate row is reachable with one thumb on a phone-width column.
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  const narrowTransferBox = await transferDialog.boundingBox()
  expect(narrowTransferBox).not.toBeNull()
  expect(narrowTransferBox!.x).toBeGreaterThanOrEqual(0)
  expect(narrowTransferBox!.x + narrowTransferBox!.width).toBeLessThanOrEqual(390)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await settleAnimations(page)
  await page.screenshot({ path: join(UI05_SHOTS, 'narrow-transfer-dialog.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  // Keyboard and pointer reach the same commit: Escape closes the dialog back onto the control that opened
  // it, and the list is one tab stop per candidate.
  await page.keyboard.press('Escape')
  await expect.poll(() => transferDialog.count()).toBe(0)
  expect(await page.evaluate(() => document.activeElement?.textContent ?? '')).toContain('转交')
  await transferTrigger.click()
  await transferDialog.waitFor()
  await transferDialog.getByRole('button', { name: '转交给 @reviewer' }).click()
  await expect.poll(async () =>
    JSON.stringify(scaffold.ctx.agentTeam.view({ workspaceId: workspace.id }).tasks.find(candidate => candidate.taskRef === task.taskRef)))
    .toContain(`"accountable":"${reviewer.member.memberId}"`)
  // Two statements, two places: the band states where the Task went, and the Host's own activity row
  // records it in the feed. Counted together so a duplicate of either fails.
  await expect.poll(() => page.getByText('已转交给 @reviewer', { exact: true }).count()).toBe(1)
  await expect.poll(() => page.getByText(/把负责人从/).count()).toBe(1)
  // The band names who holds the Task now, so the receipt can retire without taking the answer with it.
  const threadOwner = page.locator('[data-team-thread] [data-team-owner]')
  await expect.poll(() => threadOwner.textContent()).toBe('R负责')
  // The Human is no longer the accountable, so the Task's accept authority moved
  // with it: the transfer is the one path the Human keeps for an owned Task.
  await page.getByRole('button', { name: '关闭任务' }).click()
  await page.getByText('任务已关闭，重新打开后可继续讨论').waitFor()
  await expect.poll(() => page.getByRole('textbox', { name: '消息内容' }).count()).toBe(0)
  await page.screenshot({ path: join(UI05_SHOTS, 'closed-thread.png'), fullPage: true })

  // The control stands on a closed Task, because the Human may transfer a finished one. Closing ended every
  // Attention row on this Thread, but the offer never read the followers: the Workspace roster stands, so the
  // candidates are builder plus the Human — the reviewer is the accountable and is never offered to itself.
  const mendTrigger = page.getByRole('button', { name: '转交负责人' })
  await mendTrigger.waitFor()
  await mendTrigger.click()
  const closedDialog = page.getByRole('dialog', { name: '转交负责人' })
  await closedDialog.waitFor()
  expect(await closedDialog.locator('li button').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label'))))
    .toEqual(['转交给 @builder', '转交给你自己'])
  expect(await closedDialog.getByRole('status').count()).toBe(0)
  await settleAnimations(page)
  await page.screenshot({ path: join(UI05_SHOTS, 'closed-thread-transfer-dialog.png') })
  await page.keyboard.press('Escape')
  await expect.poll(() => closedDialog.count()).toBe(0)

  // Following the closed Thread is the one Attention write it still takes; the offer stays the same roster.
  // Mending back to the Human is the same move as any other handover — the Human's seat closes the list.
  await page.getByRole('button', { name: '关注此 Thread' }).click()
  await page.getByRole('button', { name: '取消关注此 Thread' }).waitFor()
  await mendTrigger.click()
  const mendDialog = page.getByRole('dialog', { name: '转交负责人' })
  await mendDialog.waitFor()
  await expect.poll(async () => await mendDialog.locator('li button').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label'))))
    .toEqual(['转交给 @builder', '转交给你自己'])
  await settleAnimations(page)
  await page.screenshot({ path: join(UI03_SHOTS, 'mended-dialog.png') })
  await mendDialog.getByRole('button', { name: '转交给你自己' }).click()
  await expect.poll(async () =>
    JSON.stringify(scaffold.ctx.agentTeam.view({ workspaceId: workspace.id }).tasks.find(candidate => candidate.taskRef === task.taskRef)))
    .toContain(`"accountable":"${humanMemberId}"`)
  await expect.poll(() => threadOwner.textContent()).toContain('你负责')
  // Reopening is the Human's own path again, and the unread gate still fences it: the mend delivered one
  // responsibility notice, which the durable read below consumes. On a closed Thread the reopen lives only in
  // the composer-slot notice, which is the one this beat means.
  await scaffold.ctx.agentTeam.readThread({ requestId: 'm2-06-mend-human-read' as never, workspaceId: workspace.id, taskRef: task.taskRef })
  await page.getByRole('button', { name: '重新打开' }).first().click()
  await expect.poll(async () =>
    JSON.stringify(scaffold.ctx.agentTeam.view({ workspaceId: workspace.id }).tasks.find(candidate => candidate.taskRef === task.taskRef)))
    .toContain('"resolution":"open"')
  await page.screenshot({ path: join(UI05_SHOTS, 'mended-task.png'), fullPage: true })

  // The mend left the Task open, which is its point: it is actionable again. Closing it here restores
  // the resolved state the board beat below photographs, so that beat still reads a dimmed card.
  await page.getByRole('button', { name: '关闭任务' }).click()
  await expect.poll(async () =>
    JSON.stringify(scaffold.ctx.agentTeam.view({ workspaceId: workspace.id }).tasks.find(candidate => candidate.taskRef === task.taskRef)))
    .toContain('"resolution":"closed"')
  await page.getByText('任务已关闭，重新打开后可继续讨论').waitFor()

  await page.setViewportSize({ width: 390, height: 844 })
  const collapsedFrame = page.locator('[data-sidebar-collapsed="true"]')
  await collapsedFrame.waitFor()
  await expect.poll(async () => await visibleSidebarWidth(page)).toBeLessThanOrEqual(56)
  await page.screenshot({ path: join(UI01_SHOTS, 'narrow-thread.png'), fullPage: true })
  await page.screenshot({ path: join(UI02_SHOTS, 'narrow-team-rail.png'), fullPage: true })
  await page.screenshot({ path: join(UI05_SHOTS, 'narrow-closed-thread.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.setViewportSize({ width: 1440, height: 960 })

  await page.getByRole('button', { name: '返回项目' }).click()
  await page.getByRole('heading', { name: '# delivery' }).waitFor()
  await expect.poll(() => page.getByText('Human 已检查 Thread', { exact: true }).count()).toBe(0)
  await expect.poll(() => page.getByText('验收后继续讨论', { exact: true }).count()).toBe(0)
  await page.getByRole('tab', { name: '看板' }).click()
  const closedEntry = taskEntryRow(page, 1)
  // A resolved Task dims on the board so moving work stays loudest; the foot's
  // time is the resolution moment, precise on the time element's title.
  await expect.poll(async () => await closedEntry.getAttribute('data-resolved')).toBe('')
  await expect.poll(async () => await closedEntry.locator('[class*="boardCardFoot"] time').getAttribute('title') ?? '').toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
  await closedEntry.scrollIntoViewIfNeeded()
  await settleAnimations(page)
  await page.screenshot({ path: join(UI05_SHOTS, 'resolved-board-card.png'), fullPage: true })
  // The shorter door leaves the narrow column less to wrap: it must still fit
  // without a horizontal scrollbar.
  await page.setViewportSize({ width: 390, height: 844 })
  await settleLayout(page)
  await closedEntry.scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: join(UI05_SHOTS, 'narrow-resolved-board-card.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 960 })
  await settleLayout(page)
  // The shot covers the sidebar column so the exit row can be reviewed against
  // the brand row above and the Inbox card below. The wrapper is a real element;
  // the slot anchor is `display: contents` and cannot be screenshotted.
  const sidebarColumn = page.locator('[class*="sidebarCol"]').first()
  await sidebarColumn.screenshot({ path: join(UI01_SHOTS, 'sidebar-exit-row.png') })
}

async function restoreProjectThenOrdinaryConversation(page: Page, newSessionButton: Locator, brandButton: Locator) {
  await page.reload()
  await page.getByRole('button', { name: '# delivery' }).waitFor({ timeout: 20_000 })
  await expect.poll(() => page.evaluate(() => localStorage.getItem('dsh.agent-team.navigation'))).toContain('"mode":"team"')
  await page.getByRole('heading', { name: '# delivery' }).waitFor()
  await expect.poll(() => page.getByText('Human 已检查 Thread', { exact: true }).count()).toBe(0)
  await expect.poll(() => page.getByText('验收后继续讨论', { exact: true }).count()).toBe(0)
  await expect.poll(() => page.getByText('关闭后继续讨论', { exact: true }).count()).toBe(0)
  await page.getByRole('button', { name: '对话' }).click()
  await expect.poll(() => newSessionButton.isVisible()).toBe(true)
  await expect.poll(() => brandButton.isVisible()).toBe(true)
  // Leaving Team closes any embedded Member view and restores the Human's
  // ordinary session.
  const restoredComposer = page.locator('[data-composer-input][contenteditable="true"]').first()
  await restoredComposer.waitFor({ timeout: 20_000 })
  await expect.poll(() => page.locator('[data-team-project]').count()).toBe(0)
  // Team's sources return no ordinary candidates, so shipped command/skill
  // discovery takes the restored Session back.
  await restoredComposer.fill('/')
  await expect.poll(() => page.getByRole('option').count()).toBeGreaterThan(0)
  expect(await page.getByRole('option', { name: '@reviewer' }).count()).toBe(0)
  await restoredComposer.fill('')
  await page.screenshot({ path: join(UI01_SHOTS, 'restored-conversations.png'), fullPage: true })
}

async function archiveProjectAndMember(page: Page, scaffold: WebScaffold) {
  await page.getByRole('button', { name: '团队', exact: true }).click()
  // Restoration returns to the last open surface; the sidebar row stays the entry
  // back onto the Project.
  await page.getByRole('button', { name: '# delivery' }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: '# delivery' }).click()
  await page.getByRole('heading', { name: '# delivery' }).waitFor({ timeout: 20_000 })
  const rampRow = page.getByRole('button', { name: '# ramp' })
  await rampRow.hover()
  await page.getByRole('button', { name: 'ramp 的操作' }).click()
  await page.getByRole('menuitem', { name: '归档项目' }).click()
  const rampArchiveDialog = page.getByRole('dialog', { name: '归档项目：ramp' })
  await rampArchiveDialog.waitFor()
  expect(await rampArchiveDialog.textContent()).toContain('暂无恢复入口')
  await page.screenshot({ path: join(UI06_SHOTS, 'project-archive-modal.png'), fullPage: true })
  await rampArchiveDialog.getByRole('button', { name: '归档项目', exact: true }).click()
  await expect.poll(() => page.getByRole('button', { name: '# ramp' }).count()).toBe(0)
  const archiveWorkspace = scaffold.ctx.workspaceRegistry.list()[0]!
  const archivedProject = scaffold.ctx.agentTeam.view({ workspaceId: archiveWorkspace.id }).projects.find((project: { name: string }) => project.name === 'ramp')
  expect(archivedProject).toBeUndefined()

  const archiveableRow = page.locator('[class*="agentRow"]').filter({ hasText: 'builder' }).first()
  await archiveableRow.hover()
  await page.getByRole('button', { name: 'builder 的操作' }).click()
  await page.getByRole('menuitem', { name: '归档', exact: true }).click()
  const builderArchiveDialog = page.getByRole('dialog', { name: '归档 Agent：builder' })
  await builderArchiveDialog.waitFor()
  expect(await builderArchiveDialog.textContent()).toContain('暂无恢复入口')
  await page.screenshot({ path: join(UI06_SHOTS, 'agent-archive-modal.png'), fullPage: true })
  await builderArchiveDialog.getByRole('button', { name: '归档', exact: true }).click()
  await expect.poll(() => page.locator('[class*="agentRow"]').filter({ hasText: 'builder' }).count()).toBe(0)
  const archivedStatuses = scaffold.ctx.agentTeam.members({ workspaceId: archiveWorkspace.id })
  const archivedBuilder = archivedStatuses.find((status: { member: { handle: string } }) => status.member.handle === 'builder')!
  expect(archivedBuilder.availability).toBe('archived')
  expect(archivedBuilder.member.state).toBe('archived')
  // The Session archival settles behind the Client wake; poll the registry.
  await expect.poll(() => scaffold.ctx.workspaceRegistry.archivedSessionIds.includes(archivedBuilder.member.sessionId)).toBe(true)
  await page.getByRole('button', { name: '对话' }).click()
  await expect.poll(() => page.locator('[data-team-project]').count()).toBe(0)
}

async function switchFromPluginPanelByKeyboard(page: Page, consoleWatch: ReturnType<typeof watchConsole>) {
  // The shipped panel rail holds the Team row beside Plugins; Team mode stands
  // the rail down (present in the DOM on both sides, visible on one).
  const globalPanelsNav = page.locator('nav[class*="panelList"]')
  await expect.poll(() => globalPanelsNav.count()).toBe(1)
  await expect.poll(() => globalPanelsNav.isVisible()).toBe(true)
  // Selecting that panel keys the shell's single main cell to it. Team mode owns
  // that cell, so opening a Team destination behind the foreign page would move
  // only the sidebar. Enter Team mode from here and assert the column came back.
  const pluginsEntry = globalPanelsNav.getByRole('button', { name: '插件' })
  await pluginsEntry.click()
  await expect.poll(() => pluginsEntry.getAttribute('aria-current')).toBe('page')
  const pluginPanel = page.locator('[data-plugin-panel]')
  await pluginPanel.waitFor()
  // The page renders the manifest's `icon` artwork instead of the default mark.
  await page.screenshot({ path: join(UI01_SHOTS, 'plugin-list-artwork.png'), fullPage: true })

  // The plugin page lists this bundle by name ("智能体团队"), so the Team row is
  // addressed exactly.
  const enterTeamKeyboard = globalPanelsNav.getByRole('button', { name: '团队', exact: true })
  await enterTeamKeyboard.focus()
  await expect.poll(() => enterTeamKeyboard.evaluate(element => element === document.activeElement)).toBe(true)
  await enterTeamKeyboard.press('Enter')
  await expect.poll(() => page.getByRole('button', { name: '对话', exact: true }).count()).toBe(1)
  await page.getByRole('heading', { name: '# delivery' }).waitFor()
  // The plugin page is unmounted rather than hidden behind the Team seat, the
  // rail stands down, and the browser seat's top row carries the leave action.
  await expect.poll(() => page.getByRole('button', { name: '对话', exact: true }).getAttribute('data-team-action')).toBe('leave')
  await expect.poll(() => pluginPanel.count()).toBe(0)
  await expect.poll(() => globalPanelsNav.count()).toBe(1)
  await expect.poll(() => globalPanelsNav.isVisible()).toBe(false)

  const leaveKeyboard = page.getByRole('button', { name: '对话', exact: true })
  await leaveKeyboard.focus()
  await expect.poll(() => leaveKeyboard.evaluate(element => element === document.activeElement)).toBe(true)
  await leaveKeyboard.press('Space')
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.agentTeamMode ?? null)).toBe(null)
  await expect.poll(() => globalPanelsNav.isVisible()).toBe(true)
  await globalPanelsNav.getByRole('button', { name: '团队', exact: true }).click()
  await expect.poll(() => page.getByRole('button', { name: '对话', exact: true }).count()).toBe(1)
  await page.setViewportSize({ width: 1440, height: 960 })

  expect(consoleWatch).toEqual({ warnings: [], pageErrors: [] })
}
import { join } from 'node:path'
import { writeFile, readFile } from 'node:fs/promises'
