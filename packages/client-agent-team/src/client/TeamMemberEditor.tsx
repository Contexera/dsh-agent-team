import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { AgentTeamClientMemberStatus, AgentTeamExtraToolGrantsResult, AgentTeamMemberServiceSubscription, AgentTeamModelSelection, AgentTeamRequestId } from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { MemberToolChoices } from './MemberToolChoices.tsx'
import { isGrantUnavailable } from './extra-tool-grants.ts'
import type { TeamSidebarProps } from './slots.ts'
import { TeamMemberImpactNotice } from './TeamMemberImpactNotice.tsx'
import type { TeamWorkspaceChoice } from './TeamWorkspaceSelector.tsx'
import { ModelPickerField, sameModel } from './MemberModelPicker.tsx'
import { TeamMemberAvatar } from './TeamMemberAvatar.tsx'
import { MemberAvatarSection } from './MemberAvatarSection.tsx'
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

function sameGrantIds(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false
  const a = [...left].sort()
  const b = [...right].sort()
  return a.every((id, index) => id === b[index])
}

function sameServiceSubscriptions(
  left: readonly AgentTeamMemberServiceSubscription[],
  right: readonly AgentTeamMemberServiceSubscription[],
): boolean {
  if (left.length !== right.length) return false
  const sort = (list: readonly AgentTeamMemberServiceSubscription[]) =>
    [...list].sort((a, b) => (a.serviceId < b.serviceId ? -1 : a.serviceId > b.serviceId ? 1 : 0))
  const a = sort(left)
  const b = sort(right)
  return a.every((sub, index) => sub.serviceId === b[index]!.serviceId && sub.confirmedRevision === b[index]!.confirmedRevision)
}

