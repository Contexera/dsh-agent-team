import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  AgentTeamAddMemberRequest,
  AgentTeamClientMemberStatus,
  AgentTeamExtraToolGrantsResult,
  AgentTeamMemberCapabilities,
  AgentTeamModelSelection,
} from '@contexera/dsh-agent-team/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { Button, IconArchiveOutlineRegular, IconEditOutlineRegular, IconPlayOutlineRegular, IconPlusOutlineRegular, IconRefreshOutlineRegular, Modal, SegmentedControl, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { MemberToolChoices } from './MemberToolChoices.tsx'
import type { TeamSidebarProps } from './slots.ts'
import type { TeamWorkspaceChoice } from './TeamWorkspaceSelector.tsx'
import { TeamMemberIdentity } from './TeamMemberRow.tsx'
import { SortableRow, useSidebarRowDrag } from './sidebar-drag.tsx'
import { moveSidebarItem, useSidebarOrder } from './sidebar-order.ts'
import { useSidebarSectionOpen, setSidebarSectionOpen } from './sidebar-sections.ts'
import { isUncertainRemoteFailure, mintRequestId } from './requests.ts'
import { diagnosticText, restartOffered } from './TeamPresenceDot.tsx'
import { TeamRowMenu } from './TeamRowMenu.tsx'
import { TeamSidebarSection } from './TeamSidebarSection.tsx'
import { TeamMemberImpactNotice } from './TeamMemberImpactNotice.tsx'
import { AgentEditorDialog } from './TeamMemberEditor.tsx'
import { ModelPickerField, sameModel, warmModelCatalog } from './MemberModelPicker.tsx'
import { formatMemberWorkspaces, TeamAgentImport } from './TeamAgentImport.tsx'
import { TeamEditorDialog, TeamEditorFields } from './TeamEditorDialog.tsx'
import createCss from './create.module.css'
import css from './sidebar.module.css'

interface TeamAgentsPanelProps {
  readonly workspaceId: WorkspaceId
  readonly workspaces: readonly TeamWorkspaceChoice[]
  readonly loadMembers: TeamSidebarProps['loadMembers']
  readonly subscribeChanges: TeamSidebarProps['subscribeChanges']
  readonly addMember: TeamSidebarProps['addMember']
  readonly updateMember: TeamSidebarProps['updateMember']
  readonly recoverMember: TeamSidebarProps['recoverMember']
  readonly recycleMember: TeamSidebarProps['recycleMember']
  readonly archiveMember: TeamSidebarProps['archiveMember']
  readonly joinWorkspace: TeamSidebarProps['joinWorkspace']
  readonly loadMemberImpact: TeamSidebarProps['loadMemberImpact']
  readonly leaveWorkspace: TeamSidebarProps['leaveWorkspace']
  readonly loadModels: TeamSidebarProps['loadModels']
  /** Member detail's reminder surface: read the Member's own reminders, withdraw one on its behalf. */
  readonly loadMemberReminders: TeamSidebarProps['loadMemberReminders']
  readonly loadExtraToolGrants?: TeamSidebarProps['loadExtraToolGrants'] | undefined
  readonly cancelMemberReminder: TeamSidebarProps['cancelMemberReminder']
  /** Member detail's Worker surface: the Member's runs and the Human's stop of one. */
  readonly loadWorkerRuns: TeamSidebarProps['loadWorkerRuns']
  readonly stopWorker: TeamSidebarProps['stopWorker']
  readonly inspectWorker: TeamSidebarProps['inspectWorker']
  readonly memberSessionId?: AgentTeamClientMemberStatus['member']['sessionId']
  readonly openMemberSession: TeamSidebarProps['openMemberSession']
  readonly selectManager?: TeamSidebarProps['selectManager'] | undefined
  readonly onCreatingChange: (request: AgentTeamAddMemberRequest, creating: boolean) => void
  readonly t: TeamSidebarProps['t']
}

type MemberSessionId = AgentTeamClientMemberStatus['member']['sessionId']

