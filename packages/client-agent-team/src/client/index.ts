import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceId } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {
  AgentTeamAddMemberRequest,
  AgentTeamArchiveProjectRequest,
  AgentTeamArchiveMemberRequest,
  AgentTeamClientMemberStatus,
  AgentTeamInbox,
  AgentTeamInboxRequest,
  AgentTeamTaskBoardRequest,
  AgentTeamProjectOwnerRequest,
  AgentTeamProjectOwnerUpdateRequest,
  AgentTeamStartThreadRequest,
  AgentTeamPostMainMessageRequest,
  AgentTeamMainStreamReadRequest,
  AgentTeamMainStreamHistoryRequest,
  AgentTeamThreadHistoryRequest,
  AgentTeamThreadObservationsRequest,
  AgentTeamThreadReadRequest,
  AgentTeamAttachmentApplicationsRequest,
  AgentTeamCreateProjectRequest,
  AgentTeamGetAttachmentRequest,
  AgentTeamJoinWorkspaceRequest,
  AgentTeamLeaveWorkspaceRequest,
  AgentTeamMemberImpactRequest,
  AgentTeamMembersRequest,
  AgentTeamOpenAttachmentRequest,
  AgentTeamPromoteThreadRequest,
  AgentTeamPutAttachmentRequest,
  AgentTeamRecoverMemberRequest,
  AgentTeamRecycleMemberRequest,
  AgentTeamReplyRequest,
  AgentTeamResolveMessageRefsRequest,
  AgentTeamResolveTaskRefsRequest,
  AgentTeamResolveThreadRefsRequest,
  AgentTeamTaskRequest,
  AgentTeamThreadAttentionRequest,
  AgentTeamTransferTaskRequest,
  AgentTeamUpdateProjectRequest,
  AgentTeamUpdateMemberRequest,
  AgentTeamMemberReminderListRequest,
  AgentTeamMemberReminderCancelRequest,
  AgentTeamSubscriptionListRequest,
  AgentTeamSubscriptionLogsRequest,
  AgentTeamSubscriptionDraftTrialRequest,
  AgentTeamCreateSubscriptionRequest,
  AgentTeamUpdateSubscriptionRequest,
  AgentTeamSubscriptionStateRequest,
  AgentTeamSubscriptionDeliveriesRequest,
  AgentTeamSubscriptionReplayRequest,
  AgentTeamView,
  AgentTeamViewRequest,
  AgentTeamWorkerRunListRequest,
  AgentTeamWorkerInspectRequest,
  AgentTeamWorkerStopRequest,
  AgentTeamManagerSessionRequest,
} from '@contexera/dsh-agent-team/types'
import agentTeamRemote from '@contexera/dsh-agent-team/remote'
import { HUMAN_PROFILE_SETTINGS_NAMESPACE } from '@contexera/dsh-agent-team/human-settings'
import type {} from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-general/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { TeamSettingsSection } from './TeamSettingsSection.tsx'
import {
  TeamConfigController, WorkerConfigController, WakeRecycleConfigController,
  teamConfigScope, workerConfigScope, wakeRecycleConfigScope, type TeamConfigSection,
} from './team-config.ts'
import { TeamHumanIdentity, TeamHumanProfileWriter } from './human-identity.ts'
import { ExtraToolGrantsController } from './extra-tool-grants.ts'
import { TeamEnvironmentCheck } from './environment-check.ts'
import { bytesToBase64 } from './attachment-preview.ts'
import { TEAM_PANEL_ID, TeamNavigation } from './navigation.ts'
import { registerTeamShortcuts } from './team-shortcuts.ts'
import { TeamChangeStream, TeamReadStream, type TeamChangeListener, type TeamChangeScope } from './team-changes.ts'
import { TeamQueries, teamQueryKey, type TeamQueryIdentity, type WorkspaceScopeKind } from './team-queries.ts'
import { TeamDraftStore } from './drafts.ts'
import { TeamPanelIcon } from './TeamPanelIcon.tsx'
import { TeamConversation } from './TeamConversation.tsx'
import { attachSidebarOrderHost } from './sidebar-order.ts'
import { attachMemberAvatarHost } from './member-avatars.ts'
import { TeamWorkspaceBrowser } from './TeamWorkspaceBrowser.tsx'
import { registerManagerChrome } from './TeamManagerChrome.tsx'
import { protectOrdinarySessionReuse } from './ordinary-session-reuse.ts'
import { TeamSettingsNavIcon } from './TeamSettingsNavIcon.tsx'
import { en, zh, type TeamKey } from './locales.ts'

export type { TeamMode, TeamNavigationActions, TeamNavigationSnapshot } from './navigation.ts'
export type { TeamKey } from './locales.ts'
export { TeamNavigation } from './navigation.ts'

const NS = 'team'

export const inject = [
  'slots', 'workspaces', 'layout', 'locale', 'remote', 'remote:models', 'sessions', 'connection', 'conversation', 'uiWorkspace',
  'configForms', 'remote:settings',
]

/** The rendered session is the one holding its `mainView` reference, so the selection is read through retention. */
function currentMainSessionId(ctx: ClientContext): AgentTeamClientMemberStatus['member']['sessionId'] | undefined {
  const sessions = ctx.sessions as unknown as ISessions
  return Object.values(sessions.list.getSnapshot().byId)
    .find(session => (session.retainedBy.mainView ?? 0) > 0)?.id
}

