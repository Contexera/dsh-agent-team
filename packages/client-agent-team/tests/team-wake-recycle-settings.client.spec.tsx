// @vitest-environment jsdom
/**
 * The wake-recycling group on the Team settings page: the master switch over
 * three ceilings, the idle span typed in minutes and stored in milliseconds,
 * and both counts in the capacity spelling the compaction threshold taught.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { stubConfigForm } from '@deepseek-ai/dsh-client-test-runtime'
import { zh } from '../src/client/locales.ts'
import { WakeRecycleConfigController, wakeRecycleConfigScope, type TeamConfigSection } from '../src/client/team-config.ts'
import { renderTeamSettingsSection } from './bench/client-fixtures.tsx'

/** The group as the Host resolves it with nothing stored. */
const DEFAULTS = {
  enabled: true,
  idleMs: 3_600_000,
  minContextTokens: 128_000,
  maxEvents: 20_000,
}

/** One Host row stub: the resolved value, the composition layer under it, and the raw user layer. */
function hostRow(options: {
  wakeRecycle?: Record<string, unknown>
  userWakeRecycle?: Record<string, unknown>
  baseWakeRecycle?: Record<string, unknown>
  revision?: number
} = {}) {
  const form = stubConfigForm<TeamConfigSection>()
  form.publish({
    status: 'ready',
    writable: true,
    revision: options.revision ?? 1,
    value: { wakeRecycle: options.wakeRecycle ?? DEFAULTS } as TeamConfigSection,
    base: { wakeRecycle: options.baseWakeRecycle },
    user: options.userWakeRecycle === undefined ? {} : { wakeRecycle: options.userWakeRecycle },
  })
  return form
}

/** Render the page with the real controller over one stubbed row. */
function renderSection(row = hostRow()) {
  const wakeRecycleConfig = new WakeRecycleConfigController(wakeRecycleConfigScope(row.scope))
  const rendered = renderTeamSettingsSection({ wakeRecycleConfig })
  return { ...rendered, row, wakeRecycleConfig }
}

/** The wake-recycling group's own region, opened: the group is a disclosure like the Worker group. */
async function group() {
  const region = await screen.findByRole('region', { name: zh.wakeRecycleTitle })
  const toggle = within(region).getByRole('button', { name: new RegExp(zh.wakeRecycleTitle) })
  if (toggle.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle)
  return within(region)
}

/** The closed row itself: what the page shows before anyone opens it. */
async function closedGroup() {
  return within(await screen.findByRole('region', { name: zh.wakeRecycleTitle }))
}

afterEach(cleanup)