type RolloverFollow =
  | { readonly kind: 'idle' }
  | { readonly kind: 'pending'; readonly previousSessionId: MemberSessionId; readonly nextSessionId: MemberSessionId }
  | { readonly kind: 'followed'; readonly nextSessionId: MemberSessionId }

/**
 * Follow a Host-initiated Session swap exactly once. The panel follows only once the refreshed status is active, so the
 * commit window never redirects to a Session that does not exist. The seat must still show the previous Session at
 * completion; navigating away first cancels the follow.
 */
function useMemberSessionFollow(
  seatSessionId: MemberSessionId | undefined,
  openMemberSession: TeamSidebarProps['openMemberSession'],
): (statuses: readonly AgentTeamClientMemberStatus[]) => void {
  const observed = useRef(new Map<string, MemberSessionId>())
  const follows = useRef(new Map<string, RolloverFollow>())
  // Refs, so the follow decision reads the live value even through a refresh closure captured before the seat rebinds.
  const seatRef = useRef(seatSessionId)
  seatRef.current = seatSessionId
  const openRef = useRef(openMemberSession)
  openRef.current = openMemberSession
  return useCallback((statuses: readonly AgentTeamClientMemberStatus[]) => {
    for (const status of statuses) {
      const memberId = status.member.memberId
      const current = status.member.sessionId
      const previous = observed.current.get(memberId)
      if (previous === undefined) {
        observed.current.set(memberId, current)
        continue
      }
      if (previous !== current) {
        observed.current.set(memberId, current)
        // Only the exact previous live page arms a follow. A binding change seen before any page is embedded is still recorded as the baseline.
        const seat = seatRef.current
        follows.current.set(memberId, seat !== undefined && previous === seat
          ? { kind: 'pending', previousSessionId: previous, nextSessionId: current }
          : { kind: 'idle' })
      }
      const follow = follows.current.get(memberId)
      if (follow?.kind === 'pending' && follow.nextSessionId === current && status.availability === 'active') {
        const seat = seatRef.current
        follows.current.set(memberId, { kind: 'followed', nextSessionId: current })
        if (seat !== undefined && seat === follow.previousSessionId) openRef.current(follow.nextSessionId)
      }
    }
  }, [])
}

