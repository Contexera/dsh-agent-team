import { useEffect, useId, useState } from 'react'
import type { AgentTeamClientMemberStatus, AgentTeamMemberReminderView, AgentTeamReminderSchedule } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamSidebarProps } from './slots.ts'
import type { TeamKey } from './locales.ts'
import { formatAbsoluteTime } from './team-formatters.ts'
import { mintRequestId } from './requests.ts'
import createCss from './create.module.css'
import css from './sidebar.module.css'
import settingsCss from './team-settings.module.css'

function reminderTimingText(view: AgentTeamMemberReminderView, t: TeamSidebarProps['t']): string | undefined {
  if (view.pendingOccurrenceAt !== undefined) return t('memberReminderPending', { time: formatAbsoluteTime(view.pendingOccurrenceAt) })
  if (view.nextOccurrenceAt !== undefined) return t('memberReminderNext', { time: formatAbsoluteTime(view.nextOccurrenceAt) })
  if (view.lastOccurrenceAt !== undefined) return t('memberReminderLast', { time: formatAbsoluteTime(view.lastOccurrenceAt) })
  return undefined
}

/**
 * One Member's reminders that can still fire, in Member detail. Read-only by construction: the
 * Human sees what the Member asked of itself and may withdraw a reminder, but never invents one —
 * a reminder has exactly one recipient, and only that Member creates its own. Every write re-reads
 * the list, so the rows are never an optimistic guess at what the Host stored.
 */
export function MemberRemindersSection({ workspaceId, memberId, loadMemberReminders, cancelMemberReminder, disabled, t }: {
  readonly workspaceId: WorkspaceId
  readonly memberId: AgentTeamClientMemberStatus['member']['memberId']
  readonly loadMemberReminders: TeamSidebarProps['loadMemberReminders']
  readonly cancelMemberReminder: TeamSidebarProps['cancelMemberReminder']
  readonly disabled: boolean
  readonly t: TeamSidebarProps['t']
}) {
  const [reminders, setReminders] = useState<readonly AgentTeamMemberReminderView[]>()
  const [error, setError] = useState<string>()
  const [reloadToken, setReloadToken] = useState(0)
  const [withdrawing, setWithdrawing] = useState<AgentTeamMemberReminderView['reminder']['reminderRef']>()
  useEffect(() => {
    let mounted = true
    let pending: Promise<RemoteResult<readonly AgentTeamMemberReminderView[]>>
    try {
      pending = loadMemberReminders({ requestId: mintRequestId(), workspaceId, memberId })
    } catch (cause) {
      // A synchronously refused read (an undeclared remote, a dead scope) is the same retryable failure.
      setError(cause instanceof Error ? cause.message : String(cause))
      return
    }
    void pending.then(
      (result) => {
        if (!mounted) return
        if (result.ok) {
          setReminders(result.value)
          setError(undefined)
        } else {
          setError(result.error.message)
        }
      },
      (cause: unknown) => {
        if (!mounted) return
        setError(cause instanceof Error ? cause.message : String(cause))
      },
    )
    return () => { mounted = false }
  }, [loadMemberReminders, workspaceId, memberId, reloadToken])

  const cancel = async (reminderRef: AgentTeamMemberReminderView['reminder']['reminderRef']): Promise<void> => {
    if (withdrawing !== undefined) return
    setWithdrawing(reminderRef)
    try {
      const result = await cancelMemberReminder({ requestId: mintRequestId(), workspaceId, reminderRef })
      if (!result.ok) throw new Error(result.error.message)
      setReloadToken(token => token + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setWithdrawing(undefined)
    }
  }

  // The ledger keeps a reminder after it fires or is withdrawn, but Member detail is a
  // management surface: a row that can no longer fire has nothing left to manage.
  const manageable = reminders?.filter(view => view.reminder.state === 'active')
  const headingId = useId()
  return (
    <div className={createCss.section} role="group" aria-labelledby={headingId} data-team-member-reminders>
      <h3 className={settingsCss.groupHeading} id={headingId}>{t('memberReminders')}</h3>
      {manageable === undefined && error === undefined && <small className={css.editHint}>{t('memberRemindersLoading')}</small>}
      {manageable !== undefined && manageable.length === 0 && <small className={css.editHint}>{t('memberRemindersEmpty')}</small>}
      {manageable !== undefined && manageable.length > 0 && (
        <ul className={createCss.reminderList}>
          {manageable.map(view => (
            <ReminderRow
              key={view.reminder.reminderRef}
              view={view}
              disabled={disabled}
              withdrawing={withdrawing}
              onCancel={reminderRef => { void cancel(reminderRef) }}
              t={t}
            />
          ))}
        </ul>
      )}
      {error !== undefined && (
        <p className={createCss.failure} role="alert">
          <span>{t('memberRemindersFailed', { message: error })}</span>
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => { setError(undefined); setReloadToken(token => token + 1) }}>
            {t('retry')}
          </Button>
        </p>
      )}
    </div>
  )
}

