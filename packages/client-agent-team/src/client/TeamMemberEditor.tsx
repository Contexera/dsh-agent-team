import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { AgentTeamClientMemberStatus, AgentTeamModelSelection, AgentTeamRequestId } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TeamSidebarProps } from './slots.ts'
import { TeamMemberImpactNotice } from './TeamMemberImpactNotice.tsx'
import type { TeamWorkspaceChoice } from './TeamWorkspaceSelector.tsx'
import { ModelPickerField, sameModel } from './MemberModelPicker.tsx'
import { TeamMemberAvatar } from './TeamMemberAvatar.tsx'
import { MemberRemindersSection } from './MemberRemindersSection.tsx'
import { MemberWorkerRunsSection } from './MemberWorkerRunsSection.tsx'
import { isUncertainRemoteFailure, mintRequestId } from './requests.ts'
import { useEditDialogSave } from './team-dialog-save.ts'
import { TeamEditorDialog, TeamEditorFields } from './TeamEditorDialog.tsx'
import createCss from './create.module.css'

/**
 * The manual generation swap: an operator intervention, not a profile fact, so
 * it lives outside the edit form like the reminders and the Worker runs. One
 * click arms it — the notice names what the swap costs before it is spent — and
 * the second click spends it; the Host's answer is the only confirmation, with
 * a guard's keep reason rendered verbatim rather than softened.
 */
export function MemberRecycleSection({ status, recycleMember, disabled, t }: {
  readonly status: AgentTeamClientMemberStatus
  readonly recycleMember: TeamSidebarProps['recycleMember']
  readonly disabled: boolean
  readonly t: TeamSidebarProps['t']
}) {
  const headingId = useId()
  const [armed, setArmed] = useState(false)
  const [pending, setPending] = useState(false)
  const [outcome, setOutcome] = useState<{ text: string; failure: boolean }>()
  const name = status.member.handle.replace(/^@/, '')
  const busy = disabled || pending
  const recycle = async (): Promise<void> => {
    if (pending) return
    setPending(true)
    try {
      const result = await recycleMember({
        requestId: mintRequestId(),
        workspaceId: status.member.workspaceId,
        memberId: status.member.memberId,
      })
      setArmed(false)
      if (!result.ok) {
        setOutcome({ text: result.error.message, failure: true })
      } else if (result.value.outcome === 'recycled') {
        setOutcome({ text: t('recycleAgentDone', { name }), failure: false })
      } else {
        setOutcome({ text: t('recycleAgentKept', { reason: result.value.reason ?? '' }), failure: true })
      }
    } catch (cause) {
      setArmed(false)
      setOutcome({ text: cause instanceof Error ? cause.message : String(cause), failure: true })
    } finally {
      setPending(false)
    }
  }
  return (
    <div className={createCss.section} role="group" aria-labelledby={headingId} data-team-member-recycle>
      <div className={createCss.recycleRow}>
        <div className={createCss.recycleInfo}>
          <h3 className={createCss.groupHeading} id={headingId}>{t('recycleSectionTitle')}</h3>
          <p className={createCss.notice}>{armed ? t('recycleAgentNotice', { name }) : t('recycleIntro')}</p>
        </div>
        <div className={createCss.recycleActions}>
          <Button size="sm" variant="outline" disabled={busy} aria-expanded={armed}
            onClick={() => { setOutcome(undefined); setArmed(!armed) }}>
            {armed ? t('recycleAgentDismiss') : t('recycleAgent')}
          </Button>
          {armed && <Button size="sm" variant="primary" disabled={busy} onClick={() => { void recycle() }}>
            {t('recycleAgentConfirm')}
          </Button>}
        </div>
      </div>
      {outcome !== undefined && outcome.failure && <p className={createCss.error} role="alert">{outcome.text}</p>}
      {outcome !== undefined && !outcome.failure && <p className={createCss.notice} role="status">{outcome.text}</p>}
    </div>
  )
}