/** Wait until the Workspace follow stream's baseline arrives (or fails / manager mode closes) before reading its catalog. */
async function waitForWorkspacesBaseline(ctx: ClientContext, navigation: TeamNavigation): Promise<void> {
  const done = (): boolean => {
    const workspaces = ctx.workspaces.list.getSnapshot()
    return workspaces.phase !== 'pending' || workspaces.state === 'error' || navigation.getSnapshot().manager !== true
  }
  if (done()) return
  await new Promise<void>(resolve => {
    const check = (): void => {
      if (!done()) return
      unsubWorkspaces()
      unsubNavigation()
      resolve()
    }
    const unsubWorkspaces = ctx.workspaces.list.subscribe(check)
    const unsubNavigation = navigation.subscribe(check)
    check()
  })
}

/** On cold manager restoration the shell no longer holds the ordinary selection; use its newest ordinary catalog sibling. */
async function latestOrdinarySessionId(
  ctx: ClientContext,
  navigation: TeamNavigation,
  managerWorkspaceId: WorkspaceId,
): Promise<AgentTeamClientMemberStatus['member']['sessionId'] | undefined> {
  await waitForWorkspacesBaseline(ctx, navigation)
  if (navigation.getSnapshot().manager !== true) return undefined
  const workspaces = ctx.workspaces.list.getSnapshot()
  const workspace = workspaces.items.find(item => item.workspaceId === managerWorkspaceId)
  if (workspace === undefined) return undefined
  const archived = new Set(workspaces.archivedSessionIds)
  const sessions = (ctx.sessions as unknown as ISessions).list.getSnapshot()
  const candidates = sessions.ids.filter(id => workspace.sessionIds.includes(id)
    && sessions.byId[id] !== undefined && !archived.has(id))
  if (candidates.length === 0) return undefined
  const response = await ctx.remote.agentTeam.sessionOwnership({ sessionIds: candidates })
  if (!response.ok) throw new Error(response.error.message)
  const owned = new Set(response.value.map(entry => entry.sessionId))
  return candidates.find(id => !owned.has(id))
}

/**
 * Member session ids this client opened. The workspace service exposes no clear, so excluding them from the
 * next capture keeps a stale Member selection from becoming a false return target.
 */
const openedMemberSessions = new WeakMap<ClientContext, Set<string>>()
const openedManagerSessions = new WeakMap<ClientContext, Set<string>>()

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    team: TeamKey
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    teamNavigation: TeamNavigation
    teamDrafts: TeamDraftStore
    teamQueries: TeamQueries
  }
}

/**
 * The main seat lives for the life of the client: a rail row can only select a panel whose main entry is live.
 * The mode follows the selection (see the ownership effect in `applyUi`).
 */
function registerTeamPanel(
  ctx: ClientContext,
  navigation: TeamNavigation,
  queries: TeamQueries,
  reads: TeamReadStream,
  drafts: TeamDraftStore,
  humanIdentity: TeamHumanIdentity,
): void {
  const sharedRemotes = teamSharedRemotes(ctx, navigation, queries, reads, drafts, humanIdentity)
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: TEAM_PANEL_ID,
    order: 20,
    label: () => ctx.locale.bind(NS)('team'),
    locale: NS,
  }, TeamPanelIcon))
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: TEAM_PANEL_ID,
    priority: -100,
    locale: NS,
    inject: () => teamSeatInject(ctx, navigation, reads, sharedRemotes, 'main'),
  }, TeamConversation as never))
}

/**
 * Embed a Member's Session in the conversation seat while staying in Team mode. The Team panel yields the column
 * first, or it would render the Team page over the Member conversation.
 */
function openMemberSessionImpl(
  ctx: ClientContext,
  navigation: TeamNavigation,
  sessionId: AgentTeamClientMemberStatus['member']['sessionId'],
  reportFailure?: (message: string) => void,
): void {
  const snapshot = navigation.getSnapshot()
  const current = currentMainSessionId(ctx)
  // Captured on first entry only, so switching between Member Sessions keeps the original return target.
  const memberSessions = openedMemberSessions.get(ctx) ?? new Set<string>()
  openedMemberSessions.set(ctx, memberSessions)
  memberSessions.add(sessionId)
  const returnTo = snapshot.memberSessionId === undefined && snapshot.manager !== true && current !== undefined && current !== sessionId
    && !memberSessions.has(current) && !(openedManagerSessions.get(ctx)?.has(current) ?? false) ? current : undefined
  const open = (): void => ctx.uiWorkspace.openSession(sessionId)
  // `openSession` is a synchronous void; a Session the catalog does not carry yet would fail silently,
  // so undo the navigation and let the caller report it.
  const restore = (): void => {
    if (snapshot.memberSessionId !== undefined) navigation.actions().enterMemberSession(snapshot.memberSessionId, undefined)
    else navigation.actions().exitMemberSession()
  }
  const report = (cause: unknown): void => {
    reportFailure?.(cause instanceof Error ? cause.message : String(cause))
  }
  navigation.actions().enterMemberSession(sessionId, returnTo)
  ctx.layout.selectPanel(null)
  try {
    open()
  } catch (cause) {
    // The seat's refusal is the Client's reading of its own pull of the Host list, and a Member Session the Host
    // swapped in (wake recycle, rollover) is newer than any pull this page has taken: the Host has the Session, this
    // catalog has not asked for it yet. One pull is cheap, and a second refusal is the real answer.
    if (!isUnknownToCatalog(cause)) {
      restore()
      report(cause)
      return
    }
    void (async () => {
      try {
        await (ctx.sessions as unknown as ISessions).refresh()
        // A click elsewhere while the pull was in flight owns the seat now; it is no longer this Session's to open.
        if (navigation.getSnapshot().memberSessionId !== sessionId) return
        open()
      } catch (retryCause) {
        if (navigation.getSnapshot().memberSessionId === sessionId) restore()
        report(retryCause)
      }
    })()
  }
}