/** A note long enough to dominate the row folds to a fixed preview with an expand toggle,
 *  reusing the Message body's alpha-mask fade so the cutoff reads as "there is more". */
const REMINDER_NOTE_EXPAND_CHARS = 120

/** One manageable reminder: the note leads, the schedule/state/timing facts and the withdraw
 *  control share a footer line, and an over-long note folds until expanded. */
function ReminderRow({ view, disabled, withdrawing, onCancel, t }: {
  readonly view: AgentTeamMemberReminderView
  readonly disabled: boolean
  readonly withdrawing: AgentTeamMemberReminderView['reminder']['reminderRef'] | undefined
  readonly onCancel: (reminderRef: AgentTeamMemberReminderView['reminder']['reminderRef']) => void
  readonly t: TeamSidebarProps['t']
}) {
  const [expanded, setExpanded] = useState(false)
  const note = view.reminder.note
  const clampable = note.length > REMINDER_NOTE_EXPAND_CHARS
  const timing = reminderTimingText(view, t)
  return (
    <li className={createCss.reminderRow}>
      <div className={createCss.reminderBody}>
        <span data-reminder-note="" className={`${createCss.reminderNote!} ${clampable && !expanded ? createCss.reminderNoteClamp! : ''}`}>{note}</span>
        {clampable && (
          <button type="button" className={createCss.reminderExpand} aria-expanded={expanded} onClick={() => { setExpanded(value => !value) }}>
            {expanded ? t('collapseMessage') : t('expandMessage')}
          </button>
        )}
        <div className={createCss.reminderFooter}>
          <p className={createCss.reminderFacts}>
            <span>{`${reminderScheduleText(view.reminder.schedule, t)} · ${t(REMINDER_STATE_KEYS[view.reminder.state])}`}</span>
            {timing !== undefined && <span>{timing}</span>}
          </p>
          {view.reminder.state === 'active' && (
            <Button
              className={createCss.reminderCancel!}
              size="sm"
              variant="ghost"
              aria-label={`${t('memberReminderCancel')} · ${note}`}
              disabled={disabled || withdrawing !== undefined}
              onClick={() => { onCancel(view.reminder.reminderRef) }}
            >
              {withdrawing === view.reminder.reminderRef ? t('memberReminderCancelling') : t('memberReminderCancel')}
            </Button>
          )}
        </div>
      </div>
    </li>
  )
}

/** The one label per stored state, so a new state cannot silently render as nothing. */
const REMINDER_STATE_KEYS = {
  active: 'memberReminderActive',
  done: 'memberReminderDone',
  cancelled: 'memberReminderCancelled',
} as const satisfies Record<AgentTeamMemberReminderView['reminder']['state'], TeamKey>

/** One schedule as the Human reads it: the stored form, with cron naming the zone it is read in. */
function reminderScheduleText(schedule: AgentTeamReminderSchedule, t: TeamSidebarProps['t']): string {
  if (schedule.kind === 'once') return `${t('memberReminderOnce')} ${formatAbsoluteTime(schedule.at)}`
  if (schedule.kind === 'every') return t('memberReminderEvery', { minutes: schedule.minutes })
  return t('memberReminderCron', { expression: schedule.expression })
}


/** Every label one row can show: what the Host reports, plus the endings a stop receipt names. */