/** Participating Workspaces for one Agent, marking its immutable creation Workspace and offering non-optimistic join/withdraw controls. */
function MemberWorkspacesSection({
  status,
  workspaces,
  loadMembers,
  joinWorkspace,
  leaveWorkspace,
  loadMemberImpact,
  disabled,
  onCommitted,
  t,
}: {
  readonly status: AgentTeamClientMemberStatus
  readonly workspaces: readonly TeamWorkspaceChoice[]
  readonly loadMembers?: TeamSidebarProps['loadMembers'] | undefined
  readonly joinWorkspace?: TeamSidebarProps['joinWorkspace'] | undefined
  readonly loadMemberImpact?: TeamSidebarProps['loadMemberImpact'] | undefined
  readonly leaveWorkspace?: TeamSidebarProps['leaveWorkspace'] | undefined
  readonly disabled?: boolean | undefined
  readonly onCommitted?: (() => Promise<void> | void) | undefined
  readonly t: TeamSidebarProps['t']
}) {
  const headingId = useId()
  const [pendingWorkspaceId, setPendingWorkspaceId] = useState<WorkspaceId>()
  const [actionKind, setActionKind] = useState<'join' | 'leave'>()
  const [confirmingWorkspaceId, setConfirmingWorkspaceId] = useState<WorkspaceId>()
  const [actionError, setActionError] = useState<string>()
  const [conflicts, setConflicts] = useState<ReadonlySet<WorkspaceId>>(new Set())
  const [committedWorkspaceIds, setCommittedWorkspaceIds] = useState<readonly WorkspaceId[]>()
  const pendingRequestsRef = useRef(new Map<string, AgentTeamRequestId>())

  useEffect(() => {
    setCommittedWorkspaceIds(undefined)
  }, [status.member.memberId, status.workspaceIds])

  const activeWorkspaceIds = committedWorkspaceIds ?? status.workspaceIds
  const titles = useMemo(() => new Map(workspaces.map(workspace => [workspace.workspaceId, workspace.title])), [workspaces])
  const ordered = useMemo(() => [
    ...(activeWorkspaceIds.includes(status.member.workspaceId) ? [status.member.workspaceId] : []),
    ...activeWorkspaceIds.filter(id => id !== status.member.workspaceId),
  ], [activeWorkspaceIds, status.member.workspaceId])
  const joinable = useMemo(
    () => workspaces.filter(workspace => !activeWorkspaceIds.includes(workspace.workspaceId)),
    [workspaces, activeWorkspaceIds],
  )
  const cleanHandle = status.member.handle.replace(/^@/, '')

  useEffect(() => {
    if (loadMembers === undefined || joinWorkspace === undefined || joinable.length === 0) {
      setConflicts(new Set())
      return
    }
    let mounted = true
    const lower = cleanHandle.normalize('NFKC').trim().toLowerCase()
    void Promise.allSettled(joinable.map(async workspace => {
      const result = await loadMembers({ workspaceId: workspace.workspaceId })
      if (!result.ok) return undefined
      const collided = result.value.some(entry =>
        entry.member.state !== 'archived'
        && entry.member.state !== 'inactive'
        && entry.member.memberId !== status.member.memberId
        && entry.member.handle.replace(/^@/, '').normalize('NFKC').trim().toLowerCase() === lower)
      return collided ? workspace.workspaceId : undefined
    })).then(results => {
      if (!mounted) return
      const found = results.flatMap(entry => entry.status === 'fulfilled' && entry.value !== undefined ? [entry.value] : [])
      setConflicts(new Set(found))
    })
    return () => { mounted = false }
  }, [loadMembers, joinWorkspace, joinable, cleanHandle, status.member.memberId])

  if (ordered.length === 0) return null
  const busy = disabled === true || pendingWorkspaceId !== undefined

  const runJoin = async (targetWorkspaceId: WorkspaceId): Promise<void> => {
    if (joinWorkspace === undefined || pendingWorkspaceId !== undefined) return
    setPendingWorkspaceId(targetWorkspaceId)
    setActionKind('join')
    setActionError(undefined)
    const requestKey = `join:${targetWorkspaceId}`
    const requestId = pendingRequestsRef.current.get(requestKey) ?? mintRequestId()
    pendingRequestsRef.current.set(requestKey, requestId)
    try {
      const result = await joinWorkspace({
        requestId,
        memberId: status.member.memberId,
        workspaceId: targetWorkspaceId,
      })
      if (!result.ok) {
        if (!isUncertainRemoteFailure(result.error)) pendingRequestsRef.current.delete(requestKey)
        throw new Error(result.error.message)
      }
      pendingRequestsRef.current.delete(requestKey)
      setCommittedWorkspaceIds([...activeWorkspaceIds, result.value.workspaceId])
      await onCommitted?.()
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : String(cause))
      void onCommitted?.()
    } finally {
      setPendingWorkspaceId(undefined)
      setActionKind(undefined)
    }
  }

  const runWithdraw = async (targetWorkspaceId: WorkspaceId): Promise<void> => {
    if (leaveWorkspace === undefined || pendingWorkspaceId !== undefined) return
    setPendingWorkspaceId(targetWorkspaceId)
    setActionKind('leave')
    setActionError(undefined)
    setConfirmingWorkspaceId(undefined)
    const requestKey = `leave:${targetWorkspaceId}`
    const requestId = pendingRequestsRef.current.get(requestKey) ?? mintRequestId()
    pendingRequestsRef.current.set(requestKey, requestId)
    try {
      const result = await leaveWorkspace({
        requestId,
        memberId: status.member.memberId,
        workspaceId: targetWorkspaceId,
      })
      if (!result.ok) {
        if (!isUncertainRemoteFailure(result.error)) pendingRequestsRef.current.delete(requestKey)
        throw new Error(result.error.message)
      }
      pendingRequestsRef.current.delete(requestKey)
      setCommittedWorkspaceIds(activeWorkspaceIds.filter(id => id !== result.value.workspaceId))
      await onCommitted?.()
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : String(cause))
      void onCommitted?.()
    } finally {
      setPendingWorkspaceId(undefined)
      setActionKind(undefined)
    }
  }

  return (
    <div className={createCss.section} role="group" aria-labelledby={headingId} data-team-member-workspaces>
      <div className={createCss.sectionHead}>
        <h3 className={createCss.groupHeading} id={headingId}>{t('memberWorkspacesTitle')}</h3>
        {ordered.length > 1 && <span className={createCss.sectionHeadMeta}>{t('memberWorkspacesCount', { count: ordered.length })}</span>}
      </div>
      <ul className={createCss.workspaceList}>
        {ordered.map(id => {
          const isHome = id === status.member.workspaceId
          const withdrawingThis = pendingWorkspaceId === id && actionKind === 'leave'
          return (
            <li key={id} className={createCss.workspaceItem}>
              <span className={createCss.workspaceName}>{titles.get(id) ?? id}</span>
              {isHome && <span className={createCss.workspaceHomeBadge}>{t('memberWorkspaceHome')}</span>}
              {!isHome && leaveWorkspace !== undefined && (
                <button
                  type="button"
                  className={createCss.workspaceAction}
                  disabled={busy || confirmingWorkspaceId === id}
                  onClick={() => { setConfirmingWorkspaceId(id) }}
                >
                  {withdrawingThis ? t('memberWorkspaceWithdrawing') : t('memberWorkspaceWithdraw')}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {confirmingWorkspaceId !== undefined && ordered.includes(confirmingWorkspaceId) && (
        <div className={createCss.leaveConfirm} role="group" aria-label={t('memberWorkspaceWithdrawConfirm')}>
          <span className={createCss.notice}>{t('memberWorkspaceWithdrawNotice', { workspace: titles.get(confirmingWorkspaceId) ?? confirmingWorkspaceId })}</span>
          {loadMemberImpact && <TeamMemberImpactNotice key={confirmingWorkspaceId}
            memberId={status.member.memberId} loadMemberImpact={loadMemberImpact} workspaces={workspaces}
            workspaceId={confirmingWorkspaceId} t={t} />}
          <span className={createCss.confirmActions}>
            <Button size="sm" variant="ghost" autoFocus onClick={() => { setConfirmingWorkspaceId(undefined) }}>{t('cancel')}</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { void runWithdraw(confirmingWorkspaceId) }}>{t('memberWorkspaceWithdrawConfirm')}</Button>
          </span>
        </div>
      )}
      {ordered.length > 1 && <p className={createCss.notice}>{t('memberWorkspacesSharedHint')}</p>}
      {joinWorkspace !== undefined && joinable.length > 0 && (
        <div className={createCss.joinableGroup}>
          <span className={createCss.joinableLabel}>{t('memberWorkspacesJoinableTitle')}</span>
          <p className={createCss.notice}>{t('memberWorkspacesJoinHint')}</p>
          <ul className={createCss.joinableList}>
            {joinable.map(workspace => {
              const conflict = conflicts.has(workspace.workspaceId)
              const joiningThis = pendingWorkspaceId === workspace.workspaceId && actionKind === 'join'
              return (
                <li key={workspace.workspaceId} className={createCss.joinableRow}>
                  <div className={createCss.joinableCopy}>
                    <span className={createCss.workspaceName}>{workspace.title}</span>
                    {conflict && (
                      <span className={createCss.joinableConflict}>
                        {t('memberWorkspacesHandleConflict', { name: cleanHandle })}
                      </span>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || conflict}
                    onClick={() => { void runJoin(workspace.workspaceId) }}
                  >
                    {joiningThis ? t('memberWorkspaceJoining') : t('memberWorkspaceJoin')}
                  </Button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {actionError !== undefined && <p className={createCss.error} role="alert">{actionError}</p>}
    </div>
  )
}

export function AgentEditorDialog({ status, workspaces = [], loadMembers, joinWorkspace, leaveWorkspace, loadMemberImpact, updateMember, recycleMember, loadModels, loadMemberReminders, cancelMemberReminder, loadWorkerRuns, stopWorker, inspectWorker, onCommitted, onClose, t }: {
  readonly status: AgentTeamClientMemberStatus
  readonly workspaces?: readonly TeamWorkspaceChoice[]
  readonly loadMembers?: TeamSidebarProps['loadMembers'] | undefined
  readonly joinWorkspace?: TeamSidebarProps['joinWorkspace'] | undefined
  readonly loadMemberImpact?: TeamSidebarProps['loadMemberImpact'] | undefined
  readonly leaveWorkspace?: TeamSidebarProps['leaveWorkspace'] | undefined
  readonly updateMember: TeamSidebarProps['updateMember']
  readonly recycleMember: TeamSidebarProps['recycleMember']
  readonly loadModels: TeamSidebarProps['loadModels']
  readonly loadMemberReminders: TeamSidebarProps['loadMemberReminders']
  readonly cancelMemberReminder: TeamSidebarProps['cancelMemberReminder']
  readonly loadWorkerRuns: TeamSidebarProps['loadWorkerRuns']
  readonly stopWorker: TeamSidebarProps['stopWorker']
  readonly inspectWorker: TeamSidebarProps['inspectWorker']
  readonly onCommitted: () => Promise<void> | void
  readonly onClose: () => void
  readonly t: TeamSidebarProps['t']
}) {
  const memberId = status.member.memberId
  const [handle, setHandle] = useState(status.member.handle)
  const [description, setDescription] = useState(status.member.description)
  const [model, setModel] = useState<AgentTeamModelSelection | undefined>(status.member.model)
  const { saving, error, save, invalidate } = useEditDialogSave({
    save: updateMember,
    onCommitted,
    onClose,
  })
  const dirty = handle.trim() !== status.member.handle || description.trim() !== status.member.description
    || !sameModel(model, status.member.model)
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const normalizedHandle = handle.trim()
    const normalizedDescription = description.trim()
    if (saving || !dirty || normalizedHandle.length === 0) return
    const payload = {
      memberId,
      handle: normalizedHandle,
      description: normalizedDescription,
      // A profile-only edit must still work if the stored model is no longer listed.
      ...(model === undefined || sameModel(model, status.member.model) ? {} : { model }),
    }
    await save(previous => previous !== undefined && previous.memberId === payload.memberId
      && previous.handle === payload.handle && previous.description === payload.description
      && sameModel(previous.model, payload.model) ? previous : {
      requestId: mintRequestId(),
      ...payload,
    })
  }

  return (
    <TeamEditorDialog
      open
      onClose={onClose}
      title={t('editAgent')}
      avatar={<TeamMemberAvatar status={status} t={t} />}
      subject={`@${status.member.handle.replace(/^@/, '')}`}
      busy={saving}
      error={error}
      t={t}
      submit={<Button type="submit" form="team-agent-edit-form" variant="primary" disabled={saving || !dirty || handle.trim().length === 0}>{saving ? t('editSaving') : t('editSave')}</Button>}
    >
      <form id="team-agent-edit-form" className={createCss.form} onSubmit={event => { void submit(event) }}>
        <TeamEditorFields kind="agent" name={handle} description={description} disabled={saving} t={t}
          onNameChange={value => { setHandle(value); invalidate() }}
          onDescriptionChange={value => { setDescription(value); invalidate() }} />
        <ModelPickerField model={model} onModelChange={choice => { invalidate(); setModel(choice) }} loadModels={loadModels} disabled={saving} t={t} />
      </form>
      {/* Outside the form: participating Workspaces are ledger relations, shown and controlled non-optimistically. */}
      <MemberWorkspacesSection
        status={status}
        workspaces={workspaces}
        loadMembers={loadMembers}
        joinWorkspace={joinWorkspace}
        leaveWorkspace={leaveWorkspace}
        loadMemberImpact={loadMemberImpact}
        disabled={saving}
        onCommitted={onCommitted}
        t={t}
      />
      {/* Outside the form: a generation swap is its own write, never part of the profile save. */}
      <MemberRecycleSection status={status} recycleMember={recycleMember} disabled={saving} t={t} />
      {/* Outside the form: a reminder withdrawal is its own write, never part of the profile save. */}
      <MemberRemindersSection
        workspaceId={status.member.workspaceId}
        memberId={memberId}
        loadMemberReminders={loadMemberReminders}
        cancelMemberReminder={cancelMemberReminder}
        disabled={saving}
        t={t}
      />
      <MemberWorkerRunsSection
        workspaceId={status.member.workspaceId}
        memberId={memberId}
        loadWorkerRuns={loadWorkerRuns}
        stopWorker={stopWorker}
        inspectWorker={inspectWorker}
        disabled={saving}
        t={t}
      />
    </TeamEditorDialog>
  )
}