/** `sessions.retain` refusing an identity means this Client never listed it, which a fresh pull may repair. */
function isUnknownToCatalog(cause: unknown): boolean {
  return cause instanceof Error && cause.message.startsWith('sessions.retain: unknown session ')
}

/** Prefill the manager Session's composer without ever sending the message automatically. */
function prefillManagerDraftImpl(
  ctx: ClientContext,
  sessionId: AgentTeamClientMemberStatus['member']['sessionId'],
  prompt: string,
): void {
  if (prompt.trim() === '') return
  const sessions = ctx.sessions as unknown as ISessions
  const binding = typeof sessions.binding === 'function' ? sessions.binding(sessionId) : undefined
  if (binding !== undefined && typeof ctx.conversation?.input?.requestDraftInitialization === 'function') {
    ctx.conversation.input.requestDraftInitialization(binding, { prompt, whenDraftExists: 'append' })
  }
}

/** Enter the durable manager destination; its runtime id is resolved by the gate before the shipped Conversation returns. */
function selectManagerImpl(
  ctx: ClientContext,
  navigation: TeamNavigation,
  options?: { readonly workspaceId?: WorkspaceId | undefined; readonly draftPrompt?: string | undefined },
): void {
  const safeOptions = options !== undefined && typeof options === 'object' && !('nativeEvent' in options) ? options : undefined
  const draftPrompt = typeof safeOptions?.draftPrompt === 'string' && safeOptions.draftPrompt.trim() !== '' ? safeOptions.draftPrompt : undefined
  const workspaceId = typeof safeOptions?.workspaceId === 'string' ? safeOptions.workspaceId : undefined
  const snapshot = navigation.getSnapshot()
  const current = currentMainSessionId(ctx)
  const managerSessions = openedManagerSessions.get(ctx) ?? new Set<string>()
  openedManagerSessions.set(ctx, managerSessions)
  const returnTo = snapshot.memberSessionId === undefined && snapshot.manager !== true && current !== undefined
    && !(openedMemberSessions.get(ctx)?.has(current) ?? false) && !managerSessions.has(current) ? current : undefined
  if (snapshot.manager === true && snapshot.managerSessionId !== undefined
    && (workspaceId === undefined || snapshot.workspaceId === workspaceId)) {
    if (draftPrompt !== undefined) {
      prefillManagerDraftImpl(ctx, snapshot.managerSessionId, draftPrompt)
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('[data-composer-input][contenteditable="true"]')?.focus()
      })
    }
    ctx.layout.selectPanel(null)
    return
  }
  navigation.actions().selectManager(returnTo, workspaceId, draftPrompt)
  ctx.layout.selectPanel(null)
}

/** Open a Host-resolved manager id and capture a restored ordinary selection before the first manager takeover. */
async function openResolvedManagerSessionImpl(
  ctx: ClientContext,
  navigation: TeamNavigation,
  sessionId: AgentTeamClientMemberStatus['member']['sessionId'],
  workspaceId: WorkspaceId,
): Promise<AgentTeamClientMemberStatus['member']['sessionId'] | undefined> {
  const snapshot = navigation.getSnapshot()
  const current = currentMainSessionId(ctx)
  const returnTo = snapshot.returnToSessionId === undefined && current !== undefined && current !== sessionId
    && !(openedMemberSessions.get(ctx)?.has(current) ?? false) && !(openedManagerSessions.get(ctx)?.has(current) ?? false)
    ? current : undefined
  const sessions = ctx.sessions as unknown as ISessions
  const open = (): void => ctx.uiWorkspace.openSession(sessionId)
  const isStale = (): boolean => {
    const currentNav = navigation.getSnapshot()
    return currentNav.manager !== true || (currentNav.workspaceId !== undefined && currentNav.workspaceId !== workspaceId)
  }
  let resolvedReturnTo = returnTo
  const resolveFallbackReturnTo = async (): Promise<boolean> => {
    if (resolvedReturnTo !== undefined || snapshot.returnToSessionId !== undefined) return true
    try {
      resolvedReturnTo = await latestOrdinarySessionId(ctx, navigation, workspaceId)
    } catch {
      // Ownership is only a best-effort return target; the manager session
      // must still open and be recorded when the lookup is unavailable.
    }
    return !isStale()
  }
  // Resolve the return target before opening so `resolveManagerSession` runs
  // immediately after `openSession` yields the seat with no network gap in between.
  if (!(await resolveFallbackReturnTo())) return
  // Reload can leave the shell's first catalog pull failed or still in flight.
  // Joining that pull is not a fresh observation, so allow one additional pull
  // before surfacing an unknown Session in the manager gate.
  let refreshes = 0
  while (true) {
    try {
      open()
      break
    } catch (cause) {
      if (!isUnknownToCatalog(cause) || refreshes === 2) throw cause
      refreshes += 1
      await sessions.refresh()
      if (isStale()) return
      if (!(await resolveFallbackReturnTo())) return
    }
  }
  const managerSessions = openedManagerSessions.get(ctx) ?? new Set<string>()
  openedManagerSessions.set(ctx, managerSessions)
  managerSessions.add(sessionId)
  return resolvedReturnTo
}

/** No usable Workspace is not a manager error: hand the seat to the shipped choose/create-Workspace flow. */
function showManagerWorkspaceEmptyImpl(ctx: ClientContext, navigation: TeamNavigation): void {
  navigation.actions().leaveTeamForConversation(() => { ctx.layout.selectPanel(null) })
  ctx.uiWorkspace.startSession()
}

const ROSTER_SCOPE_KINDS = ['presence', 'workspace'] as const satisfies readonly WorkspaceScopeKind[]