export function AgentEditorDialog({ status, workspaces = [], loadMembers, joinWorkspace, leaveWorkspace, loadMemberImpact, updateMember, recycleMember, loadModels, loadMemberReminders, loadExtraToolGrants, cancelMemberReminder, loadWorkerRuns, stopWorker, inspectWorker, askManager, onCommitted, onClose, t }: {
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
  readonly loadExtraToolGrants?: TeamSidebarProps['loadExtraToolGrants'] | undefined
  readonly cancelMemberReminder: TeamSidebarProps['cancelMemberReminder']
  readonly loadWorkerRuns: TeamSidebarProps['loadWorkerRuns']
  readonly stopWorker: TeamSidebarProps['stopWorker']
  readonly inspectWorker: TeamSidebarProps['inspectWorker']
  readonly askManager?: ((draftPrompt: string) => void) | undefined
  readonly onCommitted: () => Promise<void> | void
  readonly onClose: () => void
  readonly t: TeamSidebarProps['t']
}) {
  const memberId = status.member.memberId
  const extraToolsHeadingId = useId()
  const [handle, setHandle] = useState(status.member.handle)
  const [description, setDescription] = useState(status.member.description)
  const [model, setModel] = useState<AgentTeamModelSelection | undefined>(status.member.model)
  const [extraGrantsData, setExtraGrantsData] = useState<AgentTeamExtraToolGrantsResult>()
  const [extraGrantsError, setExtraGrantsError] = useState<string>()
  const [extraGrantsAttempt, setExtraGrantsAttempt] = useState(0)
  const [initialGrantIds, setInitialGrantIds] = useState<readonly string[]>([])
  const [selectedGrantIds, setSelectedGrantIds] = useState<readonly string[]>([])
  const [initialServiceSubs, setInitialServiceSubs] = useState<readonly AgentTeamMemberServiceSubscription[]>([])
  const [selectedServiceSubs, setSelectedServiceSubs] = useState<readonly AgentTeamMemberServiceSubscription[]>([])
  const [extraToolsExpanded, setExtraToolsExpanded] = useState(false)
  const { saving, error, save, invalidate } = useEditDialogSave({
    save: updateMember,
    onCommitted,
    onClose,
  })

  useEffect(() => {
    if (loadExtraToolGrants === undefined) return
    let mounted = true
    setExtraGrantsError(undefined)
    void Promise.resolve()
      .then(() => loadExtraToolGrants({}))
      .then(
        result => {
          if (!mounted) return
          if (!result.ok) {
            setExtraGrantsError(result.error.message)
            return
          }
          setExtraGrantsData(result.value)
          const currentMember = result.value.members.find(entry => entry.memberId === memberId)
          const currentIds = [...(currentMember?.personalGrantIds ?? [])].sort()
          const currentSubs = [...(currentMember?.serviceSubscriptions ?? [])].sort((a, b) => (a.serviceId < b.serviceId ? -1 : a.serviceId > b.serviceId ? 1 : 0))
          setInitialGrantIds(currentIds)
          setSelectedGrantIds(currentIds)
          setInitialServiceSubs(currentSubs)
          setSelectedServiceSubs(currentSubs)
        },
        (cause: unknown) => {
          if (!mounted) return
          setExtraGrantsError(cause instanceof Error ? cause.message : String(cause))
        },
      )
    return () => { mounted = false }
  }, [loadExtraToolGrants, memberId, extraGrantsAttempt])

  const extraGrantsDirty = extraGrantsData !== undefined && !sameGrantIds(selectedGrantIds, initialGrantIds)
  const serviceSubsDirty = extraGrantsData !== undefined && !sameServiceSubscriptions(selectedServiceSubs, initialServiceSubs)
  const dirty = handle.trim() !== status.member.handle || description.trim() !== status.member.description
    || !sameModel(model, status.member.model) || extraGrantsDirty || serviceSubsDirty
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
      ...((extraGrantsDirty || serviceSubsDirty) && extraGrantsData?.settingsFence !== undefined
        ? { extraToolSettingsFence: extraGrantsData.settingsFence } : {}),
      ...(extraGrantsDirty ? { extraToolGrantIds: [...selectedGrantIds].sort() } : {}),
      ...(serviceSubsDirty ? { extraToolServiceSubscriptions: [...selectedServiceSubs].sort((a, b) => (a.serviceId < b.serviceId ? -1 : a.serviceId > b.serviceId ? 1 : 0)) } : {}),
    }
    await save(previous => previous !== undefined && previous.memberId === payload.memberId
      && previous.handle === payload.handle && previous.description === payload.description
      && sameModel(previous.model, payload.model)
      && previous.extraToolSettingsFence === payload.extraToolSettingsFence
      && sameGrantIds(previous.extraToolGrantIds ?? [], payload.extraToolGrantIds ?? [])
      && (previous.extraToolGrantIds !== undefined) === (payload.extraToolGrantIds !== undefined)
      && sameServiceSubscriptions(previous.extraToolServiceSubscriptions ?? [], payload.extraToolServiceSubscriptions ?? [])
      && (previous.extraToolServiceSubscriptions !== undefined) === (payload.extraToolServiceSubscriptions !== undefined) ? previous : {
      requestId: mintRequestId(),
      ...payload,
    })
  }

  const currentMemberSummary = useMemo(
    () => extraGrantsData?.members.find(entry => entry.memberId === memberId),
    [extraGrantsData, memberId],
  )
  const sharedGrants = useMemo(
    () => (extraGrantsData?.grants ?? []).filter(grant => grant.source === 'legacy-shared' || grant.source === 'pool-shared'),
    [extraGrantsData],
  )
  const assignableGrants = useMemo(
    () => (extraGrantsData?.grants ?? []).filter(grant => grant.source === 'pool-member' && !grant.serviceRetired && grant.grantId !== undefined),
    [extraGrantsData],
  )
  const visibleServices = useMemo(() => {
    const subscribedIds = new Set(selectedServiceSubs.map(sub => sub.serviceId))
    return (extraGrantsData?.mcpServices ?? []).filter(svc => svc.active || subscribedIds.has(svc.serviceId))
  }, [extraGrantsData, selectedServiceSubs])
  // Existing subscriptions use the Host's evaluated set. A new confirmation
  // covers the current preview, including offline tools. Nothing is saved yet.
  const { subscribedIds, pendingIds } = useMemo(() => {
    const subscribedIds = new Set<string>()
    const pendingIds = new Set<string>()
    const selected = new Map(selectedServiceSubs.map(sub => [sub.serviceId, sub.confirmedRevision]))
    const confirmed = new Set(currentMemberSummary?.subscribedGrantIds)
    const pending = new Set(currentMemberSummary?.pendingReapprovalGrantIds)
    for (const grant of assignableGrants) {
      if (!grant.serviceId || !grant.grantId || grant.serviceRetired || !selected.has(grant.serviceId)) continue
      if (selected.get(grant.serviceId) === extraGrantsData?.poolRevision || confirmed.has(grant.grantId)) {
        subscribedIds.add(grant.grantId)
      } else if (pending.has(grant.grantId) && !selectedGrantIds.includes(grant.grantId)) {
        pendingIds.add(grant.grantId)
      }
    }
    return { subscribedIds, pendingIds }
  }, [assignableGrants, currentMemberSummary, extraGrantsData, selectedGrantIds, selectedServiceSubs])
  const pendingReapprovalCount = pendingIds.size
  const viaSubscription = [...subscribedIds].filter(id => !selectedGrantIds.includes(id)).length
  const offlineCount = useMemo(() => {
    const selectedSet = new Set([...selectedGrantIds, ...subscribedIds])
    return sharedGrants.filter(isGrantUnavailable).length
      + assignableGrants.filter(grant => grant.grantId !== undefined && selectedSet.has(grant.grantId) && isGrantUnavailable(grant)).length
  }, [sharedGrants, assignableGrants, selectedGrantIds, subscribedIds])

  const toggleExtraGrant = (grantId: string): void => {
    invalidate()
    setSelectedGrantIds(current => current.includes(grantId)
      ? current.filter(id => id !== grantId)
      : [...current, grantId].sort())
  }

  const subscribeService = (serviceId: string): void => {
    const rev = extraGrantsData?.poolRevision ?? 0
    if (rev < 1) return
    invalidate()
    setSelectedServiceSubs(current => [
      ...current.filter(sub => sub.serviceId !== serviceId),
      { serviceId, confirmedRevision: rev },
    ].sort((a, b) => (a.serviceId < b.serviceId ? -1 : a.serviceId > b.serviceId ? 1 : 0)))
  }

  const stopAndKeepService = (serviceId: string): void => {
    invalidate()
    const serviceMatchedIds = assignableGrants
      .filter(grant => grant.serviceId === serviceId && grant.grantId !== undefined && subscribedIds.has(grant.grantId))
      .map(grant => grant.grantId!)
    setSelectedServiceSubs(current => current.filter(sub => sub.serviceId !== serviceId))
    setSelectedGrantIds(current => [...new Set([...current, ...serviceMatchedIds])].sort())
  }

  const removeServiceGroup = (serviceId: string): void => {
    invalidate()
    const serviceGrantIds = new Set(
      assignableGrants
        .filter(grant => grant.serviceId === serviceId && grant.grantId !== undefined)
        .map(grant => grant.grantId!),
    )
    setSelectedServiceSubs(current => current.filter(sub => sub.serviceId !== serviceId))
    setSelectedGrantIds(current => current.filter(id => !serviceGrantIds.has(id)))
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
      {/* Outside the form: an avatar is its own immediate write, seated at the top beside the identity fields. */}
      <MemberAvatarSection status={status} disabled={saving} t={t} />
      <form id="team-agent-edit-form" className={createCss.form} onSubmit={event => { void submit(event) }}>
        <TeamEditorFields kind="agent" name={handle} description={description} disabled={saving} t={t}
          onNameChange={value => { setHandle(value); invalidate() }}
          onDescriptionChange={value => { setDescription(value); invalidate() }} />
        <ModelPickerField model={model} onModelChange={choice => { invalidate(); setModel(choice) }} loadModels={loadModels} disabled={saving} t={t} />
        {extraGrantsError !== undefined && extraGrantsData === undefined && (
          <div className={createCss.section} role="group" aria-labelledby={extraToolsHeadingId} data-team-member-extra-tools>
            <div className={createCss.sectionHead}>
              <h3 className={createCss.groupHeading} id={extraToolsHeadingId}>{t('memberExtraToolsTitle')}</h3>
              <Button size="sm" variant="outline" type="button" disabled={saving} onClick={() => { setExtraGrantsAttempt(attempt => attempt + 1) }}>
                {t('retry')}
              </Button>
            </div>
            <p className={createCss.error} role="alert">{t('extraToolsListFailed', { message: extraGrantsError })}</p>
          </div>
        )}
        {extraGrantsData !== undefined && (
          <div className={createCss.section} role="group" aria-labelledby={extraToolsHeadingId} data-team-member-extra-tools>
            <div className={createCss.sectionHead}>
              <h3 className={createCss.groupHeading} id={extraToolsHeadingId}>{t('memberExtraToolsTitle')}</h3>
              <div className={createCss.recycleActions}>
                {askManager !== undefined && (
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    disabled={saving}
                    data-team-member-ask-manager
                    onClick={() => {
                      const cleanHandle = status.member.handle.replace(/^@/, '')
                      const draftPrompt = t('managerAdjustMemberToolsPrompt', { handle: cleanHandle, memberRef: memberId })
                      onClose()
                      askManager(draftPrompt)
                    }}
                  >
                    {t('managerAdjustMemberTools')}
                  </Button>
                )}
                {(sharedGrants.length > 0 || assignableGrants.length > 0 || visibleServices.length > 0) && (
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    aria-expanded={extraToolsExpanded}
                    onClick={() => { setExtraToolsExpanded(open => !open) }}
                  >
                    {extraToolsExpanded ? t('memberExtraToolsHideDetails') : t('memberExtraToolsDetails')}
                  </Button>
                )}
              </div>
            </div>
            <p className={createCss.notice} role="status" data-team-member-extra-tools-summary>
              {sharedGrants.length === 0 && assignableGrants.length === 0 && visibleServices.length === 0
                ? t('memberExtraToolsEmpty')
                : [
                    ...(viaSubscription > 0 ? [t('memberToolsFromSubscriptions', { count: viaSubscription })] : []),
                    ...(viaSubscription > 0 && selectedGrantIds.length + sharedGrants.length === 0 ? []
                      : [t('memberExtraToolsSummary', { personal: selectedGrantIds.length, shared: sharedGrants.length })]),
                    ...(selectedServiceSubs.length > 0 ? [t('memberExtraToolsSubscriptionsSummary', { count: selectedServiceSubs.length })] : []),
                    ...(pendingReapprovalCount > 0 ? [t('memberExtraToolsPendingReapprovalSummary', { count: pendingReapprovalCount })] : []),
                    ...(offlineCount > 0 ? [t('memberExtraToolsOfflineSummary', { count: offlineCount })] : []),
                  ].join(' · ')}
            </p>
            {(extraGrantsDirty || serviceSubsDirty) && <p className={createCss.notice}>{t('memberToolDraft')}</p>}
            {extraToolsExpanded && (sharedGrants.length > 0 || assignableGrants.length > 0 || visibleServices.length > 0) && (
              <div className={createCss.toolChoices} data-team-member-extra-tools-details>
                {!extraGrantsData.profileScopeAvailable && (
                  <p className={createCss.notice} role="status">{t('extraToolsProfileScopeUnavailable')}</p>
                )}
                {visibleServices.length > 0 && (
                  <div data-team-member-service-subscriptions>
                    <div className={createCss.toolHeading}>{t('memberExtraToolsSubscriptionsHeading')}</div>
                    <p className={createCss.notice}>{t('memberToolFollowHint')}</p>
                    <ul className={createCss.serviceList}>
                      {visibleServices.map(service => {
                        const sub = selectedServiceSubs.find(entry => entry.serviceId === service.serviceId)
                        const servicePendingCount = sub === undefined
                          ? 0
                          : assignableGrants.filter(
                            grant => grant.serviceId === service.serviceId
                              && grant.grantId !== undefined
                              && pendingIds.has(grant.grantId),
                          ).length
                        return (
                          <li key={service.serviceId} className={createCss.serviceRow} data-team-member-service={service.serviceId}>
                            <span>
                              <code>{service.serverName}</code>
                              {sub !== undefined && <span className={createCss.subscribed}>{t('memberExtraToolsSubscribedBadge')}</span>}
                              {!service.active && <span> ({t('extraToolsMcpServiceRetired')})</span>}
                            </span>
                            <div className={createCss.toolActions}>
                              {sub === undefined && service.active && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  type="button"
                                  disabled={saving || !extraGrantsData.profileScopeAvailable}
                                  data-team-member-subscribe={service.serviceId}
                                  onClick={() => { subscribeService(service.serviceId) }}
                                >
                                  {t('memberExtraToolsSubscribe')}
                                </Button>
                              )}
                              {sub !== undefined && service.active && servicePendingCount > 0 && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  type="button"
                                  disabled={saving || !extraGrantsData.profileScopeAvailable}
                                  data-team-member-reconfirm={service.serviceId}
                                  onClick={() => { subscribeService(service.serviceId) }}
                                >
                                  {t('memberExtraToolsReconfirm', { count: servicePendingCount })}
                                </Button>
                              )}
                              {sub !== undefined && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    type="button"
                                    disabled={saving || !extraGrantsData.profileScopeAvailable}
                                    data-team-member-stop-keep={service.serviceId}
                                    onClick={() => { stopAndKeepService(service.serviceId) }}
                                  >
                                    {t('memberExtraToolsStopKeep')}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    type="button"
                                    disabled={saving || !extraGrantsData.profileScopeAvailable}
                                    data-team-member-remove-group={service.serviceId}
                                    onClick={() => { removeServiceGroup(service.serviceId) }}
                                  >
                                    {t('memberExtraToolsRemoveGroup')}
                                  </Button>
                                </>
                              )}
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}
                {(assignableGrants.length > 0 || sharedGrants.length > 0) && (
                  <MemberToolChoices grants={[...assignableGrants, ...sharedGrants]} selected={selectedGrantIds}
                    subscribed={subscribedIds} pending={pendingIds} disabled={saving || !extraGrantsData.profileScopeAvailable}
                    toggle={toggleExtraGrant} t={t} />
                )}
                {selectedGrantIds.length > 0 && (
                  <div><Button size="sm" variant="outline" type="button"
                    disabled={saving || !extraGrantsData.profileScopeAvailable}
                    onClick={() => { invalidate(); setSelectedGrantIds([]) }}
                  >{t('extraToolsClear')}</Button></div>
                )}
              </div>
            )}
          </div>
        )}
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
