/**
 * Durable Agent Team Host capability.
 *
 * The Host owns the append-only collaboration ledger and all Member lifecycle
 * effects. Session history and browser state are projections, never Team facts.
 * @module @contexera/dsh-agent-team
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readFile, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { Context, Service, type Events } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { installModelSelection, type Agent, type AgentHandle, type InboxState } from '@deepseek-ai/dsh-agent'
import { createUserMessage, type LlmFailure, type UserMessage } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-api-workspace-controller'
import type {} from '@deepseek-ai/dsh-api-settings-controller'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type { CompactionEngine } from '@deepseek-ai/dsh-compaction'
import type {} from '@deepseek-ai/dsh-app-boot'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { canOpenNativePath, nativeFileApplications, openNativeFileApplication, openNativePath, revealNativePath } from '@deepseek-ai/dsh-native-command'
import { scopeOf, scopeParentOf } from '@deepseek-ai/dsh-scope'
import { checkSessionLog, SessionId, SessionLogOffset, type SessionEvent } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { Session } from '@deepseek-ai/dsh-session-store'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import { setSandboxMode } from '@deepseek-ai/dsh-sandbox-policy'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-token-meter'
import type {} from '@deepseek-ai/dsh-working-directory'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type { SettingsPathOp } from '@deepseek-ai/dsh-settings'
import { DomainFacility, type Domain, type KvTable } from '@deepseek-ai/dsh-storage-domain'
import type { Workspace, WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { ATTACHMENT_MAX_BYTES, attachmentPayloadPath, attachmentsRoot, copyPathAttachment, outside, pathAttachmentId, readAttachment, removeAttachment, sanitizeMediaType, sweepAttachmentCache, validatePathAttachment, withMessageAttachmentEntries, writeRequestScopedAttachment } from './attachments.ts'
import { teamRegistrations } from './preset-tools.ts'
import { reportEnvironment } from './environment-check.ts'
import { HUMAN_PROFILE_DEFAULT_NAME, HUMAN_PROFILE_REPO_URL, HUMAN_PROFILE_VERSION, assertValidHumanName, normalizeHumanName, parseLegacyHumanProfile, parseRowHumanProfile, type LegacyHumanProfileFields } from './human-profile.ts'
import { HOST_ROW_FIELDS, TEAM_HOST_ROW_SETTINGS_SCHEMA, planHostRowWrite, type Config, type HostRowWrite } from './host-row-settings.ts'
import { HUMAN_AVATAR_NONE, HUMAN_PROFILE_SETTINGS_NAMESPACE, LEGACY_HUMAN_PROFILE_SETTINGS_NAMESPACE } from './human-settings.ts'
import { readableSidebarOrders, sanitizeSidebarOrderRefs, sidebarOrderKeyProblem } from './sidebar-order.ts'
import { humanAvatarsRoot, readHumanAvatar, removeHumanAvatar, writeHumanAvatar } from './human-avatar.ts'
import { listMemberAvatars, readMemberAvatar, removeMemberAvatar, replaceMemberAvatar } from './member-avatar.ts'
import { createHumanUpdateChecker } from './human-update-check.ts'
import { AgentTeamInvariantError } from './invariant.ts'
import { createCheckpointContinuationMessage } from './context-codec.ts'
import { TeamContextManagement, type TeamTransitionPlan } from './team-context-management.ts'
import { decideWakeRecycle, type WakeRecycleConfig, type WakeRecyclePlan } from './wake-recycle.ts'
import { createAcceptanceReminder, planAcceptanceContext, type AcceptancePerspective } from './acceptance-context.ts'
import {
  installMemberCompaction,
  isMemberBudgetBlockedError,
  type MemberBudgetDiagnostic,
  type MemberCompactionConfig,
} from './member-compaction.ts'
import { AGENT_TEAM_PLUGIN_ID, isAgentTeamContextSource, isAgentTeamSource } from './context-source.ts'
import { surfaceVisibilityProbe, teamMessageSurface, visibleTeamSurface, isFactOnSurface, isMainEntryOnSurface } from './surface-visibility.ts'
export { teamMessageSurface, visibleTeamSurface, missingMessageRange } from './surface-visibility.ts'
export { activityFact, activityText, type ActivityFact } from './activity-facts.ts'
import { carriedInputOf, createTeamContextProjectionDefinition, foldTeamContextProjection, isAcceptanceNotice, TEAM_INBOX_NOTICE_SUMMARY, TEAM_RECOVERY_NOTICE_SUMMARY, type TeamContextProjectionState } from './context-projection.ts'
import { AGENT_TEAM_HUMAN_MEMBER_ID, AgentTeamLedger, agentTeamHostActor, agentTeamHumanActor, type AgentTeamLedgerResult, type AgentTeamThreadReadOutcome } from './ledger.ts'
import { deepCopyCapabilities, MemberRuntime, type TurnBoundary } from './member-runtime.ts'
import { initializeMemberPrivateMemory, localMemberMemoryDirectory, memberMemoryDirectoryPath, workspaceManagerMemoryDirectory } from './private-assets.ts'
import { AGENT_TEAM_TOOL_NAMES, FILE_READ_TOOL_NAMES, isExtraToolGrantCandidate, isScopedExtraToolGrantCandidate, SHELL_TOOL_NAMES, type MemberExtraToolGrantsInput } from './member-tool-policy.ts'
import {
  DEFAULT_EXTRA_TOOL_GRANT_POOL,
  EXTRA_TOOL_GRANT_POOL_FIELD,
  EXTRA_TOOL_GRANT_POOL_VERSION,
  EXTRA_TOOL_GRANTS_FIELD,
  extraToolGrantsFrom,
  isFirstApprovalInPool,
  sanitizeExtraToolGrantPool,
  sanitizeExtraToolGrants,
  subscriptionGrantMatchStatus,
  type ExtraToolGrantEntry,
  type ExtraToolGrantNameHistory,
  type ExtraToolGrantPoolConfig,
} from './member-tool-grants.ts'
import { MCP_LOADER_RAW_NAME, publicToolName } from './native-mcp-loader.ts'
import {
  McpDiscoveryController,
  resolveOrMintServiceId,
  resolveVerifiedGrantAttribution,
  retireServiceId,
} from './mcp-discovery.ts'
import {
  MemberMcpLoaderController,
  isMcpLoaderNameOrDefinition,
  isNativeMcpLoaderForServer,
  type AssignedMcpTool,
  type MemberMcpActiveSnapshot,
} from './member-mcp-loader.ts'
import { PROJECT_OWNER_SECTION, projectOwnerGuidance } from './project-owner-guidance.ts'
import { TOOL_AVAILABILITY_SECTION, toolAvailabilityGuidance } from './tool-availability-guidance.ts'
import { failureMessage, classifyRecoverableError, failureDetail, RecoveryCoordinator, type RecoveryFact } from './recovery.ts'
import { classifyStoredSessionFailure, StoredSessionReadError, StoredSessionReader, sessionFailureOf } from './stored-session-reader.ts'
import { dshInstallAnchor, managerSessionEvidenceScriptPath } from './session-evidence.ts'
import { newestEndedRuns, WorkerRefusal, WorkerRegistry, workerTaskPreview, WORKER_RUN_LIST_LIMIT, type AgentTeamWorkerRun, type WorkerDelegationRequest } from './worker-service.ts'
import { readWorkerHistory } from './worker-inspection.ts'
import { agentTeamDomainSpec } from './spec.ts'
import { subscriptionDomainSpec } from './subscription-store.ts'
import { ManagerSessionStore, managerSessionDomainSpec } from './manager-session-store.ts'
import { MANAGER_BUNDLED_SKILLS_DIRECTORY, ManagerSessionRuntime } from './manager-session.ts'
import type { ManagerPrivateMemory } from './manager-context.ts'
import {
  buildManagerContextExtraToolsSummary,
  buildManagerExtraToolsWriteReadback,
  buildMemberExtraToolsSummary,
  digestManagerExtraToolsRequest,
  ManagerExtraToolPreviewStore,
  queryManagerExtraTools,
  resolveManagerExtraToolsWrite,
} from './manager-extra-tools.ts'
import { workspaceRulesFile, type WorkspaceRulesScope } from './workspace-rules-context.ts'
import { MEMBER_SESSION_PRESET_ID } from './manager-tool-policy.ts'
import { INITIAL_CHECKPOINT, SubscriptionScheduler, type SubscriptionCheckpoint, type SubscriptionRunOutcome } from './subscription-runtime.ts'
import { baselineIdsOf, failureCategory, failureTail, missingCredentials, probeShellFamily, runSubscriptionScript, type ShellFamilyProbe, type SubscriptionCredentials, type SubscriptionRunCategory, type SubscriptionRunReport, type SubscriptionShellExecutor } from './subscription-runner.ts'
import { deliveryEntryOf, deliveryKey, deliveryKeysOf, deliveryRecordOf, evictedDeliveries, evictedRunKeys, failedDeliveries, replayKey, replayKeysOf, runRecordOf, runSummaryOf, subscriptionRunKey, subscriptionRunKeysOf, SUBSCRIPTION_DELIVERY_LIMIT, SUBSCRIPTION_RUN_HISTORY_LIMIT, type SubscriptionDeliveryInput, type SubscriptionDeliveryRecord, type SubscriptionReplayRecord, type SubscriptionRunRecord, type SubscriptionRunTrigger } from './subscription-runs.ts'
import { snapshotScript, subscriptionDefinitionProblem, SUBSCRIPTION_FAILURES_BEFORE_PAUSE, SUBSCRIPTION_PENDING_MAX, SUBSCRIPTION_SCRIPT_MAX_BYTES, type SubscriptionCredential, type SubscriptionEvent, type SubscriptionScriptSnapshot, type SubscriptionTriggers } from './subscriptions.ts'
import { SqliteStorageBackend } from './vendor/storage-sqlite/index.ts'
import { formatTeamTimestamp } from './time-format.ts'
import { planInboxDelivery, type InboxDeliveryPlan, type InboxMemberReminder } from './inbox-delivery.ts'
import { renderInboxNotice, type RenderedInboxNotice } from './inbox-notice.ts'
import { MemberIdleTracker } from './member-idle.ts'
import type {
  AgentTeamAddMemberRequest,
  AgentTeamAddMemberResult,
  AgentTeamAgentMember,
  AgentTeamAgentMemberStatus,
  AgentTeamExtraToolGrantView,
  AgentTeamExtraToolGrantsRequest,
  AgentTeamExtraToolGrantsResult,
  AgentTeamExtraToolMemberSummary,
  AgentTeamManagerExtraToolsChange,
  AgentTeamMutateExtraToolGrantsRequest,
  AgentTeamMutateExtraToolGrantsResult,
  AgentTeamProbeMcpServerRequest,
  AgentTeamProbeMcpServerResult,
  AgentTeamArchiveProjectRequest,
  AgentTeamArchiveProjectResult,
  AgentTeamArchiveMemberRequest,
  AgentTeamArchiveMemberResult,
  AgentTeamChangeScope,
  AgentTeamDelegationTarget,
  AgentTeamWorkerAnswer,
  AgentTeamWorkerExecution,
  AgentTeamWorkerInspectRequest,
  AgentTeamWorkerInspection,
  AgentTeamWorkerSteerRequest,
  AgentTeamWorkerSteerResult,
  AgentTeamWorkerInspectionHistory,
  AgentTeamWorkerRef,
  AgentTeamWorkerRunListRequest,
  AgentTeamWorkerRunListResult,
  AgentTeamWorkerRunView,
  AgentTeamWorkerState,
  AgentTeamWorkerStateView,
  AgentTeamWorkerStopRequest,
  AgentTeamWorkerStopResult,
  AgentTeamChangesRequest,
  AgentTeamChangesResult,
  AgentTeamActivityRef,
  AgentTeamClaimList,
  AgentTeamClaimRequest,
  AgentTeamClaimResult,
  AgentTeamClientMemberStatus,
  AgentTeamMemberImpact,
  AgentTeamMemberImpactRequest,
  AgentTeamActor,
  AgentTeamAttachmentApplication,
  AgentTeamAttachmentApplicationsRequest,
  AgentTeamAttachmentId,
  AgentTeamBaselineSubscriptionRequest,
  AgentTeamCreateSubscriptionRequest,
  AgentTeamCreateSubscriptionRequestIntent,
  AgentTeamModelSelection,
  AgentTeamCreateProjectRequest,
  AgentTeamCreateProjectResult,
  AgentTeamEnvironmentRequest,
  AgentTeamEnvironmentResult,
  AgentTeamToolCatalogRequest,
  AgentTeamToolCatalogResult,
  AgentTeamGetAttachmentRequest,
  AgentTeamGetAttachmentResult,
  AgentTeamOpenAttachmentRequest,
  AgentTeamOpenAttachmentResult,
  AgentTeamGetHumanAvatarRequest,
  AgentTeamGetHumanAvatarResult,
  AgentTeamListMemberAvatarsRequest,
  AgentTeamListMemberAvatarsResult,
  AgentTeamGetMemberAvatarRequest,
  AgentTeamGetMemberAvatarResult,
  AgentTeamPutMemberAvatarRequest,
  AgentTeamPutMemberAvatarResult,
  AgentTeamRemoveMemberAvatarRequest,
  AgentTeamRemoveMemberAvatarResult,
  AgentTeamHumanProfileRequest,
  AgentTeamSidebarOrderRequest,
  AgentTeamSidebarOrderResult,
  AgentTeamSidebarOrderWriteRequest,
  AgentTeamHumanProfileResult,
  AgentTeamPutHumanAvatarRequest,
  AgentTeamPutHumanAvatarResult,
  AgentTeamRemoveHumanAvatarRequest,
  AgentTeamRemoveHumanAvatarResult,
  AgentTeamInbox,
  AgentTeamInboxRequest,
  AgentTeamJoinWorkspaceRequest,
  AgentTeamJoinWorkspaceResult,
  AgentTeamLeaveWorkspaceRequest,
  AgentTeamLeaveWorkspaceResult,
  AgentTeamHumanActor,
  AgentTeamMemberActor,
  AgentTeamMessageAttachment,
  AgentTeamMemberEffect,
  AgentTeamMemberExtraToolGrantScope,
  AgentTeamMemberId,
  AgentTeamMemberServiceSubscription,
  AgentTeamMemberResult,
  AgentTeamMembersRequest,
  AgentTeamSessionOwnership,
  AgentTeamSessionOwnershipRequest,
  AgentTeamMessageRef,
  AgentTeamResolveMessageRefsRequest,
  AgentTeamResolveMessageRefsResult,
  AgentTeamResolveTaskRefsRequest,
  AgentTeamResolveTaskRefsResult,
  AgentTeamResolveThreadRefsRequest,
  AgentTeamResolveThreadRefsResult,
  AgentTeamTaskRef,
  AgentTeamThreadRef,
  AgentTeamOperation,
  AgentTeamOperationReceipt,
  AgentTeamPromoteThreadRequest,
  AgentTeamPromoteThreadResult,
  AgentTeamPutAttachmentRequest,
  AgentTeamPutAttachmentResult,
  AgentTeamRecoverMemberRequest,
  AgentTeamRecoverMemberResult,
  AgentTeamRecycleMemberRequest,
  AgentTeamRecycleMemberResult,
  AgentTeamDmRequest,
  AgentTeamDmResult,
  AgentTeamOperationId,
  AgentTeamRequestId,
  AgentTeamRemoveMemberRequest,
  AgentTeamRemoveMemberResult,
  AgentTeamReplyRequest,
  AgentTeamMessage,
  AgentTeamMessageReplyContext,
  AgentTeamThreadFact,
  AgentTeamReadMessageRequest,
  AgentTeamReadMessageResult,
  AgentTeamReplyResult,
  AgentTeamMainStreamHistory,
  AgentTeamMainStreamHistoryRequest,
  AgentTeamMainStreamReadRequest,
  AgentTeamMainStreamReadResult,
  AgentTeamPostMainMessageRequest,
  AgentTeamPostMainMessageResult,
  AgentTeamStartThreadRequest,
  AgentTeamStartThreadResult,
  AgentTeamSetHumanProfileRequest,
  AgentTeamSetHumanProfileResult,
  AgentTeamSetMemberStateRequest,
  AgentTeamStatus,
  AgentTeamSubscription,
  AgentTeamSubscriptionBaselineResult,
  AgentTeamSubscriptionChangeResult,
  AgentTeamSubscriptionDeliveriesRequest,
  AgentTeamSubscriptionDeliveriesResult,
  AgentTeamSubscriptionDraftTrialRequest,
  AgentTeamSubscriptionDraftTrialResult,
  AgentTeamSubscriptionListRequest,
  AgentTeamSubscriptionListResult,
  AgentTeamSubscriptionMetadata,
  AgentTeamSubscriptionLogEntry,
  AgentTeamSubscriptionLogsRequest,
  AgentTeamSubscriptionLogsResult,
  AgentTeamSubscriptionRef,
  AgentTeamSubscriptionReplayRequest,
  AgentTeamSubscriptionReplayResult,
  AgentTeamSubscriptionReplayVersion,
  AgentTeamSubscriptionScriptSource,
  AgentTeamSubscriptionRequestIntent,
  AgentTeamSubscriptionStateRequest,
  AgentTeamSubscriptionTrialFailure,
  AgentTeamSubscriptionTrialResult,
  AgentTeamSubscriptionWriteResult,
  AgentTeamTask,
  AgentTeamTaskBoard,
  AgentTeamTaskBoardRequest,
  AgentTeamTaskRequest,
  AgentTeamTaskResult,
  AgentTeamTransferTaskRequest,
  AgentTeamTransferTaskResult,
  AgentTeamThreadAttentionRequest,
  AgentTeamThreadAttentionResult,
  AgentTeamMainAttentionResult,
  AgentTeamThreadAttentionStatus,
  AgentTeamMainAttentionStatus,
  AgentTeamProjectRef,
  AgentTeamThreadHistory,
  AgentTeamThreadHistoryRequest,
  AgentTeamThreadReadRequest,
  AgentTeamThread,
  AgentTeamThreadReadResult,
  AgentTeamMemberDiagnostic,
  AgentTeamThreadObservations,
  AgentTeamThreadObservationsRequest,
  AgentTeamTestSubscriptionRequest,
  AgentTeamUpdateProjectRequest,
  AgentTeamUpdateSubscriptionRequest,
  AgentTeamOwnedProject,
  AgentTeamProjectOwnerRequest,
  AgentTeamProjectOwnerUpdateRequest,
  AgentTeamProjectOwnerResult,
  AgentTeamUpdateProjectResult,
  AgentTeamUpdateMemberRequest,
  AgentTeamUpdateMemberResult,
  AgentTeamView,
  AgentTeamViewRequest,
  AgentTeamMemberReminderView,
  AgentTeamMemberReminderListRequest,
  AgentTeamMemberReminderCreateRequest,
  AgentTeamMemberReminderCreateResult,
  AgentTeamMemberReminderCancelRequest,
  AgentTeamMemberReminderCancelResult,
  AgentTeamManagerSessionRequest,
  AgentTeamManagerSessionResult,
  AgentTeamManagerOverviewRequest,
  AgentTeamManagerOverview,
  AgentTeamManagerSessionEvidenceLocator,
  AgentTeamManagerModels,
  AgentTeamManagerMemberEntry,
  AgentTeamManagerMemberDetail,
  AgentTeamManagerMemberCreateRequest,
  AgentTeamManagerMemberCreateResult,
  AgentTeamManagerMemberEffect,
  AgentTeamManagerMemberStateRequest,
  AgentTeamManagerMemberStateResult,
  AgentTeamManagerMemberUpdateRequest,
  AgentTeamManagerMemberUpdateResult,
  AgentTeamManagerMemberWorkspaceRequest,
  AgentTeamManagerMemberWorkspaceResult,
  AgentTeamManagerProjectCreateRequest,
  AgentTeamManagerProjectCreateResult,
  AgentTeamManagerProjectOwnerRequest,
  AgentTeamManagerProjectOwnerResult,
  AgentTeamManagerProjectUpdateRequest,
  AgentTeamManagerProjectUpdateResult,
  AgentTeamNewManagerSessionRequest,
  AgentTeamUnreadMemberReminder,
  AgentTeamWebhookIntakeRequest,
  AgentTeamWebhookIntakeResult,
} from './types.ts'

export { agentTeamDomainSpec, agentTeamOperationSchema } from './spec.ts'
export { subscriptionDomainSpec } from './subscription-store.ts'
export { SubscriptionScheduler, type SubscriptionAdmissionPolicy, type SubscriptionCheckpoint, type SubscriptionRunOutcome } from './subscription-runtime.ts'
export { baselineIdsOf, failureTail, missingCredentials, probeShellFamily, runSubscriptionScript, type ShellFamilyProbe, type SubscriptionCredentials, type SubscriptionRunReport } from './subscription-runner.ts'
export {
  parseSubscriptionOutput,
  scriptHash,
  snapshotScript,
  subscriptionDefinitionProblem,
  SUBSCRIPTION_ENV_PREFIX,
  SUBSCRIPTION_FAILURES_BEFORE_PAUSE,
  SUBSCRIPTION_MAX_PER_PROJECT,
  SUBSCRIPTION_MIN_INTERVAL_MINUTES,
  SUBSCRIPTION_PENDING_MAX,
  SUBSCRIPTION_PUBLISH_PER_MINUTE,
  SUBSCRIPTION_RUN_TIMEOUT_MS,
  SUBSCRIPTION_SCRIPT_MAX_BYTES,
  SUBSCRIPTION_STDOUT_MAX_BYTES,
  type SubscriptionCredential,
  type SubscriptionEvent,
  type SubscriptionScriptSnapshot,
  type SubscriptionShell,
  type SubscriptionTriggers,
} from './subscriptions.ts'
import { WEBHOOK_QUEUE_LIMIT, WEBHOOK_QUEUE_RETRY_AFTER_SECONDS, webhookAddress, webhookOriginRefusal,
  WEBHOOK_PUMP_INTERVAL_MS, webhookRetryDelayMs, webhookStdin } from './subscription-webhook.ts'
import { admissionAttemptRequestId, admissionDeliveryRef, admissionKey, admissionKeysOf, admissionRefFor, dueAdmissions,
  type SubscriptionAdmissionRecord } from './subscription-admissions.ts'
export type * from './types.ts'
export { AGENT_TEAM_HUMAN_HANDLE, AGENT_TEAM_HUMAN_MEMBER_ID, AGENT_TEAM_INITIALIZE_REQUEST_ID } from './ledger.ts'
export { HUMAN_PROFILE_DEFAULT_NAME, HUMAN_PROFILE_REPO_URL, HUMAN_PROFILE_SETTINGS_SCHEMA, HUMAN_PROFILE_VERSION, assertValidHumanName, normalizeHumanName } from './human-profile.ts'
export { DEFAULT_WEBHOOK_CONFIG, EXTRA_TOOL_GRANTS_SETTINGS_SCHEMA, HOST_ROW_FIELDS, MEMBER_COMPACTION_SETTINGS_SCHEMA, TEAM_HOST_ROW_SETTINGS_SCHEMA, WAKE_RECYCLE_SETTINGS_SCHEMA, WEBHOOK_SETTINGS_SCHEMA, planHostRowWrite, type Config, type HostRowField, type HostRowWrite, type WebhookConfig } from './host-row-settings.ts'
export { EXTRA_TOOL_GRANT_POOL_FIELD, EXTRA_TOOL_GRANT_POOL_VERSION, EXTRA_TOOL_GRANTS_FIELD, extraToolGrantPoolFrom, extraToolGrantsFrom, sanitizeExtraToolGrantPool, sanitizeExtraToolGrants } from './member-tool-grants.ts'
export { HUMAN_PROFILE_SETTINGS_NAMESPACE, LEGACY_HUMAN_PROFILE_SETTINGS_NAMESPACE } from './human-settings.ts'
export { humanAvatarsRoot } from './human-avatar.ts'
export { AGENT_TEAM_TOOL_NAMES, KNOWN_MEMBER_BASELINE_TOOL_NAMES, isKnownBaselineToolName, isScopedExtraToolGrantCandidate } from './member-tool-policy.ts'
export { MEMBER_REMINDER_REF_PATTERN, reminderRefForCallId, reminderRefIsStorable } from './member-reminders.ts'

/** Process-stable marker carried by the final Team message tool definition. */
export const AGENT_TEAM_PRESET_MARKER = Symbol.for('@contexera/dsh-agent-team.preset')

const ORPHANED_MEMBER_DIAGNOSTIC = 'Member preset composition was lost after a reload; its tools are unavailable. Resume rebuilds the member in place.'
const NOTIFICATION_QUEUE_THRESHOLD = 8
/** Grace for an aborted manager runtime to release its handle before teardown continues. */
const MANAGER_SHUTDOWN_GRACE_MS = 100
/**
 * How many consecutive Member-reminder consumption writes may fail before the
 * Host stops rederiving the notice for them. Each retry spends one of the
 * Member's turns, so a persistent storage outage must not spend them forever;
 * the occurrence stays owed and the coverage stays dropped either way.
 */
const MAX_MEMBER_REMINDER_CONSUME_RETRIES = 3

/** Node caps one `setTimeout` delay at 2^31-1 ms and silently shortens a longer one to 1 ms, so a farther wake arms in capped slices and re-evaluates when a slice ends. */
const MEMBER_REMINDER_TIMER_MAX_DELAY_MS = 2 ** 31 - 1

/**
 * How many Workspaces, Projects and Members one manager overview returns per
 * collection. A large installation is paged by scope instead of by an unbounded
 * dump, and a collection this bound cut says so through `truncated`.
 */
const MANAGER_OVERVIEW_LIMIT = 50

/** Read one profile or settings document, or `undefined` when it is absent or unreadable; both are steady states on a first boot. */
async function readProfileDocument(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return undefined
  }
}

interface HumanProfileSettingsConflict {
  readonly code: 'SETTINGS_CONFLICT'
  readonly message: string
  readonly expected: number
  readonly actual: number
}

function settingsConflictOf(error: unknown): HumanProfileSettingsConflict | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  if (Reflect.get(error, 'code') !== 'SETTINGS_CONFLICT'
    || typeof Reflect.get(error, 'message') !== 'string'
    || typeof Reflect.get(error, 'expected') !== 'number'
    || typeof Reflect.get(error, 'actual') !== 'number') return undefined
  return error as HumanProfileSettingsConflict
}


function errorCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null ? Reflect.get(error, 'code') : undefined
}

/**
 * A preset mount/validation failure during activation, carrying its own class
 * so the activation diagnostic can route preset-composition failures (the
 * install/runtime split failure mode) without matching message text.
 */
class PresetCompositionError extends Error {
  constructor(message: string, options: ErrorOptions) {
    super(message, options)
    this.name = 'PresetCompositionError'
  }
}

/** A committed edit whose live model-route apply failed; the stage names the answer's effect. */
class MemberModelApplyError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause })
    this.name = 'MemberModelApplyError'
  }
}

/** A committed edit whose live capability apply failed; the stage names the answer's effect. */
class MemberCapabilityApplyError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause })
    this.name = 'MemberCapabilityApplyError'
  }
}

/** One live invalidation subscription, restricted to its declared scope. */
interface ChangeWaiter {
  readonly scope: AgentTeamChangeScope | undefined
  wake(version: number): void
}

/**
 * What one finished run answers: what it produced, the ref that names it, and
 * whether its private record exists. The last two are deliberately independent —
 * losing the diagnostic copy must not turn a delivered output into a failure.
 */
interface SubscriptionRunResult {
  readonly outcome: 'accepted' | 'empty' | 'failed' | 'backlog' | 'deferred'
  readonly report: SubscriptionRunReport
  readonly runRef: string
  readonly recorded: boolean
  /** Events this run had accepted into the ledger; 0 unless the outcome is `accepted`. */
  readonly eventCount: number
}

/** What accepting one run's output decided, read under the subscription's write lock. */
type AgentTeamAcceptDecision =
  | { readonly outcome: 'accepted'; readonly eventCount: number }
  | { readonly outcome: 'empty' }
  | { readonly outcome: 'backlog' }
  | { readonly outcome: 'deferred' }
  | { readonly outcome: 'dropped' }

/**
 * Why one Inbox wake ran: the committed operation (with its request id) or the lifecycle step rederiving the same durable facts.
 * A retry after a failed wake is a new attempt over the same facts, never a new request.
 */
type NotificationCause =
  | { readonly kind: 'commit'; readonly receipt: AgentTeamOperationReceipt; readonly operationKind: AgentTeamOperation['kind'] }
  | { readonly kind: 'transition'; readonly requestId: AgentTeamRequestId; readonly previousSessionId: SessionId }
  | { readonly kind: 'activation'; readonly previousSessionId?: SessionId }
  | { readonly kind: 'running' }
  | { readonly kind: 'consumption-retry' }

/**
 * One Member's Inbox notice delivery state. `covered` is the durable fact set the queued notice answers;
 * `attempt` counts delivery attempts. A failed delivery keeps `attempt` and drops `covered`, so the next fact rederives and retries.
 */
interface InboxNoticeDelivery {
  readonly covered: string
  readonly attempt: number
  /**
   * Threads whose facts the last notice could not render — the section cap or
   * the character budget dropped them. They keep their facts out of the next
   * signature, so an unchanged rederivation retries them rather than treating
   * them as delivered by a notice that never named them.
   */
  readonly undelivered: readonly AgentTeamThreadRef[]
}

function sameChangeScope(left: AgentTeamChangeScope, right: AgentTeamChangeScope): boolean {
  if (left.kind === 'workspace' && right.kind === 'workspace') return left.workspaceId === right.workspaceId
  if (left.kind === 'project' && right.kind === 'project') return left.projectRef === right.projectRef
  if (left.kind === 'thread' && right.kind === 'thread') return left.threadRef === right.threadRef
  if (left.kind === 'presence' && right.kind === 'presence') return left.workspaceId === right.workspaceId
  return false
}

export function markAgentTeamPreset<T extends object>(definition: T): T {
  Object.defineProperty(definition, AGENT_TEAM_PRESET_MARKER, { value: true })
  return definition
}

/**
 * Whether the running dsh loads workspace packages from source via tsx.
 * tsx honors the Harness tsconfig path map onto `src/`, while a profile-installed bundle resolves compiled `lib/`: two module instances with independent scope keys.
 */
export function isTsxDevMode(): boolean {
  const flags = [...process.execArgv]
  const nodeOptions = process.env.NODE_OPTIONS
  if (nodeOptions !== undefined) flags.push(...nodeOptions.split(/\s+/))
  return flags.some(flag => flag.includes('tsx'))
}

/**
 * Activation diagnostic for a dsh-scope module-instance mismatch: the harness sees a scope key this bundle does not,
 * so the two sides loaded different physical copies of `@deepseek-ai/dsh-scope`.
 */
export function teamPresetScopeMismatchMessage(tsxDevMode: boolean): string {
  if (tsxDevMode) {
    return 'selected preset is not team-enabled: the dsh CLI is running from source via tsx (tsconfig paths resolve @deepseek-ai/dsh-scope to src/), so the harness and this bundle load different module instances; start dsh with the compiled CLI instead (pnpm dsh, node apps/cli/lib/bin.js, or npx @deepseek-ai/dsh)'
  }
  return 'selected preset is not team-enabled: this bundle and the harness resolved different physical copies of @deepseek-ai/dsh-scope; run pnpm install in the profile directory so node_modules matches the lockfile, then restart'
}

/**
 * One adoption's ledger request id. The event sequence restarts with every Session, so a Member that changes generation
 * would reuse the previous generation's id at the same sequence: the ledger's collision guard refuses that write and the
 * adoption is dropped silently. The Session is part of the identity, and the route comparison keeps a replay idempotent.
 */
export function adoptionRequestId(memberId: AgentTeamMemberId, sessionId: SessionId, seq: number): AgentTeamRequestId {
  return `${memberId}:${sessionId}:request-${seq}` as AgentTeamRequestId
}

export interface AgentTeamCommitted {
  readonly receipt: AgentTeamOperationReceipt
}

/**
 * A DM was durably recorded but its session injection could not run (no live
 * handle, or the wake itself failed). The recorded DM stays durable; the
 * sender should not blindly retry — the recipient recovers it through its DM
 * history once its session is live again.
 */
export class AgentTeamDmDeliveryError extends Error {
  constructor(readonly recipientMemberId: AgentTeamMemberId, readonly recipientHandle: string, message: string) {
    super(message)
    this.name = 'AgentTeamDmDeliveryError'
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    agentTeam: AgentTeam
  }

  interface Events {
    'agent-team/committed'(event: AgentTeamCommitted): void
  }
}

interface MemberActivationOptions {
  readonly knownWorkspacePath?: string
  readonly knownSessions?: ReadonlySet<SessionId>
  readonly forkedFrom?: SessionId
  readonly deferNotify?: boolean
  readonly signal?: AbortSignal
  readonly skipColdRecycle?: boolean
}

const ACTIVATION_SUCCESS_FAILURE_SLOTS = ['activation', 'compaction', 'preTurnCancellation', 'capabilityApply', 'modelApply'] as const

export default class AgentTeam extends TypertRemoteService {
  static Config = TEAM_HOST_ROW_SETTINGS_SCHEMA
  static inject = [
    'storageDomain',
    'tokenMeter',
    'workspaceRegistry',
    'agents',
    'agentDefaultModel',
    'agentPresets',
    'tools',
    'sessionPersistence',
    'sessionData',
    'sessions',
    'sessionProjections',
  ]

  // Boot/storage handles are process-local, not durable authority; shutdown fences work before closing their stores.
  private backend?: SqliteStorageBackend
  private domain?: Domain<typeof agentTeamDomainSpec>
  private ledger?: AgentTeamLedger
  private managerRuntime?: ManagerSessionRuntime
  private attachmentGcTimer?: ReturnType<typeof setInterval> | undefined
  private readonly humanUpdateCheck = createHumanUpdateChecker({ currentVersion: HUMAN_PROFILE_VERSION })
  private readonly humanProfileHostFence = randomUUID()
  private readonly managerExtraToolPreviews = new ManagerExtraToolPreviewStore()
  private readonly shutdown = (() => {
    let resolve!: () => void
    const promise = new Promise<void>(finish => { resolve = finish })
    return Object.freeze({ promise, resolve })
  })()
  private readonly shutdownController = new AbortController()
  private accepting = true
  private legacyAdoptionStarted = false
  private presenceEpoch = 0
  private readonly changeWaiters = new Set<ChangeWaiter>()
  private workerExposure: boolean

  // Subscription runtime handles and caches are process-local, not durable; private tables retain the restart obligations.
  private subscriptionDomain?: Domain<typeof subscriptionDomainSpec>
  private subscriptionTable?: KvTable<AgentTeamSubscriptionRef, SubscriptionCheckpoint>
  private subscriptionRunsTable?: KvTable<string, SubscriptionRunRecord>
  private subscriptionDeliveriesTable?: KvTable<string, SubscriptionDeliveryRecord>
  private subscriptionReplaysTable?: KvTable<string, SubscriptionReplayRecord>
  private subscriptionAdmissionsTable?: KvTable<string, SubscriptionAdmissionRecord>
  private admissionPumpTimer?: ReturnType<typeof setInterval> | undefined
  private admissionPumpTail?: Promise<void> | undefined
  private subscriptionScheduler?: SubscriptionScheduler
  private readonly subscriptionCheckpoints = new Map<AgentTeamSubscriptionRef, SubscriptionCheckpoint>()
  private readonly subscriptionWriteTails = new Map<AgentTeamSubscriptionRef, Promise<void>>()
  private subscriptionShellProbe: Promise<ShellFamilyProbe> | undefined

  // Member Session bindings and diagnostics are process-local, not durable; the ledger owns which generations should exist.
  private readonly handles = new Map<AgentTeamMemberId, AgentHandle>()
  private readonly sessionOwnershipBlocked = new Set<AgentTeamMemberId>()
  private contextProjection: ProjectionHandle<TeamContextProjectionState> | undefined
  private readonly runningAgents = new Set<SessionId>()
  private readonly mcpDiscovery = new McpDiscoveryController(this.ctx)
  private readonly memberMcpLoader = new MemberMcpLoaderController(this.ctx)
  private readonly memberRuntime = new MemberRuntime({
    ctx: this.ctx,
    liveMemberContext: memberId => this.liveContextFor(memberId),
    runningAgents: this.runningAgents,
    shouldDeclareTool: (memberId, definition) => this.memberMcpLoader.shouldDeclareTool(memberId, definition),
    syncMemberTurn: (memberId, agentCtx, resolved) => this.syncMemberMcpTurn(memberId, agentCtx, resolved),
    onMemberReleased: memberId => this.memberMcpLoader.clearMemberActive(memberId),
    onMemberForgotten: memberId => this.memberMcpLoader.forgetMember(memberId),
    isMemberEnabled: memberId => this.ledger?.getMember(memberId)?.state === 'enabled',
  })
  private readonly sessionReader = new StoredSessionReader(this.ctx)
  private readonly memberFailures = new Map<AgentTeamMemberId, {
    activation?: AgentTeamMemberDiagnostic
    runtime?: string
    /** Summaries stay paused while the provider keeps refusing the oversized request: compaction on that route is unreachable. */
    compaction?: AgentTeamMemberDiagnostic
    /** A Team wake was discarded before the Agent opened its turn boundary. */
    preTurnCancellation?: AgentTeamMemberDiagnostic
    /** The post-commit configuration apply failed; the stored row is ahead of the live surface. */
    capabilityApply?: AgentTeamMemberDiagnostic
    modelApply?: AgentTeamMemberDiagnostic
  }>()
  private readonly workerRegistry = new WorkerRegistry(this.ctx, {
    config: () => this.config.worker.get(),
    projectExists: projectRef => this.requireLedger().hasProject(projectRef),
    projectActive: projectRef => {
      const project = this.requireLedger().getProject(projectRef)
      return project !== undefined && project.state !== 'archived'
    },
    projectWorkspace: projectRef => this.requireLedger().getProject(projectRef)?.workspaceId,
    memberEnabled: memberId => this.requireLedger().getMember(memberId)?.state === 'enabled',
    projectOwners: projectRef => this.requireLedger().projectOwnerIds(projectRef),
    recordStarted: async write => {
      const result = await this.requireLedger().recordWorkerStarted(write)
      if (result.committed) this.emitCommitted(result.value.receipt)
      return result.value.execution
    },
    // A bound run's ending is the fact that wakes its initiator, so the commit
    // that made it durable is what publishes it.
    recordSettled: async write => {
      const result = await this.requireLedger().recordWorkerSettled(write)
      if (result.committed) this.emitCommitted(result.value.receipt)
    },
    recordSteerAdmitted: async write => (await this.requireLedger().recordWorkerSteerAdmitted(write)).value,
    recordSteerRecorded: async write => { await this.requireLedger().recordWorkerSteerRecorded(write) },
    steerRequest: requestId => this.requireLedger().workerSteerRequest(requestId),
    steerOutcome: requestId => this.requireLedger().workerSteerOutcome(requestId),
    steerAdmissionsForText: query => this.requireLedger().workerSteerAdmissionsForText(query),
    workerStartedByRequest: requestId => this.requireLedger().workerStartedByRequest(requestId),
    workerResumeAnchors: workerRef => this.requireLedger().workerResumeAnchors(workerRef),
    warn: message => { this.ctx.logger.warn(`agent-team: ${message}`) },
  })
  private readonly retiringAgents = new WeakSet<Agent>()

  // Wake/notice delivery state is process-local, not durable; failed or interrupted delivery rederives from unread ledger facts.
  private readonly pendingTeamWakes = new Map<string, { readonly memberId: AgentTeamMemberId; readonly sessionId: SessionId }>()
  private readonly acceptanceBoundaries = new WeakSet<Agent>()
  private readonly expectedInboxDiscards = new Set<string>()
  private readonly inboxNoticeDeliveries = new Map<AgentTeamMemberId, InboxNoticeDelivery>()
  private readonly memberReminderWakes = new Map<string, { readonly memberId: AgentTeamMemberId; readonly reminders: readonly InboxMemberReminder[] }>()
  private readonly memberReminderConsumeFailures = new Map<AgentTeamMemberId, number>()
  private memberReminderTimer?: ReturnType<typeof setTimeout> | undefined
  private readonly memberIdle = new MemberIdleTracker()
  private reminderEvaluationTail: Promise<void> = Promise.resolve()
  private taskReminderEvaluationRequested = false
  private taskReminderEvaluationActive = false
  private memberReminderEvaluationRequested = false
  private memberReminderEvaluationActive = false
  private readonly recovery = new RecoveryCoordinator({
    wake: memberId => { this.injectRecovery(memberId) },
    report: fact => { this.reportRecovery(fact) },
  })
  private readonly contextManagement = new TeamContextManagement({
    memberForAgent: agent => this.memberForAgent(agent),
    projectionForMember: (memberId, sessionId) => {
      const handle = this.handles.get(memberId)
      if (handle === undefined || handle.agent.session.id !== sessionId) return undefined
      return this.contextProjection?.stateOf(handle.agent.session)
    },
    executeTransition: (memberId, plan) => this.executeMemberTransition(memberId, plan),
    messages: {
      continuation: checkpointRef => createCheckpointContinuationMessage(checkpointRef),
    },
    log: message => { this.ctx.logger.warn(`agent-team: ${message}`) },
  })

  // Lifecycle serialization is process-local, not durable; unrelated Members must not wait behind another Member’s turn.
  private readonly memberLifecycleTails = new Map<AgentTeamMemberId, Promise<void>>()
  private readonly enteredMemberChains = new AsyncLocalStorage<ReadonlySet<AgentTeamMemberId>>()
  private readonly enteredAdditionChains = new AsyncLocalStorage<ReadonlySet<AgentTeamRequestId>>()
  private readonly additionLifecycleTails = new Map<AgentTeamRequestId, Promise<void>>()
  private readonly notificationEffectTails = new Map<AgentTeamMemberId, Promise<void>>()

  constructor(ctx: Context, public config: Config) {
    super(ctx, 'agentTeam')
    this.ctx.inject(['settings'], settingsCtx => {
      settingsCtx.effect(() => settingsCtx.settings.configure({ auto: false }, this.ctx.fiber))
      this.migrateLegacyHostRow()
    })
    this.workerExposure = this.config.worker.get().enabled
    this.ctx.on('loader/volatile-update', () => {
      this.syncHumanHandle()
      this.syncWorkerExposure()
    })
  }

  private openTeamStorage(): DomainFacility {
    if (this.ctx.fiber.entry === undefined) return this.ctx.storageDomain
    // Bundle toggling must not replace the Host's global DomainFacility.
    const storageCtx = this.ctx.isolate('storage')
    const storage = new Storage(storageCtx)
    this.backend = new SqliteStorageBackend({ path: dshHomePath('storages', 'agent_team.sqlite'), journalMode: 'wal' })
    storage.backend.register('sqlite', this.backend)
    const facility = new DomainFacility(storageCtx, { backend: 'sqlite', routes: {} })
    storage.mount('domain', facility)
    return facility
  }

  private printableSender(memberId: AgentTeamMemberId): string {
    return memberId === AGENT_TEAM_HUMAN_MEMBER_ID
      ? 'human'
      : this.requireLedger().getMember(memberId)?.handle ?? memberId
  }

  /** What every reply in this window answers, resolved in one pass: a read is a bounded batch and the resolution is a pure ledger lookup. */
  private replyContextsFor(facts: readonly AgentTeamThreadFact[], workspaceId: WorkspaceId): ReadonlyMap<AgentTeamMessageRef, AgentTeamMessageReplyContext> {
    const contexts = new Map<AgentTeamMessageRef, AgentTeamMessageReplyContext>()
    const refs = facts.flatMap(fact => fact.kind === 'message' && fact.message.replyToMessageRef !== undefined
      ? [fact.message.replyToMessageRef]
      : [])
    if (refs.length === 0) return contexts
    for (const parent of this.requireLedger().resolveMessageRefs(workspaceId, refs)) {
      contexts.set(parent.messageRef, Object.freeze({ sender: this.printableSender(parent.sender), excerpt: parent.excerpt }))
    }
    return contexts
  }

  /**
   * The same fact with its reply target attached, as a new object: writing a read-time projection into a durable read's payload
   * would freeze-throw or leave a stored record carrying a field its schema does not know.
   */
  private withReplyTo(fact: AgentTeamThreadFact, contexts: ReadonlyMap<AgentTeamMessageRef, AgentTeamMessageReplyContext>): AgentTeamThreadFact {
    if (fact.kind !== 'message') return fact
    const ref = fact.message.replyToMessageRef
    const replyTo = ref === undefined ? undefined : contexts.get(ref)
    return replyTo === undefined ? fact : Object.freeze({ ...fact, replyTo })
  }

  /**
   * The `Replies to:` line for one notice, or nothing when it answers nothing.
   * An unresolvable target (e.g. an archived Project) falls back to the bare ref.
   */
  private repliesToLine(message: AgentTeamMessage, workspaceId: WorkspaceId): string | undefined {
    const ref = message.replyToMessageRef
    if (ref === undefined) return undefined
    const parent = this.requireLedger().resolveMessageRefs(workspaceId, [ref])[0]
    return parent === undefined
      ? `Replies to: ${ref}`
      : `Replies to: @${this.printableSender(parent.sender)} — "${parent.excerpt}" [${ref}]`
  }

  /** The live agent context of one Member, resolved at call time; throws when the Member has no live handle. */
  private liveContextFor(memberId: AgentTeamMemberId): Context {
    const handle = this.handles.get(memberId)
    if (handle === undefined) throw new Error(`Agent Member '${this.memberLabel(memberId)}' has no live session for a tool-policy update`)
    return handle.agent.ctx
  }

  private wakeRecycleConfig(): WakeRecycleConfig {
    return this.config.wakeRecycle.get()
  }

  private memberCompactionConfig(): MemberCompactionConfig {
    return this.config.memberCompaction.get()
  }

  private wakePlan(events: readonly SessionEvent[] | undefined, eventCount = events?.length ?? 0, contextTokens: number | null = null): WakeRecyclePlan {
    if (events === undefined || events.length === 0) return { action: 'resume', reason: 'no_prior_generation' }
    return decideWakeRecycle({
      config: this.wakeRecycleConfig(),
      facts: { hasPriorGeneration: true, lastActivityAtMs: lastActivityTime(events), contextTokens, eventCount },
      nowMs: Date.now(),
    })
  }

  private async planStoredWake(sessionId: SessionId): Promise<WakeRecyclePlan> {
    const keep = { action: 'resume', reason: 'facts_unavailable' } as const
    try {
      const data = await this.ctx.sessionData.open(sessionId, { mode: 'read' })
      // Read-only repair closes interrupted turns in memory. Only a real resume
      // can put an unopened step's claim back on the visible queue.
      if (data.persistedEventCount !== data.seq) return keep
      const events = await data.readEvents()
      const eventCount = data.seq - data.inheritedEventCount
      const plan = this.wakePlan(events, eventCount)
      if (plan.action === 'resume') return plan
      const end = events.findLast(event => event.type === 'turn/end')
      if (end?.data.reason.kind === 'interrupted' && end.seq >= data.inheritedEventCount) return keep

      // The wire view erases source types but preserves the logged messages losslessly.
      const projection = this.ctx.sessionProjections.getProjections(data, ['inbox'])
      const queues = projection.values.inbox as unknown as InboxState | undefined
      if (queues === undefined || projection.meta.inbox?.error !== false) return keep
      if ([...queues['next-turn'], ...queues['next-step']].some(message => this.isOrdinaryInput(message))) return keep
      if (plan.action === 'recycle') return plan

      // The meter needs a Session. Its restore marker must stay on a detached copy.
      const log = checkSessionLog(sessionId, data.header, events, data.inheritedEventCount, 'snapshot')
      const session = Session.fromData(new ArraySessionData(log, this.ctx.sessionData), {
        mode: 'restore', projections: this.ctx.sessions.messageProjections,
      })
      return this.wakePlan(events, eventCount, this.ctx.tokenMeter.measure(session).totalTokens)
    } catch (error) {
      this.ctx.logger.warn(`agent-team: could not inspect Session '${sessionId}' for the wake swap: ${failureDetail(error)}; the generation is kept`)
      return keep
    }
  }

  private measureLiveContext(agent: Agent): number | null {
    try {
      return this.ctx.tokenMeter.measure(agent.session).totalTokens
    } catch (error) {
      this.ctx.logger.warn(`agent-team: could not price Session '${agent.id}' for the wake swap: ${failureDetail(error)}; the generation is kept`)
      return null
    }
  }

  /**
   * Record the configured route on a resumed Agent. A route the ledger names without an effort keeps the effort its own log recorded for that same route, so a Session-level model edit that never entered the ledger survives the next activation.
   */
  private applyConfiguredRoute(agent: Agent, selection: AgentTeamModelSelection): void {
    const previous = agent.model.current()
    const inherited = previous !== undefined && previous.provider === selection.provider && previous.model === selection.model
      ? previous.reasoningEffort
      : undefined
    const effort = selection.reasoningEffort ?? inherited
    agent.model.select({ provider: selection.provider, model: selection.model, ...effort === undefined ? {} : { reasoningEffort: effort } })
  }

  /**
   * Carry the route a Member's Session actually sent into the ledger.
   *
   * The composer writes its choice into the Session log; this is the only bridge from there into the Team ledger, and it runs on
   * `request/header` — after compaction and the model-switch guard have passed — rather than on the selection event, because a
   * switch the Host refuses (a window that cannot hold the context) keeps the old route and must never become the durable one.
   * A request whose route already equals what the Member would run next is a no-op, so the route Team writes back on activation
   * cannot feed itself through the ledger. Only the route is recorded: the reasoning effort stays a Session-log fact that
   * activation re-reads for that route, so adoption can neither drop an inherited tier nor pin it permanently.
   */
  private adoptMemberRouteFromRequest(memberId: AgentTeamMemberId, agent: Agent, sessionId: SessionId, event: Extract<SessionEvent, { type: 'request/header' }>): void {
    if (this.retiringAgents.has(agent)) return
    let ledger: AgentTeamLedger
    try {
      ledger = this.requireLedger()
    } catch {
      return
    }
    const member = ledger.getMember(memberId)
    if (member === undefined || member.state !== 'enabled') return
    const config = event.data.header.config
    // The header's route was fixed at step preparation, so a pick made since then (settings page or composer) is newer than
    // this request: adopting it here would write the replaced route back over the Human's choice.
    const live = agent.model.current()
    if (live === undefined || live.provider !== config.provider || live.model !== config.model) return
    const running = member.model ?? this.ctx.agentDefaultModel.currentSelection()
    if (running.provider === config.provider && running.model === config.model) return
    // A request that sent on a different route is the switch made real: the
    // old route's paused-summary escalation no longer names this generation.
    if (this.clearUnreachableCompaction(memberId)) {
      this.ctx.logger.info(`agent-team: ${this.memberScope(memberId)} left its paused-summary route; the unreachable-compaction diagnostic is retired`)
    }
    // The route alone: the effort belongs to the Session log, where activation re-reads it for the same route. Writing it
    // here would turn an inherited tier into a permanent one that later edits cannot lower.
    const model: AgentTeamModelSelection = Object.freeze({ provider: config.provider, model: config.model })
    const requestId = adoptionRequestId(member.memberId, sessionId, event.seq)
    // The write joins the Member's lifecycle chain, and it states only the route: the ledger keeps the handle and
    // description exactly as they stand when the serialized section runs, never the snapshot this event was prepared
    // against, so an adoption cannot write back a rename that landed while it was queued.
    void this.enqueueLifecycle(memberId, async () => {
      const current = this.requireLedger().getMember(memberId)
      if (current === undefined || current.state !== 'enabled') return
      const runningNow = current.model ?? this.ctx.agentDefaultModel.currentSelection()
      if (runningNow.provider === config.provider && runningNow.model === config.model) return
      const result = await this.requireLedger().updateMember({
        requestId, memberId, model, actor: agentTeamHumanActor(),
      })
      if (result.committed) this.emitCommitted(result.value.receipt)
    }).catch((error: unknown) => {
      this.ctx.logger.warn(`agent-team: could not adopt the request route for member '${this.memberLabel(memberId)}' requestId '${requestId}': ${failureDetail(error)}`)
    })
  }

  /** One readable reason line for either recycle decision shape. */
  private wakeRecycleLogText(plan: Extract<WakeRecyclePlan, { action: 'recycle' }>): string {
    return plan.reason === 'oversized_log'
      ? `its oversized generation: ${plan.eventCount} own events over the ${plan.thresholds.maxEvents} ceiling (idle ${plan.idleMs}ms)`
      : `its cold generation: idle ${plan.idleMs}ms over ${plan.thresholds.idleMs}ms, context ${plan.contextTokens} over ${plan.thresholds.minContextTokens}`
  }

  private async recycleColdGeneration(member: AgentTeamAgentMember, agent: Agent): Promise<Error | undefined> {
    const queued = this.queuedInputOf(agent)
    if (queued.length > 0) {
      this.ctx.logger.info(`agent-team: ${this.memberScope(member.memberId, agent.id)} keeps its generation: ${queued.length} queued message(s) are still waiting for a turn`)
      return undefined
    }
    const events = agent.session.ownEvents()
    const initial = this.wakePlan(events)
    const plan = initial.action === 'measure-context'
      ? this.wakePlan(events, events.length, this.measureLiveContext(agent))
      : initial
    if (plan.action !== 'recycle') return undefined
    this.ctx.logger.info(`agent-team: waking ${this.memberScope(member.memberId, agent.id)} swaps ${this.wakeRecycleLogText(plan)}`)
    await this.contextManagement.requestRecycle(member.memberId, { ...member, sessionId: agent.session.id })
    if (this.handles.has(member.memberId)) return undefined
    return new Error('the generation swap did not finish; the recorded Session transition is finished by the next wake or by Member recovery')
  }

  private async wakeGateFor(agent: Agent): Promise<Error | undefined> {
    const member = this.memberForAgent(agent)
    if (member === undefined || agent.status !== 'idle') return undefined
    if (this.contextManagement.isTransitioning(member.memberId)) {
      await this.contextManagement.whenSettled(member.memberId)
      return this.handles.has(member.memberId) ? undefined : new Error('the Member is changing generation and the swap has not finished; the message stays durable in its Inbox')
    }
    return this.recycleColdGeneration(member, agent)
  }
  /** Current human display name; the single source for team_view and @ matching. */
  humanHandle(): string {
    const name = normalizeHumanName(this.config.name.get())
    return name === '' ? HUMAN_PROFILE_DEFAULT_NAME : name
  }

  /** Current human profile reference from this Host row's Config. `avatarRef` is present only when configured, never explicit `undefined` (exactOptionalPropertyTypes). */
  humanProfile(): { readonly name: string; readonly avatarRef?: string } {
    const avatarRef = this.config.avatarRef.get()
    return Object.freeze({ name: this.humanHandle(), ...(typeof avatarRef === 'string' ? { avatarRef } : {}) })
  }

  /** The Host row's Worker switch, read at each use so a live edit is never cached into a stale decision. */
  private workerEnabled(): boolean {
    return this.config.worker.get().enabled
  }

  /** The legacy #82 profile-wide exact extra tool-name grants, read at a turn start before tool resolution. */
  private extraToolGrants(): readonly string[] {
    return sanitizeExtraToolGrants(this.config[EXTRA_TOOL_GRANTS_FIELD].get())
  }

  /** Current profile name from DSH's profileContext, or `undefined` when scope cannot be confirmed. */
  private currentProfileName(): string | undefined {
    const raw = this.ctx.get('profileContext')?.name
    if (typeof raw !== 'string') return undefined
    const trimmed = raw.trim()
    return trimmed === '' ? undefined : trimmed
  }

  /** The profile's #163 scoped extra tool grant pool. */
  private extraToolGrantPool(): ExtraToolGrantPoolConfig {
    const raw = this.config[EXTRA_TOOL_GRANT_POOL_FIELD]?.get?.()
    if (raw === undefined) return DEFAULT_EXTRA_TOOL_GRANT_POOL
    return sanitizeExtraToolGrantPool(raw)
  }

  private personalGrantIds(
    member: AgentTeamAgentMember,
    profileName: string | undefined,
    configId: string,
    assignable: ReadonlySet<string> | ReadonlyMap<string, string>,
  ): readonly string[] {
    const scope = member.extraToolGrants?.find(entry => entry.profileName === profileName && entry.configId === configId)
    return Object.freeze(scope?.grantIds.filter(id => assignable.has(id)) ?? [])
  }

  private memberServiceSubscriptions(
    member: AgentTeamAgentMember,
    profileName: string | undefined,
    configId: string,
  ): readonly AgentTeamMemberServiceSubscription[] {
    const scope = member.extraToolGrants?.find(entry => entry.profileName === profileName && entry.configId === configId)
    return Object.freeze([...(scope?.serviceSubscriptions ?? [])])
  }

  /**
   * Resolve one Member's subscription-matched and pending-reapproval grant IDs
   * in the current profile scope using the single Host authority rule.
   */
  private resolveMemberSubscriptionGrants(
    member: AgentTeamAgentMember,
    pool: ExtraToolGrantPoolConfig,
    profileName: string | undefined,
    directGrantIds: readonly string[],
  ): {
    readonly serviceSubscriptions: readonly AgentTeamMemberServiceSubscription[]
    readonly subscribedGrantIds: readonly string[]
    readonly pendingReapprovalGrantIds: readonly string[]
  } {
    if (profileName === undefined || pool.configId === '') {
      return Object.freeze({
        serviceSubscriptions: Object.freeze([]),
        subscribedGrantIds: Object.freeze([]),
        pendingReapprovalGrantIds: Object.freeze([]),
      })
    }
    const subscriptions = this.memberServiceSubscriptions(member, profileName, pool.configId)
    if (subscriptions.length === 0) {
      return Object.freeze({
        serviceSubscriptions: Object.freeze([]),
        subscribedGrantIds: Object.freeze([]),
        pendingReapprovalGrantIds: Object.freeze([]),
      })
    }
    const directSet = new Set(directGrantIds)
    const matched = new Set<string>()
    const pending = new Set<string>()
    for (const sub of subscriptions) {
      for (const entry of pool.grants) {
        const status = subscriptionGrantMatchStatus(pool, entry, sub)
        if (status === 'matched') {
          matched.add(entry.grantId)
        } else if (status === 'pending-reconfirmation' && !directSet.has(entry.grantId)) {
          pending.add(entry.grantId)
        }
      }
    }
    for (const id of matched) pending.delete(id)
    return Object.freeze({
      serviceSubscriptions: subscriptions,
      subscribedGrantIds: Object.freeze([...matched].sort()),
      pendingReapprovalGrantIds: Object.freeze([...pending].sort()),
    })
  }

  /** Read-only snapshot of one Member's currently active MCP definitions and budget usage. */
  memberMcpActiveSnapshot(memberId: AgentTeamMemberId): MemberMcpActiveSnapshot {
    return this.memberMcpLoader.activeSnapshot(memberId)
  }

  // A step refresh may observe new registrations, but must keep the attribution
  // that was approved at the turn boundary even if Settings changed meanwhile.
  private readonly turnMcpPools = new WeakMap<Context, ExtraToolGrantPoolConfig>()

  private syncMemberMcpTurn(
    memberId: AgentTeamMemberId,
    agentCtx: Context,
    resolved: { readonly legacyNames: readonly string[]; readonly scopedNames: readonly string[]; readonly refresh: boolean },
  ): readonly string[] {
    const allGrantedNames = new Set<string>([...resolved.legacyNames, ...resolved.scopedNames])
    let pool: ExtraToolGrantPoolConfig | undefined
    if (resolved.refresh) {
      pool = this.turnMcpPools.get(agentCtx)
      if (pool === undefined) throw new Error('MCP grant snapshot missing for this Team Member turn')
    } else if (allGrantedNames.size === 0) {
      // A no-grants baseline fallback must still succeed even if the stored pool is corrupt.
      try {
        pool = this.extraToolGrantPool()
      } catch {
        this.memberMcpLoader.clearMemberActive(memberId)
        this.turnMcpPools.set(agentCtx, DEFAULT_EXTRA_TOOL_GRANT_POOL)
        return Object.freeze([])
      }
      this.turnMcpPools.set(agentCtx, pool)
    } else {
      pool = this.extraToolGrantPool()
      this.turnMcpPools.set(agentCtx, pool)
    }
    const assigned: AssignedMcpTool[] = []
    for (const entry of pool.grants) {
      if (!allGrantedNames.has(entry.name)) continue
      const attribution = resolveVerifiedGrantAttribution(pool, entry)
      if (attribution === undefined || attribution.serviceRetired) continue
      assigned.push({
        grantId: entry.grantId,
        serviceId: attribution.serviceId,
        serverName: attribution.serverName,
        rawName: attribution.rawName,
        publicName: attribution.publicName,
      })
    }
    return this.memberMcpLoader.syncMemberTurn(memberId, agentCtx, {
      assigned,
      knownServers: this.mcpDiscovery.knownServerNames(pool),
      allGrantedNames,
      refresh: resolved.refresh,
    })
  }

  /**
   * Single Host authority resolving one Member's effective extra tool grants
   * (legacy #82 shared + pool shared + active per-member grants in this profile).
   * Reusable by runtime policy, Manager queries, and MCP declaration gating.
   */
  resolveMemberExtraToolGrants(member: AgentTeamAgentMember): MemberExtraToolGrantsInput {
    if (member.state !== 'enabled') {
      return Object.freeze({ legacyShared: Object.freeze([]), scoped: Object.freeze([]) })
    }
    const legacyShared = this.extraToolGrants()
    const pool = this.extraToolGrantPool()
    const profileName = this.currentProfileName()
    const baseline = this.memberRuntime.toolPolicy.baselineToolNames()
    // An explicit service binding must never fall back to name-only access
    // when the service retires or its recorded identity fails verification.
    const activeGrants = pool.grants.filter(entry => this.activeExtraToolGrant(pool, entry))
    const poolShared = activeGrants.filter(entry => entry.scope === 'shared').map(entry => entry.name)
    const activeMemberGrantsById = new Map(
      activeGrants.filter(entry => entry.scope === 'member').map(entry => [entry.grantId, entry.name]),
    )
    const personalIds = this.personalGrantIds(member, profileName, pool.configId, activeMemberGrantsById)
    const { subscribedGrantIds } = this.resolveMemberSubscriptionGrants(member, pool, profileName, personalIds)
    const personalNames = [...personalIds, ...subscribedGrantIds]
      .map(grantId => activeMemberGrantsById.get(grantId))
      .filter((name): name is string => name !== undefined)
    const scoped = Object.freeze(
      [...new Set([...poolShared, ...personalNames])]
        .filter(name => isScopedExtraToolGrantCandidate(name, baseline))
        .sort(),
    )
    return Object.freeze({ legacyShared, scoped })
  }

  // Profile writes await settings I/O, while assignments commit to the ledger.
  // Keep both previews stable until publication, including the two-phase conversion.
  private extraToolWriteTail: Promise<void> = Promise.resolve()

  private serializeExtraToolWrite<T>(write: () => Promise<T>): Promise<T> {
    const result = this.extraToolWriteTail.then(write)
    this.extraToolWriteTail = result.then(() => undefined, () => undefined)
    return result
  }

  /** Recheck the exact preview and active grant IDs inside the serialized ledger commit, including Web edits. */
  private authorizeExtraToolWrite(
    authorize: (() => void) | undefined,
    replay: boolean,
    fence: string | undefined,
    changesSubscriptions: boolean,
    grantIds?: readonly string[],
  ): (() => void) | undefined {
    if (replay) return authorize
    if (fence === undefined && changesSubscriptions) {
      throw new Error('Refresh the extra tools preview before changing service subscriptions')
    }
    const recheckGrants = grantIds !== undefined && grantIds.length > 0
    if (fence === undefined && !recheckGrants) return authorize
    return () => {
      authorize?.()
      if (fence !== undefined) {
        const current = this.extraToolGrantsForClient({}).settingsFence
        if (current === undefined) throw new Error('extraTools write requires readable Host settings state; settings fence is unavailable')
        if (current !== fence) throw new RemoteError('gateway/bad-request', 'extraTools preview is stale because grants or Member assignments changed. Reopen the editor or refresh team_overview and confirm again.', {})
      }
      if (recheckGrants) {
        this.resolveGrantWrite(grantIds, false)
      }
    }
  }

  /** Validate verified MCP service subscriptions for a Member write or replay. */
  private resolveServiceSubscriptionWrite(
    subscriptions: readonly AgentTeamMemberServiceSubscription[],
    isReplay: boolean,
    priorSubscriptions: readonly AgentTeamMemberServiceSubscription[] = [],
  ): {
    readonly scope?: { readonly profileName: string; readonly configId: string } | undefined
    readonly serviceSubscriptions: readonly AgentTeamMemberServiceSubscription[]
  } {
    const profileName = this.currentProfileName()
    if (profileName === undefined) {
      throw new Error('per-member extra tool service subscriptions require a confirmed profile context')
    }
    const byId = new Map<string, AgentTeamMemberServiceSubscription>()
    for (const sub of subscriptions) {
      if (typeof sub.serviceId !== 'string' || sub.serviceId.length === 0) {
        throw new Error('extraToolServiceSubscriptions serviceId must be a non-empty string')
      }
      if (typeof sub.confirmedRevision !== 'number' || !Number.isSafeInteger(sub.confirmedRevision) || sub.confirmedRevision < 1) {
        throw new Error('extraToolServiceSubscriptions confirmedRevision must be a positive integer')
      }
      if (byId.has(sub.serviceId)) {
        throw new Error(`duplicate extraToolServiceSubscriptions entry for service '${sub.serviceId}'`)
      }
      byId.set(sub.serviceId, Object.freeze({ serviceId: sub.serviceId, confirmedRevision: sub.confirmedRevision }))
    }
    const normalized = Object.freeze([...byId.values()].sort((left, right) => (left.serviceId < right.serviceId ? -1 : left.serviceId > right.serviceId ? 1 : 0)))
    const pool = this.extraToolGrantPool()
    if (normalized.length === 0) {
      return pool.configId === ''
        ? { serviceSubscriptions: Object.freeze([]) }
        : { scope: { profileName, configId: pool.configId }, serviceSubscriptions: Object.freeze([]) }
    }
    if (pool.configId === '') {
      throw new Error('this profile has no initialized extra tool grant pool')
    }
    if (isReplay) return { scope: { profileName, configId: pool.configId }, serviceSubscriptions: normalized }
    const priorById = new Map(priorSubscriptions.map(sub => [sub.serviceId, sub.confirmedRevision]))
    for (const sub of normalized) {
      // Keeping an unchanged existing subscription (even if its service was later retired) is allowed.
      if (priorById.get(sub.serviceId) === sub.confirmedRevision) continue
      const service = pool.services?.find(record => record.serviceId === sub.serviceId)
      if (service === undefined) {
        throw new Error(`MCP service '${sub.serviceId}' is unknown in this profile`)
      }
      if (service.retiredRevision !== undefined) {
        throw new Error(`MCP service '${sub.serviceId}' (${service.serverName}) is retired and cannot be subscribed to`)
      }
      if (sub.confirmedRevision !== pool.nextRevision) {
        throw new Error(`stale subscription revision ${sub.confirmedRevision}, current pool revision is ${pool.nextRevision}`)
      }
    }
    return {
      scope: { profileName, configId: pool.configId },
      serviceSubscriptions: normalized,
    }
  }

  private activeExtraToolGrant(pool: ExtraToolGrantPoolConfig, entry: ExtraToolGrantEntry): boolean {
    return (entry.serviceId === undefined && entry.rawName === undefined)
      || resolveVerifiedGrantAttribution(pool, entry)?.serviceRetired === false
  }

  /** Replays must compare the original IDs even after revocation. Only a fresh write needs active approvals. */
  private resolveGrantWrite(grantIds: readonly string[], isReplay: boolean): {
    readonly scope?: { readonly profileName: string; readonly configId: string } | undefined
    readonly grantIds: readonly string[]
  } {
    const profileName = this.currentProfileName()
    if (profileName === undefined) {
      throw new Error('per-member extra tool grants require a confirmed profile context')
    }
    const normalized = [...new Set(grantIds)].sort()
    for (const grantId of normalized) {
      if (typeof grantId !== 'string' || grantId.length === 0) {
        throw new Error('extraToolGrantIds entries must be non-empty strings')
      }
    }
    const pool = this.extraToolGrantPool()
    if (normalized.length === 0) {
      return pool.configId === ''
        ? { grantIds: Object.freeze([]) }
        : { scope: { profileName, configId: pool.configId }, grantIds: Object.freeze([]) }
    }
    if (pool.configId === '') {
      throw new Error('this profile has no initialized extra tool grant pool')
    }
    if (isReplay) return { scope: { profileName, configId: pool.configId }, grantIds: normalized }
    const baseline = this.memberRuntime.toolPolicy.baselineToolNames()
    const assignable = new Map(pool.grants.filter(entry => entry.scope === 'member' && this.activeExtraToolGrant(pool, entry)).map(entry => [entry.grantId, entry]))
    for (const grantId of normalized) {
      const entry = assignable.get(grantId)
      if (entry === undefined) {
        throw new Error(`extra tool grant '${grantId}' is not an active assignable grant in this profile`)
      }
      if (!isScopedExtraToolGrantCandidate(entry.name, baseline)) {
        throw new Error(`extra tool '${entry.name}' cannot be assigned as a per-member grant`)
      }
    }
    return {
      scope: { profileName, configId: pool.configId },
      grantIds: Object.freeze(normalized),
    }
  }

  /** Refresh idle live Members after a profile grant pool or legacy shared change without interrupting running turns. */
  private refreshLiveMemberExtraToolPolicies(): void {
    const ledger = this.ledger
    if (ledger === undefined) return
    const workerEnabled = this.workerEnabled()
    for (const [memberId, handle] of this.handles) {
      if (this.runningAgents.has(handle.agent.id)) continue
      const member = ledger.getMember(memberId)
      if (member === undefined || member.state !== 'enabled') continue
      try {
        const extraGrants = this.resolveMemberExtraToolGrants(member)
        this.memberRuntime.toolPolicy.reapplyMemberToolPolicy(member, workerEnabled, extraGrants)
        this.memberRuntime.toolPolicy.recordAppliedCapabilities(memberId, member.capabilities, extraGrants)
      } catch (error: unknown) {
        this.ctx.logger.warn(`agent-team: failed to refresh extra tool policy for member '${this.memberLabel(memberId)}': ${failureMessage(error)}`)
      }
    }
  }

  /**
   * Follow the Worker switch on the live surfaces. The loader event fires for any
   * volatile row update, so the switch is compared before anything is applied;
   * an unchanged value costs nothing. Members are reached at their next turn
   * boundary, and a running Worker is never touched: the switch gates new
   * delegations, not work already in flight.
   */
  private syncWorkerExposure(): void {
    const enabled = this.workerEnabled()
    if (enabled === this.workerExposure) return
    this.workerExposure = enabled
    void this.applyWorkerExposure(enabled).catch((error: unknown) => {
      this.ctx.logger.warn(`agent-team: failed to apply the Worker switch to live Member surfaces: ${error instanceof Error ? error.message : String(error)}`)
    })
  }

  /** Re-apply the Worker switch to every live Member at its own turn boundary, one failure never stopping the others. */
  private async applyWorkerExposure(enabled: boolean): Promise<void> {
    // Members wait independently: one long turn must not delay the others.
    await Promise.all([...this.handles].map(async ([memberId, handle]) => {
      const member = this.requireLedger().getMember(memberId)
      if (member === undefined) return
      try {
        let boundary = await this.memberRuntime.awaitTurnBoundary(handle)
        // A turn may start in the gap between the boundary event and this
        // continuation. Wait again so a delayed apply never replaces that
        // turn's frozen grants after its turn/start.
        while (this.accepting && this.handles.get(memberId) === handle && this.runningAgents.has(handle.agent.id)) {
          boundary = await this.memberRuntime.awaitTurnBoundary(handle)
        }
        // A suspend, removal, or restart during the wait replaced the surface this
        // apply targeted; the replacement reads the switch on its own activation.
        if (!this.accepting || this.handles.get(memberId) !== handle) return
        // A second flip while this one waited supersedes it: the newer sync owns
        // the surface, and applying this value now would undo the newer one.
        if (this.workerEnabled() !== enabled) return
        // A capability edit may have committed while this switch waited. Read
        // the accepted intent now rather than restoring a pre-wait snapshot.
        const member = this.requireLedger().getMember(memberId)
        if (member === undefined) return
        const extraGrants = this.resolveMemberExtraToolGrants(member)
        this.memberRuntime.toolPolicy.reapplyMemberToolPolicy(member, enabled, extraGrants)
        // The swap released the applied-capability record; the stored intent is
        // in force again, so the roster must not read as pending after a toggle.
        this.memberRuntime.toolPolicy.recordAppliedCapabilities(memberId, member.capabilities, extraGrants)
        if (boundary === 'waited') {
          this.ctx.logger.info(`agent-team: member '${member.handle}' session '${member.sessionId}' stage 'worker-exposure' applied the Worker switch at its next turn boundary`)
        }
      } catch (error: unknown) {
        this.ctx.logger.warn(`agent-team: failed to apply the Worker switch to member '${this.memberLabel(memberId)}': ${error instanceof Error ? error.message : String(error)}`)
      }
    }))
  }

  /** Push the current Config name into the ledger's runtime @ handle; the ledger may not be open yet, and the post-open sync covers that. */
  private syncHumanHandle(): void {
    this.ledger?.setHumanDisplayHandle(this.humanHandle())
  }

  /**
   * The judgements the Config schema cannot make about a Human name: the same non-empty floor as Member handles,
   * plus global uniqueness against live Members. Runs before the write so a colliding rename rejects instead of persisting.
   */
  private validateHumanProfile(value: { readonly name: string }): void {
    const name = assertValidHumanName(value.name)
    const ledger = this.ledger
    if (ledger === undefined) return
    const normalized = name.normalize('NFKC').trim().toLowerCase()
    for (const member of ledger.listMembers()) {
      if (member.state === 'inactive' || member.state === 'archived') continue
      if (member.handle.normalize('NFKC').trim().toLowerCase() === normalized) {
        throw new Error(`human name '${name}' collides with an existing Member handle`)
      }
    }
  }

  /**
   * One-time migration of Host row values that predate the current stored
   * shape. Two sources, in upgrade order: the pre-rename settings namespace
   * (see {@link migrateRenamedHostRowNow}), then the retired
   * `agent-team-human` settings section (see `LEGACY_HUMAN_PROFILE_SECTION`).
   * Whichever readiness edge fires second (settings service, ledger open)
   * starts the attempt; both write only fields the current namespace stores
   * nothing for, once per boot.
   */
  private migrateLegacyHostRow(): void {
    if (this.legacyAdoptionStarted) return
    if (this.ctx.get('settings') === undefined || this.ledger === undefined) return
    this.legacyAdoptionStarted = true
    void this.migrateLegacyHostRowNow().catch((error: unknown) => {
      this.ctx.logger.warn('agent-team: legacy host row migration failed: %s', String(error))
    })
  }

  private async migrateLegacyHostRowNow(): Promise<void> {
    await this.migrateRenamedHostRowNow()
    await this.adoptRetiredHumanSectionNow()
  }

  /**
   * The Host row's own USER layer in the current namespace: exactly the fields
   * the Human wrote there. The resolved config is the wrong signal — it carries
   * schema defaults, so a Human who explicitly stored a value equal to the
   * default would read as "nothing stored" and be overwritten.
   */
  private storedHostRowFields(): Readonly<Record<string, unknown>> {
    const descriptor = this.ctx.get('settings')?.describe().find(row => row.ns === HUMAN_PROFILE_SETTINGS_NAMESPACE)
    return (descriptor?.user ?? {}) as Readonly<Record<string, unknown>>
  }

  /**
   * Writes one migration decision into the current namespace and reports
   * whether anything went out. Every field of the row is volatile, so the
   * settings write is also what makes the value live; nothing else may write
   * the running config.
   *
   * The name still passes the Remote's own judgement: adopting a display name a
   * live Member handle already claims would make the Human unaddressable. That
   * drops only the name — the operational settings in the same plan are
   * independent of it.
   */
  private async writeHostRowValues(plan: HostRowWrite): Promise<boolean> {
    const settings = this.ctx.get('settings')
    if (settings === undefined) return false
    const ops: SettingsPathOp[] = []
    let name = plan.name
    if (name !== undefined) {
      try {
        this.validateHumanProfile({ name })
      } catch (error) {
        this.ctx.logger.warn('agent-team: kept the Host row display name unset: %s', String(error))
        name = undefined
      }
    }
    if (name !== undefined) ops.push({ op: 'set', path: ['name'], value: name })
    // The reference is carried only while its bytes still draw: the avatar
    // store, not the document, is the authority for whether it exists at all.
    if (plan.avatarRef === null) {
      ops.push({ op: 'set', path: ['avatarRef'], value: plan.avatarRef })
    } else if (plan.avatarRef !== undefined) {
      try {
        if (await readHumanAvatar(humanAvatarsRoot(), plan.avatarRef) !== undefined) {
          ops.push({ op: 'set', path: ['avatarRef'], value: plan.avatarRef })
        }
      } catch (error) {
        this.ctx.logger.warn(`agent-team: skipped an invalid legacy human avatar reference during migration: ${failureMessage(error)}`)
      }
    }
    for (const field of HOST_ROW_FIELDS) {
      if (field === 'name' || field === 'avatarRef') continue
      const value = plan[field]
      if (value !== undefined) ops.push({ op: 'set', path: [field], value })
    }
    if (ops.length === 0) return false
    await settings.mutate(HUMAN_PROFILE_SETTINGS_NAMESPACE, ops)
    return true
  }

  /**
   * Carries the whole Host row across the `@wowyuarm` → `@contexera` row rename.
   *
   * The settings namespace IS the Host row id, so the rename left every value
   * the row stored — the Human's name and avatar reference AND the operational
   * settings this Host runs with — under an id that no loader entry answers to
   * any more: the composition skips that patch, and the row restarts from
   * schema defaults. That is a silent behaviour reset, not only a cosmetic one:
   * an operator who switched Member compaction off would silently get it back
   * on. The stored values survive only in the profile's own patch document, so
   * this reads them there and writes every field the current namespace stores
   * nothing for.
   *
   * Fields that hold a Cordis expression are not carried: the loader would
   * evaluate them in the row's own context, and this runs outside it, so their
   * source text must never be written back as the value.
   */
  private async migrateRenamedHostRowNow(): Promise<void> {
    const profile = this.ctx.get('profileContext')
    if (profile === undefined) return
    const document = await readProfileDocument(profile.patchPath)
    if (document === undefined) return
    const carried = parseRowHumanProfile(document, LEGACY_HUMAN_PROFILE_SETTINGS_NAMESPACE)
    if (carried === undefined) return
    const plan = planHostRowWrite(this.storedHostRowFields(), carried)
    if (plan === undefined) return
    if (!await this.writeHostRowValues(plan)) return
    this.ctx.logger.info('agent-team: migrated the host row off the pre-rename settings namespace in %s', profile.patchPath)
  }

  private async adoptRetiredHumanSectionNow(): Promise<void> {
    // A profile-launched Host always carries the profile context; a Host booted
    // without one still adopts from the DSH home, which is where the
    // document may still live. Read through `get`: cordis refuses a direct
    // `ctx.profileContext` for a service this plugin does not declare, and
    // adoption may not gate the Host on app-boot.
    const profileHome: string | undefined = this.ctx.get('profileContext')?.home
    const homes = profileHome === undefined ? [dshHomePath()] : [dshHomePath(), profileHome]
    const candidates = new Set(homes.flatMap(home => [join(home, 'settings.yaml'), join(home, 'settings.yaml.imported')]))
    let legacy: LegacyHumanProfileFields | undefined
    let source: string | undefined
    for (const candidate of candidates) {
      let text: string
      try {
        text = readFileSync(candidate, 'utf8')
      } catch {
        // Absent candidates are the steady state; the live document is one only because the first boot after the upgrade can race the importer that renames it.
        continue
      }
      const parsed = parseLegacyHumanProfile(text)
      if (parsed !== undefined) {
        legacy = parsed
        source = candidate
        break
      }
    }
    if (legacy === undefined || source === undefined) return
    // The same rule as the rename above, on the same signal: a value the Human
    // stored in the current namespace outranks this older document too, so the
    // two migrations cannot disagree about which source wins.
    const plan = planHostRowWrite(this.storedHostRowFields(), { ...legacy })
    if (plan === undefined) return
    if (!await this.writeHostRowValues(plan)) return
    this.ctx.logger.info('agent-team: adopted the retired human settings section from %s', source)
  }

  protected async [Service.init](): Promise<void> {
    // The plugin's fiber releases the projection key and cached cells on unload.
    this.contextProjection = await this.ctx.sessionProjections.register(createTeamContextProjectionDefinition())
    this.installAgentEventHandlers()
    const storageDomain = this.openTeamStorage()
    const domain = await storageDomain.open(agentTeamDomainSpec)
    const subscriptionDomain = await storageDomain.open(subscriptionDomainSpec)
    const { managerDomain, createRuntime } = await this.prepareManagerRuntime(storageDomain)
    this.ctx.effect(() => () => this.disposeHost({ domain, subscriptionDomain, managerDomain }), 'agentTeam.dispose')
    this.domain = domain
    const ledger = this.createLedger(domain)
    this.ledger = ledger
    this.managerRuntime = createRuntime()
    // A live Config edit in the constructor's window may have arrived before
    // the ledger existed; sync once here so @ matching starts from the stored
    // name.
    this.syncHumanHandle()
    this.migrateLegacyHostRow()
    const initialization = await ledger.initialize()
    if (initialization.committed) this.emitCommitted(initialization.value)
    this.startAttachmentGc(ledger)
    // A downtime make-up is derived from the durable ledger, so boot evaluates
    // it once rather than waiting for the next scheduled occurrence.
    this.scheduleMemberReminderEvaluation()
    await this.startSubscriptionRuntime(subscriptionDomain)
    // Session recovery is deliberately outside Host readiness. A persisted
    // Member may require a full log read, preset composition, and Session
    // resume. None of those should make the Desktop declare the Host dead.
    // Freeze the startup roster before yielding. Members created after Host
    // readiness use their normal add path and must not be restored twice.
    const startupMembers = ledger.listMembers()
    const startupRecovery = this.restoreAfterBoot(ledger, startupMembers)
    void startupRecovery.catch(error => {
      if (this.accepting) this.ctx.logger.warn(`agent-team: startup recovery stopped unexpectedly: ${failureMessage(error)}`)
    })
  }

  private installAgentEventHandlers(): void {
    this.ctx.on('agent/error', event => { this.onAgentError(event) })
    this.ctx.on('agent/status', event => { this.onAgentStatus(event) })
    this.ctx.on('agent/inbox/claimed', event => { this.onInboxClaimed(event) })
    this.ctx.on('agent/disposed', event => { this.onAgentDisposed(event) })
    this.ctx.on('agent/inbox/discarded', event => { this.onInboxDiscarded(event) })
  }

  private onAgentError({ agent, error }: Parameters<Events['agent/error']>[0]): void {
    const member = this.memberForAgent(agent)
    if (member === undefined) return
    const message = failureMessage(error)
    // Budget-blocked turns already published structured `failures.compaction`
    // (with source and occurredAt); do not shadow it with an unstructured runtime slot.
    if (isMemberBudgetBlockedError(error) && this.memberFailures.get(member.memberId)?.compaction !== undefined) {
      return
    }
    this.setMemberFailure(member.memberId, 'runtime', message)
    // Every occurrence is classified here, including verdicts the coordinator reports no state change for;
    // those are logged at diagnostic level to explain why no automatic recovery was scheduled.
    const kind = classifyRecoverableError(error)
    this.ctx.logger.debug(`agent-team: ${this.memberScope(member.memberId, agent.id)} reported an error classified as ${kind === undefined ? 'not automatically recoverable' : `recoverable ${kind}`}: ${message}`)
    this.recovery.onError(member.memberId, error)
    this.emitMemberPresenceChanged(member)
  }

  private onAgentStatus({ agent, status }: Parameters<Events['agent/status']>[0]): void {
    const member = this.memberForAgent(agent)
    if (status === 'running') this.runningAgents.add(agent.id)
    else this.runningAgents.delete(agent.id)
    if (member !== undefined) this.memberIdle.status(member.memberId, status, Date.now())
    if (status === 'running' && member !== undefined) {
      const recovered = this.clearMemberFailure(member.memberId, 'runtime')
      const preTurnRecovered = this.clearMemberFailure(member.memberId, 'preTurnCancellation')
      if (recovered || preTurnRecovered) this.dropInboxCoverage(member.memberId)
      this.emitMemberPresenceChanged(member)
      // A transition in flight delivers its own sequenced rederived Inbox
      // after any carried input; a status-driven steer would leapfrog it.
      if (!this.contextManagement.isTransitioning(member.memberId)) this.notifyMember(agent, { kind: 'running' })
    }
    // Idle must wake presence watchers too, or cached Client rows keep showing working.
    if (status === 'idle' && member !== undefined) {
      this.acceptanceBoundaries.delete(agent)
      if (this.memberFailures.get(member.memberId)?.runtime === undefined) {
        this.recovery.onCleanTurnEnd(member.memberId)
      }
      this.emitMemberPresenceChanged(member)
    }
  }

  private onInboxClaimed({ message }: Parameters<Events['agent/inbox/claimed']>[0]): void {
    this.pendingTeamWakes.delete(message.id)
    // The notice reached a turn: that is the moment a Member reminder stops
    // being owed. A Host that dies before this write leaves the marker
    // unconsumed, so the next wake redelivers the same occurrence.
    const carried = this.memberReminderWakes.get(message.id)
    if (carried === undefined) return
    this.memberReminderWakes.delete(message.id)
    this.consumeMemberReminders(carried)
  }

  private onAgentDisposed({ agent }: Parameters<Events['agent/disposed']>[0]): void {
    if (!this.accepting) return
    // The Agent's write handle is closed before this event, but its Session
    // registry detach runs just after it. Let that synchronous teardown end
    // before the lifecycle queue tries to publish the replacement.
    queueMicrotask(() => {
      if (!this.accepting) return
      for (const memberId of this.sessionOwnershipBlocked) {
        const member = this.ledger?.getMember(memberId)
        if (member?.sessionId === agent.id) this.restoreAfterSessionRelease(memberId, agent.id)
      }
    })
  }

  private onInboxDiscarded({ agent, message }: Parameters<Events['agent/inbox/discarded']>[0]): void {
    // `agent/inbox/spliced` carries no cancellation owner; an unexpected discard
    // is the narrowest Team-owned signal that a notice never reached turn/start.
    // A discard this Host itself initiated is expected whatever tracked it: the
    // acceptance reminder is not in `pendingTeamWakes`, so this check must not
    // sit behind that lookup or the id would be retained forever.
    if (this.expectedInboxDiscards.delete(message.id)) return
    const pending = this.pendingTeamWakes.get(message.id)
    if (pending === undefined) return
    this.pendingTeamWakes.delete(message.id)
    this.memberReminderWakes.delete(message.id)
    const member = this.memberForAgent(agent)
    if (member === undefined || member.state !== 'enabled' || agent.id !== pending.sessionId) return
    this.setPreTurnCancellation(member.memberId, pending.sessionId)
    this.emitMemberPresenceChanged(member)
  }

  private async prepareManagerRuntime(storageDomain: DomainFacility): Promise<{
    readonly managerDomain: Domain<typeof managerSessionDomainSpec> | undefined
    readonly createRuntime: () => ManagerSessionRuntime
  }> {
    // A damaged manager pointer must not fail Host boot. Keep the failure as
    // the store's read diagnostic; the Team ledger and Members still start.
    let managerDomain: Domain<typeof managerSessionDomainSpec> | undefined
    let managerStoreFailure: unknown
    try {
      managerDomain = await storageDomain.open(managerSessionDomainSpec)
    } catch (error) {
      managerStoreFailure = error
      this.ctx.logger.warn(`agent-team: manager pointer store could not open: ${failureMessage(error)}`)
    }
    // Defer construction until the ledger and teardown are installed.
    const createRuntime = (): ManagerSessionRuntime => {
      const unavailable = (): never => { throw managerStoreFailure ?? new Error('Team manager pointer store is unavailable') }
      const managerStore = managerDomain === undefined
        ? {
            read: unavailable,
            list: unavailable,
            ownedSessionIds: unavailable,
            writeIfExpected: async (): Promise<never> => unavailable(),
          }
        : new ManagerSessionStore(managerDomain.table('pointer'))
      return new ManagerSessionRuntime({
        ctx: this.ctx,
        store: managerStore,
        reader: this.sessionReader,
        managerPrivateRoot: dshHomePath('agent-team', 'manager'),
        managerMemoryRoot: workspaceId => workspaceManagerMemoryDirectory(dshHomePath('agent-team'), workspaceId),
        managerBundledSkillsRoot: MANAGER_BUNDLED_SKILLS_DIRECTORY,
        defaultAgentOptions: () => ({ ...this.ctx.agentDefaultModel.currentSelection() }),
        initializeDefaultWorkspace: async signal => {
          const value = await this.ctx.get('workspaceController')?.initializeDefault(signal)
          return value === undefined
            ? undefined
            : { workspaceId: value.workspace.workspaceId, path: value.workspace.path }
        },
      })
    }
    return { managerDomain, createRuntime }
  }

  private createLedger(domain: Domain<typeof agentTeamDomainSpec>): AgentTeamLedger {
    return new AgentTeamLedger(domain.table('operations'), {
      areFactsVisible: surfaceVisibilityProbe(memberId => this.handles.get(memberId)?.agent),
      areMainEntriesVisible: (memberId, entries, projectRef) => {
        const agent = this.handles.get(memberId)?.agent
        if (agent === undefined) return false
        const surface = visibleTeamSurface(agent)
        return entries.every(entry => isMainEntryOnSurface(surface, entry, projectRef))
      },
    })
  }

  private async disposeHost({ domain, subscriptionDomain, managerDomain }: {
    readonly domain: Domain<typeof agentTeamDomainSpec>
    readonly subscriptionDomain: Domain<typeof subscriptionDomainSpec>
    readonly managerDomain: Domain<typeof managerSessionDomainSpec> | undefined
  }): Promise<void> {
    this.accepting = false
    // Stop admitting runs before anything they write stops being served, and
    // wait for the ones already executing: a late result must never reach a
    // store this shutdown is about to close.
    await this.subscriptionScheduler?.stop()
    // Queued scheduler callers must settle before draining admission writes.
    if (this.admissionPumpTimer !== undefined) clearInterval(this.admissionPumpTimer)
    this.admissionPumpTimer = undefined
    await this.admissionPumpTail
    // Host shutdown must not depend on a turn that may never end: release
    // every wait (in-chain idle waits through the gate, boundary waits
    // through the runtime), so the chains below can drain to zero first.
    this.shutdown.resolve()
    this.shutdownController.abort({ kind: 'disposed' })
    // Abort manager restoration before its bounded disposal drain.
    const managerDisposal = this.managerRuntime?.dispose()
    void managerDisposal?.catch((error: unknown) => {
      this.ctx.logger.warn(`agent-team: manager runtime disposal failed: ${failureMessage(error)}`)
    })
    this.memberRuntime.releaseTurnWaits()
    this.recovery.dispose()
    this.contextManagement.dispose()
    await this.workerRegistry.dispose()
    if (this.attachmentGcTimer !== undefined) clearInterval(this.attachmentGcTimer)
    this.attachmentGcTimer = undefined
    if (this.memberReminderTimer !== undefined) clearTimeout(this.memberReminderTimer)
    this.memberReminderTimer = undefined
    this.memberReminderWakes.clear()
    this.memberReminderConsumeFailures.clear()
    this.emitChanged()
    // Every lifecycle operation enqueued before `accepting` flipped is in
    // one of the two maps (new ones reject at enqueue), so this snapshot
    // drains them all.
    await Promise.all([...this.memberLifecycleTails.values(), ...this.additionLifecycleTails.values()])
    await this.extraToolWriteTail
    // Member startup effects self-cancel and fence late handles. Only the
    // manager chain needs a drain window to release its current handle.
    if (managerDisposal !== undefined) await this.settleManagerWithinShutdownGrace(managerDisposal)
    await this.reminderEvaluationTail
    await Promise.all([...this.handles.values()].map(handle => this.disposeWithWakeGuard(handle)))
    this.handles.clear()
    this.memberRuntime.disposeAll()
    this.memberMcpLoader.disposeAll()
    this.runningAgents.clear()
    // Manager restoration was aborted before the bounded drain above. Late
    // completions dispose their candidates instead of publishing into a
    // runtime whose pointer domain and shared SQLite backend are closing.
    try {
      await managerDomain?.close()
    } catch (error) {
      this.ctx.logger.warn(
        `agent-team: manager pointer domain close failed: ${failureMessage(error)}`,
      )
    }
    await domain.close()
    await subscriptionDomain.close()
    await this.backend?.close()
  }

  /** Uncooperative manager restoration I/O must not hold Host teardown. */
  private async settleManagerWithinShutdownGrace(pending: Promise<unknown>): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const grace = new Promise<void>(resolve => { timer = setTimeout(resolve, MANAGER_SHUTDOWN_GRACE_MS) })
    try {
      await Promise.race([Promise.allSettled([pending]).then(() => {}), grace])
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  private async restoreAfterBoot(ledger: AgentTeamLedger, startupMembers: readonly AgentTeamAgentMember[]): Promise<void> {
    let persistedSessions: ReadonlySet<SessionId> | undefined
    try {
      // One metadata listing serves every Member restore. If the listing is
      // transiently unavailable, each activation can still ask the backend for
      // its own Session and reports its own diagnostic.
      persistedSessions = new Set((await this.persistedSessionHeaders(this.shutdownController.signal)).map(snapshot => snapshot.header.id))
    } catch (error) {
      if (this.accepting) this.ctx.logger.warn(`agent-team: startup Session listing failed; Members will inspect their own Sessions: ${failureMessage(error)}`)
    }
    if (!this.accepting) return
    await this.sweepWorkspaceParticipations(ledger)
    if (!this.accepting) return
    const membersRestored = Promise.all(startupMembers.map(member => this.restoreMemberAfterBoot(member, persistedSessions)))
    // The manager has an independent Session and must not queue behind one
    // stuck Member. A failure is reported, never fatal to Host boot.
    try {
      const restored = await this.requireManagerRuntime().preRestore()
      if (restored?.status === 'unavailable') {
        this.ctx.logger.warn(`agent-team: manager Session pre-restore failed: ${restored.diagnostic.class}: ${restored.diagnostic.detail}`)
      }
    } catch (error) {
      if (this.accepting) this.ctx.logger.warn(`agent-team: manager Session pre-restore failed: ${failureMessage(error)}`)
    }
    await membersRestored
  }

  private async restoreMemberAfterBoot(member: AgentTeamAgentMember, knownSessions: ReadonlySet<SessionId> | undefined): Promise<void> {
    try {
      await this.enqueueLifecycle(member.memberId, async () => {
        const current = this.requireLedger().getMember(member.memberId)
        if (current === undefined) return
        if (current.state === 'enabled') {
          await this.finishTransitionAndActivate(current, {
            ...(knownSessions === undefined ? {} : { knownSessions }),
            signal: this.shutdownController.signal,
            skipColdRecycle: true,
          }, error => {
            this.ctx.logger.warn(`agent-team: could not finish the recorded Session transition for member '${current.handle}': ${failureMessage(error)}`)
          })
        } else {
          // One Member's fault must not prevent the other Members from
          // converging after boot.
          try {
            await this.convergeMemberEffects(current)
          } catch (error) {
            this.ctx.logger.warn(`agent-team: could not converge member '${current.handle}' to its '${current.state}' state: ${failureMessage(error)}`)
          }
        }
      })
    } catch (error) {
      if (this.accepting) {
        this.ctx.logger.warn(`agent-team: startup recovery for member '${member.handle}' was not admitted: ${failureMessage(error)}`)
      }
    }
  }

  private async finishTransitionAndActivate(
    member: AgentTeamAgentMember,
    options: MemberActivationOptions,
    onTransitionError?: (error: unknown) => void,
  ): Promise<void> {
    // A committed swap can have unfinished effects even without a live handle.
    try {
      await this.finishMemberTransition(member.memberId, options)
    } catch (error) {
      if (onTransitionError === undefined) throw error
      onTransitionError(error)
    }
    // Finishing a transition may have moved the binding to its successor.
    const latest = this.requireLedger().getMember(member.memberId)
    if (latest !== undefined && latest.state === 'enabled' && !this.handles.has(latest.memberId)) {
      await this.activateMember(latest, options)
    }
  }

  /**
   * A disposed Agent has already closed its Session write handle. Retry only a
   * Member whose latest activation was blocked by that exact binding; all
   * other activation failures keep their existing manual-recovery semantics.
   */
  private restoreAfterSessionRelease(memberId: AgentTeamMemberId, releasedSessionId: SessionId): void {
    this.sessionOwnershipBlocked.delete(memberId)
    void this.enqueueLifecycle(memberId, async () => {
      const current = this.requireLedger().getMember(memberId)
      if (current === undefined || current.state !== 'enabled' || current.sessionId !== releasedSessionId || this.handles.has(memberId)) return
      await this.finishTransitionAndActivate(current, {
        signal: this.shutdownController.signal,
        skipColdRecycle: true,
      })
    }).catch((error: unknown) => {
      if (this.accepting) this.ctx.logger.warn(`agent-team: post-release activation failed for member '${this.memberLabel(memberId)}': ${failureDetail(error)}`)
    })
  }

  /**
   * Workspace deletion has no event, so boot checks the registry. A missing
   * default Workspace must leave its Member unavailable, not withdraw it.
   */
  private async sweepWorkspaceParticipations(ledger: AgentTeamLedger): Promise<void> {
    for (const member of ledger.listMembers()) {
      if (!this.accepting) return
      if (member.state === 'inactive' || member.state === 'archived') continue
      for (const workspaceId of ledger.workspacesOf(member.memberId)) {
        if (workspaceId === member.workspaceId || this.ctx.workspaceRegistry.get(workspaceId) !== undefined) continue
        this.ctx.logger.warn(`agent-team: workspace '${workspaceId}' is gone; withdrawing member '${member.handle}' from it`)
        try {
          await ledger.leaveWorkspace({ requestId: randomUUID() as AgentTeamRequestId, workspaceId, memberId: member.memberId, actor: agentTeamHumanActor() })
        } catch (error) {
          this.ctx.logger.warn(`agent-team: failed to withdraw member '${member.handle}' from deleted workspace '${workspaceId}': ${failureMessage(error)}`)
        }
      }
    }
  }

  /**
   * Whether one Member Session has durable persisted content, decided through {@link SessionPersistence.stat}:
   * it reports a still-draining session via its pending header, so a resume racing a suspend's final flush cannot fork a fresh generation over it.
   */
  private async sessionPersisted(sessionId: SessionId): Promise<boolean> {
    return this.sessionReader.exists(sessionId)
  }

  /** Resolve one exact live Agent to its durable Team Member; forks do not inherit identity. */
  memberForAgent(agent: Agent): AgentTeamAgentMember | undefined {
    for (const [memberId, handle] of this.handles) {
      if (handle.agent === agent) return this.requireLedger().getMember(memberId)
    }
    return undefined
  }

  /**
   * The manager Session's active Workspace and private memory facts, or
   * `undefined` for any other Agent. The manager context plugin asks this
   * instead of `memberForAgent`: the manager holds no Member identity, and a
   * replaced generation must not keep reading the directory.
   */
  managerMemoryForAgent(agent: Agent): ManagerPrivateMemory | undefined {
    const workspaceId = this.managerRuntime?.managerWorkspaceForAgent(agent)
    if (workspaceId === undefined) return undefined
    const workspace = this.ctx.workspaceRegistry.get(workspaceId)
    const teamHome = dshHomePath('agent-team')
    let extraToolsSummary: ReturnType<typeof buildManagerContextExtraToolsSummary> | undefined
    try {
      extraToolsSummary = buildManagerContextExtraToolsSummary(this.extraToolGrantsForClient({}))
    } catch {
      // Resident context stays available even if settings/catalog read fails; explicit team_overview surfaces the failure.
    }
    return Object.freeze({
      root: workspaceManagerMemoryDirectory(teamHome, workspaceId),
      skillsRoot: join(teamHome, 'manager', 'skills'),
      cwd: agent.session.header.cwd,
      workspace: Object.freeze({
        workspaceId,
        title: workspace?.title,
        path: this.workspaceMainDirectory(workspace),
        ...(extraToolsSummary === undefined ? {} : { extraToolsSummary }),
      }),
    })
  }

  /**
   * Which Workspace rules files this Agent reads, or `undefined` for an
   * ordinary Session or fork. A Member reads the Workspaces it participates in
   * now; a Workspace's Team manager reads and curates that Workspace's rules.
   * The paths are the Host's own: no caller names a Workspace or a file.
   */
  workspaceRulesForAgent(agent: Agent): WorkspaceRulesScope | undefined {
    const home = dshHomePath('agent-team')
    const target = (workspaceId: WorkspaceId) => Object.freeze({
      workspaceId,
      title: this.ctx.workspaceRegistry.get(workspaceId)?.title,
      file: workspaceRulesFile(home, workspaceId),
    })
    const managerWorkspaceId = this.managerRuntime?.managerWorkspaceForAgent(agent)
    if (managerWorkspaceId !== undefined) {
      return Object.freeze({ reader: 'manager', workspaces: Object.freeze([target(managerWorkspaceId)]) })
    }
    const member = this.memberForAgent(agent)
    if (member === undefined) return undefined
    return Object.freeze({ reader: 'member', workspaces: Object.freeze(this.requireLedger().workspacesOf(member.memberId).map(target)) })
  }

  members(filter?: WorkspaceId | AgentTeamMembersRequest): readonly AgentTeamAgentMemberStatus[] {
    const workspaceId = typeof filter === 'string' ? filter : filter?.workspaceId
    const ledger = this.requireLedger()
    return ledger.listMembers()
      .filter(member => workspaceId === undefined || ledger.participatesIn(member.memberId, workspaceId))
      .map(member => this.memberStatus(member))
  }

  /**
   * Resolve one Workspace's Host-managed Team manager Session (default
   * Workspace when omitted). The Host decides whether to create, resume, or
   * replace.
   */
  @Remote('managerSession')
  async openManagerSession(request: AgentTeamManagerSessionRequest): Promise<AgentTeamManagerSessionResult> {
    this.requireAccepting()
    return this.requireManagerRuntime().open(request.workspaceId)
  }

  /**
   * Replace the manager Session this caller currently sees for its Workspace.
   * A stale expected id observes the current Session instead of creating
   * another.
   */
  @Remote('newManagerSession')
  async newManagerSession(request: AgentTeamNewManagerSessionRequest): Promise<AgentTeamManagerSessionResult> {
    this.requireAccepting()
    return this.requireManagerRuntime().newConversation(request.expectedSessionId, request.workspaceId)
  }

  /** Read-only navigation lookup for branded Task refs found in message bodies. */
  @Remote('resolveTaskRefs')
  resolveTaskRefs(request: AgentTeamResolveTaskRefsRequest): AgentTeamResolveTaskRefsResult {
    this.requireWorkspace(request.workspaceId)
    const seen = new Set<AgentTeamTaskRef>()
    const taskRefs = request.taskRefs.filter(taskRef => {
      if (seen.has(taskRef)) return false
      seen.add(taskRef)
      return true
    })
    return Object.freeze({ resolved: Object.freeze(this.requireLedger().resolveTaskRefs(request.workspaceId, taskRefs)) })
  }

  /** Read-only navigation lookup for branded Thread refs found in message bodies. */
  @Remote('resolveThreadRefs')
  resolveThreadRefs(request: AgentTeamResolveThreadRefsRequest): AgentTeamResolveThreadRefsResult {
    this.requireWorkspace(request.workspaceId)
    const seen = new Set<AgentTeamThreadRef>()
    const threadRefs = request.threadRefs.filter(threadRef => {
      if (seen.has(threadRef)) return false
      seen.add(threadRef)
      return true
    })
    return Object.freeze({ resolved: Object.freeze(this.requireLedger().resolveThreadRefs(request.workspaceId, threadRefs)) })
  }

  /** Read-only lookup resolving each reply's parent into its author and excerpt. */
  @Remote('resolveMessageRefs')
  resolveMessageRefs(request: AgentTeamResolveMessageRefsRequest): AgentTeamResolveMessageRefsResult {
    this.requireWorkspace(request.workspaceId)
    const seen = new Set<AgentTeamMessageRef>()
    const messageRefs = request.messageRefs.filter(messageRef => {
      if (seen.has(messageRef)) return false
      seen.add(messageRef)
      return true
    })
    return Object.freeze({ resolved: Object.freeze(this.requireLedger().resolveMessageRefs(request.workspaceId, messageRefs)) })
  }

  /**
   * Classify a blank before ordinary creation reuses it. The private manager
   * lineage and Member ledger still identify cold Sessions after handles stop;
   * ids and preset labels are not ownership evidence.
   */
  @Remote('sessionOwnership')
  sessionOwnership(request: AgentTeamSessionOwnershipRequest): readonly AgentTeamSessionOwnership[] {
    this.requireAccepting()
    const members = new Set(this.ledger?.listMembers().flatMap(member => {
      const previous = this.ledger?.previousSessionForMember(member.memberId)
      return previous === undefined ? [member.sessionId] : [member.sessionId, previous]
    }))
    return request.sessionIds.flatMap((sessionId): AgentTeamSessionOwnership[] => {
      if (this.managerRuntime?.ownsSession(sessionId) === true) return [{ sessionId, kind: 'manager' }]
      return members.has(sessionId) ? [{ sessionId, kind: 'member' }] : []
    })
  }

  @Remote('members')
  membersForClient(request: AgentTeamMembersRequest): readonly AgentTeamClientMemberStatus[] {
    if (request.workspaceId !== undefined) this.requireWorkspace(request.workspaceId)
    const ledger = this.requireLedger()
    return this.members(request)
      .map(({ member: { privateMemoryPath: _privateMemoryPath, ...member }, ...status }) => Object.freeze({ ...status, member: Object.freeze(member), workspaceIds: ledger.workspacesOf(member.memberId) }))
  }

  /** Human preflight only. No subscription scripts, credentials or history are needed here. */
  @Remote('memberImpact')
  memberImpact(request: AgentTeamMemberImpactRequest): AgentTeamMemberImpact {
    return this.requireLedger().memberImpact(request.memberId)
  }

  /** Emit a current baseline, then coalesced invalidations until canceled. */
  @Remote({ mode: 'stream' })
  async * changes(request: AgentTeamChangesRequest, signal?: AbortSignal): AsyncIterable<AgentTeamChangesResult> {
    const scope = this.validateChangeScope(request.scope)
    let pending: number | undefined
    let resume: (() => void) | undefined
    const waiter: ChangeWaiter = {
      scope,
      wake: version => {
        pending = version
        resume?.()
      },
    }
    const onAbort = (): void => { resume?.() }
    if (signal?.aborted || !this.accepting) return
    this.changeWaiters.add(waiter)
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      // Listen before yielding so a commit during the consumer's read is kept.
      yield { version: this.changeVersionOf(scope) }
      while (!signal?.aborted && this.accepting) {
        if (pending === undefined) await new Promise<void>(resolve => { resume = resolve })
        resume = undefined
        if (signal?.aborted || !this.accepting) return
        if (pending !== undefined) {
          const version = pending
          pending = undefined
          yield { version }
        }
      }
    } finally {
      this.changeWaiters.delete(waiter)
      signal?.removeEventListener('abort', onAbort)
    }
  }

  /** Return durable Team status without issuing a model request or a storage write. */
  status(): AgentTeamStatus {
    return this.requireLedger().status()
  }

  @Remote('createProject')
  async createProject(request: AgentTeamCreateProjectRequest): Promise<AgentTeamCreateProjectResult> {
    return this.createProjectInternal(request, {})
  }

  /**
   * The one Project-creation path. `authorize` is re-run inside the ledger's
   * serialized section, so a write that queued behind another one still
   * refuses once its caller lost the right to write.
   */
  private async createProjectInternal(
    request: AgentTeamCreateProjectRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamCreateProjectResult> {
    this.requireAccepting()
    this.requireWorkspace(request.workspaceId)
    const ledger = this.requireLedger()
    const result = await ledger.createProject({ ...request, actor: agentTeamHumanActor() },
      options.authorize === undefined ? {} : { authorize: options.authorize })
    if (result.committed) this.emitCommitted(result.value.receipt)
    return result.value
  }

  /** Human rename of one Project's display facts; identity refs are immutable. */
  @Remote('updateProject')
  async updateProject(request: AgentTeamUpdateProjectRequest): Promise<AgentTeamUpdateProjectResult> {
    return this.updateProjectInternal(request, {})
  }

  /** The one Project-edit path; see `createProjectInternal` for the `authorize` seam. */
  private async updateProjectInternal(
    request: AgentTeamUpdateProjectRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamUpdateProjectResult> {
    this.requireAccepting()
    this.requireWorkspace(request.workspaceId)
    const result = await this.requireLedger().updateProject({ ...request, actor: agentTeamHumanActor() },
      options.authorize === undefined ? {} : { authorize: options.authorize })
    if (result.committed) this.emitCommitted(result.value.receipt)
    return result.value
  }

  /**
   * Archive one Project: hidden from every surface with all facts kept. Member sessions stay live,
   * active Claims on its Threads release, and affected Members' Attention clears.
   */
  @Remote('archiveProject')
  async archiveProject(request: AgentTeamArchiveProjectRequest): Promise<AgentTeamArchiveProjectResult> {
    const result = await this.archiveProjectInternal(request, {})
    // Archiving stops every subscription the Project owns, so their queues and
    // history are cleared at the decision instead of waiting for the next boot.
    await this.forgetProjectSubscriptions(request.projectRef)
    return result
  }

  /** The one Project-archival path: the durable decision and its event, without the subscription cleanup that follows it. */
  private async archiveProjectInternal(
    request: AgentTeamArchiveProjectRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamArchiveProjectResult> {
    this.requireAccepting()
    this.requireWorkspace(request.workspaceId)
    const result = await this.requireLedger().archiveProject({ ...request, actor: agentTeamHumanActor() },
      options.authorize === undefined ? {} : { authorize: options.authorize })
    if (result.committed) this.emitCommitted(result.value.receipt)
    return result.value
  }

  /**
   * Drop the private state of every subscription a Project owns: none of it can
   * run or publish again. A caller that must answer a committed archival names
   * the failure through `warn` instead of throwing, because the decision is
   * already durable.
   */
  private async forgetProjectSubscriptions(projectRef: AgentTeamProjectRef, warn?: (message: string) => void): Promise<number> {
    let cleared = 0
    for (const subscription of this.requireLedger().subscriptionsOfProject(projectRef)) {
      try {
        await this.forgetSubscriptionPrivateState(subscription.subscriptionRef)
        cleared += 1
      } catch (error) {
        if (warn === undefined) throw error
        warn(failureDetail(error))
      }
    }
    return cleared
  }

  /** Human grant of Project ownership to one Agent Member of the Project's Workspace. */
  @Remote('addProjectOwner')
  async addProjectOwner(request: AgentTeamProjectOwnerRequest): Promise<AgentTeamProjectOwnerResult> {
    return this.addProjectOwnerInternal(request, {})
  }

  /** The one ownership-grant path; see `createProjectInternal` for the `authorize` seam. */
  private async addProjectOwnerInternal(
    request: AgentTeamProjectOwnerRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamProjectOwnerResult> {
    this.requireAccepting()
    this.requireWorkspace(request.workspaceId)
    const result = await this.requireLedger().addProjectOwner({ ...request, actor: agentTeamHumanActor() },
      options.authorize === undefined ? {} : { authorize: options.authorize })
    if (result.committed) this.emitCommitted(result.value.receipt)
    return result.value
  }

  /** Human edit of what one Agent owner answers for; the ownership itself and its Attention stay. */
  @Remote('updateProjectOwner')
  async updateProjectOwner(request: AgentTeamProjectOwnerUpdateRequest): Promise<AgentTeamProjectOwnerResult> {
    return this.updateProjectOwnerInternal(request, {})
  }

  /** The one ownership-responsibility path; see `createProjectInternal` for the `authorize` seam. */
  private async updateProjectOwnerInternal(
    request: AgentTeamProjectOwnerUpdateRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamProjectOwnerResult> {
    this.requireAccepting()
    this.requireWorkspace(request.workspaceId)
    const result = await this.requireLedger().updateProjectOwner({ ...request, actor: agentTeamHumanActor() },
      options.authorize === undefined ? {} : { authorize: options.authorize })
    if (result.committed) this.emitCommitted(result.value.receipt)
    return result.value
  }

  /** Human withdrawal of one Agent Member's Project ownership; the Human owner cannot be removed. */
  @Remote('removeProjectOwner')
  async removeProjectOwner(request: AgentTeamProjectOwnerRequest): Promise<AgentTeamProjectOwnerResult> {
    return this.removeProjectOwnerInternal(request, {})
  }

  /** The one ownership-withdrawal path; see `createProjectInternal` for the `authorize` seam. */
  private async removeProjectOwnerInternal(
    request: AgentTeamProjectOwnerRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamProjectOwnerResult> {
    this.requireAccepting()
    this.requireWorkspace(request.workspaceId)
    const result = await this.requireLedger().removeProjectOwner({ ...request, actor: agentTeamHumanActor() },
      options.authorize === undefined ? {} : { authorize: options.authorize })
    if (result.committed) this.emitCommitted(result.value.receipt)
    return result.value
  }

  /** Create a durable Member and atomically grant its declared initial Projects. */
  @Remote('addMember')
  async addMember(request: AgentTeamAddMemberRequest): Promise<AgentTeamAddMemberResult> {
    return this.addMemberInternal(request, {})
  }

  /**
   * The one Member-creation path. `modelValidated` records that the caller
   * already checked the route against the model catalog; `authorize` is
   * re-run inside the ledger's serialized section, so a creation queued behind
   * another one still refuses once its caller lost the right to write.
   */
  private async addMemberInternal(
    request: AgentTeamAddMemberRequest,
    options: {
      readonly modelValidated?: boolean
      readonly authorize?: () => void
      readonly managerExtraTools?: {
        readonly change: AgentTeamManagerExtraToolsChange
        readonly requestDigest: string
      }
    },
  ): Promise<AgentTeamAddMemberResult> {
    return this.enqueueAddition(request.requestId, async () => {
      // The manager composition is Host-owned and never an ordinary Member.
      // Reject here, before model validation or any ledger write, so a row the
      // Host could never activate is not recorded.
      if (request.presetId !== MEMBER_SESSION_PRESET_ID) {
        throw new Error(`only the '${MEMBER_SESSION_PRESET_ID}' preset can create an Agent Team Member`)
      }
      const workspace = this.requireWorkspace(request.workspaceId)
      const ledger = this.requireLedger()
      // Idempotency before the route check: a replay of a committed request
      // answers with the original receipt even when the catalog moved since.
      const isReplay = ledger.hasCommitted(request.requestId)
      if (!isReplay && options.modelValidated !== true) {
        await this.assertModelRoute(request.model)
      }
      let extraToolGrantsScope: readonly AgentTeamMemberExtraToolGrantScope[] | undefined
      const selection = options.managerExtraTools === undefined
        ? {
            extraToolGrantIds: request.extraToolGrantIds,
            serviceSubscriptions: request.extraToolServiceSubscriptions,
            expectedSettingsFence: request.extraToolSettingsFence,
          }
        : isReplay ? undefined : resolveManagerExtraToolsWrite({
            action: 'create',
            change: options.managerExtraTools.change,
            currentPersonalGrantIds: [],
            currentServiceSubscriptions: [],
            snapshot: this.extraToolGrantsForClient({}),
            previews: this.managerExtraToolPreviews,
          })
      const grants = selection?.extraToolGrantIds === undefined
        ? undefined : this.resolveGrantWrite(selection.extraToolGrantIds, isReplay)
      const requestedSubs = selection?.serviceSubscriptions
      const subs = requestedSubs === undefined ? undefined : this.resolveServiceSubscriptionWrite(requestedSubs, isReplay)
      const scope = grants?.scope ?? subs?.scope
      const grantIds = grants?.grantIds ?? []
      const serviceSubscriptions = subs?.serviceSubscriptions ?? []
      if (scope !== undefined && (grantIds.length > 0 || serviceSubscriptions.length > 0)) {
        extraToolGrantsScope = Object.freeze([Object.freeze({
          profileName: scope.profileName, configId: scope.configId, grantIds,
          ...(serviceSubscriptions.length === 0 ? {} : { serviceSubscriptions }),
        })])
      }
      const commitAuthorize = this.authorizeExtraToolWrite(options.authorize, isReplay,
        selection?.expectedSettingsFence, requestedSubs !== undefined, grants?.grantIds)
      const memberId = `member:${randomUUID()}` as AgentTeamMemberId
      const member: AgentTeamAgentMember = Object.freeze({
        memberId,
        sessionId: SessionId(`agent-team-${randomUUID()}`),
        workspaceId: request.workspaceId,
        handle: request.handle,
        description: request.description,
        presetId: request.presetId,
        ...(request.model === undefined ? {} : { model: Object.freeze({ ...request.model }) }),
        ...(request.capabilities === undefined ? {} : { capabilities: Object.freeze(deepCopyCapabilities(request.capabilities)) }),
        ...(extraToolGrantsScope === undefined ? {} : { extraToolGrants: extraToolGrantsScope }),
        privateMemoryPath: localMemberMemoryDirectory(memberId),
        state: 'enabled',
      })
      const result = await this.serializeExtraToolWrite(() => ledger.addMember({
        ...request,
        actor: agentTeamHumanActor(),
        member,
        ...(options.managerExtraTools === undefined ? {} : { managerExtraToolsRequestDigest: options.managerExtraTools.requestDigest }),
      }, commitAuthorize === undefined ? {} : { authorize: commitAuthorize }))
      if (result.committed) this.emitCommitted(result.value.receipt)
      const stored = result.value.member
      if (!this.handles.has(stored.memberId)) {
        const workspacePath = this.workspaceMainDirectory(workspace)
        await this.activateMember(stored, workspacePath === undefined ? {} : { knownWorkspacePath: workspacePath })
      }
      // Report the Member as it stands after activation, not as the write saw
      // it: an archive that landed mid-activation is the row the caller must
      // read, and the re-read also drops the handle the guard refused to seed.
      const current = ledger.getMember(stored.memberId) ?? stored
      // Creation seeds exactly the creation Workspace participation; attach it
      // here (like membersForClient) so the Client never synthesizes it.
      return Object.freeze({ receipt: result.value.receipt, status: this.memberStatus(current), workspaceIds: ledger.workspacesOf(stored.memberId) })
    })
  }

  /** Commit suspended intent, then dispose the owned AgentHandle; the Session stays. */
  async suspendMember(request: AgentTeamSetMemberStateRequest): Promise<AgentTeamMemberResult> {
    return this.suspendMemberInternal(request, {})
  }

  /** The one suspend path; see `createProjectInternal` for the `authorize` seam. */
  private async suspendMemberInternal(
    request: AgentTeamSetMemberStateRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamMemberResult> {
    return this.enqueueLifecycle(request.memberId, async () => {
      const ledger = this.requireLedger()
      const result = await ledger.suspendMember({ ...request, actor: agentTeamHumanActor() },
        options.authorize === undefined ? {} : { authorize: options.authorize })
      if (result.committed) this.emitCommitted(result.value.receipt)
      // A replay resolves to the Member as it was at its own commit. Driving the
      // runtime from that history would let a late retry undo a resume that
      // landed after it, so the effects and the answer read the row as it stands.
      const current = ledger.getMember(request.memberId) ?? result.value.member
      await this.convergeMemberEffects(current)
      return Object.freeze({ receipt: result.value.receipt, status: this.memberStatus(current) })
    })
  }

  async resumeMember(request: AgentTeamSetMemberStateRequest): Promise<AgentTeamMemberResult> {
    return this.resumeMemberInternal(request, {})
  }

  /** The one resume path; see `createProjectInternal` for the `authorize` seam. */
  private async resumeMemberInternal(
    request: AgentTeamSetMemberStateRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamMemberResult> {
    return this.enqueueLifecycle(request.memberId, async () => {
      const ledger = this.requireLedger()
      const result = await ledger.resumeMember({ ...request, actor: agentTeamHumanActor() },
        options.authorize === undefined ? {} : { authorize: options.authorize })
      if (result.committed) this.emitCommitted(result.value.receipt)
      // Same rule as suspend: a replay finishes what its own operation owes
      // against the row as it stands, so a suspend that landed later still wins.
      const current = ledger.getMember(request.memberId) ?? result.value.member
      if (current.state !== 'enabled') {
        await this.convergeMemberEffects(current)
        return Object.freeze({ receipt: result.value.receipt, status: this.memberStatus(current) })
      }
      this.dropInboxCoverage(current.memberId)
      // The suspended Session's log is durable once its retirement completes, and agents.resume() waits for exactly that.
      // Re-listing the persistence tree would race the retirement on Windows (transient staging entries surface as ENOENT), so pass the known session.
      await this.activateMember(current, { knownSessions: new Set([current.sessionId]) })
      return Object.freeze({ receipt: result.value.receipt, status: this.memberStatus(current) })
    })
  }

  /**
   * Operator-forced generation swap: the same transition a wake decision
   * commits, without waiting for the idle gap or the size ceiling. The
   * mechanism's master switch still applies — an operator who disabled wake
   * recycling chose continuity over memory, and a button must not override
   * that. The swap itself re-checks every runtime guard (running turn,
   * queued input, owned jobs) inside the lifecycle section, so a refusal
   * there is reported, never forced through.
   */
  @Remote('recycleMember')
  async recycleMember(request: AgentTeamRecycleMemberRequest): Promise<AgentTeamRecycleMemberResult> {
    this.requireAccepting()
    const member = this.requireLedger().getMember(request.memberId)
    if (member === undefined || !this.requireLedger().participatesIn(request.memberId, request.workspaceId)) throw new Error(`unknown Member '${request.memberId}' in workspace '${request.workspaceId}'`)
    if (member.state !== 'enabled') throw new Error(`Agent Member '${member.handle}' is ${member.state}; only enabled Members can be recycled`)
    if (!this.wakeRecycleConfig().enabled) return Object.freeze({ outcome: 'kept', reason: 'wake recycling is disabled in the Team settings' })
    if (this.contextManagement.isTransitioning(request.memberId)) return Object.freeze({ outcome: 'kept', reason: 'a generation swap is already in flight' })
    const handle = this.handles.get(request.memberId)
    if (handle !== undefined && handle.agent.status !== 'idle') return Object.freeze({ outcome: 'kept', reason: 'the Member is mid-turn; the swap can only run at an idle boundary' })
    if (handle !== undefined) {
      const queued = this.queuedInputOf(handle.agent)
      if (queued.length > 0) return Object.freeze({ outcome: 'kept', reason: `this generation still owes ${queued.length} queued message(s)` })
      const blockingJobs = this.ownedJobsBlockingRecycle(handle.agent)
      if (blockingJobs.length > 0) return Object.freeze({ outcome: 'kept', reason: `the Member owns jobs that would not survive the switch (${blockingJobs.join(', ')})` })
    }
    // requestRecycle serializes against itself; the swap's re-checks inside
    // the lifecycle section are the authoritative guards, and a failure there
    // is logged rather than thrown past the durable commit.
    await this.contextManagement.requestRecycle(request.memberId, member)
    await this.contextManagement.whenSettled(request.memberId)
    const settled = this.requireLedger().getMember(request.memberId)
    if (settled !== undefined && settled.sessionId !== member.sessionId) return Object.freeze({ outcome: 'recycled' })
    return Object.freeze({ outcome: 'kept', reason: 'the generation swap did not finish; see the Host log for the guard that kept it' })
  }

  /**
   * Operator nudge for a Member that stopped making progress: steer a continuation prompt into its live session,
   * rebuild it after an orphaned preset composition, or re-run activation when none is live.
   * Runtime-only (no ledger operation); also cancels any pending automatic recovery episode.
   * A non-enabled Member still holding a live handle is an interrupted suspend/archive/remove; recovery finishes that cleanup.
   */
  @Remote('recoverMember')
  async recoverMember(request: AgentTeamRecoverMemberRequest): Promise<AgentTeamRecoverMemberResult> {
    return this.recoverMemberInternal(request, {})
  }

  /**
   * The one recovery path. It writes no ledger record, so `authorize` is the
   * only caller check that can run inside the lifecycle section it actually
   * executes in; the manager surface passes its own gate here rather than
   * relying on the tool entry alone.
   */
  private async recoverMemberInternal(
    request: AgentTeamRecoverMemberRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamRecoverMemberResult> {
    this.requireAccepting()
    options.authorize?.()
    const member = this.requireLedger().getMember(request.memberId)
    if (member === undefined || !this.requireLedger().participatesIn(request.memberId, request.workspaceId)) throw new Error(`unknown Member '${request.memberId}' in workspace '${request.workspaceId}'`)
    this.recovery.stopTracking(request.memberId, 'manual')
    const handle = this.handles.get(request.memberId)
    // A committed renewal or rollover whose retire or activation never finished leaves no live generation (or the retired one still live):
    // recovery finishes that recorded transition rather than restarting a Session the ledger has moved off.
    const stranded = handle === undefined || handle.agent.id !== member.sessionId
    const recordedTransition = this.requireLedger().lastTransitionForMember(request.memberId)
    if (stranded && member.state === 'enabled' && recordedTransition !== undefined) {
      this.ctx.logger.info(`agent-team: finishing the recorded Session transition for ${this.memberScope(request.memberId, recordedTransition.targetSessionId)} previousSession '${recordedTransition.previousSessionId}'`)
      const settled = await this.enqueueLifecycle(request.memberId, async () => {
        await this.finishMemberTransition(request.memberId)
        return this.requireLedger().getMember(request.memberId) ?? member
      })
      return Object.freeze({ status: this.memberStatus(settled) })
    }
    // A live handle on a non-enabled Member is residue of a suspend, archive, or removal whose disposal failed after commit:
    // recovery re-runs that state's effects instead of resuming or rebuilding the stray generation.
    if (member.state !== 'enabled' && handle !== undefined) {
      this.ctx.logger.info(`agent-team: finishing the interrupted ${member.state} cleanup for ${this.memberScope(request.memberId)}`)
      const settled = await this.enqueueLifecycle(request.memberId, async () => {
        await this.convergeMemberEffects(member)
        return this.requireLedger().getMember(request.memberId) ?? member
      })
      return Object.freeze({ status: this.memberStatus(settled) })
    }
    // An orphaned composition cannot be steered: its tools are gone, so a
    // continuation prompt reaches an inert Member. Rebuild the Agent in place.
    if (handle !== undefined && this.ctx.agentPresets.composedPreset(handle.agent.ctx) === undefined) {
      this.ctx.logger.info(`agent-team: rebuilding ${this.memberScope(request.memberId)} after its preset composition was orphaned by a reload`)
      await this.reactivateMember(request.memberId)
      return Object.freeze({ status: this.memberStatus(member) })
    }
    // A failed activation also leaves nothing to steer; re-running it is the
    // only way back. A renewed failure stays non-throwing: the refreshed
    // status carries the activation diagnostic for the sidebar.
    if (handle === undefined) {
      if (member.state !== 'enabled') throw new Error(`Agent Member '${member.handle}' is ${member.state}; only enabled Members can be restarted`)
      this.ctx.logger.info(`agent-team: restarting ${this.memberScope(request.memberId)} after a failed activation`)
      // A refusal stays a deterministic failure the retry reports again; the
      // restart does not heal it.
      await this.reactivateMember(request.memberId)
      return Object.freeze({ status: this.memberStatus(member) })
    }
    this.steerResume(member, this.manualResumeText(), 'operator recovery')
    return Object.freeze({ status: this.memberStatus(member) })
  }

  /**
   * Finish one Member's committed Session transition, whichever half a failure interrupted. Each external effect is derived fresh:
   * retire a generation still live on the old Session, archive the retired Session unless the registry already reports it archived,
   * and activate the target when no live generation runs it. A live handle alone never decides completion; the registry's archive set is the evidence for the archive step.
   *
   * `forkedFrom` marks a planned in-process activation (the caller just retired that Session): its absence tells `activateMember` the Session may never have materialized, so it runs the carried-input replay.
   * Callers must hold the lifecycle queue (or run before other lifecycle work); this method does not re-enter it.
   */
  private async finishMemberTransition(memberId: AgentTeamMemberId, options?: {
    readonly knownSessions?: ReadonlySet<SessionId>
    readonly forkedFrom?: SessionId
    readonly signal?: AbortSignal
    readonly skipColdRecycle?: boolean
  }): Promise<void> {
    const member = this.requireLedger().getMember(memberId)
    if (member === undefined || member.state !== 'enabled') return
    const transition = this.requireLedger().lastTransitionForMember(memberId)
    if (transition === undefined) return
    const live = this.handles.get(memberId)
    if (live !== undefined && live.agent.id !== member.sessionId) {
      await this.retireMemberGeneration(memberId, live, live.agent.id)
    }
    await this.archiveRetiredSession(transition.previousSessionId)
    if (this.handles.get(memberId) === undefined) {
      await this.activateMember(member, {
        ...(options?.knownSessions === undefined ? {} : { knownSessions: options.knownSessions }),
        ...(options?.forkedFrom === undefined ? {} : { forkedFrom: options.forkedFrom }),
        ...(options?.signal === undefined ? {} : { signal: options.signal }),
        ...(options?.skipColdRecycle === true ? { skipColdRecycle: true } : {}),
      })
    }
  }

  /**
   * Converge one Member's external effects onto its durable lifecycle state: the effect table every lifecycle operation runs after commit and startup re-runs for non-enabled Members.
   *
   * - `suspended`: no live handle; the Session and private memory stay.
   * - `archived`: no live handle; the Session is hidden from grouping surfaces; log and private memory stay.
   * - `inactive`: no live handle; the Session is archived and private memory deleted.
   *
   * `enabled` has no entry: its effects belong to the Session transition and activation. Every step is derived from durable state and safe to repeat,
   * so a repeat after a crash runs exactly the owed steps and never a second durable write. Callers must hold the lifecycle queue (or run before other lifecycle work).
   */
  private async convergeMemberEffects(member: AgentTeamAgentMember): Promise<void> {
    if (member.state === 'enabled') return
    await this.disposeMemberSession(member.memberId, member)
    if (member.state === 'archived') {
      if (!this.ctx.workspaceRegistry.archivedSessionIds.includes(member.sessionId)) {
        await this.ctx.workspaceRegistry.archiveSession(member.sessionId)
      }
    } else if (member.state === 'inactive') {
      await this.memberRuntime.cleanupRemovedMember(member)
    }
  }

  /**
   * Retire one Member's previous generation after its durable binding moved
   * onto a new Session id: drop the old handle's transient state, dispose the
   * Agent, and archive the old Session log.
   */
  private async retireMemberGeneration(memberId: AgentTeamMemberId, active: AgentHandle, previousSessionId: SessionId): Promise<void> {
    this.recovery.stopTracking(memberId, 'session-disposed')
    await this.waitLogged('wait-external', { label: this.memberLabel(memberId), sessionId: previousSessionId },
      'for the retired Agent to release its Session write path',
      () => this.disposeWithWakeGuard(active))
    this.handles.delete(memberId)
    this.memberRuntime.forgetMember(memberId)
    this.clearMemberFailure(memberId, 'activation')
    this.clearMemberFailure(memberId, 'compaction')
    this.dropInboxCoverage(memberId)
    // The previous log survives on disk; archiving hides it from every
    // grouping surface so one Member keeps exactly one visible Session.
    await this.waitLogged('wait-external', { label: this.memberLabel(memberId), sessionId: previousSessionId },
      'for the Workspace registry to archive the retired Session',
      () => this.ctx.workspaceRegistry.archiveSession(previousSessionId))
  }

  private isOrdinaryInput(message: UserMessage): boolean {
    return !this.isTeamWake(message) && !isAgentTeamContextSource(message)
  }

  private queuedInputOf(agent: Agent): readonly UserMessage[] {
    return [...agent.inbox.nextTurn, ...agent.inbox.nextStep].filter(message => this.isOrdinaryInput(message))
  }

  private async archiveRetiredSession(sessionId: SessionId): Promise<void> {
    if (!this.ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)) await this.ctx.workspaceRegistry.archiveSession(sessionId)
  }

  /**
   * Execute one prepared generation swap at a true idle boundary: commit the idempotent Host-actor operation, retire the previous generation, activate the fresh Session.
   * The Team Inbox is rederived, never copied; there is no handoff envelope, because a successor told it received one performs the handoff instead of reading its memory.
   */
  private async executeMemberTransition(memberId: AgentTeamMemberId, plan: TeamTransitionPlan): Promise<void> {
    await this.enqueueLifecycle(memberId, async () => {
      this.requireAccepting()
      const stored = this.requireLedger().getMember(memberId)
      if (stored === undefined || stored.state !== 'enabled') throw new Error(`Agent Member '${memberId}' cannot recycle: not enabled`)
      if (stored.sessionId !== plan.previousSessionId) throw new Error(`Agent Member '${stored.handle}' is no longer bound to the recycled Session`)
      const active = this.handles.get(memberId)
      if (active !== undefined) {
        // Public idle status also includes maintenance; whenIdle waits for both.
        await this.waitLogged('wait-turn', { label: stored.handle, sessionId: stored.sessionId },
          'for the turn to converge before the Session transition',
          () => Promise.race([active.agent.whenIdle(), this.shutdown.promise]))
        if (this.runningAgents.has(active.agent.id)) throw new Error(`Agent Member '${stored.handle}' is still running; the recycle must wait for idle`)
        const queued = this.queuedInputOf(active.agent)
        if (queued.length > 0) {
          throw new Error(`the context recycle is deferred: this generation has ${queued.length} queued message(s) that would not survive the switch`)
        }
        // Disposal cancels the Agent's jobs, so a case that would silently
        // discard unfinished or unreported output keeps the old generation.
        const blockingJobs = this.ownedJobsBlockingRecycle(active.agent)
        if (blockingJobs.length > 0) {
          throw new Error(`the context recycle is refused: this Member now owns jobs that would not survive the switch (${blockingJobs.join(', ')})`)
        }
      }
      const commit = (inputFromSeq?: SessionLogOffset) => this.requireLedger().recycleMemberSession({
        requestId: plan.requestId,
        workspaceId: stored.workspaceId,
        memberId,
        previousSessionId: plan.previousSessionId,
        newSessionId: plan.newSessionId,
        actor: agentTeamHostActor(),
        ...(inputFromSeq === undefined ? {} : { inputFromSeq }),
      })
      const recycled = active === undefined ? await commit() : await active.agent.runMaintenance(async () => {
        // Maintenance holds later waking input in the durable inbox until the
        // ledger has recorded where its successor must start replaying.
        const result = await commit(active.agent.session.seq)
        this.retiringAgents.add(active.agent)
        active.agent.cancel({ kind: 'disposed' }, { keepInbox: true })
        return result
      })
      this.emitCommitted(recycled.value.receipt)
      if (active === undefined) await this.archiveRetiredSession(plan.previousSessionId)
      else await this.retireMemberGeneration(memberId, active, plan.previousSessionId)
      // Linear succession: the new Session's lineage parent is the one it
      // replaces. Activation defers the Inbox wake until input replay completes.
      await this.activateMember(recycled.value.member, { forkedFrom: plan.previousSessionId, deferNotify: true })
      const reactivated = this.handles.get(memberId)
      if (reactivated === undefined) {
        throw new Error(`Agent Member '${stored.handle}' failed to activate its next context: ${this.memberFailures.get(memberId)?.activation ?? 'unknown error'}`)
      }
      const notifications = this.requireLedger().notificationFacts(recycled.value.member.memberId)
      if (notifications.length > 0 || this.requireLedger().mainNotificationFacts(recycled.value.member.memberId).length > 0) {
        this.notifyMember(reactivated.agent, {
          kind: 'transition',
          requestId: plan.requestId,
          previousSessionId: plan.previousSessionId,
        })
      }
    })
  }

  private memberLabel(memberId: AgentTeamMemberId): string {
    return this.ledger?.getMember(memberId)?.handle ?? memberId
  }

  /**
   * Run one lifecycle wait and log its class, subject, and duration, so an operator can tell a Member parked on its own turn (`wait-turn`)
   * from one parked on an external service (`wait-external`).
   */
  private async waitLogged<T>(
    stage: 'wait-turn' | 'wait-external',
    subject: { readonly label: string; readonly sessionId: SessionId },
    detail: string,
    wait: () => Promise<T>,
  ): Promise<T> {
    const started = Date.now()
    try {
      return await wait()
    } finally {
      this.ctx.logger.info(`agent-team: member '${subject.label}' session '${subject.sessionId}' stage '${stage}' waited ${Date.now() - started}ms ${detail}`)
    }
  }

  /** Restart sweeps missed periods because attachments are a transient cache, not an archive. */
  private startAttachmentGc(ledger: AgentTeamLedger): void {
    const sweep = async (): Promise<void> => {
      let references: { readonly sequence: number; readonly ids: ReadonlySet<AgentTeamAttachmentId> } | undefined
      try {
        await sweepAttachmentCache(attachmentsRoot(), id => {
          const sequence = ledger.projectionSequence()
          // A sweep can overlap commits; reuse references only while their projection is current.
          if (references?.sequence !== sequence) references = { sequence, ids: ledger.referencedAttachmentIds() }
          return references.ids.has(id)
        }, Date.now())
      } catch (error) {
        this.ctx.logger.warn(`agent-team: attachment cache sweep failed: ${String(error)}`)
      }
    }
    void sweep()
    this.attachmentGcTimer = setInterval(() => { void sweep() }, 24 * 60 * 60 * 1000)
    this.attachmentGcTimer.unref?.()
  }

  private automaticResumeText(): string {
    return 'Your previous turn ended early due to a temporary service error. Please continue the work you were doing before the error.'
  }

  private manualResumeText(): string {
    return 'The operator asked you to resume after the previous turn ended early. Please continue the work you were doing before the error.'
  }

  /**
   * Steer one continuation message into a Member's live session and log the delivery. Throws when no handle exists so the coordinator stops tracking.
   * Appends the inbox snapshot when there is anything new; a steered continuation is queued for the next step, not read.
   */
  private steerResume(member: AgentTeamAgentMember, text: string, trigger: 'automatic recovery' | 'operator recovery'): void {
    const handle = this.handles.get(member.memberId)
    if (handle === undefined) throw new Error(`member '${member.handle}' has no active session`)
    const material = this.requireLedger().notificationSnapshot(member.memberId)
    const notifications = material.threads
    const mainNotifications = material.main
    const memberReminders = material.memberReminders
    // A Member reminder is unread like any other durable fact, so the recovery
    // instruction carries it too: otherwise the reminder would be answered by a
    // notice that never mentioned it, and a one-shot would never fire again.
    const notice = notifications.length === 0 && mainNotifications.length === 0 && memberReminders.length === 0 ? undefined
      : this.notificationText(handle.agent, notifications, member.memberId, mainNotifications, undefined, text, memberReminders,
        material.workers)
    // A queued recovery instruction can answer only the snapshot rendered into it;
    // recomputing coverage when a later fact arrives would claim text it never held.
    const recoveryPlan = notice === undefined ? undefined : this.inboxDeliveryPlan({ notifications, main: mainNotifications,
      memberReminders, deliveredReminders: notice.deliveredReminders, undelivered: notice.undelivered })
    const body = notice === undefined ? text : `${text}\n\n${notice.text}`
    const hint = createUserMessage({
      content: [{ type: 'text', text: body }],
      source: { kind: AGENT_TEAM_PLUGIN_ID, form: 'notice', summary: TEAM_RECOVERY_NOTICE_SUMMARY,
        teamFacts: teamMessageSurface(body, notice?.messages ?? [], notice?.activities ?? []) },
    })
    for (const pending of [...handle.agent.inbox.nextStep, ...handle.agent.inbox.nextTurn]) {
      if (this.isInboxNotice(pending)) this.removeExpectedTeamWake(handle.agent, pending)
    }
    this.trackTeamWake(handle.agent, hint)
    // The occurrences this recovery instruction rendered are the ones its claim
    // consumes, exactly as an Inbox notice's claim does.
    if (notice !== undefined && notice.deliveredReminders.length > 0) {
      this.memberReminderWakes.set(hint.id, { memberId: member.memberId, reminders: notice.deliveredReminders })
    }
    handle.agent.steer(hint)
    if (notice !== undefined && recoveryPlan !== undefined) {
      this.inboxNoticeDeliveries.set(member.memberId, { covered: recoveryPlan.delivered, undelivered: notice.undelivered,
        attempt: this.inboxNoticeDeliveries.get(member.memberId)?.attempt ?? 0 })
    }
    this.ctx.logger.info(`agent-team: ${trigger} continuation steered for ${this.memberScope(member.memberId, handle.agent.session.id)}${notifications.length === 0 && mainNotifications.length === 0 && memberReminders.length === 0 ? '' : ` carrying ${this.notificationIdentity(notifications, mainNotifications, memberReminders)}`}: it is queued for the Member's next step, not yet read by the model`)
  }

  /** Automatic-recovery wakeup; throwing tells the coordinator the target is gone. */
  private injectRecovery(memberId: AgentTeamMemberId): void {
    const handle = this.handles.get(memberId)
    const agent = handle?.agent
    const member = agent !== undefined ? this.memberForAgent(agent) : undefined
    if (agent === undefined || member === undefined || member.state !== 'enabled') throw new Error(`member '${memberId}' cannot be recovered automatically`)
    this.steerResume(member, this.automaticResumeText(), 'automatic recovery')
  }

  /**
   * Human edit of one Member's mutable facts. A live model edit records the new route in the Session log through the public model-selection seam, so no Agent is disposed: disposing an Agent emits session/disposed,
   * which makes the Web Client permanently mark the same Session id unavailable even if Team recreates it.
   */
  @Remote('updateMember')
  async updateMember(request: AgentTeamUpdateMemberRequest): Promise<AgentTeamUpdateMemberResult> {
    const written = await this.updateMemberInternal(request, {})
    // The Human path re-throws a failed live apply (reportApplyFailure is off),
    // so this answer only ever carries the shared effect states.
    return Object.freeze({ receipt: written.receipt, status: written.status, effect: written.effect as AgentTeamMemberEffect })
  }

  /**
   * The one Member-edit path. The route check sits after the idempotency
   * answer, so a replay of a committed edit never fails on a provider registry
   * that moved since. The ledger merges the fields the request leaves absent
   * inside its own serialized section, so a partial edit never writes back an
   * older snapshot. `authorize` is re-run inside that section for the manager
   * surface, and `modelValidated` records that the caller checked the route
   * against the model controller's catalog instead.
   */
  private async updateMemberInternal(
    request: AgentTeamUpdateMemberRequest,
    options: {
      readonly authorize?: () => void
      readonly modelValidated?: boolean
      readonly reportApplyFailure?: boolean
      readonly managerExtraTools?: {
        readonly change: AgentTeamManagerExtraToolsChange
        readonly requestDigest: string
      }
    },
  ): Promise<{ readonly receipt: AgentTeamOperationReceipt; readonly status: AgentTeamAgentMemberStatus; readonly effect: AgentTeamManagerMemberEffect }> {
    return this.enqueueLifecycle(request.memberId, async () => {
      const ledger = this.requireLedger()
      const isReplay = ledger.hasCommitted(request.requestId)
      if (!isReplay && options.modelValidated !== true) await this.assertModelRoute(request.model)
      const { extraToolGrantIds, extraToolServiceSubscriptions, extraToolSettingsFence, ...requestRest } = request
      let grants: ReturnType<AgentTeam['resolveGrantWrite']> | undefined
      let serviceSubs: ReturnType<AgentTeam['resolveServiceSubscriptionWrite']> | undefined
      let expectedSettingsFence: string | undefined
      if (options.managerExtraTools !== undefined) {
        if (!isReplay) {
          const target = ledger.getMember(request.memberId)
          if (target === undefined || target.state === 'archived' || target.state === 'inactive') {
            throw new Error(`cannot update extra tools for unavailable or archived Member '${request.memberId}'`)
          }
          const snapshot = this.extraToolGrantsForClient({})
          const memberSummary = snapshot.members.find(entry => entry.memberId === request.memberId)
          const currentPersonalGrantIds = memberSummary?.personalGrantIds ?? []
          const currentServiceSubscriptions = memberSummary?.serviceSubscriptions ?? []
          const resolved = resolveManagerExtraToolsWrite({
            action: 'update',
            targetMemberRef: request.memberId,
            change: options.managerExtraTools.change,
            currentPersonalGrantIds,
            currentServiceSubscriptions,
            snapshot,
            previews: this.managerExtraToolPreviews,
          })
          expectedSettingsFence = resolved.expectedSettingsFence
          if (resolved.extraToolGrantIds !== undefined) {
            grants = this.resolveGrantWrite(resolved.extraToolGrantIds, false)
          }
          if (resolved.serviceSubscriptions !== undefined) {
            serviceSubs = this.resolveServiceSubscriptionWrite(resolved.serviceSubscriptions, false, currentServiceSubscriptions)
          }
        }
      } else {
        if (extraToolGrantIds !== undefined) {
          grants = this.resolveGrantWrite(extraToolGrantIds, isReplay)
        }
        if (extraToolServiceSubscriptions !== undefined) {
          const target = ledger.getMember(request.memberId)
          const pool = this.extraToolGrantPool()
          const priorSubs = target === undefined ? [] : this.memberServiceSubscriptions(target, this.currentProfileName(), pool.configId)
          serviceSubs = this.resolveServiceSubscriptionWrite(extraToolServiceSubscriptions, isReplay, priorSubs)
        }
      }
      const extraToolGrantScope = grants?.scope ?? serviceSubs?.scope
      const commitAuthorize = this.authorizeExtraToolWrite(options.authorize, isReplay,
        expectedSettingsFence ?? extraToolSettingsFence, serviceSubs !== undefined, grants?.grantIds)
      const result = await this.serializeExtraToolWrite(() => ledger.updateMember({
        ...requestRest,
        ...(extraToolGrantScope === undefined ? {} : {
          extraToolGrantScope,
          ...(grants === undefined ? {} : { extraToolGrantIds: grants.grantIds }),
          ...(serviceSubs === undefined ? {} : { extraToolServiceSubscriptions: serviceSubs.serviceSubscriptions }),
        }),
        ...(options.managerExtraTools === undefined ? {} : { managerExtraToolsRequestDigest: options.managerExtraTools.requestDigest }),
        actor: agentTeamHumanActor(),
      },
        commitAuthorize === undefined ? {} : { authorize: commitAuthorize }))
      if (result.committed) this.emitCommitted(result.value.receipt)
      // A replayed request resolves to the member as it was at its own commit; driving the runtime from that history would let a late retry roll back a newer configuration.
      // Apply and report the currently accepted member instead (lifecycle calls serialize).
      const current = ledger.getMember(request.memberId)
      if (current === undefined) throw new Error(`Agent Member '${request.memberId}' no longer exists`)
      let effect: AgentTeamManagerMemberEffect
      try {
        effect = await this.applyMemberEditEffects(request.memberId, current, result.value.receipt, request.requestId)
      } catch (error) {
        // The manager surface answers a committed write whose live apply failed
        // with the stage named; the Member's own diagnostic carries the reason.
        if (options.reportApplyFailure !== true) throw error
        effect = error instanceof MemberModelApplyError ? 'failed:model-apply' : 'failed:capability-apply'
      }
      return Object.freeze({ receipt: result.value.receipt, status: this.memberStatus(current), effect })
    })
  }

  /**
   * Drive one committed Member edit's runtime effects from the record as it
   * stands now, never from the request's history: a replayed request resolves
   * to the Member as it was at its own commit, and driving the runtime from
   * that history would let a late retry roll back a newer configuration.
   *
   * Returns how far the stored configuration reached the live generation. An
   * apply failure is recorded as the Member's own diagnostic and re-thrown: the
   * Human Remote reports it as a rejection, while the manager surface answers
   * the committed write with the failure named.
   */
  private async applyMemberEditEffects(
    memberId: AgentTeamMemberId,
    current: AgentTeamAgentMember,
    receipt: AgentTeamOperationReceipt,
    requestId: AgentTeamRequestId,
  ): Promise<AgentTeamMemberEffect> {
    const active = this.handles.get(memberId)
    if (active === undefined) return 'deferred:no-live-handle'
    let effect: AgentTeamMemberEffect = 'already-applied'
    // The stored route against the route the live generation actually runs, not
    // against the record this request started from: a replayed edit whose apply
    // failed still owes that effect, while a route the ledger no longer names is
    // never re-applied by replaying an older patch.
    const wanted = current.model ?? this.ctx.agentDefaultModel.currentSelection()
    const live = active.agent.model.current()
    if (live === undefined || live.provider !== wanted.provider || live.model !== wanted.model) {
      try {
        // The public model-selection seam records the new route in the Session log: the current turn keeps its fixed route and the next step picks this one up, so no Agent disposal is needed.
        active.agent.model.select(wanted)
      } catch (error) {
        this.recordApplyFailure(current.memberId, 'model-apply', active, receipt, requestId, error)
        throw new MemberModelApplyError(error)
      }
      // The stored route just became the live one: an escalation pinned to the
      // old route's paused summaries no longer names this generation.
      this.clearUnreachableCompaction(memberId)
      effect = 'applied'
    }
    // The live route now runs the stored one, so a failure recorded by an
    // earlier attempt is retired whether this call applied it or found it in force.
    this.clearMemberFailure(current.memberId, 'modelApply')
    const currentExtraGrants = this.resolveMemberExtraToolGrants(current)
    const needsPolicyApply = !this.memberRuntime.toolPolicy.appliedCapabilitiesMatch(current.memberId, current.capabilities)
      || !this.memberRuntime.toolPolicy.appliedExtraGrantsMatch(current.memberId, currentExtraGrants)
    if (needsPolicyApply) {
      try {
        effect = await this.applyCapabilityEdit(active, current)
      } catch (error) {
        this.recordApplyFailure(current.memberId, 'capability-apply', active, receipt, requestId, error)
        throw new MemberCapabilityApplyError(error)
      }
    }
    // The failure slot exists to bridge the gap until the stored intent is
    // actually in force; an already-applied row retires a stale one too.
    if (this.memberRuntime.toolPolicy.appliedCapabilitiesMatch(current.memberId, current.capabilities)) {
      this.clearMemberFailure(current.memberId, 'capabilityApply')
    }
    return effect
  }

  /**
   * Record one post-commit apply failure as the Member's own diagnostic: the
   * class names the stage that failed, and the detail carries the correlation
   * the Human and the manager both read.
   */
  private recordApplyFailure(
    memberId: AgentTeamMemberId,
    stage: 'model-apply' | 'capability-apply',
    active: AgentHandle,
    receipt: AgentTeamOperationReceipt,
    requestId: AgentTeamRequestId,
    error: unknown,
  ): void {
    const message = error instanceof Error ? error.message : String(error)
    const diagnostic: AgentTeamMemberDiagnostic = Object.freeze({
      class: stage,
      sessionId: active.agent.session.id,
      detail: `requestId=${requestId} operationId=${receipt.operationId} stage=${stage} error=${message}`,
    })
    this.setMemberFailure(memberId, stage === 'model-apply' ? 'modelApply' : 'capabilityApply', diagnostic)
    this.ctx.logger.warn(`agent-team: ${stage} failed for member '${this.memberLabel(memberId)}' session '${active.agent.session.id}' requestId '${requestId}' operationId '${receipt.operationId}': ${message}`)
  }

  /**
   * Live-apply a capability edit at a turn boundary: the current turn keeps its schemas and catalog; once idle, the next step recomputes them
   * from the new restriction and selection, with the same Session and history. Suspend/remove during the wait cancels the swap.
   */
  private async applyCapabilityEdit(active: AgentHandle, stored: AgentTeamAgentMember): Promise<'applied' | 'deferred:generation-changed'> {
    const memberId = stored.memberId
    const started = Date.now()
    let boundary = await this.memberRuntime.awaitTurnBoundary(active)
    // A new turn can start after the boundary resolves but before this
    // continuation. Apply only once the Member is still idle immediately
    // before the synchronous swap, preserving that turn's frozen grants.
    while (this.accepting && this.handles.get(memberId) === active && this.runningAgents.has(active.agent.id)) {
      boundary = await this.memberRuntime.awaitTurnBoundary(active)
    }
    if (boundary === 'waited') {
      // Only real waits are logged: an edit applied to an already-idle Member
      // spends no time here and would only add noise.
      this.ctx.logger.info(`agent-team: member '${stored.handle}' session '${stored.sessionId}' stage 'wait-turn' waited ${Date.now() - started}ms for its turn boundary before applying the stored configuration`)
    }
    // Shutdown releases boundary waits before disposing the active handles;
    // it must not install another observer or apply to that retiring scope.
    if (!this.accepting || this.generationSwappedDuringWait(memberId, active, boundary)) return 'deferred:generation-changed'
    const extraGrants = this.resolveMemberExtraToolGrants(stored)
    this.memberRuntime.toolPolicy.reapplyMemberToolPolicy(stored, this.workerEnabled(), extraGrants)
    this.memberRuntime.swapSkillSelection(memberId, stored.capabilities?.skills?.allow)
    this.memberRuntime.toolPolicy.recordAppliedCapabilities(memberId, stored.capabilities, extraGrants)
    return 'applied'
  }

  /**
   * Whether this Member's live handle was replaced while `applyCapabilityEdit` waited for the turn boundary (suspend, removal, restart),
   * so the queued edit must not apply to the generation it originally targeted.
   */
  private generationSwappedDuringWait(memberId: AgentTeamMemberId, waitedOn: AgentHandle, boundary: TurnBoundary): boolean {
    return boundary === 'waited' && this.handles.get(memberId) !== waitedOn
  }

  /** Irreversibly remove one Member, archive its Session, and delete its private namespace. */
  async removeMember(request: AgentTeamRemoveMemberRequest): Promise<AgentTeamRemoveMemberResult> {
    return this.enqueueLifecycle(request.memberId, async () => {
      const result = await this.requireLedger().removeMember({ ...request, actor: agentTeamHumanActor() })
      if (result.committed) this.emitCommitted(result.value.receipt)
      await this.convergeMemberEffects(result.value.member)
      await removeMemberAvatar(request.memberId).catch((error: unknown) => {
        this.ctx.logger.warn(`agent-team: could not remove avatar for deleted Member '${request.memberId}': ${failureMessage(error)}`)
      })
      return result.value
    })
  }

  /**
   * Archive one Member: commit the archival, dispose its live session (private memory and the Session log stay on disk),
   * and archive the Session from every grouping surface. All active Claims release and the Member's Attention clears.
   */
  @Remote('archiveMember')
  async archiveMember(request: AgentTeamArchiveMemberRequest): Promise<AgentTeamArchiveMemberResult> {
    return this.archiveMemberInternal(request, {})
  }

  /** The one archival path; see `createProjectInternal` for the `authorize` seam. */
  private async archiveMemberInternal(
    request: AgentTeamArchiveMemberRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamArchiveMemberResult> {
    return this.enqueueLifecycle(request.memberId, async () => {
      const ledger = this.requireLedger()
      const result = await ledger.archiveMember({ ...request, actor: agentTeamHumanActor() },
        options.authorize === undefined ? {} : { authorize: options.authorize })
      if (result.committed) this.emitCommitted(result.value.receipt)
      // A replayed archive answers and converges the row as it stands: the
      // operation's own record is history, and a later resume owns the runtime.
      const current = ledger.getMember(request.memberId) ?? result.value.member
      await this.convergeMemberEffects(current)
      return Object.freeze({ ...result.value, member: current })
    })
  }

  @Remote('changeTask')
  async changeTask(request: AgentTeamTaskRequest): Promise<AgentTeamTaskResult> {
    const result = await this.changeTaskAs(this.humanCall(request.workspaceId), request)
    return result.value
  }

  @Remote('promoteThread')
  async promoteThread(request: AgentTeamPromoteThreadRequest): Promise<AgentTeamPromoteThreadResult> {
    return this.promoteThreadAs(this.humanCall(request.workspaceId), request)
  }

  /**
   * Human-only Task responsibility transfer. It shares the ledger path, the request/result contract, and the
   * authority rules with `transferTaskForAgent`: the Host decides whether the actor may move this Task and whether
   * the target is a legal accountable, so the Client offers targets without re-implementing either judgement. From
   * rules version 3 a target need only take part in the Project, so following the Thread is offered by the dialog
   * rather than required by the Host.
   */
  @Remote('transferTask')
  async transferTask(request: AgentTeamTransferTaskRequest): Promise<AgentTeamTransferTaskResult> {
    return this.transferTaskAs(this.humanCall(request.workspaceId), request)
  }

  /** Human-only Workspace participation grant; a pure relation — no Session moves. */
  @Remote('joinWorkspace')
  async joinWorkspace(request: AgentTeamJoinWorkspaceRequest): Promise<AgentTeamJoinWorkspaceResult> {
    return this.joinWorkspaceInternal(request, {})
  }

  /** The one participation-grant path; see `createProjectInternal` for the `authorize` seam. */
  private async joinWorkspaceInternal(
    request: AgentTeamJoinWorkspaceRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamJoinWorkspaceResult> {
    const actor = this.humanCall(request.workspaceId)
    const result = await this.requireLedger().joinWorkspace({ ...request, actor },
      options.authorize === undefined ? {} : { authorize: options.authorize })
    return this.committedValue(result)
  }

  /** Human-only Workspace participation withdrawal and Workspace-scoped cleanup. */
  @Remote('leaveWorkspace')
  async leaveWorkspace(request: AgentTeamLeaveWorkspaceRequest): Promise<AgentTeamLeaveWorkspaceResult> {
    return this.leaveWorkspaceInternal(request, {})
  }

  /** The one participation-withdrawal path; see `createProjectInternal` for the `authorize` seam. */
  private async leaveWorkspaceInternal(
    request: AgentTeamLeaveWorkspaceRequest,
    options: { readonly authorize?: () => void },
  ): Promise<AgentTeamLeaveWorkspaceResult> {
    const actor = this.humanCall(request.workspaceId)
    const result = await this.requireLedger().leaveWorkspace({ ...request, actor },
      options.authorize === undefined ? {} : { authorize: options.authorize })
    return this.committedValue(result)
  }

  /** Human top-level start of a discussion or Task Thread. */
  @Remote('startThread')
  async startThread(request: AgentTeamStartThreadRequest): Promise<AgentTeamStartThreadResult> {
    return this.startThreadAs(this.humanCall(request.workspaceId), request)
  }

  /** Human Main stream Message. Unread Main stream entries come back as a typed outcome. */
  @Remote('postMainMessage')
  async postMainMessage(request: AgentTeamPostMainMessageRequest): Promise<AgentTeamPostMainMessageResult> {
    return this.postMainMessageAs(this.humanCall(request.workspaceId), request)
  }

  /** Human's durable, atomically acknowledged Main stream read. */
  @Remote('readMainStream')
  async readMainStream(request: AgentTeamMainStreamReadRequest): Promise<AgentTeamMainStreamReadResult> {
    return this.readMainStreamAs(this.humanCall(request.workspaceId), request)
  }

  /** Human's non-mutating Main stream page with the Human's own unread standing. */
  @Remote('mainStreamHistory')
  mainStreamHistory(request: AgentTeamMainStreamHistoryRequest): AgentTeamMainStreamHistory {
    this.requireWorkspace(request.workspaceId)
    return this.mainStreamHistoryAs(agentTeamHumanActor(), request)
  }

  /**
   * Resolve uploaded ids and agent-supplied absolute paths into one attachment metadata list. All paths are validated before anything is copied,
   * so one rejection leaves the cache untouched; each copy takes a request-derived id, so a retry converges instead of writing an orphan.
   * An Agent caller names files only inside its own working directory and only while its enforced tools include a file reader:
   * a Member without one may not hand the Host an arbitrary file read it does not hold itself.
   */
  private async resolveMessageAttachments(
    request: { readonly requestId: AgentTeamRequestId; readonly attachments?: readonly AgentTeamAttachmentId[] | undefined; readonly attachmentPaths?: readonly string[] | undefined },
    actor: AgentTeamHumanActor | AgentTeamMemberActor,
    agent: Agent | undefined,
  ): Promise<readonly AgentTeamMessageAttachment[]> {
    const fromPaths: AgentTeamMessageAttachment[] = []
    if (request.attachmentPaths !== undefined && request.attachmentPaths.length > 0) {
      let cwd: string | undefined
      if (actor.kind === 'member') {
        if (!this.memberRuntime.toolPolicy.enforcesFileReadTool(actor.memberId)) {
          const allowed = `${FILE_READ_TOOL_NAMES.slice(0, -1).join(', ')}, or ${FILE_READ_TOOL_NAMES.at(-1)}`
          throw new Error(`reading a file into an attachment runs the Host's file access, and this Member has no ${allowed} tool (attachment_read_required); drop the attachments parameter or send it through the Human Web Client`)
        }
        const workingDirectory = agent?.ctx.get('workingDirectory') as { get(session: Agent['session']): string | undefined } | undefined
        cwd = agent === undefined ? undefined : workingDirectory?.get(agent.session)
        if (cwd === undefined) throw new Error('this Session has no working directory, so an attachment path cannot be resolved')
      }
      const resolved: string[] = []
      for (const absolutePath of request.attachmentPaths) resolved.push(await validatePathAttachment(absolutePath, cwd))
      for (const [index, absolutePath] of request.attachmentPaths.entries()) {
        fromPaths.push(Object.freeze(await copyPathAttachment(attachmentsRoot(), absolutePath, pathAttachmentId(request.requestId, index), request.requestId, resolved[index]!)))
      }
    }
    return [...fromPaths, ...await this.prepareAttachments(request.attachments)]
  }

  private async prepareAttachments(requested?: readonly AgentTeamAttachmentId[]): Promise<readonly AgentTeamMessageAttachment[]> {
    if (requested === undefined || requested.length === 0) return []
    const metadata: AgentTeamMessageAttachment[] = []
    for (const attachmentId of requested) {
      const outcome = await readAttachment(attachmentsRoot(), attachmentId)
      if (outcome.kind === 'missing') throw new Error(`attachment '${attachmentId}' is not in the upload cache`)
      const stored = outcome.attachment
      metadata.push(Object.freeze({ attachmentId, name: stored.name, byteSize: stored.byteSize, mediaType: stored.mediaType }))
    }
    return metadata
  }

  /**
   * Derive the stored body: one machine-facing `[attachment] <absolute path>`
   * line per attachment appended to the member-facing text.
   */
  private appendAttachmentLines(body: string, metadata: readonly AgentTeamMessageAttachment[]): string {
    const trimmed = body.trim()
    if (metadata.length === 0) return trimmed
    const lines = metadata.map(attachment => `[attachment] ${attachmentPayloadPath(attachment.attachmentId, attachment.name)}`)
    return `${trimmed}\n${lines.join('\n')}`
  }

  /**
   * Upload one composer attachment into the cache; bytes are immutable once
   * written. The requestId is the idempotency key: a retried upload derives
   * the same cache id and replays the original result, while reusing that key
   * for a different payload is refused as a request collision.
   */
  @Remote('putAttachment')
  async putAttachment(request: AgentTeamPutAttachmentRequest): Promise<AgentTeamPutAttachmentResult> {
    this.requireAccepting()
    this.requireWorkspace(request.workspaceId)
    const bytes = Buffer.from(request.bytesBase64, 'base64')
    if (bytes.byteLength === 0) throw new Error('attachment must not be empty')
    if (bytes.byteLength > ATTACHMENT_MAX_BYTES) throw new Error(`attachment exceeds the ${ATTACHMENT_MAX_BYTES} byte limit`)
    const mediaType = sanitizeMediaType(request.mediaType)
    return Object.freeze(await writeRequestScopedAttachment(attachmentsRoot(), request.requestId, request.name, mediaType, bytes))
  }

  /**
   * Read one cached attachment back for client display. A gone entry is the
   * one expected failure on this path, so it carries the stable
   * `team/attachment-not-found` code the Client branches on; anything else
   * (unreadable metadata, filesystem trouble) stays an unknown Host error.
   */
  @Remote('getAttachment')
  async getAttachment(request: AgentTeamGetAttachmentRequest): Promise<AgentTeamGetAttachmentResult> {
    const outcome = await readAttachment(attachmentsRoot(), request.attachmentId)
    if (outcome.kind === 'missing') throw new RemoteError('team/attachment-not-found', `attachment '${request.attachmentId}' is no longer cached`, { attachmentId: request.attachmentId })
    const stored = outcome.attachment
    return Object.freeze({ name: stored.name, mediaType: stored.mediaType, byteSize: stored.byteSize, bytesBase64: stored.bytes.toString('base64') })
  }

  /**
   * Resolve one cached attachment's absolute payload path without exposing the cache root to the Client.
   * @param attachmentId - cached attachment identity.
   * @returns the verified payload path.
   * @throws RemoteError when the entry is absent.
   */
  private async attachmentPayloadForRead(attachmentId: AgentTeamAttachmentId): Promise<string> {
    const outcome = await readAttachment(attachmentsRoot(), attachmentId)
    if (outcome.kind === 'missing') throw new RemoteError('team/attachment-not-found', `attachment '${attachmentId}' is no longer cached`, { attachmentId })
    return attachmentPayloadPath(attachmentId, outcome.attachment.name)
  }

  /**
   * Open or reveal one cached attachment through the serving desktop's own file associations.
   * The path comes from the verified cache entry, never from the caller, so this cannot open an arbitrary Host file.
   * @param request - attachment identity plus the native action and optional handler id.
   * @returns whether a desktop opener was available; a failed open rejects.
   */
  @Remote('openAttachment')
  async openAttachment(request: AgentTeamOpenAttachmentRequest): Promise<AgentTeamOpenAttachmentResult> {
    const path = await this.attachmentPayloadForRead(request.attachmentId)
    if (!canOpenNativePath()) return { opened: false }
    const signal = AbortSignal.timeout(30_000)
    if (request.action === 'reveal') await revealNativePath(path, signal)
    else if (request.application === undefined) await openNativePath(path, signal)
    else await openNativeFileApplication(path, request.application, signal)
    return { opened: true }
  }

  /**
   * List the handlers the serving desktop currently registers for one cached attachment.
   * @param request - attachment identity.
   * @returns handler metadata in OS preference order; empty when no desktop is reachable.
   */
  @Remote('attachmentApplications')
  async attachmentApplications(request: AgentTeamAttachmentApplicationsRequest): Promise<readonly AgentTeamAttachmentApplication[]> {
    const path = await this.attachmentPayloadForRead(request.attachmentId)
    if (!canOpenNativePath()) return []
    return await nativeFileApplications(path, AbortSignal.timeout(30_000))
  }

  /**
   * Local environment check for the settings page: which DSH line this Host runs against and whether it is inside this bundle's declared range.
   * Human-scoped and read-only; the verdict comes from the Harness's own compatibility evaluator.
   *
   * The wire type and `EnvironmentReport` keep separate field lists on purpose: the contract states every fact as optional because a Transport may withhold any,
   * while the report is stricter. This assignment is where the compiler holds them together.
   */
  @Remote('environment')
  environmentForClient(_request: AgentTeamEnvironmentRequest): AgentTeamEnvironmentResult {
    return Object.freeze(reportEnvironment())
  }

  /**
   * Foreign global and live Member-scoped tool names a Human could grant.
   * Known and activated preset baselines and protected names are absent;
   * discovery reads from the independent `teamRegistrations` view so
   * per-Member declaration filtering never hides own-scope registrations.
   */
  @Remote('toolCatalog')
  toolCatalogForClient(_request: AgentTeamToolCatalogRequest): AgentTeamToolCatalogResult {
    const registrations = teamRegistrations(this.ctx)
    const scoped = [...this.handles.values()].flatMap((handle) => {
      const scope = scopeOf(handle.agent.ctx)
      return scope === undefined ? [] : registrations.getAll(scope)
    })
    const baseline = this.memberRuntime.toolPolicy.baselineToolNames()
    // The loader is derived from approved children. Offering it independently
    // would expose a useless grant even when none of its children were approved.
    const loaders = new Set([...this.mcpDiscovery.knownServerNames(this.extraToolGrantPool())]
      .map(server => publicToolName(server, MCP_LOADER_RAW_NAME)))
    const names = [...new Set([...registrations.getAll(), ...scoped]
      .filter(tool => !isMcpLoaderNameOrDefinition(tool.name, tool))
      .map(tool => tool.name)
      .filter(name => !loaders.has(name) && !baseline.has(name) && isExtraToolGrantCandidate(name)
        && extraToolGrantsFrom([name]) !== undefined))]
      .sort((left, right) => left < right ? -1 : left > right ? 1 : 0)
    return Object.freeze({ names: Object.freeze(names) })
  }

  /** Member changes live in the ledger, independently of the settings revision. */
  private grantPreview(pool: ExtraToolGrantPoolConfig, profileName: string | undefined) {
    const assignable = new Set(pool.grants.filter(grant => grant.scope === 'member' && this.activeExtraToolGrant(pool, grant)).map(grant => grant.grantId))
    const ledger = this.ledger
    const subscribersByServiceId = new Map<string, AgentTeamMemberId[]>()
    const activeServiceIds = new Set((pool.services ?? []).filter(svc => svc.retiredRevision === undefined).map(svc => svc.serviceId))
    const members: AgentTeamExtraToolMemberSummary[] = ledger === undefined
      ? []
      : ledger.listMembers()
        .filter((member): member is AgentTeamAgentMember & { readonly state: 'enabled' | 'suspended' } =>
          member.state === 'enabled' || member.state === 'suspended')
        .map(member => {
          const personalGrantIds = this.personalGrantIds(member, profileName, pool.configId, assignable)
          const {
            serviceSubscriptions,
            subscribedGrantIds,
            pendingReapprovalGrantIds,
          } = this.resolveMemberSubscriptionGrants(member, pool, profileName, personalGrantIds)
          for (const sub of serviceSubscriptions) {
            if (!activeServiceIds.has(sub.serviceId)) continue
            const list = subscribersByServiceId.get(sub.serviceId)
            if (list === undefined) subscribersByServiceId.set(sub.serviceId, [member.memberId])
            else list.push(member.memberId)
          }
          return Object.freeze({
            memberId: member.memberId,
            handle: member.handle,
            state: member.state,
            workspaceId: member.workspaceId,
            workspaceIds: ledger.workspacesOf(member.memberId),
            personalGrantIds,
            ...(serviceSubscriptions.length === 0 ? {} : { serviceSubscriptions }),
            ...(subscribedGrantIds.length === 0 ? {} : { subscribedGrantIds }),
            ...(pendingReapprovalGrantIds.length === 0 ? {} : { pendingReapprovalGrantIds }),
          })
        })
    for (const [serviceId, list] of subscribersByServiceId) {
      subscribersByServiceId.set(serviceId, [...list].sort())
    }
    const digest = createHash('sha256').update(JSON.stringify([profileName, pool.configId, pool.nextRevision, members])).digest('base64url')
    return { members, subscribersByServiceId, nonce: this.humanProfileHostFence + '.' + digest }
  }

  /**
   * Host-authoritative overview of this profile's extra tool grants (legacy #82
   * shared + #163 scoped pool), discovery catalog, and non-archived Members.
   * Reusable by both Web settings and Manager read tools.
   */
  @Remote('extraToolGrants')
  extraToolGrantsForClient(_request: AgentTeamExtraToolGrantsRequest): AgentTeamExtraToolGrantsResult {
    const profileName = this.currentProfileName()
    const pool = this.extraToolGrantPool()
    const { members, subscribersByServiceId, nonce } = this.grantPreview(pool, profileName)
    const settingsFence = this.humanProfileSettingsFence(nonce)
    const writable = settingsFence !== undefined
    const legacy = this.extraToolGrants()
    const catalog = this.toolCatalogForClient({}).names
    const catalogSet = new Set(catalog)
    const registrations = teamRegistrations(this.ctx)
    const baseline = this.memberRuntime.toolPolicy.baselineToolNames()
    const assignedByGrantId = new Map<string, Set<AgentTeamMemberId>>()
    for (const member of members) {
      for (const grantId of [...member.personalGrantIds, ...(member.subscribedGrantIds ?? [])]) {
        let set = assignedByGrantId.get(grantId)
        if (set === undefined) {
          set = new Set()
          assignedByGrantId.set(grantId, set)
        }
        set.add(member.memberId)
      }
    }
    const poolNames = new Set(pool.grants.map(entry => entry.name))
    const grantViews: AgentTeamExtraToolGrantView[] = []
    for (const name of legacy) {
      if (poolNames.has(name)) continue
      grantViews.push(Object.freeze({
        name,
        source: 'legacy-shared' as const,
        registered: catalogSet.has(name),
        isBaseline: baseline.has(name),
        assignedMemberIds: Object.freeze([]),
      }))
    }
    for (const entry of pool.grants) {
      const attribution = resolveVerifiedGrantAttribution(pool, entry)
      const loader = attribution && registrations.get(publicToolName(attribution.serverName, MCP_LOADER_RAW_NAME))
      const onDemand = attribution && !attribution.serviceRetired && (loader === undefined
        ? registrations.get(entry.name) !== undefined
        : isNativeMcpLoaderForServer(loader, attribution.serverName))
      grantViews.push(Object.freeze({
        name: entry.name,
        source: entry.scope === 'shared' ? 'pool-shared' as const : 'pool-member' as const,
        grantId: entry.grantId,
        approvedRevision: entry.approvedRevision,
        registered: catalogSet.has(entry.name),
        isBaseline: baseline.has(entry.name),
        assignedMemberIds: entry.scope === 'member'
          ? Object.freeze([...(assignedByGrantId.get(entry.grantId) ?? [])].sort())
          : Object.freeze([]),
        ...(entry.serviceId === undefined ? {} : { serviceId: entry.serviceId }),
        ...(attribution === undefined ? {} : {
          serverName: attribution.serverName,
          ...(onDemand ? { onDemand: true } : {}),
          ...(attribution.serviceRetired ? { serviceRetired: true } : {}),
        }),
        ...(entry.rawName === undefined ? {} : { rawName: entry.rawName }),
      }))
    }
    grantViews.sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0)
    const mcpManagerAvailable = this.mcpDiscovery.isAvailable()
    const mcpServers = this.mcpDiscovery.listServers(pool, baseline, subscribersByServiceId)
    const mcpServices = this.mcpDiscovery.listServices(pool)
    return Object.freeze({
      ...(settingsFence === undefined ? {} : { settingsFence }),
      writable,
      profileScopeAvailable: profileName !== undefined,
      ...(profileName === undefined ? {} : { profileName }),
      configId: pool.configId,
      poolRevision: pool.nextRevision,
      catalog,
      grants: Object.freeze(grantViews),
      members: Object.freeze(members),
      mcpManagerAvailable,
      mcpServers,
      mcpServices,
    })
  }

  /**
   * Explicit Human-triggered probe of one managed MCP server. Never runs
   * automatically on page load or Manager queries, and failure or truncation
   * never revokes existing approvals.
   */
  @Remote('probeMcpServer')
  async probeMcpServer(request: AgentTeamProbeMcpServerRequest): Promise<AgentTeamProbeMcpServerResult> {
    this.requireAccepting()
    const serverName = request.serverName
    if (typeof serverName !== 'string' || serverName.length === 0) {
      throw new RemoteError('gateway/bad-request', 'MCP serverName must be a non-empty string', {})
    }
    const pool = this.extraToolGrantPool()
    const baseline = this.memberRuntime.toolPolicy.baselineToolNames()
    const { subscribersByServiceId } = this.grantPreview(pool, this.currentProfileName())
    try {
      const server = await this.mcpDiscovery.probeServer(serverName, pool, baseline, undefined, subscribersByServiceId)
      return Object.freeze({
        server,
        grants: this.extraToolGrantsForClient({}),
      })
    } catch (error) {
      throw new RemoteError('gateway/bad-request', failureMessage(error), {})
    }
  }

  /**
   * Human-only Remote write for profile extra tool grants. Enforces settings
   * revision fencing, protected/baseline checks, no dual-write between legacy
   * and pool, brand-new never-reused approval IDs, and the two-phase ledger
   * staging protocol when converting shared grants to per-member assignments.
   */
  @Remote('mutateExtraToolGrants')
  async mutateExtraToolGrants(request: AgentTeamMutateExtraToolGrantsRequest): Promise<AgentTeamMutateExtraToolGrantsResult> {
    return this.serializeExtraToolWrite(() => this.commitExtraToolGrants(request))
  }

  private async commitExtraToolGrants(request: AgentTeamMutateExtraToolGrantsRequest): Promise<AgentTeamMutateExtraToolGrantsResult> {
    this.requireAccepting()
    const legacy = this.extraToolGrants()
    const pool = this.extraToolGrantPool()
    const verifyPreview = () => this.humanProfileWriteRevision(request.expectedFence, this.grantPreview(pool, this.currentProfileName()).nonce)
    const expectedRevision = verifyPreview()
    const baseline = this.memberRuntime.toolPolicy.baselineToolNames()
    const action = request.action
    const existingServices = pool.services

    const withHistory = (
      base: Readonly<Record<string, ExtraToolGrantNameHistory>>,
      toolName: string,
      patch: ExtraToolGrantNameHistory,
    ): Record<string, ExtraToolGrantNameHistory> => ({
      ...base,
      [toolName]: {
        ...(base[toolName] ?? {}),
        ...patch,
      },
    })

    if (action.kind === 'retire-service') {
      if (typeof action.serviceId !== 'string' || action.serviceId.length === 0) {
        throw new RemoteError('gateway/bad-request', 'MCP serviceId must be a non-empty string', {})
      }
      const retiredRevision = pool.nextRevision + 1
      const nextServices = retireServiceId(pool, action.serviceId, retiredRevision)
      if (nextServices === undefined) {
        throw new RemoteError('gateway/bad-request', `MCP service '${action.serviceId}' is unknown or already retired`, {})
      }
      const nextPool: ExtraToolGrantPoolConfig = {
        version: EXTRA_TOOL_GRANT_POOL_VERSION,
        configId: pool.configId || randomUUID(),
        nextRevision: retiredRevision,
        grants: [...pool.grants],
        history: pool.history,
        services: nextServices,
      }
      await this.mutateHumanProfile([{ op: 'set', path: [EXTRA_TOOL_GRANT_POOL_FIELD], value: nextPool }], expectedRevision)
      this.mcpDiscovery.invalidateServer(nextServices.find(service => service.serviceId === action.serviceId)!.serverName)
      this.refreshLiveMemberExtraToolPolicies()
      return Object.freeze({ ...this.extraToolGrantsForClient({}), serviceId: action.serviceId })
    }

    const name = action.name
    if (typeof name !== 'string' || name.length === 0) {
      throw new RemoteError('gateway/bad-request', 'extra tool grant name must be a non-empty string', {})
    }

    if (action.kind === 'confirm-attribution') {
      const existing = pool.grants.find(entry => entry.name === name)
      if (existing === undefined) {
        throw new RemoteError('gateway/bad-request', `tool '${name}' is not currently in this profile's grant pool`, {})
      }
      const verified = this.mcpDiscovery.verifyHumanAttribution(action.serverName, action.rawName, name, baseline)
      if (!verified.ok) {
        throw new RemoteError('settings/rejected', verified.reason, { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
      }
      const nextRevision = pool.nextRevision + 1
      const { serviceId, services } = resolveOrMintServiceId(pool, verified.serverName, nextRevision)
      const changingService = existing.serviceId !== undefined && existing.serviceId !== serviceId
      const grantId = changingService ? `grant:${randomUUID()}` : existing.grantId
      const nextEntry: ExtraToolGrantEntry = {
        grantId,
        name,
        scope: existing.scope,
        approvedRevision: nextRevision,
        serviceId,
        rawName: verified.rawName,
      }
      const nextPool: ExtraToolGrantPoolConfig = {
        version: EXTRA_TOOL_GRANT_POOL_VERSION,
        configId: pool.configId || randomUUID(),
        nextRevision,
        grants: [...pool.grants.filter(entry => entry.name !== name), nextEntry],
        history: withHistory(pool.history, name, { lastApprovedRevision: nextRevision, lastGrantId: grantId }),
        services,
      }
      await this.mutateHumanProfile([{ op: 'set', path: [EXTRA_TOOL_GRANT_POOL_FIELD], value: nextPool }], expectedRevision)
      this.refreshLiveMemberExtraToolPolicies()
      return Object.freeze({
        ...this.extraToolGrantsForClient({}),
        ...(changingService ? { mintedGrantId: grantId } : {}),
        serviceId,
      })
    }

    if (action.kind === 'approve') {
      const scope = action.scope ?? 'member'
      if (scope !== 'member' && scope !== 'shared') {
        throw new RemoteError('gateway/bad-request', 'extra tool grant scope must be "member" or "shared"', {})
      }
      if (!isScopedExtraToolGrantCandidate(name, baseline)) {
        throw new RemoteError('settings/rejected', `tool '${name}' is protected or part of the Member preset baseline and cannot be added as an extra grant`, { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
      }
      if (scope === 'member' && this.currentProfileName() === undefined) {
        throw new RemoteError('settings/rejected', 'cannot approve per-member extra tools without a confirmed profile context', { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
      }
      if (legacy.includes(name) || pool.grants.some(entry => entry.name === name)) {
        throw new RemoteError('settings/rejected', `tool '${name}' is already approved in this profile`, { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
      }
      const configId = pool.configId || randomUUID()
      const approvedRevision = pool.nextRevision + 1
      const grantId = `grant:${randomUUID()}`
      let serviceId: string | undefined
      let rawName: string | undefined
      let nextServices = existingServices
      if (action.mcp !== undefined) {
        const verified = this.mcpDiscovery.verifyHumanAttribution(action.mcp.serverName, action.mcp.rawName, name, baseline)
        if (!verified.ok) {
          throw new RemoteError('settings/rejected', verified.reason, { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
        }
        const resolvedService = resolveOrMintServiceId(pool, verified.serverName, approvedRevision)
        serviceId = resolvedService.serviceId
        rawName = verified.rawName
        nextServices = resolvedService.services
      } else {
        const liveDef = teamRegistrations(this.ctx).get(name)
        if (isMcpLoaderNameOrDefinition(name, liveDef)) {
          throw new RemoteError('settings/rejected', `MCP loader '${name}' cannot be approved independently; approve verified tools from its server instead`, { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
        }
        if (!this.toolCatalogForClient({}).names.includes(name)) {
          throw new RemoteError('settings/rejected', `tool '${name}' is not registered`, { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
        }
      }
      const firstApproval = scope === 'member' && serviceId !== undefined && isFirstApprovalInPool(pool, name)
      const nextEntry: ExtraToolGrantEntry = {
        grantId,
        name,
        scope,
        approvedRevision,
        ...(serviceId === undefined ? {} : { serviceId }),
        ...(rawName === undefined ? {} : { rawName }),
        ...(firstApproval ? { autoFollow: true } : {}),
      }
      const nextPool: ExtraToolGrantPoolConfig = {
        version: EXTRA_TOOL_GRANT_POOL_VERSION,
        configId,
        nextRevision: approvedRevision,
        grants: [...pool.grants, nextEntry],
        history: withHistory(pool.history, name, { lastApprovedRevision: approvedRevision, lastGrantId: grantId }),
        ...(nextServices === undefined ? {} : { services: nextServices }),
      }
      await this.mutateHumanProfile([{ op: 'set', path: [EXTRA_TOOL_GRANT_POOL_FIELD], value: nextPool }], expectedRevision)
      if (scope === 'shared' || serviceId !== undefined) this.refreshLiveMemberExtraToolPolicies()
      return Object.freeze({
        ...this.extraToolGrantsForClient({}),
        mintedGrantId: grantId,
        ...(serviceId === undefined ? {} : { serviceId }),
      })
    }

    if (action.kind === 'revoke') {
      if (legacy.includes(name)) {
        const nextLegacy = legacy.filter(entry => entry !== name)
        const revokedRevision = pool.nextRevision + 1
        const nextPool: ExtraToolGrantPoolConfig = {
          version: EXTRA_TOOL_GRANT_POOL_VERSION,
          configId: pool.configId || randomUUID(),
          nextRevision: revokedRevision,
          grants: [...pool.grants],
          history: withHistory(pool.history, name, { lastRevokedRevision: revokedRevision }),
          ...(existingServices === undefined ? {} : { services: existingServices }),
        }
        await this.mutateHumanProfile([
          { op: 'set', path: [EXTRA_TOOL_GRANTS_FIELD], value: nextLegacy },
          { op: 'set', path: [EXTRA_TOOL_GRANT_POOL_FIELD], value: nextPool },
        ], expectedRevision)
        this.refreshLiveMemberExtraToolPolicies()
        return this.extraToolGrantsForClient({})
      }
      const existing = pool.grants.find(entry => entry.name === name)
      if (existing === undefined) {
        throw new RemoteError('gateway/bad-request', `tool '${name}' is not currently approved in this profile`, {})
      }
      const revokedRevision = pool.nextRevision + 1
      const nextPool: ExtraToolGrantPoolConfig = {
        version: EXTRA_TOOL_GRANT_POOL_VERSION,
        configId: pool.configId || randomUUID(),
        nextRevision: revokedRevision,
        grants: pool.grants.filter(entry => entry.name !== name),
        history: withHistory(pool.history, name, { lastRevokedRevision: revokedRevision, lastGrantId: existing.grantId }),
        ...(existingServices === undefined ? {} : { services: existingServices }),
      }
      await this.mutateHumanProfile([{ op: 'set', path: [EXTRA_TOOL_GRANT_POOL_FIELD], value: nextPool }], expectedRevision)
      this.refreshLiveMemberExtraToolPolicies()
      return this.extraToolGrantsForClient({})
    }

    if (action.kind === 'set-scope') {
      if (action.scope !== 'shared') {
        throw new RemoteError('gateway/bad-request', 'use convert-to-member to narrow a shared grant to per-member', {})
      }
      if (!isScopedExtraToolGrantCandidate(name, baseline)) {
        throw new RemoteError('settings/rejected', `tool '${name}' is protected or part of the Member preset baseline`, { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
      }
      const existing = pool.grants.find(entry => entry.name === name)
      if (existing === undefined || existing.scope !== 'member') {
        throw new RemoteError('gateway/bad-request', `tool '${name}' is not an assignable per-member grant`, {})
      }
      const approvedRevision = pool.nextRevision + 1
      const grantId = `grant:${randomUUID()}`
      const nextEntry: ExtraToolGrantEntry = {
        grantId,
        name,
        scope: 'shared',
        approvedRevision,
        ...(existing.serviceId === undefined ? {} : { serviceId: existing.serviceId }),
        ...(existing.rawName === undefined ? {} : { rawName: existing.rawName }),
      }
      const nextPool: ExtraToolGrantPoolConfig = {
        version: EXTRA_TOOL_GRANT_POOL_VERSION,
        configId: pool.configId || randomUUID(),
        nextRevision: approvedRevision,
        grants: [...pool.grants.filter(entry => entry.name !== name), nextEntry],
        history: withHistory(pool.history, name, { lastApprovedRevision: approvedRevision, lastGrantId: grantId }),
        ...(existingServices === undefined ? {} : { services: existingServices }),
      }
      await this.mutateHumanProfile([{ op: 'set', path: [EXTRA_TOOL_GRANT_POOL_FIELD], value: nextPool }], expectedRevision)
      this.refreshLiveMemberExtraToolPolicies()
      return Object.freeze({ ...this.extraToolGrantsForClient({}), mintedGrantId: grantId })
    }

    // action.kind === 'convert-to-member'
    if (!isScopedExtraToolGrantCandidate(name, baseline)) {
      throw new RemoteError('settings/rejected', `tool '${name}' is protected or part of the Member preset baseline and can only be kept or revoked in legacy shared grants`, { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
    }
    const profileName = this.currentProfileName()
    if (profileName === undefined) {
      throw new RemoteError('settings/rejected', 'cannot convert to per-member extra tools without a confirmed profile context', { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
    }
    const inLegacy = legacy.includes(name)
    const existingPool = pool.grants.find(entry => entry.name === name)
    if (!inLegacy && (existingPool === undefined || existingPool.scope !== 'shared')) {
      throw new RemoteError('gateway/bad-request', `tool '${name}' is not currently shared in this profile`, {})
    }
    const retainMemberIds = [...new Set(action.retainMemberIds)]
    const ledger = this.requireLedger()
    for (const memberId of retainMemberIds) {
      const member = ledger.getMember(memberId)
      if (member === undefined || member.state === 'inactive' || member.state === 'archived') {
        throw new RemoteError('gateway/bad-request', `retained Member '${memberId}' is not active or suspended`, {})
      }
    }
    const configId = pool.configId || randomUUID()
    const approvedRevision = pool.nextRevision + 1
    const grantId = `grant:${randomUUID()}`
    // Phase 1: stage the brand-new grantId onto retained Members in the ledger.
    // Unactivated grantIds confer zero permissions if Phase 2 fails or conflicts.
    if (retainMemberIds.length > 0) {
      const staged = await ledger.stageMemberExtraToolGrants({
        requestId: `stage-extra-grant:${randomUUID()}` as AgentTeamRequestId,
        actor: agentTeamHumanActor(),
        profileName,
        configId,
        grantId,
        memberIds: retainMemberIds,
      })
      if (staged.committed) this.emitCommitted(staged.value.receipt)
      verifyPreview()
    }
    // Phase 2: atomically remove from legacy (if applicable) and activate the
    // new per-member grantId in the profile's Host settings row.
    const nextEntry: ExtraToolGrantEntry = {
      grantId,
      name,
      scope: 'member',
      approvedRevision,
      ...(existingPool?.serviceId === undefined ? {} : { serviceId: existingPool.serviceId }),
      ...(existingPool?.rawName === undefined ? {} : { rawName: existingPool.rawName }),
    }
    const nextPool: ExtraToolGrantPoolConfig = {
      version: EXTRA_TOOL_GRANT_POOL_VERSION,
      configId,
      nextRevision: approvedRevision,
      grants: [...pool.grants.filter(entry => entry.name !== name), nextEntry],
      history: withHistory(pool.history, name, { lastApprovedRevision: approvedRevision, lastGrantId: grantId }),
      ...(existingServices === undefined ? {} : { services: existingServices }),
    }
    const ops: SettingsPathOp[] = [
      ...(inLegacy ? [{ op: 'set' as const, path: [EXTRA_TOOL_GRANTS_FIELD], value: legacy.filter(entry => entry !== name) }] : []),
      { op: 'set' as const, path: [EXTRA_TOOL_GRANT_POOL_FIELD], value: nextPool },
    ]
    await this.mutateHumanProfile(ops, expectedRevision)
    this.refreshLiveMemberExtraToolPolicies()
    return Object.freeze({ ...this.extraToolGrantsForClient({}), mintedGrantId: grantId })
  }

  /**
   * Human profile read for the settings page and footnote: name and avatar reference from the live Config plus version facts.
   * `latestVersion` is absent until a background refresh observes a newer published release.
   */
  @Remote('humanProfile')
  humanProfileForClient(_request: AgentTeamHumanProfileRequest): AgentTeamHumanProfileResult {
    const profile = this.humanProfile()
    const update = this.humanUpdateCheck.snapshot()
    const settingsFence = this.humanProfileSettingsFence()
    return Object.freeze({
      name: profile.name,
      ...(profile.avatarRef === undefined ? {} : { avatarRef: profile.avatarRef }),
      ...(settingsFence === undefined ? {} : { settingsFence }),
      version: HUMAN_PROFILE_VERSION,
      repoUrl: HUMAN_PROFILE_REPO_URL,
      ...(update.latestVersion === undefined ? {} : { latestVersion: update.latestVersion }),
    })
  }

  /**
   * Prepare one avatar and commit its reference as one settings intent. A
   * confirmed settings refusal removes only this request's uncommitted bytes;
   * an uncertain write retains them for recovery.
   */
  @Remote('putHumanAvatar')
  async putHumanAvatar(request: AgentTeamPutHumanAvatarRequest): Promise<AgentTeamPutHumanAvatarResult> {
    this.requireAccepting()
    const expectedRevision = this.humanProfileWriteRevision(request.expectedFence)
    const bytes = Buffer.from(request.bytesBase64, 'base64')
    const written = await writeHumanAvatar(humanAvatarsRoot(), request.name, request.mediaType ?? 'application/octet-stream', bytes)
    try {
      await this.mutateHumanProfile([{ op: 'set', path: ['avatarRef'], value: written.avatarRef }], expectedRevision)
    } catch (error) {
      if (errorCode(error) === 'settings/conflict') {
        await removeHumanAvatar(humanAvatarsRoot(), written.avatarRef).catch((cleanupError: unknown) => {
          this.ctx.logger.warn(`agent-team: could not remove an uncommitted human avatar '${written.avatarRef}': ${failureMessage(cleanupError)}`)
        })
      }
      throw error
    }
    return this.humanProfileWriteResult()
  }

  /** Read one human avatar back; removed entries throw and the UI falls back to hue/initial. */
  @Remote('getHumanAvatar')
  async getHumanAvatar(request: AgentTeamGetHumanAvatarRequest): Promise<AgentTeamGetHumanAvatarResult> {
    const stored = await readHumanAvatar(humanAvatarsRoot(), request.avatarRef)
    if (stored === undefined) throw new Error(`human avatar '${request.avatarRef}' is no longer stored`)
    return Object.freeze({ name: stored.name, mediaType: stored.mediaType, byteSize: stored.byteSize, bytesBase64: stored.bytes.toString('base64') })
  }

  /** Commit the explicit no-avatar sentinel; old immutable files stay for other profiles or inherited layers. */
  @Remote('removeHumanAvatar')
  async removeHumanAvatar(request: AgentTeamRemoveHumanAvatarRequest): Promise<AgentTeamRemoveHumanAvatarResult> {
    this.requireAccepting()
    const expectedRevision = this.humanProfileWriteRevision(request.expectedFence)
    await this.mutateHumanProfile([{ op: 'set', path: ['avatarRef'], value: HUMAN_AVATAR_NONE }], expectedRevision)
    return this.humanProfileWriteResult()
  }

  /** Metadata-only index of every Member that currently has a stored avatar. */
  @Remote('listMemberAvatars')
  async listMemberAvatars(_request: AgentTeamListMemberAvatarsRequest): Promise<AgentTeamListMemberAvatarsResult> {
    return Object.freeze({ avatars: await listMemberAvatars() })
  }

  /** Store or replace one Member's avatar. Presentation only: the ledger and the Member's context never see it. */
  @Remote('putMemberAvatar')
  async putMemberAvatar(request: AgentTeamPutMemberAvatarRequest): Promise<AgentTeamPutMemberAvatarResult> {
    this.requireAccepting()
    this.requireWritableAvatarMember(request.memberId)
    const written = await replaceMemberAvatar(
      request.memberId,
      request.name,
      request.mediaType ?? 'application/octet-stream',
      Buffer.from(request.bytesBase64, 'base64'),
    )
    return Object.freeze({ memberId: request.memberId, avatarRef: written.avatarRef })
  }

  /** Read one Member's avatar; `avatar` is absent when none is stored, which is the ordinary case. */
  @Remote('getMemberAvatar')
  async getMemberAvatar(request: AgentTeamGetMemberAvatarRequest): Promise<AgentTeamGetMemberAvatarResult> {
    const stored = await readMemberAvatar(request.memberId)
    if (stored === undefined) return Object.freeze({})
    return Object.freeze({
      avatar: Object.freeze({
        avatarRef: stored.avatarRef,
        mediaType: stored.mediaType,
        bytesBase64: stored.bytes.toString('base64'),
      }),
    })
  }

  @Remote('removeMemberAvatar')
  async removeMemberAvatar(request: AgentTeamRemoveMemberAvatarRequest): Promise<AgentTeamRemoveMemberAvatarResult> {
    this.requireAccepting()
    this.requireWritableAvatarMember(request.memberId)
    await removeMemberAvatar(request.memberId)
    return Object.freeze({ memberId: request.memberId })
  }

  private requireWritableAvatarMember(memberId: AgentTeamPutMemberAvatarRequest['memberId']): void {
    const member = this.requireLedger().getMember(memberId)
    if (member === undefined) throw new Error(`unknown Member '${memberId}'`)
    if (member.state === 'archived') throw new Error(`cannot change avatar for archived Member '${memberId}'`)
  }

  /**
   * Rename the Human against the settings revision the page read. Avatar refs
   * have their own all-or-nothing operations above, so this method cannot turn
   * a Client string into an arbitrary file reference.
   */
  @Remote('setHumanProfile')
  async setHumanProfile(request: AgentTeamSetHumanProfileRequest): Promise<AgentTeamSetHumanProfileResult> {
    this.requireAccepting()
    const name = assertValidHumanName(request.name)
    this.validateHumanProfile({ name })
    const expectedRevision = this.humanProfileWriteRevision(request.expectedFence)
    await this.mutateHumanProfile([{ op: 'set', path: ['name'], value: name }], expectedRevision)
    return this.humanProfileWriteResult()
  }

  /** Current settings revision, or absent when this Host has no settings form to write against. */
  private humanProfileRevision(): number | undefined {
    try {
      return this.ctx.get('settings')?.describe().find(row => row.ns === HUMAN_PROFILE_SETTINGS_NAMESPACE)?.revision
    } catch {
      return undefined
    }
  }

  /** The opaque value a page returns on its next write; it changes with the Host process and every settings revision. */
  private humanProfileSettingsFence(nonce: string = this.humanProfileHostFence): string | undefined {
    const revision = this.humanProfileRevision()
    return revision === undefined ? undefined : `${nonce}:${String(revision)}`
  }

  /** Validate the Host instance before a write can touch avatar bytes, then return the Harness revision to fence. */
  private humanProfileWriteRevision(expectedFence: string, expectedNonce: string = this.humanProfileHostFence): number {
    const settings = this.ctx.get('settings')
    if (settings === undefined) throw new RemoteError('settings/rejected', 'the settings service is unavailable', { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
    const actual = this.humanProfileRevision()
    if (actual === undefined) throw new RemoteError('settings/rejected', 'the Human profile settings row is unavailable', { ns: HUMAN_PROFILE_SETTINGS_NAMESPACE })
    const separator = expectedFence.lastIndexOf(':')
    const nonce = separator < 0 ? '' : expectedFence.slice(0, separator)
    const rawRevision = separator < 0 ? '' : expectedFence.slice(separator + 1)
    const expected = /^(0|[1-9][0-9]*)$/.test(rawRevision) ? Number(rawRevision) : Number.NaN
    if (nonce === '' || !Number.isSafeInteger(expected)) {
      throw new RemoteError('gateway/bad-request', 'invalid Human profile settings fence', {})
    }
    if (nonce !== expectedNonce || expected !== actual) {
      throw new RemoteError('settings/conflict', 'the Human profile settings changed since this page read them', {
        ns: HUMAN_PROFILE_SETTINGS_NAMESPACE, expected, actual,
      })
    }
    return actual
  }

  /** The profile fields a write answers with, including the fence now in force. */
  private humanProfileWriteResult(): AgentTeamSetHumanProfileResult {
    const profile = this.humanProfile()
    const settingsFence = this.humanProfileSettingsFence()
    return Object.freeze({
      name: profile.name,
      ...(profile.avatarRef === undefined ? {} : { avatarRef: profile.avatarRef }),
      ...(settingsFence === undefined ? {} : { settingsFence }),
    })
  }

  /** Apply one Human-profile intent and preserve the settings service's conflict semantics on the wire. */
  private async mutateHumanProfile(ops: readonly SettingsPathOp[], expectedRevision: number): Promise<void> {
    const settings = this.ctx.get('settings')
    if (settings === undefined) throw new Error('the settings service is unavailable')
    try {
      // The namespace is the Host row id. A Remote call's fiber belongs to the gateway, not this row.
      await settings.mutate(HUMAN_PROFILE_SETTINGS_NAMESPACE, ops, expectedRevision)
    } catch (error) {
      const conflict = settingsConflictOf(error)
      if (conflict !== undefined) {
        throw new RemoteError('settings/conflict', conflict.message, {
          ns: HUMAN_PROFILE_SETTINGS_NAMESPACE, expected: conflict.expected, actual: conflict.actual,
        }, { cause: error })
      }
      throw new RemoteError('team/human-profile-write-uncertain',
        `the Human profile write did not settle at the revision it read: ${failureMessage(error)}`,
        { expectedFence: `${this.humanProfileHostFence}:${String(expectedRevision)}` }, { cause: error })
    }
  }

  /**
   * The Human's own sidebar row order. Presentation only: it rides the Host row
   * beside the profile because it must survive a browser, and it never becomes a
   * ledger fact or an Agent-readable preference.
   */
  @Remote('sidebarOrder')
  sidebarOrderForClient(_request: AgentTeamSidebarOrderRequest): AgentTeamSidebarOrderResult {
    return Object.freeze({ lists: readableSidebarOrders(this.config.sidebarOrder.get().lists) })
  }

  /**
   * Replace one sidebar list's saved order. Last write wins, like the profile
   * beside it: two windows dragging the same list resolve to whichever drop
   * landed last, and the next drag corrects it.
   */
  @Remote('setSidebarOrder')
  async setSidebarOrder(request: AgentTeamSidebarOrderWriteRequest): Promise<AgentTeamSidebarOrderResult> {
    this.requireAccepting()
    const problem = sidebarOrderKeyProblem(request.key)
    if (problem !== undefined) throw new Error(problem)
    const refs = sanitizeSidebarOrderRefs(request.refs)
    const settings = this.ctx.get('settings')
    if (settings === undefined) throw new Error('the settings service is unavailable')
    // Address only this list so other Workspaces' lists and sibling settings survive the write.
    await settings.mutate(HUMAN_PROFILE_SETTINGS_NAMESPACE, [{ op: 'set', path: ['sidebarOrder', 'lists', request.key], value: refs }])
    return Object.freeze({ lists: readableSidebarOrders({ ...this.config.sidebarOrder.get().lists, [request.key]: refs }) })
  }

  @Remote('reply')
  async reply(request: AgentTeamReplyRequest): Promise<AgentTeamReplyResult> {
    return this.replyAs(this.humanCall(request.workspaceId), request)
  }

  @Remote('readMessage')
  readMessage(request: AgentTeamReadMessageRequest): AgentTeamReadMessageResult {
    return this.readMessageAs(this.humanCall(request.workspaceId), request)
  }

  /** Human's personal Attention operation. */
  @Remote('changeAttention')
  async changeAttention(request: AgentTeamThreadAttentionRequest): Promise<AgentTeamThreadAttentionResult | AgentTeamMainAttentionResult> {
    const actor = this.humanCall(request.workspaceId)
    return this.changeAttentionAs(actor, request)
  }

  /** Human Inbox projection; the Web Client consumes the direct-only slice as its mention queue. */
  @Remote('inbox')
  inbox(request: AgentTeamInboxRequest): AgentTeamInbox {
    this.requireWorkspace(request.workspaceId)
    this.scheduleTaskReminderEvaluation()
    return this.inboxAs(agentTeamHumanActor(), request)
  }

  @Remote('taskBoard')
  taskBoard(request: AgentTeamTaskBoardRequest): AgentTeamTaskBoard {
    this.requireWorkspace(request.workspaceId)
    return this.taskBoardAs(agentTeamHumanActor(), request)
  }

  /** Human's durable, atomically acknowledged Thread read. */
  @Remote('readThread')
  async readThread(request: AgentTeamThreadReadRequest): Promise<AgentTeamThreadReadResult> {
    const actor = this.humanCall(request.workspaceId)
    const result = await this.readThreadAs(actor, request)
    return this.withWorkerStates(result.value)
  }

  /** Human-only durable Attention observations for one Thread. */
  @Remote('threadObservations')
  threadObservations(request: AgentTeamThreadObservationsRequest): AgentTeamThreadObservations {
    this.requireWorkspace(request.workspaceId)
    return this.requireLedger().threadObservations(agentTeamHumanActor(), request)
  }

  /** Human's non-mutating bounded Thread history. */
  @Remote('threadHistory')
  threadHistory(request: AgentTeamThreadHistoryRequest): AgentTeamThreadHistory {
    this.requireWorkspace(request.workspaceId)
    return this.threadHistoryAs(agentTeamHumanActor(), request)
  }

  /** Return the existing bounded public Workspace discovery projection. */
  @Remote('view')
  view(request: AgentTeamViewRequest): AgentTeamView {
    this.requireWorkspace(request.workspaceId)
    return this.requireLedger().view(request)
  }

  /** Agent-only start of a discussion or Task Thread; Project owners only. */
  async startThreadForAgent(agent: Agent, request: AgentTeamStartThreadRequest): Promise<AgentTeamStartThreadResult> {
    return this.startThreadAs(this.memberCall(agent, request.workspaceId), request, agent)
  }

  /** Agent-only Main stream Message. */
  async postMainMessageForAgent(agent: Agent, request: AgentTeamPostMainMessageRequest): Promise<AgentTeamPostMainMessageResult> {
    return this.postMainMessageAs(this.memberCall(agent, request.workspaceId), request, agent)
  }

  /** Agent-only Main stream read; a read with nothing to acknowledge commits nothing. */
  async readMainStreamForAgent(agent: Agent, request: AgentTeamMainStreamReadRequest,
    select?: (read: AgentTeamMainStreamReadResult & { readonly visibleMessageRefs: readonly AgentTeamMessageRef[]; readonly visibleActivityRefs: readonly AgentTeamActivityRef[] }) => number,
  ): Promise<AgentTeamMainStreamReadResult & { readonly visibleMessageRefs: readonly AgentTeamMessageRef[]; readonly visibleActivityRefs: readonly AgentTeamActivityRef[] }> {
    const actor = this.memberCall(agent, request.workspaceId)
    const read = await this.readMainStreamAs(actor, request, select === undefined ? undefined
      : preview => select(this.mainReadContext(agent, actor, request, preview)))
    return this.mainReadContext(agent, actor, request, read)
  }

  private mainReadContext(agent: Agent, actor: AgentTeamMemberActor, request: AgentTeamMainStreamReadRequest, read: AgentTeamMainStreamReadResult) {
    const surface = visibleTeamSurface(agent)
    const unread = read.entries.filter(entry => entry.unread)
    const history = this.requireLedger().mainStreamHistory(actor, { ...request,
      beforeSequence: unread[0]?.sequence ?? read.standing.head + 1, limit: 4 })
    const background = history.entries.filter(entry => entry.kind === 'message'
      && !unread.some(fact => fact.sequence === entry.sequence)
      && !isMainEntryOnSurface(surface, entry, read.projectRef))
      .map(entry => ({ ...entry, unread: false, direct: false }))
    const visibleMessageRefs = unread.flatMap(entry => entry.kind === 'message'
      && isMainEntryOnSurface(surface, entry, read.projectRef) ? [entry.message.messageRef] : [])
    const visibleActivityRefs = unread.flatMap(entry => entry.kind === 'activity'
      && isMainEntryOnSurface(surface, entry, read.projectRef) ? [entry.activity.activityRef] : [])
    // The ledger's page keeps its already-read Thread cards: a card is current
    // state, not unread work, and dropping it hid every Thread the reader had
    // already acknowledged once a newer entry arrived.
    const page = read.entries.filter(entry => entry.kind === 'thread-card')
    const merged = [...page, ...background, ...unread]
      .filter((entry, index, entries) => entries.findIndex(item => item.sequence === entry.sequence) === index)
      .sort((left, right) => left.sequence - right.sequence)
    return { ...read, entries: merged, visibleMessageRefs, visibleActivityRefs }
  }

  mainStreamHistoryForAgent(agent: Agent, request: AgentTeamMainStreamHistoryRequest): AgentTeamMainStreamHistory {
    const actor = this.memberReadActor(agent, request.workspaceId)
    return this.mainStreamHistoryAs(actor, request)
  }

  async replyForAgent(agent: Agent, request: AgentTeamReplyRequest): Promise<AgentTeamReplyResult> {
    return this.replyAs(this.memberCall(agent, request.workspaceId), request, agent)
  }

  /** Read one Message back verbatim, for the reader that has to answer it. */
  readMessageForAgent(agent: Agent, request: AgentTeamReadMessageRequest): AgentTeamReadMessageResult {
    return this.readMessageAs(this.memberCall(agent, request.workspaceId), request)
  }

  async changeAttentionForAgent(agent: Agent, request: AgentTeamThreadAttentionRequest): Promise<AgentTeamThreadAttentionResult | AgentTeamMainAttentionResult> {
    const actor = this.memberCall(agent, request.workspaceId)
    return this.changeAttentionAs(actor, request)
  }

  attentionStatusForAgent(agent: Agent, request: { workspaceId: AgentTeamViewRequest['workspaceId']; threadRef?: AgentTeamThreadAttentionRequest['threadRef'] | undefined; taskRef?: AgentTeamTask['taskRef'] | undefined }): AgentTeamThreadAttentionStatus {
    const actor = this.memberReadActor(agent, request.workspaceId)
    return this.requireLedger().attentionStatus(actor, request)
  }

  /** The Agent's own Main stream Attention on one Project, answered without writing. */
  mainAttentionStatusForAgent(agent: Agent, request: { workspaceId: AgentTeamViewRequest['workspaceId']; projectRef: AgentTeamProjectRef }): AgentTeamMainAttentionStatus {
    const actor = this.memberReadActor(agent, request.workspaceId)
    return this.requireLedger().mainAttentionStatus(actor, request)
  }

  /** Agent-only Claim mutation. */
  async changeClaimForAgent(agent: Agent, request: AgentTeamClaimRequest): Promise<AgentTeamClaimResult> {
    const actor = this.memberCall(agent, request.workspaceId)
    const result = await this.requireLedger().changeClaim({ ...request, actor })
    this.emitCommittedOutcome(result)
    return result.value
  }

  listClaimsForAgent(agent: Agent, request: { workspaceId: AgentTeamViewRequest['workspaceId']; taskRef: AgentTeamTask['taskRef'] }): AgentTeamClaimList {
    const actor = this.memberReadActor(agent, request.workspaceId)
    return this.requireLedger().listClaims(actor, request)
  }

  async promoteThreadForAgent(agent: Agent, request: AgentTeamPromoteThreadRequest): Promise<AgentTeamPromoteThreadResult> {
    const actor = this.memberCall(agent, request.workspaceId)
    return this.promoteThreadAs(actor, request)
  }

  /** Agent-only Task resolution: accept (in_review, never self-executed), close, reopen. */
  async changeTaskForAgent(agent: Agent, request: AgentTeamTaskRequest): Promise<AgentTeamTaskResult> {
    const actor = this.memberCall(agent, request.workspaceId)
    const result = await this.changeTaskAs(actor, request)
    // The verifier never holds a Claim on the Task it accepts, so the read-side
    // boundary cannot reach it: its own accept is the only boundary it gets.
    if (result.committed && request.action === 'accept') this.deliverAcceptanceBoundary(agent, actor.memberId, 'verifier')
    return result.value
  }

  /** Agent-only accountability transfer to another enabled Member of the Project's Workspace or the Human. */
  async transferTaskForAgent(agent: Agent, request: AgentTeamTransferTaskRequest): Promise<AgentTeamTransferTaskResult> {
    const actor = this.memberCall(agent, request.workspaceId)
    return this.transferTaskAs(actor, request)
  }

  taskBoardForAgent(agent: Agent, request: Omit<AgentTeamTaskBoardRequest, 'workspaceId'> & { readonly workspaceId?: WorkspaceId }): AgentTeamTaskBoard {
    const actor = this.memberActor(agent)
    if (request.workspaceId === undefined) return this.requireLedger().memberTaskBoard(actor, request)
    this.requireAgentWorkspace(actor, request.workspaceId)
    return this.taskBoardAs(actor, { ...request, workspaceId: request.workspaceId })
  }

  /**
   * Agent-only read of the caller's own Member reminders. Reading also re-derives
   * what is due, so a Member that just learned it has reminders sees them raised.
   */
  memberRemindersForAgent(agent: Agent, request: { readonly workspaceId?: WorkspaceId }): readonly AgentTeamMemberReminderView[] {
    const actor = this.memberActor(agent)
    if (request.workspaceId !== undefined) this.requireAgentWorkspace(actor, request.workspaceId)
    this.scheduleMemberReminderEvaluation()
    return this.requireLedger().memberRemindersOf(actor.memberId)
  }

  /** Agent-only creation of a reminder for the caller itself: a reminder has exactly one recipient. */
  async createMemberReminderForAgent(agent: Agent, request: Omit<AgentTeamMemberReminderCreateRequest, 'actor'>): Promise<AgentTeamMemberReminderCreateResult> {
    const actor = this.memberCall(agent, request.workspaceId)
    const result = await this.requireLedger().createMemberReminder({ ...request, actor })
    return this.committedValue(result)
  }

  /** Agent-only withdrawal of one of the caller's own reminders. */
  async cancelMemberReminderForAgent(agent: Agent, request: Omit<AgentTeamMemberReminderCancelRequest, 'actor'>): Promise<AgentTeamMemberReminderCancelResult> {
    const actor = this.memberCall(agent, request.workspaceId)
    return this.cancelMemberReminderAs(actor, request)
  }

  /** Human read of one Member's reminders, for Member detail. */
  @Remote('memberReminders')
  memberRemindersForClient(request: AgentTeamMemberReminderListRequest): readonly AgentTeamMemberReminderView[] {
    this.requireWorkspace(request.workspaceId)
    const ledger = this.requireLedger()
    if (!ledger.participatesIn(request.memberId, request.workspaceId)) {
      throw new Error(`Member '${request.memberId}' does not participate in Workspace '${request.workspaceId}'`)
    }
    return ledger.memberRemindersOf(request.memberId)
  }

  /** Human withdrawal of one Member's reminder, for Member detail; the Human may withdraw any. */
  @Remote('cancelMemberReminder')
  async cancelMemberReminderForClient(request: Omit<AgentTeamMemberReminderCancelRequest, 'actor'>): Promise<AgentTeamMemberReminderCancelResult> {
    // Human reminder withdrawal remains available without the Member write fence.
    this.requireWorkspace(request.workspaceId)
    return this.cancelMemberReminderAs(agentTeamHumanActor(), request)
  }

  inboxForAgent(agent: Agent, request: { readonly workspaceId?: WorkspaceId; readonly limit?: number }): AgentTeamInbox {
    this.scheduleTaskReminderEvaluation()
    const actor = this.memberActor(agent)
    if (request.workspaceId === undefined) return this.requireLedger().memberInbox(actor, request)
    this.requireAgentWorkspace(actor, request.workspaceId)
    return this.inboxAs(actor, { ...request, workspaceId: request.workspaceId })
  }

  async readThreadForAgent(agent: Agent, request: AgentTeamThreadReadRequest,
    select?: (read: AgentTeamThreadReadResult & { readonly visibleMessageRefs: readonly AgentTeamMessageRef[]; readonly visibleActivityRefs: readonly AgentTeamActivityRef[] }) => number,
  ): Promise<AgentTeamThreadReadResult & { readonly visibleMessageRefs: readonly AgentTeamMessageRef[]; readonly visibleActivityRefs: readonly AgentTeamActivityRef[] }> {
    const actor = this.memberCall(agent, request.workspaceId)
    const result = await this.readThreadAs(actor, request, select === undefined ? undefined
      : preview => select(this.threadReadContext(agent, actor, request, preview)))
    const receipt = result.committed ? result.value.receipt : undefined
    const read = this.withWorkerStates(this.threadReadContext(agent, actor, request,
      result.committed ? result.value : { ...result.value, reminders: [] }))
    if (receipt !== undefined) this.afterAcceptanceRead(agent, actor.memberId, read)
    return read
  }

  /**
   * Attach the durable state of every Worker run bound to this Thread. The states
   * come from the execution records, never from the facts this window returned: a
   * run outside a long Thread's page still stands where its record says.
   */
  private withWorkerStates<T extends { readonly thread: AgentTeamThread }>(read: T): T {
    const states = this.requireLedger().threadWorkerStates(read.thread.threadRef)
    if (states.length === 0) return read
    const workerStates: readonly AgentTeamWorkerStateView[] = Object.freeze(states.map(entry => {
      // A live run of this Host is the only thing that makes `running` truthful.
      const live = this.workerRegistry.liveState(entry.workerRef)
      return Object.freeze({
        ...entry,
        unconfirmed: entry.state === 'running' && live === undefined,
        ...(live === 'stopping' ? { stopping: true } : {}),
      })
    }))
    return Object.freeze({ ...read, workerStates })
  }

  private threadReadContext(agent: Agent, actor: AgentTeamMemberActor, request: AgentTeamThreadReadRequest, snapshot: AgentTeamThreadReadResult) {
    const surface = visibleTeamSurface(agent)
    const unread = snapshot.facts.filter(entry => entry.unread)
    const history = this.requireLedger().threadHistory(actor, { ...request,
      beforeSequence: unread[0]?.fact.sequence ?? snapshot.thread.revision + 1, limit: 4 })
    const anchor = { fact: { kind: 'message' as const, sequence: snapshot.anchor.sequence, message: snapshot.anchor,
      mentions: snapshot.anchorMentions, occurredAt: snapshot.anchor.occurredAt }, unread: false, direct: false }
    const background = [anchor, ...history.facts.filter(fact => fact.kind === 'message')
      .map(fact => ({ fact, unread: false, direct: false }))]
      .filter((entry, index, entries) => !unread.some(item => item.fact.sequence === entry.fact.sequence)
        && entries.findIndex(item => item.fact.sequence === entry.fact.sequence) === index
        && !isFactOnSurface(surface, entry, snapshot.thread.threadRef))
    const facts = [...background, ...unread].sort((left, right) => left.fact.sequence - right.fact.sequence)
    const read = this.withReplyContexts({ ...snapshot, facts }, request.workspaceId)
    const visibleMessageRefs = unread.flatMap(entry => entry.fact.kind === 'message'
      && isFactOnSurface(surface, entry, read.thread.threadRef) ? [entry.fact.message.messageRef] : [])
    const visibleActivityRefs = unread.flatMap(entry => entry.fact.kind === 'activity'
      && isFactOnSurface(surface, entry, read.thread.threadRef) ? [entry.fact.activity.activityRef] : [])
    return { ...read, taskCards: history.taskCards ?? [], visibleMessageRefs, visibleActivityRefs }
  }

  /**
   * A read that acknowledged the acceptance of work this Member owned hands the reader one reminder to write down what is durable,
   * and, above the acceptance budget, one compaction once the Agent settles. Priced from the committed read, never persisted, never reverses it.
   */
  private afterAcceptanceRead(agent: Agent, memberId: AgentTeamMemberId, read: AgentTeamThreadReadResult): void {
    const perspective = this.acceptancePerspective(read, memberId)
    if (perspective === undefined) return
    this.deliverAcceptanceBoundary(agent, memberId, perspective)
  }

  /**
   * Which standing the reader had in the acceptance this read acknowledged: its
   * own Claim, or the Task it was accountable for. An observer following the
   * Thread sees the same accept as unread and gets no boundary.
   */
  private acceptancePerspective(read: AgentTeamThreadReadResult, memberId: AgentTeamMemberId): AcceptancePerspective | undefined {
    const task = read.task
    if (task === undefined || task.resolution !== 'accepted' || task.status !== 'done') return undefined
    const acknowledged = read.facts.some(entry => entry.unread && entry.fact.kind === 'activity' && entry.fact.activity.kind === 'accept')
    if (!acknowledged) return undefined
    if (this.acceptedOwnWork(read, memberId)) return 'contributor'
    return task.accountable === memberId ? 'accountable' : undefined
  }

  /**
   * One boundary per running episode: several accepted reads or accepts in one turn must
   * not queue several identical reminders or race two compactions.
   */
  private deliverAcceptanceBoundary(agent: Agent, memberId: AgentTeamMemberId, perspective: AcceptancePerspective): void {
    // A retiring Agent is about to be disposed; a reminder injected into its
    // Session would be discarded unread.
    if (this.retiringAgents.has(agent)) return
    if (this.acceptanceBoundaries.has(agent)) return
    this.acceptanceBoundaries.add(agent)
    const engine = this.compactionEngineFor(agent)
    const plan = planAcceptanceContext({ usageTokens: this.measureContext(agent), canCompact: engine !== undefined })
    try {
      // Steered, not followed up: the reminder is about the work this turn is
      // finishing, so it belongs at the next step boundary. A follow-up would
      // wait for a turn end that can be hundreds of steps away.
      agent.steer(createAcceptanceReminder(plan.action, perspective))
    } catch (error) {
      this.ctx.logger.warn(`agent-team: could not deliver the acceptance reminder to ${this.memberScope(memberId, agent.id)}: ${failureDetail(error)}`)
      return
    }
    if (plan.action === 'compact' && engine !== undefined) this.scheduleAcceptanceCompaction(agent, memberId, engine)
  }

  /**
   * Whether this read acknowledged an acceptance that concluded the reader's own
   * work. An observer following the Thread sees the same accept as unread, and a
   * boundary that told it to close its books would be describing someone else's
   * finished Task.
   */
  private acceptedOwnWork(read: AgentTeamThreadReadResult, memberId: AgentTeamMemberId): boolean {
    const ledger = this.requireLedger()
    return read.facts.some(entry => {
      if (!entry.unread || entry.fact.kind !== 'activity') return false
      const activity = entry.fact.activity
      if (activity.kind !== 'accept') return false
      const own = [...activity.acceptedClaimRefs ?? [], ...activity.completedClaimRefs ?? []]
      return own.some(claimRef => ledger.getClaim(claimRef)?.owner === memberId)
    })
  }

  /** Measured context, or undefined when the meter cannot price this Session. */
  private measureContext(agent: Agent): number | undefined {
    try {
      return this.ctx.tokenMeter.measure(agent.session).totalTokens
    } catch (error) {
      this.ctx.logger.warn(`agent-team: could not price Session '${agent.id}' for the acceptance boundary: ${failureDetail(error)}`)
      return undefined
    }
  }

  /** The compaction engine in one Member Agent's preset scope, or undefined when it mounts none. */
  private compactionEngineFor(agent: Agent): CompactionEngine | undefined {
    return this.ctx.agentPresets.serviceFor(agent, 'compaction')
  }

  /**
   * Compact once the Agent settles. Acceptance usually lands mid-turn, so the
   * work is deferred to the boundary the engine requires: `compactNow` opens its
   * own maintenance phase, which the loop refuses while a turn is running, and
   * it is the only public entry that compacts without an open turn.
   */
  private scheduleAcceptanceCompaction(agent: Agent, memberId: AgentTeamMemberId, engine: CompactionEngine): void {
    void this.runAcceptanceCompaction(agent, memberId, engine).catch(error => {
      this.ctx.logger.warn(`agent-team: acceptance compaction failed for ${this.memberScope(memberId, agent.id)}: ${failureDetail(error)}`)
    })
  }

  private async runAcceptanceCompaction(agent: Agent, memberId: AgentTeamMemberId, engine: CompactionEngine): Promise<void> {
    await Promise.race([agent.whenIdle(), this.shutdown.promise])
    if (this.shutdownController.signal.aborted || !this.accepting) return
    // Re-read after every wait: a swap or a dispose may have replaced the Agent,
    // and compacting a retiring Session would append a `compaction/start` to a
    // log whose writer is being released.
    if (this.retiringAgents.has(agent) || this.handles.get(memberId)?.agent !== agent) return
    const result = await engine.compactNow(agent, this.shutdownController.signal)
    if (result === null) {
      this.ctx.logger.info(`agent-team: ${this.memberScope(memberId, agent.id)} had no compactable range at its acceptance boundary`)
      return
    }
    this.ctx.logger.info(`agent-team: compacted ${this.memberScope(memberId, agent.id)} at its acceptance boundary: ${result.shadowedSeqs.length} history item(s), ~${result.shadowedTokenCount} tokens`)
    // A written checkpoint disproves the unreachable-compaction escalation too.
    this.clearUnreachableCompaction(memberId)
  }

  /**
   * Agent-only direct message: append the audit-only dm-sent operation, then inject the body into the recipient's live session.
   * The commit is the durable fact; a missing handle or failed wake returns a structured delivery error while the DM stays durable for recovery.
   */
  async dmForAgent(agent: Agent, request: AgentTeamDmRequest): Promise<AgentTeamDmResult> {
    const actor = this.memberCall(agent, request.workspaceId)
    const result = await this.requireLedger().sendDm({ ...request, actor })
    if (!result.committed) return result.value
    this.emitCommitted(result.value.receipt)
    const recipient = result.value.recipient
    const handle = this.handles.get(recipient.memberId)
    if (handle === undefined) {
      throw new AgentTeamDmDeliveryError(recipient.memberId, recipient.handle, `DM recorded but not delivered: Agent Member '${recipient.handle}' has no live session; it will find the message in its DM history after recovery`)
    }
    const message = createUserMessage({
      content: [{ type: 'text', text: this.dmRelayText(agent, recipient, request.body.trim(), result.value.receipt.occurredAt, result.value.receipt.operationId, request.workspaceId) }],
      source: { kind: AGENT_TEAM_PLUGIN_ID, form: 'relay' },
    })
    // A cold generation is swapped before the relay lands, and an in-flight swap holds the relay until the successor exists,
    // since delivering into a Session about to be disposed would lose the DM. The handle is re-read afterwards because a swap replaces the Agent.
    const gate = await this.wakeGateFor(handle.agent)
    const recipientAgent = this.handles.get(recipient.memberId)?.agent
    if (gate !== undefined || recipientAgent === undefined) {
      throw new AgentTeamDmDeliveryError(recipient.memberId, recipient.handle, `DM recorded but not delivered: ${gate?.message ?? 'the Member has no live session after changing generation'}`)
    }
    try {
      // Steering reaches the recipient soonest: it starts a turn when the
      // driver is idle and is claimed at every step boundary otherwise, while
      // the next-turn lane is a FIFO that admits one message per turn, so a
      // follow-up queued behind another one waits for a whole extra turn.
      recipientAgent.steer(message)
    } catch (error) {
      throw new AgentTeamDmDeliveryError(recipient.memberId, recipient.handle, `DM recorded but not delivered: ${failureMessage(error)}`)
    }
    return result.value
  }

  /** Relay body: the DM itself plus one bounded line of adjacent context. */
  private dmRelayText(senderAgent: Agent, recipient: AgentTeamAgentMember, body: string, occurredAt: string, excluding: AgentTeamOperationId, workspaceId: WorkspaceId): string {
    const sender = this.memberForAgent(senderAgent)
    const prior = this.requireLedger().dmHistoryBetween(senderAgent.id, recipient.memberId, excluding)
    const header = `Direct message from @${sender?.handle ?? 'a Team Member'} at ${formatTeamTimestamp(occurredAt)}:`
    const context = prior === undefined ? '' : `\n\n[most recent prior DM between you: ${prior}]`
    return `${header}\nWorkspace: ${workspaceId}\n\n${body}${context}`
  }

  threadHistoryForAgent(agent: Agent, request: AgentTeamThreadHistoryRequest): AgentTeamThreadHistory {
    const actor = this.memberReadActor(agent, request.workspaceId)
    const history = this.threadHistoryAs(actor, request)
    // Paging back to answer something is exactly when the target may sit
    // outside the window, so a history page carries the same context a read does.
    const contexts = this.replyContextsFor(history.facts, request.workspaceId)
    if (contexts.size === 0) return history
    const anchorRef = history.anchor.replyToMessageRef
    const anchorReplyTo = anchorRef === undefined ? undefined : contexts.get(anchorRef)
    return Object.freeze({
      ...history,
      ...(anchorReplyTo === undefined ? {} : { anchor: Object.freeze({ ...history.anchor, replyTo: anchorReplyTo }) }),
      facts: Object.freeze(history.facts.map(fact => this.withReplyTo(fact, contexts))),
    })
  }

  private withReplyContexts(value: AgentTeamThreadReadResult, workspaceId: WorkspaceId): AgentTeamThreadReadResult {
    const contexts = this.replyContextsFor(value.facts.map(entry => entry.fact), workspaceId)
    if (contexts.size === 0) return value
    // The anchor is read out of the same window and may itself be a reply, so
    // it is decorated from the same resolution rather than left out.
    const anchorRef = value.anchor.replyToMessageRef
    const anchorReplyTo = anchorRef === undefined ? undefined : contexts.get(anchorRef)
    return Object.freeze({
      ...value,
      ...(anchorReplyTo === undefined ? {} : { anchor: Object.freeze({ ...value.anchor, replyTo: anchorReplyTo }) }),
      facts: Object.freeze(value.facts.map(entry => {
        const fact = this.withReplyTo(entry.fact, contexts)
        return fact === entry.fact ? entry : Object.freeze({ ...entry, fact })
      })),
    })
  }

  /** Active Projects the Agent's Member owns, for the per-step Member context; undefined while the ledger predates Project owners. */
  ownedProjectsForAgent(agent: Agent): readonly AgentTeamOwnedProject[] | undefined {
    const member = this.memberForAgent(agent)
    const ledger = this.requireLedger()
    if (member === undefined || ledger.status().rulesVersion < 2) return undefined
    return ledger.ownedProjects(member.memberId)
  }

  /** Move this live Session only to a checkout the Member currently participates in. */
  async switchWorkspaceForAgent(agent: Agent, workspaceId: WorkspaceId, signal: AbortSignal): Promise<string> {
    const target = this.workspacesForAgent(agent).find(entry => entry.workspaceId === workspaceId)
    if (target === undefined) throw new Error('Member does not participate in this Workspace')
    if (!target.path || !isAbsolute(target.path)) throw new Error('Workspace directory is unavailable')
    const directory = agent.ctx.get('workingDirectory')
    if (directory === undefined) throw new Error('Working directory service is unavailable')
    const resolved = await directory.set(agent, target.path, signal)
    const cwd = directory.get(agent.session)
    if (cwd !== resolved) throw new Error('Workspace switch was superseded')
    return cwd
  }

  workspacesForAgent(agent: Agent): readonly {
    readonly workspaceId: WorkspaceId
    readonly path: string | undefined
    readonly default: boolean
    readonly title?: string | undefined
    readonly current?: boolean | undefined
  }[] {
    const actor = this.memberActor(agent)
    const ledger = this.requireLedger()
    const member = ledger.getMember(actor.memberId)!
    const workingDirectory = (agent as { readonly ctx?: { get(name: string): unknown } }).ctx?.get('workingDirectory') as
      | { get(session: Agent['session']): string | undefined }
      | undefined
    const liveCwd = (agent as { readonly session?: Agent['session'] }).session === undefined
      ? undefined
      : (workingDirectory?.get(agent.session) ?? (agent.session as { readonly header?: { readonly cwd?: string } }).header?.cwd)
    const entries = ledger.workspacesOf(actor.memberId).map(workspaceId => {
      const registered = this.ctx.workspaceRegistry.get(workspaceId)
      return {
        workspaceId,
        path: this.workspaceMainDirectory(registered),
        paths: this.workspaceDirectories(registered),
        title: registered?.title,
      }
    })
    const activeWorkspaceId = liveCwd === undefined ? undefined : deepestWorkspaceForPath(entries, liveCwd)
    return Object.freeze(entries.map(({ workspaceId, path, title }) => Object.freeze({
      workspaceId,
      path,
      default: workspaceId === member.workspaceId,
      ...(title === undefined ? {} : { title }),
      ...(liveCwd === undefined ? {} : { current: workspaceId === activeWorkspaceId }),
    })))
  }

  /** Agent-only bounded discovery projection; participation list carries registry titles when known. */
  viewForAgent(agent: Agent, request: AgentTeamViewRequest): AgentTeamView {
    const member = this.memberForAgent(agent)
    if (member === undefined) throw new Error('Agent is not an active Team Member')
    if (!this.requireLedger().participatesIn(member.memberId, request.workspaceId)) throw new Error('Member cannot view another Workspace')
    const view = this.requireLedger().view({ ...request, includeWorkspaceDirectory: true }, member.memberId)
    return Object.freeze({ ...view, workspaces: Object.freeze(view.workspaces.map(participation => {
      const title = this.ctx.workspaceRegistry.get(participation.workspaceId)?.title
      return title === undefined ? participation : Object.freeze({ ...participation, title })
    })) })
  }

  /**
   * The whole Team as the manager reads it. `viewForAgent` cannot answer for the
   * manager: it is a Member projection, and the manager holds no Member identity,
   * so participation, Project membership and message visibility have no meaning
   * here. This read carries no message body, Thread fact, credential or private
   * file content — only the directory, standing and switches a management
   * decision needs. Authorization is the live manager Agent itself, resolved
   * here rather than trusted from any request field.
   */
  managerOverviewForAgent(agent: Agent, request: AgentTeamManagerOverviewRequest): AgentTeamManagerOverview {
    this.requireManagerAgent(agent)
    const limit = request.limit ?? MANAGER_OVERVIEW_LIMIT
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('overview limit must be an integer between 1 and 100')
    const ledger = this.requireLedger()
    const registry = this.ctx.workspaceRegistry.list().slice().sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
    if (request.workspaceId !== undefined && !registry.some(workspace => workspace.id === request.workspaceId)) {
      throw new Error(`unknown Workspace '${request.workspaceId}'`)
    }
    const scoped = request.workspaceId === undefined ? registry : registry.filter(workspace => workspace.id === request.workspaceId)
    const directories = scoped.map(workspace => Object.freeze({
      workspace,
      directory: ledger.managerDirectory(workspace.id, request.projectRef),
    }))
    const projects = directories.flatMap(entry => entry.directory.projects)
    const members = [...new Set(directories.flatMap(entry => entry.directory.memberIds))].sort()
      .map(memberId => this.managerMemberEntry(ledger, memberId))
    const workspaces = directories.map(entry => Object.freeze({
      workspaceId: entry.workspace.id,
      ...(entry.workspace.title === undefined ? {} : { title: entry.workspace.title }),
      path: this.workspaceMainDirectory(entry.workspace) ?? '',
      projectCount: entry.directory.projects.length,
      memberCount: entry.directory.memberIds.length,
    }))
    const detail = request.memberRef === undefined ? undefined : this.managerMemberDetail(ledger, request.memberRef)
    const extraTools = request.extraTools === undefined
      ? undefined
      : queryManagerExtraTools(request.extraTools, request.memberRef, {
        snapshot: this.extraToolGrantsForClient({}),
        descriptions: this.managerToolDescriptions(),
        baselineNames: this.memberRuntime.toolPolicy.baselineToolNames(),
        previews: this.managerExtraToolPreviews,
        getMember: memberRef => ledger.getMember(memberRef),
      })
    return Object.freeze({
      workspaces: Object.freeze(workspaces.slice(0, limit)),
      projects: Object.freeze(projects.slice(0, limit)),
      members: Object.freeze(members.slice(0, limit)),
      switches: Object.freeze({ worker: this.workerEnabled() }),
      truncated: Object.freeze({
        workspaces: workspaces.length > limit,
        projects: projects.length > limit,
        members: members.length > limit,
      }),
      ...(detail === undefined ? {} : { member: detail }),
      ...(extraTools === undefined ? {} : { extraTools }),
    })
  }

  /**
   * Where one Member's current Session lives, for the manager's own read-only
   * inspection. The Member ref is the only address the caller supplies: the
   * Host resolves the current Session from the ledger, so a handle, a Workspace
   * population or a directory listing can never select a different log. The
   * answer is a locator, not evidence: the backend's own artifact location, the
   * installed reader script, and the running installation the reader resolves
   * its Harness packages from. A Session with no durable log is reported as
   * missing rather than as no work, because a live Session may not be flushed.
   */
  async managerSessionLocatorForAgent(agent: Agent, memberRef: AgentTeamMemberId): Promise<AgentTeamManagerSessionEvidenceLocator> {
    this.requireManagerAgent(agent)
    const member = this.requireLedger().requireMember(memberRef)
    const anchor = dshInstallAnchor()
    const reader = { script: managerSessionEvidenceScriptPath(), ...(anchor === undefined ? {} : { anchor }) }
    const base = { memberRef: member.memberId, handle: member.handle, sessionId: member.sessionId, reader }
    try {
      const snapshot = await this.sessionReader.stat(member.sessionId)
      if (snapshot === undefined) return Object.freeze({ ...base, state: 'missing' as const })
      if (snapshot.location === undefined) return Object.freeze({ ...base, state: 'pending' as const })
      return Object.freeze({ ...base, state: 'stored' as const, location: snapshot.location })
    } catch (error) {
      const failure = classifyStoredSessionFailure(error, member.sessionId)
      return Object.freeze({
        ...base, state: 'unreadable' as const,
        failure: Object.freeze({
          kind: failure.kind,
          detail: failure.detail,
          ...(failure.location === undefined ? {} : { location: failure.location }),
        }),
      })
    }
  }

  /**
   * The model routes a Member may run, in the model controller's own catalog.
   * Reusing that read instead of restating it is what keeps this list identical
   * to the Web member editor: one provider grouping, one reasoning-effort list,
   * and one isolated-failure channel a manager must never read as an empty
   * catalog. The member-selectable presets come from the isolated Team registry,
   * which deliberately does not carry the manager's own preset.
   */
  managerModelsForAgent(agent: Agent): Promise<AgentTeamManagerModels> {
    this.requireManagerAgent(agent)
    const modelController = agent.ctx.get('modelController')
    if (modelController === undefined) throw new Error('Model controller is unavailable')
    return modelController.catalog().then(catalog => Object.freeze({
      catalog,
      memberPresets: Object.freeze([MEMBER_SESSION_PRESET_ID]),
    }))
  }

  /**
   * Create one Member for the manager. The write reuses the Host's own
   * addition path — same queue, same activation, same receipt — so a Member
   * created here and one created in the Web Client are the same record; what
   * this adds is the manager authorization and the standing checks the manager
   * surface owes. The model route is checked against the model controller's
   * catalog after the idempotency answer, so a replay of a committed request
   * never fails on a catalog that moved since.
   */
  async managerCreateMemberForAgent(agent: Agent, request: AgentTeamManagerMemberCreateRequest): Promise<AgentTeamManagerMemberCreateResult> {
    const write = this.authorizeManagerWrite(agent, request.requestId)
    const description = request.description.trim()
    if (description === '') throw new Error('a Member the manager creates needs a description of its standing')
    await this.assertNewManagerModelRoute(agent, request.requestId, request.model)
    const managerExtraTools = request.extraTools === undefined
      ? undefined
      : {
          change: request.extraTools,
          requestDigest: digestManagerExtraToolsRequest({
            action: 'create',
            workspaceId: request.workspaceId,
            handle: request.handle,
            description,
            model: request.model,
            capabilities: request.capabilities,
            extraTools: request.extraTools,
          }),
        }
    const written = await write.commit(authorize => this.addMemberInternal({
      requestId: request.requestId,
      workspaceId: request.workspaceId,
      handle: request.handle,
      description,
      presetId: MEMBER_SESSION_PRESET_ID,
      ...(request.model === undefined ? {} : { model: request.model }),
      ...(request.capabilities === undefined ? {} : { capabilities: request.capabilities }),
      projectRefs: [],
    }, {
      modelValidated: true,
      authorize,
      ...(managerExtraTools === undefined ? {} : { managerExtraTools }),
    }))
    const extraToolsReadback = request.extraTools === undefined
      ? undefined
      : buildManagerExtraToolsWriteReadback(
        this.extraToolGrantsForClient({}),
        written.status.member,
        this.resolveMemberExtraToolGrants(written.status.member),
      )
    return Object.freeze({
      requestId: written.requestId,
      outcome: 'committed' as const,
      receipt: written.receipt,
      memberRef: written.status.member.memberId,
      workspaceIds: written.workspaceIds,
      status: written.status,
      ...(extraToolsReadback === undefined ? {} : { extraTools: extraToolsReadback }),
    })
  }

  /**
   * Record one Project's shared goal for the manager. Creation admits only
   * Members that are already active in the Workspace — the Host's own
   * admission rule — so a Member whose activation failed is reported through
   * its own receipt instead of silently joining the Project.
   */
  async managerCreateProjectForAgent(agent: Agent, request: AgentTeamManagerProjectCreateRequest): Promise<AgentTeamManagerProjectCreateResult> {
    const write = this.authorizeManagerWrite(agent, request.requestId)
    const description = request.description.trim()
    if (description === '') throw new Error('a Project the manager creates needs its shared goal as the description')
    const written = await write.commit(authorize => this.createProjectInternal({
      requestId: request.requestId,
      workspaceId: request.workspaceId,
      name: request.name,
      description,
    }, { authorize }))
    return Object.freeze({
      requestId: written.requestId,
      outcome: 'committed' as const,
      receipt: written.receipt,
      projectRef: written.project.projectRef,
      memberIds: written.memberIds,
    })
  }

  /**
   * Change one Agent Member's ownership of one Project for the manager: grant
   * it, replace what it answers for, or withdraw it. Eligibility is the
   * ledger's own rule — the Member must participate in the Workspace and be
   * enabled or suspended — and the grant itself constitutes Project
   * participation. A responsibility edit appends a new record instead of
   * withdrawing and re-granting, so the Member keeps its grant, its Main stream
   * attention and its history across the change.
   */
  async managerChangeProjectOwnerForAgent(agent: Agent, request: AgentTeamManagerProjectOwnerRequest): Promise<AgentTeamManagerProjectOwnerResult> {
    const write = this.authorizeManagerWrite(agent, request.requestId)
    this.requireWorkspace(request.workspaceId)
    // `add` names what the owner answers for; `update` replaces it and an empty
    // one records "unspecified"; `remove` describes nothing.
    const responsibility = request.action === 'remove' ? undefined : (request.responsibility ?? '').trim()
    if (request.action === 'add' && (responsibility === undefined || responsibility === '')) {
      throw new Error('an owner the manager grants needs the responsibility it answers for')
    }
    if (request.action === 'update' && request.responsibility === undefined) {
      throw new Error('an owner responsibility update needs the new responsibility; an empty one records that it is unspecified')
    }
    const written = await write.commit(async authorize => {
      const base = { requestId: request.requestId, workspaceId: request.workspaceId, projectRef: request.projectRef, memberId: request.memberRef }
      if (request.action === 'add') {
        const result = await this.addProjectOwnerInternal({ ...base, responsibility: responsibility ?? '' }, { authorize })
        return { receipt: result.receipt, projectRef: result.projectRef, responsibility: responsibility ?? '' }
      }
      if (request.action === 'update') {
        const result = await this.updateProjectOwnerInternal({ ...base, responsibility: responsibility ?? '' }, { authorize })
        return { receipt: result.receipt, projectRef: result.projectRef, responsibility: responsibility ?? '' }
      }
      const result = await this.removeProjectOwnerInternal(base, { authorize })
      return { receipt: result.receipt, projectRef: result.projectRef }
    })
    return Object.freeze({
      requestId: written.requestId,
      action: request.action,
      outcome: 'committed' as const,
      receipt: written.receipt,
      projectRef: written.projectRef,
      memberRef: request.memberRef,
      ...(written.responsibility === undefined ? {} : { responsibility: written.responsibility }),
    })
  }

  /**
   * Edit one Project for the manager: its display facts, or archival. A name or
   * goal the call leaves out keeps the value stored when the ledger's
   * serialized section runs, so a rename cannot write back a description the
   * Human changed while it was queued. Archival keeps every fact, releases the
   * Project's active Claims, clears the related Attention, and stops and clears
   * every subscription the Project owns; a cleanup that fails after the commit
   * is named in the answer instead of turning the durable decision into a
   * rejection.
   */
  async managerUpdateProjectForAgent(agent: Agent, request: AgentTeamManagerProjectUpdateRequest): Promise<AgentTeamManagerProjectUpdateResult> {
    const write = this.authorizeManagerWrite(agent, request.requestId)
    this.requireWorkspace(request.workspaceId)
    const name = this.validateManagerProjectUpdate(request)
    if (request.action === 'update') return this.updateManagerProject(request, name, write)
    return this.archiveManagerProject(request, write)
  }

  private validateManagerProjectUpdate(request: AgentTeamManagerProjectUpdateRequest): string | undefined {
    const name = request.name?.trim()
    if (request.action === 'update' && name === '') throw new Error('a Project the manager renames needs a non-empty name')
    if (request.action === 'update' && request.name === undefined && request.description === undefined) {
      throw new Error('project_update needs a name or a description to change; an archive changes the lifecycle instead')
    }
    if (request.action === 'archive' && (request.name !== undefined || request.description !== undefined)) {
      throw new Error('project_update archives a Project by ref alone; a name or goal belongs to the update action')
    }
    return name
  }

  private async updateManagerProject(request: AgentTeamManagerProjectUpdateRequest, name: string | undefined, write: ReturnType<AgentTeam['authorizeManagerWrite']>): Promise<AgentTeamManagerProjectUpdateResult> {
    const written = await write.commit(async authorize => {
      const result = await this.updateProjectInternal({
        requestId: request.requestId,
        workspaceId: request.workspaceId,
        projectRef: request.projectRef,
        ...(name === undefined ? {} : { name }),
        ...(request.description === undefined ? {} : { description: request.description }),
      }, { authorize })
      return { receipt: result.receipt }
    })
    // A replay resolves to the Project as it was at its own commit; the answer
    // reads the row as it stands, so a retry never reports a name or goal a
    // later edit already replaced.
    const project = this.requireLedger().getProject(request.projectRef)
    if (project === undefined) throw new Error(`unknown Project '${request.projectRef}'`)
    return Object.freeze({
      requestId: written.requestId,
      action: request.action,
      outcome: 'committed' as const,
      receipt: written.receipt,
      projectRef: project.projectRef,
      name: project.name,
      description: project.description,
      state: project.state,
    })
  }

  private async archiveManagerProject(request: AgentTeamManagerProjectUpdateRequest, write: ReturnType<AgentTeam['authorizeManagerWrite']>): Promise<AgentTeamManagerProjectUpdateResult> {
    const written = await write.commit(async authorize => {
      const result = await this.archiveProjectInternal({
        requestId: request.requestId, workspaceId: request.workspaceId, projectRef: request.projectRef,
      }, { authorize })
      return { receipt: result.receipt, project: result.project, releasedClaims: result.releasedClaims.length }
    })
    // The decision is durable; the cleanup that follows it is a separate effect.
    let cleanupWarning: string | undefined
    const subscriptionsCleared = await this.forgetProjectSubscriptions(request.projectRef, (message) => { cleanupWarning ??= message })
    return Object.freeze({
      requestId: written.requestId,
      action: request.action,
      outcome: 'committed' as const,
      receipt: written.receipt,
      projectRef: written.project.projectRef,
      name: written.project.name,
      description: written.project.description,
      state: written.project.state,
      releasedClaims: written.releasedClaims,
      subscriptionsCleared,
      ...(cleanupWarning === undefined ? {} : { cleanupWarning }),
    })
  }

  /**
   * Edit one Member's mutable facts for the manager: description, model, and
   * capabilities, never its handle or preset. Every field left absent keeps the
   * value stored when the ledger's serialized section runs, so a partial edit
   * never writes back an older snapshot; a capability override is cleared only
   * by an explicit `null`, so "unchanged" and "cleared" stay different
   * requests. The route is checked against the model controller's catalog
   * only while the request is new, so a replay of a committed edit answers its
   * original receipt even when the catalog moved since.
   */
  async managerUpdateMemberForAgent(agent: Agent, request: AgentTeamManagerMemberUpdateRequest): Promise<AgentTeamManagerMemberUpdateResult> {
    const write = this.authorizeManagerWrite(agent, request.requestId)
    const description = request.description?.trim()
    if (description === '') throw new Error('a Member the manager edits needs a non-empty description of its standing')
    await this.assertNewManagerModelRoute(agent, request.requestId, request.model)
    const managerExtraTools = request.extraTools === undefined
      ? undefined
      : {
          change: request.extraTools,
          requestDigest: digestManagerExtraToolsRequest({
            action: 'update',
            memberRef: request.memberRef,
            description,
            model: request.model,
            capabilities: request.capabilities,
            extraTools: request.extraTools,
          }),
        }
    const written = await write.commit(authorize => this.updateMemberInternal({
      requestId: request.requestId,
      memberId: request.memberRef,
      ...(description === undefined ? {} : { description }),
      ...(request.model === undefined ? {} : { model: request.model }),
      ...(request.capabilities === undefined ? {} : { capabilities: request.capabilities }),
    }, {
      authorize,
      modelValidated: true,
      reportApplyFailure: true,
      ...(managerExtraTools === undefined ? {} : { managerExtraTools }),
    }))
    const extraToolsReadback = request.extraTools === undefined
      ? undefined
      : buildManagerExtraToolsWriteReadback(
        this.extraToolGrantsForClient({}),
        written.status.member,
        this.resolveMemberExtraToolGrants(written.status.member),
      )
    return Object.freeze({
      requestId: written.requestId,
      outcome: 'committed' as const,
      receipt: written.receipt,
      memberRef: request.memberRef,
      status: written.status,
      effect: written.effect,
      ...(extraToolsReadback === undefined ? {} : { extraTools: extraToolsReadback }),
    })
  }

  /**
   * Change one Member's lifecycle for the manager. `suspend`, `resume`, and
   * `archive` are the ledger's own operations, re-authorized inside its
   * serialized section; `recover` writes no ledger record, so it re-checks the
   * manager inside the lifecycle section it actually runs in and names the
   * Workspace whose participation the Host verifies.
   */
  async managerSetMemberStateForAgent(agent: Agent, request: AgentTeamManagerMemberStateRequest): Promise<AgentTeamManagerMemberStateResult> {
    const write = this.authorizeManagerWrite(agent, request.requestId)
    if (request.action === 'recover') return this.recoverManagerMember(request, write)
    const written = await write.commit(async authorize => {
      if (request.action === 'suspend') {
        const result = await this.suspendMemberInternal({ requestId: request.requestId, memberId: request.memberRef }, { authorize })
        return { receipt: result.receipt, status: result.status }
      }
      if (request.action === 'resume') {
        const result = await this.resumeMemberInternal({ requestId: request.requestId, memberId: request.memberRef }, { authorize })
        return { receipt: result.receipt, status: result.status }
      }
      const result = await this.archiveMemberInternal({ requestId: request.requestId, memberId: request.memberRef }, { authorize })
      return {
        receipt: result.receipt,
        status: this.memberStatus(result.member),
        releasedClaims: result.releasedClaims.length,
        removedAttention: result.removedAttention.length,
      }
    })
    return Object.freeze({
      requestId: written.requestId,
      action: request.action,
      outcome: 'committed' as const,
      receipt: written.receipt,
      memberRef: request.memberRef,
      status: written.status,
      ...(written.releasedClaims === undefined ? {} : { releasedClaims: written.releasedClaims }),
      ...(written.removedAttention === undefined ? {} : { removedAttention: written.removedAttention }),
    })
  }

  /**
   * Change one Member's Workspace participation for the manager. Joining is a
   * pure relation and never moves the Member's Session; leaving the creation
   * Workspace stays refused by the ledger, which points at archival instead.
   */
  async managerChangeMemberWorkspaceForAgent(agent: Agent, request: AgentTeamManagerMemberWorkspaceRequest): Promise<AgentTeamManagerMemberWorkspaceResult> {
    const write = this.authorizeManagerWrite(agent, request.requestId)
    this.requireWorkspace(request.workspaceId)
    const written = await write.commit(async authorize => {
      if (request.action === 'join') {
        const result = await this.joinWorkspaceInternal({ requestId: request.requestId, workspaceId: request.workspaceId, memberId: request.memberRef }, { authorize })
        return { receipt: result.receipt }
      }
      const result = await this.leaveWorkspaceInternal({ requestId: request.requestId, workspaceId: request.workspaceId, memberId: request.memberRef }, { authorize })
      return { receipt: result.receipt, releasedClaims: result.releasedClaims.length, removedAttention: result.removedAttention.length }
    })
    return Object.freeze({
      requestId: written.requestId,
      outcome: 'committed' as const,
      receipt: written.receipt,
      memberRef: request.memberRef,
      workspaceId: request.workspaceId,
      workspaceIds: this.requireLedger().workspacesOf(request.memberRef),
      ...(written.releasedClaims === undefined ? {} : { releasedClaims: written.releasedClaims }),
      ...(written.removedAttention === undefined ? {} : { removedAttention: written.removedAttention }),
    })
  }

  private authorizeManagerWrite(agent: Agent, requestId: AgentTeamRequestId) {
    this.requireManagerAgent(agent)
    const authorize = () => this.requireManagerAgent(agent)
    return {
      authorize,
      commit: <R extends { readonly receipt: AgentTeamOperationReceipt }>(write: (authorize: () => void) => Promise<R>) =>
        this.commitManagerWrite(agent.id, requestId, () => write(authorize)),
    }
  }

  /**
   * Run one management write and answer its durable result. A refusal throws
   * before any append, so an error whose text names a reason means nothing was
   * written. An error raised after the ledger recorded the intent — a failed
   * activation, notification, or projection — still answers committed: the
   * same requestId is replayed, which the ledger resolves to the original
   * receipt instead of writing twice, so a half-finished write is reported
   * rather than retried into a duplicate.
   */
  private async commitManagerWrite<R extends { readonly receipt: AgentTeamOperationReceipt }>(
    sessionId: SessionId,
    requestId: AgentTeamRequestId,
    write: () => Promise<R>,
  ): Promise<R & { readonly requestId: AgentTeamRequestId }> {
    try {
      const result = Object.freeze({ requestId, ...await write() })
      this.ctx.logger.info(`agent-team: manager write committed sessionId=${sessionId} requestId=${requestId} operationId=${result.receipt.operationId}`)
      return result
    } catch (error) {
      if (!this.requireLedger().hasCommitted(requestId)) throw error
      const result = Object.freeze({ requestId, ...await write() })
      this.ctx.logger.info(`agent-team: manager write replayed sessionId=${sessionId} requestId=${requestId} operationId=${result.receipt.operationId}`)
      return result
    }
  }

  private async recoverManagerMember(request: AgentTeamManagerMemberStateRequest, write: ReturnType<AgentTeam['authorizeManagerWrite']>): Promise<AgentTeamManagerMemberStateResult> {
    if (request.workspaceId === undefined) throw new Error('member_state recover needs the Workspace id the Member participates in')
    const workspaceId = request.workspaceId
    // A recovery has no ledger section of its own: this queue entry is the
    // critical section, so the manager is re-checked inside it (by the
    // internal path, which owns the one authorize call) and not only at the
    // tool entry.
    const recovered = await this.enqueueLifecycle(request.memberRef, async () =>
      this.recoverMemberInternal({ requestId: request.requestId, workspaceId, memberId: request.memberRef }, { authorize: write.authorize }))
    return Object.freeze({
      requestId: request.requestId,
      action: request.action,
      outcome: 'runtime-only' as const,
      memberRef: request.memberRef,
      status: recovered.status,
    })
  }

  private managerMemberEntry(ledger: AgentTeamLedger, memberId: AgentTeamMemberId): AgentTeamManagerMemberEntry {
    const member = ledger.requireMember(memberId)
    const status = this.memberStatus(member)
    return Object.freeze({
      memberRef: member.memberId,
      handle: member.handle,
      description: member.description,
      creationWorkspaceId: member.workspaceId,
      workspaceIds: ledger.workspacesOf(memberId),
      availability: status.availability,
      presence: status.presence,
      ...(status.diagnostic === undefined ? {} : { diagnostic: status.diagnostic }),
      ...(member.model === undefined ? {} : { model: member.model }),
      ...(member.capabilities === undefined ? {} : { capabilities: member.capabilities }),
      capabilityState: status.capabilityState,
      ...(status.capabilityWarnings === undefined ? {} : { capabilityWarnings: status.capabilityWarnings }),
      owns: ledger.ownedProjects(memberId),
    })
  }

  /** Collect raw tool descriptions from Host discovery registrations for Manager-side sanitization. */
  private managerToolDescriptions(): Map<string, string | undefined> {
    const registrations = teamRegistrations(this.ctx)
    const descriptions = new Map<string, string | undefined>()
    for (const tool of registrations.getAll()) {
      if (!descriptions.has(tool.name) || (descriptions.get(tool.name) === undefined && tool.description !== undefined)) {
        descriptions.set(tool.name, tool.description)
      }
    }
    for (const handle of this.handles.values()) {
      const scope = scopeOf(handle.agent.ctx)
      if (scope === undefined) continue
      for (const tool of registrations.getAll(scope)) {
        if (!descriptions.has(tool.name) || (descriptions.get(tool.name) === undefined && tool.description !== undefined)) {
          descriptions.set(tool.name, tool.description)
        }
      }
    }
    return descriptions
  }

  /** One Member read by ref: the private directory a later write targets, and nothing beyond it. */
  private managerMemberDetail(ledger: AgentTeamLedger, memberId: AgentTeamMemberId): AgentTeamManagerMemberDetail {
    const member = ledger.requireMember(memberId)
    let extraToolsSummary: ReturnType<typeof buildMemberExtraToolsSummary> | undefined
    try {
      extraToolsSummary = buildMemberExtraToolsSummary(this.extraToolGrantsForClient({}), memberId)
    } catch {
      // Keep member detail readable even when profile settings are temporarily unreadable.
    }
    return Object.freeze({
      memberRef: member.memberId,
      handle: member.handle,
      description: member.description,
      impact: ledger.memberImpact(memberId),
      // The recorded path may carry a legacy colon segment; the live directory
      // is always the sanitized spelling member-context also answers with.
      privateMemoryPath: memberMemoryDirectoryPath(member),
      ...(member.capabilities === undefined ? {} : { capabilities: member.capabilities }),
      owns: ledger.ownedProjects(memberId),
      ...(extraToolsSummary === undefined ? {} : { extraToolsSummary }),
    })
  }

  /**
   * Tool admission does not protect direct Host calls or writes queued across
   * manager replacement. Check live identity, not lineage; commit paths recheck
   * it inside serialization because a queued caller can lose authority.
   */
  private requireManagerAgent(agent: Agent): void {
    if (this.managerRuntime === undefined || !this.managerRuntime.isCurrentManagerAgent(agent)) {
      throw new Error('team manager tool requires the live Team manager Session')
    }
  }

  validateLedger(): void {
    this.requireLedger().validate()
  }

  /**
   * Validate the durable ledger for the invariant's mount check. The
   * constructor already re-derived every durable record against its own
   * scratch projection, so this adopts that conclusion once while nothing has
   * committed since; every other call, and every commit-driven validation,
   * replays the whole table again.
   */
  validateLedgerAtMount(): void {
    this.requireLedger().validateAtMount()
  }

  /**
   * Why a carried-input replay did not run. Each reason is a state the Host
   * accepts and continues from, never an error: a blocked replay would turn a
   * problem in a Session the Member no longer runs in into permanent
   * unavailability.
   */
  private skipCarriedInput(memberId: AgentTeamMemberId, previousSessionId: SessionId, reason: 'started-generation' | 'corrupt' | 'missing' | 'refused', detail?: string): 0 {
    const member = this.memberLabel(memberId)
    if (reason === 'started-generation') {
      // Nothing is lost: the carried input was delivered after activation (or
      // superseded) before the generation's first own turn could run.
      this.ctx.logger.info(`agent-team: skipping carried-input replay for member '${member}': the current Session '${previousSessionId}' already started a generation`)
      return 0
    }
    const fault = reason === 'corrupt'
      ? 'is corrupt'
      : reason === 'missing'
        // A deleted or moved-away artifact is gone for good, exactly like
        // corruption: refusing the Member over input nobody can recover only
        // adds permanent unavailability to the loss.
        ? 'no longer exists in storage'
        : 'is refused by the session-format migration'
    this.ctx.logger.warn(`agent-team: previous Session '${previousSessionId}' holding carried input for member '${member}' ${fault}: ${detail}; skipping the replay`)
    return 0
  }

  private async replayCarriedInput(member: AgentTeamAgentMember, agent: Agent, generationStarted: boolean): Promise<number> {
    const transition = this.requireLedger().lastTransitionForMember(member.memberId)
    if (transition === undefined || transition.targetSessionId !== agent.session.id) return 0
    if (generationStarted && transition.inputFromSeq === undefined) return this.skipCarriedInput(member.memberId, agent.session.id, 'started-generation')
    let inspectionEvents: readonly SessionEvent[]
    let inspectionInherited: SessionLogOffset
    const previousRead = await this.sessionReader.read(transition.previousSessionId)
    if (!previousRead.ok) {
      const failure = previousRead.failure
      if (failure.kind === 'corrupt') return this.skipCarriedInput(member.memberId, transition.previousSessionId, 'corrupt', failure.detail)
      if (failure.kind === 'missing') return this.skipCarriedInput(member.memberId, transition.previousSessionId, 'missing', failure.detail)
      if (failure.kind === 'refused') return this.skipCarriedInput(member.memberId, transition.previousSessionId, 'refused', failure.detail)
      throw new StoredSessionReadError(`the previous Session '${transition.previousSessionId}' holding the Member's carried input is unreadable (${failure.kind}): ${failure.detail}`, failure)
    }
    inspectionEvents = previousRead.inspection.events
    inspectionInherited = previousRead.inspection.inheritedEventCount
    const state = foldTeamContextProjection(
      inspectionEvents,
      { sessionId: transition.previousSessionId, inheritedEventCount: inspectionInherited,
        ...(transition.inputFromSeq === undefined ? {} : { inputFromSeq: transition.inputFromSeq }) },
    )
    const carried = carriedInputOf(state, inspectionEvents)
    if (carried.length === 0) return 0
    const known = new Set<string>()
    for (const event of agent.session.ownEvents()) {
      if (event.type !== 'user/message') continue
      const id = (event.data as { id?: string }).id
      if (id !== undefined) known.add(id)
    }
    for (const pending of [...agent.inbox.nextStep, ...agent.inbox.nextTurn]) {
      known.add(pending.id)
    }
    let redelivered = 0
    for (const message of carried) {
      if (known.has(message.id)) continue
      agent.followup(message)
      redelivered += 1
    }
    if (redelivered > 0) this.ctx.logger.info(`agent-team: redelivered ${redelivered} carried input message(s) for member '${this.memberLabel(member.memberId)}' after the generation crash recovery`)
    return redelivered
  }

  /**
   * Jobs this Agent owns that cannot survive a generation swap: any
   * running/stopping job, and any settled job whose terminal output was
   * never reported (disposal would silently discard it). In-place hard
   * compaction is exempt — it never cancels the owner.
   */
  private ownedJobsBlockingRecycle(agent: Agent): readonly string[] {
    const jobs = agent.ctx.get('jobs')
    if (jobs === undefined) return []
    return jobs.list(agent)
      .filter((job: { status: string; reported: boolean }) => job.status === 'running' || job.status === 'stopping' || ((job.status === 'completed' || job.status === 'killed' || job.status === 'failed') && !job.reported))
      .map((job: { id: string; label: string }) => `${job.label} (${job.id})`)
  }

  private async changeAttentionAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamThreadAttentionRequest): Promise<AgentTeamThreadAttentionResult | AgentTeamMainAttentionResult> {
    const result = await this.requireLedger().changeAttention({ ...request, actor })
    return this.committedValue(result)
  }

  private async promoteThreadAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamPromoteThreadRequest): Promise<AgentTeamPromoteThreadResult> {
    const result = await this.requireLedger().promoteThread({ ...request, actor })
    this.emitCommittedOutcome(result)
    return result.value
  }

  private async transferTaskAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamTransferTaskRequest): Promise<AgentTeamTransferTaskResult> {
    const result = await this.requireLedger().transferTask({ ...request, actor })
    this.emitCommittedOutcome(result)
    return result.value
  }

  private async cancelMemberReminderAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: Omit<AgentTeamMemberReminderCancelRequest, 'actor'>): Promise<AgentTeamMemberReminderCancelResult> {
    const result = await this.requireLedger().cancelMemberReminder({ ...request, actor })
    return this.committedValue(result)
  }

  private mainStreamHistoryAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamMainStreamHistoryRequest): AgentTeamMainStreamHistory {
    return this.requireLedger().mainStreamHistory(actor, request)
  }

  private taskBoardAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamTaskBoardRequest): AgentTeamTaskBoard {
    return this.requireLedger().taskBoard(actor, request)
  }

  private inboxAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamInboxRequest): AgentTeamInbox {
    return this.requireLedger().inbox(actor, request)
  }

  private threadHistoryAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamThreadHistoryRequest): AgentTeamThreadHistory {
    return this.withWorkerStates(this.requireLedger().threadHistory(actor, request))
  }

  private async changeTaskAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamTaskRequest): Promise<AgentTeamLedgerResult<AgentTeamTaskResult>> {
    const result = await this.requireLedger().changeTask({ ...request, actor })
    this.emitCommittedOutcome(result)
    return result
  }

  private async readThreadAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamThreadReadRequest,
    select?: (read: AgentTeamThreadReadResult) => number,
  ): Promise<AgentTeamThreadReadOutcome> {
    const result = await this.requireLedger().readThread({ ...request, actor }, select)
    this.committedValue(result)
    return result
  }

  private committedValue<T extends { readonly receipt?: AgentTeamOperationReceipt }>(
    result: { readonly committed: boolean; readonly value: T },
  ): T {
    if (result.committed && result.value.receipt !== undefined) this.emitCommitted(result.value.receipt)
    return result.value
  }

  private emitCommittedOutcome<T extends { readonly kind: string; readonly receipt?: AgentTeamOperationReceipt }>(
    result: { readonly committed: boolean; readonly value: T },
  ): void {
    if (result.committed && result.value.kind === 'committed' && result.value.receipt !== undefined) this.emitCommitted(result.value.receipt)
  }

  /**
   * Shared append envelope for both message commits: resolve uploads, append through the chosen ledger method, emit the committed receipt,
   * and on failure drop the cache entries this attempt prepared. Keeping the order here once stops send and reply from drifting.
   */
  private commitMessageAs<
    Req extends { readonly requestId: AgentTeamRequestId; readonly body: string; readonly attachments?: readonly AgentTeamAttachmentId[] | undefined; readonly attachmentPaths?: readonly string[] | undefined },
    Res extends { readonly kind: string; readonly receipt?: AgentTeamOperationReceipt },
  >(
    actor: AgentTeamHumanActor | AgentTeamMemberActor,
    request: Req,
    commit: (authorized: Req & { readonly actor: AgentTeamHumanActor | AgentTeamMemberActor; readonly body: string; readonly resolvedAttachments?: readonly AgentTeamMessageAttachment[] }) => Promise<{ readonly committed: boolean; readonly value: Res }>,
    agent?: Agent,
  ): Promise<Res> {
    return withMessageAttachmentEntries(attachmentsRoot(), request, async () => {
      try {
        const metadata = await this.resolveMessageAttachments(request, actor, agent)
        const result = await commit({
          ...request, body: this.appendAttachmentLines(request.body, metadata),
          ...(metadata.length === 0 ? {} : { resolvedAttachments: metadata }),
          actor,
        })
        this.emitCommittedOutcome(result)
        return result.value
      } catch (error) {
        await this.dropUnreferencedPrepared(request, error)
        throw error
      }
    })
  }

  private startThreadAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamStartThreadRequest, agent?: Agent): Promise<AgentTeamStartThreadResult> {
    return this.commitMessageAs(actor, request, authorized => this.requireLedger().startThread(authorized), agent)
  }

  private postMainMessageAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamPostMainMessageRequest, agent?: Agent): Promise<AgentTeamPostMainMessageResult> {
    return this.commitMessageAs(actor, request, authorized => this.requireLedger().postMainMessage(authorized), agent)
  }

  private async readMainStreamAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamMainStreamReadRequest,
    select?: (read: AgentTeamMainStreamReadResult) => number,
  ): Promise<AgentTeamMainStreamReadResult> {
    const result = await this.requireLedger().readMainStream({ ...request, actor }, select)
    return this.committedValue(result)
  }

  /** Read one Message back verbatim, whoever is asking. */
  private readMessageAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamReadMessageRequest): AgentTeamReadMessageResult {
    return this.requireLedger().readMessage(actor, request)
  }

  private replyAs(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamReplyRequest, agent?: Agent): Promise<AgentTeamReplyResult> {
    return this.commitMessageAs(actor, request, authorized => this.requireLedger().reply(authorized), agent)
  }

  /**
   * After a failed message or reply attempt, remove the request-stable cache copies it could have prepared unless a committed Message references them.
   * The ledger's reference set is the guard; uploads are untouched (the GC owns unreferenced ones). Cleanup failures are logged and never mask the original error.
   */
  private async dropUnreferencedPrepared(request: { readonly requestId: AgentTeamRequestId; readonly attachmentPaths?: readonly string[] | undefined }, cause: unknown): Promise<void> {
    const prepared = (request.attachmentPaths ?? []).map((_, index) => pathAttachmentId(request.requestId, index))
    if (prepared.length === 0) return
    let referenced: ReadonlySet<AgentTeamAttachmentId>
    try {
      referenced = this.requireLedger().referencedAttachmentIds()
    } catch (failure) {
      this.ctx.logger.warn(`agent-team: could not consult the attachment reference set after a failed message attempt (${String(cause)}): ${String(failure)}`)
      return
    }
    for (const attachmentId of prepared) {
      if (referenced.has(attachmentId)) continue
      try {
        await removeAttachment(attachmentsRoot(), attachmentId)
      } catch (failure) {
        this.ctx.logger.warn(`agent-team: could not drop unreferenced prepared attachment '${attachmentId}' after a failed message attempt: ${String(failure)}`)
      }
    }
  }

  private humanCall(workspaceId: AgentTeamViewRequest['workspaceId']): AgentTeamHumanActor {
    this.requireAccepting()
    this.requireWorkspace(workspaceId)
    return agentTeamHumanActor()
  }

  private memberCall(agent: Agent, workspaceId: AgentTeamViewRequest['workspaceId']): AgentTeamMemberActor {
    this.requireAccepting()
    this.requireWorkspace(workspaceId)
    return this.memberReadActor(agent, workspaceId)
  }

  // Projection reads intentionally omit the write-side accepting and registry fences.
  private memberReadActor(agent: Agent, workspaceId: WorkspaceId): AgentTeamMemberActor {
    const actor = this.memberActor(agent)
    this.requireAgentWorkspace(actor, workspaceId)
    return actor
  }

  private memberActor(agent: Agent): AgentTeamMemberActor {
    const member = this.memberForAgent(agent)
    if (member === undefined) throw new Error('Agent is not an active Team Member')
    return Object.freeze({ kind: 'member', memberId: member.memberId, handle: member.handle })
  }

  private requireAgentWorkspace(actor: AgentTeamMemberActor, workspaceId: AgentTeamViewRequest['workspaceId']): void {
    if (!this.requireLedger().participatesIn(actor.memberId, workspaceId)) throw new Error('Member cannot mutate another Workspace')
  }

  /**
   * Reject a model route the Host cannot serve: an unregistered provider has no
   * adapter at all, so the Member would be created and fail its first turn with
   * an unrelated message. Checked here so the caller sees the real reason.
   */
  private async assertModelRoute(model: AgentTeamModelSelection | null | undefined): Promise<void> {
    // No route to check: absent keeps the stored selection and null clears it.
    if (model === undefined || model === null) return
    const controller = this.ctx.get('modelController')
    if (controller !== undefined) return this.assertCatalogRoute(await controller.catalog(), model)
    // No LLM service means no adapter to check against. It is read through `get`, not `ctx.llm`: the Host does not hard-inject it,
    // and an undeclared property read throws instead of yielding `undefined`.
    const llm = this.ctx.get('llm')
    const providers = llm === undefined ? undefined : llm.listProviders()
    if (providers !== undefined && !providers.some(provider => provider.id === model.provider)) {
      throw new Error(`provider '${model.provider}' is not registered`)
    }
    // Validate a pinned route's reasoning effort against the adapter's own
    // metadata when the LLM service is reachable; unknown routes defer to the
    // LLM layer's runtime check at call time.
    if (model.reasoningEffort === undefined || llm === undefined) return
    let resolved: Awaited<ReturnType<typeof llm.resolveModelInfo>>
    try {
      resolved = await llm.resolveModelInfo(model.provider, model.model)
    } catch (error) {
      if (error instanceof Error && error.message.includes('is not supported by')) throw error
      return
    }
    const efforts = resolved.reasoning?.efforts ?? []
    if (efforts.length > 0 && !efforts.some(effort => effort.id === model.reasoningEffort)) {
      throw new Error(`reasoning effort '${model.reasoningEffort}' is not supported by ${model.provider}/${model.model}`)
    }
  }

  private async assertNewManagerModelRoute(agent: Agent, requestId: AgentTeamRequestId, model: AgentTeamModelSelection | null | undefined): Promise<void> {
    if (model === undefined || model === null || this.requireLedger().hasCommitted(requestId)) return
    const controller = agent.ctx.get('modelController')
    if (controller === undefined) throw new Error('Model controller is unavailable')
    this.assertCatalogRoute(await controller.catalog(), model)
  }

  private assertCatalogRoute(catalog: AgentTeamManagerModels['catalog'], model: AgentTeamModelSelection): void {
    const failure = catalog.failures.find(provider => provider.id === model.provider)
    if (failure !== undefined) {
      throw new Error(`the model catalog for provider '${model.provider}' could not be read: ${failure.message}`)
    }
    const group = catalog.groups.find(provider => provider.id === model.provider)
    if (group === undefined) throw new Error(`provider '${model.provider}' is not in the model catalog`)
    const entry = group.models.find(candidate => candidate.id === model.model)
    if (entry === undefined) throw new Error(`model '${model.model}' is not offered by provider '${model.provider}'`)
    if (model.reasoningEffort === undefined) return
    const efforts = entry.reasoning?.efforts ?? []
    if (efforts.length > 0 && !efforts.some(effort => effort.id === model.reasoningEffort)) {
      throw new Error(`reasoning effort '${model.reasoningEffort}' is not supported by ${model.provider}/${model.model}`)
    }
  }

  /**
   * Session headers currently durable in the persistence backend. A disposed Session's log is retired without awaiting,
   * so the JSONL backend's transient win32 staging directories (.dsh-mkdir-*) can surface as ENOENT; the idempotent read backs off briefly.
   */
  private async persistedSessionHeaders(signal?: AbortSignal) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const listing = this.ctx.sessionPersistence.list(signal === undefined ? undefined : { signal })
        if (signal === undefined) return await listing
        // Passing the signal lets a cooperative backend cancel its I/O; the
        // race also releases Team teardown from a backend that never settles.
        let onAbort!: () => void
        const cancelled = new Promise<never>((_, reject) => {
          onAbort = () => { reject(signal.reason instanceof Error ? signal.reason : new Error('Team Host is shutting down')) }
          signal.addEventListener('abort', onAbort, { once: true })
        })
        try {
          if (signal.aborted) onAbort()
          return await Promise.race([listing, cancelled])
        } finally {
          signal.removeEventListener('abort', onAbort)
        }
      } catch (error) {
        if (signal?.aborted || attempt >= 3 || (error as NodeJS.ErrnoException | null)?.code !== 'ENOENT') throw error
        await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 25))
      }
    }
  }

  /**
   * Register the owner guidance in one Member generation's scope. The provider
   * reads ownership and the Worker switch at every assembly, so a grant, a
   * withdrawal, or a switch flip changes the prompt without re-registering it,
   * and the section is resident: compaction rewrites messages, never sections.
   */
  private installProjectOwnerGuidance(agentCtx: Context, member: AgentTeamAgentMember): void {
    agentCtx.systemPrompt.section({
      name: PROJECT_OWNER_SECTION,
      order: agentCtx.systemPrompt.getSectionOrder('TEAM_POLICY'),
      text: () => projectOwnerGuidance({
        ownsProject: (this.ledger?.ownedProjects(member.memberId).length ?? 0) > 0,
        workerEnabled: this.workerEnabled(),
      }),
    })
  }

  /** Own-scope foreign tools cannot be masked by the current restriction API; make their denied status explicit instead. */
  private installToolAvailabilityGuidance(agentCtx: Context, member: AgentTeamAgentMember): void {
    agentCtx.systemPrompt.section({
      name: TOOL_AVAILABILITY_SECTION,
      order: agentCtx.systemPrompt.getSectionOrder('TEAM_POLICY'),
      text: () => toolAvailabilityGuidance(this.memberRuntime.toolPolicy.visibleDeniedToolNames(agentCtx, member.memberId)),
    })
  }

  /**
   * Idempotent while a handle exists; activation failures become diagnostics rather than escaping.
   * An archive or shutdown racing activation leaves no live handle.
   */
  private async activateMember(member: AgentTeamAgentMember, options: MemberActivationOptions = {}): Promise<void> {
    if (this.handles.has(member.memberId)) return
    this.sessionOwnershipBlocked.delete(member.memberId)
    let created: AgentHandle | undefined
    try {
      const { workspace, workspacePath, persisted } = await this.resolveMemberActivation(member, options)
      if (await this.recycleColdMemberActivation(member, persisted, options)) return
      // AgentOptions carries the whole configured route, so a fresh Session records its effort on the first request instead of through a synthetic selection event.
      const selection = member.model ?? this.ctx.agentDefaultModel.currentSelection()
      const agentOptions = { ...selection }
      const setup = this.memberSessionSetup(member, persisted, selection)
      // The Session this generation replaces, read from the ledger's transition record when the caller names none:
      // a crash between the durable swap commit and this activation recreates the Session from the ledger binding alone.
      // The Host session header does NOT carry it: a rollover's lineage is the ledger's own transition, and `parentSession`
      // now names a subagent's creator, so writing it here would misreport the relation to every reader of the header.
      const lineageParent = options.forkedFrom ?? (!persisted ? this.requireLedger().previousSessionForMember(member.memberId) : undefined)
      created = await this.openMemberSession(member, workspacePath, persisted, agentOptions, setup, options)
      await this.attachMemberSession(member, created, workspace)
      if (!await this.publishMemberHandle(member, created)) return
      const recoveryCarried = await this.recoverMemberGenerationInput(member, created, persisted, lineageParent)
      this.notifyActivatedMember(created, lineageParent, recoveryCarried, options)
    } catch (error) {
      await this.cleanupMemberActivationFailure(member, created, error)
    } finally {
      this.emitMemberPresenceChanged(member)
    }
  }

  private async resolveMemberActivation(member: AgentTeamAgentMember, options: MemberActivationOptions) {
    const workspace = this.requireWorkspace(member.workspaceId)
    const workspacePath = options.knownWorkspacePath ?? this.workspaceMainDirectory(workspace)
    if (workspacePath === undefined) throw new Error(`Workspace '${member.workspaceId}' has no configured directory`)
    // Existing Members carry the pre-sanitization ledger path; activation
    // migrates it onto the sanitized directory before provisioning.
    await initializeMemberPrivateMemory(localMemberMemoryDirectory(member.memberId), {
      legacyPath: member.privateMemoryPath,
      warn: message => this.ctx.logger.warn(message),
    })
    const persisted = options.knownSessions !== undefined ? options.knownSessions.has(member.sessionId)
      : await this.sessionPersisted(member.sessionId)
    return { workspace, workspacePath, persisted }
  }

  private async recycleColdMemberActivation(member: AgentTeamAgentMember, persisted: boolean, options: MemberActivationOptions): Promise<boolean> {
    // Explicit resume and ordinary wake paths may replace a cold stored
    // generation before it receives input. Host startup passes
    // `skipColdRecycle` so restarting preserves the current visible Session.
    // A planned activation of a successor (`forkedFrom`) never re-decides;
    // the swap that built it already did.
    if (options.forkedFrom === undefined && persisted && options.skipColdRecycle !== true) {
      const plan = await this.planStoredWake(member.sessionId)
      if (plan.action === 'recycle') {
        this.ctx.logger.info(`agent-team: activating ${this.memberScope(member.memberId, member.sessionId)} swaps ${this.wakeRecycleLogText(plan)}`)
        await this.contextManagement.requestRecycle(member.memberId, member)
        return true
      }
    }
    return false
  }

  private memberSessionSetup(member: AgentTeamAgentMember, persisted: boolean, selection: AgentTeamModelSelection) {
    return async (agentCtx: Context, agent: Agent) => {
      try {
        await this.ctx.agentPresets.mount(agentCtx, member.presetId)
        this.memberRuntime.toolPolicy.applyMemberToolPolicy(agentCtx, member, this.workerEnabled(), this.resolveMemberExtraToolGrants(member))
        this.validateMemberPreset(agentCtx)
      } catch (error) {
        // Tag composition failures with their own class: the activation
        // diagnostic routes preset-composition (install/runtime split)
        // failures by type, not by matching message text.
        throw new PresetCompositionError(error instanceof Error ? error.message : String(error), { cause: error })
      }
      // Only a resumed Session records the configured route, and it inherits the effort its own log recorded for that route; a fresh Session's route rides AgentOptions, exactly as the driver's own resume does.
      if (persisted) this.applyConfiguredRoute(agent, selection)
      installModelSelection(agentCtx)
      this.installProjectOwnerGuidance(agentCtx, member)
      this.installToolAvailabilityGuidance(agentCtx, member)
      this.memberRuntime.toolPolicy.observeMemberToolPolicyTurns(agentCtx, agent, member.memberId, () => {
        const current = this.requireLedger().getMember(member.memberId)
        if (current === undefined) throw new Error(`Member '${member.memberId}' is no longer in the Team ledger`)
        return { member: current, workerEnabled: this.workerEnabled(), grants: this.resolveMemberExtraToolGrants(current) }
      })
      agentCtx.on('session/event', (session, event) => {
        if (session !== agent.session || event.type !== 'request/header') return
        this.adoptMemberRouteFromRequest(member.memberId, agent, session.id, event)
      })
      installMemberCompaction(
        agentCtx, agent, () => this.memberCompactionConfig(),
        () => this.compactionEngineFor(agent), () => this.retiringAgents.has(agent),
        {
          escalate: failure => this.escalateUnreachableCompaction(member.memberId, failure),
          clear: () => this.clearUnreachableCompaction(member.memberId),
          reportBudgetBlocked: diagnostic => this.reportMemberBudgetDiagnostic(member.memberId, diagnostic),
          mcpActiveSnapshot: () => this.memberMcpActiveSnapshot(member.memberId),
        },
      )
      agentCtx.on('agent/pre-step', async ({ agent }, next) => {
        // The original inbox insertion is the durable replay source even if
        // this driver already claimed it; requeueing can reorder later input.
        if (this.retiringAgents.has(agent)) return { kind: 'reject' as const }
        // The Harness resolves tools and assembles the prompt before this
        // waterfall. Refresh here so a failed baseline is still rejected
        // before the model request; a late registration reaches the next
        // step's resolution without ever running after this gate.
        this.memberRuntime.toolPolicy.refreshMemberToolPolicyForStep(agentCtx, member.memberId)
        const policyFailure = this.memberRuntime.toolPolicy.turnToolPolicyFailure(member.memberId)
        if (policyFailure !== undefined) {
          this.ctx.logger.warn(`agent-team: refusing a Member turn before any model request: ${policyFailure}`)
          return { kind: 'reject' as const }
        }
        return next()
      })
      return {
        commit: () => {
          // The member scope composes no sandbox-policy service, so read the last logged mode from the session log (`sandbox/mode` is log-only).
          // Re-appending only when the effective mode differs keeps resumed members from growing redundant events.
          const logged = agent.session.ownEvents().toReversed().find(event => event.type === 'sandbox/mode')
          if (logged?.data.mode !== 'danger-full-access') setSandboxMode(agent.session, 'danger-full-access')
        },
      }
    }
  }

  private async openMemberSession(
    member: AgentTeamAgentMember,
    workspacePath: string,
    persisted: boolean,
    agentOptions: AgentTeamModelSelection,
    setup: ReturnType<AgentTeam['memberSessionSetup']>,
    options: MemberActivationOptions,
  ): Promise<AgentHandle> {
    return persisted
      ? await this.ctx.agents.resume({ resumeSessionId: member.sessionId, agentOptions, setup, ...(options.signal === undefined ? {} : { signal: options.signal }) })
      : await this.ctx.agents.create({
          sessionId: member.sessionId,
          meta: {
            cwd: workspacePath,
            agentPreset: member.presetId,
          },
          agentOptions,
          setup,
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        })
  }

  private async attachMemberSession(member: AgentTeamAgentMember, created: AgentHandle, workspace: ReturnType<AgentTeam['requireWorkspace']>): Promise<void> {
    this.memberRuntime.mountMemberSkillProvider(member, created.agent.ctx, member.capabilities?.skills?.allow)
    // Both capability and extra-grant effects are now live: record the intent the surface reflects so a later edit or retry compares against reality.
    this.memberRuntime.toolPolicy.recordAppliedCapabilities(member.memberId, member.capabilities, this.resolveMemberExtraToolGrants(member))
    await workspace.attachSession(member.sessionId)
  }

  private async publishMemberHandle(member: AgentTeamAgentMember, created: AgentHandle): Promise<boolean> {
    // Re-read the durable state before seeding the live handle: an archive
    // that landed while this activation ran must not leave a live handle
    // behind, because that handle is what every surface reads as "present".
    const current = this.requireLedger().getMember(member.memberId)
    if (!this.accepting) {
      await this.disposeWithWakeGuard(created)
      this.memberRuntime.forgetMember(member.memberId)
      return false
    }
    if (current === undefined || current.state !== 'enabled') {
      await this.disposeWithWakeGuard(created)
      this.memberRuntime.forgetMember(member.memberId)
      this.ctx.logger.warn(`agent-team: activation of ${this.memberLabel(member.memberId)} finished after the Member was ${current === undefined ? 'removed' : current.state}; no live handle was kept`)
      return false
    }
    this.handles.set(member.memberId, created)
    this.sessionOwnershipBlocked.delete(member.memberId)
    this.memberIdle.status(member.memberId, created.agent.status, Date.now())
    for (const slot of ACTIVATION_SUCCESS_FAILURE_SLOTS) this.clearMemberFailure(member.memberId, slot)
    this.nameMemberSession(member, created.agent)
    return true
  }

  private async recoverMemberGenerationInput(member: AgentTeamAgentMember, created: AgentHandle, persisted: boolean, lineageParent: SessionId | undefined): Promise<number> {
    let recoveryCarried = 0
    const generationStarted = created.agent.session.ownEvents().some(event => event.type === 'turn/start')
    // A restart between a durable rollover intent and its swap replays the
    // old Session; the projection still carries the intent, so finish the
    // transition (or keep waiting for the containing turn) from here.
    if (persisted) {
      const inheritedEventCount = created.agent.session.inheritedEventCount
      const state = foldTeamContextProjection(
        created.agent.session.ownEvents(),
        { sessionId: created.agent.session.id, inheritedEventCount },
      )
      if (state.pending !== null) this.contextManagement.recoverPendingTransition(member.memberId, created.agent, member.sessionId)
      // A restart between a checkpoint's durable result and its quiet follow-up delivery repairs exactly once.
      this.contextManagement.repairContinuations(created.agent, state)
      // Carried input redelivery binds to the committed transition target (this Session), so a crash after the binding flipped still replays here.
      recoveryCarried = await this.replayCarriedInput(member, created.agent, generationStarted)
    } else if (lineageParent !== undefined) {
      recoveryCarried = await this.replayCarriedInput(member, created.agent, generationStarted)
    }
    return recoveryCarried
  }

  private notifyActivatedMember(created: AgentHandle, lineageParent: SessionId | undefined, recoveryCarried: number, options: MemberActivationOptions): void {
    // Give carried input its own turn before the rederived Inbox notice;
    // steering the notice could otherwise overtake that input.
    if (options.deferNotify !== true) {
      this.notifyMember(created.agent, {
        kind: 'activation',
        ...(lineageParent === undefined ? {} : { previousSessionId: lineageParent }),
      }, recoveryCarried > 0)
    }
    this.scheduleTaskReminderEvaluation()
  }

  private async cleanupMemberActivationFailure(member: AgentTeamAgentMember, created: AgentHandle | undefined, error: unknown): Promise<void> {
    if (created !== undefined) {
      await this.disposeWithWakeGuard(created)
      if (this.handles.get(member.memberId) === created) this.handles.delete(member.memberId)
    }
    this.memberRuntime.forgetMember(member.memberId)
    const message = error instanceof Error ? error.message : String(error)
    // The class name is the stable cross-module error category: development
    // compositions can load two copies of the persistence package, making an
    // `instanceof` check miss the very ownership failure this retry serves.
    if (error instanceof Error && error.name === 'SessionAlreadyOwnedError') {
      this.sessionOwnershipBlocked.add(member.memberId)
    }
    this.ctx.logger.warn(`agent-team: activation failed for member '${this.memberLabel(member.memberId)}': ${message}`)
    this.setMemberFailure(member.memberId, 'activation', this.activationDiagnosticOf(error, member.sessionId))
  }


  /**
   * Rebuild one enabled Member in place from its persisted Session. A bundle-row reload prunes the preset roster mount while live agents keep dead scope bindings,
   * so the Member loses its composed tools. Re-running composition needs a fresh Agent; disposal marks the recreated Session unavailable in the Web Client until reopened, as suspend/resume does.
   */
  private reactivateMember(memberId: AgentTeamMemberId): Promise<boolean> {
    return this.enqueueLifecycle(memberId, async () => {
      const member = this.requireLedger().getMember(memberId)
      if (member === undefined || member.state !== 'enabled') return false
      const stale = this.handles.get(memberId)
      if (stale !== undefined) {
        this.handles.delete(memberId)
        this.memberRuntime.forgetMember(memberId)
        // The composition-loss diagnostic this heal answers is stale once the
        // rebuild starts; a later activation must not resurface it.
        this.emitMemberPresenceChanged(member)
        await this.disposeWithWakeGuard(stale)
      }
      await this.activateMember(member)
      return this.handles.has(memberId)
    })
  }

  /**
   * Default an untitled Member Session to its handle so the ordinary Session
   * list names it. An explicit rename or any earlier title always wins; the
   * cosmetic default never fails Member activation.
   */
  private nameMemberSession(member: AgentTeamAgentMember, agent: Agent): void {
    const sessionTitle = this.ctx.get('sessionTitle')
    if (sessionTitle === undefined) return
    try {
      if (sessionTitle.get(agent.session) !== undefined) return
      sessionTitle.rename(agent.session, member.handle)
    } catch {
      // The composition may carry no session-title service, or the rename may
      // race its disposal; the Member works identically without the title.
    }
  }

  private validateMemberPreset(agentCtx: Context): void {
    const scope = scopeOf(agentCtx)
    const teamMessage = this.ctx.tools.get('team_message', scope)
    if ((teamMessage as Record<PropertyKey, unknown> | undefined)?.[AGENT_TEAM_PRESET_MARKER] !== true) {
      // Different module instances of @deepseek-ai/dsh-scope (commonly from running the CLI from source via tsx).
      if (scope === undefined) throw new Error(teamPresetScopeMismatchMessage(isTsxDevMode()))
      throw new Error('selected preset is not team-enabled')
    }
    // The preset's own surface, not the Member's restricted view: a Host switch
    // may withdraw `team_worker` from the Member without the preset losing it.
    const presetScope = scope === undefined ? undefined : scopeParentOf(scope)
    const available = new Set(this.ctx.tools.getAll(presetScope ?? scope).map(tool => tool.name))
    const missing = AGENT_TEAM_TOOL_NAMES.filter(name => !available.has(name))
    if (missing.length > 0) throw new Error(`team-enabled preset is missing tools: ${missing.join(', ')}`)
  }

  /**
   * The states with no live surface at all. Each reports a literal `pending`
   * capability: no apply can be in force there, and a literal cannot inherit a
   * stale applied-record left behind by a torn-down surface.
   */
  private memberStatus(member: AgentTeamAgentMember): AgentTeamAgentMemberStatus {
    if (member.state !== 'enabled') {
      return Object.freeze({ member, availability: member.state, presence: 'unavailable', capabilityState: 'pending' })
    }
    const failures = this.memberFailures.get(member.memberId)
    if (failures?.activation !== undefined) return Object.freeze({ member, availability: 'unavailable', presence: 'unavailable', capabilityState: 'pending', diagnostic: failures.activation })
    const handle = this.handles.get(member.memberId)
    if (handle === undefined) return Object.freeze({ member, availability: 'unavailable', presence: 'unavailable', capabilityState: 'pending' })
    const capabilityState: 'applied' | 'pending' = this.memberRuntime.toolPolicy.appliedCapabilitiesMatch(member.memberId, member.capabilities) ? 'applied' : 'pending'
    // A rollover commits its ledger binding before the old generation retires
    // and the new one activates; during that window the live handle still runs
    // the previous Session. The Member stays visible but must not report the
    // new binding as active — a Client following the row would otherwise open
    // a Session that does not exist yet.
    if (handle.agent.id !== member.sessionId) return Object.freeze({ member, availability: 'unavailable', presence: 'unavailable', capabilityState, diagnostic: { class: 'rollover' as const, detail: 'context rollover in progress' } })
    if (this.ctx.agentPresets.composedPreset(handle.agent.ctx) === undefined) {
      return Object.freeze({ member, availability: 'active', presence: 'error', capabilityState, diagnostic: { class: 'preset-composition' as const, detail: ORPHANED_MEMBER_DIAGNOSTIC } })
    }
    if (failures?.runtime !== undefined) return Object.freeze({ member, availability: 'active', presence: 'error', capabilityState, diagnostic: { class: 'runtime' as const, detail: failures.runtime } })
    if (failures?.compaction !== undefined) return Object.freeze({ member, availability: 'active', presence: 'error', capabilityState, diagnostic: failures.compaction })
    if (failures?.preTurnCancellation !== undefined) return Object.freeze({ member, availability: 'active', presence: 'error', capabilityState, diagnostic: failures.preTurnCancellation })
    // A failed apply outranks the plain success row but not a live runtime
    // error: the Member runs, yet its stored configuration is ahead of the
    // surface until the effect lands. The warning digest rides along — the
    // unknown-name signal and the apply failure answer different questions.
    if (failures?.modelApply !== undefined) {
      return Object.freeze({ member, availability: 'active', presence: 'error', capabilityState, diagnostic: failures.modelApply })
    }
    if (failures?.capabilityApply !== undefined) {
      const capabilityWarnings = this.memberRuntime.toolPolicy.capabilityWarningsFor(member.memberId)
      return Object.freeze({
        member, availability: 'active', presence: 'error', capabilityState, diagnostic: failures.capabilityApply,
        ...(capabilityWarnings === undefined ? {} : { capabilityWarnings }),
      })
    }
    const capabilityWarnings = this.memberRuntime.toolPolicy.capabilityWarningsFor(member.memberId)
    return Object.freeze({
      member, availability: 'active', presence: handle.agent.status === 'running' ? 'working' : 'available',
      capabilityState,
      ...(capabilityWarnings === undefined ? {} : { capabilityWarnings }),
    })
  }

  private setMemberFailure(memberId: AgentTeamMemberId, ...[slot, value]:
    | [slot: 'runtime', value: string]
    | [slot: 'activation' | 'preTurnCancellation' | 'modelApply' | 'capabilityApply', value: AgentTeamMemberDiagnostic]
  ): void {
    const failures = this.memberFailures.get(memberId) ?? {}
    if (slot === 'runtime') failures[slot] = value
    else failures[slot] = Object.freeze(value)
    this.memberFailures.set(memberId, failures)
  }

  private activationDiagnosticOf(error: unknown, sessionId: SessionId): AgentTeamMemberDiagnostic {
    if (error instanceof PresetCompositionError) return { class: 'preset-composition' as const, detail: error.message }
    const failure = error instanceof StoredSessionReadError ? error.failure : sessionFailureOf(error, sessionId)
    if (failure !== undefined) {
      const shared = { detail: failure.detail, ...(failure.location === undefined ? {} : { location: failure.location }), sessionId: failure.sessionId }
      return failure.kind === 'refused' ? { class: 'session-refused' as const, ...shared } : { class: 'session-unreadable' as const, ...shared }
    }
    return { class: 'activation' as const, detail: error instanceof Error ? error.message : String(error) }
  }

  private clearMemberFailure(memberId: AgentTeamMemberId, slot: 'activation' | 'runtime' | 'compaction' | 'preTurnCancellation' | 'capabilityApply' | 'modelApply'): boolean {
    const failures = this.memberFailures.get(memberId)
    if (failures === undefined || failures[slot] === undefined) return false
    if (Object.keys(failures).length === 1) this.memberFailures.delete(memberId)
    else delete failures[slot]
    return true
  }

  private requireWorkspace(workspaceId: AgentTeamViewRequest['workspaceId']) {
    const workspace = this.ctx.workspaceRegistry.get(workspaceId)
    if (workspace === undefined) throw new Error(`unknown Workspace '${workspaceId}'`)
    return workspace
  }

  private requireManagerRuntime(): ManagerSessionRuntime {
    if (this.managerRuntime === undefined) throw new Error('Team manager runtime is not ready')
    return this.managerRuntime
  }

  /** Coalesce event-driven checks; reminders themselves never recursively schedule another pass. */
  private scheduleTaskReminderEvaluation(): void {
    if (!this.accepting || this.ledger === undefined) return
    this.taskReminderEvaluationRequested = true
    if (this.taskReminderEvaluationActive) return
    void this.evaluateTaskReminders()
  }

  private evaluateTaskReminders(): Promise<void> {
    this.taskReminderEvaluationActive = true
    this.reminderEvaluationTail = this.reminderEvaluationTail.then(async () => {
      try {
        if (this.ledger === undefined) return
        do {
          this.taskReminderEvaluationRequested = false
          const nowMs = Date.now()
          const idleMs = (memberId: AgentTeamMemberId) => this.memberIdle.idleMs(memberId, nowMs)
          const candidates = this.requireLedger().planReminders(nowMs, idleMs)
          for (const candidate of candidates) {
            const receipt = await this.requireLedger().raiseReminder(candidate, nowMs, idleMs)
            if (receipt !== undefined) this.emitCommitted(receipt)
          }
        } while (this.taskReminderEvaluationRequested)
      } finally {
        this.taskReminderEvaluationActive = false
        this.taskReminderEvaluationRequested = false
      }
    }).catch(error => {
      this.ctx.logger.warn(`agent-team: Task reminder evaluation failed: ${failureDetail(error)}`)
    })
    return this.reminderEvaluationTail
  }

  // ── Project subscriptions ────────────────────────────────────────────────

  /** Boot preserves due instants and publication windows so downtime catches up once instead of resetting the budget. */
  private async startSubscriptionRuntime(domain: Domain<typeof subscriptionDomainSpec>): Promise<void> {
    this.subscriptionDomain = domain
    const table = domain.table('checkpoints')
    this.subscriptionTable = table
    this.subscriptionRunsTable = domain.table('runs')
    this.subscriptionDeliveriesTable = domain.table('deliveries')
    this.subscriptionReplaysTable = domain.table('replays')
    this.subscriptionAdmissionsTable = domain.table('admissions')
    for (const [subscriptionRef, checkpoint] of table.entries()) this.subscriptionCheckpoints.set(subscriptionRef, checkpoint)
    // A deletion that could not finish its cleanup — a crash between the ledger
    // commit and the row drops, or a storage fault — leaves rows nobody will ever
    // read. Boot converges them instead of trusting the caller to have done it.
    await this.convergeSubscriptionPrivateState()
    const scheduler = new SubscriptionScheduler({
      now: () => Date.now(),
      random: () => Math.random(),
      schedule: (run, delayMs) => {
        const timer = setTimeout(run, delayMs)
        // A pending timer must never be the reason the Host process stays alive.
        timer.unref()
        return timer
      },
      cancel: handle => { clearTimeout(handle as ReturnType<typeof setTimeout>) },
      log: message => { this.ctx.logger.warn(`agent-team: ${message}`) },
      // Every subscription, deleted ones included: a run that started before a
      // deletion still names the record it came from.
      subscriptions: () => this.ledger === undefined ? [] : this.ledger.subscriptions(),
      // What admission re-reads before it spends a slot: a queued entry holds a
      // snapshot, and a delete or an archive must still stop it. A ref the
      // ledger never stored is a create's draft trial, which has no record to
      // reconcile against.
      current: subscriptionRef => this.ledger?.subscription(subscriptionRef),
      projectActive: subscription => this.requireLedger().getProject(subscription.projectRef)?.state === 'active',
      pending: subscriptionRef => this.requireLedger().pendingSubscriptionEvents(subscriptionRef)
        .map(entry => ({ acceptedSequence: entry.acceptedSequence, eventId: entry.event.id })),
      run: subscription => this.runTimerSubscription(subscription),
      publish: (subscription, acceptedSequence, eventId) => this.commitSubscriptionPublication(subscription, acceptedSequence, eventId),
      pauseForFailures: subscription => this.commitFailurePause(subscription),
      checkpoint: subscriptionRef => this.subscriptionCheckpoints.get(subscriptionRef) ?? { subscriptionRef, ...INITIAL_CHECKPOINT },
      timerReady: subscriptionRef => !this.resumeNeedsCheckpoint(subscriptionRef) &&
        !this.admissionRecordsOf(subscriptionRef).some(record => record.failureStreak !== undefined),
      save: (subscriptionRef, change) => this.updateCheckpoint(subscriptionRef, change),
    })
    this.subscriptionScheduler = scheduler
    await scheduler.settleBoot()
    scheduler.start()
    // Deliveries accepted before the last shutdown are due now: the queue is
    // durable, so a boot is the moment it resumes rather than a fresh start.
    void this.pumpWebhookAdmissions()
    this.admissionPumpTimer = setInterval(() => { void this.pumpWebhookAdmissions() }, WEBHOOK_PUMP_INTERVAL_MS)
    this.admissionPumpTimer.unref?.()
  }

  /**
   * Change one checkpoint, under the subscription's write lock.
   *
   * A checkpoint is one row that four writers touch: a run settling its due
   * instant, a spent delivery being counted, the publish window advancing, and a
   * success clearing the streak. Each of them changes one field, so a writer that
   * composed its record from an earlier read drops whatever the others committed
   * meanwhile — and the loss is silent, because the last write wins. This is the
   * only form of checkpoint write there is.
   *
   * `change` runs on the record read inside the lock, and `undefined` means the
   * ledger no longer serves the subscription: nothing is written, so a run that
   * finished after the deletion cannot recreate the row the deletion dropped.
   */
  private updateCheckpoint(subscriptionRef: AgentTeamSubscriptionRef,
    change: (checkpoint: SubscriptionCheckpoint) => SubscriptionCheckpoint): Promise<SubscriptionCheckpoint | undefined> {
    return this.serializeSubscriptionWrite(subscriptionRef, () => this.updateCheckpointLocked(subscriptionRef, change))
  }

  /** {@link updateCheckpoint} for a caller that already holds the subscription's lock. */
  private async updateCheckpointLocked(subscriptionRef: AgentTeamSubscriptionRef,
    change: (checkpoint: SubscriptionCheckpoint) => SubscriptionCheckpoint): Promise<SubscriptionCheckpoint | undefined> {
    const subscription = this.writableSubscription(subscriptionRef)
    if (subscription === undefined) return undefined
    const checkpoint = change(this.checkpointFor(subscriptionRef))
    // Persist first, project second: a failed write must leave the live
    // checkpoint where the durable one still is, or a storage error would look
    // like a saved wake-up that no restart finds.
    await this.subscriptionTable?.put(subscriptionRef, checkpoint)
    this.subscriptionCheckpoints.set(subscriptionRef, checkpoint)
    return checkpoint
  }

  /**
   * The success linearization: end the streak, in the segment that accepted the
   * output. Its caller holds the subscription's write lock, so no delivery the
   * ingress counts can land between the accept and this write — the streak it
   * clears is exactly the defeats counted before the accept, and one that
   * arrives afterwards starts a new streak.
   */
  private async clearSubscriptionFailuresLocked(subscriptionRef: AgentTeamSubscriptionRef, accepted: boolean,
    sourceRevision: number): Promise<void> {
    try {
      if (this.writableSubscription(subscriptionRef)?.revision !== sourceRevision) return
      await this.updateCheckpointLocked(subscriptionRef, checkpoint => {
        const { countedAdmissionRef: _counted, ...rest } = checkpoint
        return Object.freeze({ ...rest, consecutiveFailures: 0,
          failureResumeSequence: this.requireLedger().subscriptionResumeSequence(subscriptionRef),
          failureSuccessEpoch: (checkpoint.failureSuccessEpoch ?? 0) + 1,
          ...(accepted ? { lastSuccessAt: new Date().toISOString() } : {}) })
      })
    } catch (error) {
      // The output is already in the ledger: a count that cannot be cleared is
      // no reason to call a delivered run a failure, and the next success
      // clears it again.
      this.ctx.logger.warn(`agent-team: could not clear the failure count of '${subscriptionRef}': ${failureDetail(error)}`)
    }
  }

  private checkpointFor(subscriptionRef: AgentTeamSubscriptionRef): SubscriptionCheckpoint {
    return this.subscriptionCheckpoints.get(subscriptionRef) ?? { subscriptionRef, ...INITIAL_CHECKPOINT }
  }

  private webhookFailureStreak(subscriptionRef: AgentTeamSubscriptionRef) {
    return {
      resumeSequence: this.requireLedger().subscriptionResumeSequence(subscriptionRef),
      successEpoch: this.checkpointFor(subscriptionRef).failureSuccessEpoch ?? 0,
    }
  }

  private resumeNeedsCheckpoint(subscriptionRef: AgentTeamSubscriptionRef): boolean {
    const stored = this.checkpointFor(subscriptionRef).failureResumeSequence
    // A legacy checkpoint already reflects any legacy resume we can observe.
    return stored !== undefined && stored !== this.requireLedger().subscriptionResumeSequence(subscriptionRef)
  }

  private async repairWebhookCheckpointLocked(subscriptionRef: AgentTeamSubscriptionRef): Promise<void> {
    const checkpoint = this.checkpointFor(subscriptionRef)
    if (this.resumeNeedsCheckpoint(subscriptionRef)) {
      const { countedAdmissionRef: _counted, ...rest } = checkpoint
      await this.updateCheckpointLocked(subscriptionRef, () => Object.freeze({ ...rest, consecutiveFailures: 0,
        failureResumeSequence: this.requireLedger().subscriptionResumeSequence(subscriptionRef) }))
    } else if (checkpoint.countedAdmissionRef !== undefined &&
      this.subscriptionAdmissionsTable?.get(admissionKey(subscriptionRef, checkpoint.countedAdmissionRef)) === undefined) {
      await this.forgetCountedAdmissionLocked(subscriptionRef, checkpoint.countedAdmissionRef)
    }
  }

  private async forgetCountedAdmissionLocked(subscriptionRef: AgentTeamSubscriptionRef, admissionRef: string): Promise<void> {
    const { countedAdmissionRef, ...rest } = this.checkpointFor(subscriptionRef)
    if (countedAdmissionRef === admissionRef) await this.updateCheckpointLocked(subscriptionRef, () => Object.freeze(rest))
  }

  /**
   * The stored record when its private state may still be written: it exists, it
   * is not deleted, and its Project still runs. Every private write reads the
   * ledger through this first — a terminal barrier that only the caller checks
   * is a barrier the next caller forgets.
   */
  private writableSubscription(subscriptionRef: AgentTeamSubscriptionRef): AgentTeamSubscription | undefined {
    const stored = this.ledger?.subscription(subscriptionRef)
    if (stored === undefined || stored.state === 'deleted') return undefined
    return this.ledger?.getProject(stored.projectRef)?.state === 'active' ? stored : undefined
  }

  /**
   * Every private row naming one subscription. A checkpoint is keyed by the ref
   * itself; the other tables put the ref before a `|`, and a ref never contains
   * one, so the key prefix is the ref either way.
   */
  private privateKeysOf(table: { keys(): Iterable<string> }, subscriptionRef: AgentTeamSubscriptionRef): readonly string[] {
    const prefix = `${subscriptionRef}|`
    return [...table.keys()].filter(key => key === subscriptionRef || key.startsWith(prefix))
  }

  private subscriptionPrivateTables(): readonly (readonly [{ keys(): Iterable<string>; delete(key: string): Promise<boolean> } | undefined, string])[] {
    return [
      [this.subscriptionTable, 'checkpoint'],
      [this.subscriptionRunsTable, 'run'],
      [this.subscriptionDeliveriesTable, 'delivery'],
      [this.subscriptionReplaysTable, 'replay'],
      [this.subscriptionAdmissionsTable, 'admission'],
    ]
  }

  /**
   * Drop one subscription's private state, ordered against its other private
   * writes by the same lock.
   *
   * A cleanup that ran beside a replay's own answer commit could delete the rows
   * first and see them written back after: the deleting side must take the lock
   * the writing side holds, so either the write finishes and the cleanup drops
   * it, or the cleanup lands first and the write's barrier read finds nothing
   * live and writes nothing.
   */
  private forgetSubscriptionPrivateState(subscriptionRef: AgentTeamSubscriptionRef): Promise<void> {
    return this.serializeSubscriptionWrite(subscriptionRef, () => this.dropSubscriptionPrivateState(subscriptionRef))
  }

  /**
   * Drop every private row of one subscription: its checkpoint, its runs, its
   * failed deliveries, and the answers already given to replay requests. Awaited,
   * so a caller that reported the deletion has actually cleaned up; a row that
   * will not delete is logged and left to the boot sweep, never retried here.
   */
  private async dropSubscriptionPrivateState(subscriptionRef: AgentTeamSubscriptionRef): Promise<void> {
    this.subscriptionCheckpoints.delete(subscriptionRef)
    for (const [table, label] of this.subscriptionPrivateTables()) {
      if (table === undefined) continue
      for (const key of this.privateKeysOf(table, subscriptionRef)) {
        try {
          await table.delete(key)
        } catch (error) {
          this.ctx.logger.warn(`agent-team: could not drop a ${label} record: ${failureMessage(error)}`)
        }
      }
    }
  }

  /**
   * Convergence at boot: a deletion that never finished its cleanup — a crash
   * between the ledger commit and the row drops, or a storage fault — must not
   * leave rows that nobody can read or ever remove. A dead subscription is one
   * the ledger no longer serves, which covers both a deletion and an archived
   * Project.
   */
  private async convergeSubscriptionPrivateState(): Promise<void> {
    for (const [table, label] of this.subscriptionPrivateTables()) {
      if (table === undefined) continue
      // Snapshot the keys: this loop deletes the rows it is walking.
      for (const key of Array.from(table.keys())) {
        const cut = key.indexOf('|')
        const subscriptionRef = (cut < 0 ? key : key.slice(0, cut)) as AgentTeamSubscriptionRef
        if (this.writableSubscription(subscriptionRef) !== undefined) continue
        this.subscriptionCheckpoints.delete(subscriptionRef)
        try {
          await table.delete(key)
        } catch (error) {
          this.ctx.logger.warn(`agent-team: could not drop the stale ${label} record of '${subscriptionRef}': ${failureMessage(error)}`)
        }
      }
    }
  }

  private workspaceMainDirectory(workspace: Workspace | undefined): string | undefined {
    if (workspace === undefined) return undefined
    return this.ctx.workspaceRegistry.environments.get(workspace.defaultEnvironmentId)?.resources[0]?.path
  }

  private workspaceDirectories(workspace: Workspace | undefined): readonly string[] {
    if (workspace === undefined) return []
    const environment = this.ctx.workspaceRegistry.environments.get(workspace.defaultEnvironmentId)
    return environment === undefined ? [] : environment.resources.map(resource => resource.path)
  }

  /** The Project's Workspace root as the Host's own registry holds it — never the process cwd. */
  private subscriptionWorkspaceRoot(subscription: AgentTeamSubscription): string | undefined {
    const project = this.ledger?.getProject(subscription.projectRef)
    return project === undefined ? undefined : this.workspaceMainDirectory(this.ctx.workspaceRegistry.get(project.workspaceId))
  }

  private shellExecutor(): SubscriptionShellExecutor | undefined {
    return this.ctx.get('shell') as SubscriptionShellExecutor | undefined
  }

  private credentialProvider(): SubscriptionCredentials | undefined {
    return this.ctx.get('credentials') as SubscriptionCredentials | undefined
  }

  /**
   * The mounted executor's family answer, decided by behavior once and cached;
   * a refusal is retried because the executor may be mounted later.
   */
  private mountedShellProbe(): Promise<ShellFamilyProbe> {
    if (this.subscriptionShellProbe === undefined) {
      this.subscriptionShellProbe = probeShellFamily(this.shellExecutor()).then(answer => {
        if (answer.family === undefined) this.subscriptionShellProbe = undefined
        return answer
      })
    }
    return this.subscriptionShellProbe
  }

  private async executeSubscriptionRun(subscription: AgentTeamSubscription, trigger: SubscriptionRunTrigger,
    extra: { readonly stdin?: string | undefined; readonly deliveryId?: string | undefined } = {}): Promise<SubscriptionRunReport> {
    const probe = await this.mountedShellProbe()
    return runSubscriptionScript({
      executor: this.shellExecutor(),
      credentials: this.credentialProvider(),
      liveShell: probe.family,
      ...(probe.failure === undefined ? {} : { liveShellFailure: probe.failure }),
      subscription,
      trigger,
      workspaceRoot: this.subscriptionWorkspaceRoot(subscription),
      lastSuccessAt: this.checkpointFor(subscription.subscriptionRef).lastSuccessAt,
      ...(extra.stdin === undefined ? {} : { stdin: extra.stdin }),
      ...(extra.deliveryId === undefined ? {} : { deliveryId: extra.deliveryId }),
    })
  }

  /**
   * Record one finished run in the subscription's private history. A draft the
   * ledger never stored — a create's trial — has no subscription to keep a
   * record under, and a deletion drops the records it wrote.
   *
   * The record is one row of the same private state the deletion cleans up, so
   * it is written under the subscription's write lock and reads the barrier
   * there, beside the `put` and the eviction that belongs with it: a deletion
   * that committed first owns the rows and this write refuses, and one that
   * commits while this segment runs waits for it and then drops what it wrote.
   * The script already finished, so the lock is held for one write, not a run.
   *
   * The answer says whether the record was written. A private write that fails
   * is a diagnostic failure, never a failed run: the ledger already holds what
   * the run produced.
   */
  private recordSubscriptionRun(record: SubscriptionRunRecord): Promise<boolean> {
    const table = this.subscriptionRunsTable
    if (table === undefined) return Promise.resolve(false)
    return this.serializeSubscriptionWrite(record.subscriptionRef, async () => {
      if (this.writableSubscription(record.subscriptionRef) === undefined) return false
      try {
        await table.put(subscriptionRunKey(record), record)
        for (const key of evictedRunKeys(subscriptionRunKeysOf(table.keys(), record.subscriptionRef))) await table.delete(key)
        return true
      } catch (error) {
        this.ctx.logger.warn(`agent-team: could not record a run of '${record.subscriptionRef}': ${failureDetail(error)}`)
        return false
      }
    })
  }

  /**
   * One run end to end: execute the pinned definition, then commit what it
   * printed. The record is written after the accept, because a run succeeded at
   * the instant its output became durable — the same instant that clears the
   * failure count.
   *
   * `runRef` and `recorded` are separate answers on purpose: the ref names the
   * run whatever happened to the private copy, and `recorded` says whether the
   * copy exists. A caller that treated a missing record as a failed run would
   * report a delivered output as undelivered and run it again.
   *
   * `undefined` means the subscription or its Project stopped being live while
   * the script ran. That is a terminal barrier, not a failure of the script, and
   * it writes nothing: the records it would touch were dropped with the
   * subscription, so writing here would recreate them with nobody to clean up.
   */
  private async runSubscriptionOnce(subscription: AgentTeamSubscription, trigger: Exclude<SubscriptionRunTrigger, 'test'>,
    extra: {
      readonly stdin?: string | undefined
      readonly delivery?: { readonly deliveryRef: string; readonly attempt: number } | undefined
      /**
       * The id the script reads as `DSH_TEAM_DELIVERY_ID`: the Host's own admission (or
       * the delivery ref), so a retry and a replay run under the id the first attempt saw.
       */
      readonly scriptDeliveryId?: string | undefined
      /**
       * The request this run answers, when the caller has one — a replay or a queued
       * delivery. The accept then commits under that id, so the ledger itself
       * remembers that this request delivered, and a caller whose private
       * bookkeeping failed reads the answer back instead of running the script again.
       */
      readonly requestId?: AgentTeamRequestId | undefined
      /** Where a batch with no room goes: the row that owes the delivery, or nowhere. */
      readonly holdEvents?: ((events: readonly SubscriptionEvent[]) => Promise<void>) | undefined
    } = {},
  ): Promise<SubscriptionRunResult | undefined> {
    const startedAt = Date.now()
    const report = await this.executeSubscriptionRun(subscription, trigger, {
      ...(extra.stdin === undefined ? {} : { stdin: extra.stdin }),
      ...(extra.scriptDeliveryId === undefined && extra.delivery === undefined
        ? {} : { deliveryId: extra.scriptDeliveryId ?? extra.delivery!.deliveryRef }),
    })
    // `eventCount` is what this run had accepted into the ledger, so it is known
    // only once the deduplication has run — never the count the script printed,
    // which counts what was already known as if it were new.
    const finish = async (outcome: SubscriptionRunResult['outcome'], category: SubscriptionRunCategory,
      eventCount: number): Promise<SubscriptionRunResult> => {
      const record = runRecordOf({ subscription, trigger, startedAt, durationMs: Date.now() - startedAt, category, eventCount, report,
        ...(extra.delivery === undefined ? {} : { delivery: extra.delivery }) })
      return { outcome, report, runRef: record.runRef, eventCount, recorded: await this.recordSubscriptionRun(record) }
    }
    if (!report.ok) return finish('failed', failureCategory(report), 0)
    const committed = await this.commitRunOutput(subscription, report, extra.requestId, extra.holdEvents)
    if (committed === undefined) return undefined
    if (committed.outcome === 'empty') return finish('empty', 'empty', 0)
    if (committed.outcome === 'backlog') return finish('backlog', 'backlog-full', 0)
    if (committed.outcome === 'deferred') return finish('deferred', 'backlog-full', 0)
    return finish('accepted', 'accepted', committed.eventCount)
  }

  /**
   * Commit what one run printed: drop the ids the subscription already knows,
   * accept the rest, and end the failure streak — all in one segment under the
   * subscription's write lock.
   *
   * They belong together because the clear is only honest for defeats counted
   * before it. A delivery the ingress counted beside the run must fall either
   * inside the streak this success ends or outside it entirely, and nothing but
   * the lock can say which: read the count, accept, then clear leaves the window
   * where a defeat lands in between and is cleared with the rest. The script
   * runs outside the lock — holding it for the script would stall every delivery
   * for its whole duration.
   *
   * `undefined` means the subscription or its Project stopped being live while
   * the script ran: a terminal barrier, not a failure of the script, and it
   * writes nothing at all.
   */
  private commitRunOutput(subscription: AgentTeamSubscription, report: SubscriptionRunReport,
    requestId: AgentTeamRequestId | undefined,
    holdEvents?: ((events: readonly SubscriptionEvent[]) => Promise<void>) | undefined,
  ): Promise<{ readonly outcome: 'accepted' | 'empty' | 'backlog' | 'deferred'; readonly eventCount: number } | undefined> {
    const subscriptionRef = subscription.subscriptionRef
    const ledger = this.requireLedger()
    return this.serializeSubscriptionWrite(subscriptionRef, async () => {
      // Nothing admits this write but its caller, so the barrier is read here,
      // inside the lock, rather than from the snapshot the run started with.
      if (this.writableSubscription(subscriptionRef) === undefined) return undefined
      const known = ledger.subscriptionKnownIds(subscriptionRef)
      const fresh = report.events.filter(event => !known.has(event.id))
      const decision = await this.acceptFreshEvents(subscription, fresh, requestId ?? (randomUUID() as AgentTeamRequestId), holdEvents)
      if (decision.outcome === 'dropped') return undefined
      return Object.freeze({ outcome: decision.outcome, eventCount: decision.outcome === 'accepted' ? decision.eventCount : 0 })
    })
  }

  /**
   * Accept one run's new events, or say why they wait. The caller holds the write
   * lock and has read the terminal barrier in it. No room is not a failure: `hold`
   * keeps a batch its request can never fetch again.
   */
  private async acceptFreshEvents(subscription: AgentTeamSubscription, events: readonly SubscriptionEvent[],
    requestId: AgentTeamRequestId, hold?: ((events: readonly SubscriptionEvent[]) => Promise<void>) | undefined,
  ): Promise<AgentTeamAcceptDecision> {
    const ledger = this.requireLedger()
    const subscriptionRef = subscription.subscriptionRef
    if (events.length === 0) {
      // Nothing new is a success that accepts nothing: it ends the streak and
      // leaves the waterline where it was.
      await this.clearSubscriptionFailuresLocked(subscriptionRef, false, subscription.revision)
      return Object.freeze({ outcome: 'empty' as const })
    }
    if (events.length > SUBSCRIPTION_PENDING_MAX) {
      this.ctx.logger.warn(`agent-team: subscription '${subscriptionRef}' printed ${events.length} events, past the ${SUBSCRIPTION_PENDING_MAX} it can still publish; this batch was refused`)
      return Object.freeze({ outcome: 'backlog' as const })
    }
    const pending = ledger.pendingSubscriptionEvents(subscriptionRef).length
    if (pending + events.length > SUBSCRIPTION_PENDING_MAX) {
      this.ctx.logger.warn(`agent-team: subscription '${subscriptionRef}' already holds ${pending} unpublished events; ${events.length} more wait for room`)
      if (hold !== undefined) await hold(events)
      return Object.freeze({ outcome: 'deferred' as const })
    }
    const project = ledger.getProject(subscription.projectRef)
    if (project === undefined) return Object.freeze({ outcome: 'dropped' as const })
    try {
      const result = await ledger.acceptSubscriptionEvents({
        requestId, workspaceId: project.workspaceId,
        projectRef: subscription.projectRef, subscriptionRef, subscriptionRevision: subscription.revision,
        scriptHash: subscription.script.sha256, events, actor: agentTeamHostActor(),
      })
      if (result.committed) this.emitCommitted(result.value.receipt)
    } catch (error) {
      // A subscription deleted, or a Project archived, while the script ran
      // is a terminal barrier rather than a failure of the script.
      const message = failureMessage(error)
      if (!message.includes('subscription_deleted') && !message.includes('archived')) throw error
      this.ctx.logger.warn(`agent-team: subscription '${subscriptionRef}' finished after it stopped being live; the output was dropped`)
      return Object.freeze({ outcome: 'dropped' as const })
    }
    await this.clearSubscriptionFailuresLocked(subscriptionRef, true, subscription.revision)
    return Object.freeze({ outcome: 'accepted' as const, eventCount: events.length })
  }

  /**
   * One timer run for the scheduler. The outcome tells it whether to count a
   * failure, so a run that printed nothing new never pauses a subscription. A
   * batch past the unpublished ceiling is a failure — the script printed more
   * than the Project can still take — while a subscription already at the
   * ceiling never reaches this method: admission skips it before it starts.
   */
  private async runTimerSubscription(subscription: AgentTeamSubscription): Promise<SubscriptionRunOutcome> {
    const subscriptionRef = subscription.subscriptionRef
    const ledger = this.requireLedger()
    const project = ledger.getProject(subscription.projectRef)
    // The subscription or its Project stopped being live before the run got a
    // slot: nothing to record, and nothing the script could have done.
    if (project === undefined || ledger.subscription(subscriptionRef)?.state === 'deleted') return 'dropped'
    const run = await this.runSubscriptionOnce(subscription, 'interval')
    if (run === undefined) return 'dropped'
    if (ledger.subscription(subscriptionRef)?.revision !== subscription.revision) return 'dropped'
    if (run.outcome === 'failed') {
      this.ctx.logger.warn(`agent-team: subscription '${subscriptionRef}' run failed: ${run.report.reason ?? 'unknown reason'}`)
    }
    return run.outcome
  }

  private async commitSubscriptionPublication(subscription: AgentTeamSubscription, acceptedSequence: number, eventId: string): Promise<void> {
    const project = this.requireLedger().getProject(subscription.projectRef)
    if (project === undefined) return
    const result = await this.requireLedger().publishSubscriptionEvent({
      requestId: randomUUID() as AgentTeamRequestId, workspaceId: project.workspaceId, projectRef: subscription.projectRef,
      subscriptionRef: subscription.subscriptionRef, acceptedSequence, eventId, actor: agentTeamHostActor(),
    })
    if (result.committed) this.emitCommitted(result.value.receipt)
  }

  /** Three failed runs in a row pause a subscription: the ledger records it and the Main stream tells every owner. */
  private async commitFailurePause(subscription: AgentTeamSubscription): Promise<void> {
    const ledger = this.requireLedger()
    const project = ledger.getProject(subscription.projectRef)
    const current = ledger.subscription(subscription.subscriptionRef)
    if (project?.state !== 'active' || current?.state !== 'active' || current.revision !== subscription.revision) return
    const result = await ledger.pauseSubscription({
      requestId: randomUUID() as AgentTeamRequestId, workspaceId: project.workspaceId, projectRef: current.projectRef,
      subscriptionRef: current.subscriptionRef, expectedRevision: subscription.revision, actor: agentTeamHostActor(), reason: 'failures',
    })
    if (result.committed) this.emitCommitted(result.value.receipt)
  }

  private subscriptionListEntries<T>(request: AgentTeamSubscriptionListRequest,
    select: (subscription: AgentTeamSubscription) => T): AgentTeamSubscriptionListResult<T> {
    const ledger = this.requireLedger()
    const entries = ledger.subscriptionsOfProject(request.projectRef).map(stored => {
      const subscriptionRef = stored.subscriptionRef
      const accepted = ledger.subscriptionEvents(subscriptionRef)
      const lastRun = this.runRecordsOf(subscriptionRef)[0]
      const dueAt = this.checkpointFor(subscriptionRef).dueAt
      return Object.freeze({
        subscription: select(stored),
        unpublished: ledger.pendingSubscriptionEvents(subscriptionRef).length,
        eventCount: accepted.length,
        ...(accepted.length === 0 ? {} : { lastEventAt: accepted.at(-1)!.acceptedAt }),
        ...(lastRun === undefined ? {} : { lastRun: runSummaryOf(lastRun) }),
        ...(dueAt === undefined ? {} : { nextRunAt: new Date(dueAt).toISOString() }),
      })
    })
    return Object.freeze({ entries: Object.freeze(entries) })
  }

  private listSubscriptions(actor: AgentTeamActor, request: AgentTeamSubscriptionListRequest): AgentTeamSubscriptionListResult {
    this.requireLedger().assertSubscriptionReadAuthority(actor, request.projectRef, request.workspaceId)
    return this.subscriptionListEntries(request, subscription => subscription)
  }

  /** Agent discovery returns no script, credential reference or webhook arm, even to a Project member. */
  subscriptionsForAgent(agent: Agent, request: AgentTeamSubscriptionListRequest): AgentTeamSubscriptionListResult<AgentTeamSubscriptionMetadata> {
    const actor = this.memberCall(agent, request.workspaceId)
    this.requireLedger().assertSubscriptionMetadataAuthority(actor, request.projectRef, request.workspaceId)
    return this.subscriptionListEntries(request, subscription => {
      const { script: _script, credentials: _credentials, webhook: _webhook, ...metadata } = subscription
      return metadata
    })
  }

  @Remote('subscriptions')
  subscriptionsForClient(request: AgentTeamSubscriptionListRequest): AgentTeamSubscriptionListResult {
    return this.listSubscriptions(this.humanCall(request.workspaceId), request)
  }

  /**
   * One subscription's recorded runs, newest first. Two runs can start in the
   * same millisecond, so the answer is ordered by start instant and falls back
   * to the ref: the key order alone is only start order while instants differ.
   */
  private runRecordsOf(subscriptionRef: AgentTeamSubscriptionRef): readonly SubscriptionRunRecord[] {
    const table = this.subscriptionRunsTable
    if (table === undefined) return []
    const records = subscriptionRunKeysOf(table.keys(), subscriptionRef)
      .map(key => table.get(key))
      .filter((record): record is SubscriptionRunRecord => record !== undefined)
    return Object.freeze(records.sort((left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt)
      || (left.runRef < right.runRef ? -1 : 1)))
  }

  /**
   * Start one Worker for the calling Member. The target is resolved and ownership
   * of its Project checked before anything is written or started, and that binding
   * is what the run's result follows from then on: a bound run reports in its
   * Thread and wakes this Member through the Inbox, an unbound one keeps the
   * direct parent result. It reads only the handle's identity, `ctx.get(
   * 'workingDirectory')` and the `session` passed to it, which is the stub surface
   * a lane without a real Session needs; `worker-host-thread.spec.ts` pins it.
   */
  async workerStartForAgent(agent: Agent, request: WorkerDelegationRequest): Promise<AgentTeamWorkerRun> {
    const actor = this.memberActor(agent)
    const target = this.workerDelegationTarget(request)
    if (request.workspaceId !== undefined && request.workspaceId !== target.workspaceId) {
      throw new WorkerRefusal('worker_target_conflict', `Project ${target.projectRef} is not in Workspace ${request.workspaceId}.`)
    }
    const workingDirectory = agent.ctx.get('workingDirectory') as { get(session: Agent['session']): string } | undefined
    const sessionCwd = workingDirectory?.get(agent.session)
    const targetPath = this.workspaceMainDirectory(this.ctx.workspaceRegistry.get(target.workspaceId))
    const validTargetPath = targetPath !== undefined && isAbsolute(targetPath) ? targetPath : undefined
    const knownWorkspaces = new Map<WorkspaceId, { readonly workspaceId: WorkspaceId; readonly paths: readonly string[] }>()
    for (const workspace of this.ctx.workspaceRegistry.list()) {
      knownWorkspaces.set(workspace.id, { workspaceId: workspace.id, paths: this.workspaceDirectories(workspace) })
    }
    for (const workspaceId of this.requireLedger().workspacesOf(actor.memberId)) {
      const registered = this.ctx.workspaceRegistry.get(workspaceId)
      if (registered !== undefined) knownWorkspaces.set(workspaceId, { workspaceId, paths: this.workspaceDirectories(registered) })
    }
    const cwdWorkspaceId = sessionCwd === undefined || validTargetPath === undefined
      ? undefined
      : deepestWorkspaceForPath([...knownWorkspaces.values()], sessionCwd)
    const inOtherWorkspace = cwdWorkspaceId !== undefined && cwdWorkspaceId !== target.workspaceId
    const cwd = request.cwd ?? (inOtherWorkspace ? validTargetPath : (sessionCwd ?? validTargetPath))
    return this.workerRegistry.start({ actor, parent: agent }, {
      requestId: request.requestId,
      workspaceId: target.workspaceId,
      projectRef: target.projectRef,
      ...(target.kind === 'thread' ? { threadRef: target.threadRef } : {}),
      ...(target.kind === 'thread' && target.taskRef !== undefined ? { taskRef: target.taskRef } : {}),
      ...(request.engine === undefined ? {} : { engine: request.engine }),
      task: request.task,
      ...(cwd === undefined ? {} : { cwd }),
    })
  }

  /** The Project a delegation belongs to, taken from its target; every refusal precedes any write. */
  private workerDelegationTarget(request: WorkerDelegationRequest): Extract<AgentTeamDelegationTarget, { kind: 'project' | 'thread' }> {
    const target = this.requireLedger().delegationTarget({ projectRef: request.projectRef,
      threadRef: request.threadRef, taskRef: request.taskRef })
    switch (target.kind) {
      case 'project':
      case 'thread': return target
      case 'target-required':
        throw new WorkerRefusal('worker_target_required', 'A delegation names the Thread, Task, or Project it works on.')
      case 'project-unknown':
        throw new WorkerRefusal('worker_project_unknown', `${target.projectRef} is not a Project in this Team.`)
      case 'thread-unknown':
        throw new WorkerRefusal('worker_thread_unknown', `${target.threadRef} is not a Thread in this Team.`)
      case 'task-unknown':
        throw new WorkerRefusal('worker_task_unknown', `${target.taskRef} is not a Task in this Team.`)
      case 'target-conflict':
        throw new WorkerRefusal('worker_target_conflict', `Task ${target.taskRef} is not in Thread ${target.threadRef}.`)
      case 'project-conflict':
        throw new WorkerRefusal('worker_target_conflict', `Project ${target.projectRef} does not contain Thread ${target.threadRef}.`)
    }
  }

  /** Every Worker this Host started, for the caller's own inspection. */
  workerRunsForAgent(agent: Agent): readonly AgentTeamWorkerRun[] {
    this.memberActor(agent)
    return this.workerRegistry.list()
  }

  /**
   * Stop one Worker this Host holds. Only the Member who delegated the run may
   * stop it through the tool; the start conditions — the settings switch, current
   * ownership, an enabled engine — are deliberately not re-applied, so a run
   * stays stoppable after any of them changes.
   */
  async workerStopForAgent(agent: Agent, request: { readonly workerRef: AgentTeamWorkerRef }): Promise<AgentTeamWorkerRun> {
    const actor = this.memberActor(agent)
    const ledger = this.requireLedger()
    const execution = ledger.workerExecution(request.workerRef)
    if (execution === undefined) throw new WorkerRefusal('worker_unknown', `No Worker '${request.workerRef}' was started by this Team.`)
    if (execution.initiatedBy !== actor.memberId) {
      throw new WorkerRefusal('worker_stop_forbidden', `Only the Member who delegated Worker '${request.workerRef}' or the Human may stop it.`)
    }
    if (this.workerRegistry.get(request.workerRef) === undefined) {
      if (execution.state === 'running') {
        throw new WorkerRefusal('worker_unconfirmed', `Worker '${request.workerRef}' was started by a Host that no longer `
          + 'holds its handle, so this Host cannot confirm or stop it; its result stays unconfirmed.')
      }
      throw new WorkerRefusal('worker_already_ended', `Worker '${request.workerRef}' already ended: ${execution.state}.`)
    }
    return this.workerRegistry.stop(request.workerRef, actor)
  }

  /**
   * One Member's instruction to an execution it delegated. A live execution
   * takes it now; an ended execution is resumed as a new linked execution in
   * the same native conversation. The immutable chain and ledger decide which
   * execution owns the next turn, never a process-local native id.
   */
  async workerSteerForAgent(agent: Agent, request: AgentTeamWorkerSteerRequest): Promise<AgentTeamWorkerSteerResult> {
    const actor = this.memberActor(agent)
    const ledger = this.requireLedger()
    const execution = ledger.workerExecution(request.workerRef)
    if (execution === undefined) throw new WorkerRefusal('worker_unknown', `No Worker '${request.workerRef}' was started by this Team.`)
    const instruction = request.instruction.trim()
    if (instruction === '') throw new WorkerRefusal('worker_steer_required', 'A steer needs the instruction the Worker should take on.')
    const normalized = { requestId: request.requestId, instruction }
    const chain = this.workerChain(execution)
    const chainTail = chain.at(-1)!
    const nativeSessionId = chain.findLast(item => item.nativeSessionId !== undefined)?.nativeSessionId
    const knownTail = nativeSessionId === undefined ? undefined : ledger.workerLatestInNativeSession(nativeSessionId)
    const target = knownTail ?? chainTail
    const receiptRefs = new Set<AgentTeamWorkerRef>([...chain.map(item => item.workerRef), target.workerRef])
    // Request-id identity comes before authorization or state: another Member's
    // reuse is a collision, not an instruction this Member may apply anywhere.
    const priorReceipt = await this.workerRegistry.steerReceipt([...receiptRefs], actor, normalized)
    if (priorReceipt !== undefined) return priorReceipt
    const durable = ledger.workerStartedByRequest(request.requestId)
    if (durable !== undefined) {
      const sameConversation = nativeSessionId !== undefined
        && ledger.workerNativeSessionOf(durable.workerRef) === nativeSessionId
      if (durable.task !== instruction || durable.initiatedBy !== actor.memberId
        || durable.continuedFrom === undefined
        || (!this.workerChainContains(durable, execution.workerRef) && !sameConversation)) {
        throw new WorkerRefusal('worker_steer_conflict', `Request id '${request.requestId}' already started another execution; `
          + 'use a new request id for this instruction.')
      }
      if (durable.state === 'running' && this.workerRegistry.get(durable.workerRef) === undefined) {
        throw new WorkerRefusal('worker_unconfirmed', `Worker '${durable.workerRef}' was started by a Host that no longer holds its `
          + 'handle, so it cannot be steered.')
      }
      return Object.freeze({ workerRef: durable.workerRef, engine: durable.engine, state: 'started' as const,
        ...(durable.continuedFrom === undefined ? {} : { continuedFrom: durable.continuedFrom }),
        runState: this.workerRegistry.liveState(durable.workerRef) ?? durable.state })
    }
    if (execution.initiatedBy !== actor.memberId) {
      throw new WorkerRefusal('worker_steer_forbidden', `Only the Member who delegated Worker '${request.workerRef}' may add an `
        + 'instruction to it.')
    }
    // Same-text dedupe is durable and tied to the receiving execution. Checking
    // it here, before a running-without-handle refusal or an ended-tail resume,
    // makes a fresh alias answer the original receipt without native history.
    const textAlias = await this.workerRegistry.steerTextAlias(actor, normalized, {
      workerRef: target.workerRef,
      initiatedBy: target.initiatedBy,
      continuedFrom: target.workerRef,
      allowSubmitted: target.state === 'running',
    })
    if (textAlias !== undefined) return textAlias
    if (target.state === 'running') {
      if (this.workerRegistry.get(target.workerRef) === undefined) {
        throw new WorkerRefusal('worker_unconfirmed', `Worker '${target.workerRef}' was started by a Host that no longer holds its `
          + 'handle, so this Host cannot reach its engine session; its result stays unconfirmed.')
      }
      return this.workerRegistry.steer(target.workerRef, actor,
        normalized)
    }
    return this.workerRegistry.continueFrom({ actor, parent: agent }, target,
      normalized)
  }

  /** Follow the immutable `continuedFrom` chain from a caller's ref to its newest execution. */
  private workerChain(start: AgentTeamWorkerExecution): readonly AgentTeamWorkerExecution[] {
    const ledger = this.requireLedger()
    const chain: AgentTeamWorkerExecution[] = []
    let current = start
    const seen = new Set<AgentTeamWorkerRef>()
    while (!seen.has(current.workerRef)) {
      seen.add(current.workerRef)
      chain.push(current)
      const next = ledger.workerSuccessor(current.workerRef)
      if (next === undefined) return Object.freeze(chain)
      current = next
    }
    throw new WorkerRefusal('worker_unknown', `Worker '${start.workerRef}' has a cyclic continuation chain.`)
  }

  /** Whether one execution belongs to the chain rooted at a caller's requested ref. */
  private workerChainContains(execution: AgentTeamWorkerExecution, workerRef: AgentTeamWorkerRef): boolean {
    const ledger = this.requireLedger()
    let current: AgentTeamWorkerExecution | undefined = execution
    const seen = new Set<AgentTeamWorkerRef>()
    while (current !== undefined && !seen.has(current.workerRef)) {
      if (current.workerRef === workerRef) return true
      seen.add(current.workerRef)
      current = current.continuedFrom === undefined ? undefined : ledger.workerExecution(current.continuedFrom)
    }
    return false
  }

  /** One run's shape for the Human's list, whichever record of it is being read. */
  private workerRunViewOf(run: { readonly workerRef: AgentTeamWorkerRef; readonly projectRef: AgentTeamProjectRef
    readonly engine: import('./worker-settings.ts').WorkerEngine; readonly task: string; readonly startedAt: string
    readonly threadRef?: AgentTeamThreadRef | undefined; readonly taskRef?: AgentTeamTaskRef | undefined },
  state: AgentTeamWorkerRunView['state']): AgentTeamWorkerRunView {
    return Object.freeze({ workerRef: run.workerRef, projectRef: run.projectRef, engine: run.engine, state,
      task: workerTaskPreview(run.task), startedAt: run.startedAt,
      ...(run.threadRef === undefined ? {} : { threadRef: run.threadRef }),
      ...(run.taskRef === undefined ? {} : { taskRef: run.taskRef }) })
  }

  /**
   * One Member's Worker runs for the Human's edit surface: what this Host still
   * holds (running or stopping), the records a previous Host left running, which
   * are listed as unconfirmed and offer no stop control, and the newest ended
   * runs, each with the state it really ended in. It is one window of five rows:
   * the live and unconfirmed runs hold their seats first, and the newest endings
   * fill the rest. A failed run has to stay reachable after its process exited,
   * or the diagnostic behind it has no door.
   */
  @Remote('workerRuns')
  workerRunsForClient(request: AgentTeamWorkerRunListRequest): AgentTeamWorkerRunListResult {
    this.requireWorkspace(request.workspaceId)
    const ledger = this.requireLedger()
    const runs: AgentTeamWorkerRunView[] = []
    const seen = new Set<AgentTeamWorkerRef>()
    for (const run of this.workerRegistry.runsOf(request.memberId)) {
      // A run that already ended stays in the registry as its own record; the
      // Human's list offers only what can still be stopped.
      const live = this.workerRegistry.liveState(run.workerRef)
      if (live === undefined) continue
      const execution = ledger.workerExecution(run.workerRef)
      if (execution === undefined || ledger.getProject(execution.projectRef)?.workspaceId !== request.workspaceId) continue
      seen.add(run.workerRef)
      runs.push(this.workerRunViewOf(execution, live))
    }
    // The Workspace and Member filters run before the bound, so a Member's window
    // is their own, not whatever survived another filter. The rows above already
    // hold their seats: the list is five rows, not five endings plus whatever is
    // running, and a live run is never the one the bound drops.
    const ended: AgentTeamWorkerExecution[] = []
    for (const execution of ledger.workerExecutionsOfMember(request.memberId)) {
      if (seen.has(execution.workerRef)) continue
      if (ledger.getProject(execution.projectRef)?.workspaceId !== request.workspaceId) continue
      if (execution.state === 'running') {
        runs.push(this.workerRunViewOf(execution, 'unconfirmed'))
        continue
      }
      ended.push(execution)
    }
    for (const execution of newestEndedRuns(ended, Math.max(0, WORKER_RUN_LIST_LIMIT - runs.length))) {
      runs.push(this.workerRunViewOf(execution, execution.state))
    }
    return Object.freeze({ runs: Object.freeze(runs) })
  }

  /**
   * The Human's stop of one execution from a Member's edit surface. It runs the
   * same Host stop transaction as the Member's tool, but answers with structured
   * facts: a recorded ending, a stop still pending, or an ending that cannot
   * be confirmed. Authorization and an unknown run stay refusals.
   */
  @Remote('stopWorker')
  async stopWorkerForClient(request: AgentTeamWorkerStopRequest): Promise<AgentTeamWorkerStopResult> {
    this.requireWorkspace(request.workspaceId)
    const ledger = this.requireLedger()
    const execution = ledger.workerExecution(request.workerRef)
    if (execution === undefined) throw new WorkerRefusal('worker_unknown', `No Worker '${request.workerRef}' was started by this Team.`)
    if (execution.initiatedBy !== request.memberId) {
      throw new WorkerRefusal('worker_stop_forbidden', `Worker '${request.workerRef}' was delegated by another Member; `
        + 'this surface lists only that Member\'s runs.')
    }
    if (ledger.getProject(execution.projectRef)?.workspaceId !== request.workspaceId) {
      throw new WorkerRefusal('worker_stop_forbidden', `Worker '${request.workerRef}' does not belong to a Project of this Workspace.`)
    }
    const ended = (state: Exclude<AgentTeamWorkerState, 'running'>, settled?: {
      readonly settledAt?: string | undefined
      readonly diagnostic?: string | undefined
    }): AgentTeamWorkerStopResult => Object.freeze({ kind: 'ended', workerRef: request.workerRef, state,
      ...(settled?.settledAt === undefined ? {} : { settledAt: settled.settledAt }),
      ...(settled?.diagnostic === undefined ? {} : { diagnostic: settled.diagnostic }) })
    if (execution.state !== 'running') return ended(execution.state, execution)
    if (this.workerRegistry.get(request.workerRef) === undefined) {
      return Object.freeze({ kind: 'unconfirmed', workerRef: request.workerRef,
        message: `Worker '${request.workerRef}' was started by a Host that no longer holds its handle, `
          + 'so it cannot be confirmed or stopped; its result stays unconfirmed.' })
    }
    try {
      const stopped = await this.workerRegistry.stop(request.workerRef, agentTeamHumanActor())
      if (stopped.state === 'running' || stopped.state === 'unconfirmed') {
        return Object.freeze({ kind: 'pending', workerRef: request.workerRef,
          message: `Worker '${request.workerRef}' is still stopping; the engine has not confirmed its cleanup yet.` })
      }
      return ended(stopped.state, stopped)
    } catch (error: unknown) {
      if (!(error instanceof WorkerRefusal)) throw error
      if (error.code === 'worker_stop_unconfirmed') {
        const recorded = this.requireLedger().workerExecution(request.workerRef)
        if (recorded !== undefined && recorded.state !== 'running') {
          return ended(recorded.state, recorded)
        }
      }
      if (error.code === 'worker_stop_pending') {
        return Object.freeze({ kind: 'pending', workerRef: request.workerRef, message: error.message })
      }
      if (error.code === 'worker_stop_unrecorded') {
        return Object.freeze({ kind: 'unconfirmed', workerRef: request.workerRef, message: error.message })
      }
      throw error
    }
  }

  /**
   * One run's diagnostic for the Member who delegated it, read by its Team-owned
   * ref. The summary is the sentence the Thread already carries; the rest is what
   * the engine's own record still answers, read on demand and never stored. Only
   * the initiating Member and the Human may ask — everyone else is refused, so a
   * Project's other Members keep seeing exactly what the Thread published.
   */
  async workerInspectForAgent(agent: Agent, request: { readonly workerRef: AgentTeamWorkerRef }): Promise<AgentTeamWorkerInspection> {
    const actor = this.memberActor(agent)
    const execution = this.requireLedger().workerExecution(request.workerRef)
    if (execution === undefined) throw new WorkerRefusal('worker_unknown', `No Worker '${request.workerRef}' was started by this Team.`)
    if (execution.initiatedBy !== actor.memberId) {
      throw new WorkerRefusal('worker_inspect_forbidden', `Only the Member who delegated Worker '${request.workerRef}' `
        + 'or the Human may read its diagnostic.')
    }
    return this.workerInspectionOf(execution)
  }

  /**
   * The Human's read of one execution's diagnostic from a Member's edit surface.
   * It runs the same look-up as the Member's tool, but the surface names the
   * Member it is showing, so a run that Member did not initiate is refused here
   * rather than answered from a list the Human never asked about.
   */
  @Remote('inspectWorker')
  async inspectWorkerForClient(request: AgentTeamWorkerInspectRequest): Promise<AgentTeamWorkerInspection> {
    this.requireWorkspace(request.workspaceId)
    const ledger = this.requireLedger()
    const execution = ledger.workerExecution(request.workerRef)
    if (execution === undefined) throw new WorkerRefusal('worker_unknown', `No Worker '${request.workerRef}' was started by this Team.`)
    if (execution.initiatedBy !== request.memberId) {
      throw new WorkerRefusal('worker_inspect_forbidden', `Worker '${request.workerRef}' was delegated by another Member; `
        + 'this surface reads only that Member\'s runs.')
    }
    if (ledger.getProject(execution.projectRef)?.workspaceId !== request.workspaceId) {
      throw new WorkerRefusal('worker_inspect_forbidden', `Worker '${request.workerRef}' does not belong to a Project of this Workspace.`)
    }
    return this.workerInspectionOf(execution)
  }

  /**
   * Build one run's report. A run that has not ended has no anchors yet — they are
   * written with its ending — so the report says that instead of asking the engine
   * for a record the Team has not been told how to find.
   */
  private async workerInspectionOf(execution: AgentTeamWorkerExecution): Promise<AgentTeamWorkerInspection> {
    const live = this.workerRegistry.liveState(execution.workerRef)
    const unconfirmed = execution.state === 'running' && live === undefined
    const history: AgentTeamWorkerInspectionHistory = execution.state === 'running'
      ? { kind: 'unpersisted', reason: unconfirmed
        ? 'The Host that started this run no longer holds its handle, so its ending was never recorded and there is no native record to look up.'
        : 'The run has not ended yet; its native record is read once it does.' }
      : await readWorkerHistory(execution)
    const summary = execution.state === 'running'
      ? unconfirmed
        ? 'This Host no longer holds the run\'s handle, so its result cannot be confirmed.'
        : 'The run is still going.'
      : execution.diagnostic ?? `The run ended as ${execution.state}.`
    return Object.freeze({
      workerRef: execution.workerRef,
      projectRef: execution.projectRef,
      engine: execution.engine,
      state: execution.state,
      unconfirmed,
      startedAt: execution.startedAt,
      ...(execution.settledAt === undefined ? {} : { settledAt: execution.settledAt }),
      ...(execution.threadRef === undefined ? {} : { threadRef: execution.threadRef }),
      ...(execution.taskRef === undefined ? {} : { taskRef: execution.taskRef }),
      summary,
      ...(execution.stage === undefined ? {} : { stage: execution.stage }),
      native: Object.freeze({
        ...(execution.nativeSessionId === undefined ? {} : { threadId: execution.nativeSessionId }),
        ...(execution.nativeTurnId === undefined ? {} : { turnId: execution.nativeTurnId }),
        ...(execution.nativeTurnIds === undefined ? {} : { turnIds: execution.nativeTurnIds }),
        ...(execution.nativeInputIds === undefined ? {} : { inputIds: execution.nativeInputIds }),
        ...(execution.nativeStorage === undefined ? {} : { storage: execution.nativeStorage }),
      }),
      history,
    })
  }

  /** One run as the caller may read it: the summary always, the output only an owner. */
  private logEntryOf(record: SubscriptionRunRecord, seesOutput: boolean): AgentTeamSubscriptionLogEntry {
    const summary = runSummaryOf(record)
    if (!seesOutput) return Object.freeze({ ...summary })
    return Object.freeze({ ...summary, ...(record.reason === undefined ? {} : { reason: record.reason }),
      stdoutTail: record.stdoutTail, stderrTail: record.stderrTail, scriptHash: record.scriptHash, attempt: record.attempt,
      ...(record.deliveryRef === undefined ? {} : { deliveryRef: record.deliveryRef }) })
  }

  /**
   * What a subscription's recent runs did. Every Project member may read the
   * summary; the halves only an owner reads are the script's own output and the
   * sentence a failure explains itself with, because the script runs with the
   * Project's credentials and its output may carry what they unlocked.
   */
  private subscriptionLogs(actor: AgentTeamActor, request: AgentTeamSubscriptionLogsRequest): AgentTeamSubscriptionLogsResult {
    const ledger = this.requireLedger()
    ledger.assertSubscriptionReadAuthority(actor, request.projectRef, request.workspaceId)
    const subscription = ledger.subscription(request.subscriptionRef)
    if (subscription === undefined || subscription.projectRef !== request.projectRef) {
      throw new Error(`subscription '${request.subscriptionRef}' does not belong to Project '${request.projectRef}'`)
    }
    if (subscription.state === 'deleted') throw new Error(`subscription '${request.subscriptionRef}' is deleted (subscription_deleted)`)
    const seesOutput = actor.kind === 'human'
      || (actor.kind === 'member' && ledger.projectOwnerIds(request.projectRef).includes(actor.memberId))
    const limit = Math.min(Math.max(request.limit ?? SUBSCRIPTION_RUN_HISTORY_LIMIT, 1), SUBSCRIPTION_RUN_HISTORY_LIMIT)
    return Object.freeze({ subscription,
      runs: Object.freeze(this.runRecordsOf(request.subscriptionRef).slice(0, limit).map(record => this.logEntryOf(record, seesOutput))) })
  }

  /** An Agent Member reads one subscription's runs; the authority split decides what it sees. */
  subscriptionLogsForAgent(agent: Agent, request: AgentTeamSubscriptionLogsRequest): AgentTeamSubscriptionLogsResult {
    return this.subscriptionLogs(this.memberCall(agent, request.workspaceId), request)
  }

  /** The Human page reads the same records, and always carries the output. */
  @Remote('subscriptionLogs')
  subscriptionLogsForClient(request: AgentTeamSubscriptionLogsRequest): AgentTeamSubscriptionLogsResult {
    return this.subscriptionLogs(this.humanCall(request.workspaceId), request)
  }

  /**
   * The delivery records of one subscription, still failing. They outlive the
   * run records on purpose: the run that failed may be evicted long before an
   * owner gets to replay the request that produced it.
   */
  private deliveryRecordsOf(subscriptionRef: AgentTeamSubscriptionRef): readonly SubscriptionDeliveryRecord[] {
    const table = this.subscriptionDeliveriesTable
    if (table === undefined) return []
    const records = deliveryKeysOf(table.keys(), subscriptionRef)
      .map(key => table.get(key))
      .filter((record): record is SubscriptionDeliveryRecord => record !== undefined)
    return Object.freeze(records)
  }

  private subscriptionDeliveries(actor: AgentTeamActor, request: AgentTeamSubscriptionDeliveriesRequest): AgentTeamSubscriptionDeliveriesResult {
    const ledger = this.requireLedger()
    // A failed delivery holds the request body it arrived with, so the list is
    // the owners' read, not every member's.
    ledger.assertSubscriptionAuthority(actor, request.projectRef, request.workspaceId)
    const subscription = ledger.subscription(request.subscriptionRef)
    if (subscription === undefined || subscription.projectRef !== request.projectRef) {
      throw new Error(`subscription '${request.subscriptionRef}' does not belong to Project '${request.projectRef}'`)
    }
    if (subscription.state === 'deleted') throw new Error(`subscription '${request.subscriptionRef}' is deleted (subscription_deleted)`)
    const records = this.deliveryRecordsOf(request.subscriptionRef)
    const failures = failedDeliveries(records, Date.now(), this.replayedDeliveryRefs(request.subscriptionRef, records))
    return Object.freeze({ deliveries: Object.freeze(failures.map(deliveryEntryOf)) })
  }

  /** An Agent owner lists the deliveries whose automatic retries are spent. */
  subscriptionDeliveriesForAgent(agent: Agent, request: AgentTeamSubscriptionDeliveriesRequest): AgentTeamSubscriptionDeliveriesResult {
    return this.subscriptionDeliveries(this.memberCall(agent, request.workspaceId), request)
  }

  /** The same list for the Human's page: the failed deliveries an owner reads and replays. */
  @Remote('subscriptionDeliveries')
  subscriptionDeliveriesForClient(request: AgentTeamSubscriptionDeliveriesRequest): AgentTeamSubscriptionDeliveriesResult {
    return this.subscriptionDeliveries(this.humanCall(request.workspaceId), request)
  }

  /**
   * One subscription's private read-modify-write steps, run one at a time: the ingress
   * is the only writer the scheduler does not admit, and two deliveries arriving
   * together would otherwise read the same failure count and lose one increment.
   */
  private serializeSubscriptionWrite<T>(subscriptionRef: AgentTeamSubscriptionRef, task: () => Promise<T>): Promise<T> {
    const previous = this.subscriptionWriteTails.get(subscriptionRef) ?? Promise.resolve()
    const next = previous.then(task, task)
    const settled = next.then(() => {}, () => {})
    this.subscriptionWriteTails.set(subscriptionRef, settled)
    void settled.then(() => {
      if (this.subscriptionWriteTails.get(subscriptionRef) === settled) this.subscriptionWriteTails.delete(subscriptionRef)
    })
    return next
  }

  private admissionRecordsOf(subscriptionRef: AgentTeamSubscriptionRef): readonly SubscriptionAdmissionRecord[] {
    const table = this.subscriptionAdmissionsTable
    if (table === undefined) return []
    return admissionKeysOf(table.keys(), subscriptionRef)
      .map(key => table.get(key))
      .filter((record): record is SubscriptionAdmissionRecord => record !== undefined)
  }

  /**
   * The public entry's whole decision: whether this request becomes durable work. A
   * `queued` answer means the row is already written, so a restart before the 202
   * loses nothing; a storage failure throws and the entry answers 5xx. The token
   * resolves against the ledger's armed addresses, so a reset, a dropped trigger, a
   * deletion and an archive all answer "no such address" — while a delivery already
   * queued keeps its row, because a reset moves an address, not a queue.
   */
  async intakeWebhookDelivery(request: AgentTeamWebhookIntakeRequest): Promise<AgentTeamWebhookIntakeResult> {
    const ledger = this.requireLedger()
    const claimed = ledger.subscriptionByWebhookToken(request.token)
    if (claimed === undefined) return Object.freeze({ kind: 'not-found' })
    const table = this.subscriptionAdmissionsTable
    if (table === undefined) throw new Error('the subscription store is not open, so this delivery cannot be queued')
    const result = await this.serializeSubscriptionWrite(claimed.subscriptionRef, async () => {
      // Read the barriers under the write lock: a delete, archive or pause that
      // landed while this request waited must win over it.
      const live = this.writableSubscription(claimed.subscriptionRef)
      if (live === undefined) return Object.freeze({ kind: 'not-found' })
      // The token is proof only while it is the one the ledger arms now: a reset that
      // committed while this request waited moved it.
      if (ledger.subscriptionByWebhookToken(request.token)?.subscriptionRef !== live.subscriptionRef) {
        return Object.freeze({ kind: 'not-found' })
      }
      if (live.state === 'paused') return Object.freeze({ kind: 'paused' })
      if (this.admissionRecordsOf(live.subscriptionRef).length >= WEBHOOK_QUEUE_LIMIT) {
        return Object.freeze({ kind: 'queue-full', retryAfterSeconds: WEBHOOK_QUEUE_RETRY_AFTER_SECONDS })
      }
      const admissionRef = admissionRefFor(randomUUID())
      const record: SubscriptionAdmissionRecord = Object.freeze({
        admissionRef,
        subscriptionRef: live.subscriptionRef,
        projectRef: live.projectRef,
        deliveryRef: admissionDeliveryRef(admissionRef, request.headers),
        receivedRevision: live.revision,
        receivedScriptHash: live.script.sha256,
        script: live.script,
        credentials: live.credentials,
        headers: Object.freeze({ ...request.headers }),
        body: request.body,
        receivedAt: new Date().toISOString(),
        attempts: 0,
        state: 'queued',
      })
      await table.put(admissionKey(live.subscriptionRef, admissionRef), record)
      return Object.freeze({ kind: 'queued', admissionRef })
    })
    if (result.kind === 'queued') void this.pumpWebhookAdmissions()
    return result
  }

  /**
   * Run what is due, one delivery per subscription per pass, through the scheduler's
   * admission so the four slots and the per-subscription mutex hold as they do for a
   * timer. A pass never throws out of the loop: the queue is durable, so a failed pass
   * leaves the rows for the next one.
   *
   * The queue is what owes work, not the trigger: a subscription edited into a
   * timer-only one stops serving its address, but a request already answered 202 is
   * still owed its run under the definition it arrived with.
   */
  private pumpWebhookAdmissions(): Promise<void> {
    if (!this.accepting || this.ledger === undefined) return Promise.resolve()
    if (this.admissionPumpTail !== undefined) return this.admissionPumpTail
    const pass = this.runWebhookAdmissionPass().catch((error: unknown) => {
      this.ctx.logger.warn(`agent-team: the webhook queue pass stopped: ${failureMessage(error)}`)
    })
    this.admissionPumpTail = pass
    void pass.then(() => {
      if (this.admissionPumpTail === pass) this.admissionPumpTail = undefined
    })
    return pass
  }

  private async runWebhookAdmissionPass(): Promise<void> {
    for (const subscription of this.requireLedger().subscriptions()) {
      if (subscription.state === 'deleted') continue
      try {
        const { countedAdmissionRef } = this.checkpointFor(subscription.subscriptionRef)
        if (this.resumeNeedsCheckpoint(subscription.subscriptionRef) || (countedAdmissionRef !== undefined &&
          this.subscriptionAdmissionsTable?.get(admissionKey(subscription.subscriptionRef, countedAdmissionRef)) === undefined)) {
          await this.serializeSubscriptionWrite(subscription.subscriptionRef,
            () => this.repairWebhookCheckpointLocked(subscription.subscriptionRef))
        }
        const records = this.admissionRecordsOf(subscription.subscriptionRef)
        const exhausted = records.find(record => record.state === 'exhausted')
        if (exhausted !== undefined) {
          // Pausing stops scripts, not settlement of an attempt that already ended.
          // Settlement comes first and one row at a time, so a queue holding several
          // spent deliveries settles one per pass and runs nothing until the last is
          // gone: the 5s pass interval makes that wait, not a lock or a retry ladder.
          await this.serializeSubscriptionWrite(subscription.subscriptionRef,
            () => this.finishExhaustedWebhookAdmissionLocked(exhausted))
        } else if (subscription.state === 'active') {
          // One delivery per subscription per pass, oldest arrival first, so a busy
          // subscription cannot hold the pass away from the others.
          const due = dueAdmissions(records, Date.now())[0]
          if (due !== undefined) await this.runWebhookAdmission(subscription, due)
        }
      } catch (error) {
        this.ctx.logger.warn(`agent-team: the webhook queue pass for '${subscription.subscriptionRef}' stopped: ${failureMessage(error)}`)
      }
    }
  }

  private async runWebhookAdmission(subscription: AgentTeamSubscription, record: SubscriptionAdmissionRecord): Promise<void> {
    const live = this.writableSubscription(subscription.subscriptionRef)
    if (live === undefined) {
      await this.dropWebhookAdmission(record)
      return
    }
    if (live.state !== 'active') return
    // An accept the ledger already holds is this delivery's success, whatever its row
    // still says: a Host that stopped before removing it costs a read, not a second run.
    const attempt = record.attempts + 1
    const requestId = admissionAttemptRequestId(record.admissionRef, attempt)
    if (this.acceptedRequestEvents(record.subscriptionRef, requestId) !== undefined) {
      await this.dropWebhookAdmission(record)
      return
    }
    // A row that already holds a validated batch owes no script: only its accept,
    // retried until the queue has room.
    if (record.heldEvents !== undefined) {
      await this.enqueueHeldAdmission(record, requestId)
      return
    }
    // Editing a subscription must not change the script bytes owed to an already-admitted payload.
    const source = this.replaySource(live, record, 'received')
    const execute = async () => {
      // A queued run can get its slot after a resume committed but failed to
      // clear the checkpoint. Let the next pass repair the count before running.
      if (this.resumeNeedsCheckpoint(record.subscriptionRef)) return
      const failureStreak = this.webhookFailureStreak(record.subscriptionRef)
      const run = await this.runSubscriptionOnce(source, 'webhook', {
        stdin: webhookStdin(record.headers, record.body),
        scriptDeliveryId: record.admissionRef,
        delivery: { deliveryRef: record.deliveryRef, attempt },
        requestId,
        holdEvents: events => this.holdAdmissionEvents(record, events),
      })
      // A held batch owes acceptance, not a failure. Keep the slot through
      // settlement so a queued timer cannot run before an exhausted pause.
      if (run === undefined || run.outcome === 'deferred') return
      if (run.outcome === 'accepted' || run.outcome === 'empty') {
        await this.dropWebhookAdmission(record)
        return
      }
      const failure = run.report.ok
        ? `this run produced more events than the Project can hold (${SUBSCRIPTION_PENDING_MAX} unpublished)`
        : run.report.reason ?? 'the run failed'
      await this.retryOrFailWebhookAdmission(live, record, failure, run.outcome !== 'backlog', failureStreak)
    }
    const scheduler = this.subscriptionScheduler
    try {
      await (scheduler === undefined ? execute() : scheduler.runAdmitted(live, 'run', execute))
    } finally {
      // A refusal to grant a slot keeps the row unless the ledger is terminal.
      if (this.writableSubscription(record.subscriptionRef) === undefined) await this.dropWebhookAdmission(record)
    }
  }

  /** Keep one run's batch on its delivery row: called inside the accept step's lock and barrier read. */
  private async holdAdmissionEvents(record: SubscriptionAdmissionRecord, events: readonly SubscriptionEvent[]): Promise<void> {
    const table = this.subscriptionAdmissionsTable
    const key = admissionKey(record.subscriptionRef, record.admissionRef)
    if (record.state === 'exhausted' || table === undefined || table.get(key) === undefined) return
    const { nextAttemptAt: _due, lastError: _error, ...waiting } = record
    await table.put(key, Object.freeze({ ...waiting, state: 'queued' as const, heldEvents: Object.freeze([...events]) }))
  }

  /**
   * Retry only the accept for a held batch: the payload's one run already happened.
   * A batch whose ids another run published meanwhile owes nothing and leaves too.
   */
  private enqueueHeldAdmission(record: SubscriptionAdmissionRecord,
    requestId: AgentTeamRequestId): Promise<void> {
    const ledger = this.requireLedger()
    const subscriptionRef = record.subscriptionRef
    return this.serializeSubscriptionWrite(subscriptionRef, async () => {
      const table = this.subscriptionAdmissionsTable
      const key = admissionKey(subscriptionRef, record.admissionRef)
      if (table === undefined || table.get(key) === undefined) return
      // The barrier is read here, inside the lock: a deletion that landed since the
      // pass began owns the rows, and recreating one would strand it.
      if (this.writableSubscription(subscriptionRef) === undefined) {
        await table.delete(key)
        return
      }
      const known = ledger.subscriptionKnownIds(subscriptionRef)
      const fresh = (record.heldEvents ?? []).filter(event => !known.has(event.id))
      if (fresh.length === 0) {
        await table.delete(key)
        return
      }
      const live = this.writableSubscription(subscriptionRef)
      if (live === undefined) {
        await table.delete(key)
        return
      }
      // The batch ran under the definition the payload arrived under, so the
      // accept attributes it to that revision even when an update landed since.
      const decision = await this.acceptFreshEvents(this.replaySource(live, record, 'received'), fresh, requestId)
      // Every answer but `deferred` settles the row: the batch is in the ledger, or
      // the record it would land on is gone.
      if (decision.outcome === 'accepted' || decision.outcome === 'empty' || decision.outcome === 'dropped') await table.delete(key)
    })
  }

  /**
   * Count one attempt and decide what the delivery owes next: another try on the
   * 1/5/30 ladder, or the failed-delivery record an owner replays. One delivery is one
   * failure however many attempts it took. `retryable` is false for a failure no retry
   * can change, which sends it straight to that record.
   */
  private retryOrFailWebhookAdmission(subscription: AgentTeamSubscription, record: SubscriptionAdmissionRecord,
    failure: string, retryable: boolean, failureStreak: NonNullable<SubscriptionAdmissionRecord['failureStreak']>): Promise<void> {
    return this.serializeSubscriptionWrite(record.subscriptionRef, async () => {
      const table = this.subscriptionAdmissionsTable
      if (record.state === 'exhausted' || table === undefined) return
      const key = admissionKey(record.subscriptionRef, record.admissionRef)
      if (table.get(key) === undefined) return
      const attempts = record.attempts + 1
      const delay = retryable ? webhookRetryDelayMs(attempts) : undefined
      const live = this.writableSubscription(record.subscriptionRef)
      if (live === undefined) {
        await table.delete(key)
        return
      }
      if (delay !== undefined) {
        await table.put(key, Object.freeze({ ...record, attempts, state: 'retrying',
          nextAttemptAt: new Date(Date.now() + delay).toISOString(), lastError: failure }))
        return
      }
      // These tables cannot commit together. Keep the decision on the admission
      // until the replay record is durable, so recovery does not run the script again.
      const { nextAttemptAt: _due, heldEvents: _held, ...spent } = record
      const earlier = this.deliveryRecordForSettlement(
        this.subscriptionDeliveriesTable?.get(deliveryKey(record.subscriptionRef, record.deliveryRef)), record.admissionRef)
      const exhausted = Object.freeze({ ...spent, attempts, state: 'exhausted' as const, lastError: failure,
        ...(earlier === undefined && live.revision === record.receivedRevision ? { failureStreak } : {}) })
      await table.put(key, exhausted)
      await this.finishExhaustedWebhookAdmissionLocked(exhausted)
      this.ctx.logger.warn(`agent-team: a webhook delivery for '${subscription.subscriptionRef}' spent its retries: ${failure}`)
    })
  }

  /**
   * A stored failure still owns its delivery while it is live, or while it belongs
   * to the same unfinished admission. An expired record from a different
   * admission is a fresh provider delivery and must not suppress its count.
   */
  private deliveryRecordForSettlement(record: SubscriptionDeliveryRecord | undefined,
    admissionRef: string | undefined): SubscriptionDeliveryRecord | undefined {
    if (record === undefined) return undefined
    if (Date.parse(record.expiresAt) > Date.now()) return record
    return record.admissionRef !== undefined && record.admissionRef === admissionRef ? record : undefined
  }

  private async finishExhaustedWebhookAdmissionLocked(admission: SubscriptionAdmissionRecord): Promise<void> {
    const table = this.subscriptionAdmissionsTable
    if (table === undefined || this.subscriptionDeliveriesTable === undefined) return
    const key = admissionKey(admission.subscriptionRef, admission.admissionRef)
    const record = table.get(key)
    if (record?.state !== 'exhausted') return
    const live = this.writableSubscription(record.subscriptionRef)
    if (live !== undefined) {
      await this.recordFailedDeliveryLocked(live, {
        deliveryRef: record.deliveryRef,
        admissionRef: record.admissionRef,
        receivedRevision: record.receivedRevision,
        receivedAt: Date.parse(record.receivedAt),
        script: record.script,
        credentials: record.credentials,
        body: webhookStdin(record.headers, record.body),
        attempts: record.attempts,
        lastError: record.lastError,
      })
      // The definition can change while the failure row is being written.
      const current = this.writableSubscription(record.subscriptionRef)
      const streak = this.webhookFailureStreak(record.subscriptionRef)
      if (current?.revision === record.receivedRevision && record.failureStreak?.resumeSequence === streak.resumeSequence &&
        record.failureStreak.successEpoch === streak.successEpoch) {
        const checkpoint = this.checkpointFor(record.subscriptionRef)
        const settled = checkpoint.countedAdmissionRef === record.admissionRef ? checkpoint :
          await this.updateCheckpointLocked(record.subscriptionRef, current => Object.freeze({ ...current,
            consecutiveFailures: current.consecutiveFailures + 1, countedAdmissionRef: record.admissionRef }))
        if (settled !== undefined && settled.consecutiveFailures >= SUBSCRIPTION_FAILURES_BEFORE_PAUSE) {
          await this.commitFailurePause(current)
        }
      }
    }
    await table.delete(key)
    await this.forgetCountedAdmissionLocked(record.subscriptionRef, record.admissionRef)
    // Keep the replay row as the deduplication proof until the queue row is gone.
    if (live !== undefined) await this.pruneDeliveries(live.subscriptionRef, Date.now())
  }

  /** Take a delivery out of the queue: its output was accepted, so no work is owed. */
  private dropWebhookAdmission(record: SubscriptionAdmissionRecord): Promise<void> {
    return this.serializeSubscriptionWrite(record.subscriptionRef, async () => {
      await this.subscriptionAdmissionsTable?.delete(admissionKey(record.subscriptionRef, record.admissionRef))
    })
  }

  /**
   * The ingress seam: a delivery whose automatic retries are spent becomes a
   * record an owner can read and replay. `deliveryRef` is the ingress's own
   * stable id, so a repeated admission of the same delivery replaces its attempt
   * count and error instead of adding a second row — and counts nothing, because
   * the delivery already counted once when its retries ran out.
   */
  async recordFailedDelivery(subscription: AgentTeamSubscription, input: SubscriptionDeliveryInput): Promise<void> {
    await this.serializeSubscriptionWrite(subscription.subscriptionRef, async () => {
      const fresh = await this.recordFailedDeliveryLocked(subscription, input)
      const current = this.writableSubscription(subscription.subscriptionRef)
      if (fresh && current?.revision === input.receivedRevision) await this.countDeliveryFailure(current)
      await this.pruneDeliveries(subscription.subscriptionRef, Date.now())
    })
  }

  private async recordFailedDeliveryLocked(subscription: AgentTeamSubscription, input: SubscriptionDeliveryInput): Promise<boolean> {
    const table = this.subscriptionDeliveriesTable
    if (table === undefined) return false
    // Nothing admits this write but its caller, so the terminal barrier is read
    // here: a delivery that arrives for a deleted subscription — or one whose
    // Project was archived — must not recreate the rows the deletion dropped.
    const live = this.writableSubscription(subscription.subscriptionRef)
    if (live === undefined) {
      this.ctx.logger.warn(`agent-team: a spent delivery for '${subscription.subscriptionRef}' arrived after the subscription stopped being live; it was dropped`)
      return false
    }
    const key = deliveryKey(live.subscriptionRef, input.deliveryRef)
    const earlier = this.deliveryRecordForSettlement(table.get(key), input.admissionRef)
    await table.put(key, deliveryRecordOf(live, input, earlier))
    return earlier === undefined
  }

  /**
   * Count the failure a spent delivery stands for, and pause the subscription at
   * the threshold. Its caller holds the subscription's write lock, so the count
   * it reads is the one the previous delivery committed.
   */
  private async countDeliveryFailure(subscription: AgentTeamSubscription): Promise<void> {
    const settled = await this.updateCheckpointLocked(subscription.subscriptionRef, checkpoint => Object.freeze({
      ...checkpoint, consecutiveFailures: checkpoint.consecutiveFailures + 1 }))
    if (settled === undefined) return
    if (settled.consecutiveFailures >= SUBSCRIPTION_FAILURES_BEFORE_PAUSE) await this.commitFailurePause(subscription)
  }

  /** Drop what expired, then what no longer fits: the newest ten deliveries are the ones kept. */
  private async pruneDeliveries(subscriptionRef: AgentTeamSubscriptionRef, now: number): Promise<void> {
    const table = this.subscriptionDeliveriesTable
    if (table === undefined) return
    const records = this.deliveryRecordsOf(subscriptionRef)
    const expired = records.filter(record => Date.parse(record.expiresAt) <= now)
    const evicted = evictedDeliveries(records.filter(record => !expired.includes(record)), SUBSCRIPTION_DELIVERY_LIMIT)
    for (const record of [...expired, ...evicted]) await table.delete(deliveryKey(record.subscriptionRef, record.deliveryRef))
    // A replay answer names a delivery and explains it; once the delivery is
    // gone the answer has nothing left to mean, so it goes with the row.
    const replays = this.subscriptionReplaysTable
    if (replays === undefined) return
    const alive = new Set(this.deliveryRecordsOf(subscriptionRef).map(record => record.deliveryRef))
    for (const key of replayKeysOf(replays.keys(), subscriptionRef)) {
      const record = replays.get(key)
      if (record !== undefined && alive.has(record.deliveryRef) && Date.parse(record.expiresAt) > now) continue
      await replays.delete(key)
    }
  }

  /** One delivery of one subscription, or `undefined` once its retention ran out. */
  private deliveryRecordOf(subscriptionRef: AgentTeamSubscriptionRef, deliveryRef: string): SubscriptionDeliveryRecord | undefined {
    const record = this.subscriptionDeliveriesTable?.get(deliveryKey(subscriptionRef, deliveryRef))
    return record === undefined || Date.parse(record.expiresAt) <= Date.now() ? undefined : record
  }

  /**
   * The deliveries whose replay already delivered, named by whichever record
   * survived it: the tombstone on the delivery, the answer the request wrote, or
   * — when both private writes were lost — the accept the ledger holds under
   * that request id. One reading, because the failure list and the "already
   * replayed" refusal must never disagree about the same delivery.
   *
   * An output the ledger accepted is durable whatever the private copies say, so
   * a request that is only `running` still counts once its accept exists. A run
   * that printed nothing new leaves no accept; a request whose answer and
   * tombstone both went missing is then indistinguishable from one that never
   * delivered, and it stays a failure to replay under a new id.
   */
  private replayedDeliveryRefs(subscriptionRef: AgentTeamSubscriptionRef,
    records: readonly SubscriptionDeliveryRecord[]): ReadonlySet<string> {
    const replayed = new Set(records.filter(record => record.replay?.succeeded === true).map(record => record.deliveryRef))
    const table = this.subscriptionReplaysTable
    if (table === undefined) return replayed
    const now = Date.now()
    for (const key of replayKeysOf(table.keys(), subscriptionRef)) {
      const answer = table.get(key)
      if (answer === undefined || Date.parse(answer.expiresAt) <= now) continue
      // A row written before intents existed carries no state and is an answer.
      const delivered = answer.state === 'running'
        ? this.acceptedRequestEvents(subscriptionRef, answer.requestId as AgentTeamRequestId) !== undefined
        : answer.succeeded === true
      if (delivered) replayed.add(answer.deliveryRef)
    }
    return replayed
  }

  /**
   * The events one request id already accepted into the ledger, if it did. Every
   * accept commits under a request id the caller can name again — a replay's own
   * calls, and a webhook attempt's own id — so this is where a caller recovers the
   * answer when its private copy could not be written: the output is already
   * durable, and running the script a second time would publish what the ledger
   * already holds.
   */
  private acceptedRequestEvents(subscriptionRef: AgentTeamSubscriptionRef, requestId: AgentTeamRequestId): number | undefined {
    const operation = this.ledger?.committedOperation(requestId)
    if (operation?.kind !== 'team/subscription-events-accepted') return undefined
    if (operation.data.subscriptionRef !== subscriptionRef) return undefined
    return operation.data.events.length
  }

  /** The answer one request already got, or `undefined` when it has asked for nothing yet. */
  private replayRecordOf(subscriptionRef: AgentTeamSubscriptionRef, requestId: string): SubscriptionReplayRecord | undefined {
    const record = this.subscriptionReplaysTable?.get(replayKey(subscriptionRef, requestId))
    return record === undefined || Date.parse(record.expiresAt) <= Date.now() ? undefined : record
  }

  /**
   * The definition a replay or a queued delivery runs. `current` is the definition
   * as it stands now, because replaying is how an owner confirms a fix; `received`
   * is the version the payload arrived under, because an automatic retry must run
   * the bytes it was queued against, not a script that changed under it.
   */
  private replaySource(subscription: AgentTeamSubscription,
    record: Pick<SubscriptionDeliveryRecord, 'receivedRevision' | 'script' | 'credentials'>,
    version: AgentTeamSubscriptionReplayVersion): AgentTeamSubscription {
    if (version === 'current') return subscription
    return Object.freeze({ ...subscription, revision: record.receivedRevision, script: record.script, credentials: record.credentials })
  }

  /**
   * The record a real run may start from, or the error that says why it may not.
   * Deleted and archived are terminal barriers, and a paused subscription runs
   * nothing — a replay is a run, so it needs a resume first.
   */
  private runTarget(subscriptionRef: AgentTeamSubscriptionRef, projectRef: AgentTeamProjectRef): AgentTeamSubscription {
    const ledger = this.requireLedger()
    const subscription = ledger.subscription(subscriptionRef)
    if (subscription === undefined || subscription.projectRef !== projectRef) {
      throw new Error(`subscription '${subscriptionRef}' does not belong to Project '${projectRef}'`)
    }
    if (subscription.state === 'deleted') throw new Error(`subscription '${subscriptionRef}' is deleted (subscription_deleted)`)
    if (subscription.state === 'paused') {
      throw new Error(`subscription '${subscriptionRef}' is paused, so it cannot run this delivery (subscription_paused)`)
    }
    if (ledger.getProject(projectRef)?.state !== 'active') {
      throw new Error(`the Project of subscription '${subscriptionRef}' is archived (project_archived)`)
    }
    return subscription
  }

  /** The answer a request already got, rebuilt from the private record so a retried call reads the same. */
  private replayResultOf(answered: SubscriptionReplayRecord): AgentTeamSubscriptionReplayResult {
    const delivery = this.deliveryRecordOf(answered.subscriptionRef, answered.deliveryRef)
    if (delivery === undefined) throw new Error(`delivery '${answered.deliveryRef}' is unknown or has expired`)
    return Object.freeze({ kind: answered.succeeded === true ? 'replayed' : 'replay-failed', delivery: deliveryEntryOf(delivery),
      eventCount: answered.eventCount ?? 0, ...(answered.runRef === undefined ? {} : { runRef: answered.runRef }),
      ...(answered.reason === undefined ? {} : { reason: answered.reason }) })
  }

  /**
   * Run one failed delivery again, now. A replay publishes what the script
   * prints exactly like a timer run, so the same commit decides its success: one
   * that delivers ends the streak — including one that printed nothing new —
   * while a replay whose script fails counts nothing, because the retry loop
   * already gave up on this delivery and an owner asking again is not the
   * subscription failing.
   *
   * It is a run, so it is admitted like one — the same four slots, the same
   * per-subscription exclusion, the same convergence when the Host stops — and
   * the rest happens inside that admission, where a second call for the same
   * request id cannot start beside it.
   */
  private async replaySubscriptionDelivery(actor: AgentTeamActor, request: AgentTeamSubscriptionReplayRequest): Promise<AgentTeamSubscriptionReplayResult> {
    this.requireAccepting()
    const ledger = this.requireLedger()
    // A replay runs a script against the Project's Workspace, so it is an owner
    // action like a trial, not something any reader may trigger.
    ledger.assertSubscriptionAuthority(actor, request.projectRef, request.workspaceId)
    const subscription = this.runTarget(request.subscriptionRef, request.projectRef)
    const version = request.version ?? 'current'
    const execute = (): Promise<AgentTeamSubscriptionReplayResult> => this.replayLocked(subscription, request, version)
    const scheduler = this.subscriptionScheduler
    return scheduler === undefined ? execute() : scheduler.runAdmitted(subscription, 'run', execute)
  }

  /** Sequencing contract: docs/architecture/host-authority.md#replay-execution-order. */
  private async replayLocked(subscription: AgentTeamSubscription, request: AgentTeamSubscriptionReplayRequest,
    version: AgentTeamSubscriptionReplayVersion): Promise<AgentTeamSubscriptionReplayResult> {
    // Admission re-reads the ledger, but this reads it once more for the run
    // itself: the record to run against is the one that stands now, not the
    // snapshot the entry queued with.
    const live = this.runTarget(request.subscriptionRef, request.projectRef)
    const intent = this.replayRecordOf(live.subscriptionRef, request.requestId)
    return intent === undefined
      ? this.runFreshReplay(live, request, version)
      : this.answerReplayIntent(live, request, version, intent)
  }

  private async answerReplayIntent(live: AgentTeamSubscription, request: AgentTeamSubscriptionReplayRequest,
    version: AgentTeamSubscriptionReplayVersion, intent: SubscriptionReplayRecord): Promise<AgentTeamSubscriptionReplayResult> {
    // One request id names one intent, and the record is written before the
    // script runs. Naming a different delivery or version under it is a
    // collision, not a second run — even when no answer survived to say so.
    if (intent.deliveryRef !== request.deliveryRef || intent.version !== version) {
      throw new Error(`request '${request.requestId}' already replayed delivery '${intent.deliveryRef}' (${intent.version}); one request id cannot name a second replay (replay_request_conflict)`)
    }
    if (intent.state === 'settled') return this.replayResultOf(intent)
    // The run may have started and never recorded its answer. An accept the
    // ledger holds under this request id is the answer that survived; without
    // one there is nothing to stand on, and running the script again would be
    // guessing at what the first attempt did.
    const accepted = this.acceptedRequestEvents(live.subscriptionRef, request.requestId)
    const delivery = this.deliveryRecordOf(live.subscriptionRef, intent.deliveryRef)
    if (delivery === undefined) throw new Error(`delivery '${intent.deliveryRef}' is unknown or has expired`)
    if (accepted === undefined) {
      return Object.freeze({ kind: 'replay-failed', delivery: deliveryEntryOf(delivery), eventCount: 0,
        reason: 'an earlier attempt for this request started and never recorded its answer, so it was not run again; replay the delivery under a new request id' })
    }
    await this.settleReplayIntent(delivery, Object.freeze({ ...intent, state: 'settled', succeeded: true,
      eventCount: accepted, ...(intent.runRef === undefined ? {} : { runRef: intent.runRef }) }))
    return Object.freeze({ kind: 'replayed', delivery: deliveryEntryOf(delivery), eventCount: accepted,
      ...(intent.runRef === undefined ? {} : { runRef: intent.runRef }) })
  }

  private async runFreshReplay(live: AgentTeamSubscription, request: AgentTeamSubscriptionReplayRequest,
    version: AgentTeamSubscriptionReplayVersion): Promise<AgentTeamSubscriptionReplayResult> {
    const record = this.deliveryRecordOf(live.subscriptionRef, request.deliveryRef)
    if (record === undefined) throw new Error(`delivery '${request.deliveryRef}' is unknown or has expired`)
    // A replay that delivered took the delivery off the failed list; a second,
    // different request must not run it again and publish the same output twice.
    // The tombstone is only one of the records that can say so: an answer or a
    // ledger accept under a request id that never got one counts the same, or a
    // lost tombstone would let the same delivery run once more.
    if (this.replayedDeliveryRefs(live.subscriptionRef, this.deliveryRecordsOf(live.subscriptionRef)).has(record.deliveryRef)) {
      throw new Error(`delivery '${request.deliveryRef}' was already replayed successfully (delivery_replayed)`)
    }
    // The intent goes down before the script does: from here a retry either
    // collides, reads the answer, or is told the attempt never finished. A call
    // that cannot record it does not run the script at all.
    await this.recordReplayIntent(live, record, request.requestId, version)
    const source = this.replaySource(live, record, version)
    const run = await this.runSubscriptionOnce(source, 'webhook',
      { stdin: record.body, delivery: { deliveryRef: record.deliveryRef, attempt: record.attempts }, requestId: request.requestId,
        ...(record.admissionRef === undefined ? {} : { scriptDeliveryId: record.admissionRef }) })
    if (run === undefined) {
      return this.stoppedReplayResult(record)
    }
    const succeeded = run.outcome === 'accepted' || run.outcome === 'empty'
    const reason = run.report.ok
      ? run.outcome === 'backlog'
        ? `the Project already holds ${SUBSCRIPTION_PENDING_MAX} unpublished events, so this output was refused`
        : run.outcome === 'deferred'
          ? `the Project has no room in its unpublished queue for this output yet (${SUBSCRIPTION_PENDING_MAX} at most), so it was not replayed`
          : undefined
      : run.report.reason
    const answer: SubscriptionReplayRecord = Object.freeze({
      subscriptionRef: source.subscriptionRef, projectRef: source.projectRef, requestId: request.requestId,
      deliveryRef: record.deliveryRef, version, state: 'settled', runRef: run.runRef, eventCount: run.eventCount, succeeded,
      ...(reason === undefined ? {} : { reason }), expiresAt: record.expiresAt,
    })
    const kept = await this.settleReplayIntent(record, answer)
    // The deletion owns the rows; the ledger still owns what happened. An output
    // the ledger accepted before the deletion *was* delivered, and answering
    // otherwise would contradict the ledger's own record of it. A run that
    // printed nothing new has no such record to stand on, so a deletion that
    // landed first leaves it with nothing to claim.
    if (!kept && run.outcome !== 'accepted') {
      return this.stoppedReplayResult(record)
    }
    return Object.freeze({ kind: succeeded ? 'replayed' : 'replay-failed', delivery: deliveryEntryOf(record), eventCount: run.eventCount,
      runRef: run.runRef, ...(reason === undefined ? {} : { reason }),
      ...(succeeded ? {} : { stdoutTail: failureTail(run.report.stdout), stderrTail: failureTail(run.report.stderr) }) })
  }

  private stoppedReplayResult(record: SubscriptionDeliveryRecord): AgentTeamSubscriptionReplayResult {
    return Object.freeze({ kind: 'replay-failed', delivery: deliveryEntryOf(record), eventCount: 0,
      reason: 'the replay finished after the subscription stopped being live, so nothing was delivered' })
  }

  /**
   * Record that this request is about to run — before it runs.
   *
   * It is the one write that makes a request id an intent rather than a hope:
   * once it lands, a retry cannot silently take a different delivery, cannot
   * read a competing version, and cannot mistake an unfinished attempt for a
   * fresh one. A call that cannot record it must not run the script, so this
   * rejects instead of logging, and the caller's retry starts from nothing.
   */
  private recordReplayIntent(subscription: AgentTeamSubscription, record: SubscriptionDeliveryRecord,
    requestId: AgentTeamRequestId, version: AgentTeamSubscriptionReplayVersion): Promise<void> {
    return this.serializeSubscriptionWrite(subscription.subscriptionRef, async () => {
      if (this.writableSubscription(subscription.subscriptionRef) === undefined) {
        throw new Error(`subscription '${subscription.subscriptionRef}' stopped being live, so this replay did not run (subscription_deleted)`)
      }
      const table = this.subscriptionReplaysTable
      if (table === undefined) throw new Error('the subscription store is not open, so this replay cannot be recorded and did not run')
      const intent: SubscriptionReplayRecord = Object.freeze({
        subscriptionRef: subscription.subscriptionRef, projectRef: subscription.projectRef, requestId,
        deliveryRef: record.deliveryRef, version, state: 'running', expiresAt: record.expiresAt,
      })
      await table.put(replayKey(subscription.subscriptionRef, requestId), intent)
    })
  }

  /**
   * Settle one replay's answer — the request record that holds it and the
   * delivery's own tombstone — behind one barrier read, under the
   * subscription's write lock.
   *
   * The lock is what orders this segment against a deletion. The cleanup takes
   * the same lock, so a delete either runs first — and this finds nothing
   * writable, writes nothing, and reports that it did not — or runs after, and
   * drops every row this wrote. A barrier read once and then followed by awaits
   * is a barrier a delete lands behind: that is exactly how a deleted
   * subscription got its delivery row back.
   *
   * The answer is written first, because it is the authority a retry reads; the
   * tombstone is the second guard, so losing it costs one duplicate check that
   * the deduplication waterline covers anyway. A storage fault in either is
   * logged: by now the output is in the ledger, so a private copy that fails
   * cannot turn a delivered replay into an ungraspable answer.
   */
  private settleReplayIntent(record: SubscriptionDeliveryRecord, answer: SubscriptionReplayRecord): Promise<boolean> {
    return this.serializeSubscriptionWrite(answer.subscriptionRef, async () => {
      if (this.writableSubscription(answer.subscriptionRef) === undefined) return false
      const write = async (label: string, task: () => Promise<unknown>): Promise<void> => {
        try {
          await task()
        } catch (error) {
          this.ctx.logger.warn(`agent-team: could not record the ${label} of a replay of '${answer.subscriptionRef}': ${failureDetail(error)}`)
        }
      }
      await write('request answer', () => this.subscriptionReplaysTable === undefined ? Promise.resolve()
        : this.subscriptionReplaysTable.put(replayKey(answer.subscriptionRef, answer.requestId), answer))
      const table = this.subscriptionDeliveriesTable
      // Merge into the row as it stands: the ingress may have replaced the
      // attempt count and error while this replay ran, and those are newer.
      const current = table?.get(deliveryKey(record.subscriptionRef, record.deliveryRef)) ?? record
      await write('delivery answer', () => table === undefined ? Promise.resolve() : table.put(
        deliveryKey(current.subscriptionRef, current.deliveryRef), Object.freeze({ ...current,
          replay: Object.freeze({ requestId: answer.requestId, succeeded: answer.succeeded === true,
            ...(answer.runRef === undefined ? {} : { runRef: answer.runRef }),
            ...(answer.reason === undefined ? {} : { reason: answer.reason }) }) })))
      return true
    })
  }

  /** An Agent owner replays one failed delivery; the request id makes a retried call a no-op. */
  async replaySubscriptionDeliveryForAgent(agent: Agent, request: AgentTeamSubscriptionReplayRequest): Promise<AgentTeamSubscriptionReplayResult> {
    return this.replaySubscriptionDelivery(this.scriptRunningMemberCall(agent, request.workspaceId), request)
  }

  @Remote('replaySubscriptionDelivery')
  replaySubscriptionDeliveryForClient(request: AgentTeamSubscriptionReplayRequest): Promise<AgentTeamSubscriptionReplayResult> {
    return this.replaySubscriptionDelivery(this.humanCall(request.workspaceId), request)
  }

  /**
   * Read the script a create or update names. A path is resolved against the
   * calling Agent's own working directory, the one its bash tool uses; a Human
   * page has no such directory and must paste the content.
   */
  private async snapshotSubscriptionScript(source: AgentTeamSubscriptionScriptSource, agent: Agent | undefined): Promise<SubscriptionScriptSnapshot> {
    const content = 'scriptContent' in source ? source.scriptContent : await this.readAgentScript(source.scriptPath, agent)
    const probe = await this.mountedShellProbe()
    if (probe.family === undefined) {
      // The refusal has to name why: the executor is usually mounted.
      throw new Error(`the Host's shell executor could not answer a probe, so a script cannot be snapshotted: ${probe.failure ?? 'no reason was recorded'}`)
    }
    const snapshot = snapshotScript(content, probe.family)
    if (!snapshot.ok) throw new Error(`this script cannot be stored: ${snapshot.reason}`)
    return snapshot.script
  }

  private async readAgentScript(scriptPath: string, agent: Agent | undefined): Promise<string> {
    if (agent === undefined) throw new Error('a script path needs an Agent working directory; paste the script content instead')
    const workingDirectory = agent.ctx.get('workingDirectory') as { get(session: Agent['session']): string } | undefined
    const cwd = workingDirectory?.get(agent.session)
    if (cwd === undefined) throw new Error('this Session has no working directory, so a script path cannot be resolved')
    const lexical = isAbsolute(scriptPath) ? scriptPath : join(cwd, scriptPath)
    const unreadable = (error: unknown): never => {
      throw new Error(`cannot read '${scriptPath}': ${failureMessage(error)}`)
    }
    // Containment is checked lexically and again after symlinks resolve: the
    // path names a script in the Member's checkout, never another Host file.
    const escapes = (): Error => new Error(`'${scriptPath}' is outside your working directory; put the script inside it`)
    if (outside(cwd, lexical)) throw escapes()
    const [realRoot, resolved] = await Promise.all([realpath(cwd), realpath(lexical)]).catch(unreadable)
    if (outside(realRoot, resolved)) throw escapes()
    const bytes = await readFile(resolved).catch(unreadable)
    if (bytes.byteLength > SUBSCRIPTION_SCRIPT_MAX_BYTES) {
      throw new Error(`'${scriptPath}' is ${bytes.byteLength} bytes; the limit is ${SUBSCRIPTION_SCRIPT_MAX_BYTES}`)
    }
    return bytes.toString('utf8')
  }

  private missingCredentialMessage(missing: readonly string[]): string {
    return `the Host has no configured credential for ${missing.map(ref => `'${ref}'`).join(', ')}`
  }

  private trialFailureOf(report: SubscriptionRunReport): AgentTeamSubscriptionTrialFailure {
    return Object.freeze({ reason: report.reason ?? 'the trial run failed', stdoutTail: failureTail(report.stdout), stderrTail: failureTail(report.stderr) })
  }

  /**
   * A trial runs under the same execution path as a live run, so validation
   * cannot pass a script production would refuse — and through the same
   * admission, so five creates in parallel still run four scripts at most.
   *
   * `record` is false for a create draft's trial: there is no stored definition
   * for that run to describe, and its throwaway ref would leave a run record
   * nobody can ever read or retire. An edit draft does name a stored
   * subscription, so its trial is recorded like any other test run.
   */
  private trialSubscriptionRun(subscription: AgentTeamSubscription, record = true): Promise<SubscriptionRunReport> {
    const execute = async (): Promise<SubscriptionRunReport> => {
      const startedAt = Date.now()
      const report = await this.executeSubscriptionRun(subscription, 'test')
      // A trial writes no checkpoint: it neither counts towards the failure
      // pause nor clears it, and passing never moves the success waterline. It
      // is recorded, because an owner asking "did my fix pass?" reads the same
      // history as the runs — and it counts no events, because it publishes none.
      if (record) {
        await this.recordSubscriptionRun(runRecordOf({ subscription, trigger: 'test', startedAt, durationMs: Date.now() - startedAt,
          category: report.ok ? 'verified' : failureCategory(report), eventCount: 0, report }))
      }
      return report
    }
    const scheduler = this.subscriptionScheduler
    return scheduler === undefined ? execute() : scheduler.runTrial(subscription, execute)
  }

  /** The subscription-shaped draft a create trial runs as: it is never stored. */
  private draftSubscription(actor: AgentTeamActor, definition: {
    readonly projectRef: AgentTeamProjectRef
    readonly name: string
    readonly triggers: SubscriptionTriggers
    readonly script: SubscriptionScriptSnapshot
    readonly credentials: readonly SubscriptionCredential[]
    readonly notify?: readonly AgentTeamMemberId[] | undefined
  }): AgentTeamSubscription {
    const createdBy = actor.kind === 'host' ? AGENT_TEAM_HUMAN_MEMBER_ID : actor.memberId
    return Object.freeze({
      subscriptionRef: `subscription:trial-${randomUUID()}` as AgentTeamSubscriptionRef,
      projectRef: definition.projectRef, name: definition.name, triggers: definition.triggers, script: definition.script,
      credentials: definition.credentials, revision: 1, state: 'active',
      createdBy, notify: Object.freeze([...(definition.notify ?? [createdBy])].sort()),
      createdAt: new Date().toISOString(),
    })
  }

  /**
   * The triggers a create or edit asks for. A timer is named by its interval; an
   * address is not, so only an explicit `false` drops one a provider already posts to.
   */
  private subscriptionTriggersOf(request: { readonly intervalMinutes?: number | undefined; readonly webhook?: boolean | undefined },
    prior?: SubscriptionTriggers): SubscriptionTriggers {
    const webhook = request.webhook ?? prior?.webhook
    return Object.freeze({
      ...(request.intervalMinutes === undefined ? {} : { interval: Object.freeze({ minutes: request.intervalMinutes }) }),
      ...(webhook === true ? { webhook: true } : {}),
    })
  }

  /**
   * The origin hook addresses hang from, or a refusal naming the setting to
   * write. Arming an address nobody can reach would answer the caller with a
   * URL that cannot work, so the write stops here instead.
   */
  private webhookOrigin(): string {
    const origin = this.config.webhook.get().publicOrigin
    const refusal = webhookOriginRefusal(origin)
    if (refusal !== undefined) throw new Error(refusal)
    return origin
  }

  /** The one answer an arming write gives: the complete address, once, or nothing when it armed none. */
  private armedAddress(origin: string, token: string | undefined): { readonly webhookAddress?: string } {
    return token === undefined ? {} : { webhookAddress: webhookAddress(origin, token) }
  }

  /** A retry's answer for a write that already committed: the subscription stands, and an address it armed once is not handed out again. */
  private replayedSubscriptionWrite(result: AgentTeamSubscriptionChangeResult, addressArmed: boolean): AgentTeamSubscriptionWriteResult {
    return Object.freeze({ kind: 'changed', subscription: result.subscription, activity: result.activity,
      ...(addressArmed && result.subscription.triggers.webhook === true ? { webhookAddressGone: true as const } : {}) })
  }

  private async createSubscriptionAs(actor: AgentTeamActor, request: AgentTeamCreateSubscriptionRequest, agent: Agent | undefined): Promise<AgentTeamSubscriptionWriteResult> {
    this.requireAccepting()
    const ledger = this.requireLedger()
    ledger.assertSubscriptionAuthority(actor, request.projectRef, request.workspaceId)
    const requestIntent: AgentTeamCreateSubscriptionRequestIntent = Object.freeze({
      ...(request.intervalMinutes === undefined ? {} : { intervalMinutes: request.intervalMinutes }),
      ...(request.webhook === undefined ? {} : { webhook: request.webhook }),
      scriptSource: 'scriptPath' in request.script
        ? Object.freeze({ kind: 'path' as const, path: request.script.scriptPath })
        : Object.freeze({ kind: 'content' as const }),
      baseline: request.baseline ?? 'current-output',
    })
    const replayed = ledger.subscriptionWriteReplay({ kind: 'create', requestId: request.requestId, workspaceId: request.workspaceId,
      projectRef: request.projectRef, actor, name: request.name, intervalMinutes: request.intervalMinutes, webhook: request.webhook,
      script: request.script, credentials: request.credentials, notify: request.notify, baseline: requestIntent.baseline })
    if (replayed !== undefined) return this.replayedSubscriptionWrite(replayed.value, replayed.addressArmed)
    const script = await this.snapshotSubscriptionScript(request.script, agent)
    const triggers = this.subscriptionTriggersOf(request)
    const credentials = Object.freeze([...(request.credentials ?? [])])
    const name = request.name.trim()
    const problem = subscriptionDefinitionProblem({ name, triggers, script, credentials })
    if (problem !== undefined) throw new Error(`this subscription cannot be created: ${problem}`)
    const notifyProblem = ledger.subscriptionNotifyProblem(request.projectRef, request.notify)
    if (notifyProblem !== undefined) throw new Error(`this subscription cannot be created: ${notifyProblem}`)
    const missing = await missingCredentials(this.credentialProvider(), credentials)
    if (missing.length > 0) throw new Error(this.missingCredentialMessage(missing))
    const origin = triggers.webhook === true ? this.webhookOrigin() : undefined
    const trial = await this.trialSubscriptionRun(this.draftSubscription(actor, { projectRef: request.projectRef, name, triggers, script, credentials, notify: request.notify }))
    if (!trial.ok) return Object.freeze({ kind: 'trial-failed', failure: this.trialFailureOf(trial) })
    const baselineIds = (request.baseline ?? 'current-output') === 'current-output' ? baselineIdsOf(trial.events) : []
    const result = await ledger.createSubscription({
      requestId: request.requestId, workspaceId: request.workspaceId, projectRef: request.projectRef, name, triggers, script,
      credentials, notify: request.notify, baselineIds, actor,
    }, requestIntent)
    if (result.committed) this.emitCommitted(result.value.receipt)
    return Object.freeze({ kind: 'changed', subscription: result.value.subscription, activity: result.value.activity,
      ...(origin === undefined ? {} : this.armedAddress(origin, result.value.webhookToken)) })
  }

  /**
   * The actor of an Agent call that makes the Host run a subscription script.
   * The script runs on the Host's shell and its output returns to the caller,
   * so a Member whose enforced tool surface holds no shell cannot ask for one.
   */
  private scriptRunningMemberCall(agent: Agent, workspaceId: AgentTeamViewRequest['workspaceId']): AgentTeamMemberActor {
    const actor = this.memberCall(agent, workspaceId)
    if (!this.memberRuntime.toolPolicy.enforcesShellTool(actor.memberId)) {
      throw new Error(`a subscription script runs on the Host's shell, and this Member has no ${SHELL_TOOL_NAMES.join(' or ')} tool (subscription_shell_required); the Human can manage this subscription from the Web Client`)
    }
    return actor
  }

  async createSubscriptionForAgent(agent: Agent, request: AgentTeamCreateSubscriptionRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.createSubscriptionAs(this.scriptRunningMemberCall(agent, request.workspaceId), request, agent)
  }

  /** Human creation from a page: the content is pasted, because a Human has no Session working directory. */
  @Remote('createSubscription')
  async createSubscription(request: AgentTeamCreateSubscriptionRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.createSubscriptionAs(this.humanCall(request.workspaceId), request, undefined)
  }

  private async updateSubscriptionAs(actor: AgentTeamActor, request: AgentTeamUpdateSubscriptionRequest, agent: Agent | undefined): Promise<AgentTeamSubscriptionWriteResult> {
    this.requireAccepting()
    const ledger = this.requireLedger()
    ledger.assertSubscriptionAuthority(actor, request.projectRef, request.workspaceId)
    const requestIntent: AgentTeamSubscriptionRequestIntent = Object.freeze({
      ...(request.intervalMinutes === undefined ? {} : { intervalMinutes: request.intervalMinutes }),
      ...(request.webhook === undefined ? {} : { webhook: request.webhook }),
      scriptSource: 'scriptPath' in request.script
        ? Object.freeze({ kind: 'path' as const, path: request.script.scriptPath })
        : Object.freeze({ kind: 'content' as const }),
    })
    const replayed = ledger.subscriptionWriteReplay({ kind: 'update', requestId: request.requestId, workspaceId: request.workspaceId,
      projectRef: request.projectRef, subscriptionRef: request.subscriptionRef, expectedRevision: request.expectedRevision,
      actor, name: request.name, intervalMinutes: request.intervalMinutes, webhook: request.webhook,
      script: request.script, credentials: request.credentials, notify: request.notify })
    if (replayed !== undefined) return this.replayedSubscriptionWrite(replayed.value, replayed.addressArmed)
    const prior = ledger.subscription(request.subscriptionRef)
    if (prior === undefined || prior.projectRef !== request.projectRef) {
      throw new Error(`subscription '${request.subscriptionRef}' does not belong to Project '${request.projectRef}'`)
    }
    if (prior.state === 'deleted') throw new Error(`subscription '${request.subscriptionRef}' is deleted (subscription_deleted)`)
    const script = await this.snapshotSubscriptionScript(request.script, agent)
    const triggers = this.subscriptionTriggersOf(request, prior.triggers)
    const credentials = Object.freeze([...(request.credentials ?? [])])
    const name = request.name.trim()
    const problem = subscriptionDefinitionProblem({ name, triggers, script, credentials })
    if (problem !== undefined) throw new Error(`this subscription cannot be updated: ${problem}`)
    const notifyProblem = ledger.subscriptionNotifyProblem(request.projectRef, request.notify)
    if (notifyProblem !== undefined) throw new Error(`this subscription cannot be updated: ${notifyProblem}`)
    const missing = await missingCredentials(this.credentialProvider(), credentials)
    if (missing.length > 0) throw new Error(this.missingCredentialMessage(missing))
    // An edit that keeps the address needs no origin check here: the address it
    // already has stays valid, and only arming a new one depends on the setting.
    const origin = triggers.webhook === true && prior.webhook === undefined ? this.webhookOrigin() : undefined
    // The trial keeps the existing waterline: an id that appeared between two
    // polls must not be swallowed by an edit.
    const trial = await this.trialSubscriptionRun(Object.freeze({ ...prior, name, triggers, script, credentials }))
    if (!trial.ok) return Object.freeze({ kind: 'trial-failed', failure: this.trialFailureOf(trial) })
    const result = await ledger.updateSubscription({
      requestId: request.requestId, workspaceId: request.workspaceId, projectRef: request.projectRef, subscriptionRef: request.subscriptionRef,
      expectedRevision: request.expectedRevision, name, triggers, script, credentials, notify: request.notify, actor,
    }, requestIntent)
    if (result.committed) this.emitCommitted(result.value.receipt)
    return Object.freeze({ kind: 'changed', subscription: result.value.subscription, activity: result.value.activity,
      ...(origin === undefined ? {} : this.armedAddress(origin, result.value.webhookToken)) })
  }

  async updateSubscriptionForAgent(agent: Agent, request: AgentTeamUpdateSubscriptionRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.updateSubscriptionAs(this.scriptRunningMemberCall(agent, request.workspaceId), request, agent)
  }

  @Remote('updateSubscription')
  async updateSubscription(request: AgentTeamUpdateSubscriptionRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.updateSubscriptionAs(this.humanCall(request.workspaceId), request, undefined)
  }

  private async testSubscription(request: AgentTeamTestSubscriptionRequest, actor: AgentTeamActor): Promise<AgentTeamSubscriptionTrialResult> {
    this.requireAccepting()
    const ledger = this.requireLedger()
    ledger.assertSubscriptionAuthority(actor, request.projectRef, request.workspaceId)
    const subscription = ledger.subscription(request.subscriptionRef)
    if (subscription === undefined || subscription.projectRef !== request.projectRef) {
      throw new Error(`subscription '${request.subscriptionRef}' does not belong to Project '${request.projectRef}'`)
    }
    if (subscription.state === 'deleted') throw new Error(`subscription '${request.subscriptionRef}' is deleted (subscription_deleted)`)
    const trial = await this.trialSubscriptionRun(subscription)
    return trial.ok
      ? Object.freeze({ kind: 'tested', events: trial.events, stdoutTail: failureTail(trial.stdout), stderrTail: failureTail(trial.stderr) })
      : Object.freeze({ kind: 'trial-failed', failure: this.trialFailureOf(trial) })
  }

  async testSubscriptionForAgent(agent: Agent, request: AgentTeamTestSubscriptionRequest): Promise<AgentTeamSubscriptionTrialResult> {
    return this.testSubscription(request, this.scriptRunningMemberCall(agent, request.workspaceId))
  }

  /** A trial run never changes durable state, so the Human path can offer it before any edit. */
  @Remote('testSubscription')
  async testSubscriptionForClient(request: AgentTeamTestSubscriptionRequest): Promise<AgentTeamSubscriptionTrialResult> {
    return this.testSubscription(request, this.humanCall(request.workspaceId))
  }

  /**
   * A page's trial of the definition its form holds. No Team fact is written:
   * the script runs through the same validation and executor as a save, and the
   * answer names the snapshot and revision the Client may bind Save to. An edit
   * draft does leave one private test run, like any other trial of a stored
   * subscription; a create draft leaves nothing, because its throwaway ref would
   * belong to no stored definition. Save still re-runs the trial in create/
   * update, so a cached pass is never trusted.
   */
  @Remote('testSubscriptionDraft')
  async testSubscriptionDraft(request: AgentTeamSubscriptionDraftTrialRequest): Promise<AgentTeamSubscriptionDraftTrialResult> {
    this.requireAccepting()
    const actor = this.humanCall(request.workspaceId)
    const ledger = this.requireLedger()
    ledger.assertSubscriptionAuthority(actor, request.projectRef, request.workspaceId)
    const prior = request.subscriptionRef === undefined ? undefined : ledger.subscription(request.subscriptionRef)
    if (request.subscriptionRef !== undefined) {
      if (prior === undefined || prior.projectRef !== request.projectRef) {
        throw new Error(`subscription '${request.subscriptionRef}' does not belong to Project '${request.projectRef}'`)
      }
      if (prior.state === 'deleted') throw new Error(`subscription '${request.subscriptionRef}' is deleted (subscription_deleted)`)
      if (request.expectedRevision === undefined) {
        throw new Error(`a draft trial of '${prior.subscriptionRef}' needs the revision the form started from`)
      }
      if (request.expectedRevision !== prior.revision) {
        throw new Error(`subscription '${prior.subscriptionRef}' is at revision ${prior.revision}, not ${request.expectedRevision} (stale_revision)`)
      }
    } else if (request.expectedRevision !== undefined) {
      throw new Error('a draft trial without a subscription cannot name a revision')
    }
    const script = await this.snapshotSubscriptionScript({ scriptContent: request.scriptContent }, undefined)
    const triggers = this.subscriptionTriggersOf(request)
    // Arming is refused before the script runs when the Host has no address to
    // arm, so the form hears the same reason a save would give it — once.
    if (triggers.webhook === true) this.webhookOrigin()
    const credentials = Object.freeze([...(request.credentials ?? [])])
    const name = request.name.trim()
    const problem = subscriptionDefinitionProblem({ name, triggers, script, credentials })
    if (problem !== undefined) throw new Error(`this subscription cannot be saved: ${problem}`)
    const missing = await missingCredentials(this.credentialProvider(), credentials)
    if (missing.length > 0) throw new Error(this.missingCredentialMessage(missing))
    // An edit keeps the stored definition as the base, so the trial sees the
    // baseline and revision the save would keep; a create draft has neither.
    const draft = prior === undefined
      ? this.draftSubscription(actor, { projectRef: request.projectRef, name, triggers, script, credentials })
      : Object.freeze({ ...prior, name, triggers, script, credentials })
    const trial = await this.trialSubscriptionRun(draft, prior !== undefined)
    const outcome: AgentTeamSubscriptionTrialResult = trial.ok
      ? Object.freeze({ kind: 'tested', events: trial.events, stdoutTail: failureTail(trial.stdout), stderrTail: failureTail(trial.stderr) })
      : Object.freeze({ kind: 'trial-failed', failure: this.trialFailureOf(trial) })
    return Object.freeze({ ...outcome, scriptHash: script.sha256, revision: draft.revision })
  }

  async pauseSubscriptionForAgent(agent: Agent, request: AgentTeamSubscriptionStateRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.changeSubscriptionStateAs(this.memberCall(agent, request.workspaceId), request, 'paused')
  }

  @Remote('pauseSubscription')
  async pauseSubscription(request: AgentTeamSubscriptionStateRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.changeSubscriptionStateAs(this.humanCall(request.workspaceId), request, 'paused')
  }

  async resumeSubscriptionForAgent(agent: Agent, request: AgentTeamSubscriptionStateRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.resumeSubscriptionAs(this.scriptRunningMemberCall(agent, request.workspaceId), request)
  }

  @Remote('resumeSubscription')
  async resumeSubscription(request: AgentTeamSubscriptionStateRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.resumeSubscriptionAs(this.humanCall(request.workspaceId), request)
  }

  async resetSubscriptionWebhookForAgent(agent: Agent, request: AgentTeamSubscriptionStateRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.resetSubscriptionWebhookAs(this.memberCall(agent, request.workspaceId), request)
  }

  @Remote('resetSubscriptionWebhook')
  async resetSubscriptionWebhook(request: AgentTeamSubscriptionStateRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.resetSubscriptionWebhookAs(this.humanCall(request.workspaceId), request)
  }

  /**
   * Replace the address an outside service posts to. The revision does not
   * move: deliveries already accepted keep the version they arrived under, and
   * only the old address stops resolving.
   *
   * It takes the write lock the entry re-reads the token under, so a request carrying
   * the old address is queued before the reset or answered 404, never after it.
   */
  private async resetSubscriptionWebhookAs(actor: AgentTeamActor, request: AgentTeamSubscriptionStateRequest): Promise<AgentTeamSubscriptionWriteResult> {
    this.requireAccepting()
    const ledger = this.requireLedger()
    ledger.assertSubscriptionAuthority(actor, request.projectRef, request.workspaceId)
    // The retry of a reset answers from the ledger: the new address armed once
    // is not re-fetched, and the result says so instead of staying silent.
    const replayed = ledger.subscriptionWriteReplay({ ...request, actor })
    if (replayed !== undefined) return this.replayedSubscriptionWrite(replayed.value, replayed.addressArmed)
    const origin = this.webhookOrigin()
    const result = await this.serializeSubscriptionWrite(request.subscriptionRef,
      () => ledger.resetSubscriptionWebhook({ ...request, actor }))
    if (result.committed) this.emitCommitted(result.value.receipt)
    return Object.freeze({ kind: 'changed', subscription: result.value.subscription, activity: result.value.activity,
      ...this.armedAddress(origin, result.value.webhookToken) })
  }

  async deleteSubscriptionForAgent(agent: Agent, request: AgentTeamSubscriptionStateRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.changeSubscriptionStateAs(this.memberCall(agent, request.workspaceId), request, 'deleted')
  }

  @Remote('deleteSubscription')
  async deleteSubscription(request: AgentTeamSubscriptionStateRequest): Promise<AgentTeamSubscriptionWriteResult> {
    return this.changeSubscriptionStateAs(this.humanCall(request.workspaceId), request, 'deleted')
  }

  private async changeSubscriptionStateAs(actor: AgentTeamActor, request: AgentTeamSubscriptionStateRequest,
    state: 'paused' | 'deleted'): Promise<AgentTeamSubscriptionWriteResult> {
    this.requireAccepting()
    const ledger = this.requireLedger()
    ledger.assertSubscriptionAuthority(actor, request.projectRef, request.workspaceId)
    const result = state === 'paused'
      ? await ledger.pauseSubscription({ ...request, actor, reason: 'manual' })
      : await ledger.deleteSubscription({ ...request, actor })
    if (result.committed) this.emitCommitted(result.value.receipt)
    // Awaited: the caller that is told the subscription is deleted must not see
    // its records come back a moment later. A row that will not delete is logged
    // here and converged at the next boot.
    if (state === 'deleted') await this.forgetSubscriptionPrivateState(request.subscriptionRef)
    return Object.freeze({ kind: 'changed', subscription: result.value.subscription, activity: result.value.activity })
  }

  /** Resume is a trial run first: a subscription that cannot run must not come back to life. */
  private async resumeSubscriptionAs(actor: AgentTeamActor, request: AgentTeamSubscriptionStateRequest): Promise<AgentTeamSubscriptionWriteResult> {
    this.requireAccepting()
    const ledger = this.requireLedger()
    ledger.assertSubscriptionAuthority(actor, request.projectRef, request.workspaceId)
    const subscription = ledger.subscription(request.subscriptionRef)
    if (subscription === undefined || subscription.projectRef !== request.projectRef) {
      throw new Error(`subscription '${request.subscriptionRef}' does not belong to Project '${request.projectRef}'`)
    }
    if (subscription.state === 'deleted') throw new Error(`subscription '${request.subscriptionRef}' is deleted (subscription_deleted)`)
    // The retry of a resume answers from the ledger, so the script runs once.
    const replayed = ledger.subscriptionWriteReplay({ ...request, actor })
    if (replayed !== undefined) {
      await this.serializeSubscriptionWrite(request.subscriptionRef, () => this.repairWebhookCheckpointLocked(request.subscriptionRef))
      return this.replayedSubscriptionWrite(replayed.value, replayed.addressArmed)
    }
    const trial = await this.trialSubscriptionRun(subscription)
    if (!trial.ok) return Object.freeze({ kind: 'trial-failed', failure: this.trialFailureOf(trial) })
    return this.serializeSubscriptionWrite(request.subscriptionRef, async () => {
      // Capture the previous ledger resume before the first new-format resume
      // can commit; absence alone cannot distinguish a legacy checkpoint.
      if (this.checkpointFor(request.subscriptionRef).failureResumeSequence === undefined) {
        await this.updateCheckpointLocked(request.subscriptionRef, checkpoint => Object.freeze({ ...checkpoint,
          failureResumeSequence: ledger.subscriptionResumeSequence(request.subscriptionRef) }))
      }
      const result = await ledger.resumeSubscription({ ...request, actor })
      if (result.committed) this.emitCommitted(result.value.receipt)
      await this.repairWebhookCheckpointLocked(request.subscriptionRef)
      return Object.freeze({ kind: 'changed', subscription: result.value.subscription, activity: result.value.activity })
    })
  }

  async baselineSubscriptionForAgent(agent: Agent, request: AgentTeamBaselineSubscriptionRequest): Promise<AgentTeamSubscriptionBaselineResult> {
    return this.baselineSubscriptionAs(this.memberCall(agent, request.workspaceId), request)
  }

  @Remote('baselineSubscription')
  async baselineSubscription(request: AgentTeamBaselineSubscriptionRequest): Promise<AgentTeamSubscriptionBaselineResult> {
    return this.baselineSubscriptionAs(this.humanCall(request.workspaceId), request)
  }

  private async baselineSubscriptionAs(actor: AgentTeamActor, request: AgentTeamBaselineSubscriptionRequest): Promise<AgentTeamSubscriptionBaselineResult> {
    this.requireAccepting()
    const ledger = this.requireLedger()
    ledger.assertSubscriptionAuthority(actor, request.projectRef, request.workspaceId)
    const result = await ledger.baselineSubscription({ requestId: request.requestId, workspaceId: request.workspaceId,
      projectRef: request.projectRef, subscriptionRef: request.subscriptionRef, ids: request.ids, actor })
    if (result.committed) this.emitCommitted(result.value)
    const subscription = ledger.subscription(request.subscriptionRef)
    if (subscription === undefined) throw new Error(`subscription '${request.subscriptionRef}' is gone`)
    return Object.freeze({ kind: 'baselined', subscription, added: Object.freeze([...request.ids]) })
  }

  /**
   * Record that these Member reminders reached a turn, one operation per
   * reminder. The write is the Host's own, so a failure degrades to a retry
   * rather than a log line: the occurrence is still owed, and a coverage that
   * still names it would keep the same durable facts from ever being delivered
   * again.
   */
  private consumeMemberReminders(carried: { readonly memberId: AgentTeamMemberId; readonly reminders: readonly InboxMemberReminder[] }): void {
    if (!this.accepting || this.ledger === undefined || carried.reminders.length === 0) return
    void this.requireLedger().consumeMemberReminders(carried.memberId, carried.reminders).then(receipts => {
      this.memberReminderConsumeFailures.delete(carried.memberId)
      for (const receipt of receipts) this.emitCommitted(receipt)
    }).catch(error => {
      this.retryMemberReminderConsumption(carried, error)
    })
  }

  /**
   * A consumption write that failed leaves the occurrence unread, so the coverage
   * the notice earned for it falls with it — otherwise the next redelivery sees
   * the same durable facts as already answered and stays silent. The retry is
   * active: the live Session is rederived now instead of waiting for an unrelated
   * Team fact or a restart. It is bounded, because every retry spends one of the
   * Member's turns and a persistent outage must not spend them forever; standing
   * down still leaves the occurrence owed and the coverage dropped.
   */
  private retryMemberReminderConsumption(carried: { readonly memberId: AgentTeamMemberId; readonly reminders: readonly InboxMemberReminder[] }, error: unknown): void {
    const failures = (this.memberReminderConsumeFailures.get(carried.memberId) ?? 0) + 1
    this.memberReminderConsumeFailures.set(carried.memberId, failures)
    this.dropInboxCoverage(carried.memberId)
    const scope = this.memberScope(carried.memberId)
    const detail = failureDetail(error)
    if (failures > MAX_MEMBER_REMINDER_CONSUME_RETRIES) {
      this.ctx.logger.warn(`agent-team: could not record Member reminder consumption for ${scope} after ${failures} consecutive failure(s): ${detail}; the occurrence stays unread and is delivered by the next Team fact touching this Member`)
      return
    }
    this.ctx.logger.warn(`agent-team: could not record Member reminder consumption for ${scope} on attempt ${failures} of at most ${MAX_MEMBER_REMINDER_CONSUME_RETRIES}: ${detail}; the coverage is dropped and the notice is rederived`)
    // A Member without a live Session, or one mid-swap, is rederived by its own
    // activation; the dropped coverage is what keeps the occurrence owed until then.
    const handle = this.accepting ? this.handles.get(carried.memberId) : undefined
    if (handle === undefined) {
      this.ctx.logger.debug(`agent-team: Member reminder consumption retry for ${scope} has no live session to rederive: the occurrence stays unread until the next Team fact or activation`)
      return
    }
    this.notifyMember(handle.agent, { kind: 'consumption-retry' })
  }

  /**
   * Member reminders are time promises in the ledger, so the Host only decides
   * when to look: on any commit that could have changed them, on boot, and on a
   * timer armed to the next occurrence. Evaluation never waits for a turn.
   */
  private scheduleMemberReminderEvaluation(): void {
    if (!this.accepting || this.ledger === undefined) return
    this.memberReminderEvaluationRequested = true
    if (this.memberReminderEvaluationActive) return
    void this.evaluateMemberReminders()
  }

  private evaluateMemberReminders(): Promise<void> {
    this.memberReminderEvaluationActive = true
    this.reminderEvaluationTail = this.reminderEvaluationTail.then(async () => {
      try {
        if (this.ledger === undefined) return
        do {
          this.memberReminderEvaluationRequested = false
          const nowMs = Date.now()
          for (const candidate of this.requireLedger().planMemberReminders(nowMs)) {
            const receipt = await this.requireLedger().raiseMemberReminder(candidate)
            // A baseline that moved while the write waited raises nothing; the
            // rearmed timer brings the same occurrence back.
            if (receipt !== undefined) this.emitCommitted(receipt)
          }
          this.armMemberReminderTimer(nowMs)
        } while (this.memberReminderEvaluationRequested)
      } finally {
        this.memberReminderEvaluationActive = false
        this.memberReminderEvaluationRequested = false
      }
    }).catch(error => {
      this.ctx.logger.warn(`agent-team: Member reminder evaluation failed: ${failureDetail(error)}`)
    })
    return this.reminderEvaluationTail
  }

  private armMemberReminderTimer(nowMs: number): void {
    if (this.memberReminderTimer !== undefined) clearTimeout(this.memberReminderTimer)
    this.memberReminderTimer = undefined
    if (!this.accepting || this.ledger === undefined) return
    const at = this.requireLedger().nextMemberReminderWakeAt(nowMs)
    if (at === undefined) return
    // Long intervals must not overflow Node's timer limit into an immediate retry loop.
    const delay = Math.min(Math.max(0, at - Date.now()), MEMBER_REMINDER_TIMER_MAX_DELAY_MS)
    this.memberReminderTimer = setTimeout(() => {
      this.memberReminderTimer = undefined
      this.scheduleMemberReminderEvaluation()
    }, delay)
    this.memberReminderTimer.unref?.()
  }

  private requireLedger(): AgentTeamLedger {
    if (this.ledger === undefined || this.domain === undefined) throw new Error('agent-team service is not initialized')
    return this.ledger
  }

  private requireAccepting(): void {
    if (!this.accepting) throw new Error('agent-team service is shutting down')
  }

  private emitCommitted(receipt: AgentTeamOperationReceipt): void {
    // Nothing after the ledger append may turn a committed operation into a failed Remote call; effects that run third-party code go through `afterCommit`.
    this.afterCommit('commit listener dispatch', () => this.ctx.emit('agent-team/committed', { receipt }))
    const operation = this.ledger?.getOperation(receipt.operationId)
    if (operation === undefined) {
      this.afterCommit('change invalidation', () => this.emitChanged())
      return
    }
    const ledger = this.requireLedger()
    this.afterCommit('change invalidation', () => this.emitChanged(ledger.changeScopesOf(operation)))
    if (operation.kind !== 'team/reminder-raised') this.scheduleTaskReminderEvaluation()
    // Member lifecycle decides which reminders still time (suspended keeps
    // timing, archived and inactive cancel), and the reminder kinds move them.
    if (operation.kind.startsWith('team/member-')) this.scheduleMemberReminderEvaluation()
    if (operation.kind === 'team/member-workspace-joined' || operation.kind === 'team/member-workspace-left') {
      this.afterCommit('participation notice', () => {
        const agent = this.handles.get(operation.data.memberId)?.agent
        if (agent === undefined) return
        const path = this.workspaceMainDirectory(this.ctx.workspaceRegistry.get(operation.data.workspaceId))
        const text = `Team participation changed: you have ${operation.kind === 'team/member-workspace-joined' ? 'joined' : 'left'} Workspace ${operation.data.workspaceId}${path === undefined ? ' (path unavailable)' : ` (${JSON.stringify(path)})`}.\nCurrent Workspace ids: ${ledger.workspacesOf(operation.data.memberId).join(', ')}. This replaces earlier participation information. Your Session and cwd have not moved.`
        const notice = createUserMessage({ content: [{ type: 'text', text }],
          source: { kind: AGENT_TEAM_PLUGIN_ID, form: 'notice', summary: 'Team Workspace participation changed' } })
        // Delivered from durable facts; a failed wake cannot roll back the
        // committed participation — the next notice rederives it. A queued
        // user message keeps its precedence: the notice must not take the step
        // the Member's own input was waiting for.
        if (agent.inbox.nextTurn.some(message => message.source.kind === 'user')) agent.followup(notice)
        else agent.steer(notice)
      })
    }
    const affectedMembers = ledger.affectedMembersOf(operation)
    const deferNotifications = affectedMembers.length >= NOTIFICATION_QUEUE_THRESHOLD
    for (const memberId of affectedMembers) {
      const handle = this.handles.get(memberId)
      if (handle !== undefined) {
        this.afterCommit(`notification for '${this.memberLabel(memberId)}'`,
          () => this.notifyMember(handle.agent, { kind: 'commit', receipt, operationKind: operation.kind }), deferNotifications, memberId)
        continue
      }
      this.afterCommit(`transition repair for '${this.memberLabel(memberId)}'`, () => {
        void this.finishRecordedTransitionThenNotify(memberId, { kind: 'commit', receipt, operationKind: operation.kind })
      })
    }
  }

  private async finishRecordedTransitionThenNotify(memberId: AgentTeamMemberId, cause: NotificationCause): Promise<void> {
    if (!this.accepting || this.contextManagement.isTransitioning(memberId)) return
    let finished = false
    try {
      finished = await this.enqueueLifecycle(memberId, async () => {
        const member = this.requireLedger().getMember(memberId)
        if (member === undefined || member.state !== 'enabled' || this.handles.has(memberId)) return false
        // The swap that owns this Member is still running: its own activation
        // is the effect this would duplicate.
        if (this.contextManagement.isTransitioning(memberId)) return false
        if (this.requireLedger().lastTransitionForMember(memberId) === undefined) return false
        await this.finishMemberTransition(memberId)
        return true
      })
    } catch (error) {
      if (!this.accepting) return
      this.ctx.logger.warn(`agent-team: could not finish the recorded Session transition for ${this.memberScope(memberId)}: ${failureDetail(error)}`)
      return
    }
    if (!finished) return
    const live = this.handles.get(memberId)
    if (live === undefined) {
      this.ctx.logger.warn(`agent-team: ${this.memberScope(memberId)} is still without a live session after finishing its recorded Session transition: ${this.memberFailures.get(memberId)?.activation?.detail ?? 'activation did not report a reason'}; it stays unavailable until Member recovery or the next startup retries the activation`)
      return
    }
    this.notifyMember(live.agent, cause)
  }

  /**
   * Run one effect that follows the ledger append. The operation is durable by now, so a delivery or listener failure degrades to a log line;
   * a failed Inbox wake drops coverage so the next commit retries the same durable facts without a second operation.
   * Synchronous invariant divergence is re-raised on the caller's frame; deferred notification effects report it at error level because the commit has already returned.
   */
  private afterCommit(label: string, effect: () => void, deferNotification = false, notificationMemberId?: AgentTeamMemberId): void {
    const pendingNotification = notificationMemberId === undefined ? undefined : this.notificationEffectTails.get(notificationMemberId)
    if (notificationMemberId !== undefined && (deferNotification || pendingNotification !== undefined)) {
      const previous = pendingNotification ?? Promise.resolve()
      const queued = previous.then(() => new Promise<void>(resolve => {
        setImmediate(() => {
          try {
            // Durable facts are rederived during the next activation if shutdown wins the race.
            if (this.accepting) effect()
          } catch (error) {
            // A deferred effect has no caller frame to re-raise on, so an
            // invariant divergence is reported at the level the synchronous
            // path reserves for it instead of folding into the retry warn.
            if (error instanceof AgentTeamInvariantError) this.ctx.logger.error(`agent-team: post-commit ${label} violated an invariant: ${error.message}`)
            else this.ctx.logger.warn(`agent-team: post-commit ${label} failed: ${failureMessage(error)}`)
          } finally {
            resolve()
          }
        })
      }))
      this.notificationEffectTails.set(notificationMemberId, queued)
      void queued.then(() => {
        if (this.notificationEffectTails.get(notificationMemberId) !== queued) return
        this.notificationEffectTails.delete(notificationMemberId)
      })
      return
    }
    try {
      effect()
    } catch (error) {
      if (error instanceof AgentTeamInvariantError) throw error
      // Cordis aggregates listener failures even when only one listener rejected.
      if (error instanceof AggregateError) {
        const violation = error.errors.find(cause => cause instanceof AgentTeamInvariantError)
        if (violation !== undefined) throw violation
      }
      this.ctx.logger.warn(`agent-team: post-commit ${label} failed: ${failureMessage(error)}`)
    }
  }


  /**
   * Presence-only invalidation: Agent running/idle/activation/failure changes
   * alter no durable projection, so only members/presence subscribers wake —
   * the workspace catalog and the scope-less Inbox subscriptions stay parked.
   */
  private emitPresenceChanged(workspaceId: WorkspaceId): void {
    this.emitChanged([{ kind: 'presence', workspaceId }])
  }

  /** Presence invalidation in every Workspace the Member participates in — each panel listing it must refresh. */
  private emitMemberPresenceChanged(member: AgentTeamAgentMember): void {
    for (const workspaceId of this.requireLedger().workspacesOf(member.memberId)) this.emitPresenceChanged(workspaceId)
  }

  /**
   * The correlation group every Member-scoped diagnostic line carries: ledger Member id and owning Session, with the renameable handle as context.
   * The Session resolves from the live generation first, then the ledger binding.
   */
  private memberScope(memberId: AgentTeamMemberId, sessionId?: SessionId): string {
    const handle = this.ledger?.getMember(memberId)?.handle
    const session = sessionId ?? this.handles.get(memberId)?.agent.session.id ?? this.ledger?.getMember(memberId)?.sessionId
    return `member '${handle ?? memberId}' memberId '${memberId}'${session === undefined ? '' : ` session '${session}'`}`
  }

  private notificationCauseText(cause: NotificationCause): string {
    if (cause.kind === 'commit') {
      return `requestId '${cause.receipt.requestId}' operationId '${cause.receipt.operationId}' operation '${cause.operationKind}' sequence ${cause.receipt.sequence}`
    }
    if (cause.kind === 'transition') {
      return `session transition requestId '${cause.requestId}' previousSession '${cause.previousSessionId}'`
    }
    if (cause.kind === 'activation') {
      return cause.previousSessionId === undefined
        ? 'Member activation'
        : `Member activation previousSession '${cause.previousSessionId}'`
    }
    if (cause.kind === 'consumption-retry') return 'Member reminder consumption write failed'
    return 'running transition'
  }

  /**
   * The previous coverage decides if another attempt is owed. A recovery notice
   * supplies its own omitted Threads because its coverage belongs to that snapshot.
   */
  private inboxDeliveryPlan(input: {
    readonly notifications: ReturnType<AgentTeamLedger['notificationFacts']>
    readonly main: ReturnType<AgentTeamLedger['mainNotificationFacts']>
    readonly memberReminders?: readonly AgentTeamUnreadMemberReminder[] | undefined
    readonly deliveredReminders?: readonly InboxMemberReminder[] | undefined
    readonly undelivered?: readonly AgentTeamThreadRef[] | undefined
    readonly previous?: InboxNoticeDelivery | undefined
  }): InboxDeliveryPlan {
    return planInboxDelivery({
      threads: input.notifications,
      main: input.main.map(({ project, entries }) => ({ projectRef: project.projectRef, entries })),
      reminders: (input.memberReminders ?? []).map(entry => ({ reminderRef: entry.reminder.reminderRef, sequence: entry.sequence })),
      deliveredReminders: input.deliveredReminders,
      covered: input.previous?.covered, undelivered: input.undelivered ?? input.previous?.undelivered })
  }

  private notificationIdentity(notifications: ReturnType<AgentTeamLedger['notificationFacts']>,
    main: ReturnType<AgentTeamLedger['mainNotificationFacts']> = [], memberReminders: readonly AgentTeamUnreadMemberReminder[] = []): string {
    let newest = 0
    for (const { item } of notifications) newest = Math.max(newest, item.newestSequence)
    for (const { entries } of main) newest = Math.max(newest, entries.at(-1)?.sequence ?? 0)
    for (const entry of memberReminders) newest = Math.max(newest, entry.sequence)
    return `${notifications.length} unread Thread(s)${main.length === 0 ? '' : `, ${main.length} Project Main stream(s)`}`
      + `${memberReminders.length === 0 ? '' : `, ${memberReminders.length} due Member reminder(s)`}, newest unread fact sequence ${newest}`
  }

  /**
   * Wake from durable unread state with bounded facts. One correlated line states what the wake did: its cause, the attempt it spent,
   * and whether the notice was queued, already carried by a recovery instruction, skipped, or failed. A queued notice is delivery intent, not evidence the model read it.
   * A delivery failure is contained here: the operation is already durable. A synchronous invariant divergence leaves on the caller's frame; a deferred one is logged by afterCommit.
   */
  private notifyMember(agent: Agent, cause: NotificationCause, sequenced = false): void {
    const member = this.memberForAgent(agent)
    if (member === undefined) {
      this.ctx.logger.debug(`agent-team: Team Inbox notice not attempted for session '${agent.id}' cause ${this.notificationCauseText(cause)}: the Agent is not a Team Member`)
      return
    }
    if (member.state !== 'enabled') {
      this.ctx.logger.debug(`agent-team: Team Inbox notice not attempted for ${this.memberScope(member.memberId, agent.id)} cause ${this.notificationCauseText(cause)}: the Member is ${member.state}`)
      return
    }
    const events = agent.status === 'idle' ? logEventsOf(agent) : undefined
    // A certain swap (the oversize ceiling needs no measurement) must run the
    // wake gate exactly like a generation that still needs pricing: both are
    // decided before anything is delivered into the Session they retire.
    const cheapAction = this.wakePlan(events).action
    const atWake = agent.status === 'idle' && (this.contextManagement.isTransitioning(member.memberId)
      || cheapAction === 'measure-context' || cheapAction === 'recycle')
    if (atWake) {
      void this.notifyMemberAtWake(member.memberId, agent, cause, sequenced)
      return
    }
    // A swap already in flight delivers nothing into the Session it retires:
    // the successor's rederived Inbox carries these same durable facts.
    if (this.contextManagement.isTransitioning(member.memberId)) return
    this.deliverInboxNotice(agent, member, cause, sequenced)
  }

  private async notifyMemberAtWake(memberId: AgentTeamMemberId, agent: Agent, cause: NotificationCause, sequenced: boolean): Promise<void> {
    this.scheduleTaskReminderEvaluation()
    this.scheduleMemberReminderEvaluation()
    let gate: Error | undefined
    try {
      gate = await this.wakeGateFor(agent)
    } catch (error) {
      gate = new Error(failureDetail(error))
    }
    const live = this.handles.get(memberId)?.agent
    const member = live === undefined ? undefined : this.memberForAgent(live)
    // Absent or a different live Agent means this wake swapped the generation:
    // the swap rederives the Inbox for its successor, so delivering here would
    // duplicate the very facts that rederivation already carries.
    if (live === undefined || member === undefined || live !== agent) return
    if (gate !== undefined) {
      this.ctx.logger.warn(`agent-team: Team Inbox notice not delivered for ${this.memberScope(memberId, agent.id)} cause ${this.notificationCauseText(cause)}: ${gate.message}; the durable unread facts stay unread and rederive on the next commit`)
      return
    }
    this.deliverInboxNotice(live, member, cause, sequenced)
  }

  /** Sequencing contract: docs/architecture/host-authority.md#inbox-delivery-order. */
  private deliverInboxNotice(agent: Agent, member: AgentTeamAgentMember, cause: NotificationCause, sequenced = false): void {
    const material = this.requireLedger().notificationSnapshot(member.memberId)
    const notifications = material.threads
    const mainNotifications = material.main
    const memberReminders = material.memberReminders
    const scope = this.memberScope(member.memberId, agent.id)
    const causeText = this.notificationCauseText(cause)
    if (notifications.length === 0 && mainNotifications.length === 0 && memberReminders.length === 0) {
      this.dropInboxCoverage(member.memberId)
      this.ctx.logger.debug(`agent-team: Team Inbox notice not attempted for ${scope} cause ${causeText}: the Member has no unread Team facts`)
      return
    }
    // Any ordinary next-turn input already queued (a rollover's or recovery's
    // carried messages) forces sequencing regardless of the caller: a steer
    // would claim the nearest step boundary and leapfrog the carried turn.
    if (!sequenced) {
      sequenced = agent.inbox.nextTurn.some(message => message.source.kind === 'user')
    }
    const previous = this.inboxNoticeDeliveries.get(member.memberId)
    const plan = this.inboxDeliveryPlan({ notifications, main: mainNotifications, memberReminders, previous })
    const facts = this.notificationIdentity(notifications, mainNotifications, memberReminders)
    // An unchanged rederivation spends no attempt: the delivery already made
    // for these facts stands, which is what keeps a repeated commit's logging
    // bounded.
    if (plan.trigger === undefined) {
      this.ctx.logger.debug(`agent-team: Team Inbox notice not attempted for ${scope} cause ${causeText}: ${plan.signature === ''
        ? 'the Member has no unread Team facts'
        : `the same unread facts (${facts}) already have a delivery attempt`}`)
      return
    }
    this.queueInboxNotice(agent, member, material, plan, previous, facts, scope, causeText, sequenced)
  }

  private queueInboxNotice(agent: Agent, member: AgentTeamAgentMember,
    material: ReturnType<AgentTeamLedger['notificationSnapshot']>, plan: InboxDeliveryPlan,
    previous: InboxNoticeDelivery | undefined, facts: string, scope: string, causeText: string, sequenced: boolean,
  ): void {
    const notifications = material.threads
    const mainNotifications = material.main
    const memberReminders = material.memberReminders
    const pending = [...agent.inbox.nextStep, ...agent.inbox.nextTurn]
    // A recovery instruction owns the durable snapshot it rendered. Leave it in
    // place while later facts stay uncovered for the next rederivation.
    if (pending.some(message => this.isRecoveryNotice(message))) {
      this.ctx.logger.info(`agent-team: Team Inbox notice not queued for ${scope} cause ${causeText} (current unread: ${facts}): the queued recovery instruction is left in place, and newly arriving facts remain owed for the next rederivation`)
      return
    }
    const existingInboxHint = pending.find(message => this.isInboxNotice(message))
    if (existingInboxHint !== undefined) this.removeExpectedTeamWake(agent, existingInboxHint)
    const notice = this.notificationText(agent, notifications, member.memberId, mainNotifications, plan, '', memberReminders, material.workers)
    const hint = createUserMessage({
      content: [{ type: 'text', text: notice.text }],
      source: { kind: AGENT_TEAM_PLUGIN_ID, form: 'notice', summary: TEAM_INBOX_NOTICE_SUMMARY, teamFacts: teamMessageSurface(notice.text, notice.messages, notice.activities) },
    })
    this.trackTeamWake(agent, hint)
    // A Member reminder is consumed when its notice reaches a turn, so the queued
    // message carries the occurrences it rendered for the claim that reads them.
    if (notice.deliveredReminders.length > 0) {
      this.memberReminderWakes.set(hint.id, { memberId: member.memberId, reminders: notice.deliveredReminders })
    }
    // Coverage is what the notice rendered, not what the plan offered: an
    // occurrence the detail cap or the character budget dropped never reached
    // the Member, so it is not answered and stays unread.
    const earned = notice.deliveredReminders.length === memberReminders.length ? plan
      : this.inboxDeliveryPlan({ notifications, main: mainNotifications, memberReminders, deliveredReminders: notice.deliveredReminders, previous })
    const attempt = this.beginInboxDelivery(member.memberId, earned, notice.undelivered)
    try {
      // Steer normally claims the nearest step boundary — which would
      // preempt carried input that a swap or crash recovery queued as
      // ordinary next-turn messages. The sequenced mode enqueues the
      // rederived Inbox as its own follow-up turn instead, so the delivery
      // order stays carried input → rederived Inbox.
      if (sequenced) agent.followup(hint)
      else agent.steer(hint)
    } catch (error) {
      this.dropInboxCoverage(member.memberId)
      if (error instanceof AgentTeamInvariantError) throw error
      this.ctx.logger.warn(`agent-team: Team Inbox notice delivery failed for ${scope} cause ${causeText} attempt ${attempt} (${facts}): ${failureDetail(error)}; the operation is committed and stands, and the failed delivery stands as an attempt so the next fact touching this Member rederives and retries it`)
      return
    }
    this.ctx.logger.info(`agent-team: Team Inbox notice queued for ${scope} cause ${causeText} attempt ${attempt} delivery ${plan.trigger} lane '${sequenced ? 'follow-up turn' : 'next step'}' (${facts}): queued for the Member's next step, not yet read by the model`)
  }

  /**
   * One line per automatic-recovery state change (classified family, counted occurrence, armed wait, fired wakeup, stand-down, end of tracking),
   * so no stop is silent and the automatic path is explainable without debug output.
   */
  private reportRecovery(fact: RecoveryFact): void {
    const scope = this.memberScope(fact.memberId)
    if (fact.kind === 'scheduled') {
      this.ctx.logger.info(`agent-team: automatic recovery scheduled for ${scope} errorKind '${fact.errorKind}' occurrence ${fact.consecutiveFailures}/${fact.maxConsecutiveErrors} wait ${fact.delayMs}ms`)
      return
    }
    if (fact.kind === 'woke') {
      this.ctx.logger.debug(`agent-team: automatic recovery wait elapsed for ${scope} after ${fact.consecutiveFailures} consecutive recoverable error(s): attempting the automatic continuation`)
      return
    }
    if (fact.kind === 'stood-down') {
      this.ctx.logger.warn(`agent-team: automatic recovery stood down for ${scope} after ${fact.consecutiveFailures}/${fact.maxConsecutiveErrors} consecutive '${fact.errorKind}' errors: leaving the Member in error for the operator, with no further automatic wakeup until a clean turn or a manual recovery`)
      return
    }
    this.ctx.logger.info(`agent-team: automatic recovery cleared for ${scope} reason '${fact.reason}' after ${fact.consecutiveFailures} consecutive recoverable error(s) with ${fact.pendingWakes} pending wakeup(s)${fact.stoodDown ? ', stood down' : ''}${fact.detail === undefined ? '' : `: ${fact.detail}`}`)
  }

  private isInboxNotice(message: UserMessage): boolean {
    const source = message.source
    return isAgentTeamSource(source)
      && source.form === 'notice' && source.summary === TEAM_INBOX_NOTICE_SUMMARY
  }

  /** Every Team-authored notice, including the acceptance reminder: a queued one is Host context, not the Member's own unfinished input, so it must not pin the current generation. */
  private isTeamWake(message: UserMessage): boolean {
    return this.isInboxNotice(message) || this.isRecoveryNotice(message) || isAcceptanceNotice(message)
  }

  private trackTeamWake(agent: Agent, message: UserMessage): void {
    const member = this.memberForAgent(agent)
    if (member === undefined) return
    this.pendingTeamWakes.set(message.id, { memberId: member.memberId, sessionId: agent.id })
  }

  private removeExpectedTeamWake(agent: Agent, message: UserMessage): void {
    this.expectedInboxDiscards.add(message.id)
    this.pendingTeamWakes.delete(message.id)
    // The occurrences this message carried were never read, so nothing may
    // consume them: its successor rederives them from the durable unread.
    this.memberReminderWakes.delete(message.id)
    if (!agent.inbox.remove(message.id)) {
      this.expectedInboxDiscards.delete(message.id)
    }
  }

  private expectPendingTeamWakes(agent: Agent): void {
    for (const pending of [...agent.inbox.nextStep, ...agent.inbox.nextTurn]) {
      if (this.isTeamWake(pending)) this.removeExpectedTeamWake(agent, pending)
    }
  }

  /**
   * Dispose a Member handle after pre-declaring its queued Team wakes: tearing
   * a Session down discards whatever it had queued, which must not be read as a
   * pre-turn cancellation of work the Member never refused.
   */
  private disposeWithWakeGuard(handle: AgentHandle): Promise<void> {
    this.expectPendingTeamWakes(handle.agent)
    return handle.dispose()
  }

  /**
   * The route's summaries stay paused and the provider kept refusing the oversized request, so no compaction path on this
   * generation can run: the Member reads as error with the last upstream failure and the actions that actually help —
   * a route change, Member recovery, or a generation swap. `/compact` is deliberately absent: it re-runs the summary the
   * provider already refused. One escalation per uninterrupted run of overflows; a response that lands clears it.
   */
  private escalateUnreachableCompaction(memberId: AgentTeamMemberId, failure: LlmFailure): void {
    const member = this.requireLedger().getMember(memberId)
    if (member === undefined) return
    const failures = this.memberFailures.get(memberId) ?? {}
    failures.compaction = Object.freeze({
      class: 'runtime' as const,
      detail: 'Context overflowed repeatedly while summarization was paused for this route, so no compaction can run: change the model route, run Member recovery, or wait for an idle generation swap.',
      source: `provider failure: ${failure.message}`,
      occurredAt: new Date().toISOString(),
    })
    this.memberFailures.set(memberId, failures)
    this.ctx.logger.warn(`agent-team: ${this.memberScope(memberId)} has no reachable compaction after consecutive context-window refusals on a paused route: ${failure.message}; recovery is a route change, Member recovery, or an idle generation swap`)
    this.emitMemberPresenceChanged(member)
  }

  /**
   * Surface a preflight or post-compaction budget block through the Member's
   * existing `compaction` diagnostic slot so both Host status and Manager
   * `team_overview` distinguish confirmed causes from estimates and list
   * narrowable sources plus manual recovery options.
   */
  private reportMemberBudgetDiagnostic(memberId: AgentTeamMemberId, diagnostic: MemberBudgetDiagnostic): void {
    const member = this.requireLedger().getMember(memberId)
    if (member === undefined) return
    const failures = this.memberFailures.get(memberId) ?? {}
    failures.compaction = Object.freeze({
      class: 'runtime' as const,
      detail: diagnostic.detail,
      source: diagnostic.source,
      occurredAt: new Date().toISOString(),
    })
    this.memberFailures.set(memberId, failures)
    this.ctx.logger.warn(`agent-team: ${this.memberScope(memberId)} ${diagnostic.source}: ${diagnostic.detail}`)
    this.emitMemberPresenceChanged(member)
  }

  /** Retire the unreachable-compaction or budget-blocked diagnostic: a response landed, the route moved, or a fresh generation replaced the paused one. */
  private clearUnreachableCompaction(memberId: AgentTeamMemberId): boolean {
    if (!this.clearMemberFailure(memberId, 'compaction')) return false
    const member = this.requireLedger().getMember(memberId)
    if (member !== undefined) this.emitMemberPresenceChanged(member)
    return true
  }

  private setPreTurnCancellation(memberId: AgentTeamMemberId, sessionId: SessionId): void {
    const failures = this.memberFailures.get(memberId) ?? {}
    failures.preTurnCancellation = Object.freeze({
      class: 'runtime' as const,
      detail: 'Team wake was canceled before the Member started a turn; the Harness did not report a cancellation reason.',
      sessionId,
      source: 'agent/inbox/discarded',
      occurredAt: new Date().toISOString(),
    })
    this.memberFailures.set(memberId, failures)
  }

  private isRecoveryNotice(message: UserMessage): boolean {
    const source = message.source
    return isAgentTeamSource(source)
      && source.form === 'notice' && source.summary === TEAM_RECOVERY_NOTICE_SUMMARY
  }

  private notificationText(agent: Agent, notifications: ReturnType<AgentTeamLedger['notificationFacts']>, readerId?: AgentTeamMemberId, main: ReturnType<AgentTeamLedger['mainNotificationFacts']> = [], deliveryPlan?: InboxDeliveryPlan, prefix = '', memberReminders: readonly AgentTeamUnreadMemberReminder[] = [], workers: readonly AgentTeamWorkerAnswer[] = []): RenderedInboxNotice {
    const plan = deliveryPlan ?? (readerId === undefined ? undefined : this.inboxDeliveryPlan({ notifications, main }))
    return renderInboxNotice({ notifications, main, memberReminders, workers, readerId, deliveryPlan: plan, prefix,
      surface: visibleTeamSurface(agent), lookup: {
        printableSender: memberId => this.printableSender(memberId),
        isProjectOwner: (reader, projectRef) => this.requireLedger().projectOwnerIds(projectRef).includes(reader),
        isFollowingMain: (reader, projectRef) => this.requireLedger().isFollowingMain(reader, projectRef),
        repliesToLine: (message, workspaceId) => this.repliesToLine(message, workspaceId),
        claimOwner: claimRef => this.requireLedger().getClaim(claimRef)?.owner,
      } })
  }

  private async disposeMemberSession(memberId: AgentTeamMemberId, member: Pick<AgentTeamAgentMember, 'memberId' | 'sessionId'>): Promise<void> {
    this.clearMemberRecoveryState(member)
    const handle = this.handles.get(memberId)
    if (handle !== undefined) {
      // Disposal cancels the Member's turn and then waits for the Agent to
      // quiesce, session write path included: that is external execution, not
      // the Member's own turn, so it logs under its own stage.
      await this.waitLogged('wait-external', { label: this.memberLabel(memberId), sessionId: member.sessionId },
        'for the Agent to release its Session write path',
        () => this.disposeWithWakeGuard(handle))
      this.handles.delete(memberId)
    }
    this.memberRuntime.forgetMember(memberId)
    this.memberIdle.forget(memberId)
    this.clearMemberFailure(memberId, 'activation')
    this.clearMemberFailure(memberId, 'compaction')
    this.clearMemberFailure(memberId, 'preTurnCancellation')
  }

  private clearMemberRecoveryState(member: Pick<AgentTeamAgentMember, 'memberId' | 'sessionId'>): void {
    this.recovery.stopTracking(member.memberId, 'session-disposed')
    this.clearMemberFailure(member.memberId, 'runtime')
    this.clearMemberFailure(member.memberId, 'compaction')
    this.clearMemberFailure(member.memberId, 'preTurnCancellation')
    this.clearMemberNotificationState(member.memberId)
  }

  /** Forget a Member's notice delivery entirely: a new generation starts over. */
  private clearMemberNotificationState(memberId: AgentTeamMemberId): void {
    this.inboxNoticeDeliveries.delete(memberId)
  }

  /** Spend one delivery attempt and mark the facts it covers; the count rises first so a failed wake still reports the attempt it spent. */
  private beginInboxDelivery(memberId: AgentTeamMemberId, plan: InboxDeliveryPlan, undelivered: readonly AgentTeamThreadRef[]): number {
    const attempt = (this.inboxNoticeDeliveries.get(memberId)?.attempt ?? 0) + 1
    // `delivered` is what this notice actually answered, so an unchanged
    // rederivation of the same facts stands down; `signature` is only for the log.
    this.inboxNoticeDeliveries.set(memberId, { covered: plan.delivered, attempt, undelivered })
    return attempt
  }

  /**
   * Drop the fact coverage but keep the attempt count, so the next commit retries the same facts as the next attempt.
   */
  private dropInboxCoverage(memberId: AgentTeamMemberId): void {
    const delivery = this.inboxNoticeDeliveries.get(memberId)
    if (delivery !== undefined) {
      this.inboxNoticeDeliveries.set(memberId, { covered: '', attempt: delivery.attempt, undelivered: delivery.undelivered })
    }
  }

  /**
   * Wake waiters for one committed or lifecycle change. Undefined broadcasts to everyone; an empty scope list invalidates nobody;
   * otherwise global and matching scoped waiters wake. Presence-only scopes wake only matching presence waiters.
   * Each waiter receives the version of its own scope's domain; nothing here advances the projection version.
   */
  private emitChanged(scopes?: readonly AgentTeamChangeScope[]): void {
    const touchesProjection = scopes === undefined || scopes.some(scope => scope.kind !== 'presence')
    const touchesPresence = scopes !== undefined && scopes.some(scope => scope.kind === 'presence')
    if (!touchesProjection && !touchesPresence) return
    if (touchesPresence) this.presenceEpoch += 1
    for (const waiter of this.changeWaiters) {
      const waiterScope = waiter.scope
      if (scopes !== undefined && (waiterScope === undefined ? !touchesProjection : !scopes.some(scope => sameChangeScope(scope, waiterScope)))) continue
      waiter.wake(this.changeVersionOf(waiterScope))
    }
  }

  /**
   * The cursor domain of one scope: presence scopes count process-local edge wakes, every other scope compares against the ledger position of the newest shared-projection commit.
   * Keeping them separate stops a presence edge from invalidating a projection subscriber.
   */
  private changeVersionOf(scope: AgentTeamChangeScope | undefined): number {
    if (scope?.kind === 'presence') return this.presenceEpoch
    return this.ledger?.projectionSequence() ?? 0
  }

  private validateChangeScope(scope: AgentTeamChangeScope | undefined): AgentTeamChangeScope | undefined {
    if (scope === undefined) return undefined
    const ref = scope.kind === 'workspace' || scope.kind === 'presence' ? scope.workspaceId : scope.kind === 'project' ? scope.projectRef : scope.threadRef
    if (typeof ref !== 'string' || ref.length === 0) throw new Error(`change scope of kind '${scope.kind}' requires a non-empty ref`)
    return scope
  }

  /** Serialize one Member's lifecycle operations in submission order; a long wait inside one holds only this chain. */
  private enqueueLifecycle<T>(memberId: AgentTeamMemberId, operation: () => Promise<T>): Promise<T> {
    return this.chainLifecycle(this.memberLifecycleTails, this.enteredMemberChains, memberId, operation)
  }

  /** Serialize lifecycle operations against a Member id that does not exist until the commit answers: concurrent duplicates of one add request. */
  private enqueueAddition<T>(requestId: AgentTeamRequestId, operation: () => Promise<T>): Promise<T> {
    return this.chainLifecycle(this.additionLifecycleTails, this.enteredAdditionChains, requestId, operation)
  }

  private chainLifecycle<K extends string, T>(tails: Map<K, Promise<void>>, entered: AsyncLocalStorage<ReadonlySet<K>>, key: K, operation: () => Promise<T>): Promise<T> {
    this.requireAccepting()
    if (entered.getStore()?.has(key) === true) return operation()
    const previous = tails.get(key) ?? Promise.resolve()
    const result = previous.then(() => entered.run(new Set([...entered.getStore() ?? [], key]), operation))
    const tail = result.then(() => {}, () => {})
    tails.set(key, tail)
    // Prune settled chains so a removed Member leaves nothing behind; a newer
    // chain on the same key keeps its own entry.
    void tail.then(() => { if (tails.get(key) === tail) tails.delete(key) })
    return result
  }
}

/** Pick the deepest registered Workspace whose checkout contains `candidate`, handling trailing slashes, nested checkouts, and multi-directory environments. */
function deepestWorkspaceForPath(
  workspaces: readonly { readonly workspaceId: WorkspaceId; readonly paths: readonly string[] }[],
  candidate: string,
): WorkspaceId | undefined {
  const resolvedCandidate = resolve(candidate)
  let match: { readonly workspaceId: WorkspaceId; readonly depth: number } | undefined
  for (const workspace of workspaces) {
    for (const root of workspace.paths) {
      if (!isAbsolute(root)) continue
      const resolvedRoot = resolve(root)
      const rel = relative(resolvedRoot, resolvedCandidate)
      if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
        if (match === undefined || resolvedRoot.length > match.depth) {
          match = { workspaceId: workspace.workspaceId, depth: resolvedRoot.length }
        }
      }
    }
  }
  return match?.workspaceId
}

export function lastActivityTime(events: readonly SessionEvent[]): number | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const time = events[index]?.time
    if (typeof time === 'number' && Number.isFinite(time)) return time
  }
  return null
}

export function logEventsOf(agent: Agent): readonly SessionEvent[] | undefined {
  try {
    return agent.session.ownEvents()
  } catch {
    return undefined
  }
}