/**
 * The key's result type is what the read hands back. The remote facade declares the unwrapped type, but every
 * consumer branches on `result.ok` and reads `result.value`, so the query layer carries the envelope: typing the key
 * with the declared type would let a key be read through a loader that never unwraps, and the mismatch would only
 * surface at the first failure.
 */
function membersQuery(request: AgentTeamMembersRequest): TeamQueryIdentity<RemoteResult<readonly AgentTeamClientMemberStatus[]>> {
  return {
    key: teamQueryKey<RemoteResult<readonly AgentTeamClientMemberStatus[]>>(`members:${request.workspaceId}`),
    rule: { kinds: ROSTER_SCOPE_KINDS, workspaceId: request.workspaceId },
  }
}

function projectCatalogQuery(workspaceId: WorkspaceId): TeamQueryIdentity<RemoteResult<AgentTeamView>> {
  return {
    key: teamQueryKey<RemoteResult<AgentTeamView>>(`projects:${workspaceId}`),
    rule: { kinds: ['workspace'], workspaceId },
  }
}

/** Inbox data moves with any shared-projection commit (a mention can land in any Thread), so the scope-less stream is its home; presence wakes never reach it. */
function inboxQuery(request: AgentTeamInboxRequest): TeamQueryIdentity<RemoteResult<AgentTeamInbox>> {
  return {
    key: teamQueryKey<RemoteResult<AgentTeamInbox>>(`inbox:${request.workspaceId}:${request.limit ?? 'all'}`),
    rule: { kinds: ['scopeLess', 'workspace', 'project', 'thread'], workspaceId: request.workspaceId },
  }
}

function teamSharedRemotes(
  ctx: ClientContext,
  navigation: TeamNavigation,
  queries: TeamQueries,
  reads: TeamReadStream,
  drafts: TeamDraftStore,
  humanIdentity: TeamHumanIdentity,
): Record<string, unknown> {
  return {
    loadProjects: (request: AgentTeamViewRequest) =>
      request.projectRef === undefined && request.threadRef === undefined && request.cursor === undefined && request.limit === 1
        ? queries.read(projectCatalogQuery(request.workspaceId), () => ctx.remote.agentTeam.view(request))
        : ctx.remote.agentTeam.view(request),
    loadInbox: (request: AgentTeamInboxRequest) => queries.read(inboxQuery(request), () => ctx.remote.agentTeam.inbox(request)),
    loadTaskBoard: (request: AgentTeamTaskBoardRequest) => ctx.remote.agentTeam.taskBoard(request),
    subscribeReads: (listener: () => void) => reads.subscribe(listener),
    subscribeChanges: (scope: TeamChangeScope, listener: TeamChangeListener) => queries.subscribeChanges(scope, listener),
    drafts,
    humanIdentity,
    addMember: (request: AgentTeamAddMemberRequest) => ctx.remote.agentTeam.addMember(request),
    createProject: (request: AgentTeamCreateProjectRequest) => ctx.remote.agentTeam.createProject(request),
    loadMembers: (request: AgentTeamMembersRequest) => queries.read(membersQuery(request), () => ctx.remote.agentTeam.members(request)),
    updateProject: (request: AgentTeamUpdateProjectRequest) => ctx.remote.agentTeam.updateProject(request),
    archiveProject: (request: AgentTeamArchiveProjectRequest) => ctx.remote.agentTeam.archiveProject(request),
    addProjectOwner: (request: AgentTeamProjectOwnerRequest) => ctx.remote.agentTeam.addProjectOwner(request),
    removeProjectOwner: (request: AgentTeamProjectOwnerRequest) => ctx.remote.agentTeam.removeProjectOwner(request),
    updateProjectOwner: (request: AgentTeamProjectOwnerUpdateRequest) => ctx.remote.agentTeam.updateProjectOwner(request),
    updateMember: (request: AgentTeamUpdateMemberRequest) => ctx.remote.agentTeam.updateMember(request),
    // Member detail's reminder list and cancel: a Human surface over the same Host authority
    // the Member's own `team_reminder` tool uses, so a reminder is withdrawn exactly once.
    loadMemberReminders: (request: AgentTeamMemberReminderListRequest) => ctx.remote.agentTeam.memberReminders(request),
    loadExtraToolGrants: (request: Parameters<typeof ctx.remote.agentTeam.extraToolGrants>[0]) => ctx.remote.agentTeam.extraToolGrants(request),
    cancelMemberReminder: (request: Omit<AgentTeamMemberReminderCancelRequest, 'actor'>) => ctx.remote.agentTeam.cancelMemberReminder(request),
    // The Human's Worker controls: the same Host stop transaction a Member's tool
    // uses, read by the Member the edit surface belongs to.
    loadWorkerRuns: (request: AgentTeamWorkerRunListRequest) => ctx.remote.agentTeam.workerRuns(request),
    stopWorker: (request: AgentTeamWorkerStopRequest) => ctx.remote.agentTeam.stopWorker(request),
    // A read-only look-up: the same Host authority the Member's own `team_worker`
    // inspect mode uses, so the Human and the initiator see one report.
    inspectWorker: (request: AgentTeamWorkerInspectRequest) => ctx.remote.agentTeam.inspectWorker(request),
    recoverMember: (request: AgentTeamRecoverMemberRequest) => ctx.remote.agentTeam.recoverMember(request),
    recycleMember: (request: AgentTeamRecycleMemberRequest) => ctx.remote.agentTeam.recycleMember(request),
    archiveMember: (request: AgentTeamArchiveMemberRequest) => ctx.remote.agentTeam.archiveMember(request),
    joinWorkspace: (request: AgentTeamJoinWorkspaceRequest) => ctx.remote.agentTeam.joinWorkspace(request),
    loadMemberImpact: (request: AgentTeamMemberImpactRequest) => ctx.remote.agentTeam.memberImpact(request),
    leaveWorkspace: (request: AgentTeamLeaveWorkspaceRequest) => ctx.remote.agentTeam.leaveWorkspace(request),
    // The Host-scoped catalog needs no live Member, so suspended ones stay editable too.
    loadModels: () => ctx.remote.models.catalog(),
    openMemberSession: (sessionId: AgentTeamClientMemberStatus['member']['sessionId'], reportFailure?: (message: string) => void) => {
      openMemberSessionImpl(ctx, navigation, sessionId, reportFailure)
    },
    loadManagerSession: (request: AgentTeamManagerSessionRequest) => ctx.remote.agentTeam.managerSession(request),
    openResolvedManagerSession: (sessionId: AgentTeamClientMemberStatus['member']['sessionId'], workspaceId: WorkspaceId) => openResolvedManagerSessionImpl(ctx, navigation, sessionId, workspaceId),
    applyManagerDraftPrompt: (sessionId: AgentTeamClientMemberStatus['member']['sessionId'], prompt: string) => { prefillManagerDraftImpl(ctx, sessionId, prompt) },
    showManagerWorkspaceEmpty: () => { showManagerWorkspaceEmptyImpl(ctx, navigation) },
  }
}

