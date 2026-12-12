import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { AgentTeamClientMemberStatus, AgentTeamWorkerInspection, AgentTeamWorkerRef, AgentTeamWorkerRunView, AgentTeamWorkerStopResult } from '@contexera/dsh-agent-team/types'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button, IconChevronDownOutlineRegular, StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamSidebarProps } from './slots.ts'
import type { TeamKey } from './locales.ts'
import { formatMessageTime } from './team-time.ts'
import { workerEngineName } from './worker-copy.ts'
import createCss from './create.module.css'

type WorkerRunRowState = AgentTeamWorkerRunView['state'] | Extract<AgentTeamWorkerStopResult, { kind: 'ended' }>['state']

const WORKER_RUN_STATE_KEYS = {
  running: 'memberWorkerRunRunning',
  stopping: 'memberWorkerRunStopping',
  stopped: 'memberWorkerRunStopped',
  completed: 'memberWorkerRunCompleted',
  failed: 'memberWorkerRunFailed',
  unconfirmed: 'memberWorkerRunUnconfirmed',
} as const satisfies Record<WorkerRunRowState, TeamKey>

/** What the run reports into, in the words the Thread faces already use. */
function workerRunTargetText(run: AgentTeamWorkerRunView, t: TeamSidebarProps['t']): string {
  if (run.taskRef !== undefined) return t('memberWorkerTargetTask')
  if (run.threadRef !== undefined) return t('memberWorkerTargetThread')
  return t('memberWorkerTargetProject')
}

/**
 * What this surface knows about one row beyond its first read, in two separate
 * fields: the state a Host receipt confirmed, and the sentence of the latest
 * request. A request that never completed writes the sentence alone, so it can
 * explain itself without ever taking back a state the Host already confirmed.
 */
interface WorkerRunOutcome {
  readonly run: AgentTeamWorkerRunView
  /** Written only by a receipt that carries an execution fact. */
  readonly hostState?: WorkerRunRowState | undefined
  /** Written by any request: a diagnostic, an in-flight word, or a refusal. */
  readonly notice?: string | undefined
}

/**
 * One Member's running Worker executions, read from the Host that owns them.
 * Read-only by construction: the Human sees what this Host holds and may ask it
 * to stop one, but a stop is only reported as done when the engine confirmed its
 * cleanup. A failed stop keeps its row and its sentence across refreshes rather
 * than disappearing into a shorter list.
 */