export function TeamAgentsPanel({ workspaceId, workspaces, loadMembers, subscribeChanges, addMember, updateMember, recoverMember, recycleMember, archiveMember, joinWorkspace, leaveWorkspace, loadMemberImpact, loadModels, loadMemberReminders, loadExtraToolGrants, cancelMemberReminder, loadWorkerRuns, stopWorker, inspectWorker, memberSessionId, openMemberSession, selectManager, onCreatingChange, t }: TeamAgentsPanelProps) {
  const [members, setMembers] = useState<readonly AgentTeamClientMemberStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [savedRefreshFailed, setSavedRefreshFailed] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [handle, setHandle] = useState('')
  const [description, setDescription] = useState('')
  const [model, setModel] = useState<AgentTeamModelSelection | undefined>(undefined)
  const [capabilities, setCapabilities] = useState<AgentTeamMemberCapabilities | undefined>(undefined)
  const [extraGrantsCatalog, setExtraGrantsCatalog] = useState<AgentTeamExtraToolGrantsResult>()
  const [extraGrantsError, setExtraGrantsError] = useState<string>()
  const [extraGrantsAttempt, setExtraGrantsAttempt] = useState(0)
  const [selectedExtraGrantIds, setSelectedExtraGrantIds] = useState<readonly string[]>([])
  const [copiedFrom, setCopiedFrom] = useState<{ readonly handle: string; readonly workspace: string; readonly conflict: boolean }>()
  const [creating, setCreating] = useState(false)
  const [retryRequest, setRetryRequest] = useState<AgentTeamAddMemberRequest>()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const existingHandles = useMemo(() => new Set(members.map(status => status.member.handle.replace(/^@/, '').normalize('NFKC').trim().toLowerCase())), [members])
  const agentRefs = useMemo(() => members.map(status => status.member.memberId), [members])
  const orderedAgentRefs = useSidebarOrder(workspaceId, 'agents', agentRefs)
  const orderedMembers = useMemo(() => {
    const byId = new Map(members.map(status => [status.member.memberId, status]))
    return orderedAgentRefs.map(memberId => byId.get(memberId)).filter(status => status !== undefined)
  }, [orderedAgentRefs, members])
  const applyMove = (movedRef: typeof agentRefs[number], targetRef: typeof agentRefs[number], marker: 'before' | 'after'): void => {
    void moveSidebarItem(workspaceId, 'agents', orderedAgentRefs, movedRef, targetRef, marker)
  }
  const drag = useSidebarRowDrag({ refs: orderedAgentRefs, onCommit: applyMove })
  const sectionOpen = useSidebarSectionOpen(workspaceId, 'agents')
  const followRollover = useMemberSessionFollow(memberSessionId, openMemberSession)

  const loadedRef = useRef(false)
  const mountedRef = useRef(false)
  const editAwaitingRefresh = useRef(false)
  // Workspace and presence wakes can overlap; only the newest issuance may update the roster or its error.
  const refreshSequenceRef = useRef(0)
  const refresh = useCallback(async () => {
    const sequence = refreshSequenceRef.current + 1
    refreshSequenceRef.current = sequence
    if (!loadedRef.current) setLoading(true)
    try {
      const result = await loadMembers({ workspaceId })
      // A panel the user already left changes nothing; the key-remounted successor owns the roster state now.
      if (!mountedRef.current || sequence !== refreshSequenceRef.current) return
      if (result.ok) {
        const next = result.value.filter(status => status.member.state !== 'inactive' && status.member.state !== 'archived')
        setMembers(next)
        followRollover(next)
        setError(undefined)
        setSavedRefreshFailed(false)
        editAwaitingRefresh.current = false
        loadedRef.current = true
      } else {
        setError(result.error.message)
        setSavedRefreshFailed(editAwaitingRefresh.current)
      }
    } catch (cause) {
      if (mountedRef.current && sequence === refreshSequenceRef.current) {
        setError(cause instanceof Error ? cause.message : String(cause))
        setSavedRefreshFailed(editAwaitingRefresh.current)
      }
    } finally {
      if (mountedRef.current && sequence === refreshSequenceRef.current) setLoading(false)
    }
  }, [loadMembers, workspaceId, followRollover])
  const refreshAfterCommit = useCallback(() => {
    editAwaitingRefresh.current = true
    return refresh()
  }, [refresh])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      refreshSequenceRef.current += 1
    }
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  // Mount-scoped, not per refresh: presence wakes must not refetch the catalog.
  useEffect(() => { warmModelCatalog(loadModels) }, [loadModels])
  useEffect(() => {
    if (!formOpen || loadExtraToolGrants === undefined) return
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
          setExtraGrantsCatalog(result.value)
          // A revoked or retired ID has no checkbox to clear after reopening.
          const available = new Set(result.value.grants
            .filter(grant => grant.source === 'pool-member' && !grant.serviceRetired)
            .map(grant => grant.grantId))
          setSelectedExtraGrantIds(current => current.filter(id => available.has(id)))
        },
        (cause: unknown) => {
          if (!mounted) return
          setExtraGrantsError(cause instanceof Error ? cause.message : String(cause))
        },
      )
    return () => { mounted = false }
  }, [formOpen, loadExtraToolGrants, extraGrantsAttempt])
  useEffect(() => subscribeChanges({ kind: 'workspace', workspaceId }, update => {
    if (update.type === 'failed') {
      setError(update.message)
      setSavedRefreshFailed(editAwaitingRefresh.current)
      return
    }
    void refresh()
  }), [subscribeChanges, refresh, workspaceId])
  // Presence commits nothing and wakes only this scope, so dots stay live without a catalog refetch.
  useEffect(() => subscribeChanges({ kind: 'presence', workspaceId }, update => {
    if (update.type === 'failed') {
      setError(update.message)
      setSavedRefreshFailed(editAwaitingRefresh.current)
      return
    }
    void refresh()
  }), [subscribeChanges, refresh, workspaceId])

  const closeForm = () => {
    if (creating) return
    if (retryRequest === undefined && copiedFrom !== undefined) {
      setHandle('')
      setDescription('')
      setModel(undefined)
      setCapabilities(undefined)
      setSelectedExtraGrantIds([])
      setCopiedFrom(undefined)
    }
    setFormOpen(false)
    queueMicrotask(() => { triggerRef.current?.focus() })
  }

  const provision = async (request: AgentTeamAddMemberRequest) => {
    setCreating(true)
    onCreatingChange(request, true)
    setError(undefined)
    setSavedRefreshFailed(false)
    setRetryRequest(request)
    try {
      const result = await addMember(request)
      if (result.ok) {
        const committed = { ...result.value.status, workspaceIds: result.value.workspaceIds }
        setMembers(current => {
          const retained = current.filter(status => status.member.memberId !== committed.member.memberId)
          return committed.member.state === 'inactive' || committed.member.state === 'archived' ? retained : [...retained, committed]
        })
        setHandle('')
        setDescription('')
        setModel(undefined)
        setCapabilities(undefined)
        setSelectedExtraGrantIds([])
        setCopiedFrom(undefined)
        setFormOpen(false)
        if (result.value.status.presence === 'unavailable') {
          setError(diagnosticText(result.value.status) || t('statusUnavailable'))
        } else {
          setRetryRequest(undefined)
        }
        queueMicrotask(() => { triggerRef.current?.focus() })
      } else {
        // Only an uncertain write may need its original receipt on retry.
        if (!isUncertainRemoteFailure(result.error)) setRetryRequest(undefined)
        await refresh()
        setError(result.error.message)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setCreating(false)
      onCreatingChange(request, false)
    }
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const normalizedHandle = handle.trim()
    const normalizedDescription = description.trim()
    // The Host requires an explicit route at creation, so the form refuses to submit without one.
    if (normalizedHandle.length === 0 || model === undefined || creating) return
    const normalizedGrantIds = [...selectedExtraGrantIds].sort()
    const sameRequest = retryRequest !== undefined && retryRequest.workspaceId === workspaceId
      && retryRequest.handle === normalizedHandle && retryRequest.description === normalizedDescription
      && sameModel(retryRequest.model, model)
      && JSON.stringify(retryRequest.capabilities) === JSON.stringify(capabilities)
      && JSON.stringify(retryRequest.extraToolGrantIds ?? []) === JSON.stringify(normalizedGrantIds)
      && retryRequest.projectRefs.length === 0
    void provision(sameRequest ? retryRequest : {
      requestId: mintRequestId(),
      workspaceId,
      handle: normalizedHandle,
      description: normalizedDescription,
      presetId: 'team-member',
      // No initial Projects: the Member joins later from the Project side, reachable through its DM view meanwhile.
      projectRefs: [],
      model,
      ...(capabilities === undefined ? {} : { capabilities }),
      ...(normalizedGrantIds.length === 0 ? {} : {
        extraToolGrantIds: normalizedGrantIds,
        ...(extraGrantsCatalog?.settingsFence === undefined ? {} : { extraToolSettingsFence: extraGrantsCatalog.settingsFence }),
      }),
    })
  }

  const copySetupFrom = (source: AgentTeamClientMemberStatus): void => {
    const sourceHandle = source.member.handle.replace(/^@/, '')
    const conflict = existingHandles.has(sourceHandle.normalize('NFKC').trim().toLowerCase())
    const sourceWorkspace = workspaces.find(item => item.workspaceId === source.member.workspaceId)?.title ?? source.member.workspaceId
    setHandle(conflict ? '' : sourceHandle)
    setDescription(source.member.description)
    setModel(source.member.model)
    setCapabilities(source.member.capabilities)
    // Copying a Member deliberately never inherits personal extra tool grants.
    setSelectedExtraGrantIds([])
    setCopiedFrom({ handle: sourceHandle, workspace: sourceWorkspace, conflict })
    setRetryRequest(undefined)
    setError(undefined)
    setImporting(false)
    requestAnimationFrame(() => {
      document.querySelector<HTMLInputElement>('#team-agent-create-form input')?.focus()
    })
  }

  // `members` is empty both before the first successful load and after a failed
  // one, so claiming the roster is empty additionally requires a clear error.
  const showEmptyRoster = !loading && error === undefined && members.length === 0

  return (
    <div className={css.panel}>
      <TeamEditorDialog
        open={formOpen}
        onClose={closeForm}
        title={t('addAgent')}
        busy={creating}
        error={formOpen && !importing ? error : undefined}
        t={t}
        submit={!importing && <Button type="submit" form="team-agent-create-form" variant="primary" disabled={creating || handle.trim().length === 0 || model === undefined}>{creating ? t('creatingAgent') : t('createAgent')}</Button>}
      >
        <SegmentedControl
          id="team-agent-mode"
          className={createCss.agentModes}
          label={t('addAgent')}
          value={importing ? 'import' : 'create'}
          disabled={creating}
          options={[{ value: 'create', label: t('createAgentTitle') }, { value: 'import', label: t('importAgentTitle') }]}
          onChange={value => { setImporting(value === 'import'); setError(undefined) }}
        />
        <div role="tabpanel" id="team-agent-mode-create-panel" aria-labelledby="team-agent-mode-create" hidden={importing}>
          <form id="team-agent-create-form" className={createCss.form} onSubmit={submit}>
            {copiedFrom !== undefined && (
              <div className={createCss.copiedBanner} role="status">
                <p className={createCss.notice}>{t(copiedFrom.conflict ? 'copiedAgentBannerConflict' : 'copiedAgentBanner', { name: copiedFrom.handle, workspace: copiedFrom.workspace })}</p>
                {capabilities !== undefined && (
                  <div className={createCss.copiedMeta}>
                    <span className={createCss.state}>{t('copiedAgentCapabilitiesNote')}</span>
                    <button type="button" className={css.textButton} disabled={creating} onClick={() => { setCapabilities(undefined); setRetryRequest(undefined) }}>{t('copiedAgentClearCapabilities')}</button>
                  </div>
                )}
              </div>
            )}
            <TeamEditorFields kind="agent" name={handle} description={description} disabled={creating} t={t}
              onNameChange={value => { setHandle(value); setRetryRequest(undefined) }}
              onDescriptionChange={value => { setDescription(value); setRetryRequest(undefined) }} />
            <ModelPickerField model={model} onModelChange={choice => { setModel(choice); setRetryRequest(undefined) }} loadModels={loadModels} disabled={creating} t={t} />
            {extraGrantsError !== undefined && extraGrantsCatalog === undefined && (
              <div className={createCss.section} data-team-create-extra-tools>
                <div className={createCss.sectionHead}>
                  <h3 className={createCss.groupHeading}>{t('memberExtraToolsTitle')}</h3>
                  <Button size="sm" variant="outline" type="button" disabled={creating} onClick={() => { setExtraGrantsAttempt(attempt => attempt + 1) }}>
                    {t('retry')}
                  </Button>
                </div>
                <p className={createCss.error} role="alert">{t('extraToolsListFailed', { message: extraGrantsError })}</p>
              </div>
            )}
            {extraGrantsCatalog !== undefined && extraGrantsCatalog.profileScopeAvailable && extraGrantsCatalog.grants.some(g => g.source === 'pool-member' && !g.serviceRetired && g.grantId !== undefined) && (
              <div className={createCss.section} data-team-create-extra-tools>
                <h3 className={createCss.groupHeading}>{t('memberExtraToolsTitle')}</h3>
                <p className={createCss.notice}>{copiedFrom !== undefined ? t('memberExtraToolsCopiedNotInherited') : t('memberExtraToolsCreateHint')}</p>
                <MemberToolChoices
                  grants={extraGrantsCatalog.grants.filter(g => g.source === 'pool-member' && !g.serviceRetired && g.grantId !== undefined)}
                  selected={selectedExtraGrantIds} disabled={creating} t={t}
                  toggle={grantId => {
                    setRetryRequest(undefined)
                    setSelectedExtraGrantIds(current => current.includes(grantId)
                      ? current.filter(id => id !== grantId)
                      : [...current, grantId].sort())
                  }}
                />
              </div>
            )}
          </form>
        </div>
        <div role="tabpanel" id="team-agent-mode-import-panel" aria-labelledby="team-agent-mode-import" hidden={!importing}>
          {importing && <TeamAgentImport workspaceId={workspaceId} workspaces={workspaces} existingHandles={existingHandles} loadMembers={loadMembers} joinWorkspace={joinWorkspace} onCopySetup={copySetupFrom} onPending={setCreating} onJoined={async () => { await refresh(); setFormOpen(false); queueMicrotask(() => { triggerRef.current?.focus() }) }} t={t} />}
        </div>
      </TeamEditorDialog>
      <TeamSidebarSection
        title={t('agents')}
        open={sectionOpen}
        onToggle={open => { setSidebarSectionOpen(workspaceId, 'agents', open) }}
        actions={(
          <Tooltip label={t('addAgent')} delayMs={500}>
            <button ref={triggerRef} type="button" className={css.iconButton} aria-label={t('addAgent')} onClick={() => { setError(undefined); setSavedRefreshFailed(false); setImporting(false); setFormOpen(true) }}>
              <IconPlusOutlineRegular size={14} />
            </button>
          </Tooltip>
        )}
      >
        {loading && members.length === 0 && <p className={css.emptyState}>{t('loadingAgents')}</p>}
        {showEmptyRoster && <p className={css.emptyState}>{t('emptyAgents')}</p>}
        <div className={css.agentList}>
          {orderedMembers.map(status => (
            <SortableRow key={status.member.memberId} drag={drag} orderKey={status.member.memberId}>
              <AgentRow workspaceId={workspaceId} workspaces={workspaces} loadMembers={loadMembers} joinWorkspace={joinWorkspace} leaveWorkspace={leaveWorkspace} loadMemberImpact={loadMemberImpact} status={status} {...(memberSessionId === undefined ? {} : { current: status.member.sessionId === memberSessionId })} updateMember={updateMember} recoverMember={recoverMember} recycleMember={recycleMember} archiveMember={archiveMember} loadModels={loadModels} loadMemberReminders={loadMemberReminders} loadExtraToolGrants={loadExtraToolGrants} cancelMemberReminder={cancelMemberReminder} loadWorkerRuns={loadWorkerRuns} stopWorker={stopWorker} inspectWorker={inspectWorker} openMemberSession={openMemberSession} selectManager={selectManager} onUpdated={refresh} onEditCommitted={refreshAfterCommit} t={t} />
            </SortableRow>
          ))}
        </div>
      </TeamSidebarSection>
      {!formOpen && error !== undefined && (
        <div className={css.retryError} role="alert">
          <span>{savedRefreshFailed ? t('editSavedRefreshFailed', { message: error }) : error}</span>
          <button type="button" className={css.textButton} disabled={creating} onClick={() => {
            if (savedRefreshFailed || retryRequest === undefined) void refresh()
            else setFormOpen(true)
          }}>{savedRefreshFailed ? t('editRefreshRetry') : t('retry')}</button>
        </div>
      )}
    </div>
  )
}