/** `main` writes the conversation; the sidebar's browser seat writes the roster and Projects. */
function teamSeatInject(
  ctx: ClientContext,
  navigation: TeamNavigation,
  reads: TeamReadStream,
  sharedRemotes: Record<string, unknown>,
  name: 'sidebar.workspaces' | 'main',
): Record<string, unknown> {
  return {
    navigation,
    ...navigation.actions(),
    // The rail row is a destination: leaving Team mode also hands the column back to the conversation.
    leaveTeam: () => { navigation.actions().leaveTeamForConversation(() => { ctx.layout.selectPanel(null) }) },
    selectManager: (options?: { readonly workspaceId?: WorkspaceId | undefined; readonly draftPrompt?: string | undefined }) => { selectManagerImpl(ctx, navigation, options) },
    ...sharedRemotes,
    ...(name === 'main' ? {
      // A committed durable read consumes mention markers; the Host's changes stream never wakes on reads,
      // so refresh the badge from the read itself. Both read paths move the same private watermark and the
      // Host derives both Inbox slices from it, so both answer the badge.
      readThread: async (request: AgentTeamThreadReadRequest) => {
        const result = await ctx.remote.agentTeam.readThread(request)
        if (result.ok) reads.bump()
        return result
      },
      loadThreadHistory: (request: AgentTeamThreadHistoryRequest) => ctx.remote.agentTeam.threadHistory(request),
      threadObservations: (request: AgentTeamThreadObservationsRequest) => ctx.remote.agentTeam.threadObservations(request),
      postMainMessage: (request: AgentTeamPostMainMessageRequest) => ctx.remote.agentTeam.postMainMessage(request),
      startThread: (request: AgentTeamStartThreadRequest) => ctx.remote.agentTeam.startThread(request),
      readMainStream: async (request: AgentTeamMainStreamReadRequest) => {
        const result = await ctx.remote.agentTeam.readMainStream(request)
        if (result.ok) reads.bump()
        return result
      },
      mainStreamHistory: (request: AgentTeamMainStreamHistoryRequest) => ctx.remote.agentTeam.mainStreamHistory(request),
      putAttachment: (request: AgentTeamPutAttachmentRequest) => ctx.remote.agentTeam.putAttachment(request),
      getAttachment: (request: AgentTeamGetAttachmentRequest) => ctx.remote.agentTeam.getAttachment(request),
      openAttachment: (request: AgentTeamOpenAttachmentRequest) => ctx.remote.agentTeam.openAttachment(request),
      loadAttachmentApplications: (request: AgentTeamAttachmentApplicationsRequest) => ctx.remote.agentTeam.attachmentApplications(request),
      reply: (request: AgentTeamReplyRequest) => ctx.remote.agentTeam.reply(request),
      changeAttention: (request: AgentTeamThreadAttentionRequest) => ctx.remote.agentTeam.changeAttention(request),
      transferTask: (request: AgentTeamTransferTaskRequest) => ctx.remote.agentTeam.transferTask(request),
      changeTask: (request: AgentTeamTaskRequest) => ctx.remote.agentTeam.changeTask(request),
      promoteThread: (request: AgentTeamPromoteThreadRequest) => ctx.remote.agentTeam.promoteThread(request),
      resolveTaskRefs: (request: AgentTeamResolveTaskRefsRequest) => ctx.remote.agentTeam.resolveTaskRefs(request),
      resolveThreadRefs: (request: AgentTeamResolveThreadRefsRequest) => ctx.remote.agentTeam.resolveThreadRefs(request),
      resolveMessageRefs: (request: AgentTeamResolveMessageRefsRequest) => ctx.remote.agentTeam.resolveMessageRefs(request),
      // A Project's subscriptions are the Project page's own surface: the list,
      // the owner-only run tails, and the writes that each reread the Host.
      loadSubscriptions: (request: AgentTeamSubscriptionListRequest) => ctx.remote.agentTeam.subscriptions(request),
      loadSubscriptionLogs: (request: AgentTeamSubscriptionLogsRequest) => ctx.remote.agentTeam.subscriptionLogs(request),
      testSubscriptionDraft: (request: AgentTeamSubscriptionDraftTrialRequest) => ctx.remote.agentTeam.testSubscriptionDraft(request),
      createSubscription: (request: AgentTeamCreateSubscriptionRequest) => ctx.remote.agentTeam.createSubscription(request),
      updateSubscription: (request: AgentTeamUpdateSubscriptionRequest) => ctx.remote.agentTeam.updateSubscription(request),
      pauseSubscription: (request: AgentTeamSubscriptionStateRequest) => ctx.remote.agentTeam.pauseSubscription(request),
      resumeSubscription: (request: AgentTeamSubscriptionStateRequest) => ctx.remote.agentTeam.resumeSubscription(request),
      deleteSubscription: (request: AgentTeamSubscriptionStateRequest) => ctx.remote.agentTeam.deleteSubscription(request),
      resetSubscriptionWebhook: (request: AgentTeamSubscriptionStateRequest) => ctx.remote.agentTeam.resetSubscriptionWebhook(request),
      loadSubscriptionDeliveries: (request: AgentTeamSubscriptionDeliveriesRequest) => ctx.remote.agentTeam.subscriptionDeliveries(request),
      replaySubscriptionDelivery: (request: AgentTeamSubscriptionReplayRequest) => ctx.remote.agentTeam.replaySubscriptionDelivery(request),
    } : {}),
  }
}