describe('Team settings page: the wake-recycling group', () => {
  it('renders the resolved defaults: the switch on, the idle span in minutes, both counts in capacity spelling', async () => {
    renderSection()
    const region = await group()
    expect(region.getByRole('switch', { name: zh.wakeRecycleEnabled }).getAttribute('aria-checked')).toBe('true')
    expect((region.getByLabelText(zh.wakeRecycleIdleMinutes) as HTMLInputElement).value).toBe('60')
    expect((region.getByLabelText(zh.wakeRecycleMinContextTokens) as HTMLInputElement).value).toBe('128K')
    expect((region.getByLabelText(zh.wakeRecycleMaxEvents) as HTMLInputElement).value).toBe('20K')
    // Resolved from the schema default, not stored: no override badge anywhere.
    expect(region.queryByText(zh.overridden)).toBeNull()
  })

  it('writes the idle minutes back as stored milliseconds', async () => {
    const { row } = renderSection()
    const region = await group()
    fireEvent.change(region.getByLabelText(zh.wakeRecycleIdleMinutes), { target: { value: '120' } })
    fireEvent.click(region.getByRole('button', { name: zh.save }))
    await waitFor(() => {
      expect(row.mutate).toHaveBeenCalledWith(
        [{ op: 'set', path: ['wakeRecycle', 'idleMs'], value: 7_200_000 }],
        1,
      )
    })
  })

  it('writes a typed event ceiling as a plain count on its own leaf', async () => {
    const { row } = renderSection()
    const region = await group()
    fireEvent.change(region.getByLabelText(zh.wakeRecycleMaxEvents), { target: { value: '10K' } })
    fireEvent.click(region.getByRole('button', { name: zh.save }))
    await waitFor(() => {
      expect(row.mutate).toHaveBeenCalledWith(
        [{ op: 'set', path: ['wakeRecycle', 'maxEvents'], value: 10_000 }],
        1,
      )
    })
  })

  it('rejects a fractional or negative idle span before any round trip', async () => {
    const { row } = renderSection()
    const region = await group()
    fireEvent.change(region.getByLabelText(zh.wakeRecycleIdleMinutes), { target: { value: '1.5' } })
    expect(region.getByText(zh.wakeRecycleIdleMinutesInvalid)).not.toBeNull()
    expect((region.getByRole('button', { name: zh.save }) as HTMLButtonElement).disabled).toBe(true)
    expect(row.mutate).not.toHaveBeenCalled()
  })

  it('locks the ceilings while the switch is off and stages the switch as its own leaf', async () => {
    const { row } = renderSection()
    const region = await group()
    fireEvent.click(region.getByRole('switch', { name: zh.wakeRecycleEnabled }))
    fireEvent.click(region.getByRole('button', { name: zh.save }))
    await waitFor(() => {
      expect(row.mutate).toHaveBeenCalledWith(
        [{ op: 'set', path: ['wakeRecycle', 'enabled'], value: false }],
        1,
      )
    })
  })

  it('disables the three ceiling fields when the group is off', async () => {
    renderSection(hostRow({ wakeRecycle: { ...DEFAULTS, enabled: false } }))
    const region = await group()
    expect((region.getByLabelText(zh.wakeRecycleIdleMinutes) as HTMLInputElement).disabled).toBe(true)
    expect((region.getByLabelText(zh.wakeRecycleMinContextTokens) as HTMLInputElement).disabled).toBe(true)
    expect((region.getByLabelText(zh.wakeRecycleMaxEvents) as HTMLInputElement).disabled).toBe(true)
    expect((region.getByRole('switch', { name: zh.wakeRecycleEnabled }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('marks a stored override and clears it back to inheriting', async () => {
    const row = hostRow({ userWakeRecycle: { maxEvents: 10_000 } })
    renderSection(row)
    const region = await group()
    expect(region.getByText(zh.overridden)).not.toBeNull()
    fireEvent.change(region.getByLabelText(zh.wakeRecycleMaxEvents), { target: { value: '' } })
    fireEvent.click(region.getByRole('button', { name: zh.save }))
    await waitFor(() => {
      expect(row.mutate).toHaveBeenCalledWith([{ op: 'unset', path: ['wakeRecycle', 'maxEvents'] }], 1)
    })
  })

  it('opens closed, stating whether recycling is on and the two ceilings in one line', async () => {
    renderSection()
    const region = await closedGroup()
    const toggle = region.getByRole('button', { name: new RegExp(zh.wakeRecycleTitle) })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    // Closed, no control is mounted at all: the body is hidden, not merely styled away.
    expect(region.queryByRole('switch')).toBeNull()
    expect(region.getByText(zh.wakeRecycleCollapsedOnWith.replace('{details}', '闲置 60 分钟 · 上限 20K'))).not.toBeNull()
  })

  it('says it is off in the closed row when the switch is staged off', async () => {
    renderSection(hostRow({ wakeRecycle: { ...DEFAULTS, enabled: false } }))
    const region = await closedGroup()
    expect(region.getByText(zh.wakeRecycleCollapsedOff, { exact: true })).not.toBeNull()
  })

  it('leaves an unreadable draft out of the summary instead of echoing it', async () => {
    renderSection()
    const opened = await group()
    fireEvent.change(opened.getByLabelText(zh.wakeRecycleMaxEvents), { target: { value: 'lots' } })
    // The staged draft is what the summary reads, but a draft the field cannot
    // read is dropped rather than repeated back as if it were a setting. The
    // whole line is asserted, not a prefix: keeping only the leading phrase
    // would let `上限 lots` back in and still pass.
    const region = await closedGroup()
    const summary = region.getByRole('button', { name: new RegExp(zh.wakeRecycleTitle) })
    const idleOnly = zh.wakeRecycleCollapsedOnWith.replace('{details}', zh.wakeRecycleCollapsedIdle.replace('{minutes}', '60'))
    expect(summary.textContent).toBe(zh.wakeRecycleTitle + idleOnly)
    expect(summary.textContent).not.toContain('lots')
  })

  it('drops only the field it cannot read, keeping the other ceiling in the summary', async () => {
    renderSection()
    const opened = await group()
    fireEvent.change(opened.getByLabelText(zh.wakeRecycleIdleMinutes), { target: { value: '1.5' } })
    const region = await closedGroup()
    const summary = region.getByRole('button', { name: new RegExp(zh.wakeRecycleTitle) })
    // The bad idle span leaves, the readable ceiling stays: one broken draft does
    // not empty the whole line, and the line is still exactly these two parts.
    expect(summary.textContent).toBe(zh.wakeRecycleTitle
      + zh.wakeRecycleCollapsedOnWith.replace('{details}', zh.wakeRecycleCollapsedCeiling.replace('{events}', '20K')))
    expect(summary.textContent).not.toContain('1.5')
  })

  it('notifies the shared identity only after a save is accepted', async () => {
    const row = hostRow()
    const accepted = vi.fn()
    const scope = wakeRecycleConfigScope(row.scope, accepted)
    await scope.mutate([{ op: 'set', path: ['maxEvents'], value: 10_000 }], row.scope.getSnapshot().revision)
    expect(accepted).toHaveBeenCalledTimes(1)
    row.mutate.mockResolvedValueOnce(false)
    await scope.mutate([{ op: 'set', path: ['maxEvents'], value: 9_000 }], row.scope.getSnapshot().revision)
    expect(accepted).toHaveBeenCalledTimes(1)
  })
})