function AgentRow({ workspaceId, workspaces, loadMembers, joinWorkspace, leaveWorkspace, loadMemberImpact, status, current, updateMember, recoverMember, recycleMember, archiveMember, loadModels, loadMemberReminders, loadExtraToolGrants, cancelMemberReminder, loadWorkerRuns, stopWorker, inspectWorker, openMemberSession, selectManager, onUpdated, onEditCommitted, t }: {
  readonly workspaceId: WorkspaceId
  readonly workspaces: readonly TeamWorkspaceChoice[]
  readonly loadMembers: TeamSidebarProps['loadMembers']
  readonly joinWorkspace: TeamSidebarProps['joinWorkspace']
  readonly loadMemberImpact: TeamSidebarProps['loadMemberImpact']
  readonly leaveWorkspace: TeamSidebarProps['leaveWorkspace']
  readonly status: AgentTeamClientMemberStatus
  /** This Member's Session is the one embedded in the conversation seat. */
  readonly current?: boolean
  readonly updateMember: TeamSidebarProps['updateMember']
  readonly recoverMember: TeamSidebarProps['recoverMember']
  readonly recycleMember: TeamSidebarProps['recycleMember']
  readonly archiveMember: TeamSidebarProps['archiveMember']
  readonly loadModels: TeamSidebarProps['loadModels']
  readonly loadMemberReminders: TeamSidebarProps['loadMemberReminders']
  readonly loadExtraToolGrants?: TeamSidebarProps['loadExtraToolGrants'] | undefined
  readonly cancelMemberReminder: TeamSidebarProps['cancelMemberReminder']
  readonly loadWorkerRuns: TeamSidebarProps['loadWorkerRuns']
  readonly stopWorker: TeamSidebarProps['stopWorker']
  readonly inspectWorker: TeamSidebarProps['inspectWorker']
  readonly openMemberSession: TeamSidebarProps['openMemberSession']
  readonly selectManager?: TeamSidebarProps['selectManager'] | undefined
  readonly onUpdated: () => Promise<void> | void
  readonly onEditCommitted: () => Promise<void> | void
  readonly t: TeamSidebarProps['t']
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [rowAlert, setRowAlert] = useState<string>()
  const [archivePending, setArchivePending] = useState(false)
  const rowRef = useRef<HTMLDivElement>(null)
  const selectRef = useRef<HTMLButtonElement>(null)
  const archiveRequest = useRef<ReturnType<typeof mintRequestId>>(undefined)
  const withdrawing = workspaceId !== status.member.workspaceId
  // The Host steers a live session, rebuilds an orphaned composition, or re-runs a failed activation.
  const recover = async (): Promise<void> => {
    try {
      const result = await recoverMember({
        requestId: mintRequestId(),
        workspaceId: status.member.workspaceId,
        memberId: status.member.memberId,
      })
      await onUpdated()
      if (!result.ok) {
        setRowAlert(t('restartFailed', { message: result.error.message }))
        return
      }
      if (result.value.status.availability === 'unavailable') {
        setRowAlert(t('restartStillUnavailable', { diagnostic: diagnosticText(result.value.status) || t('statusUnavailable') }))
        return
      }
      setRowAlert(undefined)
      // A page opened while the Member was down predates the live Session;
      // re-selecting is a no-op when already bound and rebinds when stale.
      if (current === true) openMemberSession(status.member.sessionId)
    } catch (cause) {
      setRowAlert(t('restartFailed', { message: cause instanceof Error ? cause.message : String(cause) }))
    }
  }
  const archive = async (): Promise<void> => {
    if (archivePending) return
    setArchivePending(true)
    setRowAlert(undefined)
    archiveRequest.current ??= mintRequestId()
    const request = { requestId: archiveRequest.current, memberId: status.member.memberId }
    try {
      const result = withdrawing ? await leaveWorkspace({ ...request, workspaceId }) : await archiveMember(request)
      if (!result.ok) throw new Error(result.error.message)
      setArchiving(false)
      archiveRequest.current = undefined
      await onUpdated()
    } catch (cause) {
      setRowAlert(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setArchivePending(false)
    }
  }
  return (
    <>
      <div ref={rowRef} tabIndex={-1} className={css.agentRow} data-agent-row data-menu-open={menuOpen || undefined}>
        <button ref={selectRef} type="button" className={css.agentSelect} aria-label={t('openAgentSession', { name: status.member.handle })} aria-current={current ? 'page' : undefined} disabled={status.availability !== 'active'} onClick={() => {
          // The message below belongs to the attempt that produced it: a later click that opens must not leave it behind.
          setRowAlert(undefined)
          openMemberSession(status.member.sessionId, message => {
            setRowAlert(t('openAgentSessionFailed', { name: status.member.handle.replace(/^@/, ''), message }))
          })
        }}>
          <TeamMemberIdentity status={status} name={status.member.handle.replace(/^@/, '')} className={css.agentCopy} t={t} />
        </button>
        {status.workspaceIds.length > 1 && (
          <span
            className={css.sharedWorkspaceChip}
            data-team-shared-workspaces
            title={formatMemberWorkspaces(status, workspaces, t)}
          >
            {t('agentSharedWorkspacesBadge', { count: status.workspaceIds.length })}
          </span>
        )}
        <span className={css.rowMenu}>
          <TeamRowMenu
            label={t('actionsAgent', { name: status.member.handle })}
            items={[
              { id: 'edit', label: t('editAgent'), icon: <IconEditOutlineRegular /> },
              ...(status.presence === 'error' ? [{ id: 'resume', label: t('resumeAgent'), icon: <IconPlayOutlineRegular /> }] : []),
              ...(status.availability === 'unavailable' && restartOffered(status) ? [{ id: 'restart', label: t('restartAgent'), icon: <IconRefreshOutlineRegular /> }] : []),
              { id: 'archive', label: t(withdrawing ? 'withdrawAgent' : 'archiveAgent'), icon: <IconArchiveOutlineRegular size={16} />, danger: true },
            ]}
            onSelect={(id) => {
              if (id === 'edit') {
                // The menu item disappears; the modal needs a persistent return target.
                const target = selectRef.current?.disabled === true ? rowRef.current : selectRef.current
                target?.focus({ preventScroll: true })
                setEditing(true)
              } else if (id === 'archive') setArchiving(true)
              else void recover()
            }}
            onOpenChange={setMenuOpen}
          />
        </span>
      </div>
      {!archiving && rowAlert !== undefined && <div className={css.rowAlert} role="alert">{rowAlert}</div>}
      {archiving && (
        <Modal
          open
          onClose={() => { if (!archivePending) setArchiving(false) }}
          title={t(withdrawing ? 'withdrawAgentTitle' : 'archiveAgentTitle', { name: status.member.handle })}
          closeLabel={t('close')}
          contentClassName={createCss.dialogContent!}
          footer={<>
            <Button variant="outline" disabled={archivePending} onClick={() => { setArchiving(false) }}>{t('cancel')}</Button>
            <Button variant="primary" disabled={archivePending} onClick={() => { void archive() }}>{t(withdrawing ? 'withdrawAgent' : 'archiveAgentConfirm')}</Button>
          </>}
        >
          <p className={createCss.error}>{t(withdrawing ? 'withdrawAgentNotice' : 'archiveAgentNotice', { name: status.member.handle })}</p>
          {!withdrawing && status.workspaceIds.length > 1 && <p>{t('archiveOtherWorkspaces', { count: status.workspaceIds.length - 1 })}</p>}
          <TeamMemberImpactNotice memberId={status.member.memberId} loadMemberImpact={loadMemberImpact}
            workspaces={workspaces} workspaceId={withdrawing ? workspaceId : undefined} t={t} />
          {rowAlert !== undefined && <p className={createCss.error} role="alert">{rowAlert}</p>}
        </Modal>
      )}
      {editing && (
        <AgentEditorDialog
          status={status}
          workspaces={workspaces}
          loadMembers={loadMembers}
          joinWorkspace={joinWorkspace}
          leaveWorkspace={leaveWorkspace}
          loadMemberImpact={loadMemberImpact}
          updateMember={updateMember}
          recycleMember={recycleMember}
          loadModels={loadModels}
          loadMemberReminders={loadMemberReminders}
          loadExtraToolGrants={loadExtraToolGrants}
          cancelMemberReminder={cancelMemberReminder}
          loadWorkerRuns={loadWorkerRuns}
          stopWorker={stopWorker}
          inspectWorker={inspectWorker}
          askManager={selectManager && (draftPrompt => selectManager({ workspaceId, draftPrompt }))}
          onCommitted={onEditCommitted}
          onClose={() => { setEditing(false) }}
          t={t}
        />
      )}
    </>
  )
}