function registerModeShadow<T extends object>(
  ctx: ClientContext,
  navigation: TeamNavigation,
  queries: TeamQueries,
  reads: TeamReadStream,
  drafts: TeamDraftStore,
  humanIdentity: TeamHumanIdentity,
  name: 'sidebar.workspaces' | 'main',
  component: T,
  // The reserved 'conversation' key is where the shipped Conversation registers, so the Team seat shadows that panel rather than adding one.
  entryKey?: string,
): void {
  const sharedRemotes = teamSharedRemotes(ctx, navigation, queries, reads, drafts, humanIdentity)
  ctx.slots.inject(name, () => {
    let dispose: (() => void) | undefined
    const reconcile = (): void => {
      const snapshot = navigation.getSnapshot()
      // A resolved embedded Session owns the main seat; an unresolved manager keeps the thin Team gate.
      const active = snapshot.mode === 'team' && !(name === 'main'
        && (snapshot.memberSessionId !== undefined || snapshot.managerSessionId !== undefined))
      if (active && dispose === undefined) {
        dispose = ctx.slots.register({
          name,
          ...(entryKey === undefined ? {} : { key: entryKey }),
          priority: -100,
          locale: NS,
          inject: () => teamSeatInject(ctx, navigation, reads, sharedRemotes, name),
        } as never, component as never)
      } else if (!active && dispose !== undefined) {
        dispose()
        dispose = undefined
      }
    }
    const unsubscribe = navigation.subscribe(reconcile)
    reconcile()
    return () => {
      unsubscribe()
      dispose?.()
      dispose = undefined
    }
  })
}

function prepareTeamSettings(ctx: ClientContext) {
  const humanIdentity = new TeamHumanIdentity({
    loadProfile: () => ctx.remote.agentTeam.humanProfile({}),
    loadAvatarUrl: async (avatarRef: string) => {
      // Avatar bytes ride the avatar Remote, not the TTL-bound attachment cache; a data URL lets an `<img>` show them directly.
      const result = await ctx.remote.agentTeam.getHumanAvatar({ avatarRef })
      if (!result.ok || !result.value.mediaType.startsWith('image/')) return null
      return `data:${result.value.mediaType};base64,${result.value.bytesBase64}`
    },
  })
  const humanProfileWriter = new TeamHumanProfileWriter(humanIdentity, {
    setHumanName: (name, expectedFence) => ctx.remote.agentTeam.setHumanProfile({ name, expectedFence }),
    replaceAvatar: (request, expectedFence) => ctx.remote.agentTeam.putHumanAvatar({ ...request, expectedFence }),
    removeAvatar: expectedFence => ctx.remote.agentTeam.removeHumanAvatar({ expectedFence }),
  })
  let settingsRowRefresh: Promise<void> = Promise.resolve()
  const refreshSettingsRowFence = (): void => {
    settingsRowRefresh = humanIdentity.refreshAfterWrite()
    void settingsRowRefresh
  }
  const currentSettingsFence = async (): Promise<string> => {
    await settingsRowRefresh
    const fence = humanIdentity.getSnapshot().settingsFence
    if (fence === undefined) throw new Error('the Human profile settings are unavailable')
    return fence
  }
  // The sidebar row order is a Host preference (the row's `sidebarOrder` setting) cached in
  // this browser; the panels persist through these two calls without threading props.
  attachSidebarOrderHost({
    load: () => ctx.remote.agentTeam.sidebarOrder({}),
    save: request => ctx.remote.agentTeam.setSidebarOrder(request),
  })
  attachMemberAvatarHost({
    list: async () => {
      const result = await ctx.remote.agentTeam.listMemberAvatars({})
      if (!result.ok) throw new Error(result.error.message)
      return result.value.avatars
    },
    load: async memberId => {
      const result = await ctx.remote.agentTeam.getMemberAvatar({ memberId })
      if (!result.ok) throw new Error(result.error.message)
      const { avatar } = result.value
      if (avatar === undefined || !avatar.mediaType.startsWith('image/')) return undefined
      return avatar
    },
    replace: async (memberId, file) => {
      const result = await ctx.remote.agentTeam.putMemberAvatar({
        memberId,
        name: file.name,
        ...(file.type === '' ? {} : { mediaType: file.type }),
        bytesBase64: bytesToBase64(new Uint8Array(await file.arrayBuffer())),
      })
      if (!result.ok) throw new Error(result.error.message)
    },
    remove: async memberId => {
      const result = await ctx.remote.agentTeam.removeMemberAvatar({ memberId })
      if (!result.ok) throw new Error(result.error.message)
    },
  })
  const environment = new TeamEnvironmentCheck({
    loadEnvironment: () => ctx.remote.agentTeam.environment({}),
  })
  // Each scope translates form writes to leaf paths so an edit never restates sibling settings.
  const rowForm = ctx.configForms?.get<TeamConfigSection>(HUMAN_PROFILE_SETTINGS_NAMESPACE)
  const teamConfig = rowForm === undefined ? undefined : new TeamConfigController(teamConfigScope(rowForm, refreshSettingsRowFence))
  const workerConfig = rowForm === undefined ? undefined : new WorkerConfigController(workerConfigScope(rowForm, refreshSettingsRowFence))
  const wakeRecycleConfig = rowForm === undefined ? undefined : new WakeRecycleConfigController(wakeRecycleConfigScope(rowForm, refreshSettingsRowFence))
  // The extra-tool grant pool editor writes through the Host Remote so the Host
  // owns approval IDs, protected/baseline checks, and shared-to-per-member staging.
  const extraToolGrants = new ExtraToolGrantsController({
    remote: {
      load: () => ctx.remote.agentTeam.extraToolGrants({}),
      mutate: request => ctx.remote.agentTeam.mutateExtraToolGrants(request),
      probeMcpServer: request => ctx.remote.agentTeam.probeMcpServer(request),
    },
  })
  return {
    humanIdentity,
    dispose: () => {
      attachMemberAvatarHost(undefined)
      humanIdentity.dispose()
      environment.dispose()
      teamConfig?.dispose()
      workerConfig?.dispose()
      wakeRecycleConfig?.dispose()
    },
    inject: () => ({
      identity: humanIdentity,
      environment,
      teamConfig,
      workerConfig,
      wakeRecycleConfig,
      extraToolGrants,
      saveName: async (name: string) => humanProfileWriter.setName(name, await currentSettingsFence()),
      uploadAvatar: async (file: File) => {
        const expectedFence = await currentSettingsFence()
        return humanProfileWriter.replaceAvatar({
          name: file.name,
          ...(file.type === '' ? {} : { mediaType: file.type }),
          bytesBase64: bytesToBase64(new Uint8Array(await file.arrayBuffer())),
        }, expectedFence)
      },
      removeAvatar: async () => humanProfileWriter.removeAvatar(await currentSettingsFence()),
    }),
  }
}