export function MemberWorkerRunsSection({ workspaceId, memberId, loadWorkerRuns, stopWorker, inspectWorker, disabled, t }: {
  readonly workspaceId: WorkspaceId
  readonly memberId: AgentTeamClientMemberStatus['member']['memberId']
  readonly loadWorkerRuns: TeamSidebarProps['loadWorkerRuns']
  readonly stopWorker: TeamSidebarProps['stopWorker']
  readonly inspectWorker: TeamSidebarProps['inspectWorker']
  readonly disabled: boolean
  readonly t: TeamSidebarProps['t']
}) {
  const [runs, setRuns] = useState<readonly AgentTeamWorkerRunView[]>()
  const [error, setError] = useState<string>()
  const [reloadToken, setReloadToken] = useState(0)
  const [stopping, setStopping] = useState<string>()
  const [outcomes, setOutcomes] = useState<ReadonlyMap<string, WorkerRunOutcome>>(() => new Map())
  const [report, setReport] = useState<WorkerReportState>()
  const headingId = useId()
  // A read that answers after the surface moved on is not the answer to show:
  // each open bumps its generation, and only the current one lands.
  const reportGeneration = useRef(0)
  useEffect(() => {
    let mounted = true
    let pending: Promise<RemoteResult<{ readonly runs: readonly AgentTeamWorkerRunView[] }>>
    try {
      pending = loadWorkerRuns({ workspaceId, memberId })
    } catch (cause) {
      // A synchronously refused read (an undeclared remote, a dead scope) is the same retryable failure.
      setError(cause instanceof Error ? cause.message : String(cause))
      return
    }
    void pending.then(
      (result) => {
        if (!mounted) return
        if (result.ok) {
          setRuns(result.value.runs)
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
  }, [loadWorkerRuns, workspaceId, memberId, reloadToken])

  /**
   * Record a request that carried no execution fact: the sentence changes, and
   * whatever the Host last confirmed for this row stays exactly as it was.
   */
  const recordNotice = (run: AgentTeamWorkerRunView, notice: string): void => {
    setOutcomes(current => {
      const previous = current.get(run.workerRef)
      return new Map(current).set(run.workerRef, { run,
        ...(previous?.hostState === undefined ? {} : { hostState: previous.hostState }), notice })
    })
  }

  const stop = async (run: AgentTeamWorkerRunView): Promise<void> => {
    if (stopping !== undefined) return
    setStopping(run.workerRef)
    try {
      const result = await stopWorker({ workspaceId, memberId, workerRef: run.workerRef })
      if (!result.ok) {
        // A refused call says the request did not complete. It carries no
        // execution fact, so it may not take back a state the Host confirmed.
        recordNotice(run, result.error.message)
        return
      }
      const value = result.value
      // The Host's receipt is structured: an ending it decided, a cleanup still
      // in flight, or a handle it no longer holds. None of them is guessed here.
      setOutcomes(current => new Map(current).set(run.workerRef, value.kind === 'ended'
        ? { run, hostState: value.state, ...(value.diagnostic === undefined ? {} : { notice: value.diagnostic }) }
        : { run, hostState: value.kind === 'pending' ? 'stopping' : 'unconfirmed', notice: value.message }))
    } catch (cause) {
      // The row stays, and so does whatever the Host last confirmed: a request
      // that never completed is an explanation, not an execution fact.
      recordNotice(run, cause instanceof Error ? cause.message : String(cause))
    } finally {
      setStopping(undefined)
    }
  }

  /**
   * Read one ended run's diagnostic from its row. The Host answers the summary,
   * the native identities it recorded, and whatever the engine's own record
   * still holds; this surface only renders what it is given. The same control
   * folds the report away, including while its read is still in flight.
   */
  const inspect = async (workerRef: AgentTeamWorkerRef): Promise<void> => {
    if (report?.workerRef === workerRef) {
      reportGeneration.current += 1
      setReport(undefined)
      return
    }
    const current = ++reportGeneration.current
    setReport({ workerRef })
    try {
      const result = await inspectWorker({ workspaceId, memberId, workerRef })
      if (current !== reportGeneration.current) return
      setReport(result.ok ? { workerRef, value: result.value } : { workerRef, error: result.error.message })
    } catch (cause) {
      if (current !== reportGeneration.current) return
      setReport({ workerRef, error: cause instanceof Error ? cause.message : String(cause) })
    }
  }

  const listedRefs = new Set(runs?.map(run => run.workerRef))
  const rows: Array<{ readonly run: AgentTeamWorkerRunView; readonly outcome: WorkerRunOutcome | undefined }> =
    (runs ?? []).map(run => ({ run, outcome: outcomes.get(run.workerRef) }))
  for (const outcome of outcomes.values()) {
    if (!listedRefs.has(outcome.run.workerRef)) rows.push({ run: outcome.run, outcome })
  }
  return (
    <div className={createCss.section} role="group" aria-labelledby={headingId} data-team-member-workers>
      <div className={createCss.sectionHead}>
        <h3 className={createCss.groupHeading} id={headingId}>{t('memberWorkerRuns')}</h3>
        {runs === undefined && error === undefined && <small className={createCss.sectionHeadMeta}>{t('memberWorkerRunsLoading')}</small>}
        {runs !== undefined && <small className={createCss.sectionHeadMeta}>
          {rows.length === 0 ? t('memberWorkerRunsEmpty') : t('memberWorkerRunsWindow', { count: rows.length })}
        </small>}
      </div>
      {rows.length > 0 && (
        <ul className={createCss.reminderList}>
          {rows.map(({ run, outcome }) => <WorkerRunRow
            key={run.workerRef}
            run={run}
            state={outcome?.hostState ?? run.state}
            notice={outcome?.notice}
            report={report?.workerRef === run.workerRef ? report : undefined}
            disabled={disabled}
            stopDisabled={disabled || stopping !== undefined}
            stopping={stopping === run.workerRef}
            onStop={() => { void stop(run) }}
            onInspect={() => { void inspect(run.workerRef) }}
            t={t}
          />)}
        </ul>
      )}
      {error !== undefined && (
        <p className={createCss.failure} role="alert">
          <span>{t('memberWorkerRunsFailed', { message: error })}</span>
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => { setError(undefined); setReloadToken(token => token + 1) }}>
            {t('retry')}
          </Button>
        </p>
      )}
    </div>
  )
}

function WorkerTask({ task, engine }: { task: string; engine: string }) {
  const line = useRef<HTMLSpanElement>(null)
  const [clipped, setClipped] = useState(false)
  const [expanded, setExpanded] = useState(false)
  useLayoutEffect(() => {
    const element = line.current
    if (expanded) {
      element?.scrollIntoView({ block: 'nearest' })
      return
    }
    const row = element?.parentElement
    if (!element || !row || typeof ResizeObserver === 'undefined') return
    // Compare against the whole row so that adding the chevron cannot itself cause overflow.
    const measure = () => setClipped(element.scrollWidth > row.clientWidth)
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [task, engine, expanded, clipped])

  const label = <span ref={line} className={createCss.workerRunTask} data-worker-task="" title={task}>
    {`${engine} · ${task}`}
  </span>
  return clipped
    ? <button type="button" className={createCss.taskToggle} aria-expanded={expanded} onClick={() => { setExpanded(!expanded) }}>
        {label}
        <IconChevronDownOutlineRegular size={14} aria-hidden />
      </button>
    : label
}

function WorkerRunRow({ run, state, notice, report, disabled, stopDisabled, stopping, onStop, onInspect, t }: {
  readonly run: AgentTeamWorkerRunView
  readonly state: WorkerRunRowState
  readonly notice: string | undefined
  readonly report: WorkerReportState | undefined
  readonly disabled: boolean
  readonly stopDisabled: boolean
  readonly stopping: boolean
  readonly onStop: () => void
  readonly onInspect: () => void
  readonly t: TeamSidebarProps['t']
}) {
  const open = report !== undefined
  const row = useRef<HTMLLIElement>(null)
  const inspectButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    // A late report must not take the reader back to an action they have left.
    if (report && inspectButton.current === document.activeElement) row.current?.scrollIntoView?.({ block: 'nearest' })
  }, [report])
  const indicator = state === 'failed' ? 'error' : state === 'completed' ? 'done'
    : state === 'unconfirmed' ? 'warning' : state === 'stopped' ? 'idle' : 'ongoing'
  // Only an ended run has a native record the Host can return.
  const ended = state === 'stopped' || state === 'completed' || state === 'failed'
  return <li ref={row} className={createCss.reminderRow} data-worker-run={run.workerRef} data-worker-state={state}>
    <div className={createCss.reminderBody}>
      <WorkerTask task={run.task} engine={workerEngineName(t, run.engine)} />
      <div className={createCss.reminderFooter}>
        <p className={createCss.workerRunFacts}>
          <StateDot state={indicator} size={10} />
          {`${t(WORKER_RUN_STATE_KEYS[state])} · ${workerRunTargetText(run, t)} · `
            + t('memberWorkerStarted', { time: formatMessageTime(run.startedAt) })}
        </p>
        {(state === 'running' || state === 'stopping' || ended) && (
          <div className={createCss.reminderActions}>
            {(state === 'running' || state === 'stopping') && (
              <Button
                size="sm"
                variant="ghost"
                aria-label={t('memberWorkerStopAction', { task: run.task })}
                disabled={stopDisabled}
                onClick={() => { onStop() }}
              >
                {stopping || state === 'stopping' ? t('memberWorkerRunStopping') : t('memberWorkerStop')}
              </Button>
            )}
            {ended && (
              <Button
                ref={inspectButton}
                size="sm"
                variant="ghost"
                aria-label={open
                  ? t('memberWorkerInspectHideAction', { task: run.task })
                  : t('memberWorkerInspectAction', { task: run.task })}
                aria-expanded={open}
                disabled={disabled}
                onClick={() => { onInspect() }}
              >
                {open ? t('memberWorkerInspectHide') : t('memberWorkerInspect')}
              </Button>
            )}
          </div>
        )}
      </div>
      {notice !== undefined && <p className={createCss.error} role="alert">{notice}</p>}
      {state === 'unconfirmed' && <small className={createCss.state}>{t('memberWorkerStopUnconfirmedHint')}</small>}
      {report !== undefined && <WorkerReport report={report} t={t} />}
    </div>
  </li>
}

/** One open diagnostic: the run it belongs to, and what the Host answered. */
interface WorkerReportState {
  readonly workerRef: string
  readonly value?: AgentTeamWorkerInspection | undefined
  readonly error?: string | undefined
}

/**
 * The Host's report as it came: the summary the Thread already carries, the
 * native identities the settlement recorded, and the bounded fragments the
 * engine's own record still answers — or the reason it cannot. Nothing here is
 * derived from a refusal.
 */
function WorkerReport({ report, t }: { readonly report: WorkerReportState; readonly t: TeamSidebarProps['t'] }) {
  if (report.value === undefined) {
    // A read in flight is a status; a read that failed is the same failure every
    // other read on this page reports, so it is an alert.
    return report.error === undefined
      ? <p className={createCss.state} role="status">{t('memberWorkerInspectLoading')}</p>
      : <p className={createCss.error} role="alert">{t('memberWorkerInspectFailed', { message: report.error })}</p>
  }
  const value = report.value
  const native = [
    value.native.threadId === undefined ? undefined : t('memberWorkerInspectNativeThread', { id: value.native.threadId }),
    value.native.turnId === undefined ? undefined : t('memberWorkerInspectNativeTurn', { id: value.native.turnId }),
    value.native.storage === undefined ? undefined : t('memberWorkerInspectNativeRecord', { path: value.native.storage }),
  ].filter((line): line is string => line !== undefined)
  return (
    <div className={`${createCss.reminderFacts} ${createCss.workerReport}`} data-worker-report={value.workerRef}>
      <p className={createCss.reportLine}>{`${t('memberWorkerInspectSummary')}: ${value.summary}`}</p>
      {value.stage !== undefined && <p className={createCss.reportLine}>{t('memberWorkerInspectStage', { stage: value.stage })}</p>}
      {native.length === 0
        ? <p className={createCss.reportLine}>{t('memberWorkerInspectNoNative')}</p>
        : native.map(line => <p key={line} className={createCss.reportLine}>{line}</p>)}
      {value.history.kind === 'read' ? (
        <>
          <p className={createCss.reportLine}>{t('memberWorkerInspectFragments')}</p>
          {value.history.fragments.length === 0
            ? <p className={createCss.reportLine}>{t('memberWorkerInspectNoFragments')}</p>
            : <ul className={createCss.reportList}>{value.history.fragments.map((fragment, index) => (
              // Two fragments of one kind are ordinary (an interrupted turn and a
              // failed one), so the position is part of the identity.
              <li key={`${fragment.kind}-${index}`}>{`${fragment.kind}: ${fragment.text}`}</li>
            ))}</ul>}
          {value.history.withheld > 0
            && <p className={createCss.reportLine}>{t('memberWorkerInspectWithheld', { count: value.history.withheld })}</p>}
          {value.history.truncated && <p className={createCss.reportLine}>{t('memberWorkerInspectTruncated')}</p>}
        </>
      ) : <p className={createCss.reportLine}>{value.history.reason}</p>}
    </div>
  )
}