function registerTeamSettings(ctx: ClientContext, inject: ReturnType<typeof prepareTeamSettings>['inject']): void {
  const id = 'team-settings'
  // Ordered between General (0) and Models (10).
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id,
    order: 5,
    label: () => ctx.locale.bind(NS)('teamSettingsNav'),
    locale: NS,
    inject,
  }, TeamSettingsSection as never))

  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon',
    id,
  }, TeamSettingsNavIcon as never))
}

function registerEmbeddedSessionRestore(ctx: ClientContext, navigation: TeamNavigation): void {
  // Leaving an embedded Session rebinds the ordinary return target, or a departed Session would stay retained as `mainView`.
  // Takeover is conditional so a selection made in the meantime survives. A manager without a return target uses the shipped blank flow.
  ctx.effect(() => {
    let previous = navigation.getSnapshot()
    const restore = (): void => {
      const snapshot = navigation.getSnapshot()
      const departed = previous.memberSessionId ?? previous.managerSessionId
      const returnTo = previous.returnToSessionId
      const managerDeparted = previous.managerSessionId !== undefined
      const wasOverlay = previous.memberSessionId !== undefined || previous.manager === true
      previous = snapshot
      if (!wasOverlay || snapshot.memberSessionId !== undefined || snapshot.manager === true) return
      if (departed !== undefined) {
        if (currentMainSessionId(ctx) !== departed) return
        if (returnTo !== undefined && (ctx.sessions as unknown as ISessions).list.getSnapshot().byId[returnTo] !== undefined) ctx.uiWorkspace.openSession(returnTo)
        // Keep the shipped default-preset and Workspace selection. The create
        // boundary rejects a Team-owned blank, including this departed manager.
        else if (managerDeparted) ctx.uiWorkspace.startSession()
      }
      // The embedded view cleared the panel to own the column; re-enter the panel the mode names.
      if (snapshot.mode === 'team' && ctx.layout.panelInfo.getSnapshot().activePanelId === null) ctx.layout.selectPanel(TEAM_PANEL_ID)
    }
    const unsubscribe = navigation.subscribe(restore)
    return () => {
      unsubscribe()
      restore()
    }
  }, 'agent-team: embedded session restore')
}

function registerSharedReads(ctx: ClientContext): TeamQueries {
  const changes = new TeamChangeStream(ctx.remote)
  ctx.effect(() => () => changes.dispose(), 'agent-team: change subscriptions')
  const queries = new TeamQueries(changes)
  const disposeQueries = ctx.reflect.provide('teamQueries', queries)
  ctx.effect(() => () => { void disposeQueries(); queries.dispose() }, 'agent-team: shared reads')
  // A stream that ended for good must be rebuilt here; a new Host generation also restarts the presence epoch,
  // so watermarks reset and in-flight reads stop being joinable.
  ctx.on('connection/reset', () => { changes.recover(); queries.newGeneration() })
  return queries
}

function registerManagerSessionControls(ctx: ClientContext, navigation: TeamNavigation): void {
  // Presentation-only replacements; composition and authorization stay Host-owned.
  ctx.effect(() => registerManagerChrome(ctx, navigation, async expectedSessionId => {
    const workspaceId = navigation.getSnapshot().workspaceId
    const response = await ctx.remote.agentTeam.newManagerSession({
      expectedSessionId,
      ...(workspaceId === undefined ? {} : { workspaceId }),
    })
    if (!response.ok) throw new Error(response.error.message)
    if (response.value.status === 'no-workspace') {
      showManagerWorkspaceEmptyImpl(ctx, navigation)
      return
    }
    if (response.value.status === 'unavailable') throw new Error(response.value.diagnostic.detail)
    const after = navigation.getSnapshot()
    if (after.manager !== true) return
    if (workspaceId !== undefined && after.workspaceId !== undefined && after.workspaceId !== workspaceId) return
    const sessionId = response.value.sessionId
    const returnTo = await openResolvedManagerSessionImpl(ctx, navigation, sessionId, response.value.workspaceId)
    const afterOpen = navigation.getSnapshot()
    if (afterOpen.manager === true && (afterOpen.workspaceId === undefined || afterOpen.workspaceId === response.value.workspaceId)) {
      navigation.actions().resolveManagerSession(sessionId, returnTo, response.value.workspaceId)
    }
  }), 'agent-team: manager chrome')
}

function registerPanelOwnership(ctx: ClientContext, navigation: TeamNavigation): void {
  // Rail selection and Team mode are one fact: selecting the Team panel enters the mode, another panel leaves it.
  // A null selection is left alone, since a Member Session view clears the panel to own the column.
  ctx.effect(() => {
    const sync = (): void => {
      const active = ctx.layout.panelInfo.getSnapshot().activePanelId
      const snapshot = navigation.getSnapshot()
      if (active === TEAM_PANEL_ID) {
        if (snapshot.memberSessionId !== undefined) navigation.actions().exitMemberSession()
        else if (snapshot.manager === true) navigation.actions().exitManagerSession()
        if (snapshot.mode !== 'team') navigation.actions().enterTeam()
        return
      }
      if (active !== null && snapshot.mode === 'team') navigation.actions().leaveTeam()
    }
    const unsubscribe = ctx.layout.panelInfo.subscribe(sync)
    // A restored manager must resolve before the Team rail is selected; selecting that rail is itself the exit action.
    const restored = navigation.getSnapshot()
    if (restored.mode === 'team' && restored.memberSessionId === undefined && restored.manager !== true
      && ctx.layout.panelInfo.getSnapshot().activePanelId === null) ctx.layout.selectPanel(TEAM_PANEL_ID)
    sync()
    return unsubscribe
  }, 'agent-team: panel ownership')
}

function registerShortcutCommands(ctx: ClientContext, navigation: TeamNavigation): void {
  // Team mode's commands come from the shell's own registry, so they appear in
  // the shortcut reference and stay rebindable instead of being a private listener.
  ctx.inject(['shortcuts'], (ready) => {
    const scoped = ready as ClientContext
    const t = scoped.locale.bind(NS)
    scoped.effect(() => registerTeamShortcuts({
      navigation,
      selectPanel: panelId => { scoped.layout.selectPanel(panelId) },
      selectManager: () => { selectManagerImpl(scoped, navigation) },
      t,
    }, scoped.shortcuts), 'agent-team: shortcuts')
  })
}

function registerTeamModeMarker(ctx: ClientContext, navigation: TeamNavigation): void {
  // The Team sidebar's CSS keys off this marker (the shell's New Session button stands down).
  ctx.effect(() => {
    const apply = (): void => {
      if (typeof document === 'undefined') return
      if (navigation.getSnapshot().mode === 'team') document.documentElement.dataset.agentTeamMode = 'team'
      else delete document.documentElement.dataset.agentTeamMode
    }
    const unsubscribe = navigation.subscribe(apply)
    apply()
    return () => {
      unsubscribe()
      if (typeof document !== 'undefined') delete document.documentElement.dataset.agentTeamMode
    }
  }, 'agent-team: mode marker')
}

function applyUi(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'agent-team: dictionaries')
  ctx.effect(() => protectOrdinarySessionReuse(ctx), 'agent-team: ordinary blank reuse')

  const navigation = new TeamNavigation()
  const disposeNavigation = ctx.reflect.provide('teamNavigation', navigation)
  const drafts = new TeamDraftStore()
  const disposeDrafts = ctx.reflect.provide('teamDrafts', drafts)
  const settings = prepareTeamSettings(ctx)
  ctx.effect(() => () => {
    navigation.dispose()
    drafts.dispose()
    settings.dispose()
    void disposeNavigation()
    void disposeDrafts()
  }, 'agent-team: navigation service')

  registerEmbeddedSessionRestore(ctx, navigation)
  const queries = registerSharedReads(ctx)
  const reads = new TeamReadStream()
  registerTeamPanel(ctx, navigation, queries, reads, drafts, settings.humanIdentity)
  registerModeShadow(ctx, navigation, queries, reads, drafts, settings.humanIdentity, 'sidebar.workspaces', TeamWorkspaceBrowser as never)
  registerModeShadow(ctx, navigation, queries, reads, drafts, settings.humanIdentity, 'main', TeamConversation as never, 'conversation')
  registerManagerSessionControls(ctx, navigation)
  registerPanelOwnership(ctx, navigation)
  registerShortcutCommands(ctx, navigation)
  registerTeamModeMarker(ctx, navigation)
  registerTeamSettings(ctx, settings.inject)
}

export async function apply(ctx: ClientContext): Promise<void> {
  const disposeRemote = await ctx.remote.$mount(agentTeamRemote)
  ctx.effect(() => () => { void disposeRemote() }, 'agent-team: remote')
  ctx.inject(['remote:agentTeam'], ready => { applyUi(ready as ClientContext) })
}
