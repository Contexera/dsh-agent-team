import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
import type { SessionId, SessionLogOffset } from '@deepseek-ai/dsh-session'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import type {
  AgentTeamActivity,
  AgentTeamActivityMarker,
  AgentTeamActivityRef,
  AgentTeamAddMemberRequest,
  AgentTeamMainActivity,
  AgentTeamMainMarker,
  AgentTeamMainMessage,
  AgentTeamMainMessagePostedOperation,
  AgentTeamMainMessageMarker,
  AgentTeamMainActivityMarker,
  AgentTeamMainStreamHistory,
  AgentTeamMainStreamHistoryRequest,
  AgentTeamMainStreamReadOperation,
  AgentTeamMainStreamReadRequest,
  AgentTeamMainStreamReadResult,
  AgentTeamMainStreamStanding,
  AgentTeamManagerDirectory,
  AgentTeamMemberImpact,
  AgentTeamMemberServiceSubscription,
  AgentTeamMainThreadCard,
  AgentTeamMainTimelineEntry,
  AgentTeamMainUnreadRequired,
  AgentTeamPostMainMessageCommittedResult,
  AgentTeamPostMainMessageRequest,
  AgentTeamPostMainMessageResult,
  AgentTeamStartThreadRequest,
  AgentTeamStartThreadResult,
  AgentTeamThreadStartedOperation,
  AgentTeamAttachmentId,
  AgentTeamAgentMember,
  AgentTeamActor,
  AgentTeamArchiveProjectRequest,
  AgentTeamArchiveProjectResult,
  AgentTeamArchiveMemberRequest,
  AgentTeamArchiveMemberResult,
  AgentTeamOwnedProject,
  AgentTeamProject,
  AgentTeamChangeScope,
  AgentTeamProjectArchivedOperation,
  AgentTeamProjectCreatedOperation,
  AgentTeamProjectMemberAddedOperation,
  AgentTeamProjectMemberRemovedOperation,
  AgentTeamProjectOwner,
  AgentTeamProjectRef,
  AgentTeamProjectUpdatedOperation,
  AgentTeamReleaseSnapshot,
  AgentTeamClaim,
  AgentTeamClaimActivity,
  AgentTeamClaimsReleasedActivity,
  AgentTeamClaimChangedOperation,
  AgentTeamClaimList,
  AgentTeamClaimRequest,
  AgentTeamClaimResult,
  AgentTeamClaimRef,
  AgentTeamCreateProjectRequest,
  AgentTeamCreateProjectResult,
  AgentTeamCreateSubscriptionRequestIntent,
  AgentTeamDirectMarker,
  AgentTeamDmRequest,
  AgentTeamDmResult,
  AgentTeamDmSentOperation,
  AgentTeamHostActor,
  AgentTeamHumanActor,
  AgentTeamInbox,
  AgentTeamInboxActor,
  AgentTeamInboxRequest,
  AgentTeamInboxDelta,
  AgentTeamInboxItem,
  AgentTeamMainInboxItem,
  AgentTeamTaskBoard,
  AgentTeamTaskBoardItem,
  AgentTeamTaskMainRef,
  AgentTeamTaskSource,
  AgentTeamTaskBoardRequest,
  AgentTeamTaskResponsibility,
  AgentTeamInitializedOperation,
  AgentTeamJoinProjectRequest,
  AgentTeamJoinProjectResult,
  AgentTeamMemberActor,
  AgentTeamMemberAddedOperation,
  AgentTeamMemberArchivedOperation,
  AgentTeamMemberCapabilities,
  AgentTeamMemberExtraToolGrantScope,
  AgentTeamMemberExtraToolGrantsStagedOperation,
  AgentTeamMemberId,
  AgentTeamMemberReminder,
  AgentTeamMemberReminderCancelledOperation,
  AgentTeamMemberReminderConsumedOperation,
  AgentTeamMemberReminderCreatedOperation,
  AgentTeamMemberReminderMarker,
  AgentTeamMemberReminderRaisedOperation,
  AgentTeamMemberReminderView,
  AgentTeamMemberReminderCreateRequest,
  AgentTeamMemberReminderCreateResult,
  AgentTeamMemberReminderCancelRequest,
  AgentTeamMemberReminderCancelResult,
  AgentTeamMemberReminderOccurrenceRef,
  AgentTeamUnreadMemberReminder,
  AgentTeamMemberRemovedOperation,
  AgentTeamMemberResumedOperation,
  AgentTeamMemberSessionRecycledOperation,
  AgentTeamRulesVersionAdoptedOperation,
  AgentTeamProjectOwnerAddedOperation,
  AgentTeamProjectOwnerResponsibilityUpdatedOperation,
  AgentTeamProjectOwnerRemovedOperation,
  AgentTeamMemberSuspendedOperation,
  AgentTeamMemberUpdatedOperation,
  AgentTeamMemberWorkspaceJoinedOperation,
  AgentTeamMemberWorkspaceLeftOperation,
  AgentTeamMessage,
  AgentTeamMessageRef,
  AgentTeamMessageSentOperation,
  AgentTeamOperation,
  AgentTeamOperationId,
  AgentTeamOperationReceipt,
  AgentTeamRemoveProjectMemberRequest,
  AgentTeamRemoveProjectMemberResult,
  AgentTeamJoinWorkspaceRequest,
  AgentTeamJoinWorkspaceResult,
  AgentTeamLeaveWorkspaceRequest,
  AgentTeamLeaveWorkspaceResult,
  AgentTeamRemoveMemberRequest,
  AgentTeamRemoveMemberResult,
  AgentTeamReplyRequest,
  AgentTeamReplyResult,
  AgentTeamRequestId,
  AgentTeamReminderMarker,
  AgentTeamReminderRaisedOperation,
  AgentTeamReminderRef,
  AgentTeamResolvedMessageRef,
  AgentTeamReadMessageRequest,
  AgentTeamReadMessageResult,
  AgentTeamResolvedTaskRef,
  AgentTeamResolvedThreadRef,
  AgentTeamMessageAttachment,
  AgentTeamSetMemberStateRequest,
  AgentTeamStaleRevision,
  AgentTeamStatus,
  AgentTeamStoredMessage,
  AgentTeamStoredThreadFact,
  AgentTeamTask,
  AgentTeamTaskActivity,
  AgentTeamTaskChangedOperation,
  AgentTeamTaskRequest,
  AgentTeamTaskResult,
  AgentTeamTransferTaskRequest,
  AgentTeamTransferTaskResult,
  AgentTeamTaskRef,
  AgentTeamThread,
  AgentTeamMainAttention,
  AgentTeamMainAttentionChangedOperation,
  AgentTeamMainAttentionKey,
  AgentTeamThreadAttention,
  AgentTeamThreadAttentionChangedOperation,
  AgentTeamThreadAttentionKey,
  AgentTeamAttentionSource,
  AgentTeamThreadAttentionRequest,
  AgentTeamThreadAttentionResult,
  AgentTeamMainAttentionResult,
  AgentTeamMainAttentionStatus,
  AgentTeamThreadAttentionStatus,
  AgentTeamThreadFact,
  AgentTeamThreadHistory,
  AgentTeamThreadTaskCard,
  AgentTeamThreadHistoryRequest,
  AgentTeamThreadReadFact,
  AgentTeamThreadReadData,
  AgentTeamThreadReadOperation,
  AgentTeamThreadReadReceipt,
  AgentTeamThreadReadRequest,
  AgentTeamThreadReadResult,
  AgentTeamThreadReadSnapshot,
  AgentTeamThreadObservations,
  AgentTeamThreadObservationsRequest,
  AgentTeamThreadRef,
  AgentTeamThreadPromotedOperation,
  AgentTeamTaskAccountableChangedOperation,
  AgentTeamPromoteThreadRequest,
  AgentTeamPromoteThreadResult,
  AgentTeamThreadRepliedOperation,
  AgentTeamUnreadRequired,
  AgentTeamUpdateProjectRequest,
  AgentTeamProjectOwnerRequest,
  AgentTeamProjectOwnerResult,
  AgentTeamProjectOwnerUpdateRequest,
  AgentTeamUpdateProjectResult,
  AgentTeamSubscription,
  AgentTeamSubscriptionAcceptResult,
  AgentTeamSubscriptionBaselineOperation,
  AgentTeamSubscriptionCreatedOperation,
  AgentTeamSubscriptionDeletedOperation,
  AgentTeamSubscriptionEventPublishedOperation,
  AgentTeamSubscriptionEventsAcceptedOperation,
  AgentTeamSubscriptionPausedOperation,
  AgentTeamSubscriptionResumedOperation,
  AgentTeamSubscriptionUpdatedOperation,
  AgentTeamSubscriptionWebhookResetOperation,
  AgentTeamSubscriptionEventRef,
  AgentTeamOwnerActivity,
  AgentTeamSubscriptionActivity,
  AgentTeamSubscriptionChangeResult,
  AgentTeamSubscriptionEventAccepted,
  AgentTeamSubscriptionEventPublished,
  AgentTeamSubscriptionPublishResult,
  AgentTeamSubscriptionRef,
  AgentTeamSubscriptionRequestIntent,
  AgentTeamSubscriptionScriptSource,
  AgentTeamDelegationTarget,
  AgentTeamUpdateMemberRequest,
  AgentTeamView,
  AgentTeamWorkerAnswer,
  AgentTeamWorkerSteerAdmission,
  AgentTeamWorkerSteerAdmissionWrite,
  AgentTeamWorkerSteerAdmittedOperation,
  AgentTeamWorkerSteerRecordedOperation,
  AgentTeamWorkerSteerRequestState,
  AgentTeamWorkerSteerStoredOutcome,
  AgentTeamWorkerExecution,
  AgentTeamWorkerRef,
  AgentTeamWorkerSettledActivity,
  AgentTeamWorkerSettledOperation,
  AgentTeamWorkerSettledRecorded,
  AgentTeamWorkerSettleWrite,
  AgentTeamWorkerStartedActivity,
  AgentTeamWorkerStartedOperation,
  AgentTeamWorkerStartedRecorded,
  AgentTeamWorkerStartRecord,
  AgentTeamWorkerStartWrite,
  AgentTeamWorkerState,
  AgentTeamWorkerStateView,
  AgentTeamWorkerSettlement,
  AgentTeamViewRequest,
} from './types.ts'
import { formatTeamTimestamp } from './time-format.ts'
import { resolveBodyMentions } from './mentions.ts'
import { recoveryFor } from './recovery-hints.ts'
import { planTaskReminders } from './task-reminders.ts'
import { characterLength, truncateToCharacters } from './text.ts'
import {
  isScriptHash,
  SUBSCRIPTION_EVENT_DETAIL_MAX_CHARACTERS,
  SUBSCRIPTION_EVENT_ID_MAX_CHARACTERS,
  SUBSCRIPTION_EVENT_TITLE_MAX_CHARACTERS,
  SUBSCRIPTION_MAX_PER_PROJECT,
  SUBSCRIPTION_PENDING_MAX,
  subscriptionDefinitionProblem,
  type SubscriptionCredential,
  type SubscriptionEvent,
  type SubscriptionScriptSnapshot,
  type SubscriptionTriggers,
} from './subscriptions.ts'
import { mintWebhookToken, sameWebhookTokenHash, webhookTokenHash, type SubscriptionWebhookArm } from './subscription-webhook.ts'
import { WORKER_REASON_MAX_CHARACTERS } from './worker-settings.ts'
import { MAX_ACTIVE_REMINDERS_PER_MEMBER, MAX_REMINDER_NOTE_CHARACTERS, nextOccurrenceAt, nextReminderWakeAt, parseReminderNote, parseReminderSchedule, planMemberReminders, reminderRefIsStorable, reminderScheduleIsSound, sameReminderIntent } from './member-reminders.ts'
import type { MemberReminderCandidate, MemberReminderPlanEntry } from './member-reminders.ts'
import type { AgentTeamBodyMentionCandidate } from './mentions.ts'

/** Stable Human Member identity shared by every replay of one dshHome Team. */
export const AGENT_TEAM_HUMAN_MEMBER_ID = 'member:human' as AgentTeamMemberId

/**
 * The handle the Human is addressed by in Message bodies. The body parser and
 * the Member directory both read this one constant, so a configurable display
 * name has a single place to land instead of a hard-coded literal per surface.
 */
export const AGENT_TEAM_HUMAN_HANDLE = 'human'

/** Idempotency identity of the one Host bootstrap operation. */
export const AGENT_TEAM_INITIALIZE_REQUEST_ID = 'agent-team:initialize:v1' as AgentTeamRequestId

const HUMAN_ACTOR: AgentTeamHumanActor = Object.freeze({
  kind: 'human',
  memberId: AGENT_TEAM_HUMAN_MEMBER_ID,
  handle: AGENT_TEAM_HUMAN_HANDLE,
})

/** Resolve the one Human authority owned by this Team. */
export function agentTeamHumanActor(): AgentTeamHumanActor {
  return HUMAN_ACTOR
}

const HOST_ACTOR: AgentTeamHostActor = Object.freeze({ kind: 'host', handle: 'agent-team' })

/** Finished Tasks the board keeps per Project. */
export const TASK_BOARD_FINISHED_PER_PROJECT = 5

/**
 * Highest validation-rules version this build implements; a ledger segment without a marker is version 1.
 * Version 3 widens Task responsibility without rewriting history: a transfer target may be any enabled Project
 * member, a Task's own accountable may verify it, and losing an owner grant returns responsibility only when
 * that grant was the Member's last Project participation. Version 4 lets a closed Task's Thread be followed:
 * closing ends every Attention row, so refusing the follow left a finished Task with no follower to hand it to.
 * Version 5 addresses published subscription events to the members a subscription names. Version 6 adds the two
 * delegated-Worker records: a build that implements them declares it, so an older build refuses such a ledger by name
 * instead of failing on an unknown operation kind mid-replay. Version 7 adds continuation links and the native turn /
 * input arrays settled with a Worker; version-6 Worker records stay valid without those fields.
 * Version 9 retires Project membership as an authority: read and write ask only whether the Member participates in
 * the Project's Workspace, responsibility targets any enabled Workspace Member, ordinary Main stream wakes reach
 * followers alone, and a responsibility's end retires only the follow that responsibility established. Every
 * membership-derived rule stays in force for the segments that ran under it. Version 10 lets a Task start or a
 * promotion name the accountable a transfer could reach: an Agent owner no longer starts as accountable and transfers
 * in a second write, and a promotion that names one records it instead of the promoter.
 * Version 11 permits immutable links to Main messages and published subscription events on Task creation.
 * Version 12 keeps the released Claims' status when the same departure returns responsibility to the Human.
 * Version 13 adds profile-scoped per-Member extra tool grant assignments and the Human batch staging record for
 * shared-to-per-member transitions.
 */
export const AGENT_TEAM_RULES_VERSION = 13

/**
 * The bounded, single-line reason a finished run gives its Thread. It is derived
 * from the provider's own safe diagnostic — the Harness declares that text free of
 * tool inputs, file contents, environment values and credentials, which is what
 * makes it publishable — never from the private record's other fields. A run that
 * ends without saying anything still owes the Thread a sentence, and the answer it
 * produced is never part of this: the reason is public, the answer is not.
 */
function workerRunReasonOf(settlement: AgentTeamWorkerSettlement): string | undefined {
  if (settlement.state === 'completed') return undefined
  const said = settlement.diagnostic?.replaceAll(/\s+/gu, ' ').trim() ?? ''
  const fallback = settlement.state === 'stopped'
    ? 'The run was stopped before it reported a result.'
    : 'The Worker ended with an unreported failure.'
  const text = said === '' ? fallback : said
  return characterLength(text) <= WORKER_REASON_MAX_CHARACTERS
    ? text : `${truncateToCharacters(text, WORKER_REASON_MAX_CHARACTERS - 1)}…`
}

/**
 * The bound on one owner responsibility. It is a single free-text sentence or
 * short paragraph about the result this Member answers for — not a job spec and
 * not a structured tree — so the bound keeps it readable in every surface that
 * renders it: the Member context, team_view, and the Web owner list.
 */
export const AGENT_TEAM_OWNER_RESPONSIBILITY_MAX_CHARACTERS = 2000

/**
 * The one owner-responsibility rule, applied before a write: trim, refuse what
 * is over the bound, and read an empty result as unspecified. Absence and the
 * empty string therefore mean the same thing on every surface, and a record
 * written before rules version 8 needs no rewriting to read as unspecified.
 */
function ownerResponsibilityOf(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  if (characterLength(trimmed) > AGENT_TEAM_OWNER_RESPONSIBILITY_MAX_CHARACTERS) {
    throw new Error(`a Project owner responsibility must be at most ${AGENT_TEAM_OWNER_RESPONSIBILITY_MAX_CHARACTERS} characters; this one is ${characterLength(trimmed)}`)
  }
  return trimmed === '' ? undefined : trimmed
}

/** Whether a responsibility already on a record is one this build could have written. */
function isStoredOwnerResponsibilityText(value: string): boolean {
  return value === value.trim() && value !== '' && characterLength(value) <= AGENT_TEAM_OWNER_RESPONSIBILITY_MAX_CHARACTERS
}

function freezeActor(actor: AgentTeamActor): AgentTeamActor {
  if (actor.kind === 'host') return Object.freeze({ kind: 'host', handle: actor.handle })
  if (actor.kind === 'human') return Object.freeze({ kind: 'human', memberId: actor.memberId, handle: actor.handle })
  return Object.freeze({ kind: 'member', memberId: actor.memberId, handle: actor.handle })
}

export function agentTeamHostActor(): AgentTeamHostActor {
  return HOST_ACTOR
}

/** Caller-owned payload of the idempotent Team initialization request. */
export interface AgentTeamInitializeRequest {
  readonly requestId: AgentTeamRequestId
  readonly actor: AgentTeamHumanActor
  readonly humanMemberId: AgentTeamMemberId
}

export interface AgentTeamAuthorizedCreateProjectRequest extends AgentTeamCreateProjectRequest {
  readonly actor: AgentTeamHumanActor
  /**
   * Internal callers may still seed initial memberships on a ledger running
   * rules below version 9; the field left the public request shape, and a
   * version-9 record always stores `[]`.
   */
  readonly memberIds?: readonly AgentTeamMemberId[]
}

export interface AgentTeamAuthorizedAddMemberRequest extends AgentTeamAddMemberRequest {
  readonly actor: AgentTeamHumanActor
  readonly member: AgentTeamAgentMember
  /** Compact canonical request digest for Manager creates carrying `extraTools` (rules version 13+). */
  readonly managerExtraToolsRequestDigest?: string | undefined
}

export interface AgentTeamAuthorizedSetMemberStateRequest extends AgentTeamSetMemberStateRequest {
  readonly actor: AgentTeamHumanActor
}

/** Host-authorized recycling of one cold Member generation onto a fresh Session. */
export interface AgentTeamAuthorizedRecycleMemberSessionRequest {
  readonly requestId: AgentTeamRequestId
  readonly workspaceId: WorkspaceId
  readonly memberId: AgentTeamMemberId
  readonly actor: AgentTeamHostActor
  readonly previousSessionId: SessionId
  readonly newSessionId: SessionId
  readonly inputFromSeq?: SessionLogOffset
}

export interface AgentTeamAuthorizedJoinProjectRequest extends AgentTeamJoinProjectRequest {
  readonly actor: AgentTeamHumanActor
}

export interface AgentTeamAuthorizedRemoveProjectMemberRequest extends AgentTeamRemoveProjectMemberRequest {
  readonly actor: AgentTeamHumanActor
}

export interface AgentTeamAuthorizedJoinWorkspaceRequest extends AgentTeamJoinWorkspaceRequest {
  readonly actor: AgentTeamHumanActor
}

export interface AgentTeamAuthorizedLeaveWorkspaceRequest extends AgentTeamLeaveWorkspaceRequest {
  readonly actor: AgentTeamHumanActor
}

export interface AgentTeamAuthorizedPostMainMessageRequest extends AgentTeamPostMainMessageRequest {
  readonly actor: AgentTeamHumanActor | AgentTeamMemberActor
  readonly resolvedAttachments?: readonly AgentTeamMessageAttachment[] | undefined
}

export interface AgentTeamAuthorizedStartThreadRequest extends AgentTeamStartThreadRequest {
  readonly actor: AgentTeamHumanActor | AgentTeamMemberActor
  readonly resolvedAttachments?: readonly AgentTeamMessageAttachment[] | undefined
}

export interface AgentTeamAuthorizedMainStreamReadRequest extends AgentTeamMainStreamReadRequest {
  readonly actor: AgentTeamHumanActor | AgentTeamMemberActor
}

export interface AgentTeamAuthorizedReplyRequest extends AgentTeamReplyRequest {
  readonly actor: AgentTeamHumanActor | AgentTeamMemberActor
  /** Metadata the Host resolved from the attachment cache before the append. */
  readonly resolvedAttachments?: readonly AgentTeamMessageAttachment[] | undefined
}

export interface AgentTeamAuthorizedClaimRequest extends AgentTeamClaimRequest {
  readonly actor: AgentTeamHumanActor | AgentTeamMemberActor
}

export interface AgentTeamAuthorizedTaskRequest extends AgentTeamTaskRequest {
  readonly actor: AgentTeamHumanActor | AgentTeamMemberActor
}

export interface AgentTeamAuthorizedTransferTaskRequest extends AgentTeamTransferTaskRequest {
  readonly actor: AgentTeamHumanActor | AgentTeamMemberActor
}

export interface AgentTeamAuthorizedPromoteThreadRequest extends AgentTeamPromoteThreadRequest {
  /** A Member actor is judged against the rules version: only Project owners may promote from version 2, and nobody but the Human before. */
  readonly actor: AgentTeamHumanActor | AgentTeamMemberActor
}

export interface AgentTeamAuthorizedThreadAttentionRequest extends AgentTeamThreadAttentionRequest {
  readonly actor: AgentTeamHumanActor | AgentTeamMemberActor
}

export interface AgentTeamAuthorizedThreadReadRequest extends AgentTeamThreadReadRequest {
  readonly actor: AgentTeamHumanActor | AgentTeamMemberActor
  /**
   * Host-internal confirmation bound: acknowledge only the default unread
   * batch's prefix through this Thread sequence. `0` acknowledges no fact and
   * consumes no marker or Task reminder. Absent means the default batch, and a
   * stored receipt without the field keeps that same meaning on replay.
   */
  readonly selectedThroughSequence?: number | undefined
}

export interface AgentTeamAuthorizedRemoveMemberRequest extends AgentTeamRemoveMemberRequest {
  readonly actor: AgentTeamHumanActor
}

export interface AgentTeamAuthorizedArchiveMemberRequest extends AgentTeamArchiveMemberRequest {
  readonly actor: AgentTeamHumanActor
}

export interface AgentTeamAuthorizedUpdateProjectRequest extends AgentTeamUpdateProjectRequest {
  readonly actor: AgentTeamHumanActor
}

export interface AgentTeamAuthorizedProjectOwnerRequest extends AgentTeamProjectOwnerRequest {
  readonly actor: AgentTeamHumanActor
}

export interface AgentTeamAuthorizedProjectOwnerUpdateRequest extends AgentTeamProjectOwnerUpdateRequest {
  readonly actor: AgentTeamHumanActor
}

export interface AgentTeamAuthorizedArchiveProjectRequest extends AgentTeamArchiveProjectRequest {
  readonly actor: AgentTeamHumanActor
}

export interface AgentTeamAuthorizedUpdateMemberRequest extends AgentTeamUpdateMemberRequest {
  readonly actor: AgentTeamHumanActor
  /** Profile scope for `extraToolGrantIds`; required whenever `extraToolGrantIds` is provided. */
  readonly extraToolGrantScope?: { readonly profileName: string; readonly configId: string } | undefined
  /** Compact canonical request digest for Manager updates carrying `extraTools` (rules version 13+). */
  readonly managerExtraToolsRequestDigest?: string | undefined
}

export interface AgentTeamAuthorizedStageMemberExtraToolGrantsRequest {
  readonly requestId: AgentTeamRequestId
  readonly actor: AgentTeamHumanActor
  readonly profileName: string
  readonly configId: string
  readonly grantId: string
  readonly memberIds: readonly AgentTeamMemberId[]
}

export interface AgentTeamStageMemberExtraToolGrantsResult {
  readonly receipt: AgentTeamOperationReceipt
  readonly memberIds: readonly AgentTeamMemberId[]
}

export interface AgentTeamAuthorizedDmRequest extends AgentTeamDmRequest {
  readonly actor: AgentTeamMemberActor
}

/** Construction hooks used to make durable operation creation deterministic in tests. */
/** One subscription definition as a caller supplies it; the ledger mints the ref, revision and instants. */
export interface AgentTeamCreateSubscriptionRequest {
  readonly requestId: AgentTeamRequestId
  readonly workspaceId: WorkspaceId
  readonly projectRef: AgentTeamProjectRef
  readonly name: string
  readonly triggers: SubscriptionTriggers
  readonly script: SubscriptionScriptSnapshot
  readonly credentials: readonly SubscriptionCredential[]
  /** Who its events are for; omitted means the Creating Member alone. */
  readonly notify?: readonly AgentTeamMemberId[] | undefined
  /** Ids the trial run printed that this subscription must never publish; empty means ignore that history. */
  readonly baselineIds: readonly string[]
}

export interface AgentTeamAuthorizedCreateSubscriptionRequest extends AgentTeamCreateSubscriptionRequest {
  readonly actor: AgentTeamActor
}

/** A full replacement of the four editable parts; the revision moves by one. */
export interface AgentTeamUpdateSubscriptionRequest {
  readonly requestId: AgentTeamRequestId
  readonly workspaceId: WorkspaceId
  readonly projectRef: AgentTeamProjectRef
  readonly subscriptionRef: AgentTeamSubscriptionRef
  readonly expectedRevision: number
  readonly name: string
  readonly triggers: SubscriptionTriggers
  readonly script: SubscriptionScriptSnapshot
  readonly credentials: readonly SubscriptionCredential[]
  /** Who its events are for; omitted keeps the stored set, and `[]` clears it to the timeline alone. */
  readonly notify?: readonly AgentTeamMemberId[] | undefined
}

export interface AgentTeamAuthorizedUpdateSubscriptionRequest extends AgentTeamUpdateSubscriptionRequest {
  readonly actor: AgentTeamActor
}

/** A state transition that does not move the revision. */
export interface AgentTeamSubscriptionStateRequest {
  readonly requestId: AgentTeamRequestId
  readonly workspaceId: WorkspaceId
  readonly projectRef: AgentTeamProjectRef
  readonly subscriptionRef: AgentTeamSubscriptionRef
  readonly expectedRevision: number
}

export interface AgentTeamAuthorizedSubscriptionStateRequest extends AgentTeamSubscriptionStateRequest {
  readonly actor: AgentTeamActor
}

/** An automatic pause records its own reason and never moves the revision. */
export interface AgentTeamAuthorizedPauseSubscriptionRequest extends AgentTeamSubscriptionStateRequest {
  readonly actor: AgentTeamActor
  readonly reason: 'manual' | 'failures'
}

/** Append-only re-baselining: the ids to ignore from now on, never a replacement of what is already recorded. */
export interface AgentTeamAuthorizedBaselineSubscriptionRequest {
  readonly requestId: AgentTeamRequestId
  readonly workspaceId: WorkspaceId
  readonly projectRef: AgentTeamProjectRef
  readonly subscriptionRef: AgentTeamSubscriptionRef
  readonly ids: readonly string[]
  readonly actor: AgentTeamActor
}

/** Every subscription write whose request id has to mean the same payload twice. */
type AgentTeamAuthorizedSubscriptionWrite =
  | AgentTeamAuthorizedCreateSubscriptionRequest
  | AgentTeamAuthorizedUpdateSubscriptionRequest
  | AgentTeamAuthorizedPauseSubscriptionRequest
  | AgentTeamAuthorizedSubscriptionStateRequest
  | AgentTeamAuthorizedBaselineSubscriptionRequest
  | AgentTeamAcceptSubscriptionEventsRequest
  | AgentTeamPublishSubscriptionEventRequest

/** A create or update retry before its script source and credentials have been resolved. */
type AgentTeamSubscriptionWriteReplayBase = {
  readonly requestId: AgentTeamRequestId
  readonly workspaceId: WorkspaceId
  readonly projectRef: AgentTeamProjectRef
  readonly actor: AgentTeamActor
  readonly name: string
  readonly credentials?: readonly SubscriptionCredential[] | undefined
  readonly intervalMinutes?: number | undefined
  readonly webhook?: boolean | undefined
  readonly script: AgentTeamSubscriptionScriptSource
  readonly notify?: readonly AgentTeamMemberId[] | undefined
}

export type AgentTeamSubscriptionWriteReplayRequest =
  | AgentTeamSubscriptionWriteReplayBase & { readonly kind: 'create'; readonly baseline?: 'current-output' | 'ignore-history' | undefined }
  | AgentTeamSubscriptionWriteReplayBase & { readonly kind: 'update'; readonly subscriptionRef: AgentTeamSubscriptionRef; readonly expectedRevision: number }

export interface AgentTeamSubscriptionWriteReplay {
  readonly value: AgentTeamSubscriptionChangeResult
  readonly addressArmed: boolean
}

/** One run's validated output, accepted under the version the run pinned. */
export interface AgentTeamAcceptSubscriptionEventsRequest {
  readonly requestId: AgentTeamRequestId
  readonly workspaceId: WorkspaceId
  readonly projectRef: AgentTeamProjectRef
  readonly subscriptionRef: AgentTeamSubscriptionRef
  readonly subscriptionRevision: number
  readonly scriptHash: string
  readonly events: readonly SubscriptionEvent[]
  readonly actor: AgentTeamActor
}

/** One accepted event published to the Main stream. */
export interface AgentTeamPublishSubscriptionEventRequest {
  readonly requestId: AgentTeamRequestId
  readonly workspaceId: WorkspaceId
  readonly projectRef: AgentTeamProjectRef
  readonly subscriptionRef: AgentTeamSubscriptionRef
  readonly acceptedSequence: number
  readonly eventId: string
  readonly actor: AgentTeamActor
}

export interface AgentTeamLedgerOptions {
  readonly operationId?: () => AgentTeamOperationId
  readonly occurredAt?: () => string
  readonly ref?: (kind: 'project' | 'message' | 'task' | 'thread' | 'claim' | 'activity' | 'subscription') => string
  /**
   * Whether one unread fact is already on the named Member's model-visible
   * surface, in full. The Host supplies it: it owns the live Agent sessions,
   * the ledger owns durable state and must never reach into a runtime.
   *
   * Returning false refuses the write. A true answer exempts this one write
   * only: nothing is persisted, no watermark advances, no marker is consumed.
   */
  readonly areFactsVisible?: ((memberId: AgentTeamMemberId, facts: readonly AgentTeamThreadReadFact[], threadRef: AgentTeamThreadRef) => boolean) | undefined
  readonly areMainEntriesVisible?: ((memberId: AgentTeamMemberId, entries: readonly AgentTeamMainTimelineEntry[], projectRef: AgentTeamProjectRef) => boolean) | undefined
  /** Highest rules version to adopt and accept; defaults to `AGENT_TEAM_RULES_VERSION`. */
  readonly rulesVersion?: number
  /**
   * Mints one webhook token when a write arms an address. The ledger consults
   * it instead of the platform's CSPRNG directly, so a test commits a known
   * address and hash rather than a value it could never predict.
   */
  readonly webhookToken?: () => string
}

/** Internal append result indicating whether this call committed a new record. */
export interface AgentTeamLedgerResult<T> {
  readonly value: T
  readonly committed: boolean
}

/**
 * Outcome of one Thread read. A read that committed always carries the receipt
 * of the operation it wrote; a read that committed nothing — an already-read
 * Thread — answers with the current picture instead, and only a retry of a
 * read that did commit still carries that original receipt.
 */
export type AgentTeamThreadReadOutcome =
  | { readonly value: AgentTeamThreadReadResult & { readonly receipt: AgentTeamOperationReceipt }; readonly committed: true }
  | { readonly value: AgentTeamThreadReadResult; readonly committed: false }

interface AgentTeamDurableMemberResult {
  readonly receipt: AgentTeamOperationReceipt
  readonly member: AgentTeamAgentMember
}

export type { AgentTeamDurableMemberResult }

/**
 * One readable native-record anchor in a continuation chain. A continuation that
 * failed before opening its own session has no anchor, so a later explicit
 * continuation inherits the nearest predecessor's anchor while still linking to
 * the failed tail as its direct predecessor.
 */
export interface WorkerResumeAnchor {
  readonly nativeSessionId: string
  readonly nativeStorage: string
  readonly nativeTurnId?: string | undefined
  readonly nativeTurnIds?: readonly string[] | undefined
  readonly nativeInputIds?: readonly string[] | undefined
}


interface ViewPageArguments {
  readonly limit: number
  readonly direction: 'before' | 'after'
  readonly cursor: number
}

interface ViewAccess {
  readonly projectRefFilter: AgentTeamProjectRef | undefined
  readonly threadRefFilter: AgentTeamThreadRef | undefined
  readonly directoryRequested: boolean
  readonly projects: AgentTeamProject[]
  readonly projectRefs: Set<AgentTeamProjectRef>
}

interface ViewSelection {
  readonly selected: AgentTeamThreadFact[]
  readonly hasMore: boolean
}

interface ViewCatalog {
  readonly catalogThreads: AgentTeamThread[]
  readonly catalogTasks: AgentTeamTask[]
  readonly taskNumbers: ReadonlyMap<AgentTeamTaskRef, number>
  readonly items: AgentTeamView['items']
}

/**
 * Everything one Thread read durably claims, plus the projection state the
 * picture derivation needs. `unread` and `attentionBefore` are derivation
 * inputs, not durable content: the receipt written to the ledger is the
 * watermark, the Inbox delta and the Thread they belong to.
 */
interface PreparedReadReceipt {
  readonly task?: AgentTeamTask | undefined
  readonly thread: AgentTeamThread
  /** Every fact unread for this reader, used to keep unread bodies out of the background window. */
  readonly unread: readonly AgentTeamThreadReadFact[]
  /** The default first 20 unread facts, or their prefix through a Host-selected bound: what this read answers with and acknowledges. */
  readonly batch: readonly AgentTeamThreadReadFact[]
  /** The Host-selected bound this receipt stores, when the caller gave one. Absent means the default batch. */
  readonly selectedThroughSequence?: number | undefined
  readonly reminders: readonly import('./types/requests-results.ts').AgentTeamInboxReminder[]
  readonly attentionBefore?: AgentTeamThreadAttention | undefined
  readonly readThroughSequence: number
  readonly attention?: AgentTeamThreadAttention | undefined
  readonly consumedDirectMarkers: readonly AgentTeamDirectMarker[]
  readonly inbox: AgentTeamInboxDelta
}

interface PreparedRead extends PreparedReadReceipt {
  readonly reader: AgentTeamMemberId
  readonly claims: readonly AgentTeamClaim[]
  readonly anchor: AgentTeamMessage
  readonly anchorMentions: readonly AgentTeamMemberId[]
  readonly facts: readonly AgentTeamThreadReadFact[]
  readonly remainingUnreadCount: number
  readonly earlierFactCount: number
}

/**
 * One Agent owner inside the projection: when the grant happened, and what the
 * Member answers for. The responsibility is absent on records written before
 * rules version 8 and whenever the Human left it unspecified.
 */
interface ProjectOwnerRecord {
  readonly since: number
  readonly responsibility?: string
}

interface Projection {
  readonly byRequest: Map<AgentTeamRequestId, AgentTeamOperation>
  readonly byOperation: Map<AgentTeamOperationId, AgentTeamOperation>
  readonly ordered: AgentTeamOperation[]
  /** Committing instant per ledger sequence, so a fact's instant is a lookup rather than an index into `ordered`. */
  readonly occurredAtBySequence: Map<number, string>
  readonly projects: Map<AgentTeamProjectRef, AgentTeamProject>
  readonly members: Map<AgentTeamMemberId, AgentTeamAgentMember>
  /** Member ↔ Workspace participation relation: the Workspace authorization set, seeded by member-added with the Member's default Workspace. */
  readonly participations: Map<AgentTeamMemberId, Set<WorkspaceId>>
  readonly memberships: Map<AgentTeamProjectRef, Set<AgentTeamMemberId>>
  readonly claims: Map<AgentTeamClaimRef, AgentTeamClaim>
  readonly tasks: Map<AgentTeamTaskRef, AgentTeamTask>
  readonly threads: Map<AgentTeamThreadRef, AgentTeamThread>
  readonly attention: Map<string, AgentTeamThreadAttention>
  readonly directMarkers: Map<string, AgentTeamDirectMarker>
  readonly activityMarkers: Map<string, AgentTeamActivityMarker>
  readonly reminderMarkers: Map<string, AgentTeamReminderMarker>
  /** Complete reminder episodes, including consumed markers, for durable deduplication. */
  readonly reminderEpisodes: Map<string, AgentTeamReminderRaisedOperation>
  /** Every Member reminder by ref, including finished and cancelled ones: the entity the operations revise. */
  readonly memberReminders: Map<AgentTeamReminderRef, AgentTeamMemberReminder>
  /** Latest occurrence per reminder: what fired, and whether it reached the Member's context. */
  readonly memberReminderOccurrences: Map<AgentTeamReminderRef, MemberReminderOccurrence>
  /** Unconsumed Member reminder occurrences — the private Inbox unread that wakes their Member. */
  readonly memberReminderMarkers: Map<string, AgentTeamMemberReminderMarker>
  /** Unconsumed Member reminder occurrences bucketed per Member, keyed by reminder ref. */
  readonly memberReminderMarkersByMember: Map<AgentTeamMemberId, Map<AgentTeamReminderRef, AgentTeamMemberReminderMarker[]>>
  /** Current Task status and the operation that entered it; ordinary replies do not move this baseline. */
  readonly taskStatusBaselines: Map<AgentTeamTaskRef, { readonly status: AgentTeamTask['status']; readonly sequence: number }>
  /** Derived read indexes; rebuilt by replay, never a second durable authority. */
  readonly orderedFacts: AgentTeamThreadFact[]
  /** Claims per Task, in the order `claims` first took them: the bucket that keeps a per-Task read from walking every Claim. */
  readonly claimsByTask: Map<AgentTeamTaskRef, AgentTeamClaim[]>
  readonly claimCreatedSequenceByRef: Map<AgentTeamClaimRef, number>
  readonly factsByThread: Map<AgentTeamThreadRef, AgentTeamThreadFact[]>
  /** Owning Project of each Thread, established by the anchor Message and immutable afterwards. */
  readonly projectRefByThread: Map<AgentTeamThreadRef, AgentTeamProjectRef>
  /** Structured mention refs per Message, derived from the originating send operations. */
  readonly mentionsByMessage: Map<AgentTeamMessageRef, readonly AgentTeamMemberId[]>
  readonly messageCountByThread: Map<AgentTeamThreadRef, number>
  /** Ref index over the Message facts, written by `appendMessageFact` alone. */
  readonly messagesByRef: Map<AgentTeamMessageRef, AgentTeamMessage>
  readonly attentionByThread: Map<AgentTeamThreadRef, Set<AgentTeamMemberId>>
  readonly sessionTransitions: Map<AgentTeamMemberId, { readonly previousSessionId: SessionId; readonly inputFromSeq?: SessionLogOffset }>
  /** Top-level anchor Message per Thread; the first topLevel Message wins. */
  readonly anchorByThread: Map<AgentTeamThreadRef, AgentTeamMessage>
  /** Display ordinal per Task, in per-Project creation order; workspace filtering happens at read time. */
  readonly taskNumberByTask: Map<AgentTeamTaskRef, number>
  readonly taskCountByProject: Map<AgentTeamProjectRef, number>
  /** Threads each Member follows — the reverse of attentionByThread, for per-reader Inbox candidates. */
  readonly attentionThreadsByMember: Map<AgentTeamMemberId, Set<AgentTeamThreadRef>>
  /** Threads each Member has written a Message in; participation is what the recent slice admits. */
  readonly threadsByWriter: Map<AgentTeamMemberId, Set<AgentTeamThreadRef>>
  /** Direct markers bucketed per recipient Member and Thread, kept sorted by sequence. */
  readonly directMarkersByMember: Map<AgentTeamMemberId, Map<AgentTeamThreadRef, AgentTeamDirectMarker[]>>
  /** Activity markers bucketed per recipient Member and Thread, kept sorted by sequence. */
  readonly activityMarkersByMember: Map<AgentTeamMemberId, Map<AgentTeamThreadRef, AgentTeamActivityMarker[]>>
  readonly reminderMarkersByMember: Map<AgentTeamMemberId, Map<AgentTeamThreadRef, AgentTeamReminderMarker[]>>
  /** Replay-order Attention observations per Thread, appended by committed Inbox deltas only. */
  readonly observationsByThread: Map<AgentTeamThreadRef, AgentTeamAttentionObservation[]>
  /** Rules version the next record is validated under: the newest marker replayed so far, else 1. */
  rulesVersion: number
  /** Agent owners per Project with the sequence that made each one an owner and what it answers for; the Human owns every Project and is never stored. */
  readonly owners: Map<AgentTeamProjectRef, Map<AgentTeamMemberId, ProjectOwnerRecord>>
  /** Members named by a mention anywhere in each Project; one input to rules-version-2 Project membership. */
  readonly mentionedByProject: Map<AgentTeamProjectRef, Set<AgentTeamMemberId>>
  /** Main stream entries per Project in ledger order: Messages, owner Activities, and one card source per Thread anchor. */
  readonly mainSourcesByProject: Map<AgentTeamProjectRef, MainSource[]>
  /** Main Messages and Activities by their ref, for marker validation and reply targets. */
  readonly mainSourceByRef: Map<string, MainSource>
  /** Immutable source links, indexed once on creation. Only the referenced Tasks supply state. */
  readonly tasksBySource: Map<string, AgentTeamTaskRef[]>
  readonly mainMarkers: Map<string, AgentTeamMainMarker>
  /** Main stream markers bucketed per recipient Member and Project, kept sorted by sequence. */
  readonly mainMarkersByMember: Map<AgentTeamMemberId, Map<AgentTeamProjectRef, AgentTeamMainMarker[]>>
  /** Current Main stream Attention per Member and Project; absence means the Main stream's ordinary updates never reach this Member. */
  readonly mainAttention: Map<string, AgentTeamMainAttention>
  /** The Human's own Main stream read watermark per Project. The Human's attention is derived, so its read state is the one piece that must be stored. */
  readonly humanMainWatermarks: Map<AgentTeamProjectRef, number>
  /** Subscriptions by ref, deleted ones included: the ref stays resolvable after the terminal state. */
  readonly subscriptions: Map<AgentTeamSubscriptionRef, AgentTeamSubscription>
  /** Subscription creation order per Project, which is the order a list renders in. */
  readonly subscriptionsByProject: Map<AgentTeamProjectRef, AgentTeamSubscriptionRef[]>
  /** Ids this subscription must never publish again: the append-only deduplication waterline. */
  readonly subscriptionBaselines: Map<AgentTeamSubscriptionRef, Set<string>>
  /** Accepted events per subscription in accept order, published ones included with their publication marked. */
  readonly subscriptionEvents: Map<AgentTeamSubscriptionRef, AgentTeamSubscriptionEventAccepted[]>
  /** The accept op each accepted event came from, keyed by `<accept sequence>|<event id>`. */
  readonly acceptedEventsBySequence: Map<string, { readonly subscriptionRef: AgentTeamSubscriptionRef; readonly event: AgentTeamSubscriptionEventAccepted }>
  /**
   * The script hash each revision of a subscription carried, so an accepted
   * run can be pinned to the definition it says it executed. A revision that is
   * not in here never existed.
   */
  readonly subscriptionScriptHistory: Map<AgentTeamSubscriptionRef, Map<number, string>>
  readonly subscriptionResumeSequences: Map<AgentTeamSubscriptionRef, number>
  /** Delegated Worker runs by ref: the private execution records, materialized from their two durable writes. */
  readonly workerExecutions: Map<AgentTeamWorkerRef, AgentTeamWorkerExecution>
  /**
   * Steer admissions and aliases keyed by the caller's request id. This is
   * private receipt state: it never projects a Thread fact or changes the
   * receiving execution record.
   */
  readonly workerSteerRequests: Map<AgentTeamRequestId, AgentTeamWorkerSteerAdmission>
}

/** Kinds a rules-version-1 segment rejects (owner operations carry their own check), and the one kind version 2 stops writing. */
const V2_ONLY_KINDS: readonly string[] = ['team/main-message-posted', 'team/main-stream-read', 'team/thread-started', 'team/task-accountable-changed', 'team/reminder-raised',
  'team/member-reminder-created', 'team/member-reminder-raised', 'team/member-reminder-consumed', 'team/member-reminder-cancelled']
const REPLACED_AT_V2_KINDS: readonly string[] = ['team/message-sent']

/** Kinds only a rules-version-6 segment may carry: a build that never adopted version 6 cannot write them. */
const V6_ONLY_KINDS: readonly string[] = ['team/worker-started', 'team/worker-settled']
/** Steer receipts extend the version-7 Worker ledger; a pre-7 segment never carries one. */
const V7_ONLY_KINDS: readonly string[] = ['team/worker-steer-admitted', 'team/worker-steer-recorded']
const V8_ONLY_KINDS: readonly string[] = ['team/project-owner-responsibility-updated']
const V13_ONLY_KINDS: readonly string[] = ['team/member-extra-tool-grants-staged']

function normalizeExtraToolGrantIds(ids: readonly string[]): readonly string[] {
  const unique = new Set<string>()
  for (const id of ids) {
    if (typeof id !== 'string' || id.length === 0) throw new Error('extraToolGrantIds entries must be non-empty strings')
    unique.add(id)
  }
  return Object.freeze([...unique].sort())
}

function normalizeServiceSubscriptions(
  subscriptions: readonly AgentTeamMemberServiceSubscription[] | undefined,
): readonly AgentTeamMemberServiceSubscription[] {
  if (subscriptions === undefined || subscriptions.length === 0) return Object.freeze([])
  const byServiceId = new Map<string, AgentTeamMemberServiceSubscription>()
  for (const sub of subscriptions) {
    if (typeof sub.serviceId !== 'string' || sub.serviceId.length === 0) {
      throw new Error('extraToolServiceSubscriptions serviceId must be a non-empty string')
    }
    if (typeof sub.confirmedRevision !== 'number' || !Number.isSafeInteger(sub.confirmedRevision) || sub.confirmedRevision < 1) {
      throw new Error('extraToolServiceSubscriptions confirmedRevision must be a positive integer')
    }
    if (byServiceId.has(sub.serviceId)) {
      throw new Error(`duplicate extraToolServiceSubscriptions entry for serviceId '${sub.serviceId}'`)
    }
    byServiceId.set(sub.serviceId, Object.freeze({ serviceId: sub.serviceId, confirmedRevision: sub.confirmedRevision }))
  }
  const ordered = [...byServiceId.values()].sort((left, right) => (left.serviceId < right.serviceId ? -1 : left.serviceId > right.serviceId ? 1 : 0))
  return Object.freeze(ordered)
}

function freezeExtraToolGrantScopes(
  scopes: readonly AgentTeamMemberExtraToolGrantScope[] | undefined,
): { readonly extraToolGrants?: readonly AgentTeamMemberExtraToolGrantScope[] } {
  if (scopes === undefined || scopes.length === 0) return {}
  const merged = new Map<string, AgentTeamMemberExtraToolGrantScope>()
  for (const scope of scopes) {
    if (scope.profileName.length === 0) throw new Error('extraToolGrants profileName must be non-empty')
    if (scope.configId.length === 0) throw new Error('extraToolGrants configId must be non-empty')
    const grantIds = normalizeExtraToolGrantIds(scope.grantIds)
    const serviceSubscriptions = normalizeServiceSubscriptions(scope.serviceSubscriptions)
    if (grantIds.length === 0 && serviceSubscriptions.length === 0) continue
    const key = `${scope.profileName}\u0000${scope.configId}`
    if (merged.has(key)) throw new Error(`duplicate extraToolGrants scope for profile '${scope.profileName}' config '${scope.configId}'`)
    merged.set(key, Object.freeze({
      profileName: scope.profileName,
      configId: scope.configId,
      grantIds,
      ...(serviceSubscriptions.length === 0 ? {} : { serviceSubscriptions }),
    }))
  }
  if (merged.size === 0) return {}
  const ordered = [...merged.values()].sort((left, right) =>
    left.profileName !== right.profileName
      ? (left.profileName < right.profileName ? -1 : 1)
      : (left.configId < right.configId ? -1 : left.configId > right.configId ? 1 : 0))
  return { extraToolGrants: Object.freeze(ordered) }
}

function grantIdsForMemberScope(
  scopes: readonly AgentTeamMemberExtraToolGrantScope[] | undefined,
  scope: { readonly profileName: string; readonly configId: string },
): readonly string[] {
  const match = scopes?.find(entry => entry.profileName === scope.profileName && entry.configId === scope.configId)
  return match?.grantIds ?? Object.freeze([])
}

function serviceSubscriptionsForMemberScope(
  scopes: readonly AgentTeamMemberExtraToolGrantScope[] | undefined,
  scope: { readonly profileName: string; readonly configId: string },
): readonly AgentTeamMemberServiceSubscription[] {
  const match = scopes?.find(entry => entry.profileName === scope.profileName && entry.configId === scope.configId)
  return match?.serviceSubscriptions ?? Object.freeze([])
}

function replaceMemberExtraToolGrantScope(
  prior: readonly AgentTeamMemberExtraToolGrantScope[] | undefined,
  scope: { readonly profileName: string; readonly configId: string },
  patch: {
    readonly grantIds?: readonly string[] | undefined
    readonly serviceSubscriptions?: readonly AgentTeamMemberServiceSubscription[] | undefined
  },
): readonly AgentTeamMemberExtraToolGrantScope[] | undefined {
  const retained = (prior ?? []).filter(entry => !(entry.profileName === scope.profileName && entry.configId === scope.configId))
  const existingGrantIds = grantIdsForMemberScope(prior, scope)
  const existingSubs = serviceSubscriptionsForMemberScope(prior, scope)
  const grantIds = patch.grantIds === undefined ? existingGrantIds : normalizeExtraToolGrantIds(patch.grantIds)
  const serviceSubscriptions = patch.serviceSubscriptions === undefined ? existingSubs : normalizeServiceSubscriptions(patch.serviceSubscriptions)
  const combined = grantIds.length === 0 && serviceSubscriptions.length === 0
    ? retained
    : [...retained, {
      profileName: scope.profileName,
      configId: scope.configId,
      grantIds,
      ...(serviceSubscriptions.length === 0 ? {} : { serviceSubscriptions }),
    }]
  return freezeExtraToolGrantScopes(combined).extraToolGrants
}

function addStagedGrantToMember(
  member: AgentTeamAgentMember,
  profileName: string,
  configId: string,
  grantId: string,
): AgentTeamAgentMember {
  const existing = grantIdsForMemberScope(member.extraToolGrants, { profileName, configId })
  const nextScopes = replaceMemberExtraToolGrantScope(member.extraToolGrants, { profileName, configId }, { grantIds: [...existing, grantId] })
  const { extraToolGrants: _priorGrants, ...withoutGrants } = member
  return Object.freeze({
    ...withoutGrants,
    ...freezeExtraToolGrantScopes(nextScopes),
  })
}

type WorkerVersionedExecution = Pick<AgentTeamWorkerStartRecord, 'workerRef' | 'continuedFrom'>
  & Pick<AgentTeamWorkerSettlement, 'nativeTurnIds' | 'nativeInputIds'>

/** Version 7 extends the version-6 Worker records without changing the kinds themselves. */
function workerVersion7Problem(execution: WorkerVersionedExecution,
  rulesVersion: number): string | undefined {
  if (rulesVersion >= 7) return undefined
  if (execution.continuedFrom !== undefined) {
    return `continued Worker '${execution.workerRef}' needs rules version 7; its segment runs version ${rulesVersion}`
  }
  if (execution.nativeTurnIds === undefined && execution.nativeInputIds === undefined) return undefined
  return `native Worker anchors in '${execution.workerRef}' need rules version 7; its segment runs version ${rulesVersion}`
}

/** One entry of a reader's unread Main stream: why it is unread (ordinary owner unread, a marker, or both). */
interface MainUnreadItem {
  readonly source: MainSource
  readonly ordinary: boolean
  readonly direct: boolean
}

/** Entries a Main stream read answers with; the read still acknowledges everything through its sequence. */
const MAIN_READ_PAGE_SIZE = 20

/** The Task lifecycle actions that resolve a Task and derive its visible status. */
function taskResolutionForAction(action: AgentTeamTaskActivity['kind']): AgentTeamTask['resolution'] {
  switch (action) {
    case 'accept': return 'accepted'
    case 'close': return 'closed'
    case 'reopen': return 'open'
    default: throw new Error(`invalid Task change action '${action}'`)
  }
}

/** One Main stream entry before projection into a timeline entry. A Thread source is a card; `unreadable` marks the v2 discussion anchors that count as unread. */
type MainSource =
  | { readonly kind: 'message'; readonly sequence: number; readonly message: AgentTeamMainMessage }
  | { readonly kind: 'activity'; readonly sequence: number; readonly activity: AgentTeamMainActivity }
  | { readonly kind: 'thread'; readonly sequence: number; readonly threadRef: AgentTeamThreadRef; readonly unreadable: boolean; readonly hidden?: boolean }
  | { readonly kind: 'subscription-event'; readonly sequence: number; readonly published: AgentTeamSubscriptionEventPublished }

/** Minimal replay-time Attention observation; the read projection adds the current Task ref. */
interface AgentTeamAttentionObservation {
  readonly sequence: number
  readonly memberId: AgentTeamMemberId
  readonly action: 'follow' | 'unfollow'
}

/** One occurrence of a Member reminder: what fired, when, and whether it reached the Member's context. */
interface MemberReminderOccurrence {
  readonly reminderRef: AgentTeamReminderRef
  readonly memberId: AgentTeamMemberId
  /** Instant the Host raised this occurrence at, ISO 8601. */
  readonly scheduledAt: string
  readonly raisedSequence: number
  /** Sequence of the operation that recorded the occurrence as delivered; absent until it is. */
  readonly consumedSequence?: number
}

/** One marker per Member and reminder: the key that makes a replacement a replacement. */
function memberReminderMarkerKey(marker: Pick<AgentTeamMemberReminderMarker, 'memberId' | 'reminderRef'>): string {
  return `${marker.memberId}|${marker.reminderRef}`
}

/**
 * Operation kinds whose durable record is history alone: they must replay, but
 * they move no projection state, so replay skips them after indexing the
 * operation itself. The predicate form is load-bearing — the exhaustiveness
 * assert at the end of `applyTo` only accepts the kinds this excludes if the
 * check narrows the operation itself, not merely its `kind`.
 */
const AUDIT_ONLY_KINDS = [
  'team/member-session-restarted',
  'team/member-context-cleared',
  'team/dm-sent',
] as const satisfies readonly AgentTeamOperation['kind'][]

function isAuditOnlyOperation(operation: AgentTeamOperation): operation is Extract<AgentTeamOperation, { kind: typeof AUDIT_ONLY_KINDS[number] }> {
  return (AUDIT_ONLY_KINDS as readonly string[]).includes(operation.kind)
}

/**
 * The state one scratch replay needs so an incremental `validate()` continues
 * where the last check ended: the projection as the durable records shaped it,
 * the identity sets uniqueness checks accumulate, the repair maps a
 * normalization reads, and the records already validated — kept so a later
 * rewrite inside the processed range is seen by identity instead of trusted.
 */
interface AgentTeamValidationCursor {
  readonly projection: Projection
  readonly operationIds: Set<AgentTeamOperationId>
  readonly requestIds: Set<AgentTeamRequestId>
  readonly refs: Set<string>
  readonly occurrences: Map<AgentTeamMessageRef, string>
  readonly instants: Map<number, string>
  readonly processed: Array<readonly [AgentTeamOperationId, AgentTeamOperation]>
}

function emptyProjection(): Projection {
  return { byRequest: new Map(), byOperation: new Map(), ordered: [], occurredAtBySequence: new Map(), projects: new Map(), members: new Map(), participations: new Map(), memberships: new Map(),
    claims: new Map(), tasks: new Map(), threads: new Map(), attention: new Map(), directMarkers: new Map(), activityMarkers: new Map(),
    reminderMarkers: new Map(), reminderEpisodes: new Map(), taskStatusBaselines: new Map(), orderedFacts: [], claimsByTask: new Map(), claimCreatedSequenceByRef: new Map(), factsByThread: new Map(), projectRefByThread: new Map(), mentionsByMessage: new Map(), messageCountByThread: new Map(),
    memberReminders: new Map(), memberReminderOccurrences: new Map(), memberReminderMarkers: new Map(), memberReminderMarkersByMember: new Map(),
    messagesByRef: new Map(),
    attentionByThread: new Map(), sessionTransitions: new Map(),
    anchorByThread: new Map(), taskNumberByTask: new Map(), taskCountByProject: new Map(), attentionThreadsByMember: new Map(),
    threadsByWriter: new Map(),
    directMarkersByMember: new Map(), activityMarkersByMember: new Map(), reminderMarkersByMember: new Map(), observationsByThread: new Map(), rulesVersion: 1, owners: new Map(), mentionedByProject: new Map(),
    mainSourcesByProject: new Map(), mainSourceByRef: new Map(), tasksBySource: new Map(), mainMarkers: new Map(), mainMarkersByMember: new Map(), mainAttention: new Map(), humanMainWatermarks: new Map(),
    subscriptions: new Map(), subscriptionsByProject: new Map(), subscriptionBaselines: new Map(), subscriptionEvents: new Map(), acceptedEventsBySequence: new Map(),
    subscriptionScriptHistory: new Map(), subscriptionResumeSequences: new Map(), workerExecutions: new Map(), workerSteerRequests: new Map() }
}

const EMPTY_READ_FACTS: readonly AgentTeamThreadReadFact[] = Object.freeze([])
const EMPTY_STRING_SET: ReadonlySet<string> = new Set()

function firstIndexWithSequenceAtLeast<T extends { readonly sequence: number }>(items: readonly T[], target: number): number {
  let low = 0
  let high = items.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (items[mid]!.sequence < target) low = mid + 1
    else high = mid
  }
  return low
}

function claimsForTaskWith(projection: Projection, taskRef: AgentTeamTaskRef, updated: AgentTeamClaim): readonly AgentTeamClaim[] {
  const existing = projection.claimsByTask.get(taskRef)
  if (existing === undefined || existing.length === 0) return [updated]
  let replaced = false
  const next: AgentTeamClaim[] = []
  for (const claim of existing) {
    if (claim.claimRef === updated.claimRef) {
      next.push(updated)
      replaced = true
    } else {
      next.push(claim)
    }
  }
  if (!replaced) next.push(updated)
  return next
}

/** Exhaustiveness guard for the closed operation union: adding a kind must update every dispatch. */
function assertUnhandledKind(operation: never): never {
  throw new Error(`agent-team ledger does not handle operation kind '${(operation as AgentTeamOperation).kind}'`)
}

/**
 * Opening-line gist: the first non-empty line, trimmed, then bounded as a wire
 * guard. The bound stays far above any display width: the Client projects the
 * line's Markdown away and then bounds it per surface, and a bound applied here
 * would cut inside `**…**`, leaving a marker pair that never closes.
 */
function boundedOpeningLine(body: string, max: number): string {
  const firstLine = body.split('\n').map(line => line.trim()).find(line => line !== '') ?? ''
  return characterLength(firstLine) > max ? `${truncateToCharacters(firstLine, max - 1)}…` : firstLine
}

/**
 * The one-line gist source guard shared by the Inbox row, the Thread card and chip title, the Task title, and a quote's
 * excerpt. It bounds what crosses the wire, not what the reader sees: the Client owns the display bound, because only
 * text it has already projected to plain can be cut without splitting a marker pair.
 */
const GIST_SOURCE_MAX_CHARACTERS = 2048

/**
 * How many Threads one Workspace's 「最近活跃」 slice may carry. It bounds what
 * the Host hands over, not what the reader sees: the Client merges every
 * visible Workspace's slice and trims the merged list to its own visible bound
 * (`RECENT_ROWS_LIMIT`), which must stay at or below this one so no Workspace
 * is cut short before the merge. The unread slice keeps its own `limit`
 * request field.
 */
const RECENT_INBOX_LIMIT = 10

/**
 * Whether one operation's Inbox delta would change nothing. A read that finds
 * no unread fact for its reader and no marker to consume produces exactly this
 * delta, which is why such a read is a no-op rather than a durable operation.
 */
function isEmptyInboxDelta(delta: AgentTeamInboxDelta): boolean {
  return delta.attention.set.length === 0 && delta.attention.removed.length === 0
    && delta.directMarkers.added.length === 0 && delta.directMarkers.removed.length === 0
    && delta.activityMarkers.added.length === 0 && delta.activityMarkers.removed.length === 0
    && (delta.reminderMarkers === undefined || (delta.reminderMarkers.added.length === 0 && delta.reminderMarkers.removed.length === 0))
    && (delta.mainMarkers === undefined || (delta.mainMarkers.added.length === 0 && delta.mainMarkers.removed.length === 0))
}

/** One triggers value, frozen so a caller cannot mutate what the ledger holds. */
function freezeSubscriptionTriggers(triggers: SubscriptionTriggers): SubscriptionTriggers {
  return Object.freeze({ ...(triggers.interval === undefined ? {} : { interval: Object.freeze({ ...triggers.interval }) }),
    ...(triggers.webhook === true ? { webhook: true } : {}) })
}

function freezeSubscriptionCredentials(credentials: readonly SubscriptionCredential[]): readonly SubscriptionCredential[] {
  return Object.freeze(credentials.map(credential => Object.freeze({ ...credential })))
}

/** Why a batch of event ids cannot be stored as such, or `undefined` when it can. */
function subscriptionIdsProblem(ids: readonly string[]): string | undefined {
  const seen = new Set<string>()
  for (const id of ids) {
    if (id === '') return 'an event id cannot be empty'
    if (characterLength(id) > SUBSCRIPTION_EVENT_ID_MAX_CHARACTERS) {
      return `id '${id}' is longer than ${SUBSCRIPTION_EVENT_ID_MAX_CHARACTERS} characters`
    }
    if (seen.has(id)) return `id '${id}' appears twice in the same batch`
    seen.add(id)
  }
  return undefined
}

/** Why one run's events cannot be accepted, or `undefined` when they can. */
function subscriptionRunEventsProblem(events: readonly SubscriptionEvent[], known: ReadonlySet<string>): string | undefined {
  if (events.length === 0) return 'a run that produced no events has nothing to accept'
  const ids = subscriptionIdsProblem(events.map(event => event.id))
  if (ids !== undefined) return ids
  const repeated = events.find(event => known.has(event.id))
  if (repeated !== undefined) return `id '${repeated.id}' is already known to this subscription`
  for (const event of events) {
    if (characterLength(event.title) > SUBSCRIPTION_EVENT_TITLE_MAX_CHARACTERS) {
      return `title of '${event.id}' is longer than ${SUBSCRIPTION_EVENT_TITLE_MAX_CHARACTERS} characters`
    }
    if (event.detail !== undefined && characterLength(event.detail) > SUBSCRIPTION_EVENT_DETAIL_MAX_CHARACTERS) {
      return `detail of '${event.id}' is longer than ${SUBSCRIPTION_EVENT_DETAIL_MAX_CHARACTERS} characters`
    }
    if (event.url !== undefined && !/^https?:\/\/\S+$/i.test(event.url)) return `url of '${event.id}' is not an http(s) address`
  }
  return undefined
}

function reminderMarkerKey(marker: AgentTeamReminderMarker): string {
  return `${marker.memberId}|${marker.taskRef}|${marker.kind}|${marker.baselineSequence}`
}

function reminderEpisodeKey(taskRef: AgentTeamTaskRef, kind: AgentTeamReminderMarker['kind'], recipient: AgentTeamMemberId, baselineSequence: number): string {
  return `${taskRef}|${kind}|${recipient}|${baselineSequence}`
}

function mainMarkerKey(marker: AgentTeamMainMarker): string {
  return `${marker.memberId}|${marker.projectRef}|${mainMarkerSourceRef(marker)}`
}

/** The Main stream source one marker addresses: a Message, an Activity, or a published event. */
function mainMarkerSourceRef(marker: AgentTeamMainMarker): string {
  if ('messageRef' in marker) return marker.messageRef
  return 'activityRef' in marker ? marker.activityRef : marker.eventRef
}

/** One Main stream Attention period's identity, as the projection's flat key. */
function mainAttentionKey(memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef): string {
  return `${memberId}|${projectRef}`
}

export function isThreadReadSnapshot(data: AgentTeamThreadReadData): data is AgentTeamThreadReadSnapshot {
  return 'thread' in data
}

/** The Thread and optional Task one read targeted, whichever form the record holds. */
export function threadReadTargetOf(data: AgentTeamThreadReadData): { readonly threadRef: AgentTeamThreadRef; readonly taskRef?: AgentTeamTaskRef | undefined } {
  return isThreadReadSnapshot(data)
    ? { threadRef: data.thread.threadRef, ...(data.task === undefined ? {} : { taskRef: data.task.taskRef }) }
    : { threadRef: data.threadRef, ...(data.taskRef === undefined ? {} : { taskRef: data.taskRef }) }
}

/** Deep-freeze a Member capability overlay; absent stays absent. */
function freezeCapabilities(capabilities: AgentTeamMemberCapabilities | undefined): { capabilities?: AgentTeamMemberCapabilities } {
  if (capabilities === undefined) return {}
  const freezeAllow = (allow: readonly string[] | undefined): { allow?: readonly string[] } =>
    allow === undefined ? {} : { allow: Object.freeze([...allow]) }
  return {
    capabilities: Object.freeze({
      ...(capabilities.tools === undefined ? {} : { tools: Object.freeze(freezeAllow(capabilities.tools.allow)) }),
      ...(capabilities.skills === undefined ? {} : { skills: Object.freeze(freezeAllow(capabilities.skills.allow)) }),
    }),
  }
}


/** Replay and append logic behind the Agent Team service interface. */
export class AgentTeamLedger {
  /** Live projection; record validation replays build independent Projection values instead. */
  private readonly state: Projection = emptyProjection()
  private readonly createOperationId: () => AgentTeamOperationId
  private readonly createOccurredAt: () => string
  private readonly createRef: (kind: 'project' | 'message' | 'task' | 'thread' | 'claim' | 'activity' | 'subscription') => string
  /** How a write that arms a webhook address obtains its token; the default is the platform CSPRNG. */
  private readonly createWebhookToken: () => string
  /** Host-supplied surface visibility probe; absent means no write is ever exempt. */
  private readonly areFactsVisible?: ((memberId: AgentTeamMemberId, facts: readonly AgentTeamThreadReadFact[], threadRef: AgentTeamThreadRef) => boolean) | undefined
  private readonly areMainEntriesVisible: AgentTeamLedgerOptions['areMainEntriesVisible']
  private readonly rulesVersion: number
  /** A one-call read set lets notificationFacts and mainNotificationFacts reuse material memberInbox already derived. */
  private notificationReadSet: { readonly memberId: AgentTeamMemberId; readonly facts: Map<AgentTeamThreadRef, readonly AgentTeamThreadReadFact[]>; readonly main: Map<AgentTeamProjectRef, readonly MainUnreadItem[]> } | undefined
  private operationTail: Promise<void> = Promise.resolve()
  /**
   * Runtime human display name. Durable identity stays `member:human`; only
   * the handle read by @ matching and handle-uniqueness follows this value.
   * The Host syncs it from the `agent-team-human` settings namespace; the
   * ledger never persists it, so a rename affects only later resolutions.
   */
  private humanHandle: string = AGENT_TEAM_HUMAN_HANDLE
  /**
   * Head of the durable records the constructor's record-level replay
   * validated, adoptable once by the invariant mount. See `validateAtMount`.
   */
  private bootValidation: { readonly records: number; readonly lastSequence: number; readonly lastOperationId: AgentTeamOperationId | null } | undefined
  /**
   * The scratch replay `validate()` carries forward: a full independent
   * projection plus the lookup state a record check needs, positioned at
   * `processedCount` records. Seeded by the constructor's replay so the first
   * post-boot check costs only the commits since startup.
   */
  private validationCursor: AgentTeamValidationCursor | undefined
  /**
   * Sequence of the newest committed record that invalidated the shared
   * projection — the durable position the Client's change cursors compare
   * against, rebuilt by replay like every other index.
   *
   * Records whose commit is private read progress or audit-only
   * (`changeScopesOf` derives no scope for them) never move it, so one
   * Member's Thread read cannot make a parked Client believe that something it
   * watches changed. Being a ledger position rather than a process counter, it
   * also stays monotone across a restart.
   */
  private projectionVersion = 0

  constructor(
    private readonly table: KvTable<AgentTeamOperationId, AgentTeamOperation>,
    options: AgentTeamLedgerOptions = {},
  ) {
    this.createOperationId = options.operationId ?? (() => `operation:${randomUUID()}` as AgentTeamOperationId)
    this.createOccurredAt = options.occurredAt ?? (() => new Date().toISOString())
    this.createRef = options.ref ?? (kind => `${kind}:${randomUUID()}`)
    this.areFactsVisible = options.areFactsVisible
    this.areMainEntriesVisible = options.areMainEntriesVisible
    this.rulesVersion = options.rulesVersion ?? AGENT_TEAM_RULES_VERSION
    this.createWebhookToken = options.webhookToken ?? mintWebhookToken
    this.replay()
    const head = this.state.ordered.at(-1)
    this.bootValidation = Object.freeze({
      records: this.state.ordered.length,
      lastSequence: head?.sequence ?? 0,
      lastOperationId: head?.operationId ?? null,
    })
  }

  /** Current human display name for @ matching and uniqueness checks. */
  humanDisplayHandle(): string {
    return this.humanHandle
  }

  /** Read-only inputs for one event-evaluated reminder pass. */
  reminderFacts(): readonly import('./task-reminders.ts').ReminderTaskFacts[] {
    return Object.freeze([...this.state.tasks.values()].filter(task => task.resolution === 'open').map(task => {
      const latest = this.state.factsByThread.get(task.threadRef)?.at(-1)
      const statusBaseline = this.state.taskStatusBaselines.get(task.taskRef)
      if (latest === undefined || statusBaseline === undefined) throw new Error('invalid Task reminder baseline')
      return Object.freeze({ task, projectActive: this.state.projects.get(task.projectRef)?.state === 'active',
        statusBaselineSequence: statusBaseline.sequence,
        statusBaselineOccurredAt: this.state.occurredAtBySequence.get(statusBaseline.sequence) ?? '',
        latestPublicSequence: latest.sequence,
        latestPublicOccurredAt: latest.occurredAt,
        claims: Object.freeze((this.state.claimsByTask.get(task.taskRef) ?? []).map(claim => Object.freeze({ claim,
          createdSequence: this.state.claimCreatedSequenceByRef.get(claim.claimRef) ?? latest.sequence }))),
      })
    }))
  }

  heldTaskClaim(taskRef: AgentTeamTaskRef, memberId: AgentTeamMemberId): boolean {
    return this.heldTaskClaimFrom(this.state, taskRef, memberId)
  }

  reminderEpisodeExists(taskRef: AgentTeamTaskRef, kind: import('./task-reminders.ts').ReminderKind,
    recipient: AgentTeamMemberId, baselineSequence: number): boolean {
    return this.state.reminderEpisodes.has(reminderEpisodeKey(taskRef, kind, recipient, baselineSequence))
  }

  hasUnreadResponsibility(taskRef: AgentTeamTaskRef, recipient: AgentTeamMemberId): boolean {
    const threadRef = this.state.tasks.get(taskRef)?.threadRef
    return threadRef !== undefined && this.activityMarkersForFrom(this.state, recipient, threadRef).length > 0
  }

  planReminders(nowMs: number, idleMs: (memberId: AgentTeamMemberId) => number | undefined,
    taskRef?: AgentTeamTaskRef): readonly import('./task-reminders.ts').ReminderCandidate[] {
    return planTaskReminders({ nowMs, tasks: this.reminderFacts().filter(facts => taskRef === undefined || facts.task.taskRef === taskRef),
      verifierOf: task => this.verifierOfFrom(this.state, task),
      isAvailable: memberId => memberId === AGENT_TEAM_HUMAN_MEMBER_ID || this.getMember(memberId)?.state === 'enabled',
      idleMs,
      episodeExists: (taskRef, kind, recipient, baselineSequence) => this.reminderEpisodeExists(taskRef, kind, recipient, baselineSequence),
      hasUnreadResponsibility: (taskRef, recipient) => this.hasUnreadResponsibility(taskRef, recipient) })
  }

  /** Recheck the whole condition after earlier writes in the queue; a stale baseline or recipient is not committable. */
  raiseReminder(candidate: import('./task-reminders.ts').ReminderCandidate, nowMs: number,
    idleMs: (memberId: AgentTeamMemberId) => number | undefined): Promise<AgentTeamOperationReceipt | undefined> {
    return this.enqueue(async () => {
      const { taskRef, kind, recipient, baselineSequence } = candidate
      const candidateKey = reminderEpisodeKey(taskRef, kind, recipient, baselineSequence)
      if (!this.planReminders(nowMs, idleMs, taskRef).some(current => reminderEpisodeKey(current.taskRef, current.kind, current.recipient, current.baselineSequence) === candidateKey)) return undefined
      const task = this.state.tasks.get(taskRef)
      const project = task === undefined ? undefined : this.state.projects.get(task.projectRef)
      if (task === undefined || project === undefined || project.state !== 'active'
        || (kind === 'review-backlog' ? task.status !== 'in_review' : task.status !== 'in_progress')) return undefined
      const sequence = this.nextSequence()
      const marker: AgentTeamReminderMarker = Object.freeze({ memberId: recipient, threadRef: task.threadRef, taskRef, kind, baselineSequence, sequence })
      const requestId = `agent-team:reminder:${taskRef}:${kind}:${recipient}:${baselineSequence}` as AgentTeamRequestId
      const operation: AgentTeamReminderRaisedOperation = Object.freeze({
        ...this.operationBase({ requestId, actor: HOST_ACTOR }, sequence), kind: 'team/reminder-raised',
        data: Object.freeze({ workspaceId: project.workspaceId, taskRef, kind, recipient, baselineSequence,
          inbox: this.inboxDelta([], [], [], [], [], [], [], [], [marker]) }),
      })
      await this.table.put(operation.operationId, operation)
      this.applyAndAdvanceProjectionVersion(operation)
      return this.receipt(operation)
    })
  }


  // ── Delegated Worker runs ─────────────────────────────────────────────────

  /**
   * Record one delegated Worker run as started, before any native process exists.
   * This write is the run's whole binding: nothing later recomputes which Thread
   * its result belongs to. The record is private; only a bound target has a fact.
   */
  recordWorkerStarted(request: AgentTeamWorkerStartWrite): Promise<AgentTeamLedgerResult<AgentTeamWorkerStartedRecorded>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameWorkerStart(existing, request)
        return this.resolved(this.workerStartedRecorded(existing))
      }
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      if (actor.kind !== 'member') throw new Error('a delegated Worker run belongs to a Member')
      const project = this.requireActiveProject(request.workspaceId, request.execution.projectRef)
      if (!this.isProjectOwnerFrom(this.state, project.projectRef, actor.memberId)) {
        throw new Error(`only a current owner of ${project.projectRef} may delegate a Worker`)
      }
      if (request.execution.initiatedBy !== actor.memberId) throw new Error('a delegated Worker run belongs to the Member that recorded it')
      if (this.state.workerExecutions.has(request.execution.workerRef)) {
        throw new Error(`Worker '${request.execution.workerRef}' is already recorded`)
      }
      this.assertWorkerBindingFrom(this.state, project.projectRef, request.execution)
      const workerVersionProblem = workerVersion7Problem(request.execution, this.state.rulesVersion)
      if (workerVersionProblem !== undefined) throw new Error(workerVersionProblem)
      this.assertWorkerContinuationFrom(this.state, request.execution)
      const base = this.operationBase({ requestId: request.requestId, actor }, this.nextSequence())
      const execution: AgentTeamWorkerStartRecord = Object.freeze({ ...request.execution, startedAt: base.occurredAt })
      const activity = this.workerStartedActivityFor(execution, base.sequence)
      const operation: AgentTeamWorkerStartedOperation = Object.freeze({
        ...base, kind: 'team/worker-started',
        data: Object.freeze({ workspaceId: project.workspaceId, execution,
          ...(activity === undefined ? {} : { activity }) }),
      })
      return this.commitOperation(operation, () => this.workerStartedRecorded(operation))
    })
  }

  /**
   * Record the one terminal fact of a delegated Worker run: at most once, with a
   * marker naming the fact it wrote in the same operation. A Project-only run
   * projects nothing public.
   */
  recordWorkerSettled(request: AgentTeamWorkerSettleWrite): Promise<AgentTeamLedgerResult<AgentTeamWorkerSettledRecorded>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameWorkerSettle(existing, request)
        return this.resolved(this.workerSettledRecorded(existing))
      }
      const prior = this.state.workerExecutions.get(request.settlement.workerRef)
      if (prior === undefined) throw new Error(`Worker '${request.settlement.workerRef}' was never recorded by this Team`)
      if (prior.state !== 'running') throw new Error(`Worker '${prior.workerRef}' already ended: ${prior.state}`)
      // The Workspace is the one the run's own Project holds, never a caller's
      // restatement: the binding written at start already fixed it.
      const project = this.state.projects.get(prior.projectRef)
      if (project === undefined) throw new Error(`Worker '${prior.workerRef}' belongs to no Project this Team holds`)
      this.assertWorkerSettlementFrom(this.state, prior, request.settlement)
      const workerVersionProblem = workerVersion7Problem(request.settlement, this.state.rulesVersion)
      if (workerVersionProblem !== undefined) throw new Error(workerVersionProblem)
      const base = this.operationBase({ requestId: request.requestId, actor: HOST_ACTOR }, this.nextSequence())
      const execution: AgentTeamWorkerSettlement = Object.freeze({ ...request.settlement, settledAt: base.occurredAt })
      const activity = this.workerSettledActivityFor(prior, execution, base.sequence)
      // A departed initiator keeps the Thread fact but gets no wake: their Inbox
      // can no longer reach a Project they left.
      const marker = activity === undefined || !this.canReadProjectFrom(this.state, prior.projectRef, prior.initiatedBy)
        ? undefined
        : Object.freeze({ memberId: prior.initiatedBy, threadRef: activity.threadRef, activityRef: activity.activityRef, sequence: base.sequence })
      const operation: AgentTeamWorkerSettledOperation = Object.freeze({
        ...base, kind: 'team/worker-settled',
        data: Object.freeze({ workspaceId: project.workspaceId, execution,
          ...(activity === undefined ? {} : { activity }),
          inbox: this.inboxDelta([], [], [], [], marker === undefined ? [] : [marker], []) }),
      })
      return this.commitOperation(operation, () => this.workerSettledRecorded(operation))
    })
  }

  /**
   * Admit one steer request before the Host reaches the engine. A canonical
   * admission reserves a receiving execution and instruction (after an explicit
   * refusal, a fresh request id may reserve the same text again); an alias
   * reserves a fresh id for a request that already did. Neither writes a public
   * Worker fact or changes the execution record.
   */
  recordWorkerSteerAdmitted(request: AgentTeamWorkerSteerAdmissionWrite): Promise<AgentTeamLedgerResult<AgentTeamWorkerSteerAdmission>> {
    return this.enqueue(async () => {
      const existing = this.state.workerSteerRequests.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameWorkerSteerAdmission(existing, request)
        return this.resolved(existing)
      }
      const existingOperation = this.state.byRequest.get(
        `agent-team:worker-steer-admitted:${request.requestId}` as AgentTeamRequestId)
      if (existingOperation !== undefined) {
        if (existingOperation.kind !== 'team/worker-steer-admitted') this.throwRequestCollision(request.requestId)
        this.assertSameWorkerSteerAdmission(this.workerSteerAdmissionOf(existingOperation), request)
        return this.resolved(this.workerSteerAdmissionOf(existingOperation))
      }
      if (this.state.byRequest.has(request.requestId)) this.throwRequestCollision(request.requestId)
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      if (actor.kind !== 'member') throw new Error('a Worker steer belongs to a Member')
      if (request.initiatedBy !== actor.memberId) throw new Error('a Worker steer belongs to the Member that asked for it')
      if (request.instruction.trim() === '' || request.instruction !== request.instruction.trim()) {
        throw new Error('a Worker steer instruction must be non-empty and normalized')
      }
      if (request.aliasOf !== undefined && request.aliasOf === request.requestId) {
        throw new Error('a Worker steer request cannot alias itself')
      }
      this.workerSteerReceivingExecution(request, this.state)
      const alias = request.aliasOf === undefined ? undefined : this.workerSteerAliasTarget(request, this.state)
      if (alias !== undefined) {
        if (alias.outcome?.kind === 'refused') throw new Error('a refused Worker steer request cannot be aliased')
      } else {
        const prior = this.workerSteerCanonicalAdmissionsFor(request, this.state)
        if (prior.some(candidate => candidate.outcome?.kind !== 'refused')) {
          throw new Error(`Worker '${request.workerRef}' already admitted this steer instruction under another request id`)
        }
      }
      const operation: AgentTeamWorkerSteerAdmittedOperation = Object.freeze({
        ...this.operationBase({ requestId: `agent-team:worker-steer-admitted:${request.requestId}` as AgentTeamRequestId, actor },
          this.nextSequence()),
        kind: 'team/worker-steer-admitted',
        data: Object.freeze({
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          workerRef: request.workerRef,
          instruction: request.instruction,
          initiatedBy: request.initiatedBy,
          ...(request.continuedFrom === undefined ? {} : { continuedFrom: request.continuedFrom }),
          ...(request.aliasOf === undefined ? {} : { aliasOf: request.aliasOf }),
        }),
      })
      return this.commitOperation(operation, () => this.workerSteerAdmissionOf(operation))
    })
  }

  /**
   * Write the one outcome of an admitted steer. The caller must wait for this
   * record before reporting success; a missing outcome after replay is
   * unconfirmed, never an invitation to send the instruction again.
   */
  recordWorkerSteerRecorded(request: {
    readonly admissionRequestId: AgentTeamRequestId
    readonly outcome: AgentTeamWorkerSteerStoredOutcome
  }): Promise<AgentTeamLedgerResult<{ readonly receipt: AgentTeamOperationReceipt
    readonly outcome: AgentTeamWorkerSteerStoredOutcome }>> {
    return this.enqueue(async () => {
      const recordRequestId = `agent-team:worker-steer-recorded:${request.admissionRequestId}` as AgentTeamRequestId
      const existing = this.state.byRequest.get(recordRequestId)
      if (existing !== undefined) {
        if (existing.kind !== 'team/worker-steer-recorded'
          || existing.data.admissionRequestId !== request.admissionRequestId
          || !isDeepStrictEqual(existing.data.outcome, request.outcome)) this.throwRequestCollision(recordRequestId)
        return this.resolved({ receipt: this.receipt(existing), outcome: this.workerSteerOutcomeOfOperation(existing) })
      }
      const admission = this.state.workerSteerRequests.get(request.admissionRequestId)
      if (admission === undefined) throw new Error(`Worker steer request '${request.admissionRequestId}' was never admitted`)
      if (admission.aliasOf !== undefined) throw new Error('a Worker steer alias has no separate outcome')
      if (admission.outcome !== undefined) {
        if (!isDeepStrictEqual(admission.outcome, request.outcome)) this.throwRequestCollision(recordRequestId)
        const recorded = this.state.byRequest.get(recordRequestId)
        if (recorded?.kind !== 'team/worker-steer-recorded') throw new Error('Worker steer outcome has no recorded receipt')
        return this.resolved({ receipt: this.receipt(recorded), outcome: admission.outcome })
      }
      this.assertWorkerSteerOutcome(admission, request.outcome, this.state)
      const operation: AgentTeamWorkerSteerRecordedOperation = Object.freeze({
        ...this.operationBase({ requestId: recordRequestId, actor: HOST_ACTOR }, this.nextSequence()),
        kind: 'team/worker-steer-recorded',
        data: Object.freeze({ admissionRequestId: request.admissionRequestId,
          outcome: this.freezeWorkerSteerOutcome(request.outcome) }),
      })
      return this.commitOperation(operation, () => ({ receipt: this.receipt(operation), outcome: operation.data.outcome }))
    })
  }

  /**
   * What one request id means for steering: an admitted steer, a non-steer
   * operation it collides with, or nothing. A legacy `worker-started` request is
   * left to `workerStartedByRequest`, so a continuation retry from a ledger
   * written before steer receipts still answers as it always did.
   */
  workerSteerRequest(requestId: AgentTeamRequestId): AgentTeamWorkerSteerRequestState | undefined {
    const admission = this.state.workerSteerRequests.get(requestId)
    if (admission !== undefined) return admission
    const operation = this.state.byRequest.get(requestId)
    if (operation === undefined || operation.kind === 'team/worker-started') return undefined
    return Object.freeze({ kind: 'conflict' as const, requestId })
  }

  /** The effective outcome of an admission, following an alias to its canonical request. */
  workerSteerOutcome(requestId: AgentTeamRequestId): AgentTeamWorkerSteerStoredOutcome | undefined {
    const admission = this.state.workerSteerRequests.get(requestId)
    if (admission === undefined) return undefined
    return admission.outcome ?? (admission.aliasOf === undefined
      ? undefined : this.state.workerSteerRequests.get(admission.aliasOf)?.outcome)
  }

  /**
   * Canonical admissions for one exact text on one receiving execution, oldest
   * first. A continuation admission is matchable through its source before the
   * new execution has opened, when its generated ref is not yet discoverable.
   * Aliases are excluded: they reserve an id, not another native intent.
   */
  workerSteerAdmissionsForText(query: {
    readonly workerRef?: AgentTeamWorkerRef | undefined
    readonly instruction: string
    readonly initiatedBy: AgentTeamMemberId
    readonly continuedFrom?: AgentTeamWorkerRef | undefined
  }): readonly AgentTeamWorkerSteerAdmission[] {
    return Object.freeze([...this.state.workerSteerRequests.values()].filter(admission =>
      admission.aliasOf === undefined
      && ((query.workerRef !== undefined && admission.workerRef === query.workerRef)
        || (query.continuedFrom !== undefined && admission.continuedFrom === query.continuedFrom))
      && admission.instruction === query.instruction && admission.initiatedBy === query.initiatedBy))
  }

  /** Whether this Host recorded the run and has not recorded its ending. */
  workerRunState(workerRef: AgentTeamWorkerRef): AgentTeamWorkerState | undefined {
    return this.state.workerExecutions.get(workerRef)?.state
  }

  /** One run's whole durable record, for the Host's stop authorization. */
  workerExecution(workerRef: AgentTeamWorkerRef): AgentTeamWorkerExecution | undefined {
    return this.state.workerExecutions.get(workerRef)
  }

  /** The one execution directly continued from this run, if any. */
  workerSuccessor(workerRef: AgentTeamWorkerRef): AgentTeamWorkerExecution | undefined {
    for (const execution of this.state.workerExecutions.values()) {
      if (execution.continuedFrom === workerRef) return execution
    }
    return undefined
  }

  /**
   * The newest execution in one native conversation. A running continuation
   * inherits the session id through its predecessor until its own settlement, so
   * this remains the durable way to join an alias ref to work already underway.
   */
  workerLatestInNativeSession(nativeSessionId: string): AgentTeamWorkerExecution | undefined {
    let latest: AgentTeamWorkerExecution | undefined
    for (const execution of this.state.workerExecutions.values()) {
      if (this.workerNativeSessionFrom(this.state, execution) === nativeSessionId) latest = execution
    }
    return latest
  }

  /** The native conversation one execution belongs to, inherited through its continuation chain. */
  workerNativeSessionOf(workerRef: AgentTeamWorkerRef): string | undefined {
    const execution = this.state.workerExecutions.get(workerRef)
    return execution === undefined ? undefined : this.workerNativeSessionFrom(this.state, execution)
  }

  /**
   * The native-record anchors this execution's chain can resume, nearest first.
   * A cleanly failed continuation may have no anchor of its own; its predecessor
   * still identifies the same native conversation for an explicit later try.
   */
  workerResumeAnchors(workerRef: AgentTeamWorkerRef): readonly WorkerResumeAnchor[] {
    const execution = this.state.workerExecutions.get(workerRef)
    return execution === undefined ? [] : this.workerResumeAnchorsFrom(this.state, execution)
  }

  /** The execution one request id opened, for a continuation retry that outlives its Host. */
  workerStartedByRequest(requestId: AgentTeamRequestId): AgentTeamWorkerExecution | undefined {
    const operation = this.state.byRequest.get(requestId)
    return operation?.kind === 'team/worker-started' ? this.state.workerExecutions.get(operation.data.execution.workerRef) : undefined
  }

  /** Every run one Member initiated, newest start first: the record keeps runs that no live execution backs any more. */
  workerExecutionsOfMember(memberId: AgentTeamMemberId): readonly AgentTeamWorkerExecution[] {
    const executions: AgentTeamWorkerExecution[] = []
    for (const execution of this.state.workerExecutions.values()) {
      if (execution.initiatedBy !== memberId) continue
      executions.push(execution)
    }
    return Object.freeze(executions.sort((left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt)))
  }

  /**
   * Every Worker run bound to one Thread with the durable state each ended in.
   * It reads the execution records, not the facts: a read answers for a window of
   * a long Thread, and a run whose facts fall outside it still stands as recorded.
   * `running` here means a start with no ending, which is what a restart finds.
   */
  threadWorkerStates(threadRef: AgentTeamThreadRef): readonly Pick<AgentTeamWorkerStateView, 'state' | 'workerRef'>[] {
    const states: Pick<AgentTeamWorkerStateView, 'state' | 'workerRef'>[] = []
    for (const execution of this.state.workerExecutions.values()) {
      if (execution.threadRef !== threadRef) continue
      states.push(Object.freeze({ workerRef: execution.workerRef, state: execution.state }))
    }
    return Object.freeze(states)
  }

  /**
   * What a delegation target names, for the Host to bind and authorize before it
   * writes or starts anything. Existence only: the start write re-derives the
   * binding, so a target that changed in between is refused, not misrecorded.
   */
  delegationTarget(request: {
    readonly projectRef?: AgentTeamProjectRef | undefined
    readonly threadRef?: AgentTeamThreadRef | undefined
    readonly taskRef?: AgentTeamTaskRef | undefined
  }): AgentTeamDelegationTarget {
    const { projectRef, threadRef, taskRef } = request
    // An archived Project takes no new work, so its Threads and Tasks name no
    // delegation target either.
    const liveProject = (ref: AgentTeamProjectRef): AgentTeamProject | undefined => {
      const project = this.state.projects.get(ref)
      return project === undefined || project.state === 'archived' ? undefined : project
    }
    const projectOfThread = (ref: AgentTeamThreadRef): AgentTeamProject | undefined => {
      const projectRefOfThread = this.projectRefForThreadFrom(this.state, ref)
      return projectRefOfThread === undefined ? undefined : liveProject(projectRefOfThread)
    }
    /** The Thread a Task names, or nothing when the Task is not this Team's. */
    const threadOfTask = (ref: AgentTeamTaskRef): AgentTeamThread | undefined => {
      const task = this.state.tasks.get(ref)
      return task === undefined ? undefined : this.state.threads.get(task.threadRef)
    }
    if (taskRef !== undefined) {
      const thread = threadOfTask(taskRef)
      const project = thread === undefined ? undefined : projectOfThread(thread.threadRef)
      if (thread === undefined || project === undefined) return Object.freeze({ kind: 'task-unknown' as const, taskRef })
      if (threadRef !== undefined && threadRef !== thread.threadRef) {
        return Object.freeze({ kind: 'target-conflict' as const, taskRef, threadRef })
      }
      if (projectRef !== undefined && projectRef !== project.projectRef) {
        return Object.freeze({ kind: 'project-conflict' as const, projectRef, threadRef: thread.threadRef })
      }
      return Object.freeze({ kind: 'thread' as const, workspaceId: project.workspaceId, projectRef: project.projectRef,
        threadRef: thread.threadRef, taskRef })
    }
    if (threadRef !== undefined) {
      const thread = this.state.threads.get(threadRef)
      const project = projectOfThread(threadRef)
      if (thread === undefined || project === undefined) return Object.freeze({ kind: 'thread-unknown' as const, threadRef })
      if (projectRef !== undefined && projectRef !== project.projectRef) {
        return Object.freeze({ kind: 'project-conflict' as const, projectRef, threadRef })
      }
      return Object.freeze({ kind: 'thread' as const, workspaceId: project.workspaceId, projectRef: project.projectRef,
        threadRef, ...(thread.taskRef === undefined ? {} : { taskRef: thread.taskRef }) })
    }
    if (projectRef === undefined) return Object.freeze({ kind: 'target-required' as const })
    const project = liveProject(projectRef)
    if (project === undefined) return Object.freeze({ kind: 'project-unknown' as const, projectRef })
    return Object.freeze({ kind: 'project' as const, workspaceId: project.workspaceId, projectRef: project.projectRef })
  }

  /**
   * What one Worker run handed back, for the Member who delegated it or the Human:
   * the only reader of a record's private half, which never projects into a Thread.
   */
  workerAnswerFor(memberId: AgentTeamMemberId, workerRef: AgentTeamWorkerRef): AgentTeamWorkerAnswer | undefined {
    const execution = this.state.workerExecutions.get(workerRef)
    if (execution === undefined || (execution.initiatedBy !== memberId && memberId !== AGENT_TEAM_HUMAN_MEMBER_ID)) return undefined
    return Object.freeze({ workerRef, ...(execution.output === undefined ? {} : { output: execution.output }),
      ...(execution.diagnostic === undefined ? {} : { diagnostic: execution.diagnostic }) })
  }

  /** The public fact a run's start contributes to its Thread, or nothing on a Project-only run. */
  private workerStartedActivityFor(execution: AgentTeamWorkerStartRecord, sequence: number): AgentTeamWorkerStartedActivity | undefined {
    if (execution.threadRef === undefined) return undefined
    return Object.freeze({ activityRef: this.ref('activity'), threadRef: execution.threadRef, actor: execution.initiatedBy, sequence,
      kind: 'worker_started', projectRef: execution.projectRef, workerRef: execution.workerRef, engine: execution.engine,
      ...(execution.taskRef === undefined ? {} : { taskRef: execution.taskRef }) })
  }

  /** The public fact a run's ending contributes to its Thread; the reason is what a participant needs and the answer never is. */
  private workerSettledActivityFor(prior: AgentTeamWorkerExecution, settlement: AgentTeamWorkerSettlement, sequence: number): AgentTeamWorkerSettledActivity | undefined {
    if (prior.threadRef === undefined) return undefined
    const reason = workerRunReasonOf(settlement)
    return Object.freeze({ activityRef: this.ref('activity'), threadRef: prior.threadRef, actor: prior.initiatedBy, sequence,
      kind: 'worker_settled', projectRef: prior.projectRef, workerRef: prior.workerRef, engine: prior.engine,
      ...(prior.taskRef === undefined ? {} : { taskRef: prior.taskRef }),
      state: settlement.state, ...(reason === undefined ? {} : { reason }) })
  }

  /** A run's target exists, belongs to the Project it names, and its Thread and Task agree about each other. */
  private assertWorkerBindingFrom(projection: Projection, projectRef: AgentTeamProjectRef,
    binding: Pick<AgentTeamWorkerStartRecord, 'threadRef' | 'taskRef'>): void {
    if (binding.threadRef === undefined) {
      if (binding.taskRef !== undefined) throw new Error("a Worker run bound to a Task is bound to that Task's Thread")
      return
    }
    const thread = projection.threads.get(binding.threadRef)
    if (thread === undefined || this.projectRefForThreadFrom(projection, binding.threadRef) !== projectRef) {
      throw new Error(`Thread '${binding.threadRef}' is not in Project '${projectRef}'`)
    }
    if (thread.taskRef !== binding.taskRef) {
      throw new Error(`Task '${binding.taskRef ?? 'none'}' does not belong to Thread '${binding.threadRef}'`)
    }
  }

  /**
   * A continued execution keeps the source execution's attribution while adding
   * one new Team execution. The native session must already be anchored, every
   * fixed binding must match, and no execution in that native conversation may
   * still be running. The ledger is the concurrency authority, not the live map.
   */
  private assertWorkerContinuationFrom(projection: Projection, execution: Omit<AgentTeamWorkerStartRecord, 'startedAt'>): void {
    const priorRef = execution.continuedFrom
    if (priorRef === undefined) return
    const prior = projection.workerExecutions.get(priorRef)
    if (prior === undefined) throw new Error(`Worker '${priorRef}' was never recorded by this Team`)
    if (prior.state === 'running') throw new Error(`Worker '${priorRef}' has not ended, so it cannot be continued`)
    if (prior.stage === 'dispose') throw new Error(`Worker '${priorRef}' did not confirm cleanup, so it cannot be continued`)
    const nativeSessionId = this.workerNativeSessionFrom(projection, prior)
    if (nativeSessionId === undefined) {
      throw new Error(`Worker '${priorRef}' has no native session in its continuation chain to resume`)
    }
    if (prior.initiatedBy !== execution.initiatedBy || prior.projectRef !== execution.projectRef
      || prior.threadRef !== execution.threadRef || prior.taskRef !== execution.taskRef
      || prior.engine !== execution.engine || prior.cwd !== execution.cwd) {
      throw new Error(`Worker '${execution.workerRef}' changed the binding of Worker '${priorRef}'`)
    }
    for (const existing of projection.workerExecutions.values()) {
      if (existing.continuedFrom === priorRef) {
        throw new Error(`Worker '${priorRef}' already has continuation '${existing.workerRef}'`)
      }
    }
    for (const existing of projection.workerExecutions.values()) {
      if (existing.state !== 'running') continue
      if (this.workerNativeSessionFrom(projection, existing) === nativeSessionId) {
        throw new Error(`native session '${nativeSessionId}' already has a running Worker: ${existing.workerRef}`)
      }
    }
  }

  /** Resolve a chain's native session from the terminal predecessor that recorded it. */
  private workerNativeSessionFrom(projection: Projection, start: AgentTeamWorkerExecution): string | undefined {
    let current: AgentTeamWorkerExecution | undefined = start
    const seen = new Set<AgentTeamWorkerRef>()
    while (current !== undefined && !seen.has(current.workerRef)) {
      if (current.nativeSessionId !== undefined) return current.nativeSessionId
      seen.add(current.workerRef)
      current = current.continuedFrom === undefined ? undefined : projection.workerExecutions.get(current.continuedFrom)
    }
    return undefined
  }

  /** Every complete native-record anchor in a continuation chain, direct predecessor first. */
  private workerResumeAnchorsFrom(projection: Projection,
    start: AgentTeamWorkerExecution): readonly WorkerResumeAnchor[] {
    const anchors: WorkerResumeAnchor[] = []
    let current: AgentTeamWorkerExecution | undefined = start
    const seen = new Set<AgentTeamWorkerRef>()
    while (current !== undefined && !seen.has(current.workerRef)) {
      seen.add(current.workerRef)
      if (current.nativeSessionId !== undefined && current.nativeStorage !== undefined) {
        anchors.push(Object.freeze({
          nativeSessionId: current.nativeSessionId,
          nativeStorage: current.nativeStorage,
          ...(current.nativeTurnId === undefined ? {} : { nativeTurnId: current.nativeTurnId }),
          ...(current.nativeTurnIds === undefined ? {} : { nativeTurnIds: current.nativeTurnIds }),
          ...(current.nativeInputIds === undefined ? {} : { nativeInputIds: current.nativeInputIds }),
        }))
      }
      current = current.continuedFrom === undefined ? undefined : projection.workerExecutions.get(current.continuedFrom)
    }
    return Object.freeze(anchors)
  }

  /** A resumed execution may settle only against the native conversation its chain started with. */
  private assertWorkerSettlementFrom(projection: Projection, prior: AgentTeamWorkerExecution,
    settlement: Omit<AgentTeamWorkerSettlement, 'settledAt'>): void {
    if (prior.continuedFrom === undefined) return
    const expected = this.workerNativeSessionFrom(projection, prior)
    // A continuation can fail before resume opens a native session. That ending
    // has no session identity to compare; once one is present it must be the
    // conversation the chain started with.
    if (settlement.nativeSessionId === undefined) return
    if (expected !== settlement.nativeSessionId) {
      throw new Error(`Worker '${prior.workerRef}' resumed native session '${expected ?? 'none'}', not `
        + `'${settlement.nativeSessionId ?? 'none'}'`)
    }
  }

  /**
   * Validate an admission against the receiving execution. A live steer names
   * an execution the ledger already holds; a continuation admission may name a
   * not-yet-recorded execution and therefore proves its ownership through the
   * source it resumes.
   */
  private workerSteerReceivingExecution(request: Omit<AgentTeamWorkerSteerAdmissionWrite, 'actor'>,
    projection: Projection): AgentTeamWorkerExecution | undefined {
    const source = request.continuedFrom === undefined
      ? undefined : projection.workerExecutions.get(request.continuedFrom)
    const target = projection.workerExecutions.get(request.workerRef)
    if (request.continuedFrom === undefined) {
      if (target === undefined) throw new Error(`Worker '${request.workerRef}' was never recorded by this Team`)
      const project = projection.projects.get(target.projectRef)
      if (project === undefined || project.workspaceId !== request.workspaceId) throw new Error('Worker steer Workspace does not own its execution')
      if (target.initiatedBy !== request.initiatedBy) throw new Error('a Worker steer belongs to the run initiator')
      return target
    }
    if (source === undefined) throw new Error(`Worker '${request.continuedFrom}' was never recorded by this Team`)
    if (source.state === 'running') throw new Error(`Worker '${source.workerRef}' has not ended, so it cannot be continued by a steer`)
    if (source.initiatedBy !== request.initiatedBy) throw new Error('a Worker steer belongs to the run initiator')
    const project = projection.projects.get(source.projectRef)
    if (project === undefined || project.workspaceId !== request.workspaceId) throw new Error('Worker steer Workspace does not own its execution')
    if (target !== undefined) {
      if (target.continuedFrom !== request.continuedFrom || target.initiatedBy !== request.initiatedBy
        || target.projectRef !== source.projectRef || target.engine !== source.engine) {
        throw new Error('a continued Worker steer names a different execution')
      }
    }
    return target
  }

  /** Resolve and validate the canonical request an alias joins. */
  private workerSteerAliasTarget(request: Omit<AgentTeamWorkerSteerAdmissionWrite, 'actor'>,
    projection: Projection): AgentTeamWorkerSteerAdmission {
    const target = request.aliasOf === undefined ? undefined : projection.workerSteerRequests.get(request.aliasOf)
    if (target === undefined) throw new Error(`Worker steer alias '${request.aliasOf}' was never admitted`)
    if (target.aliasOf !== undefined) throw new Error('a Worker steer alias must name a canonical request')
    if (target.workerRef !== request.workerRef || target.instruction !== request.instruction
      || target.initiatedBy !== request.initiatedBy || target.continuedFrom !== request.continuedFrom
      || target.workspaceId !== request.workspaceId) {
      throw new Error('a Worker steer alias must repeat its canonical request exactly')
    }
    return target
  }

  private workerSteerCanonicalAdmissionsFor(request: Pick<AgentTeamWorkerSteerAdmissionWrite,
    'workerRef' | 'instruction' | 'initiatedBy'>, projection: Projection): readonly AgentTeamWorkerSteerAdmission[] {
    return [...projection.workerSteerRequests.values()].filter(admission => admission.aliasOf === undefined
      && admission.workerRef === request.workerRef && admission.instruction === request.instruction
      && admission.initiatedBy === request.initiatedBy)
  }

  private workerSteerAdmissionOf(operation: AgentTeamWorkerSteerAdmittedOperation): AgentTeamWorkerSteerAdmission {
    return Object.freeze({
      kind: 'admitted' as const,
      requestId: operation.data.requestId,
      operationId: operation.operationId,
      workspaceId: operation.data.workspaceId,
      workerRef: operation.data.workerRef,
      instruction: operation.data.instruction,
      initiatedBy: operation.data.initiatedBy,
      ...(operation.data.continuedFrom === undefined ? {} : { continuedFrom: operation.data.continuedFrom }),
      ...(operation.data.aliasOf === undefined ? {} : { aliasOf: operation.data.aliasOf }),
    })
  }

  private workerSteerOutcomeOfOperation(operation: AgentTeamWorkerSteerRecordedOperation): AgentTeamWorkerSteerStoredOutcome {
    return operation.data.outcome
  }

  private freezeWorkerSteerOutcome(outcome: AgentTeamWorkerSteerStoredOutcome): AgentTeamWorkerSteerStoredOutcome {
    if (outcome.kind === 'submitted') return Object.freeze({ kind: 'submitted' as const,
      result: Object.freeze({ ...outcome.result }) })
    return Object.freeze({ kind: outcome.kind, refusal: Object.freeze({ ...outcome.refusal }) })
  }

  private assertWorkerSteerOutcome(admission: AgentTeamWorkerSteerAdmission,
    outcome: AgentTeamWorkerSteerStoredOutcome, projection: Projection): void {
    if (outcome.kind !== 'submitted') {
      if (outcome.refusal.code.trim() === '' || outcome.refusal.message.trim() === '') {
        throw new Error('invalid Worker steer refusal')
      }
      return
    }
    const { result } = outcome
    if (result.workerRef !== admission.workerRef) throw new Error('Worker steer result names another execution')
    const execution = projection.workerExecutions.get(admission.workerRef)
    if (admission.continuedFrom === undefined) {
      if (execution === undefined || execution.engine !== result.engine || result.state !== 'submitted'
        || result.continuedFrom !== undefined) throw new Error('invalid submitted Worker steer result')
      return
    }
    const source = projection.workerExecutions.get(admission.continuedFrom)
    if (source === undefined || result.state !== 'started' || result.continuedFrom !== admission.continuedFrom
      || result.engine !== source.engine) throw new Error('invalid started Worker steer result')
    if (execution !== undefined && (execution.continuedFrom !== admission.continuedFrom
      || execution.engine !== result.engine)) throw new Error('started Worker steer result names another execution')
  }

  private assertSameWorkerSteerAdmission(existing: AgentTeamWorkerSteerAdmission,
    request: AgentTeamWorkerSteerAdmissionWrite): void {
    const same = existing.requestId === request.requestId
      && existing.workspaceId === request.workspaceId
      && existing.workerRef === request.workerRef
      && existing.instruction === request.instruction
      && existing.initiatedBy === request.initiatedBy
      && existing.continuedFrom === request.continuedFrom
      && existing.aliasOf === request.aliasOf
    if (!same) this.throwRequestCollision(request.requestId)
  }

  private workerStartedRecorded(operation: AgentTeamOperation): AgentTeamWorkerStartedRecorded {
    if (operation.kind !== 'team/worker-started') throw new Error('not a Worker start record')
    return Object.freeze({ receipt: this.receipt(operation), execution: operation.data.execution,
      ...(operation.data.activity === undefined ? {} : { activity: operation.data.activity }) })
  }

  private workerSettledRecorded(operation: AgentTeamOperation): AgentTeamWorkerSettledRecorded {
    if (operation.kind !== 'team/worker-settled') throw new Error('not a Worker settlement record')
    const { workerRef, state, settledAt } = operation.data.execution
    return Object.freeze({ receipt: this.receipt(operation), workerRef, state, settledAt,
      ...(operation.data.activity === undefined ? {} : { activity: operation.data.activity }) })
  }

  private assertSameWorkerStart(existing: AgentTeamOperation, request: AgentTeamWorkerStartWrite): void {
    const expected = { ...request.execution, startedAt: existing.occurredAt }
    if (existing.kind !== 'team/worker-started' || !isDeepStrictEqual(existing.data.execution, expected)) {
      this.throwRequestCollision(request.requestId)
    }
  }

  private assertSameWorkerSettle(existing: AgentTeamOperation, request: AgentTeamWorkerSettleWrite): void {
    const expected = { ...request.settlement, settledAt: existing.occurredAt }
    if (existing.kind !== 'team/worker-settled' || !isDeepStrictEqual(existing.data.execution, expected)) {
      this.throwRequestCollision(request.requestId)
    }
  }

  // ── Project subscriptions ─────────────────────────────────────────────────

  /** Every subscription, deleted ones included: a ref stays resolvable after the terminal state. */
  subscriptions(): readonly AgentTeamSubscription[] {
    return Object.freeze([...this.state.subscriptions.values()])
  }

  /** One Project's subscriptions in creation order. */
  subscriptionsOfProject(projectRef: AgentTeamProjectRef): readonly AgentTeamSubscription[] {
    return Object.freeze((this.state.subscriptionsByProject.get(projectRef) ?? [])
      .flatMap(subscriptionRef => {
        const subscription = this.state.subscriptions.get(subscriptionRef)
        return subscription === undefined ? [] : [subscription]
      }))
  }

  subscription(subscriptionRef: AgentTeamSubscriptionRef): AgentTeamSubscription | undefined {
    return this.state.subscriptions.get(subscriptionRef)
  }

  subscriptionResumeSequence(subscriptionRef: AgentTeamSubscriptionRef): number {
    return this.state.subscriptionResumeSequences.get(subscriptionRef) ?? 0
  }

  /**
   * The subscription a posted token's address names, or `undefined`: a reset, a dropped
   * trigger or a deletion leave the old token naming nothing. The scan is constant-time
   * over every armed subscription and not a hash index, so the search tells nothing.
   */
  subscriptionByWebhookToken(token: string): AgentTeamSubscription | undefined {
    const hash = webhookTokenHash(token)
    for (const subscription of this.state.subscriptions.values()) {
      const arm = subscription.webhook
      if (arm !== undefined && sameWebhookTokenHash(arm.tokenHash, hash)) return subscription
    }
    return undefined
  }

  /** The ids one subscription must never publish again: its baseline plus everything it accepted. */
  subscriptionKnownIds(subscriptionRef: AgentTeamSubscriptionRef): ReadonlySet<string> {
    const known = new Set(this.state.subscriptionBaselines.get(subscriptionRef) ?? [])
    for (const entry of this.state.subscriptionEvents.get(subscriptionRef) ?? []) known.add(entry.event.id)
    return known
  }

  /** Accepted events still waiting for publication, oldest first — the queue a publisher drains. */
  pendingSubscriptionEvents(subscriptionRef: AgentTeamSubscriptionRef): readonly AgentTeamSubscriptionEventAccepted[] {
    return Object.freeze((this.state.subscriptionEvents.get(subscriptionRef) ?? []).filter(entry => entry.publishedSequence === undefined))
  }

  /** Every accepted event of one subscription in accept order, published ones included. */
  subscriptionEvents(subscriptionRef: AgentTeamSubscriptionRef): readonly AgentTeamSubscriptionEventAccepted[] {
    return Object.freeze([...(this.state.subscriptionEvents.get(subscriptionRef) ?? [])])
  }

  /** Durable creation of one subscription, with the ids its trial run asked to ignore. */
  createSubscription(request: AgentTeamAuthorizedCreateSubscriptionRequest,
    requestIntent?: AgentTeamCreateSubscriptionRequestIntent): Promise<AgentTeamLedgerResult<AgentTeamSubscriptionChangeResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        if (requestIntent !== undefined && existing.data !== undefined && 'request' in existing.data
          && existing.data.request !== undefined && !isDeepStrictEqual(existing.data.request, requestIntent)) {
          this.throwRequestCollision(existing.requestId)
        }
        this.assertSameSubscriptionWrite(existing, request)
        return this.resolved(this.subscriptionChangeOf(existing))
      }
      this.activeProject(request.projectRef, request.workspaceId)
      this.requireProjectOwnerActor(request.actor, request.projectRef)
      const problem = subscriptionDefinitionProblem(request)
      if (problem !== undefined) throw new Error(`this subscription cannot be created: ${problem}`)
      const baselineProblem = subscriptionIdsProblem(request.baselineIds)
      if (baselineProblem !== undefined) throw new Error(`this subscription cannot be created: ${baselineProblem}`)
      const createdBy = this.actorMemberOf(request.actor)
      const notifyProblem = this.subscriptionNotifyProblem(request.projectRef, request.notify)
      if (notifyProblem !== undefined) throw new Error(`this subscription cannot be created: ${notifyProblem}`)
      const notify = this.subscriptionNotifyOf(request.notify, createdBy)
      const live = this.subscriptionsOfProject(request.projectRef).filter(entry => entry.state !== 'deleted')
      if (live.length >= SUBSCRIPTION_MAX_PER_PROJECT) {
        throw new Error(`Project '${request.projectRef}' already has ${SUBSCRIPTION_MAX_PER_PROJECT} subscriptions`)
      }
      const sequence = this.nextSequence()
      const base = this.operationBase({ requestId: request.requestId, actor: request.actor }, sequence)
      const armed = this.armedWebhook(undefined, request.triggers, base.occurredAt)
      const subscription: AgentTeamSubscription = Object.freeze({
        subscriptionRef: this.ref('subscription') as AgentTeamSubscriptionRef,
        projectRef: request.projectRef,
        name: request.name,
        triggers: freezeSubscriptionTriggers(request.triggers),
        script: Object.freeze({ ...request.script }),
        credentials: freezeSubscriptionCredentials(request.credentials),
        revision: 1,
        state: 'active',
        ...(armed.webhook === undefined ? {} : { webhook: armed.webhook }),
        createdBy,
        notify,
        createdAt: base.occurredAt,
      })
      const activity = this.subscriptionActivity(subscription, 'subscription-created', request.actor, sequence, base.occurredAt)
      const operation: AgentTeamSubscriptionCreatedOperation = Object.freeze({ ...base, kind: 'team/subscription-created',
        data: Object.freeze({ workspaceId: request.workspaceId, subscription, activity, baselineIds: Object.freeze([...request.baselineIds]),
          ...(requestIntent === undefined ? {} : { request: Object.freeze({ ...requestIntent,
            scriptSource: Object.freeze({ ...requestIntent.scriptSource }) }) }) }) })
      return this.commitOperation(operation, () => this.subscriptionChangeOf(operation, armed.token))
    })
  }

  /** Replace the editable parts of one subscription; every edit is a new revision. */
  updateSubscription(request: AgentTeamAuthorizedUpdateSubscriptionRequest,
    requestIntent?: AgentTeamSubscriptionRequestIntent): Promise<AgentTeamLedgerResult<AgentTeamSubscriptionChangeResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        if (requestIntent !== undefined && existing.data !== undefined && 'request' in existing.data
          && existing.data.request !== undefined && !isDeepStrictEqual(existing.data.request, requestIntent)) {
          this.throwRequestCollision(existing.requestId)
        }
        this.assertSameSubscriptionWrite(existing, request)
        return this.resolved(this.subscriptionChangeOf(existing))
      }
      const prior = this.ownedSubscriptionAtRevision(request)
      const problem = subscriptionDefinitionProblem(request)
      if (problem !== undefined) throw new Error(`this update cannot be stored: ${problem}`)
      const notifyProblem = request.notify === undefined
        ? undefined : this.subscriptionNotifyProblem(request.projectRef, request.notify)
      if (notifyProblem !== undefined) throw new Error(`this update cannot be stored: ${notifyProblem}`)
      const notify = request.notify === undefined ? prior.notify : this.subscriptionNotifyOf(request.notify, prior.createdBy)
      const sequence = this.nextSequence()
      const base = this.operationBase({ requestId: request.requestId, actor: request.actor }, sequence)
      const armed = this.armedWebhook(prior.webhook, request.triggers, base.occurredAt)
      const subscription: AgentTeamSubscription = Object.freeze({
        ...prior,
        name: request.name,
        triggers: freezeSubscriptionTriggers(request.triggers),
        script: Object.freeze({ ...request.script }),
        credentials: freezeSubscriptionCredentials(request.credentials),
        revision: prior.revision + 1,
        webhook: armed.webhook,
        notify,
      })
      const activity = this.subscriptionActivity(subscription, 'subscription-updated', request.actor, sequence, base.occurredAt)
      const operation: AgentTeamSubscriptionUpdatedOperation = Object.freeze({ ...base, kind: 'team/subscription-updated',
        data: Object.freeze({ workspaceId: request.workspaceId, subscription, previousRevision: prior.revision, activity,
          ...(requestIntent === undefined ? {} : { request: Object.freeze({ ...requestIntent,
            scriptSource: Object.freeze({ ...requestIntent.scriptSource }) }) }) }) })
      return this.commitOperation(operation, () => this.subscriptionChangeOf(operation, armed.token))
    })
  }

  pauseSubscription(request: AgentTeamAuthorizedPauseSubscriptionRequest): Promise<AgentTeamLedgerResult<AgentTeamSubscriptionChangeResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameSubscriptionWrite(existing, request)
        return this.resolved(this.subscriptionChangeOf(existing))
      }
      if (request.actor.kind === 'host' && request.reason !== 'failures') throw new Error('only the failures a run reported may pause a subscription without an owner')
      const prior = this.ownedSubscriptionAtRevision(request, { hostMayPause: true })
      if (prior.state !== 'active') throw new Error(`subscription '${prior.subscriptionRef}' is already ${prior.state === 'deleted' ? 'deleted' : 'paused'}`)
      const subscription: AgentTeamSubscription = Object.freeze({ ...prior, state: 'paused', pausedReason: request.reason })
      return this.commitSubscriptionState('team/subscription-paused', request, subscription, 'subscription-paused', request.reason)
    })
  }

  resumeSubscription(request: AgentTeamAuthorizedSubscriptionStateRequest): Promise<AgentTeamLedgerResult<AgentTeamSubscriptionChangeResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameSubscriptionWrite(existing, request)
        return this.resolved(this.subscriptionChangeOf(existing))
      }
      const prior = this.ownedSubscriptionAtRevision(request)
      if (prior.state !== 'paused') throw new Error(`subscription '${prior.subscriptionRef}' is not paused`)
      const subscription: AgentTeamSubscription = Object.freeze({ ...prior, state: 'active', pausedReason: undefined })
      return this.commitSubscriptionState('team/subscription-resumed', request, subscription, 'subscription-resumed')
    })
  }

  deleteSubscription(request: AgentTeamAuthorizedSubscriptionStateRequest): Promise<AgentTeamLedgerResult<AgentTeamSubscriptionChangeResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameSubscriptionWrite(existing, request)
        return this.resolved(this.subscriptionChangeOf(existing))
      }
      const prior = this.ownedSubscriptionAtRevision(request)
      const subscription: AgentTeamSubscription = Object.freeze({ ...prior, state: 'deleted', pausedReason: undefined })
      return this.commitSubscriptionState('team/subscription-deleted', request, subscription, 'subscription-deleted')
    })
  }

  /**
   * Replace one subscription's webhook address. Like pause it is a state transition, so
   * the revision does not move: accepted deliveries keep their version and only the old
   * address stops resolving. The new token is returned once, never stored in the clear.
   */
  resetSubscriptionWebhook(request: AgentTeamAuthorizedSubscriptionStateRequest): Promise<AgentTeamLedgerResult<AgentTeamSubscriptionChangeResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameSubscriptionWrite(existing, request)
        return this.resolved(this.subscriptionChangeOf(existing))
      }
      const prior = this.ownedSubscriptionAtRevision(request)
      const armed = prior.webhook
      if (armed === undefined) {
        throw new Error(`subscription '${prior.subscriptionRef}' has no webhook address to reset; enable the webhook trigger first`)
      }
      const sequence = this.nextSequence()
      const base = this.operationBase({ requestId: request.requestId, actor: request.actor }, sequence)
      const token = this.createWebhookToken()
      const subscription: AgentTeamSubscription = Object.freeze({ ...prior,
        webhook: Object.freeze({ tokenHash: webhookTokenHash(token), generation: armed.generation + 1, armedAt: base.occurredAt }) })
      const activity = this.subscriptionActivity(subscription, 'subscription-webhook-reset', request.actor, sequence, base.occurredAt)
      const operation: AgentTeamSubscriptionWebhookResetOperation = Object.freeze({ ...base, kind: 'team/subscription-webhook-reset',
        data: Object.freeze({ workspaceId: request.workspaceId, subscription, previousGeneration: armed.generation, activity }) })
      return this.commitOperation(operation, () => this.subscriptionChangeOf(operation, token))
    })
  }

  /** Append ids to the deduplication waterline; nothing already recorded is removed. */
  baselineSubscription(request: AgentTeamAuthorizedBaselineSubscriptionRequest): Promise<AgentTeamLedgerResult<AgentTeamOperationReceipt>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameSubscriptionWrite(existing, request)
        return this.resolved(this.receipt(existing))
      }
      const prior = this.ownedSubscription(request, request.subscriptionRef)
      const problem = subscriptionIdsProblem(request.ids)
      if (problem !== undefined) throw new Error(`this baseline cannot be stored: ${problem}`)
      if (request.ids.length === 0) throw new Error('a baseline needs at least one id to ignore')
      const known = this.subscriptionKnownIds(prior.subscriptionRef)
      const repeated = request.ids.find(id => known.has(id))
      if (repeated !== undefined) throw new Error(`id '${repeated}' is already known to this subscription; a baseline only appends`)
      const operation: AgentTeamSubscriptionBaselineOperation = Object.freeze({
        ...this.operationBase({ requestId: request.requestId, actor: request.actor }, this.nextSequence()),
        kind: 'team/subscription-baseline',
        data: Object.freeze({ workspaceId: request.workspaceId, projectRef: prior.projectRef,
          subscriptionRef: prior.subscriptionRef, ids: Object.freeze([...request.ids]) }),
      })
      return this.commitOperation(operation, () => this.receipt(operation))
    })
  }

  /**
   * Accept one run's validated output as durable facts. Deduplication and the
   * backlog ceiling are rechecked here, against the projection rather than the
   * caller's view: two runs that finish together must not both cross 500.
   */
  acceptSubscriptionEvents(request: AgentTeamAcceptSubscriptionEventsRequest): Promise<AgentTeamLedgerResult<AgentTeamSubscriptionAcceptResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameSubscriptionWrite(existing, request)
        return this.resolved(this.subscriptionAcceptOf(existing))
      }
      this.activeProject(request.projectRef, request.workspaceId)
      const subscription = this.state.subscriptions.get(request.subscriptionRef)
      if (subscription === undefined || subscription.projectRef !== request.projectRef) {
        throw new Error(`subscription '${request.subscriptionRef}' does not belong to Project '${request.projectRef}'`)
      }
      if (subscription.state === 'deleted') throw new Error(`subscription '${subscription.subscriptionRef}' is deleted (subscription_deleted)`)
      if (request.subscriptionRevision < 1 || request.subscriptionRevision > subscription.revision) {
        throw new Error(`run revision ${request.subscriptionRevision} is not a revision of '${subscription.subscriptionRef}' (current ${subscription.revision})`)
      }
      if (!isScriptHash(request.scriptHash)) throw new Error('a run must name the script hash it executed')
      const ranRevision = this.state.subscriptionScriptHistory.get(subscription.subscriptionRef)?.get(request.subscriptionRevision)
      if (ranRevision !== request.scriptHash) {
        throw new Error(`run revision ${request.subscriptionRevision} of '${subscription.subscriptionRef}' ran script '${request.scriptHash}', `
          + `which is not the script that revision carries (subscription_script_mismatch)`)
      }
      const pending = this.pendingSubscriptionEvents(subscription.subscriptionRef).length
      if (pending + request.events.length > SUBSCRIPTION_PENDING_MAX) {
        throw new Error(`this run would leave ${pending + request.events.length} unpublished events for '${subscription.subscriptionRef}'; the ceiling is ${SUBSCRIPTION_PENDING_MAX} (subscription_backlog_full)`)
      }
      const known = this.subscriptionKnownIds(subscription.subscriptionRef)
      const problem = subscriptionRunEventsProblem(request.events, known)
      if (problem !== undefined) throw new Error(`this run cannot be accepted: ${problem}`)
      const operation: AgentTeamSubscriptionEventsAcceptedOperation = Object.freeze({
        ...this.operationBase({ requestId: request.requestId, actor: request.actor }, this.nextSequence()),
        kind: 'team/subscription-events-accepted',
        data: Object.freeze({ workspaceId: request.workspaceId, projectRef: request.projectRef, subscriptionRef: subscription.subscriptionRef,
          subscriptionRevision: request.subscriptionRevision, scriptHash: request.scriptHash, events: Object.freeze(request.events.map(event => Object.freeze({ ...event }))) }),
      })
      return this.commitOperation(operation, () => this.subscriptionAcceptOf(operation))
    })
  }

  /**
   * Publish one accepted event. The recipients are frozen here, at the publish
   * commit: the subscription's own `notify` set, minus anyone who has left the
   * Project since. Ownership never substitutes for it — an event is addressed
   * intelligence, so a subscription whose recipients are all gone reaches nobody.
   */
  publishSubscriptionEvent(request: AgentTeamPublishSubscriptionEventRequest): Promise<AgentTeamLedgerResult<AgentTeamSubscriptionPublishResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameSubscriptionWrite(existing, request)
        return this.resolved(this.subscriptionPublishOf(existing))
      }
      this.activeProject(request.projectRef, request.workspaceId)
      const subscription = this.state.subscriptions.get(request.subscriptionRef)
      if (subscription === undefined || subscription.projectRef !== request.projectRef) {
        throw new Error(`subscription '${request.subscriptionRef}' does not belong to Project '${request.projectRef}'`)
      }
      if (subscription.state === 'deleted') throw new Error(`subscription '${subscription.subscriptionRef}' is deleted (subscription_deleted)`)
      const accepted = (this.state.subscriptionEvents.get(subscription.subscriptionRef) ?? [])
        .find(entry => entry.acceptedSequence === request.acceptedSequence && entry.event.id === request.eventId)
      if (accepted === undefined) throw new Error(`event '${request.eventId}' was never accepted by '${subscription.subscriptionRef}'`)
      if (accepted.publishedSequence !== undefined) throw new Error(`event '${request.eventId}' was already published`)
      const sequence = this.nextSequence()
      const eventRef = `event:${sequence}` as AgentTeamSubscriptionEventRef
      const markers = this.state.rulesVersion >= 5
        ? subscription.notify
          .filter(memberId => this.notifyRecipientIsLive(subscription.projectRef, memberId))
          .map(memberId => Object.freeze({ memberId, projectRef: subscription.projectRef, eventRef, sequence }))
        : [AGENT_TEAM_HUMAN_MEMBER_ID, ...this.projectOwnerIds(subscription.projectRef)]
          .map(memberId => Object.freeze({ memberId, projectRef: subscription.projectRef, eventRef, sequence }))
      const operation: AgentTeamSubscriptionEventPublishedOperation = Object.freeze({
        ...this.operationBase({ requestId: request.requestId, actor: request.actor }, sequence),
        kind: 'team/subscription-event-published',
        data: Object.freeze({ workspaceId: request.workspaceId, projectRef: subscription.projectRef,
          subscriptionRef: subscription.subscriptionRef, subscriptionName: subscription.name,
          acceptedSequence: accepted.acceptedSequence, eventId: accepted.event.id,
          inbox: this.inboxDelta([], [], [], [], [], [], markers) }),
      })
      return this.commitOperation(operation, () => this.subscriptionPublishOf(operation))
    })
  }

  private async commitSubscriptionState<K extends 'team/subscription-paused' | 'team/subscription-resumed' | 'team/subscription-deleted'>(
    kind: K,
    request: AgentTeamAuthorizedPauseSubscriptionRequest | AgentTeamAuthorizedSubscriptionStateRequest,
    subscription: AgentTeamSubscription,
    activityKind: AgentTeamSubscriptionActivity['kind'],
    reason?: 'manual' | 'failures',
  ): Promise<AgentTeamLedgerResult<AgentTeamSubscriptionChangeResult>> {
    const sequence = this.nextSequence()
    const base = this.operationBase({ requestId: request.requestId, actor: request.actor }, sequence)
    const activity = this.subscriptionActivity(subscription, activityKind, request.actor, sequence, base.occurredAt, reason)
    // The Host's own pause is the one lifecycle line nobody asked for: it
    // carries a marker per owner, the Human and the unfollowed included, so the
    // news reaches them the way a published event does.
    const inbox = reason === 'failures'
      ? this.inboxDelta([], [], [], [], [], [], [AGENT_TEAM_HUMAN_MEMBER_ID, ...this.projectOwnerIds(subscription.projectRef)]
        .map(memberId => Object.freeze({ memberId, projectRef: subscription.projectRef, activityRef: activity.activityRef, sequence })))
      : undefined
    const operation = Object.freeze({ ...base, kind,
      data: Object.freeze({ workspaceId: request.workspaceId, subscription, activity, ...(inbox === undefined ? {} : { inbox }) }) }) as AgentTeamSubscriptionPausedOperation
      | AgentTeamSubscriptionResumedOperation | AgentTeamSubscriptionDeletedOperation
    return this.commitOperation(operation, () => this.subscriptionChangeOf(operation))
  }

  private subscriptionActivity(subscription: AgentTeamSubscription, kind: AgentTeamSubscriptionActivity['kind'],
    actor: AgentTeamActor, sequence: number, occurredAt: string, reason?: 'manual' | 'failures'): AgentTeamSubscriptionActivity {
    return Object.freeze({ activityRef: this.ref('activity') as AgentTeamActivityRef, projectRef: subscription.projectRef,
      kind, subscriptionRef: subscription.subscriptionRef, subscriptionName: subscription.name, revision: subscription.revision,
      ...(reason === undefined ? {} : { reason }), ...(actor.kind === 'host' ? {} : { actor: actor.memberId }), sequence, occurredAt })
  }

  private activeProject(projectRef: AgentTeamProjectRef, workspaceId: WorkspaceId): AgentTeamProject {
    const project = this.state.projects.get(projectRef)
    if (project === undefined || project.workspaceId !== workspaceId) {
      throw new Error(`Project '${projectRef}' is not in Workspace '${workspaceId}'`)
    }
    if (project.state !== 'active') throw new Error(`Project '${projectRef}' is archived; its subscriptions cannot change`)
    return project
  }

  /**
   * Resolve one subscription its caller may edit: same Project, not deleted,
   * and the caller owns that Project. Only the Host's own automatic pause may
   * act without an owner behind it.
   */
  private ownedSubscription(request: { readonly projectRef: AgentTeamProjectRef; readonly actor: AgentTeamActor },
    subscriptionRef: AgentTeamSubscriptionRef, options?: { readonly hostMayPause?: boolean }): AgentTeamSubscription {
    if (request.actor.kind === 'host') {
      if (options?.hostMayPause !== true) throw new Error('a subscription write needs a Human or Agent Member actor')
    } else {
      this.requireProjectOwnerActor(request.actor, request.projectRef)
    }
    const subscription = this.state.subscriptions.get(subscriptionRef)
    if (subscription === undefined || subscription.projectRef !== request.projectRef) {
      throw new Error(`subscription '${subscriptionRef}' does not belong to Project '${request.projectRef}'`)
    }
    if (subscription.state === 'deleted') throw new Error(`subscription '${subscriptionRef}' is deleted (subscription_deleted)`)
    return this.subscriptionCarriedForward(subscription)
  }

  /**
   * The prior subscription as a write may store it again. Every lifecycle
   * record copies the whole subscription forward, and replay requires each
   * stored recipient to belong to the Project at its own commit, so an address
   * that can no longer receive is dropped here — at the write, never tolerated
   * in validation, which would let a real corruption through with it.
   */
  private subscriptionCarriedForward(subscription: AgentTeamSubscription): AgentTeamSubscription {
    const live = subscription.notify.filter(memberId => this.notifyRecipientIsLive(subscription.projectRef, memberId))
    if (live.length === subscription.notify.length) return subscription
    return Object.freeze({ ...subscription, notify: Object.freeze(live) })
  }

  private ownedSubscriptionAtRevision(request: AgentTeamAuthorizedSubscriptionStateRequest,
    options?: { readonly hostMayPause?: boolean }): AgentTeamSubscription {
    const prior = this.ownedSubscription(request, request.subscriptionRef, options)
    if (prior.revision !== request.expectedRevision) throw new Error(this.subscriptionStaleRevision(prior, request.expectedRevision))
    return prior
  }

  private subscriptionStaleRevision(prior: AgentTeamSubscription, expected: number): string {
    return `subscription '${prior.subscriptionRef}' is at revision ${prior.revision}, not ${expected} (stale_revision)`
  }

  private actorMemberOf(actor: AgentTeamActor): AgentTeamMemberId {
    if (actor.kind === 'host') throw new Error('a subscription write needs a Human or Agent Member actor')
    return actor.memberId
  }

  /**
   * The webhook arm a write leaves behind. Enabling mints a token the caller receives
   * once; an edit that keeps the trigger keeps the address, so only a reset or dropping
   * the trigger moves it. `generation` counts addresses armed under this trigger, so two
   * resets stay distinguishable without either token.
   */
  private armedWebhook(prior: SubscriptionWebhookArm | undefined, triggers: SubscriptionTriggers, armedAt: string):
  { readonly webhook?: SubscriptionWebhookArm; readonly token?: string } {
    if (triggers.webhook !== true) return {}
    if (prior !== undefined) return { webhook: prior }
    const token = this.createWebhookToken()
    return { token, webhook: Object.freeze({ tokenHash: webhookTokenHash(token), generation: 1, armedAt }) }
  }

  private subscriptionChangeOf(operation: AgentTeamOperation, webhookToken?: string): AgentTeamSubscriptionChangeResult {
    if (operation.kind !== 'team/subscription-created' && operation.kind !== 'team/subscription-updated'
      && operation.kind !== 'team/subscription-paused' && operation.kind !== 'team/subscription-resumed'
      && operation.kind !== 'team/subscription-deleted' && operation.kind !== 'team/subscription-webhook-reset') {
      throw new Error(`operation ${operation.kind} is not a subscription write`)
    }
    return Object.freeze({ receipt: this.receipt(operation), subscription: operation.data.subscription, activity: operation.data.activity,
      ...(webhookToken === undefined ? {} : { webhookToken }) })
  }

  private subscriptionAcceptOf(operation: AgentTeamOperation): AgentTeamSubscriptionAcceptResult {
    if (operation.kind !== 'team/subscription-events-accepted') throw new Error(`operation ${operation.kind} is not an event acceptance`)
    const accepted = (this.state.subscriptionEvents.get(operation.data.subscriptionRef) ?? [])
      .filter(entry => entry.acceptedSequence === operation.sequence)
    return Object.freeze({ receipt: this.receipt(operation), subscriptionRef: operation.data.subscriptionRef, accepted: Object.freeze(accepted) })
  }

  private subscriptionPublishOf(operation: AgentTeamOperation): AgentTeamSubscriptionPublishResult {
    if (operation.kind !== 'team/subscription-event-published') throw new Error(`operation ${operation.kind} is not an event publication`)
    const accepted = (this.state.subscriptionEvents.get(operation.data.subscriptionRef) ?? [])
      .find(entry => entry.acceptedSequence === operation.data.acceptedSequence && entry.event.id === operation.data.eventId)
    if (accepted === undefined) throw new Error('a published event lost its acceptance')
    return Object.freeze({ receipt: this.receipt(operation), published: Object.freeze({
      eventRef: `event:${operation.sequence}` as AgentTeamSubscriptionEventRef,
      projectRef: operation.data.projectRef, subscriptionRef: operation.data.subscriptionRef,
      subscriptionName: operation.data.subscriptionName, event: accepted.event,
      acceptedSequence: accepted.acceptedSequence, sequence: operation.sequence, occurredAt: operation.occurredAt }) })
  }

  /**
   * A retry under the same request id must be the same write. The stored
   * operation is the only durable copy of what the first call asked for, so
   * every field the caller supplied is compared against it — a second call that
   * only renames the target, moves the revision it expects, or names other
   * event ids is a collision, not a resolved retry.
   */
  /**
   * The write a request id already committed, so its Remote retry can answer
   * from the ledger without running the script again. A create's baseline came
   * from its trial, which a retry must not re-run, so the committed baseline
   * stands and every other field is still compared.
   */
  subscriptionWriteReplay(request: AgentTeamAuthorizedSubscriptionWrite | AgentTeamSubscriptionWriteReplayRequest): AgentTeamSubscriptionWriteReplay | undefined {
    const existing = this.state.byRequest.get(request.requestId)
    if (existing === undefined) return undefined
    if ('kind' in request && (request.kind === 'create' || request.kind === 'update')) {
      this.assertSameSubscriptionReplay(existing, request)
    } else if (existing.kind === 'team/subscription-created') {
      const created = request as AgentTeamAuthorizedCreateSubscriptionRequest
      this.assertSameSubscriptionWrite(existing, { ...created, baselineIds: existing.data.baselineIds })
    } else {
      this.assertSameSubscriptionWrite(existing, request)
    }
    return Object.freeze({ value: this.subscriptionChangeOf(existing), addressArmed: this.subscriptionWriteArmedAddress(existing) })
  }

  private assertSameSubscriptionReplay(existing: AgentTeamOperation, request: AgentTeamSubscriptionWriteReplayRequest): void {
    const data = existing.data as Record<string, unknown>
    if (!this.sameActor(existing.actor, request.actor) || data.workspaceId !== request.workspaceId
      || (existing.kind !== 'team/subscription-created' && existing.kind !== 'team/subscription-updated')) {
      this.throwRequestCollision(existing.requestId)
    }
    const stored = existing.data.subscription
    const credentials = Object.freeze([...(request.credentials ?? [])])
    const common = request.projectRef === stored.projectRef && request.name.trim() === stored.name
      && isDeepStrictEqual(credentials, stored.credentials) && this.sameAskedNotify(request.notify, stored.notify)
    if (!common) this.throwRequestCollision(existing.requestId)
    if ('scriptContent' in request.script && request.script.scriptContent !== stored.script.content) {
      this.throwRequestCollision(existing.requestId)
    }
    if (existing.data.request === undefined && 'scriptPath' in request.script) {
      throw new Error(`agent-team cannot verify a legacy script path for request id '${existing.requestId}'; read committed subscription '${stored.subscriptionRef}' before starting a new request`)
    }
    if (existing.kind === 'team/subscription-created') {
      if (request.kind !== 'create') this.throwRequestCollision(existing.requestId)
      const intent = this.createSubscriptionRequestIntent(request)
      if (existing.data.request !== undefined) {
        if (!isDeepStrictEqual(existing.data.request, intent)) this.throwRequestCollision(existing.requestId)
      } else if (!this.sameLegacyCreateReplay(existing, request)) {
        this.throwRequestCollision(existing.requestId)
      }
      return
    }
    if (request.kind !== 'update' || request.subscriptionRef !== stored.subscriptionRef
      || request.expectedRevision !== existing.data.previousRevision) {
      this.throwRequestCollision(existing.requestId)
    }
    const intent = this.updateSubscriptionRequestIntent(request)
    if (existing.data.request !== undefined) {
      if (!isDeepStrictEqual(existing.data.request, intent)) this.throwRequestCollision(existing.requestId)
    } else if (!this.sameLegacyUpdateReplay(existing, request)) {
      this.throwRequestCollision(existing.requestId)
    }
  }

  /**
   * Whether a retry asks for the recipients the committed write stored. An
   * omitted set asks for nothing of its own — on a create that is the
   * Creating Member, on an update the set already stored — so it can never
   * contradict the first answer.
   */
  private sameAskedNotify(asked: readonly AgentTeamMemberId[] | undefined, stored: readonly AgentTeamMemberId[]): boolean {
    return asked === undefined || isDeepStrictEqual(Object.freeze([...new Set(asked)].sort()), stored)
  }

  private createSubscriptionRequestIntent(request: Extract<AgentTeamSubscriptionWriteReplayRequest, { readonly kind: 'create' }>): AgentTeamCreateSubscriptionRequestIntent {
    return Object.freeze({ ...this.updateSubscriptionRequestIntent(request), baseline: request.baseline ?? 'current-output' })
  }

  private updateSubscriptionRequestIntent(request: AgentTeamSubscriptionWriteReplayBase): AgentTeamSubscriptionRequestIntent {
    return Object.freeze({ ...(request.intervalMinutes === undefined ? {} : { intervalMinutes: request.intervalMinutes }),
      ...(request.webhook === undefined ? {} : { webhook: request.webhook }),
      scriptSource: Object.freeze('scriptPath' in request.script
        ? { kind: 'path' as const, path: request.script.scriptPath }
        : { kind: 'content' as const }) })
  }

  /**
   * Before subscription request intent was persisted, creates kept triggers and
   * baseline ids, not the script path or baseline mode. Compare retained effects
   * so those request ids can still replay without inventing missing intent.
   */
  private sameLegacyCreateReplay(existing: Extract<AgentTeamOperation, { kind: 'team/subscription-created' }>,
    request: Extract<AgentTeamSubscriptionWriteReplayRequest, { readonly kind: 'create' }>): boolean {
    const triggers = Object.freeze({ ...(request.intervalMinutes === undefined ? {} : { interval: Object.freeze({ minutes: request.intervalMinutes }) }),
      ...(request.webhook === true ? { webhook: true as const } : {}) })
    if (!isDeepStrictEqual(triggers, existing.data.subscription.triggers)) return false
    return !(request.baseline === 'ignore-history' && existing.data.baselineIds.length > 0)
  }

  /**
   * Before subscription request intent was persisted, updates kept resulting
   * triggers, not whether webhook was omitted. Compare those effects so old
   * retries need not supply intent their records cannot prove.
   */
  private sameLegacyUpdateReplay(existing: Extract<AgentTeamOperation, { kind: 'team/subscription-updated' }>,
    request: Extract<AgentTeamSubscriptionWriteReplayRequest, { readonly kind: 'update' }>): boolean {
    const stored = existing.data.subscription
    if ((request.intervalMinutes === undefined ? undefined : request.intervalMinutes) !== stored.triggers.interval?.minutes) return false
    if (request.webhook === true && stored.triggers.webhook !== true) return false
    if (request.webhook === false && stored.triggers.webhook === true) return false
    return true
  }

  private subscriptionWriteArmedAddress(operation: AgentTeamOperation): boolean {
    if (operation.kind === 'team/subscription-created') return operation.data.subscription.webhook !== undefined
    if (operation.kind === 'team/subscription-webhook-reset') return true
    if (operation.kind !== 'team/subscription-updated' || operation.data.subscription.webhook === undefined) return false
    let priorWebhook: AgentTeamSubscription['webhook']
    let found = false
    for (let index = this.state.ordered.length - 1; index >= 0; index -= 1) {
      const candidate = this.state.ordered[index]!
      if (candidate.sequence >= operation.sequence || candidate.kind !== 'team/subscription-created'
        && candidate.kind !== 'team/subscription-updated' && candidate.kind !== 'team/subscription-paused'
        && candidate.kind !== 'team/subscription-resumed' && candidate.kind !== 'team/subscription-deleted'
        && candidate.kind !== 'team/subscription-webhook-reset') continue
      if (candidate.data.subscription.subscriptionRef !== operation.data.subscription.subscriptionRef
        || candidate.data.subscription.revision !== operation.data.previousRevision) continue
      priorWebhook = candidate.data.subscription.webhook
      found = true
      break
    }
    return found && priorWebhook === undefined
  }

  private assertSameSubscriptionWrite(existing: AgentTeamOperation, request: AgentTeamAuthorizedSubscriptionWrite): void {
    const data = existing.data as Record<string, unknown>
    if (!this.sameActor(existing.actor, request.actor) || data.workspaceId !== request.workspaceId) {
      this.throwRequestCollision(existing.requestId)
    }
    if (!this.sameSubscriptionRequest(existing, request)) this.throwRequestCollision(existing.requestId)
  }

  /** The per-kind payload comparison behind {@link assertSameSubscriptionWrite}. */
  private sameSubscriptionRequest(existing: AgentTeamOperation, request: AgentTeamAuthorizedSubscriptionWrite): boolean {
    switch (existing.kind) {
      case 'team/subscription-created': {
        const asked = request as AgentTeamAuthorizedCreateSubscriptionRequest
        const stored = existing.data.subscription
        return asked.projectRef === stored.projectRef && asked.name === stored.name
          && isDeepStrictEqual(asked.triggers, stored.triggers) && isDeepStrictEqual(asked.script, stored.script)
          && isDeepStrictEqual(asked.credentials, stored.credentials)
          && this.sameAskedNotify(asked.notify, stored.notify)
          && isDeepStrictEqual(asked.baselineIds, existing.data.baselineIds)
      }
      case 'team/subscription-updated': {
        const asked = request as AgentTeamAuthorizedUpdateSubscriptionRequest
        const stored = existing.data.subscription
        return asked.projectRef === stored.projectRef && asked.subscriptionRef === stored.subscriptionRef
          && asked.expectedRevision === existing.data.previousRevision && asked.name === stored.name
          && isDeepStrictEqual(asked.triggers, stored.triggers) && isDeepStrictEqual(asked.script, stored.script)
          && isDeepStrictEqual(asked.credentials, stored.credentials)
          && this.sameAskedNotify(asked.notify, stored.notify)
      }
      case 'team/subscription-paused': {
        const asked = request as AgentTeamAuthorizedPauseSubscriptionRequest
        const stored = existing.data.subscription
        // The pause is the one transition that carries a reason, and the Host's
        // own failure pause is the one that carries none of its own.
        return asked.projectRef === stored.projectRef && asked.subscriptionRef === stored.subscriptionRef
          && asked.expectedRevision === stored.revision && asked.reason === stored.pausedReason
      }
      case 'team/subscription-resumed':
      case 'team/subscription-deleted':
      case 'team/subscription-webhook-reset': {
        const asked = request as AgentTeamAuthorizedSubscriptionStateRequest
        const stored = existing.data.subscription
        return asked.projectRef === stored.projectRef && asked.subscriptionRef === stored.subscriptionRef
          && asked.expectedRevision === stored.revision
      }
      case 'team/subscription-baseline': {
        const asked = request as AgentTeamAuthorizedBaselineSubscriptionRequest
        return asked.projectRef === existing.data.projectRef && asked.subscriptionRef === existing.data.subscriptionRef
          && isDeepStrictEqual(asked.ids, existing.data.ids)
      }
      case 'team/subscription-events-accepted': {
        const asked = request as AgentTeamAcceptSubscriptionEventsRequest
        return asked.projectRef === existing.data.projectRef && asked.subscriptionRef === existing.data.subscriptionRef
          && asked.subscriptionRevision === existing.data.subscriptionRevision && asked.scriptHash === existing.data.scriptHash
          && isDeepStrictEqual(asked.events, existing.data.events)
      }
      case 'team/subscription-event-published': {
        const asked = request as AgentTeamPublishSubscriptionEventRequest
        return asked.projectRef === existing.data.projectRef && asked.subscriptionRef === existing.data.subscriptionRef
          && asked.acceptedSequence === existing.data.acceptedSequence && asked.eventId === existing.data.eventId
      }
      default:
        return false
    }
  }

  /** Every reminder one Member owns, newest creation first, with the occurrence facts a surface renders. */
  memberRemindersOf(memberId: AgentTeamMemberId): readonly AgentTeamMemberReminderView[] {
    return this.memberRemindersOfFrom(this.state, memberId)
  }

  private memberRemindersOfFrom(projection: Projection, memberId: AgentTeamMemberId): readonly AgentTeamMemberReminderView[] {
    const member = projection.members.get(memberId)
    // An archived or removed Member's reminders are all cancelled: the lifecycle
    // rule is derived, so replay never depends on a second cleanup write.
    const lifecycleState = member?.state
    const reminders = [...projection.memberReminders.values()]
      .filter(reminder => reminder.memberId === memberId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || right.reminderRef.localeCompare(left.reminderRef))
    return Object.freeze(reminders.map(reminder => {
      const occurrence = projection.memberReminderOccurrences.get(reminder.reminderRef)
      const cancelled = member === undefined || lifecycleState === 'archived' || lifecycleState === 'inactive'
      const state = cancelled ? 'cancelled' as const : reminder.state
      const pending = occurrence?.consumedSequence === undefined ? occurrence : undefined
      const next = state === 'active'
        ? nextOccurrenceAt(reminder.schedule, occurrence === undefined ? Date.parse(reminder.createdAt) : Date.parse(occurrence.scheduledAt))
        : undefined
      return Object.freeze({
        reminder: state === reminder.state ? reminder : { ...reminder, state },
        ...(pending === undefined ? {} : { pendingOccurrenceAt: pending.scheduledAt }),
        ...(occurrence === undefined ? {} : { lastOccurrenceAt: occurrence.scheduledAt }),
        ...(next === undefined || !Number.isFinite(next) ? {} : { nextOccurrenceAt: new Date(next).toISOString() }),
      })
    }))
  }

  /** Active reminders one Member carries; the create ceiling compares against this. */
  activeMemberReminderCount(memberId: AgentTeamMemberId): number {
    return this.activeMemberReminderCountFrom(this.state, memberId)
  }

  private activeMemberReminderCountFrom(projection: Projection, memberId: AgentTeamMemberId): number {
    const member = projection.members.get(memberId)
    if (member !== undefined && (member.state === 'archived' || member.state === 'inactive')) return 0
    return [...projection.memberReminders.values()].filter(reminder => reminder.memberId === memberId && reminder.state === 'active').length
  }

  /** Unconsumed occurrences of one Member's reminders: the private Inbox unread that wakes them. */
  unreadMemberRemindersFor(memberId: AgentTeamMemberId): readonly AgentTeamUnreadMemberReminder[] {
    const member = this.state.members.get(memberId)
    // Archived and removed Members have every reminder cancelled, so the private
    // unread an earlier occurrence left behind is withdrawn with them.
    if (member !== undefined && (member.state === 'archived' || member.state === 'inactive')) return []
    const markers = this.state.memberReminderMarkersByMember.get(memberId)
    if (markers === undefined || markers.size === 0) return []
    const unread: AgentTeamUnreadMemberReminder[] = []
    for (const bucket of markers.values()) {
      for (const marker of bucket) {
        const reminder = this.state.memberReminders.get(marker.reminderRef)
        const occurrence = this.state.memberReminderOccurrences.get(marker.reminderRef)
        if (reminder === undefined || occurrence === undefined || occurrence.consumedSequence !== undefined) continue
        unread.push(Object.freeze({ reminder, scheduledAt: occurrence.scheduledAt, sequence: marker.sequence }))
      }
    }
    return Object.freeze(unread.sort((left, right) => left.sequence - right.sequence))
  }

  /** A Member's own reminders, as the tool renders them. */
  memberReminderList(memberId: AgentTeamMemberId): readonly AgentTeamMemberReminderView[] {
    return this.memberRemindersOf(memberId)
  }

  /**
   * A Member creates a reminder for itself. The schedule and note are validated
   * here rather than at the caller so one authority decides what is committable,
   * and the per-Member ceiling counts the reminders that are still active.
   */
  createMemberReminder(
    request: AgentTeamMemberReminderCreateRequest,
  ): Promise<AgentTeamLedgerResult<AgentTeamMemberReminderCreateResult>> {
    return this.enqueue(async () => {
      // A ref the durable schema cannot parse back would leave a record that
      // fails on replay, so the create boundary refuses it rather than the next
      // Host start.
      if (!reminderRefIsStorable(request.reminderRef)) {
        throw new Error(`Reminder ref '${request.reminderRef}' is not storable: it must be 'reminder:' followed by a value with no further colon`)
      }
      // Normalized first, so an idempotent replay compares the promise itself
      // rather than the spelling of it, and a changed schedule or note under a
      // reused request id is a collision instead of a silent original.
      const schedule = parseReminderSchedule(request.schedule)
      if (!schedule.ok) throw new Error(schedule.reason)
      const note = parseReminderNote(request.note)
      if (!note.ok) throw new Error(note.reason)
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        if (existing.kind !== 'team/member-reminder-created') this.throwRequestCollision(request.requestId)
        if (existing.data.workspaceId !== request.workspaceId || existing.data.reminder.reminderRef !== request.reminderRef
          || existing.data.reminder.memberId !== request.actor.memberId
          || !sameReminderIntent(existing.data.reminder, schedule.schedule, note.note)) {
          this.throwRequestCollision(request.requestId)
        }
        return this.resolved({ receipt: this.receipt(existing), workspaceId: existing.data.workspaceId, reminder: existing.data.reminder,
          activeCount: this.activeMemberReminderCount(existing.data.reminder.memberId) })
      }
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      const member = this.state.members.get(actor.memberId)
      if (member === undefined || member.state !== 'enabled') throw new Error(`Member '${actor.memberId}' cannot create a reminder while it is ${member?.state ?? 'unknown'}`)
      if (this.state.memberReminders.has(request.reminderRef)) throw new Error(`Reminder '${request.reminderRef}' already exists`)
      const activeCount = this.activeMemberReminderCount(actor.memberId)
      if (activeCount >= MAX_ACTIVE_REMINDERS_PER_MEMBER) {
        throw new Error(`Member '${actor.memberId}' already carries ${activeCount} active reminders, the maximum of ${MAX_ACTIVE_REMINDERS_PER_MEMBER}; cancel one before creating another`)
      }
      const reminder: AgentTeamMemberReminder = Object.freeze({
        reminderRef: request.reminderRef, memberId: actor.memberId, schedule: schedule.schedule, note: note.note,
        state: 'active' as const, createdAt: this.createOccurredAt(),
      })
      const operation: AgentTeamMemberReminderCreatedOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/member-reminder-created',
        data: Object.freeze({ workspaceId: request.workspaceId, reminder }),
      })
      return this.commitOperation(operation, () => ({ receipt: this.receipt(operation), workspaceId: request.workspaceId, reminder, activeCount: activeCount + 1 }))
    })
  }

  /**
   * Withdraw one reminder. The Member that owns it withdraws its own; the Human
   * may withdraw any, because the Human sees them in Member detail.
   */
  cancelMemberReminder(
    request: AgentTeamMemberReminderCancelRequest,
  ): Promise<AgentTeamLedgerResult<AgentTeamMemberReminderCancelResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        if (existing.kind !== 'team/member-reminder-cancelled') this.throwRequestCollision(request.requestId)
        if (existing.data.workspaceId !== request.workspaceId || existing.data.reminderRef !== request.reminderRef
          || existing.data.memberId !== (request.actor.kind === 'member' ? request.actor.memberId : existing.data.memberId)) {
          this.throwRequestCollision(request.requestId)
        }
        return this.resolved({ receipt: this.receipt(existing), workspaceId: existing.data.workspaceId, reminder: existing.data.reminder })
      }
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      const current = this.state.memberReminders.get(request.reminderRef)
      if (current === undefined) throw new Error(`Reminder '${request.reminderRef}' does not exist`)
      if (actor.kind === 'member' && current.memberId !== actor.memberId) {
        throw new Error(`Reminder '${request.reminderRef}' belongs to Member '${current.memberId}', not to '${actor.memberId}'`)
      }
      if (current.state !== 'active') throw new Error(`Reminder '${request.reminderRef}' is already ${current.state}`)
      const marker = this.state.memberReminderMarkers.get(`${current.memberId}|${current.reminderRef}`)
      const reminder: AgentTeamMemberReminder = { ...current, state: 'cancelled' }
      const operation: AgentTeamMemberReminderCancelledOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/member-reminder-cancelled',
        data: Object.freeze({ workspaceId: request.workspaceId, memberId: current.memberId, reminderRef: request.reminderRef, reminder,
          inbox: this.memberReminderInboxDelta([], marker === undefined ? [] : [marker]) }),
      })
      return this.commitOperation(operation, () => ({ receipt: this.receipt(operation), workspaceId: request.workspaceId, reminder }))
    })
  }

  /** Every active reminder as the planner sees it: durable facts plus the Member lifecycle that still governs it. */
  private memberReminderPlanEntries(): readonly MemberReminderPlanEntry[] {
    return [...this.state.memberReminders.values()].filter(reminder => reminder.state === 'active').map(reminder => {
      const occurrence = this.state.memberReminderOccurrences.get(reminder.reminderRef)
      return Object.freeze({
        reminderRef: reminder.reminderRef as string,
        memberId: reminder.memberId as string,
        schedule: reminder.schedule,
        state: reminder.state,
        memberState: this.state.members.get(reminder.memberId)?.state ?? 'inactive',
        createdAtMs: Date.parse(reminder.createdAt),
        lastOccurrenceAtMs: occurrence === undefined ? undefined : Date.parse(occurrence.scheduledAt),
      })
    })
  }

  /** Occurrences due now, at most one per reminder. */
  planMemberReminders(nowMs: number): readonly MemberReminderCandidate[] {
    return planMemberReminders({ nowMs, reminders: this.memberReminderPlanEntries() })
  }

  /** The instant the Host must next wake for, or undefined while nothing is pending. */
  nextMemberReminderWakeAt(nowMs: number): number | undefined {
    return nextReminderWakeAt(this.memberReminderPlanEntries(), nowMs)
  }

  /**
   * Raise one occurrence. Replanned first, exactly as a Task reminder is, so a
   * baseline that moved while the write waited is not committed.
   */
  raiseMemberReminder(candidate: MemberReminderCandidate): Promise<AgentTeamOperationReceipt | undefined> {
    return this.enqueue(async () => {
      const reminderRef = candidate.reminderRef as AgentTeamReminderRef
      const stillDue = this.planMemberReminders(Date.now()).some(planned => planned.reminderRef === candidate.reminderRef)
      if (!stillDue) return undefined
      const reminder = this.state.memberReminders.get(reminderRef)
      if (reminder === undefined || reminder.state !== 'active') return undefined
      const member = this.state.members.get(reminder.memberId)
      if (member === undefined || (member.state !== 'enabled' && member.state !== 'suspended')) return undefined
      const previous = this.state.memberReminderMarkers.get(`${reminder.memberId}|${reminderRef}`)
      const sequence = this.nextSequence()
      const marker: AgentTeamMemberReminderMarker = Object.freeze({ memberId: reminder.memberId, reminderRef, sequence })
      const requestId = `agent-team:member-reminder:${reminderRef}:${sequence}` as AgentTeamRequestId
      const operation: AgentTeamMemberReminderRaisedOperation = Object.freeze({
        ...this.operationBase({ requestId, actor: HOST_ACTOR }, sequence), kind: 'team/member-reminder-raised',
        data: Object.freeze({ workspaceId: member.workspaceId, memberId: reminder.memberId, reminderRef, scheduledAt: candidate.scheduledAt,
          inbox: this.memberReminderInboxDelta([marker], previous === undefined ? [] : [previous]) }),
      })
      await this.table.put(operation.operationId, operation)
      this.applyAndAdvanceProjectionVersion(operation)
      return this.receipt(operation)
    })
  }

  /**
   * Record that these occurrences reached their Member's context, consuming
   * their markers. Consumption is by occurrence identity, not by reminder: a
   * notice that named an older occurrence must not consume the newer one that
   * replaced it while the notice waited unread. A Host that restarts before this
   * write leaves the markers unconsumed, so the next wake redelivers the same
   * occurrence: at least once.
   */
  consumeMemberReminders(memberId: AgentTeamMemberId, occurrences: readonly AgentTeamMemberReminderOccurrenceRef[]): Promise<readonly AgentTeamOperationReceipt[]> {
    return this.enqueue(async () => {
      const receipts: AgentTeamOperationReceipt[] = []
      for (const occurrence of occurrences) {
        const marker = this.state.memberReminderMarkers.get(`${memberId}|${occurrence.reminderRef}`)
        const raised = this.state.memberReminderOccurrences.get(occurrence.reminderRef)
        const member = this.state.members.get(memberId)
        // The marker still stored is the one this occurrence delivered: a newer
        // occurrence has replaced it, so this one is already superseded and the
        // newer one has never entered a turn.
        if (marker === undefined || marker.sequence !== occurrence.sequence) continue
        if (raised === undefined || raised.consumedSequence !== undefined || member === undefined) continue
        const sequence = this.nextSequence()
        const requestId = `agent-team:member-reminder-consumed:${memberId}:${occurrence.reminderRef}:${sequence}` as AgentTeamRequestId
        const operation: AgentTeamMemberReminderConsumedOperation = Object.freeze({
          ...this.operationBase({ requestId, actor: HOST_ACTOR }, sequence), kind: 'team/member-reminder-consumed',
          data: Object.freeze({ workspaceId: member.workspaceId, memberId, reminderRef: occurrence.reminderRef,
            inbox: this.memberReminderInboxDelta([], [marker]) }),
        })
        await this.table.put(operation.operationId, operation)
        this.applyAndAdvanceProjectionVersion(operation)
        receipts.push(this.receipt(operation))
      }
      return receipts
    })
  }

  /**
   * Sync the runtime human display name from Host settings. Never persisted:
   * a rename affects only later @ resolutions and handle checks.
   */
  setHumanDisplayHandle(handle: string): void {
    const name = handle.normalize('NFKC').trim()
    if (name !== '') this.humanHandle = name
  }

  initialize(request: AgentTeamInitializeRequest = {
    requestId: AGENT_TEAM_INITIALIZE_REQUEST_ID,
    actor: HUMAN_ACTOR,
    humanMemberId: AGENT_TEAM_HUMAN_MEMBER_ID,
  }): Promise<AgentTeamLedgerResult<AgentTeamOperationReceipt>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameInitialization(existing, request)
        await this.adoptRulesVersion()
        return this.resolved(this.receipt(existing))
      }
      if (this.state.ordered.length !== 0) throw new Error('agent-team ledger has operations but no initialization request')
      const operation: AgentTeamInitializedOperation = Object.freeze({
        sequence: 1,
        operationId: this.createOperationId(),
        requestId: request.requestId,
        occurredAt: this.createOccurredAt(),
        actor: Object.freeze({ ...request.actor }),
        previousOperationId: null,
        kind: 'team/initialized',
        data: Object.freeze({ humanMemberId: request.humanMemberId }),
      })
      await this.table.put(operation.operationId, operation)
      this.applyAndAdvanceProjectionVersion(operation)
      await this.adoptRulesVersion()
      return this.committed(this.receipt(operation))
    })
  }

  /**
   * Append the marker for a rules version this build implements but the ledger has not adopted.
   * It runs inside initialize's queued task, so it precedes every later write — startup recovery's included.
   */
  private async adoptRulesVersion(): Promise<void> {
    if (this.state.rulesVersion >= this.rulesVersion) return
    const operation: AgentTeamRulesVersionAdoptedOperation = Object.freeze({
      ...this.operationBase({ requestId: `agent-team:rules-version-${this.rulesVersion}` as AgentTeamRequestId, actor: HOST_ACTOR }, this.nextSequence()),
      kind: 'team/rules-version-adopted',
      actor: HOST_ACTOR,
      data: Object.freeze({ version: this.rulesVersion }),
    })
    await this.table.put(operation.operationId, operation)
    this.applyAndAdvanceProjectionVersion(operation)
  }

  createProject(
    request: AgentTeamAuthorizedCreateProjectRequest,
    options?: { readonly authorize?: () => void },
  ): Promise<AgentTeamLedgerResult<AgentTeamCreateProjectResult>> {
    return this.enqueue(async () => {
      const initialMemberIds = this.initialProjectMemberIds(request)
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameProjectCreation(existing, request, initialMemberIds)
        return this.resolved(this.projectResult(existing))
      }
      // A caller-scoped authorization re-checked at the top of the serialized
      // section: a write queued behind another one refuses once its caller
      // lost the right to write, while an already-received replay still
      // resolves to its original receipt.
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const name = request.name.trim()
      const description = request.description.trim()
      if (name === '') throw new Error('project name must not be empty')
      const memberIds = initialMemberIds
      for (const memberId of memberIds) this.assertJoinableMember(request.workspaceId, memberId)
      const sequence = this.nextSequence()
      const project: AgentTeamProject = Object.freeze({
        projectRef: this.ref('project'), workspaceId: request.workspaceId, name, description, createdAtSequence: sequence, state: 'active' as const,
      })
      const operation: AgentTeamProjectCreatedOperation = Object.freeze({
        ...this.operationBase(request, sequence), kind: 'team/project-created',
        data: Object.freeze({ workspaceId: request.workspaceId, project, memberIds }),
      })
      return this.commitOperation(operation, () => this.projectResult(operation))
    })
  }

  /** Human rename of one Project's display facts; identity refs are immutable. */
  updateProject(request: AgentTeamAuthorizedUpdateProjectRequest, options?: { readonly authorize?: () => void }): Promise<AgentTeamLedgerResult<AgentTeamUpdateProjectResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameProjectUpdate(existing, request)
        return this.resolved(this.projectUpdateResult(existing))
      }
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const prior = this.requireActiveProject(request.workspaceId, request.projectRef)
      // A field the request leaves absent keeps the value stored now, read
      // inside this serialized section: an edit never writes back a snapshot
      // the caller took before it queued behind a concurrent one.
      const name = request.name === undefined ? prior.name : request.name.trim()
      const description = request.description === undefined ? prior.description : request.description.trim()
      if (name === '') throw new Error('project name must not be empty')
      const project = Object.freeze({ ...prior, name, description })
      const operation: AgentTeamProjectUpdatedOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/project-updated',
        data: Object.freeze({ workspaceId: request.workspaceId, project }),
      })
      return this.commitOperation(operation, () => this.projectUpdateResult(operation))
    })
  }

  addProjectOwner(
    request: AgentTeamAuthorizedProjectOwnerRequest,
    options?: { readonly authorize?: () => void },
  ): Promise<AgentTeamLedgerResult<AgentTeamProjectOwnerResult>> {
    return this.changeProjectOwner(request, 'team/project-owner-added', options)
  }

  removeProjectOwner(
    request: AgentTeamAuthorizedProjectOwnerRequest,
    options?: { readonly authorize?: () => void },
  ): Promise<AgentTeamLedgerResult<AgentTeamProjectOwnerResult>> {
    return this.changeProjectOwner(request, 'team/project-owner-removed', options)
  }

  /**
   * Replace one Agent owner's responsibility. The ownership itself is untouched:
   * this appends a new record instead of removing and re-granting, so the Member
   * keeps its grant, its Main stream attention and its history across the edit.
   */
  updateProjectOwner(request: AgentTeamAuthorizedProjectOwnerUpdateRequest, options?: { readonly authorize?: () => void }): Promise<AgentTeamLedgerResult<AgentTeamProjectOwnerResult>> {
    return this.enqueue(async () => {
      // Stored as the trimmed text, with '' meaning unspecified: the record then
      // says explicitly that the Human cleared it, and replay needs no absence.
      const responsibility = ownerResponsibilityOf(request.responsibility) ?? ''
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        if (existing.kind !== 'team/project-owner-responsibility-updated' || !this.sameActor(existing.actor, request.actor)
          || existing.data.workspaceId !== request.workspaceId || existing.data.projectRef !== request.projectRef
          || existing.data.memberId !== request.memberId
          || (existing as AgentTeamProjectOwnerResponsibilityUpdatedOperation).data.responsibility !== responsibility) {
          this.throwRequestCollision(request.requestId)
        }
        return this.resolved(this.projectOwnerResult(existing))
      }
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const base = { workspaceId: request.workspaceId, projectRef: request.projectRef, memberId: request.memberId, responsibility }
      const problem = this.projectOwnerChangeProblem(this.state, 'team/project-owner-responsibility-updated', base)
      if (problem !== undefined) throw new Error(problem)
      const sequence = this.nextSequence()
      const envelope = this.operationBase(request, sequence)
      const activity: AgentTeamOwnerActivity = Object.freeze({ activityRef: this.ref('activity'), projectRef: request.projectRef,
        kind: 'owner-responsibility-updated' as const, memberId: request.memberId, actor: request.actor.memberId, sequence, occurredAt: envelope.occurredAt })
      const operation: AgentTeamProjectOwnerResponsibilityUpdatedOperation = Object.freeze({
        ...envelope, kind: 'team/project-owner-responsibility-updated',
        data: Object.freeze({ ...base, responsibility, activity, inbox: this.ownerActivityInboxDelta(activity) }),
      })
      return this.commitOperation(operation, () => this.projectOwnerResult(operation))
    })
  }

  private changeProjectOwner(
    request: AgentTeamAuthorizedProjectOwnerRequest,
    kind: 'team/project-owner-added' | 'team/project-owner-removed',
    options?: { readonly authorize?: () => void },
  ): Promise<AgentTeamLedgerResult<AgentTeamProjectOwnerResult>> {
    return this.enqueue(async () => {
      // A grant names what the Member answers for; a withdrawal carries no
      // responsibility at all, so a caller that sends one is ignored rather
      // than refused — the field only ever describes a live grant.
      const responsibility = kind === 'team/project-owner-added' ? ownerResponsibilityOf(request.responsibility) : undefined
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        if (existing.kind !== kind || !this.sameActor(existing.actor, request.actor) || existing.data.workspaceId !== request.workspaceId
          || existing.data.projectRef !== request.projectRef || existing.data.memberId !== request.memberId
          || (kind === 'team/project-owner-added' && (existing as AgentTeamProjectOwnerAddedOperation).data.responsibility !== responsibility)) {
          this.throwRequestCollision(request.requestId)
        }
        return this.resolved(this.projectOwnerResult(existing))
      }
      // See `createProject`: the caller-scoped authorization is re-checked at
      // the top of the serialized section, after an already-received replay
      // resolved.
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const base = { workspaceId: request.workspaceId, projectRef: request.projectRef, memberId: request.memberId,
        ...(responsibility === undefined ? {} : { responsibility }) }
      const problem = this.projectOwnerChangeProblem(this.state, kind, base)
      if (problem !== undefined) throw new Error(problem)
      const sequence = this.nextSequence()
      const envelope = this.operationBase(request, sequence)
      const activity: AgentTeamMainActivity = Object.freeze({ activityRef: this.ref('activity'), projectRef: request.projectRef,
        kind: kind === 'team/project-owner-added' ? 'owner-added' as const : 'owner-removed' as const,
        memberId: request.memberId, actor: request.actor.memberId, sequence, occurredAt: envelope.occurredAt })
      const returned = kind === 'team/project-owner-removed' ? this.accountabilityReturnsFrom(this.state, request.memberId, sequence, new Set([request.projectRef]), this.state.rulesVersion >= 3)
        : { transfers: [], tasks: [], threads: [], markers: [] }
      const ownerInbox = this.ownerActivityInboxDelta(activity)
      // An owner's default attention is the Main stream, never every Thread: the
      // grant starts following the stream from here, so it inherits no backlog.
      // A Member already following the stream keeps its own row — that following
      // is its own choice and its read progress, not the grant's to reset.
      const grantedMainAttention = kind === 'team/project-owner-added'
        && this.mainAttentionForFrom(this.state, request.memberId, request.projectRef) === undefined
        ? [this.startMainAttention(request.memberId, request.projectRef, sequence, 'project-owner')] : []
      // The withdrawal ends the row the grant itself started, so a Member removed
      // as owner stops receiving ordinary updates. A row the Member started on its
      // own is not the grant's to end: that following and its read progress stay.
      const endedMainAttention = kind === 'team/project-owner-removed'
        ? this.grantedMainAttentionEnds(this.state, request.memberId, request.projectRef) : []
      const inbox = this.inboxDelta([], [], [], [], returned.markers, [], ownerInbox.mainMarkers?.added ?? [], [], [], [], grantedMainAttention, endedMainAttention)
      const data = Object.freeze({ ...base, ...(responsibility === undefined ? {} : { responsibility }), activity, inbox,
        ...(kind === 'team/project-owner-removed' ? { transfers: returned.transfers, tasks: returned.tasks, threads: returned.threads } : {}) })
      const operation: AgentTeamProjectOwnerAddedOperation | AgentTeamProjectOwnerRemovedOperation = Object.freeze({
        ...envelope, kind, data,
      }) as AgentTeamProjectOwnerAddedOperation | AgentTeamProjectOwnerRemovedOperation
      return this.commitOperation(operation, () => this.projectOwnerResult(operation))
    })
  }

  /** The one owner-change rule, judged against the live projection on write and the replay projection on load. */
  private projectOwnerChangeProblem(
    projection: Projection,
    kind: 'team/project-owner-added' | 'team/project-owner-removed' | 'team/project-owner-responsibility-updated',
    data: { readonly workspaceId: WorkspaceId; readonly projectRef: AgentTeamProjectRef; readonly memberId: AgentTeamMemberId
      readonly responsibility?: string },
  ): string | undefined {
    if (projection.rulesVersion < 2) return `Project owners need rules version 2; this ledger runs version ${projection.rulesVersion}`
    // Both shapes that carry a responsibility are version 8: the update record
    // always does, and a grant only when the Human wrote one with it.
    if (projection.rulesVersion < 8 && data.responsibility !== undefined) {
      return `Project owner responsibilities need rules version 8; this ledger runs version ${projection.rulesVersion}`
    }
    const project = projection.projects.get(data.projectRef)
    if (project === undefined || project.workspaceId !== data.workspaceId) return `unknown Project '${data.projectRef}' in Workspace '${data.workspaceId}'`
    if (project.state === 'archived') return `Project '${data.projectRef}' is archived and no longer accepts Team work`
    if (data.memberId === AGENT_TEAM_HUMAN_MEMBER_ID) {
      if (kind === 'team/project-owner-added') return 'the Human already owns every Project'
      if (kind === 'team/project-owner-removed') return 'the Human owns every Project and cannot be removed'
      return 'the Human owns every Project; a responsibility describes an Agent owner'
    }
    const owned = projection.owners.get(data.projectRef)?.has(data.memberId) === true
    if (kind === 'team/project-owner-removed') return owned ? undefined : `Agent Member '${data.memberId}' does not own Project '${data.projectRef}'`
    if (kind === 'team/project-owner-responsibility-updated') {
      return owned ? undefined : `Agent Member '${data.memberId}' does not own Project '${data.projectRef}', so it has no responsibility there to update`
    }
    const member = projection.members.get(data.memberId)
    if (member === undefined) return `unknown Agent Member '${data.memberId}'`
    if (member.state !== 'enabled' && member.state !== 'suspended') return `Agent Member '${member.handle}' is ${member.state} and cannot own a Project`
    if (!this.participatesInFrom(projection, member.memberId, project.workspaceId)) return `Agent Member '${member.handle}' does not participate in Workspace '${project.workspaceId}'`
    if (owned) return `Agent Member '${member.handle}' already owns Project '${data.projectRef}'`
    return undefined
  }

  addMember(
    request: AgentTeamAuthorizedAddMemberRequest,
    options?: { readonly authorize?: () => void },
  ): Promise<AgentTeamLedgerResult<AgentTeamDurableMemberResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameMemberAdd(existing, request)
        return this.resolved(this.memberResult(existing))
      }
      // See `createProject`: the caller-scoped authorization is re-checked at
      // the top of the serialized section, after an already-received replay
      // resolved.
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const handle = request.handle.trim()
      const description = request.description.trim()
      const presetId = request.presetId.trim()
      if (handle === '') throw new Error('member handle must not be empty')
      if (presetId === '') throw new Error('member preset must not be empty')
      // Description and initial Projects are optional: a Member with neither is
      // still drivable through its DM view, and joins Projects later.
      const projectRefs = this.normalizeUnique(request.projectRefs, 'initial Member Projects')
      for (const projectRef of projectRefs) this.requireActiveProject(request.workspaceId, projectRef)
      this.assertHandleAvailable(request.workspaceId, handle)
      // Creation names a route. A Member without one wakes on whatever the Host default is at that moment, so the
      // model it runs changes under it between wakes; ledgers written before this contract still read and replay.
      if (request.member.model === undefined) throw new Error('creating a Member requires an explicit model selection')
      this.assertModelSelection(request.member.model)
      this.assertCapabilities(request.member.capabilities)
      if ((request.member.extraToolGrants !== undefined || request.managerExtraToolsRequestDigest !== undefined) && this.state.rulesVersion < 13) {
        throw new Error(`per-member extra tool grants need rules version 13; this ledger runs version ${this.state.rulesVersion}`)
      }
      const { extraToolGrants: rawExtraToolGrants, ...memberRest } = request.member
      const member = Object.freeze({
        ...memberRest, handle, description, presetId, state: 'enabled' as const,
        ...(request.member.model === undefined ? {} : { model: Object.freeze({ ...request.member.model }) }),
        ...freezeCapabilities(request.member.capabilities),
        ...freezeExtraToolGrantScopes(rawExtraToolGrants),
      })
      const operation: AgentTeamMemberAddedOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/member-added',
        data: Object.freeze({
          member,
          projectRefs,
          ...(request.managerExtraToolsRequestDigest === undefined ? {} : { managerExtraToolsRequestDigest: request.managerExtraToolsRequestDigest }),
        }),
      })
      return this.commitOperation(operation, () => this.memberResult(operation))
    })
  }

  /** Human edit of one Member's mutable facts; identity, preset, and lifecycle state are preserved. */
  updateMember(request: AgentTeamAuthorizedUpdateMemberRequest, options?: { readonly authorize?: () => void }): Promise<AgentTeamLedgerResult<AgentTeamDurableMemberResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameMemberUpdate(existing, request)
        return this.resolved(this.memberResult(existing))
      }
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const prior = this.requireMember(request.memberId)
      if (prior.state === 'inactive') throw new Error(`Agent Member '${prior.memberId}' is inactive and can no longer be edited`)
      if (prior.state === 'archived') throw new Error(`Agent Member '${prior.memberId}' is archived and can no longer be edited`)
      // A field the request leaves absent keeps the value stored now, read
      // inside this serialized section: an edit never writes back a snapshot
      // the caller took before it queued behind a concurrent one.
      const handle = request.handle === undefined ? prior.handle : request.handle.trim()
      const description = request.description === undefined ? prior.description : request.description.trim()
      if (handle === '') throw new Error('member handle must not be empty')
      if (handle !== prior.handle) for (const workspaceId of this.workspacesOf(prior.memberId)) this.assertHandleAvailable(workspaceId, handle, prior.memberId)
      // A Member always runs an explicit route: editing may replace the model, never clear it back to the default.
      if (request.model === null) throw new Error('a Member model cannot be cleared; name the route it should run')
      this.assertModelSelection(request.model)
      this.assertCapabilities(request.capabilities)
      let nextExtraToolGrants = prior.extraToolGrants
      if (request.managerExtraToolsRequestDigest !== undefined && this.state.rulesVersion < 13) {
        throw new Error(`per-member extra tool grants need rules version 13; this ledger runs version ${this.state.rulesVersion}`)
      }
      if (request.extraToolGrantIds !== undefined || request.extraToolServiceSubscriptions !== undefined) {
        if (this.state.rulesVersion < 13) {
          throw new Error(`per-member extra tool grants need rules version 13; this ledger runs version ${this.state.rulesVersion}`)
        }
        if (request.extraToolGrantScope === undefined || request.extraToolGrantScope.profileName === '' || request.extraToolGrantScope.configId === '') {
          throw new Error('updating per-member extra tool grants requires a confirmed profile scope and configId')
        }
        nextExtraToolGrants = replaceMemberExtraToolGrantScope(prior.extraToolGrants, request.extraToolGrantScope, {
          ...(request.extraToolGrantIds === undefined ? {} : { grantIds: request.extraToolGrantIds }),
          ...(request.extraToolServiceSubscriptions === undefined ? {} : { serviceSubscriptions: request.extraToolServiceSubscriptions }),
        })
      }
      const nextModel = request.model === undefined ? prior.model : Object.freeze({ ...request.model })
      const nextCapabilities = request.capabilities === undefined ? prior.capabilities
        : request.capabilities === null ? undefined : request.capabilities
      // Overlays come off `prior` before being re-added, or a cleared field
      // would survive in the spread and the null/empty branch would do nothing.
      const { model: _priorModel, capabilities: _priorCapabilities, extraToolGrants: _priorExtraGrants, ...priorWithoutOverlays } = prior
      const member = Object.freeze({
        ...priorWithoutOverlays, handle, description,
        ...(nextModel === undefined ? {} : { model: nextModel }),
        ...freezeCapabilities(nextCapabilities),
        ...freezeExtraToolGrantScopes(nextExtraToolGrants),
      })
      const operation: AgentTeamMemberUpdatedOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/member-updated',
        data: Object.freeze({
          member,
          ...(request.managerExtraToolsRequestDigest === undefined ? {} : { managerExtraToolsRequestDigest: request.managerExtraToolsRequestDigest }),
        }),
      })
      return this.commitOperation(operation, () => this.memberResult(operation))
    })
  }

  /**
   * Human-only batch staging of one brand-new approval ID onto selected Members
   * before a shared-to-per-member settings transition commits.
   */
  stageMemberExtraToolGrants(
    request: AgentTeamAuthorizedStageMemberExtraToolGrantsRequest,
  ): Promise<AgentTeamLedgerResult<AgentTeamStageMemberExtraToolGrantsResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        if (existing.kind !== 'team/member-extra-tool-grants-staged'
          || !this.sameActor(existing.actor, request.actor)
          || existing.data.profileName !== request.profileName
          || existing.data.configId !== request.configId
          || existing.data.grantId !== request.grantId
          || !this.sameList(existing.data.memberIds, this.normalizeUnique(request.memberIds, 'retained Members'))) {
          this.throwRequestCollision(request.requestId)
        }
        return this.resolved(Object.freeze({ receipt: this.receipt(existing), memberIds: existing.data.memberIds }))
      }
      if (this.state.rulesVersion < 13) {
        throw new Error(`staging per-member extra tool grants needs rules version 13; this ledger runs version ${this.state.rulesVersion}`)
      }
      this.assertHumanActor(request.actor)
      if (request.profileName === '' || request.configId === '' || request.grantId === '') {
        throw new Error('staging extra tool grants requires non-empty profileName, configId, and grantId')
      }
      const memberIds = this.normalizeUnique(request.memberIds, 'retained Members')
      if (memberIds.length === 0) throw new Error('staging extra tool grants requires at least one Member')
      for (const memberId of memberIds) {
        const member = this.requireMember(memberId)
        if (member.state === 'inactive' || member.state === 'archived') {
          throw new Error(`Agent Member '${member.memberId}' is ${member.state} and cannot receive staged extra tool grants`)
        }
      }
      const operation: AgentTeamMemberExtraToolGrantsStagedOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()),
        kind: 'team/member-extra-tool-grants-staged',
        data: Object.freeze({
          profileName: request.profileName,
          configId: request.configId,
          grantId: request.grantId,
          memberIds,
        }),
      })
      return this.commitOperation(operation, () => Object.freeze({ receipt: this.receipt(operation), memberIds }))
    })
  }

  suspendMember(request: AgentTeamAuthorizedSetMemberStateRequest, options?: { readonly authorize?: () => void }): Promise<AgentTeamLedgerResult<AgentTeamDurableMemberResult>> {
    return this.setMemberState(request, 'suspended', options)
  }

  resumeMember(request: AgentTeamAuthorizedSetMemberStateRequest, options?: { readonly authorize?: () => void }): Promise<AgentTeamLedgerResult<AgentTeamDurableMemberResult>> {
    return this.setMemberState(request, 'enabled', options)
  }

  /** Move one enabled Member from a cold generation onto a fresh Session. */
  recycleMemberSession(request: AgentTeamAuthorizedRecycleMemberSessionRequest): Promise<AgentTeamLedgerResult<AgentTeamDurableMemberResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameMemberSessionRecycled(existing, request)
        return this.resolved(this.memberResult(existing))
      }
      if (request.actor.kind !== 'host') throw new Error('Member session recycling requires Host authority')
      if (request.inputFromSeq !== undefined && (!Number.isSafeInteger(request.inputFromSeq) || request.inputFromSeq < 0)) throw new Error('Member session recycling requires a non-negative input log offset')
      const prior = this.requireMember(request.memberId)
      if (prior.state !== 'enabled') throw new Error(`Agent Member '${prior.handle}' is ${prior.state}; only enabled Members can recycle their Session`)
      if (prior.sessionId !== request.previousSessionId) throw new Error(`Agent Member '${prior.handle}' is no longer bound to Session '${request.previousSessionId}'`)
      if (request.newSessionId === request.previousSessionId) throw new Error(`Agent Member '${prior.handle}' already runs Session '${request.newSessionId}'`)
      const member = Object.freeze({ ...prior, sessionId: request.newSessionId })
      const operation: AgentTeamMemberSessionRecycledOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/member-session-recycled',
        actor: Object.freeze({ ...request.actor }),
        data: Object.freeze({ member, previousSessionId: request.previousSessionId, newSessionId: request.newSessionId,
          ...(request.inputFromSeq === undefined ? {} : { inputFromSeq: request.inputFromSeq }) }),
      })
      return this.commitOperation(operation, () => this.memberResult(operation))
    })
  }

  getMember(memberId: AgentTeamMemberId): AgentTeamAgentMember | undefined {
    return this.state.members.get(memberId)
  }

  /**
   * The retired Session this Member most recently left through a swap — the
   * lineage parent a crash between the durable binding commit and the new
   * Session's activation recreates the successor from. Read from the audit
   * projection; the Member record itself only names the current Session.
   */
  previousSessionForMember(memberId: AgentTeamMemberId): SessionId | undefined {
    return this.state.sessionTransitions.get(memberId)?.previousSessionId
  }

  /**
   * The latest session transition this Member committed: the retired Session
   * and the target it moved onto. Crash recovery binds carried-input
   * redelivery to the recorded target — the CURRENT Session being that target
   * proves the old generation's unconsumed input still belongs here.
   */
  lastTransitionForMember(memberId: AgentTeamMemberId): { readonly previousSessionId: SessionId; readonly targetSessionId: SessionId; readonly inputFromSeq?: SessionLogOffset } | undefined {
    const transition = this.state.sessionTransitions.get(memberId)
    const member = this.state.members.get(memberId)
    if (transition === undefined || member === undefined) return undefined
    return { ...transition, targetSessionId: member.sessionId }
  }

  listMembers(): readonly AgentTeamAgentMember[] {
    return Object.freeze([...this.state.members.values()])
  }

  /**
   * Join one Agent Member to one additional Workspace. Participation is a
   * pure relation — no Session is created or moved; the Member's Session
   * stays rooted in its default Workspace and collaboration in the joined
   * Workspace is ledger work addressed by the workspaceId.
   */
  joinWorkspace(request: AgentTeamAuthorizedJoinWorkspaceRequest, options?: { readonly authorize?: () => void }): Promise<AgentTeamLedgerResult<AgentTeamJoinWorkspaceResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameWorkspaceJoin(existing, request)
        return this.resolved(this.workspaceJoinResult(existing))
      }
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const member = this.requireMember(request.memberId)
      if (member.state === 'inactive') throw new Error(`Agent Member '${member.memberId}' is inactive and cannot join a Workspace`)
      if (member.state === 'archived') throw new Error(`Agent Member '${member.memberId}' is archived and cannot join a Workspace`)
      if (this.participatesIn(member.memberId, request.workspaceId)) throw new Error(`Agent Member '${member.memberId}' already participates in Workspace '${request.workspaceId}'`)
      // Handles resolve per Workspace: a second live Member with the same
      // handle in the target would make mentions ambiguous there.
      this.assertHandleAvailable(request.workspaceId, member.handle)
      const operation: AgentTeamMemberWorkspaceJoinedOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/member-workspace-joined',
        data: Object.freeze({ workspaceId: request.workspaceId, memberId: member.memberId }),
      })
      return this.commitOperation(operation, () => this.workspaceJoinResult(operation))
    })
  }

  /**
   * Withdraw one Agent Member from one of its non-default Workspaces. The
   * default Workspace cannot be left — ending it is the archive path. Every
   * active Claim the Member holds on the Workspace's Threads releases with
   * public Activities, its Attention and markers on those Threads clear, and
   * its Project memberships there end; identity, Session, and remaining
   * participations are untouched.
   */
  leaveWorkspace(request: AgentTeamAuthorizedLeaveWorkspaceRequest, options?: { readonly authorize?: () => void }): Promise<AgentTeamLedgerResult<AgentTeamLeaveWorkspaceResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameWorkspaceLeave(existing, request)
        return this.resolved(this.workspaceLeaveResult(existing))
      }
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const member = this.requireMember(request.memberId)
      if (member.state === 'inactive') throw new Error(`Agent Member '${member.memberId}' is already inactive`)
      if (member.state === 'archived') throw new Error(`Agent Member '${member.memberId}' is already archived`)
      if (request.workspaceId === member.workspaceId) throw new Error(`Agent Member '${member.memberId}' cannot leave its default Workspace '${request.workspaceId}'; archive the Member instead`)
      if (!this.participatesIn(member.memberId, request.workspaceId)) throw new Error(`Agent Member '${member.memberId}' does not participate in Workspace '${request.workspaceId}'`)
      const threadRefs = this.workspaceThreadRefs(request.workspaceId)
      const releasedClaims = [...this.state.claims.values()]
        .filter(claim => claim.owner === member.memberId && claim.state === 'active' && threadRefs.has(claim.threadRef))
        .map(claim => Object.freeze({ ...claim, state: 'released' as const }))
      const projectedClaims = new Map(this.state.claims)
      for (const claim of releasedClaims) projectedClaims.set(claim.claimRef, claim)
      const sequence = this.nextSequence()
      const activities = this.releaseSummaries(releasedClaims, member.memberId, sequence)
      const snapshot = this.buildReleaseSnapshot({
        claims: releasedClaims, projected: projectedClaims, activities,
        memberId: member.memberId,
        projectRefs: this.workspaceProjectRefsFrom(this.state, request.workspaceId), sequence,
        cleanup: this.removeMemberThreadInbox(member.memberId, threadRefs, this.workspaceProjectRefsFrom(this.state, request.workspaceId)),
      })
      const operation: AgentTeamMemberWorkspaceLeftOperation = Object.freeze({
        ...this.operationBase(request, sequence), kind: 'team/member-workspace-left',
        data: Object.freeze({ workspaceId: request.workspaceId, memberId: member.memberId, ...snapshot }),
      })
      return this.commitOperation(operation, () => this.workspaceLeaveResult(operation))
    })
  }

  /**
   * Archive one Project: hidden from every surface, facts kept recoverable.
   * Every active Claim on the Project's Threads releases with one public
   * Activity per (owner, Thread), and every Member's Attention and markers
   * for those Threads clear — a hidden Project must not leave Tasks stuck in
   * progress behind it or phantom unread counts.
   */
  archiveProject(request: AgentTeamAuthorizedArchiveProjectRequest, options?: { readonly authorize?: () => void }): Promise<AgentTeamLedgerResult<AgentTeamArchiveProjectResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameProjectArchival(existing, request)
        return this.resolved(this.projectArchivalResult(existing))
      }
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const project = this.requireProject(request.workspaceId, request.projectRef)
      if (project.state === 'archived') throw new Error(`Project '${project.projectRef}' is already archived`)
      const nextProject = Object.freeze({ ...project, state: 'archived' as const })
      const threadRefs = this.projectThreadRefs(project.projectRef)
      const releasedClaims = [...this.state.claims.values()]
        .filter(claim => claim.state === 'active' && threadRefs.has(claim.threadRef))
        .map(claim => Object.freeze({ ...claim, state: 'released' as const }))
      const nextClaims = new Map(this.state.claims)
      for (const claim of releasedClaims) nextClaims.set(claim.claimRef, claim)
      const sequence = this.nextSequence()
      // Archiving a Project releases every owner's Claims, so one Activity per
      // (owner, Thread) with the owners sorted — the shape the validator
      // recomputes from the same projection.
      const owners = [...new Set(releasedClaims.map(claim => claim.owner))].sort()
      const activities = Object.freeze(owners.flatMap(owner => this.releaseSummaries(releasedClaims.filter(claim => claim.owner === owner), owner, sequence)))
      const snapshot = this.buildReleaseSnapshot({
        claims: releasedClaims, projected: nextClaims, activities,
        memberId: undefined, projectRefs: new Set([project.projectRef]), sequence,
        cleanup: this.projectArchivalInbox(threadRefs, project.projectRef),
      })
      const operation: AgentTeamProjectArchivedOperation = Object.freeze({
        ...this.operationBase(request, sequence), kind: 'team/project-archived',
        data: Object.freeze({ workspaceId: request.workspaceId, project: nextProject, ...snapshot }),
      })
      return this.commitOperation(operation, () => this.projectArchivalResult(operation))
    })
  }

  reply(request: AgentTeamAuthorizedReplyRequest): Promise<AgentTeamLedgerResult<AgentTeamReplyResult>> {
    return this.enqueue(async () => {
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      const { task, thread, projectRef } = this.threadContextForActor(actor, request.workspaceId, request)
      const v2 = this.state.rulesVersion >= 2
      const body = request.body.trim()
      if (body === '') throw new Error('message body must not be empty')
      const project = this.requireProject(request.workspaceId, projectRef)
      const parent = this.requireReplyParent(request, thread.threadRef)
      // Answering a Member delivers to them the way a mention does: a reply the
      // recipient never learns about is not a reply. Before version 2 the Human
      // is skipped — they read the Thread directly — as is the author's own
      // Message.
      const answered = parent === undefined || parent.sender === actor.memberId || (!v2 && parent.sender === AGENT_TEAM_HUMAN_MEMBER_ID)
        ? []
        : [parent.sender]
      const recipients = this.deliveryRecipientsFor(actor.memberId, projectRef, body, answered)
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameReply(existing, request, recipients)
        return this.resolved(this.replyResult(existing, v2 ? [] : this.undeliverableRecipients(actor, thread.threadRef, recipients)))
      }
      this.assertMentionTargets(project, recipients)
      const deferred = this.deferredThreadWrite(actor.memberId, task, thread, request.baseRevision)
      if (deferred !== undefined) return this.resolved(deferred)
      if (task?.resolution === 'closed') throw new Error(`Task '${task.taskRef}' is closed; reopen it before replying`)
      // An Agent cannot invite into an existing Thread, so a body mention the
      // Thread has never carried is dropped and reported back rather than
      // failing the send. Version 2 delivers every addressable recipient.
      const undelivered = v2 ? Object.freeze([] as AgentTeamMemberId[]) : this.undeliverableRecipients(actor, thread.threadRef, recipients)
      const delivered = undelivered.length === 0 ? recipients : recipients.filter(memberId => !undelivered.includes(memberId))
      // Version 2: a mention or an answer delivers one direct marker and never starts or resumes Attention.
      const unfollowedAgents = v2 ? [] : delivered.filter(memberId => this.state.members.has(memberId) && !this.isFollowing(thread.threadRef, memberId))
      const sequence = this.nextSequence()
      const base = this.operationBase(request, sequence)
      const message: AgentTeamMessage = Object.freeze({
        messageRef: this.ref('message'), projectRef, threadRef: thread.threadRef,
        ...(task === undefined ? {} : { taskRef: task.taskRef }), sender: request.actor.memberId, body,
        ...(request.resolvedAttachments === undefined ? {} : { attachments: request.resolvedAttachments }),
        ...(parent === undefined ? {} : { replyToMessageRef: parent.messageRef }),
        topLevel: false, sequence, occurredAt: base.occurredAt,
      })
      const nextThread: AgentTeamThread = Object.freeze({ ...thread, revision: sequence })
      const started = unfollowedAgents.map(memberId => this.startAttention(memberId, thread.threadRef, sequence, 'mention'))
      const inbox = this.messageInboxDelta(message, request.actor.memberId, delivered, started)
      const operation: AgentTeamThreadRepliedOperation = Object.freeze({
        ...base, kind: 'team/thread-replied',
        data: Object.freeze({ workspaceId: request.workspaceId, baseRevision: request.baseRevision,
          mentions: delivered, message, ...(task === undefined ? {} : { task }), thread: nextThread, inbox }),
      })
      return this.commitOperation(operation, () => this.replyResult(operation, undelivered))
    })
  }

  /**
   * Post one Main stream Message: the Project-level conversation outside every Thread. Any Project member may write; a
   * writer holding Main stream unread (an owner's ordinary unread, or any Member's markers) reads first.
   */
  postMainMessage(request: AgentTeamAuthorizedPostMainMessageRequest): Promise<AgentTeamLedgerResult<AgentTeamPostMainMessageResult>> {
    return this.enqueue(async () => {
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      const project = this.requireActiveProject(request.workspaceId, request.projectRef)
      const body = request.body.trim()
      if (body === '') throw new Error('message body must not be empty')
      const parent = this.requireMainReplyParent(request.replyToMessageRef, project.projectRef)
      const answered = parent === undefined || parent.sender === actor.memberId ? [] : [parent.sender]
      const recipients = this.deliveryRecipientsFor(actor.memberId, project.projectRef, body, answered)
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameMainMessage(existing, request, recipients)
        return this.resolved(this.mainPostResult(existing))
      }
      this.requireRulesVersion2('the Main stream')
      this.requireProjectWriteActor(actor, project.projectRef)
      this.assertMentionTargets(project, recipients)
      const unread = this.mainUnreadFrom(this.state, actor.memberId, project.projectRef)
      if (unread.length > 0 && !this.areMainEntriesVisible?.(actor.memberId,
        this.mainEntries(unread.map(item => item.source), unread), project.projectRef)) {
        return this.resolved(this.mainUnreadRequired(project.projectRef, unread))
      }
      const sequence = this.nextSequence()
      const base = this.operationBase(request, sequence)
      const message: AgentTeamMainMessage = Object.freeze({
        messageRef: this.ref('message'), projectRef: project.projectRef, scope: 'main', sender: actor.memberId, body,
        ...(request.resolvedAttachments === undefined ? {} : { attachments: request.resolvedAttachments }),
        ...(parent === undefined ? {} : { replyToMessageRef: parent.messageRef }), sequence, occurredAt: base.occurredAt,
      })
      const operation: AgentTeamMainMessagePostedOperation = Object.freeze({
        ...base, kind: 'team/main-message-posted',
        data: Object.freeze({ workspaceId: request.workspaceId, mentions: recipients, message,
          inbox: this.mainMessageInboxDelta(message, recipients) }),
      })
      return this.commitOperation(operation, () => this.mainPostResult(operation))
    })
  }

  /**
   * Acknowledge the Main stream through one sequence (default the head): an owner's watermark advances and the reader's
   * markers up to it are consumed. A read that changes neither writes nothing, like a Thread read.
   */
  readMainStream(request: AgentTeamAuthorizedMainStreamReadRequest, select?: (preview: AgentTeamMainStreamReadResult) => number): Promise<AgentTeamLedgerResult<AgentTeamMainStreamReadResult>> {
    return this.enqueue(async () => {
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      const project = this.requireActiveProject(request.workspaceId, request.projectRef)
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameMainRead(existing, request, project.projectRef)
        return this.resolved(this.mainReadResult(actor.memberId, project.projectRef, existing.data.readThroughSequence, [], this.receipt(existing)))
      }
      this.requireRulesVersion2('the Main stream')
      this.requireProjectReadActor(actor, project.projectRef)
      // Selection runs inside the queue against the state this write will
      // actually see, so an entry queued ahead of it is never skipped. The
      // preview derives the same bound without writing anything.
      const selected = select === undefined ? undefined : select(this.previewMainStreamRead({ ...request, actor }))
      const { readThrough, inbox, noOp, consumed } = this.planMainRead(actor.memberId, project.projectRef, request.readThroughSequence, selected)
      if (noOp) {
        return this.resolved(this.mainReadResult(actor.memberId, project.projectRef, readThrough, []))
      }
      const operation: AgentTeamMainStreamReadOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/main-stream-read',
        data: Object.freeze({ workspaceId: request.workspaceId, projectRef: project.projectRef, memberId: actor.memberId,
          readThroughSequence: readThrough, inbox }),
      })
      // The picture shows what the reader saw before this read, so it is taken ahead of the commit.
      const picture = this.mainReadPage(actor.memberId, project.projectRef, consumed, readThrough)
      return this.commitOperation(operation, () => Object.freeze({ receipt: this.receipt(operation), projectRef: project.projectRef, readThroughSequence: readThrough,
        entries: picture, consumedMarkers: consumed, standing: this.mainStandingFrom(this.state, actor.memberId, project.projectRef) }))
    })
  }

  /**
   * Answer what a Main stream read would return right now without committing
   * or acknowledging anything: the same page, consumed markers and post-read
   * standing the read would produce.
   */
  previewMainStreamRead(request: AgentTeamAuthorizedMainStreamReadRequest): AgentTeamMainStreamReadResult {
    const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
    const project = this.requireActiveProject(request.workspaceId, request.projectRef)
    this.requireRulesVersion2('the Main stream')
    this.requireProjectReadActor(actor, project.projectRef)
    const { readThrough, noOp, consumed } = this.planMainRead(actor.memberId, project.projectRef, request.readThroughSequence)
    const unread = this.mainUnreadFrom(this.state, actor.memberId, project.projectRef)
    const entries = new Map(this.mainReadPage(actor.memberId, project.projectRef, consumed, readThrough).map(entry => [entry.sequence, entry]))
    for (const entry of this.mainEntries(unread.filter(item => item.source.sequence <= readThrough).map(item => item.source), unread)) entries.set(entry.sequence, entry)
    return Object.freeze({ projectRef: project.projectRef, readThroughSequence: readThrough,
      entries: Object.freeze([...entries.values()].sort((left, right) => left.sequence - right.sequence)), consumedMarkers: consumed,
      standing: noOp ? this.mainStandingFrom(this.state, actor.memberId, project.projectRef)
        : this.mainStandingAfterRead(actor.memberId, project.projectRef, readThrough) })
  }

  /**
   * The bound one Main stream read acknowledges, and the delta committing it
   * would write. An explicit bound wins; without one the read acknowledges only
   * the first page of unread, so a backlog is read page by page, never skipped.
   * `hasBacklog` distinguishes a bound already chosen from one still defaulted.
   */
  private planMainRead(memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef, requested: number | undefined, selected?: number): {
    readThrough: number; inbox: AgentTeamInboxDelta; noOp: boolean; consumed: readonly AgentTeamMainMarker[] } {
    const head = this.mainHeadFrom(this.state, projectRef)
    const backlog = selected === undefined && requested === undefined
      ? this.mainUnreadFrom(this.state, memberId, projectRef) : []
    const readThrough = selected ?? requested
      ?? (backlog.length > MAIN_READ_PAGE_SIZE ? backlog[MAIN_READ_PAGE_SIZE - 1]!.source.sequence : head)
    if (!Number.isInteger(readThrough) || readThrough < 0 || readThrough > head) {
      throw new Error(`readThroughSequence must be an integer from 0 to the Main stream head ${head}`)
    }
    const prepared = this.prepareMainReadFrom(this.state, memberId, projectRef, readThrough)
    const noOp = !prepared.advances && isEmptyInboxDelta(prepared.inbox)
    return { readThrough, inbox: prepared.inbox, noOp, consumed: noOp ? [] : prepared.consumed }
  }

  /** Start a discussion or Task Thread: a Project owner's act. Mentions deliver a direct marker only; the creator alone follows. */
  startThread(request: AgentTeamAuthorizedStartThreadRequest): Promise<AgentTeamLedgerResult<AgentTeamStartThreadResult>> {
    return this.enqueue(async () => {
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      const project = this.requireActiveProject(request.workspaceId, request.projectRef)
      const body = request.body.trim()
      if (body === '') throw new Error('message body must not be empty')
      const recipients = this.deliveryRecipientsFor(actor.memberId, project.projectRef, body, [])
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameThreadStart(existing, request, recipients)
        return this.resolved(this.startThreadResult(existing))
      }
      this.requireRulesVersion2('starting a Thread')
      this.requireProjectWriteActor(actor, project.projectRef)
      this.requireProjectOwnerActor(actor, project.projectRef)
      this.assertMentionTargets(project, recipients)
      const sequence = this.nextSequence()
      const base = this.operationBase(request, sequence)
      const threadRef = this.ref('thread')
      const taskRef = request.kind === 'task' ? this.ref('task') : undefined
      const accountable = request.kind === 'task' ? this.resolveStartAccountable(project.projectRef, actor, request.accountable, 'starting') : undefined
      if (request.kind !== 'task' && (request.accountable !== undefined || request.sourceThreadRefs !== undefined || request.sourceMainRefs !== undefined)) throw new Error('only a Task accepts accountable and sourceThreadRefs or sourceMainRefs')
      const sourceMainRefs = request.sourceMainRefs
      if (sourceMainRefs !== undefined) this.validateMainSources(this.state, project.projectRef, sourceMainRefs)
      const sourceThreadRefs = request.kind === 'task' ? this.validateTaskSources(project.projectRef, request.sourceThreadRefs) : []
      const task = taskRef === undefined || accountable === undefined ? undefined
        : Object.freeze({ taskRef, projectRef: project.projectRef, threadRef, status: 'todo' as const, resolution: 'open' as const, accountable, sourceThreadRefs,
          ...(sourceMainRefs?.length ? { sourceMainRefs: Object.freeze([...sourceMainRefs]) } : {}) })
      const taskActivity = task === undefined ? undefined : Object.freeze({ activityRef: this.ref('activity'), kind: 'promote' as const,
        taskRef: task.taskRef, threadRef, actor: actor.memberId, sequence })
      const thread: AgentTeamThread = Object.freeze({ threadRef, ...(taskRef === undefined ? {} : { taskRef }), revision: sequence })
      const anchor: AgentTeamMessage = Object.freeze({
        messageRef: this.ref('message'), projectRef: project.projectRef, threadRef, ...(taskRef === undefined ? {} : { taskRef }),
        sender: actor.memberId, body,
        ...(request.resolvedAttachments === undefined ? {} : { attachments: request.resolvedAttachments }),
        topLevel: true, sequence, occurredAt: base.occurredAt,
      })
      const inbox = taskActivity === undefined
        ? this.messageInboxDelta(anchor, actor.memberId, recipients, [this.startAttention(actor.memberId, threadRef, sequence, 'thread-author')])
        : this.inboxDeltaForTaskResponsibility(this.state, task!, taskActivity, anchor, recipients)
      const operation: AgentTeamThreadStartedOperation = Object.freeze({
        ...base, kind: 'team/thread-started',
        data: Object.freeze({ workspaceId: request.workspaceId, projectRef: project.projectRef, kind: request.kind, mentions: recipients,
          anchor, ...(task === undefined ? {} : { task }), ...(taskActivity === undefined ? {} : { activity: taskActivity }), thread, inbox }),
      })
      return this.commitOperation(operation, () => this.startThreadResult(operation))
    })
  }

  /** One page of a Project's Main stream, oldest first, with the reader's own standing. Never writes. */
  mainStreamHistory(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamMainStreamHistoryRequest): AgentTeamMainStreamHistory {
    this.requireRulesVersion2('the Main stream')
    const authorized = this.assertActorForWorkspace(actor, request.workspaceId)
    const project = this.requireActiveProject(request.workspaceId, request.projectRef)
    this.requireProjectReadActor(authorized, project.projectRef)
    const limit = request.limit ?? 20
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('history limit must be an integer between 1 and 100')
    const sources = this.mainSourcesFrom(this.state, project.projectRef).filter(source => source.kind !== 'thread' || source.hidden !== true)
    const before = request.beforeSequence ?? (sources.at(-1)?.sequence ?? 0) + 1
    if (!Number.isInteger(before) || before < 1) throw new Error('beforeSequence must be a positive integer')
    const older = sources.filter(source => source.sequence < before)
    const page = older.slice(-limit)
    const unread = this.mainUnreadFrom(this.state, authorized.memberId, project.projectRef)
    return Object.freeze({ projectRef: project.projectRef, entries: this.mainEntries(page, unread),
      cursor: page.length === 0 ? before : page[0]!.sequence, hasMore: older.length > page.length,
      standing: this.mainStandingFrom(this.state, authorized.memberId, project.projectRef) })
  }

  /** One Member's unread Main stream entries, per Project, for the Host's wake: an owner's ordinary unread and every reader's markers. */
  mainNotificationFacts(memberId: AgentTeamMemberId): readonly { readonly project: AgentTeamProject; readonly entries: readonly AgentTeamMainTimelineEntry[] }[] {
    const result: { project: AgentTeamProject; entries: readonly AgentTeamMainTimelineEntry[] }[] = []
    for (const project of this.state.projects.values()) {
      if (this.visibleProject(project) === undefined || !this.participatesIn(memberId, project.workspaceId)) continue
      // An Attention row left behind by a Member that can no longer read the
      // Project delivers nothing. The Human owns every Project, so the gate
      // never has to be asked of it.
      if (memberId !== AGENT_TEAM_HUMAN_MEMBER_ID && !this.canReadProjectFrom(this.state, project.projectRef, memberId)) continue
      const unread = this.mainUnreadForNotification(memberId, project.projectRef)
      if (unread.length > 0) result.push({ project, entries: this.mainEntries(unread.map(item => item.source), unread) })
    }
    return Object.freeze(result)
  }

  promoteThread(request: AgentTeamAuthorizedPromoteThreadRequest): Promise<AgentTeamLedgerResult<AgentTeamPromoteThreadResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSamePromotion(existing, request)
        return this.resolved(this.promotionResult(existing))
      }
      const v2 = this.state.rulesVersion >= 2
      if (v2 && request.actor.kind === 'member') this.assertMemberActor(request.actor)
      else this.assertHumanActor(request.actor)
      const { task: existingTask, thread, projectRef } = this.threadContextForActor(request.actor, request.workspaceId, request)
      if (v2) this.requireProjectOwnerActor(request.actor, projectRef)
      if (existingTask !== undefined) throw new Error(`Thread '${thread.threadRef}' already has Task '${existingTask.taskRef}'`)
      const deferred = this.deferredThreadWrite(request.actor.memberId, undefined, thread, request.baseRevision)
      if (deferred !== undefined) return this.resolved(deferred)
      const sequence = this.nextSequence()
      const base = this.operationBase(request, sequence)
      const taskRef = this.ref('task')
      const accountable = this.resolveStartAccountable(projectRef, request.actor, request.accountable, 'promoting')
      const task: AgentTeamTask = Object.freeze({ taskRef, projectRef, threadRef: thread.threadRef, status: 'todo', resolution: 'open', accountable, sourceThreadRefs: [] })
      const nextThread: AgentTeamThread = Object.freeze({ threadRef: thread.threadRef, taskRef, revision: sequence })
      const activity: AgentTeamTaskActivity = Object.freeze({ activityRef: this.ref('activity'), kind: 'promote',
        taskRef, threadRef: thread.threadRef, actor: request.actor.memberId, sequence })
      const inbox = this.state.rulesVersion >= 2
        ? this.responsibilityInboxDeltaFrom(this.state, task, activity, request.actor.memberId, true)
        : this.promoteThreadInbox(activity, thread.threadRef)
      const operation: AgentTeamThreadPromotedOperation = Object.freeze({
        ...base, kind: 'team/thread-promoted',
        data: Object.freeze({ workspaceId: request.workspaceId, baseRevision: request.baseRevision,
          activity, task, thread: nextThread, inbox }),
      })
      return this.commitOperation(operation, () => this.promotionResult(operation))
    })
  }

  changeClaim(request: AgentTeamAuthorizedClaimRequest): Promise<AgentTeamLedgerResult<AgentTeamClaimResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameClaim(existing, request)
        return this.resolved(this.claimResult(existing))
      }
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      const { task, thread } = this.threadForActor(actor, request.workspaceId, request.taskRef)
      const deferred = this.deferredThreadWrite(actor.memberId, task, thread, request.baseRevision)
      if (deferred !== undefined) return this.resolved(deferred)
      if (task.resolution !== 'open') throw new Error(`Task '${task.taskRef}' is ${task.status}; reopen it before changing Claims`)
      if (actor.kind !== 'member') throw new Error('Human cannot change an Agent Claim')
      let claim: AgentTeamClaim
      let kind: AgentTeamClaimChangedOperation['kind']
      let activityKind: AgentTeamClaimActivity['kind']
      if (request.action === 'claim') {
        if (request.claimRef !== undefined) throw new Error('claim action does not accept claimRef')
        const direction = request.direction?.trim() ?? ''
        const normalizedDirection = this.normalizeDirection(direction)
        if (normalizedDirection === '') throw new Error('claim direction must not be empty')
        if ((this.state.claimsByTask.get(task.taskRef) ?? []).some(candidate =>
          candidate.state === 'active' && candidate.normalizedDirection === normalizedDirection)) {
          throw new Error(`Direction '${direction}' already has an active Claim`)
        }
        claim = Object.freeze({ claimRef: this.ref('claim'), taskRef: task.taskRef, threadRef: task.threadRef,
          owner: actor.memberId, direction, normalizedDirection, state: 'active' })
        kind = 'team/claim-created'
        activityKind = 'claim'
      } else {
        if (request.direction !== undefined) throw new Error(`${request.action} action does not accept direction`)
        const previous = request.claimRef === undefined ? undefined : this.state.claims.get(this.requireRefKey(this.state.claims, request.claimRef, 'claim', 'Claim'))
        if (previous === undefined) {
          throw new Error(`unknown Claim '${request.claimRef ?? ''}'${request.claimRef === undefined ? '' : this.unknownRefHint(request.claimRef, 'claim', 'Claim')}`)
        }
        if (previous.taskRef !== task.taskRef || previous.owner !== actor.memberId) {
          throw new Error(`Member can modify only its own Claim on this Task — ${recoveryFor('claim_owned_by_another').sentence({ refused: `claim ${previous.claimRef}` })}`)
        }
        if (previous.state !== 'active') throw new Error(`Claim '${previous.claimRef}' is already ${previous.state}`)
        claim = Object.freeze({ ...previous, state: request.action === 'done' ? 'done' : 'released' })
        kind = request.action === 'done' ? 'team/claim-done' : 'team/claim-released'
        activityKind = request.action
      }
      const sequence = this.nextSequence()
      const nextTask: AgentTeamTask = Object.freeze({ ...task, status: this.deriveTaskStatus(task.taskRef, claimsForTaskWith(this.state, task.taskRef, claim)) })
      const nextThread: AgentTeamThread = Object.freeze({ ...thread, revision: sequence })
      const activity: AgentTeamClaimActivity = Object.freeze({
        activityRef: this.ref('activity'), kind: activityKind, taskRef: task.taskRef,
        threadRef: task.threadRef, actor: actor.memberId, claimRef: claim.claimRef, sequence,
      })
      const ownAttention = request.action === 'claim' && actor.kind === 'member' && !this.isFollowing(thread.threadRef, actor.memberId)
        ? [this.startAttention(actor.memberId, thread.threadRef, sequence, 'claim')] : []
      const inbox = this.inboxDelta(ownAttention, [], [], [], this.responsibilityActivityRecipientsFrom(this.state, nextTask, actor.memberId)
        .map(memberId => Object.freeze({ memberId, threadRef: thread.threadRef, activityRef: activity.activityRef, sequence })))
      const operation: AgentTeamClaimChangedOperation = Object.freeze({
        ...this.operationBase(request, sequence), kind,
        data: Object.freeze({ workspaceId: request.workspaceId, baseRevision: request.baseRevision,
          activity, claim, task: nextTask, thread: nextThread, inbox }),
      }) as AgentTeamClaimChangedOperation
      return this.commitOperation(operation, () => this.claimResult(operation))
    })
  }

  transferTask(request: AgentTeamAuthorizedTransferTaskRequest): Promise<AgentTeamLedgerResult<AgentTeamTransferTaskResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        if (existing.kind !== 'team/task-accountable-changed' || !this.sameActor(existing.actor, request.actor)
          || existing.data.workspaceId !== request.workspaceId || existing.data.task.taskRef !== request.taskRef
          || existing.data.task.accountable !== request.target || existing.data.baseRevision !== request.baseRevision) this.throwRequestCollision(request.requestId)
        return this.resolved(this.transferTaskResult(existing))
      }
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      const { task, thread } = this.threadForActor(actor, request.workspaceId, request.taskRef)
      if (actor.kind === 'member' && (this.requireMember(actor.memberId).state !== 'enabled'
        || (task.resolution !== 'open' || task.accountable !== actor.memberId))) {
        throw new Error(`Only the current accountable can transfer an open Task (accountable_owner_required) — ${recoveryFor('accountable_owner_required').sentence({ taskRef: task.taskRef })}`)
      }
      const target = this.state.rulesVersion >= 3 && request.target !== AGENT_TEAM_HUMAN_MEMBER_ID
        ? this.resolveTransferTarget(task.projectRef, request.target)
        : this.resolveAccountable(task.projectRef, actor, request.target)
      if (target === task.accountable) throw new Error(`Task '${task.taskRef}' is already accountable to '${target}'`)
      const deferred = this.deferredThreadWrite(actor.memberId, task, thread, request.baseRevision)
      if (deferred !== undefined) return this.resolved(deferred)
      const sequence = this.nextSequence()
      const nextTask: AgentTeamTask = Object.freeze({ ...task, accountable: target })
      const nextThread: AgentTeamThread = Object.freeze({ ...thread, revision: sequence })
      const activity: AgentTeamTaskActivity = Object.freeze({ activityRef: this.ref('activity'), kind: 'transfer', taskRef: task.taskRef,
        threadRef: thread.threadRef, actor: actor.memberId, from: task.accountable, to: target, sequence })
      const attention = target === actor.memberId || this.isFollowing(thread.threadRef, target) ? []
        : [this.followAttention(target, thread.threadRef, 'accountable')]
      const ended = this.accountableFollowEndsFrom(this.state, task.accountable, task.taskRef, thread.threadRef)
      const inbox = this.inboxDelta(attention, ended, [], [], [{ memberId: target, threadRef: thread.threadRef, activityRef: activity.activityRef, sequence }])
      const operation: AgentTeamTaskAccountableChangedOperation = Object.freeze({ ...this.operationBase(request, sequence), kind: 'team/task-accountable-changed',
        data: Object.freeze({ workspaceId: request.workspaceId, baseRevision: request.baseRevision, activity, task: nextTask, thread: nextThread, inbox }) })
      return this.commitOperation(operation, () => this.transferTaskResult(operation))
    })
  }

  changeTask(request: AgentTeamAuthorizedTaskRequest): Promise<AgentTeamLedgerResult<AgentTeamTaskResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameTask(existing, request)
        return this.resolved(this.taskResult(existing))
      }
      this.assertActorForWorkspace(request.actor, request.workspaceId)
      const { task, thread } = this.threadForActor(request.actor, request.workspaceId, request.taskRef)
      if (request.actor.kind === 'member') {
        const member = this.requireMember(request.actor.memberId)
        if (member.state !== 'enabled') throw new Error(`Agent Member '${member.handle}' is ${member.state}`)
        if (request.action === 'accept') {
          // A Task handed to a plain member is verified by that member; everybody else still needs the
          // owner grant, and nobody who ever held a Claim may verify. The order keeps the two refusals distinct.
          if (this.heldTaskClaimFrom(this.state, task.taskRef, request.actor.memberId)) throw new Error(`An Agent who held any Claim cannot accept this Task (self_acceptance_forbidden) — ${recoveryFor('self_acceptance_forbidden').sentence({ taskRef: task.taskRef })}`)
          if (!this.isProjectOwnerFrom(this.state, task.projectRef, request.actor.memberId)
            && !(this.state.rulesVersion >= 3 && task.accountable === request.actor.memberId)) throw new Error(`Only a Project owner or the accountable can accept this Task (project_owner_required) — ${recoveryFor('project_owner_required').sentence({ projectRef: task.projectRef })}`)
        } else if (task.accountable !== request.actor.memberId) {
          throw new Error(`Only the accountable owner can ${request.action} this Task (accountable_owner_required) — ${recoveryFor('accountable_owner_required').sentence({ taskRef: task.taskRef })}`)
        }
      }
      if (request.action === 'reopen' && !this.accountableIsValidFrom(this.state, task)) throw new Error(`The previous accountable no longer takes part in the Project (accountable_target_invalid) — ${recoveryFor('accountable_target_invalid').sentence({ taskRef: task.taskRef })}`)
      const deferred = this.deferredThreadWrite(request.actor.memberId, task, thread, request.baseRevision)
      if (deferred !== undefined) return this.resolved(deferred)
      if (request.action === 'accept' && task.resolution !== 'open') throw new Error(`Task '${task.taskRef}' is already ${task.resolution}`)
      if (request.action === 'close' && task.resolution === 'closed') throw new Error(`Task '${task.taskRef}' is already closed`)
      // Acceptance normally waits for every Claim to finish (in_review);
      // a Human may also accept early while work is in progress, which then
      // completes the still-active Claims inside the same atomic operation.
      // A never-claimed todo Task may be accepted directly as well: work
      // finished outside the ledger is declared complete by the Human.
      if (request.action === 'accept' && request.actor.kind === 'member' && task.status !== 'in_review') {
        throw new Error(`An Agent may accept only an in_review Task; current status is '${task.status}' (accept_requires_in_review) — ${recoveryFor('accept_requires_in_review').sentence({ taskRef: task.taskRef })}`)
      }
      if (request.action === 'accept' && task.status !== 'in_review' && task.status !== 'in_progress' && task.status !== 'todo') {
        throw new Error(`Task '${task.taskRef}' must be in_review, in_progress, or todo before acceptance`)
      }
      const priorActiveClaims = (this.state.claimsByTask.get(task.taskRef) ?? []).filter(claim => claim.state === 'active')
      if (request.action === 'accept' && task.status === 'in_progress' && priorActiveClaims.length === 0) {
        throw new Error(`Task '${task.taskRef}' has no active Claims to complete for early acceptance`)
      }
      if (request.action === 'reopen' && task.resolution === 'open') throw new Error(`Task '${task.taskRef}' is already open`)
      const sequence = this.nextSequence()
      const claims = (this.state.claimsByTask.get(task.taskRef) ?? []).map(claim =>
        request.action === 'close' && claim.state === 'active' ? Object.freeze({ ...claim, state: 'released' as const })
          : request.action === 'accept' && claim.state === 'active' ? Object.freeze({ ...claim, state: 'done' as const })
            : claim)
      const releasedClaims = claims.filter(claim => claim.state === 'released' && this.state.claims.get(claim.claimRef)?.state === 'active')
      const completedClaims = claims.filter(claim => claim.state === 'done' && this.state.claims.get(claim.claimRef)?.state === 'active')
      // Every done Claim at commit time, pre-finished and atomically
      // completed alike, is the acceptance discriminator and the list accept
      // markers deliver from. Sorted lexically so replay validation compares
      // stably regardless of claim-ref generation order.
      const acceptedClaims = request.action === 'accept'
        ? claims.filter(claim => claim.state === 'done').sort((left, right) => left.claimRef.localeCompare(right.claimRef))
        : []
      const resolution = taskResolutionForAction(request.action)
      const status = this.deriveResolvedTaskStatus({ taskRef: task.taskRef, resolution }, claims)
      const nextTask: AgentTeamTask = Object.freeze({ ...task, resolution, status })
      const nextThread: AgentTeamThread = Object.freeze({ ...thread, revision: sequence })
      const activity: AgentTeamTaskActivity = Object.freeze({ activityRef: this.ref('activity'), kind: request.action,
        taskRef: task.taskRef, threadRef: task.threadRef, actor: request.actor.memberId, sequence,
        ...(releasedClaims.length === 0 ? {} : { releasedClaimRefs: Object.freeze(releasedClaims.map(claim => claim.claimRef)) }),
        ...(completedClaims.length === 0 ? {} : { completedClaimRefs: Object.freeze(completedClaims.map(claim => claim.claimRef)) }),
        ...(request.action === 'accept' ? { acceptedClaimRefs: Object.freeze(acceptedClaims.map(claim => claim.claimRef)) } : {}),
        ...(request.action === 'reopen' && task.accountable !== request.actor.memberId && !this.isFollowing(thread.threadRef, task.accountable)
          ? { refollowedMembers: Object.freeze([task.accountable]) } : request.action === 'reopen' ? { refollowedMembers: Object.freeze([]) } : {}) })
      const inbox = request.action === 'close'
        ? this.closeThreadInbox(activity, thread.threadRef)
        : request.action === 'reopen'
          ? this.reopenThreadInbox(activity, thread.threadRef)
          : this.withReminderCleanup(this.acceptThreadInbox(activity, thread.threadRef, acceptedClaims.map(claim => claim.owner)), this.state, thread.threadRef)
      const operation: AgentTeamTaskChangedOperation = Object.freeze({
        ...this.operationBase(request, sequence), kind: 'team/task-changed',
        data: Object.freeze({ workspaceId: request.workspaceId, baseRevision: request.baseRevision,
          activity, task: nextTask, thread: nextThread, claims: Object.freeze(claims), inbox }),
      })
      return this.commitOperation(operation, () => this.taskResult(operation))
    })
  }

  removeMember(request: AgentTeamAuthorizedRemoveMemberRequest): Promise<AgentTeamLedgerResult<AgentTeamRemoveMemberResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameRemoval(existing, request)
        return this.resolved(this.removalResult(existing))
      }
      this.assertHumanActor(request.actor)
      const member = this.requireMember(request.memberId)
      if (member.state === 'inactive') throw new Error(`Agent Member '${member.memberId}' is already inactive`)
      const nextMember = Object.freeze({ ...member, state: 'inactive' as const })
      const releasedClaims = [...this.state.claims.values()].filter(claim => claim.owner === member.memberId && claim.state === 'active')
        .map(claim => Object.freeze({ ...claim, state: 'released' as const }))
      const projectedClaims = new Map(this.state.claims)
      for (const claim of releasedClaims) projectedClaims.set(claim.claimRef, claim)
      const sequence = this.nextSequence()
      const activities = this.releaseSummaries(releasedClaims, member.memberId, sequence)
      const snapshot = this.buildReleaseSnapshot({
        claims: releasedClaims, projected: projectedClaims, activities,
        memberId: member.memberId, projectRefs: undefined, sequence,
        cleanup: this.removeMemberThreadInbox(member.memberId, new Set(this.state.threads.keys())),
      })
      const operation: AgentTeamMemberRemovedOperation = Object.freeze({
        ...this.operationBase(request, sequence), kind: 'team/member-removed',
        data: Object.freeze({ member: nextMember, ...snapshot }),
      })
      return this.commitOperation(operation, () => this.removalResult(operation))
    })
  }

  /**
   * Archive one Member: hidden from every surface, data kept recoverable.
   * The release shape matches removal — active Claims release with public
   * Activities and the Member's Attention/markers clear — because a hidden
   * Member must not leave Tasks stuck in progress or phantom unread counts.
   */
  archiveMember(request: AgentTeamAuthorizedArchiveMemberRequest, options?: { readonly authorize?: () => void }): Promise<AgentTeamLedgerResult<AgentTeamArchiveMemberResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameArchival(existing, request)
        return this.resolved(this.archivalResult(existing))
      }
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const member = this.requireMember(request.memberId)
      if (member.state === 'inactive') throw new Error(`Agent Member '${member.memberId}' is already inactive`)
      if (member.state === 'archived') throw new Error(`Agent Member '${member.memberId}' is already archived`)
      const nextMember = Object.freeze({ ...member, state: 'archived' as const })
      const releasedClaims = [...this.state.claims.values()].filter(claim => claim.owner === member.memberId && claim.state === 'active')
        .map(claim => Object.freeze({ ...claim, state: 'released' as const }))
      const projectedClaims = new Map(this.state.claims)
      for (const claim of releasedClaims) projectedClaims.set(claim.claimRef, claim)
      const sequence = this.nextSequence()
      const activities = this.releaseSummaries(releasedClaims, member.memberId, sequence)
      const snapshot = this.buildReleaseSnapshot({
        claims: releasedClaims, projected: projectedClaims, activities,
        memberId: member.memberId, projectRefs: undefined, sequence,
        cleanup: this.removeMemberThreadInbox(member.memberId, new Set(this.state.threads.keys())),
      })
      const operation: AgentTeamMemberArchivedOperation = Object.freeze({
        ...this.operationBase(request, sequence), kind: 'team/member-archived',
        data: Object.freeze({ member: nextMember, ...snapshot }),
      })
      return this.commitOperation(operation, () => this.archivalResult(operation))
    })
  }

  changeAttention(
    request: AgentTeamAuthorizedThreadAttentionRequest,
  ): Promise<AgentTeamLedgerResult<AgentTeamThreadAttentionResult | AgentTeamMainAttentionResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameAttention(existing, request)
        // Only the two Attention kinds can answer a replayed Attention request:
        // the assertion above already refused every other kind as a collision.
        if (existing.kind === 'team/main-attention-changed') {
          return this.resolved(this.mainAttentionResult(existing, existing.data.inbox.mainAttention?.set[0]))
        }
        return this.resolved(this.attentionResult(existing as AgentTeamThreadAttentionChangedOperation))
      }
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      // One scope per request: the Main stream is addressed by its own Project
      // ref and a Thread by its Thread or Task ref. Accepting both would make
      // the same request shape mean two different scopes depending on commit
      // history, so the Remote refuses what the tool already refuses.
      if (request.projectRef !== undefined && (request.threadRef !== undefined || request.taskRef !== undefined)) {
        throw new Error('A Main stream Attention request takes projectRef or a Thread ref, never both')
      }
      if (request.projectRef !== undefined) return this.writeMainAttention(actor, request)
      const { task, thread } = this.threadContextForActor(actor, request.workspaceId, request)
      const current = this.attentionFor(actor.memberId, thread.threadRef)
      if (request.action === 'follow') {
        // A closed Thread takes one write besides its resolution: the follow that returns somebody to it. Closing
        // ended every Attention row, so without this the follower set could never offer a target again.
        if (task?.resolution === 'closed' && this.state.rulesVersion < 4) throw new Error(`Task '${task.taskRef}' is closed; reopen it before following`)
        if (current !== undefined) throw new Error(`Member is already following Thread '${thread.threadRef}'`)
        const attention = this.followAttention(actor.memberId, thread.threadRef, 'self')
        const operation: AgentTeamThreadAttentionChangedOperation = Object.freeze({
          ...this.operationBase(request, this.nextSequence()), kind: 'team/thread-attention-changed',
          data: Object.freeze({ workspaceId: request.workspaceId, action: 'follow', memberId: actor.memberId,
            ...(task === undefined ? {} : { task }), thread, inbox: this.inboxDelta([attention]) }),
        })
        return this.commitOperation(operation, () => this.attentionResult(operation))
      }
      if (current === undefined) throw new Error(`Member is already unfollowed from Thread '${thread.threadRef}'`)
      if (task !== undefined && this.hasActiveClaim(actor.memberId, task.taskRef)) throw new Error(`Member cannot unfollow Thread '${thread.threadRef}' while owning an active Claim on Task '${task.taskRef}'; finish the work or release the Claim first`)
      const operation: AgentTeamThreadAttentionChangedOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/thread-attention-changed',
        data: Object.freeze({ workspaceId: request.workspaceId, action: 'unfollow', memberId: actor.memberId,
          ...(task === undefined ? {} : { task }), thread, inbox: this.inboxDelta([], [{ memberId: actor.memberId, threadRef: thread.threadRef }], [], this.directMarkersFor(actor.memberId, thread.threadRef)) }),
      })
      return this.commitOperation(operation, () => this.attentionResult(operation))
    })
  }

  /**
   * Follow or unfollow one Project's Main stream. Same shape as a Thread's
   * Attention: absent means the ordinary updates never reach this Member, present
   * means they do, and direct markers and responsibility Activities are untouched
   * either way. The Human's own row is derived, so the write is a no-op for them.
   */
  private async writeMainAttention(
    actor: AgentTeamHumanActor | AgentTeamMemberActor,
    request: AgentTeamAuthorizedThreadAttentionRequest,
  ): Promise<AgentTeamLedgerResult<AgentTeamMainAttentionResult>> {
    const project = this.requireActiveProject(request.workspaceId, request.projectRef!)
    // Reading and writing the Main stream both require Project membership, so
    // following one cannot be the door that gets a Member in.
    this.requireProjectWriteActor(actor, project.projectRef)
    const projectRef = project.projectRef
    const current = this.mainAttentionForFrom(this.state, actor.memberId, projectRef)
    if (request.action === 'follow') {
      if (current !== undefined) throw new Error(`Member is already following the Main stream of Project '${projectRef}'`)
      const attention = this.startMainAttention(actor.memberId, projectRef, (this.mainSourcesFrom(this.state, projectRef).at(-1)?.sequence ?? 0) + 1, 'self')
      const operation: AgentTeamMainAttentionChangedOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/main-attention-changed',
        data: Object.freeze({ workspaceId: request.workspaceId, action: 'follow', memberId: actor.memberId, project: project,
          inbox: this.inboxDelta([], [], [], [], [], [], [], [], [], [], [attention], []) }),
      })
      return this.commitOperation(operation, () => this.mainAttentionResult(operation, attention))
    }
    if (current === undefined) throw new Error(`Member is already unfollowed from the Main stream of Project '${projectRef}'`)
    // The Human's Attention is derived from owning the Project, so it cannot
    // end: an unfollow would record an operation that changes nothing while
    // answering as though the row was gone, and the next unfollow would
    // commit again. Refuse it instead of recording a lie.
    if (actor.memberId === AGENT_TEAM_HUMAN_MEMBER_ID) {
      throw new Error(`The Human's Main stream Attention follows from owning Project '${projectRef}' and cannot be unfollowed; read the stream to acknowledge its updates`)
    }
    const stored = this.state.mainAttention.get(mainAttentionKey(actor.memberId, projectRef))
    const operation: AgentTeamMainAttentionChangedOperation = Object.freeze({
      ...this.operationBase(request, this.nextSequence()), kind: 'team/main-attention-changed',
      data: Object.freeze({ workspaceId: request.workspaceId, action: 'unfollow', memberId: actor.memberId, project: project,
        inbox: this.inboxDelta([], [], [], [], [], [], [], [], [], [], [],
          stored === undefined ? [] : [{ memberId: actor.memberId, projectRef }]) }),
    })
    return this.commitOperation(operation, () => this.mainAttentionResult(operation, undefined))
  }

  /**
   * Append one Member-to-Member direct message as an audit-only operation.
   * A DM is pure delivery: no Project, Thread, revision, attention, or
   * markers change, so apply() is a marker and no projection state moves.
   */
  sendDm(request: AgentTeamAuthorizedDmRequest): Promise<AgentTeamLedgerResult<AgentTeamDmResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameDm(existing, request)
        return this.resolved(this.dmResult(existing))
      }
      // Only an enabled Member in this Workspace may send a DM; the Human is
      // not a sendable peer, and Members in other Workspaces are unreachable.
      const sender = this.assertActorForWorkspace(request.actor, request.workspaceId)
      if (sender.kind !== 'member') throw new Error('agent-team DM requires Member authority')
      const body = request.body.trim()
      if (body === '') throw new Error('DM body must not be empty')
      const recipient = this.requireMember(request.recipientMemberId)
      if (!this.participatesIn(recipient.memberId, request.workspaceId)) throw new Error(`Agent Member '${recipient.memberId}' is not in Workspace '${request.workspaceId}'`)
      if (recipient.state !== 'enabled') throw new Error(`Agent Member '${recipient.memberId}' is ${recipient.state}; DM delivery requires an enabled Member`)
      if (recipient.memberId === AGENT_TEAM_HUMAN_MEMBER_ID || !recipient.sessionId) throw new Error('DM recipient must be an Agent Member')
      if (recipient.memberId === sender.memberId) throw new Error('Members cannot DM themselves')
      const operation: AgentTeamDmSentOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/dm-sent',
        data: Object.freeze({ workspaceId: request.workspaceId, senderMemberId: sender.memberId,
          recipientMemberId: recipient.memberId, body }),
      })
      return this.commitOperation(operation, () => this.dmResult(operation))
    })
  }

  /**
   * Bounded adjacent context for a DM relay: the truncated body of the most
   * recent earlier DM between the two sessions, newest first. Returns
   * undefined when this is their first exchange. `excluding` skips the
   * operation id of the DM being delivered right now, so the context line is
   * the adjacent prior exchange rather than a self-reference. Direction
   * labels are from the reader's perspective: the reader is the recipient of
   * the DM being delivered, so messages the reader sent are `you → them`.
   */
  dmHistoryBetween(senderSessionId: SessionId, recipientMemberId: AgentTeamMemberId, excluding?: AgentTeamOperationId): string | undefined {
    const sender = [...this.state.members.values()].find(member => member.sessionId === senderSessionId)
    if (sender === undefined) return undefined
    for (let index = this.state.ordered.length - 1; index >= 0; index -= 1) {
      const operation = this.state.ordered[index]!
      if (operation.kind !== 'team/dm-sent' || operation.operationId === excluding) continue
      const sentByOther = operation.data.senderMemberId === sender.memberId && operation.data.recipientMemberId === recipientMemberId
      const sentByReader = operation.data.senderMemberId === recipientMemberId && operation.data.recipientMemberId === sender.memberId
      if (!sentByOther && !sentByReader) continue
      const direction = sentByOther ? 'them → you' : 'you → them'
      const truncated = characterLength(operation.data.body) > 160
        ? `${truncateToCharacters(operation.data.body, 160)}…` : operation.data.body
      return `(${direction}, at ${formatTeamTimestamp(operation.occurredAt)}) ${truncated}`
    }
    return undefined
  }

  attentionStatus(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: {
    workspaceId: WorkspaceId
    threadRef?: AgentTeamThreadRef | undefined
    taskRef?: AgentTeamTaskRef | undefined
  }): AgentTeamThreadAttentionStatus {
    const authorized = this.assertActorForWorkspace(actor, request.workspaceId)
    const { task, thread } = this.threadContextForActor(authorized, request.workspaceId, request, 'read')
    const attention = this.attentionFor(authorized.memberId, thread.threadRef)
    return Object.freeze({ ...(task === undefined ? {} : { task }), thread, ...(attention === undefined ? {} : { attention }) })
  }

  /** The reader's own Main stream Attention on one Project, answered without writing. */
  mainAttentionStatus(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: {
    workspaceId: WorkspaceId
    projectRef: AgentTeamProjectRef
  }): AgentTeamMainAttentionStatus {
    const authorized = this.assertActorForWorkspace(actor, request.workspaceId)
    const project = this.requireActiveProject(request.workspaceId, request.projectRef)
    this.requireProjectReadActor(authorized, project.projectRef)
    const attention = this.mainAttentionForFrom(this.state, authorized.memberId, project.projectRef)
    return Object.freeze({ project, ...(attention === undefined ? {} : { attention }) })
  }

  inbox(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamInboxRequest): AgentTeamInbox {
    const authorized = this.assertActorForWorkspace(actor, request.workspaceId)
    return this.inboxForWorkspaces(authorized, [request.workspaceId], request.limit)
  }

  memberInbox(actor: AgentTeamMemberActor, request: { readonly limit?: number }): AgentTeamInbox {
    const workspaces = this.workspacesOf(actor.memberId)
    for (const workspaceId of workspaces) this.assertActorForWorkspace(actor, workspaceId)
    return this.inboxForWorkspaces(actor, workspaces, request.limit)
  }

  private inboxForWorkspaces(authorized: AgentTeamHumanActor | AgentTeamMemberActor, workspaceIds: readonly WorkspaceId[], requestedLimit?: number): AgentTeamInbox {
    const limit = requestedLimit ?? 50
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('inbox limit must be an integer between 1 and 100')
    const taskNumbers = this.state.taskNumberByTask
    const unreadThreads = new Set<AgentTeamThreadRef>()
    // Candidates carry only what ranking and the totals need; a row's preview
    // text, actor and live Claim owners are materialized only for the rows
    // this response returns.
    type Candidate = { readonly workspaceId: WorkspaceId; readonly projectRef: AgentTeamProjectRef; readonly projectName: string
      readonly task?: AgentTeamTask; readonly taskNumber?: number; readonly thread: AgentTeamThread
      readonly unreadCount: number; readonly directCount: number
      readonly newestSequence: number; readonly newestOccurredAt: string; readonly newestActor: AgentTeamInboxActor
      readonly reminders: readonly import('./types/requests-results.ts').AgentTeamInboxReminder[]
      readonly attention?: AgentTeamThreadAttention }
    const candidates: Candidate[] = []
    for (const threadRef of this.inboxCandidateThreads(authorized.memberId)) {
      const thread = this.state.threads.get(threadRef)
      if (thread === undefined) continue
      const projectRef = this.projectRefForThread(thread.threadRef)
      if (projectRef === undefined) continue
      const project = this.state.projects.get(projectRef)
      if (project === undefined || !workspaceIds.includes(project.workspaceId)) continue
      if (this.visibleProject(project) === undefined) continue
      const workspaceId = project.workspaceId
      if (authorized.kind === 'member' && !this.canReadProjectFrom(this.state, projectRef, authorized.memberId)) continue
      const unread = this.unreadFor(authorized.memberId, thread.threadRef)
      const reminders = this.remindersFor(authorized.memberId, thread.threadRef)
      if (unread.length === 0 && reminders.length === 0) continue
      unreadThreads.add(thread.threadRef)
      const task = thread.taskRef === undefined ? undefined : this.state.tasks.get(thread.taskRef)
      const directCount = unread.filter(item => item.direct).length + reminders.length
      const attention = this.attentionFor(authorized.memberId, thread.threadRef)
      const newest = unread.at(-1)?.fact
      const latestReminder = reminders.at(-1)
      const reminderIsNewest = latestReminder !== undefined && latestReminder.sequence > (newest?.sequence ?? 0)
      const newestSequence = reminderIsNewest ? latestReminder.sequence : newest?.sequence ?? latestReminder?.sequence ?? 0
      const newestOccurredAt = reminderIsNewest ? latestReminder.occurredAt : newest?.occurredAt ?? latestReminder?.occurredAt ?? ''
      const newestActor = reminderIsNewest || newest === undefined
        ? Object.freeze({ memberId: AGENT_TEAM_HUMAN_MEMBER_ID, name: 'Agent Team' }) : this.inboxActorFor(newest)
      const taskNumber = task === undefined ? undefined : taskNumbers.get(task.taskRef)
      candidates.push({ workspaceId, projectRef, projectName: project.name,
        ...(task === undefined ? {} : { task }), ...(taskNumber === undefined ? {} : { taskNumber }), thread,
        unreadCount: unread.length + reminders.length, directCount, newestSequence, newestOccurredAt, newestActor, reminders,
        ...(attention === undefined ? {} : { attention }) })
    }
    candidates.sort((left, right) => right.directCount - left.directCount || right.newestSequence - left.newestSequence || left.thread.threadRef.localeCompare(right.thread.threadRef))
    const selected = candidates.slice(0, limit).map(candidate => Object.freeze({ workspaceId: candidate.workspaceId, projectRef: candidate.projectRef,
      projectName: candidate.projectName, ...(candidate.task === undefined ? {} : { task: candidate.task, responsibility: this.taskResponsibility(candidate.task, authorized.memberId) }),
      ...(candidate.taskNumber === undefined ? {} : { taskNumber: candidate.taskNumber }), thread: candidate.thread,
      unreadCount: candidate.unreadCount, directCount: candidate.directCount, reminders: candidate.reminders,
      previewText: boundedOpeningLine(this.threadAnchor(candidate.thread.threadRef).body, GIST_SOURCE_MAX_CHARACTERS),
      newestSequence: candidate.newestSequence, newestOccurredAt: candidate.newestOccurredAt,
      newestActor: candidate.newestActor, liveClaimOwners: this.liveClaimOwners(candidate.task),
      ...(candidate.attention === undefined ? {} : { attention: candidate.attention }) }))
    const recent = authorized.kind === 'human'
      ? this.recentInboxItems(authorized.memberId, workspaceIds[0]!, unreadThreads, taskNumbers)
      : Object.freeze([] as AgentTeamInboxItem[])
    const main = this.mainInboxItems(authorized.memberId, workspaceIds)
    return Object.freeze({ humanMemberId: this.initialization().data.humanMemberId,
      items: Object.freeze(selected), hasMore: candidates.length > selected.length, main, recent,
      totalUnreadCount: [...candidates, ...main].reduce((sum, item) => sum + item.unreadCount, 0),
      totalDirectCount: [...candidates, ...main].reduce((sum, item) => sum + item.directCount, 0) })
  }

  taskBoard(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamTaskBoardRequest): AgentTeamTaskBoard {
    const authorized = this.assertActorForWorkspace(actor, request.workspaceId)
    return this.taskBoardFor(authorized, [request.workspaceId], request)
  }

  memberTaskBoard(actor: AgentTeamMemberActor, request: Omit<AgentTeamTaskBoardRequest, 'workspaceId'>): AgentTeamTaskBoard {
    const workspaces = this.workspacesOf(actor.memberId)
    for (const workspaceId of workspaces) this.assertActorForWorkspace(actor, workspaceId)
    return this.taskBoardFor(actor, workspaces, request)
  }

  private threadTaskContext(task: AgentTeamTask | undefined, reader: AgentTeamMemberId) {
    return task === undefined ? {} : { task, sources: this.taskSources(task), responsibility: this.taskResponsibility(task, reader) }
  }

  private reviewRecipient(task: AgentTeamTask): AgentTeamInboxActor | undefined {
    return task.status === 'in_review' ? this.memberActor(this.verifierOfFrom(this.state, task)) : undefined
  }

  private taskResponsibility(task: AgentTeamTask, memberId: AgentTeamMemberId,
    executor = this.hasActiveClaim(memberId, task.taskRef)): AgentTeamTaskResponsibility {
    const human = memberId === AGENT_TEAM_HUMAN_MEMBER_ID
    const recipient = this.reviewRecipient(task)
    const nextAction = recipient?.memberId === memberId ? 'accept'
      : task.status === 'todo' && task.accountable === memberId ? 'organize'
      : task.status === 'in_progress' && executor ? 'execute' : undefined
    return Object.freeze({
      ...(nextAction === undefined ? {} : { nextAction }),
      ...(recipient === undefined ? {} : { reviewRecipient: recipient }),
      canAccept: human ? task.resolution === 'open' : recipient !== undefined
        && this.state.members.get(memberId)?.state === 'enabled' && this.canVerifyTaskFrom(this.state, task, memberId),
    })
  }

  private taskBoardFor(authorized: AgentTeamHumanActor | AgentTeamMemberActor, workspaceIds: readonly WorkspaceId[],
    request: Omit<AgentTeamTaskBoardRequest, 'workspaceId'>): AgentTeamTaskBoard {
    const memberId = authorized.memberId
    const finishedLimit = request.finishedLimit ?? TASK_BOARD_FINISHED_PER_PROJECT
    if (!Number.isInteger(finishedLimit) || finishedLimit < 1 || finishedLimit > 100) throw new Error('finished limit must be an integer between 1 and 100')
    if (request.projectRef !== undefined) {
      const project = this.state.projects.get(request.projectRef)
      if (project === undefined || !workspaceIds.includes(project.workspaceId)) throw new Error(`unknown Project ref '${request.projectRef}'`)
      this.requireActiveProject(project.workspaceId, request.projectRef)
      if (authorized.kind === 'member' && !this.canReadProjectFrom(this.state, request.projectRef, memberId)) throw new Error(`Agent Member '${memberId}' is not authorized for Project '${request.projectRef}'`)
    }
    const open: AgentTeamTaskBoardItem[] = []
    interface FinishedCandidate {
      readonly task: AgentTeamTask
      readonly project: AgentTeamProject
      readonly newest: AgentTeamThreadFact
      readonly executor: boolean
      readonly accountable: boolean
    }
    const finishedByProject = new Map<AgentTeamProjectRef, FinishedCandidate[]>()
    const buildItem = (task: AgentTeamTask, project: AgentTeamProject, newest: AgentTeamThreadFact, executor: boolean, accountable: boolean): AgentTeamTaskBoardItem => {
      const responsibility = this.taskResponsibility(task, memberId, executor)
      return Object.freeze({ workspaceId: project.workspaceId, projectRef: project.projectRef, projectName: project.name,
        task, taskNumber: this.state.taskNumberByTask.get(task.taskRef) ?? 0, threadRef: task.threadRef,
        subject: boundedOpeningLine(this.threadAnchor(task.threadRef).body, GIST_SOURCE_MAX_CHARACTERS),
        liveClaimOwners: this.liveClaimOwners(task), accountableOwner: {
          ...this.memberActor(task.accountable),
          ...(this.state.members.get(task.accountable)?.state === undefined ? {} : { state: this.state.members.get(task.accountable)!.state }),
        },
        lastActivitySequence: newest.sequence, lastActivityAt: newest.occurredAt,
        relation: accountable ? 'accountable' : executor ? 'executor' : authorized.kind === 'human' || this.isProjectOwnerFrom(this.state, task.projectRef, memberId) ? 'project-owner' : 'none',
        ...responsibility, needsAcceptance: responsibility.nextAction === 'accept' })
    }
    for (const task of this.state.tasks.values()) {
      if (request.pending === true && task.resolution !== 'open') continue
      if (request.projectRef !== undefined && task.projectRef !== request.projectRef) continue
      const project = this.visibleProject(this.state.projects.get(task.projectRef))
      if (project === undefined || !workspaceIds.includes(project.workspaceId)) continue
      if (authorized.kind === 'member' && !this.canReadProjectFrom(this.state, task.projectRef, memberId)) continue
      const executor = this.hasActiveClaim(memberId, task.taskRef)
      const accountable = task.accountable === memberId
      // A Member's pending work is always on an owned or claimed Task. Human may also be the fallback verifier.
      if ((request.mine === true || (request.pending === true && authorized.kind === 'member')) && !executor && !accountable) continue
      const newest = (this.state.factsByThread.get(task.threadRef) ?? []).at(-1)
      if (newest === undefined) continue
      if (task.status === 'done' || task.status === 'closed') {
        const finished = finishedByProject.get(task.projectRef) ?? []
        finished.push({ task, project, newest, executor, accountable })
        finishedByProject.set(task.projectRef, finished)
      } else {
        const item = buildItem(task, project, newest, executor, accountable)
        if (request.pending !== true || item.nextAction !== undefined) open.push(item)
      }
    }
    const newestFirst = (left: AgentTeamTaskBoardItem, right: AgentTeamTaskBoardItem) => right.lastActivitySequence - left.lastActivitySequence
    const newestCandidateFirst = (left: FinishedCandidate, right: FinishedCandidate) => right.newest.sequence - left.newest.sequence
    const sortedByProject = [...finishedByProject.values()].map(items => items.sort(newestCandidateFirst))
    // A full page is not proof of an older one, and a Client that cannot tell a
    // page that ends here from a page the Host cut will offer a control that
    // changes nothing. Only the Host knows which it was, so it says so.
    const finishedTruncated = sortedByProject.some(items => items.length > finishedLimit)
    const finished = sortedByProject.flatMap(items => items.slice(0, finishedLimit)
      .map(candidate => buildItem(candidate.task, candidate.project, candidate.newest, candidate.executor, candidate.accountable))).sort(newestFirst)
    return Object.freeze({ humanMemberId: this.initialization().data.humanMemberId, open: Object.freeze(open.sort(newestFirst)),
      finished: Object.freeze(finished), finishedTruncated })
  }

  private mainInboxItems(memberId: AgentTeamMemberId, workspaceIds: readonly WorkspaceId[]): readonly AgentTeamMainInboxItem[] {
    const rows: AgentTeamMainInboxItem[] = []
    for (const project of this.state.projects.values()) {
      if (!workspaceIds.includes(project.workspaceId) || this.visibleProject(project) === undefined) continue
      if (memberId !== AGENT_TEAM_HUMAN_MEMBER_ID && !this.canReadProjectFrom(this.state, project.projectRef, memberId)) continue
      const unread = this.mainUnreadForNotification(memberId, project.projectRef)
      if (unread.length === 0) continue
      const newest = unread.at(-1)!
      const entry = this.mainEntry(newest.source, true, newest.direct)
      const previewText = entry.kind === 'message' ? boundedOpeningLine(entry.message.body, GIST_SOURCE_MAX_CHARACTERS)
        : entry.kind === 'thread-card' ? entry.card.anchor.preview : undefined
      rows.push(Object.freeze({ workspaceId: project.workspaceId, projectRef: project.projectRef, projectName: project.name,
        unreadCount: unread.length, directCount: unread.filter(item => item.direct).length,
        ...(previewText === undefined ? {} : { previewText }), newestSequence: newest.source.sequence, newestOccurredAt: entry.occurredAt,
        newestActor: this.memberActor(this.mainProducerFrom(this.state, newest.source) ?? this.initialization().data.humanMemberId) }))
    }
    rows.sort((left, right) => right.directCount - left.directCount || right.newestSequence - left.newestSequence)
    return Object.freeze(rows)
  }

  private inboxActorFor(fact: AgentTeamThreadFact): AgentTeamInboxActor {
    return this.memberActor(fact.kind === 'message' ? fact.message.sender : fact.activity.actor)
  }

  /**
   * One Member as a row draws them: the id carries the identity hue, the handle
   * the initial. The Human is the one Member the Agent roster never holds, so
   * their row reads the runtime display name rather than falling back to the
   * durable `member:human` id — the same name every other seat and @ matching
   * already use.
   */
  private memberActor(memberId: AgentTeamMemberId): AgentTeamInboxActor {
    if (memberId === this.initialization().data.humanMemberId) return Object.freeze({ memberId, name: this.humanHandle })
    return Object.freeze({ memberId, name: this.state.members.get(memberId)?.handle ?? memberId })
  }

  /**
   * The people a Task still has on it, resolved the way a row draws them: owners
   * of its live Claims, in claim order, deduped. A released Claim is not work,
   * and a done or closed Task keeps its Claims as history rather than as
   * presence — deliberately the same rule the Project feed applies to the same
   * Task, so 「谁在这个 Task 上」 never acquires a second definition.
   */
  private liveClaimOwners(task: AgentTeamTask | undefined): readonly AgentTeamInboxActor[] {
    if (task === undefined || (task.status !== 'in_progress' && task.status !== 'in_review')) return Object.freeze([] as AgentTeamInboxActor[])
    const owners: AgentTeamMemberId[] = []
    for (const claim of this.claimsForTask(task.taskRef)) {
      if (claim.state === 'released' || owners.includes(claim.owner)) continue
      owners.push(claim.owner)
    }
    return Object.freeze(owners.map(owner => this.memberActor(owner)))
  }

  /**
   * The Human Inbox's 「最近活跃」 slice: the Threads this reader has written in, a
   * durable way back into work. Participation is the whole admission rule,
   * whether or not the reader follows the Thread; starting a Thread counts
   * because it writes its anchor. Attention plays no part: it decides what
   * notifies a reader, and a reply does not implicitly follow a Thread. A
   * Thread the reader later unfollowed stays, since unfollowing stops
   * notifications, not the record. Threads still holding unread are excluded
   * because the unread queue already carries them. Newest activity first,
   * bounded by `RECENT_INBOX_LIMIT`. Rows have the same shape as unread rows
   * with every count at zero.
   */
  private recentInboxItems(memberId: AgentTeamMemberId, workspaceId: WorkspaceId,
    unreadThreads: ReadonlySet<AgentTeamThreadRef>, taskNumbers: ReadonlyMap<AgentTeamTaskRef, number>): readonly AgentTeamInboxItem[] {
    interface RecentCandidate {
      readonly projectRef: AgentTeamProjectRef
      readonly projectName: string
      readonly thread: AgentTeamThread
      readonly newest: AgentTeamThreadFact
    }
    const candidates: RecentCandidate[] = []
    for (const threadRef of this.state.threadsByWriter.get(memberId) ?? []) {
      if (unreadThreads.has(threadRef)) continue
      const thread = this.state.threads.get(threadRef)
      if (thread === undefined) continue
      const projectRef = this.projectRefForThread(thread.threadRef)
      if (projectRef === undefined) continue
      const project = this.state.projects.get(projectRef)
      if (project === undefined || project.workspaceId !== workspaceId) continue
      if (this.visibleProject(project) === undefined) continue
      const facts = this.state.factsByThread.get(thread.threadRef)
      if (facts === undefined || facts.length === 0) continue
      candidates.push({ projectRef, projectName: project.name, thread, newest: facts[facts.length - 1]! })
    }
    candidates.sort((left, right) => right.newest.sequence - left.newest.sequence || left.thread.threadRef.localeCompare(right.thread.threadRef))
    return Object.freeze(candidates.slice(0, RECENT_INBOX_LIMIT).map(({ projectRef, projectName, thread, newest }) => {
      const task = thread.taskRef === undefined ? undefined : this.state.tasks.get(thread.taskRef)
      const taskNumber = task === undefined ? undefined : taskNumbers.get(task.taskRef)
      return Object.freeze({ workspaceId, projectRef, projectName,
        ...(task === undefined ? {} : { task, responsibility: this.taskResponsibility(task, memberId) }), ...(taskNumber === undefined ? {} : { taskNumber }), thread,
        unreadCount: 0, directCount: 0,
        previewText: boundedOpeningLine(this.threadAnchor(thread.threadRef).body, GIST_SOURCE_MAX_CHARACTERS),
        newestSequence: newest.sequence, newestOccurredAt: newest.occurredAt,
        newestActor: this.inboxActorFor(newest), liveClaimOwners: this.liveClaimOwners(task), reminders: [] })
    }))
  }

  /**
   * Threads that can hold unread facts for one reader, from the per-reader
   * derived indexes: Attention follows plus direct and activity markers.
   * Every unread source is covered — ordinary unread requires Attention, and
   * marker unread requires a marker — so no full Thread scan is needed.
   */
  private inboxCandidateThreads(memberId: AgentTeamMemberId): Iterable<AgentTeamThreadRef> {
    const refs = new Set<AgentTeamThreadRef>()
    for (const source of [this.state.attentionThreadsByMember.get(memberId), this.state.directMarkersByMember.get(memberId), this.state.activityMarkersByMember.get(memberId), this.state.reminderMarkersByMember.get(memberId)]) {
      for (const threadRef of source?.keys() ?? []) refs.add(threadRef)
    }
    return refs
  }

  /** Model-visible notification material derived from the recipient's current durable unread state. */
  notificationFacts(memberId: AgentTeamMemberId, request?: AgentTeamInboxRequest): readonly {
    readonly item: AgentTeamInboxItem
    readonly facts: readonly AgentTeamThreadReadFact[]
    readonly reminders: readonly import('./types/requests-results.ts').AgentTeamInboxReminder[]
  }[] {
    const member = this.requireMember(memberId)
    if (request !== undefined && !this.participatesIn(memberId, request.workspaceId)) throw new Error('Member cannot inspect another Workspace')
    const actor = { kind: 'member' as const, memberId, handle: member.handle }
    return this.withNotificationReadSet(memberId, () => {
      const inbox = request === undefined ? this.memberInbox(actor, {}) : this.inbox(actor, request)
      return Object.freeze(inbox.items.map(item => Object.freeze({ item,
        facts: this.notificationReadSet?.facts.get(item.thread.threadRef) ?? this.unreadFor(memberId, item.thread.threadRef), reminders: item.reminders })))
    })
  }

  /**
   * Thread, Main and Member-reminder notification material share one bounded
   * read set for one delivery attempt. A Member reminder is the third unread
   * source: it belongs to no Thread, so it rides the same private notice.
   */
  notificationSnapshot(memberId: AgentTeamMemberId): {
    readonly threads: ReturnType<AgentTeamLedger['notificationFacts']>
    readonly main: ReturnType<AgentTeamLedger['mainNotificationFacts']>
    readonly memberReminders: readonly AgentTeamUnreadMemberReminder[]
    readonly workers: readonly AgentTeamWorkerAnswer[]
  } {
    return this.withNotificationReadSet(memberId, () => {
      const threads = this.notificationFacts(memberId)
      // The answers behind the Worker facts this wake names. A notice carries
      // what the Worker said, which the Thread never holds, so the reader's own
      // run is the one thing the wake has to look up out of band.
      const workerRefs = new Set<AgentTeamWorkerRef>()
      for (const thread of threads) {
        for (const entry of thread.facts) {
          const activity = entry.fact.kind === 'activity' ? entry.fact.activity : undefined
          if (entry.direct && activity?.kind === 'worker_settled') workerRefs.add(activity.workerRef)
        }
      }
      const workers = [...workerRefs].flatMap(workerRef => {
        const answer = this.workerAnswerFor(memberId, workerRef)
        return answer === undefined ? [] : [answer]
      })
      return { threads, main: this.mainNotificationFacts(memberId), memberReminders: this.unreadMemberRemindersFor(memberId), workers }
    })
  }

  private withNotificationReadSet<T>(memberId: AgentTeamMemberId, read: () => T): T {
    const previous = this.notificationReadSet
    if (previous?.memberId === memberId) return read()
    this.notificationReadSet = { memberId, facts: new Map(), main: new Map() }
    try {
      return read()
    } finally {
      this.notificationReadSet = previous
    }
  }

  private mainUnreadForNotification(memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef): readonly MainUnreadItem[] {
    const readSet = this.notificationReadSet
    if (readSet?.memberId === memberId && readSet.main.has(projectRef)) return readSet.main.get(projectRef)!
    const unread = this.mainUnreadFrom(this.state, memberId, projectRef)
    if (readSet?.memberId === memberId) readSet.main.set(projectRef, unread)
    return unread
  }

  /**
   * Answer what a read would return right now without committing or
   * acknowledging anything. The Host uses this to see the bounded batch it can
   * deliver before deciding which prefix it actually did deliver.
   */
  previewThreadRead(request: AgentTeamAuthorizedThreadReadRequest): AgentTeamThreadReadResult {
    const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
    return this.readPicture(this.prepareRead(actor.memberId, request.workspaceId, request))
  }

  readThread(request: AgentTeamAuthorizedThreadReadRequest, select?: (preview: AgentTeamThreadReadResult) => number): Promise<AgentTeamThreadReadOutcome> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameThreadRead(existing, request)
        const selectedThroughSequence = isThreadReadSnapshot(existing.data) ? undefined : existing.data.selectedThroughSequence
        const current = this.prepareRead(existing.data.memberId, existing.data.workspaceId, { ...request,
          ...(selectedThroughSequence === undefined ? {} : { selectedThroughSequence: 0 }) })
        return Object.freeze({ value: Object.freeze({ receipt: this.receipt(existing), ...this.readPicture(current),
          ...(selectedThroughSequence === undefined ? {} : { readThroughSequence: existing.data.readThroughSequence }) }), committed: false })
      }
      const actor = this.assertActorForWorkspace(request.actor, request.workspaceId)
      // Selection runs inside the queue against the state this write will
      // actually see, so a fact queued ahead of it is never skipped.
      const selectedThroughSequence = select === undefined
        ? request.selectedThroughSequence
        : select(this.previewThreadRead({ ...request, actor }))
      const prepared = this.prepareRead(actor.memberId, request.workspaceId, { ...request, selectedThroughSequence })
      // A read whose Inbox delta is empty writes nothing: the watermark does
      // not advance and no marker is consumed. It answers with the same picture
      // and no receipt, so the caller learns "no operation" from the result's
      // committed flag, never from a sequence this read did not write.
      if (isEmptyInboxDelta(prepared.inbox)) return Object.freeze({ value: this.readPicture(prepared), committed: false })
      // The record carries progress, not the picture: the Thread, its facts,
      // the anchor and the reader's Attention are projection state every replay
      // already holds.
      const data: AgentTeamThreadReadReceipt = Object.freeze({ workspaceId: request.workspaceId, memberId: actor.memberId,
        threadRef: prepared.thread.threadRef, ...(prepared.task === undefined ? {} : { taskRef: prepared.task.taskRef }),
        readThroughSequence: prepared.readThroughSequence,
        ...(prepared.selectedThroughSequence === undefined ? {} : { selectedThroughSequence: prepared.selectedThroughSequence }),
        inbox: prepared.inbox })
      const operation: AgentTeamThreadReadOperation = Object.freeze({
        ...this.operationBase(request, this.nextSequence()), kind: 'team/thread-read', data,
      })
      return this.commitOperation(operation, () => Object.freeze({ receipt: this.receipt(operation), ...this.readPicture(prepared) }))
    })
  }

  threadObservations(actor: AgentTeamHumanActor, request: AgentTeamThreadObservationsRequest): AgentTeamThreadObservations {
    this.assertHumanActor(actor)
    const { task, thread } = this.threadContextForActor(actor, request.workspaceId, request, 'read')
    const limit = request.limit ?? 50
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('observation limit must be an integer between 1 and 100')
    const threadRef = thread.threadRef
    // Both slices are replay-derived: the observation log is appended by
    // committed Inbox deltas in ledger order, and the live follower set is
    // the same Attention index the follow history converges to.
    const log = this.state.observationsByThread.get(threadRef) ?? []
    const observations = log.slice(-limit)
      .map(event => Object.freeze({ sequence: event.sequence, threadRef, ...(task === undefined ? {} : { taskRef: task.taskRef }),
        memberId: event.memberId, action: event.action }))
    return Object.freeze({ items: Object.freeze(observations), hasMore: log.length > observations.length,
      followers: Object.freeze([...this.state.attentionByThread.get(threadRef) ?? []]) })
  }

  /** Every operation carrying an inbox delta drives the Inbox projection; the payload shape decides, not a per-kind list. */
  private attentionDelta(operation: AgentTeamOperation): AgentTeamInboxDelta | undefined {
    return 'inbox' in operation.data ? operation.data.inbox : undefined
  }

  /** Attachment ids referenced by any stored Message — the GC's keep-set oracle. */
  referencedAttachmentIds(): Set<AgentTeamAttachmentId> {
    const referenced = new Set<AgentTeamAttachmentId>()
    for (const fact of this.state.orderedFacts) {
      if (fact.kind !== 'message') continue
      for (const attachment of fact.message.attachments ?? []) referenced.add(attachment.attachmentId)
    }
    for (const source of this.state.mainSourceByRef.values()) {
      if (source.kind !== 'message') continue
      for (const attachment of source.message.attachments ?? []) referenced.add(attachment.attachmentId)
    }
    return referenced
  }

  threadHistory(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamThreadHistoryRequest): AgentTeamThreadHistory {
    const authorized = this.assertActorForWorkspace(actor, request.workspaceId)
    const { task, thread } = this.threadContextForActor(authorized, request.workspaceId, request, 'read')
    const limit = request.limit ?? 20
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('history limit must be an integer between 1 and 100')
    const before = request.beforeSequence ?? this.currentTail(thread.threadRef) + 1
    if (!Number.isInteger(before) || before < 1) throw new Error('beforeSequence must be a positive integer')
    const threadFacts = this.threadFacts(thread.threadRef)
    const end = firstIndexWithSequenceAtLeast(threadFacts, before)
    const start = Math.max(0, end - limit)
    const facts = threadFacts.slice(start, end)
    const anchor = this.threadAnchor(thread.threadRef)
    return Object.freeze({ ...this.threadTaskContext(task, authorized.memberId), thread, anchor,
      anchorMentions: this.state.mentionsByMessage.get(anchor.messageRef) ?? [],
      claims: task === undefined ? Object.freeze([]) : this.claimsForTask(task.taskRef), facts: Object.freeze(facts),
      taskCards: this.derivedTaskCards(thread.threadRef),
      cursor: facts.length === 0 ? before : facts[0]!.sequence, hasMore: start > 0 })
  }

  /**
   * The Tasks this discussion spawned, as the cards the Thread renders at their creation points. Each card is the Main
   * stream's own `mainThreadCard` projection of the Task's Thread, so the two faces cannot drift apart.
   */
  private derivedTaskCards(sourceRef: string): readonly AgentTeamThreadTaskCard[] {
    const cards: AgentTeamThreadTaskCard[] = []
    for (const taskRef of this.state.tasksBySource.get(sourceRef) ?? []) {
      const task = this.state.tasks.get(taskRef)!
      const anchor = this.state.anchorByThread.get(task.threadRef)
      if (anchor === undefined) continue
      const card = this.mainThreadCard(task.threadRef)
      // The Task's own Thread always carries its taskRef, so the facet is present; the guard is what tells the type so.
      if (card.task === undefined) continue
      cards.push(Object.freeze({ sequence: anchor.sequence, card: { ...card, task: card.task } }))
    }
    return Object.freeze(cards.sort((left, right) => left.sequence - right.sequence
      || left.card.task.taskRef.localeCompare(right.card.task.taskRef)))
  }

  listClaims(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: { workspaceId: WorkspaceId; taskRef: AgentTeamTaskRef }): AgentTeamClaimList {
    const authorized = this.assertActorForWorkspace(actor, request.workspaceId)
    const { task, thread } = this.threadForActor(authorized, request.workspaceId, request.taskRef, 'read')
    return Object.freeze({ task, thread, claims: this.claimsForTask(task.taskRef) })
  }

  getTask(taskRef: AgentTeamTaskRef): AgentTeamTask | undefined {
    return this.state.tasks.get(taskRef)
  }

  getClaim(claimRef: AgentTeamClaimRef): AgentTeamClaim | undefined {
    return this.state.claims.get(claimRef)
  }

  /** Navigation facts for message-body Thread refs; unknown refs are omitted. */
  resolveThreadRefs(workspaceId: WorkspaceId, threadRefs: readonly AgentTeamThreadRef[]): AgentTeamResolvedThreadRef[] {
    const numbers = this.taskNumbers(workspaceId)
    const resolved: AgentTeamResolvedThreadRef[] = []
    for (const threadRef of threadRefs) {
      const key = this.uniqueRefKey(this.state.threads, threadRef, 'thread')
      const thread = key === undefined ? undefined : this.state.threads.get(key)
      const projectRef = thread === undefined ? undefined : this.projectRefForThread(thread.threadRef)
      const project = projectRef === undefined ? undefined : this.state.projects.get(projectRef)
      if (thread === undefined || projectRef === undefined || project?.workspaceId !== workspaceId || this.visibleProject(project) === undefined) continue
      const task = thread.taskRef === undefined ? undefined : this.state.tasks.get(thread.taskRef)
      resolved.push(Object.freeze({
        threadRef: thread.threadRef,
        projectRef,
        ...(task === undefined ? {} : { taskRef: task.taskRef, taskNumber: numbers.get(task.taskRef) ?? 0 }),
        title: boundedOpeningLine(this.threadAnchor(thread.threadRef).body, GIST_SOURCE_MAX_CHARACTERS),
      }))
    }
    return resolved
  }

  /**
   * Context for Messages cited by `replyToMessageRef`; unknown refs are omitted.
   *
   * A reply stores only its parent's identity, so the author and the excerpt a
   * quote block renders are derived here from the recorded Message. Resolving
   * through the ledger rather than the reader's loaded window is what lets a
   * quote survive history paging — the parent may be far outside the facts the
   * reader currently holds.
   */
  resolveMessageRefs(workspaceId: WorkspaceId, messageRefs: readonly AgentTeamMessageRef[]): AgentTeamResolvedMessageRef[] {
    const resolved: AgentTeamResolvedMessageRef[] = []
    for (const messageRef of messageRefs) {
      const main = this.state.mainSourceByRef.get(messageRef)
      if (main?.kind === 'message') {
        if (this.visibleProject(this.state.projects.get(main.message.projectRef))?.workspaceId !== workspaceId) continue
        resolved.push(Object.freeze({ messageRef, sender: main.message.sender, excerpt: boundedOpeningLine(main.message.body, GIST_SOURCE_MAX_CHARACTERS) }))
        continue
      }
      const message = this.state.messagesByRef.get(messageRef)
      if (message === undefined) continue
      const project = this.state.projects.get(message.projectRef)
      if (this.visibleProject(project)?.workspaceId !== workspaceId) continue
      resolved.push(Object.freeze({
        messageRef: message.messageRef,
        threadRef: message.threadRef,
        sender: message.sender,
        excerpt: boundedOpeningLine(message.body, GIST_SOURCE_MAX_CHARACTERS),
      }))
    }
    return resolved
  }

  /**
   * Read one Message back verbatim, inside the Thread that carries it.
   *
   * Authorization comes first and comes from the Thread: a reader must be able
   * to address the Thread at all, which is where membership and Project
   * archival are decided, so this opens no path that reading the Thread did
   * not already open. The Message is then looked up by identity in the index —
   * never by position — so a ref resolves the same Message whatever else has
   * been written since, and an answer can never quietly become a neighbour.
   *
   * The body is returned whole. The quote a Message renders is a bounded
   * summary by design; this is the other thing, for the reader that has to
   * answer it.
   */
  readMessage(actor: AgentTeamHumanActor | AgentTeamMemberActor, request: AgentTeamReadMessageRequest): AgentTeamReadMessageResult {
    if ((request.threadRef === undefined) === (request.projectRef === undefined)) throw new Error('readMessage needs exactly one of threadRef and projectRef')
    if (request.projectRef !== undefined) return this.readMainMessage(actor, request.workspaceId, request.projectRef, request.messageRef)
    // Addressing the Thread is the authorization: unknown, foreign, and
    // archived all refuse here, and refuse distinguishably.
    const context = this.threadContextForActor(actor, request.workspaceId, { threadRef: request.threadRef! }, 'read')
    const message = this.state.messagesByRef.get(request.messageRef)
    if (message === undefined) throw new Error(`Message '${request.messageRef}' is not a recorded Message${this.unknownRefHint(request.messageRef, 'message', 'Message')} — ${recoveryFor('message_read_unknown').sentence({ refused: `'${request.messageRef}'` })}`)
    if (message.threadRef !== context.thread.threadRef) throw new Error(`Message '${request.messageRef}' belongs to another Thread — ${recoveryFor('message_read_foreign').sentence({ refused: `'${request.messageRef}'` })}`)
    return Object.freeze({
      messageRef: message.messageRef,
      threadRef: message.threadRef,
      projectRef: context.projectRef,
      sender: message.sender,
      sequence: message.sequence,
      ...(message.occurredAt === undefined ? {} : { occurredAt: message.occurredAt }),
      body: message.body,
    })
  }

  /** A Main stream Message read back whole; the Main stream itself is the authorization. */
  private readMainMessage(actor: AgentTeamHumanActor | AgentTeamMemberActor, workspaceId: WorkspaceId, projectRef: AgentTeamProjectRef, messageRef: AgentTeamMessageRef): AgentTeamReadMessageResult {
    this.requireRulesVersion2('the Main stream')
    const authorized = this.assertActorForWorkspace(actor, workspaceId)
    const project = this.requireActiveProject(workspaceId, projectRef)
    this.requireProjectReadActor(authorized, project.projectRef)
    const source = this.state.mainSourceByRef.get(messageRef)
    if (source?.kind !== 'message') throw new Error(`Message '${messageRef}' is not a recorded Main stream Message${this.unknownRefHint(messageRef, 'message', 'Message')} — ${recoveryFor('message_read_unknown').sentence({ refused: `'${messageRef}'` })}`)
    if (source.message.projectRef !== project.projectRef) throw new Error(`Message '${messageRef}' belongs to another Project — ${recoveryFor('message_read_foreign_project').sentence({ refused: `'${messageRef}'` })}`)
    const { message } = source
    return Object.freeze({ messageRef, projectRef: project.projectRef, sender: message.sender, sequence: message.sequence, occurredAt: message.occurredAt, body: message.body })
  }

  /** Navigation facts for message-body Task refs; unknown refs are omitted. */
  resolveTaskRefs(workspaceId: WorkspaceId, taskRefs: readonly AgentTeamTaskRef[]): AgentTeamResolvedTaskRef[] {
    const numbers = this.taskNumbers(workspaceId)
    const resolved: AgentTeamResolvedTaskRef[] = []
    for (const taskRef of taskRefs) {
      const key = this.uniqueRefKey(this.state.tasks, taskRef, 'task')
      const task = key === undefined ? undefined : this.state.tasks.get(key)
      const project = task === undefined ? undefined : this.state.projects.get(task.projectRef)
      if (task === undefined || this.visibleProject(project)?.workspaceId !== workspaceId) continue
      resolved.push(Object.freeze({ taskRef: task.taskRef, projectRef: task.projectRef, threadRef: task.threadRef, taskNumber: numbers.get(task.taskRef) ?? 0 }))
    }
    return resolved
  }

  view(request: AgentTeamViewRequest, memberId?: AgentTeamMemberId): AgentTeamView {
    const page = this.viewPageArguments(request)
    const access = this.resolveViewAccess(request, memberId)
    const selection = this.selectViewFacts(request, page, access)
    const catalog = this.enrichViewCatalog(request, access, selection.selected)
    return this.assembleView(request, memberId, page, access, selection, catalog)
  }

  private viewPageArguments(request: AgentTeamViewRequest): ViewPageArguments {
    const limit = request.limit ?? 20
    const direction = request.direction ?? 'after'
    const cursor = request.cursor ?? 0
    if (direction !== 'after' && direction !== 'before') throw new Error('direction must be after or before')
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('limit must be an integer between 1 and 100')
    if (!Number.isInteger(cursor) || cursor < 0) throw new Error('cursor must be a non-negative integer sequence')
    return { limit, direction, cursor }
  }

  private resolveViewAccess(request: AgentTeamViewRequest, memberId: AgentTeamMemberId | undefined): ViewAccess {
    if (memberId !== undefined) {
      const member = this.requireMember(memberId)
      if (!this.participatesIn(member.memberId, request.workspaceId)) throw new Error('Member cannot view another Workspace')
    }
    const projectRefFilter = request.projectRef === undefined
      ? undefined
      : this.requireActiveProject(request.workspaceId, request.projectRef).projectRef
    const directoryRequested = memberId !== undefined && request.includeWorkspaceDirectory === true
    if (projectRefFilter !== undefined) {
      if (memberId !== undefined && !directoryRequested && !this.canReadProjectFrom(this.state, projectRefFilter, memberId)) throw new Error(`Agent Member '${memberId}' is not authorized for Project '${request.projectRef}'`)
    }
    let threadRefFilter: AgentTeamThreadRef | undefined
    if (request.threadRef !== undefined) {
      const thread = this.requireThread(request.threadRef)
      threadRefFilter = thread.threadRef
      const projectRef = this.projectRefForThread(thread.threadRef)
      if (projectRef === undefined) throw new Error(`unknown Thread ref '${request.threadRef}'`)
      if (this.state.projects.get(projectRef)?.workspaceId !== request.workspaceId) throw new Error(`Thread '${request.threadRef}' does not belong to Workspace '${request.workspaceId}'`)
      this.assertThreadProjectActive(projectRef)
      if (projectRefFilter !== undefined && projectRef !== projectRefFilter) throw new Error(`Thread '${request.threadRef}' does not belong to Project '${request.projectRef}'`)
      if (memberId !== undefined && !this.canReadProjectFrom(this.state, projectRef, memberId)) throw new Error(`Agent Member '${memberId}' is not authorized for Project '${projectRef}'`)
    }
    const projects = [...this.state.projects.values()].filter(project => project.workspaceId === request.workspaceId
      && this.visibleProject(project) !== undefined
      && (memberId === undefined || this.canReadProjectFrom(this.state, project.projectRef, memberId)))
    const projectRefs = new Set(projects.map(project => project.projectRef))
    return { projectRefFilter, threadRefFilter, directoryRequested, projects, projectRefs }
  }

  private selectViewFacts(request: AgentTeamViewRequest, { limit, direction, cursor }: ViewPageArguments,
    { projectRefs, projectRefFilter, threadRefFilter }: ViewAccess): ViewSelection {
    const before = request.cursor ?? this.state.ordered.length + 1
    const matches = (fact: AgentTeamThreadFact): boolean => {
      const threadRef = fact.kind === 'message' ? fact.message.threadRef : fact.activity.threadRef
      const projectRef = this.projectRefForThread(threadRef)
      if (projectRef === undefined || !projectRefs.has(projectRef)) return false
      if (projectRefFilter !== undefined && projectRef !== projectRefFilter) return false
      if (threadRefFilter !== undefined && threadRef !== threadRefFilter) return false
      if (request.topLevelOnly && (fact.kind !== 'message' || !fact.message.topLevel)) return false
      if (request.includeActivities === false && fact.kind === 'activity') return false
      return direction === 'before' ? fact.sequence < before : fact.sequence > cursor
    }
    const selected: AgentTeamThreadFact[] = []
    let hasMore = false
    // One operation can append two facts under one sequence (a Task's anchor
    // Message and its promote activity), and a cursor addresses sequences, so
    // a page must not end inside such a run: the next page would skip the
    // facts left behind. Once `limit` facts match, the next match and the rest
    // of its same-sequence run are absorbed as well; when that match starts a
    // new sequence the page just carries one extra run. `hasMore` reports that
    // absorption, not that the next page is nonempty.
    const source = threadRefFilter !== undefined
      ? (this.state.factsByThread.get(threadRefFilter) ?? [])
      : this.state.orderedFacts
    const step = direction === 'before' ? -1 : 1
    const start = direction === 'before'
      ? firstIndexWithSequenceAtLeast(source, before) - 1
      : firstIndexWithSequenceAtLeast(source, cursor + 1)
    for (let index = start; index >= 0 && index < source.length; index += step) {
      const fact = source[index]!
      if (!matches(fact)) continue
      if (selected.length < limit) selected.push(fact)
      else {
        hasMore = true
        let run = index
        while (run >= 0 && run < source.length) {
          const candidate = source[run]!
          if (!matches(candidate) || candidate.sequence !== fact.sequence) break
          selected.push(candidate)
          run += step
        }
        break
      }
    }
    if (direction === 'before') selected.reverse()
    return { selected, hasMore }
  }

  private enrichViewCatalog(request: AgentTeamViewRequest,
    { projectRefs, projectRefFilter, threadRefFilter }: ViewAccess, selected: readonly AgentTeamThreadFact[]): ViewCatalog {
    // What this response's catalog describes. A caller that asked for the
    // catalog wants the whole request scope (the address-book radar). Every
    // other read describes its own facts: the Threads this page's facts
    // belong to plus the Thread it names, resolved by ref through the page's
    // own lookups.
    const catalogThreadRefs = new Set<AgentTeamThreadRef>()
    if (request.includeCatalog === true) {
      for (const thread of this.state.threads.values()) catalogThreadRefs.add(thread.threadRef)
    } else {
      if (threadRefFilter !== undefined) catalogThreadRefs.add(threadRefFilter)
      for (const fact of selected) catalogThreadRefs.add(fact.kind === 'message' ? fact.message.threadRef : fact.activity.threadRef)
    }
    const scopeCache = new Map<AgentTeamThreadRef, boolean>()
    const inScope = (threadRef: AgentTeamThreadRef): boolean => {
      const cached = scopeCache.get(threadRef)
      if (cached !== undefined) return cached
      const projectRef = this.projectRefForThread(threadRef)
      const scoped = projectRef !== undefined && projectRefs.has(projectRef)
        && (projectRefFilter === undefined || projectRef === projectRefFilter)
        && (threadRefFilter === undefined || threadRef === threadRefFilter)
      scopeCache.set(threadRef, scoped)
      return scoped
    }
    const catalogThreads = request.includeCatalog === true
      ? [...this.state.threads.values()].filter(thread => inScope(thread.threadRef))
      : [...catalogThreadRefs].map(threadRef => this.state.threads.get(threadRef)).filter((thread): thread is AgentTeamThread => thread !== undefined && inScope(thread.threadRef))
    const catalogTasks = request.includeCatalog === true
      ? [...this.state.tasks.values()].filter(task => inScope(task.threadRef))
      : catalogThreads.flatMap(thread => thread.taskRef === undefined ? [] : [this.state.tasks.get(thread.taskRef)])
        .filter((task): task is AgentTeamTask => task !== undefined)
    const taskNumbers = this.taskNumbers(request.workspaceId)
    const items = selected.filter((fact): fact is Extract<AgentTeamThreadFact, { kind: 'message' }> => fact.kind === 'message').map(fact => {
      const message = fact.message
      const thread = this.requireThread(message.threadRef)
      const task = thread.taskRef === undefined ? undefined : this.state.tasks.get(thread.taskRef)
      const facts = this.state.factsByThread.get(thread.threadRef) ?? []
      return Object.freeze({ message, mentions: fact.mentions, ...(task === undefined ? {} : { task, taskNumber: taskNumbers.get(task.taskRef) ?? 0 }), thread,
        liveClaimOwners: this.liveClaimOwners(task),
        messageCount: this.state.messageCountByThread.get(thread.threadRef) ?? 0,
        lastActivityAt: facts.at(-1)?.occurredAt ?? '' })
    })
    return { catalogThreads, catalogTasks, taskNumbers, items }
  }

  private assembleViewDirectory(request: AgentTeamViewRequest, memberId: AgentTeamMemberId | undefined,
    { directoryRequested, projectRefFilter }: ViewAccess): AgentTeamView['directory'] {
    return !directoryRequested ? undefined : Object.freeze({
      projects: Object.freeze([...this.state.projects.values()].filter(project => project.workspaceId === request.workspaceId
        && this.visibleProject(project) !== undefined
        && (projectRefFilter === undefined || project.projectRef === projectRefFilter)).map(project => {
        const subscriptions = this.subscriptionsOfProject(project.projectRef)
        return Object.freeze({
          project,
          ownerIds: this.projectOwnerIds(project.projectRef),
          participating: this.canReadProjectFrom(this.state, project.projectRef, memberId!),
          ...(this.state.rulesVersion < 9 ? {} : { followingMain: this.isFollowingMainFrom(this.state, project.projectRef, memberId!) }),
          subscriptions: Object.freeze({
            active: subscriptions.filter(subscription => subscription.state === 'active').length,
            paused: subscriptions.filter(subscription => subscription.state === 'paused').length,
          }),
        })
      })),
      memberIds: Object.freeze([...this.state.members.values()].filter(member => member.state !== 'inactive' && member.state !== 'archived'
        && this.participatesIn(member.memberId, request.workspaceId)).map(member => member.memberId)),
    })
  }

  private assembleView(request: AgentTeamViewRequest, memberId: AgentTeamMemberId | undefined,
    { cursor, direction }: ViewPageArguments, access: ViewAccess, { selected, hasMore }: ViewSelection,
    { catalogThreads, catalogTasks, taskNumbers, items }: ViewCatalog): AgentTeamView {
    const { projects, projectRefs } = access
    const initialization = this.initialization()
    const nextCursor = selected.length === 0 ? cursor : direction === 'before' ? selected[0]!.sequence : selected.at(-1)!.sequence
    const directory = this.assembleViewDirectory(request, memberId, access)
    return Object.freeze({
      humanMemberId: initialization.data.humanMemberId,
      workspaces: Object.freeze(memberId === undefined ? [] : this.workspacesOfFrom(this.state, memberId)
        .map(workspaceId => Object.freeze({ workspaceId, default: workspaceId === this.state.members.get(memberId)?.workspaceId }))),
      projects: Object.freeze(projects),
      ...(directory === undefined ? {} : { directory }),
      // Project participation is derived, so this roster is too: every Member
      // that takes part in a visible Project, by explicit enrolment a ledger
      // still carries or by having taken part in one of its Threads. Reading
      // the membership table directly would hide Members that mention rules
      // let you address.
      members: Object.freeze([...projectRefs].flatMap(projectRef => [...this.state.members.keys()]
        .filter(memberId => {
          const state = this.state.members.get(memberId)?.state
          return state !== undefined && state !== 'inactive' && state !== 'archived'
            && this.canReadProjectFrom(this.state, projectRef, memberId)
        }).sort().map(memberId => Object.freeze({ projectRef, memberId })))),
      owners: Object.freeze([...projectRefs].flatMap(projectRef => this.projectOwnersOf(projectRef))),
      rulesVersion: this.state.rulesVersion,
      tasks: Object.freeze(catalogTasks),
      threads: Object.freeze(catalogThreads),
      taskNumbers: Object.freeze(catalogTasks.map(task => Object.freeze({ taskRef: task.taskRef, taskNumber: taskNumbers.get(task.taskRef) ?? 0 }))),
      items: Object.freeze(items),
      claims: this.claimsForVisibleTasks(catalogTasks),
      activities: Object.freeze(selected.filter((fact): fact is Extract<AgentTeamThreadFact, { kind: 'activity' }> => fact.kind === 'activity').map(fact => fact.activity)),
      cursor: nextCursor,
      hasMore,
    })
  }

  status(): AgentTeamStatus {
    const initialization = this.initialization()
    return Object.freeze({ initialized: true, sequence: this.state.ordered.length, operationCount: this.state.ordered.length,
      projectCount: this.state.projects.size, agentMemberCount: this.state.members.size, humanMemberId: initialization.data.humanMemberId,
      rulesVersion: this.state.rulesVersion })
  }

  getProject(projectRef: AgentTeamProjectRef): AgentTeamProject | undefined {
    return this.state.projects.get(projectRef)
  }

  /**
   * Whether this actor may change a Project's subscriptions. A trial run makes
   * no durable change, so the Host checks the same authority here that a write
   * would enforce, instead of learning a caller was not an owner only after the
   * script has already run.
   */
  assertSubscriptionAuthority(actor: AgentTeamActor, projectRef: AgentTeamProjectRef, workspaceId: WorkspaceId): void {
    this.activeProject(projectRef, workspaceId)
    this.requireProjectOwnerActor(actor, projectRef)
  }

  /** Workspace members may discover subscription metadata; scripts, credential references, webhook arms and logs stay Project-gated. */
  assertSubscriptionMetadataAuthority(actor: AgentTeamActor, projectRef: AgentTeamProjectRef, workspaceId: WorkspaceId): void {
    const project = this.state.projects.get(projectRef)
    if (project === undefined || project.workspaceId !== workspaceId) throw new Error(`Project '${projectRef}' is not in Workspace '${workspaceId}'`)
    if (actor.kind === 'host') throw new Error('reading subscriptions needs a Human or Agent Member actor')
    if (actor.kind === 'human') {
      this.assertHumanActor(actor)
      return
    }
    const member = this.assertMemberActor(actor)
    if (!this.participatesIn(member.memberId, workspaceId)) throw new Error(`Agent Member '${member.memberId}' is not authorized for Workspace '${workspaceId}'`)
  }

  /** Full subscription reads remain Project facts: run logs and the Human Client's script-bearing list. */
  assertSubscriptionReadAuthority(actor: AgentTeamActor, projectRef: AgentTeamProjectRef, workspaceId: WorkspaceId): void {
    // Reading spans archiving: the list and the run history are the audit
    // surface of what a Project ran, and archiving must not erase them.
    const project = this.state.projects.get(projectRef)
    if (project === undefined || project.workspaceId !== workspaceId) {
      throw new Error(`Project '${projectRef}' is not in Workspace '${workspaceId}'`)
    }
    if (actor.kind === 'host') throw new Error('reading subscriptions needs a Human or Agent Member actor')
    this.requireProjectReadActor(actor, projectRef)
  }

  /** Whether one Project exists at all; a delegation may not guess one from a directory or a page. */
  hasProject(projectRef: AgentTeamProjectRef): boolean {
    return this.state.projects.has(projectRef)
  }

  /** Agent owners of one Project with what each answers for, sorted. The Human owns every Project and is not listed. */
  projectOwnersOf(projectRef: AgentTeamProjectRef): readonly AgentTeamProjectOwner[] {
    const owners = this.state.owners.get(projectRef)
    if (owners === undefined) return Object.freeze([])
    return Object.freeze([...owners.entries()].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
      .map(([memberId, record]) => Object.freeze({ projectRef, memberId,
        ...(record.responsibility === undefined ? {} : { responsibility: record.responsibility }) })))
  }

  /** Agent owners of one Project, sorted. The Human owns every Project and is not listed. */
  projectOwnerIds(projectRef: AgentTeamProjectRef): readonly AgentTeamMemberId[] {
    return Object.freeze([...this.state.owners.get(projectRef)?.keys() ?? []].sort())
  }

  /**
   * One Workspace's directory as the Team manager reads it. `view` builds the
   * same Projects and Members for a Member, so a manager and a Member never
   * disagree about a Project's standing; this path exists because the manager is
   * not a Member, so neither the participation filter nor the Member-relative
   * `participating` flag has a meaning here. An owner whose Member record is
   * gone is an invariant break, not a row to render with a guessed handle.
   */
  managerDirectory(workspaceId: WorkspaceId, projectRef?: AgentTeamProjectRef): AgentTeamManagerDirectory {
    if (projectRef !== undefined) {
      this.requireRefKey(this.state.projects, projectRef, 'project', 'Project')
    }
    const boardByProject = new Map<AgentTeamProjectRef, { open: number; inReview: number }>()
    for (const task of this.state.tasks.values()) {
      if (task.status === 'done' || task.status === 'closed') continue
      const counts = boardByProject.get(task.projectRef) ?? { open: 0, inReview: 0 }
      counts.open += 1
      if (task.status === 'in_review') counts.inReview += 1
      boardByProject.set(task.projectRef, counts)
    }
    const projects = [...this.state.projects.values()].filter(project => project.workspaceId === workspaceId
      && this.visibleProject(project) !== undefined
      && (projectRef === undefined || project.projectRef === projectRef))
      .sort((left, right) => left.projectRef < right.projectRef ? -1 : left.projectRef > right.projectRef ? 1 : 0)
      .map(project => {
        const subscriptions = this.subscriptionsOfProject(project.projectRef)
        const board = boardByProject.get(project.projectRef) ?? { open: 0, inReview: 0 }
        return Object.freeze({
          workspaceId: project.workspaceId,
          projectRef: project.projectRef,
          name: project.name,
          description: project.description,
          state: project.state,
          owners: this.projectOwnersOf(project.projectRef).map(owner => Object.freeze({
            memberRef: owner.memberId,
            handle: this.requireMember(owner.memberId).handle,
            ...(owner.responsibility === undefined ? {} : { responsibility: owner.responsibility }),
          })),
          subscriptions: Object.freeze({
            active: subscriptions.filter(subscription => subscription.state === 'active').length,
            paused: subscriptions.filter(subscription => subscription.state === 'paused').length,
          }),
          board: Object.freeze({ open: board.open, inReview: board.inReview }),
        })
      })
    const memberIds = [...this.state.members.values()].filter(member => member.state !== 'inactive' && member.state !== 'archived'
      && (projectRef === undefined
        ? this.participatesIn(member.memberId, workspaceId)
        : this.participatesIn(member.memberId, workspaceId) && this.canReadProjectFrom(this.state, projectRef, member.memberId))).map(member => member.memberId).sort()
    return Object.freeze({ projects: Object.freeze(projects), memberIds: Object.freeze(memberIds) })
  }

  /**
   * One subscription's event recipients as a create or update states them. The
   * Human is a member of every Project even though ownership is derived rather
   * than listed; anyone else must still belong to it. Deduplicated and sorted,
   * so the stored set has exactly one order to compare.
   */
  private subscriptionNotifyOf(notify: readonly AgentTeamMemberId[] | undefined,
    fallback: AgentTeamMemberId): readonly AgentTeamMemberId[] {
    return Object.freeze([...new Set(notify ?? [fallback])].sort())
  }

  /**
   * Why a proposed recipient set cannot be stored, if it cannot. The Host asks
   * before its trial run, so a typo costs a rejected form rather than a script
   * execution.
   */
  subscriptionNotifyProblem(projectRef: AgentTeamProjectRef, notify: readonly AgentTeamMemberId[] | undefined): string | undefined {
    const foreign = [...new Set(notify ?? [])].filter(memberId => !this.notifyRecipientIsLive(projectRef, memberId))
    if (foreign.length === 0) return undefined
    const named = foreign.map(memberId => `'${memberId}'`).join(', ')
    // Version 9 addresses an event to any live (enabled or suspended) Workspace
    // Member; the membership refusal remains the answer for the segments that gated on it.
    return this.state.rulesVersion >= 9
      ? `event recipient ${named} is not a live Member of this Workspace (notify_recipient_invalid) — ${recoveryFor('notify_recipient_invalid').sentence({})}`
      : `event recipient ${named} is not a member of Project '${projectRef}' (not_project_member) — ${recoveryFor('not_project_member').sentence({ projectRef })}`
  }

  /** Whether one addressed recipient can still receive: the Human always, a Member only while it can read the Project. */
  private notifyRecipientIsLive(projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId): boolean {
    return this.notifyRecipientLiveFrom(this.state, projectRef, memberId)
  }

  /**
   * The same predicate over a replay projection, so validation judges each
   * segment at its own point in the ledger. Version 9 asks the read gate, so a
   * suspended Member stays addressed: every lifecycle write carries the stored
   * set forward through this predicate, and an enabled-only rule would drop a
   * suspended recipient permanently on the first automatic pause.
   */
  private notifyRecipientLiveFrom(projection: Projection, projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId): boolean {
    if (memberId === AGENT_TEAM_HUMAN_MEMBER_ID) return true
    if (projection.rulesVersion >= 9) return this.canReadProjectFrom(projection, projectRef, memberId)
    return this.isProjectMemberFrom(projection, projectRef, memberId)
  }

  /**
   * Before addressed subscription events, snapshots omitted `notify`. Default
   * them to the Creating Member alone so old records still load without
   * silently granting additional recipients access to their events.
   */
  private subscriptionWithNotify(subscription: AgentTeamSubscription): AgentTeamSubscription {
    if (Array.isArray((subscription as { readonly notify?: unknown }).notify)) return subscription
    return Object.freeze({ ...subscription, notify: Object.freeze([subscription.createdBy]) })
  }

  /** Live delivery and immediate response differ. Suspension holds markers, withdrawal ends delivery. */
  memberImpact(memberId: AgentTeamMemberId): AgentTeamMemberImpact {
    const member = this.requireMember(memberId)
    const suspended = member.state === 'suspended'
    const projects: AgentTeamMemberImpact['projects'][number][] = []
    const returns = new Map<AgentTeamProjectRef, number[]>()
    for (const task of this.openResponsibilities(this.state, memberId)) {
      const numbers = returns.get(task.projectRef) ?? []
      numbers.push(this.state.taskNumberByTask.get(task.taskRef)!)
      returns.set(task.projectRef, numbers)
    }
    const enabled = (id: AgentTeamMemberId) => this.state.members.get(id)?.state === 'enabled'
    // If the subject is already suspended, count only the last remaining grant or address.
    const dependsOn = (others: readonly AgentTeamMemberId[]) => suspended ? others.length === 0 : !others.some(enabled)
    for (const project of this.state.projects.values()) {
      const { projectRef, workspaceId } = project
      if (this.visibleProject(project) === undefined || !this.notifyRecipientIsLive(projectRef, memberId)) continue
      const owners = this.projectOwnerIds(projectRef)
      const lastOwner = owners.includes(memberId) && dependsOn(owners.filter(id => id !== memberId))
      const subscriptions: AgentTeamMemberImpact['projects'][number]['subscriptions'][number][] = []
      for (const subscription of this.subscriptionsOfProject(projectRef)) {
        if (subscription.state !== 'active' || !subscription.notify.includes(memberId)) continue
        const others = subscription.notify.filter(id => id !== memberId && id !== AGENT_TEAM_HUMAN_MEMBER_ID
          && this.notifyRecipientIsLive(projectRef, id))
        if (!dependsOn(others)) continue
        subscriptions.push(Object.freeze({ name: subscription.name, subscriptionRef: subscription.subscriptionRef,
          remaining: subscription.notify.includes(AGENT_TEAM_HUMAN_MEMBER_ID) ? 'human' : others.length ? 'suspended' : 'none' }))
      }
      const returningTaskNumbers = returns.get(projectRef) ?? []
      if (lastOwner || subscriptions.length || returningTaskNumbers.length) projects.push(Object.freeze({
        projectRef, workspaceId, projectName: project.name, lastOwner,
        returningTaskNumbers: Object.freeze(returningTaskNumbers), subscriptions: Object.freeze(subscriptions),
      }))
    }
    return Object.freeze({ suspended, projects: Object.freeze(projects) })
  }

  /** Active Projects the Agent Member owns, in creation order, each with what it answers for there. */
  ownedProjects(memberId: AgentTeamMemberId): readonly AgentTeamOwnedProject[] {
    return Object.freeze([...this.state.projects.values()].flatMap(project => {
      if (project.state !== 'active') return []
      const record = this.state.owners.get(project.projectRef)?.get(memberId)
      if (record === undefined) return []
      return [Object.freeze({ project, ...(record.responsibility === undefined ? {} : { responsibility: record.responsibility }) })]
    }))
  }

  /**
   * Prove the durable records still replay onto one consistent projection.
   * The commit-driven caller runs this after nearly every write, so it cannot
   * afford the O(history) replay a cold check costs: the cursor carries the
   * scratch projection and the lookup state forward, and each call validates
   * only the records appended since it last ran. The processed prefix is
   * compared by object identity — a `put` replacing an already validated
   * record changes the reference — so a rewrite anywhere in it still falls
   * back to a full replay and reports the divergence it finds there.
   */
  validate(): void {
    const existing = this.validationCursor
    if (existing !== undefined) {
      const processed = existing.processed
      const processedLength = processed.length
      const iterator = this.table.entries()
      let index = 0
      let previousSequence = -Infinity
      let intact = true
      let mismatch: [AgentTeamOperationId, AgentTeamOperation] | undefined
      const tail: Array<[AgentTeamOperationId, AgentTeamOperation]> = []
      for (const [key, operation] of iterator) {
        if (operation.sequence < previousSequence) {
          intact = false
          mismatch = [key, operation]
          break
        }
        previousSequence = operation.sequence
        if (index < processedLength) {
          const prior = processed[index]!
          if (prior[0] !== key || prior[1] !== operation) {
            intact = false
            mismatch = [key, operation]
            break
          }
        } else {
          tail.push([key, operation])
        }
        index += 1
      }
      if (intact && index >= processedLength) {
        if (tail.length === 0) return
        try {
          this.extendValidationMaps(existing, tail)
          for (const [key, operation] of tail) this.validateRecord(existing, key, operation)
        } catch (error) {
          // The records after `processedLength` mutated the cursor before the throw
          // (scratch projection, ref set, repair maps): it no longer describes
          // any durable prefix, so the next check must rebuild it from scratch
          // instead of trusting a poisoned incremental state.
          this.validationCursor = undefined
          throw error
        }
        return
      }
      // Reuse the single `entries()` pass when falling back to a full sorted replay.
      const records: Array<[AgentTeamOperationId, AgentTeamOperation]> = []
      const matchedPrefix = Math.min(index, processedLength)
      for (let prefixIndex = 0; prefixIndex < matchedPrefix; prefixIndex += 1) {
        const prior = processed[prefixIndex]!
        records.push([prior[0], prior[1]])
      }
      for (const entry of tail) records.push(entry)
      if (mismatch !== undefined) records.push(mismatch)
      for (const [key, operation] of iterator) records.push([key, operation])
      records.sort((left, right) => left[1].sequence - right[1].sequence)
      this.validationCursor = this.replayValidation(records).cursor
      return
    }
    this.validationCursor = this.replayValidation(this.rawSortedRecords()).cursor
  }

  validateAtMount(): void {
    const boot = this.bootValidation
    this.bootValidation = undefined
    const head = this.state.ordered.at(-1)
    if (boot !== undefined
      && boot.records === this.state.ordered.length
      && boot.lastSequence === (head?.sequence ?? 0)
      && boot.lastOperationId === (head?.operationId ?? null)) return
    this.validate()
  }

  hasCommitted(requestId: AgentTeamRequestId): boolean {
    return this.state.byRequest.has(requestId)
  }

  /**
   * The operation one request id already committed, if any. It is the durable
   * record of that request: a caller whose own bookkeeping failed after the
   * commit reads the answer back from here instead of repeating the work.
   */
  committedOperation(requestId: AgentTeamRequestId): AgentTeamOperation | undefined {
    return this.state.byRequest.get(requestId)
  }

  /** Return one stored committed operation by id. */
  getOperation(operationId: AgentTeamOperationId): AgentTeamOperation | undefined {
    return this.state.byOperation.get(operationId)
  }

  private withReleasedActivityScopes(
    scopes: AgentTeamChangeScope[],
    tasks: readonly AgentTeamTask[],
    activities: readonly AgentTeamActivity[],
  ): AgentTeamChangeScope[] {
    const projectByTask = new Map(tasks.map(task => [task.taskRef, task.projectRef]))
    for (const activity of activities) {
      scopes.push({ kind: 'thread', threadRef: activity.threadRef })
      // A Worker run on a discussion Thread has no Task to look a Project up by.
      const projectRef = activity.taskRef === undefined ? undefined : projectByTask.get(activity.taskRef)
      if (projectRef !== undefined && !scopes.some(scope => scope.kind === 'project' && scope.projectRef === projectRef)) {
        scopes.push({ kind: 'project', projectRef })
      }
    }
    return scopes
  }

  /** One workspace change scope per Workspace the Member participates in — member-level commits wake every panel that lists it. */
  private memberWorkspaceScopes(memberId: AgentTeamMemberId): AgentTeamChangeScope[] {
    return [...(this.state.participations.get(memberId) ?? [])].map(workspaceId => ({ kind: 'workspace' as const, workspaceId }))
  }

  /**
   * Durable position of the newest shared-projection commit: the version every
   * change waiter outside the presence scope observes. It only moves when a
   * commit has scopes somebody could refetch (`changeScopesOf`), never for
   * private read progress or an audit-only record.
   */
  projectionSequence(): number {
    return this.projectionVersion
  }

  /** Scopes invalidated by a commit: undefined wakes every waiter; [] wakes none. */
  changeScopesOf(operation: AgentTeamOperation): readonly AgentTeamChangeScope[] | undefined {
    const direct = this.directChangeScopes(operation)
    if (!direct?.length) return direct
    const scopes = operation.kind === 'team/member-suspended' || operation.kind === 'team/member-resumed'
      ? this.withReviewScopes(direct, operation.data.member.memberId) : direct
    if (!this.state.tasksBySource.size || operation.kind === 'team/thread-attention-changed') return scopes
    // Refresh a linked card in an already open discussion without writing a fact to that discussion.
    const linked = new Set<AgentTeamThreadRef>()
    for (const scope of scopes) {
      if (scope.kind !== 'thread') continue
      const taskRef = this.state.threads.get(scope.threadRef)?.taskRef
      if (taskRef) for (const ref of this.state.tasks.get(taskRef)?.sourceThreadRefs ?? []) linked.add(ref)
      if (operation.kind === 'team/thread-promoted') {
        for (const child of this.state.tasksBySource.get(scope.threadRef) ?? []) linked.add(this.state.tasks.get(child)!.threadRef)
      }
    }
    if (!linked.size) return scopes
    for (const scope of scopes) if (scope.kind === 'thread') linked.delete(scope.threadRef)
    return [...scopes, ...Array.from(linked, threadRef => ({ kind: 'thread' as const, threadRef }))]
  }

  /** Availability can change the default reviewer without writing a Task fact. */
  private withReviewScopes(direct: readonly AgentTeamChangeScope[], memberId: AgentTeamMemberId): readonly AgentTeamChangeScope[] {
    const scopes = [...direct]
    const projects = new Set<AgentTeamProjectRef>()
    for (const task of this.state.tasks.values()) {
      if (task.status !== 'in_review' || task.accountable !== memberId || !this.canVerifyTaskFrom(this.state, task, memberId)) continue
      projects.add(task.projectRef)
      scopes.push({ kind: 'thread', threadRef: task.threadRef })
    }
    for (const projectRef of projects) scopes.push({ kind: 'project', projectRef })
    return scopes
  }

  private directChangeScopes(operation: AgentTeamOperation): readonly AgentTeamChangeScope[] | undefined {
    switch (operation.kind) {
      case 'team/initialized':
        return undefined
      case 'team/project-created':
      case 'team/project-updated':
      case 'team/project-member-added':
      case 'team/project-member-removed':
      case 'team/project-archived':
      case 'team/project-owner-added':
      case 'team/project-owner-responsibility-updated':
      case 'team/project-owner-removed':
        return this.projectChangeScopes(operation)
      case 'team/member-added':
      case 'team/member-suspended':
      case 'team/member-resumed':
      case 'team/member-session-restarted':
      case 'team/member-context-cleared':
      case 'team/member-session-renewed':
      case 'team/member-session-rolled-over':
      case 'team/member-session-recycled':
      case 'team/member-updated':
      case 'team/member-extra-tool-grants-staged':
      case 'team/member-removed':
      case 'team/member-archived':
      case 'team/member-workspace-joined':
      case 'team/member-workspace-left':
        return this.memberChangeScopes(operation)
      case 'team/message-sent':
      case 'team/thread-replied':
      case 'team/thread-started':
      case 'team/thread-promoted':
      case 'team/claim-created':
      case 'team/claim-done':
      case 'team/claim-released':
      case 'team/task-changed':
      case 'team/task-accountable-changed':
      case 'team/thread-attention-changed':
      case 'team/thread-read':
        return this.threadChangeScopes(operation)
      case 'team/main-message-posted':
      case 'team/main-stream-read':
      case 'team/main-attention-changed':
        return this.mainChangeScopes(operation)
      case 'team/reminder-raised':
      case 'team/member-reminder-created':
      case 'team/member-reminder-raised':
      case 'team/member-reminder-consumed':
      case 'team/member-reminder-cancelled':
        return this.reminderChangeScopes(operation)
      case 'team/worker-started':
      case 'team/worker-settled':
      case 'team/worker-steer-admitted':
      case 'team/worker-steer-recorded':
        return this.workerChangeScopes(operation)
      case 'team/subscription-created':
      case 'team/subscription-updated':
      case 'team/subscription-paused':
      case 'team/subscription-resumed':
      case 'team/subscription-deleted':
      case 'team/subscription-webhook-reset':
      case 'team/subscription-baseline':
      case 'team/subscription-events-accepted':
      case 'team/subscription-event-published':
        return this.subscriptionChangeScopes(operation)
      case 'team/dm-sent':
      case 'team/rules-version-adopted':
        return []
      default:
        return assertUnhandledKind(operation)
    }
  }

  private projectChangeScopes(
    operation: Extract<AgentTeamOperation, { kind:
      'team/project-created'
      | 'team/project-updated'
      | 'team/project-member-added'
      | 'team/project-member-removed'
      | 'team/project-archived'
      | 'team/project-owner-added'
      | 'team/project-owner-responsibility-updated'
      | 'team/project-owner-removed'
    }>,
  ): readonly AgentTeamChangeScope[] {
    switch (operation.kind) {
      case 'team/project-created':
        return [{ kind: 'workspace', workspaceId: operation.data.workspaceId }]
      case 'team/project-updated':
        // The rename is visible in the sidebar list and any open Project/Thread header.
        return [{ kind: 'workspace', workspaceId: operation.data.workspaceId }, { kind: 'project', projectRef: operation.data.project.projectRef }]
      case 'team/project-member-added':
        return [{ kind: 'workspace', workspaceId: operation.data.workspaceId }, { kind: 'project', projectRef: operation.data.projectRef }]
      case 'team/project-member-removed':
        return this.withReleasedActivityScopes(
          [
            { kind: 'workspace', workspaceId: operation.data.workspaceId },
            { kind: 'project', projectRef: operation.data.projectRef },
          ],
          operation.data.tasks,
          [...operation.data.activities, ...(operation.data.transfers ?? [])],
        )
      case 'team/project-archived': {
        const scopes: AgentTeamChangeScope[] = [
          { kind: 'workspace', workspaceId: operation.data.workspaceId },
          { kind: 'project', projectRef: operation.data.project.projectRef },
        ]
        for (const activity of operation.data.activities) scopes.push({ kind: 'thread', threadRef: activity.threadRef })
        return scopes
      }
      case 'team/project-owner-added':
        // Ownership shows on the Project rows and widens who sees the Project.
        return [{ kind: 'workspace', workspaceId: operation.data.workspaceId }, { kind: 'project', projectRef: operation.data.projectRef }]
      case 'team/project-owner-responsibility-updated':
        // The replacement text shows on the same Project rows and in the new
        // owner's context, and it appends a Main stream Activity.
        return [{ kind: 'workspace', workspaceId: operation.data.workspaceId }, { kind: 'project', projectRef: operation.data.projectRef }]
      case 'team/project-owner-removed':
        // Removal also appends transfer facts on the Tasks it returns, so an
        // open Thread re-renders its new responsibility line.
        return this.withReleasedActivityScopes(
          [{ kind: 'workspace', workspaceId: operation.data.workspaceId }, { kind: 'project', projectRef: operation.data.projectRef }],
          operation.data.tasks,
          operation.data.transfers,
        )
      default:
        return assertUnhandledKind(operation)
    }
  }

  private memberChangeScopes(
    operation: Extract<AgentTeamOperation, { kind:
      'team/member-added'
      | 'team/member-suspended'
      | 'team/member-resumed'
      | 'team/member-session-restarted'
      | 'team/member-context-cleared'
      | 'team/member-session-renewed'
      | 'team/member-session-rolled-over'
      | 'team/member-session-recycled'
      | 'team/member-updated'
      | 'team/member-extra-tool-grants-staged'
      | 'team/member-removed'
      | 'team/member-archived'
      | 'team/member-workspace-joined'
      | 'team/member-workspace-left'
    }>,
  ): readonly AgentTeamChangeScope[] {
    switch (operation.kind) {
      case 'team/member-added':
      case 'team/member-suspended':
      case 'team/member-resumed':
      case 'team/member-session-restarted':
      case 'team/member-context-cleared':
      case 'team/member-session-renewed':
      case 'team/member-session-rolled-over':
      case 'team/member-session-recycled':
      case 'team/member-updated':
      case 'team/member-removed':
        return this.memberWorkspaceScopes(operation.data.member.memberId)
      case 'team/member-extra-tool-grants-staged':
        return operation.data.memberIds.flatMap(memberId => this.memberWorkspaceScopes(memberId))
      case 'team/member-archived':
        return this.withReleasedActivityScopes(
          this.memberWorkspaceScopes(operation.data.member.memberId),
          operation.data.tasks,
          [...operation.data.activities, ...(operation.data.transfers ?? [])],
        )
      case 'team/member-workspace-joined':
        return [{ kind: 'workspace', workspaceId: operation.data.workspaceId }]
      case 'team/member-workspace-left':
        return this.withReleasedActivityScopes(
          [{ kind: 'workspace', workspaceId: operation.data.workspaceId }],
          operation.data.tasks,
          [...operation.data.activities, ...(operation.data.transfers ?? [])],
        )
      default:
        return assertUnhandledKind(operation)
    }
  }

  private threadChangeScopes(
    operation: Extract<AgentTeamOperation, { kind:
      'team/message-sent'
      | 'team/thread-replied'
      | 'team/thread-started'
      | 'team/thread-promoted'
      | 'team/claim-created'
      | 'team/claim-done'
      | 'team/claim-released'
      | 'team/task-changed'
      | 'team/task-accountable-changed'
      | 'team/thread-attention-changed'
      | 'team/thread-read'
    }>,
  ): readonly AgentTeamChangeScope[] {
    switch (operation.kind) {
      case 'team/message-sent':
      case 'team/thread-replied':
        return [{ kind: 'project', projectRef: operation.data.message.projectRef }, { kind: 'thread', threadRef: operation.data.message.threadRef }]
      case 'team/thread-started':
        return [{ kind: 'project', projectRef: operation.data.projectRef }, { kind: 'thread', threadRef: operation.data.thread.threadRef }]
      case 'team/thread-promoted':
        return [{ kind: 'project', projectRef: operation.data.task.projectRef }, { kind: 'thread', threadRef: operation.data.thread.threadRef }]
      case 'team/claim-created':
      case 'team/claim-done':
      case 'team/claim-released':
      case 'team/task-changed':
      case 'team/task-accountable-changed':
        return [{ kind: 'project', projectRef: operation.data.task.projectRef }, { kind: 'thread', threadRef: operation.data.thread.threadRef }]
      case 'team/thread-attention-changed':
        return [{ kind: 'thread', threadRef: operation.data.thread.threadRef }]
      case 'team/thread-read':
        return []
      default:
        return assertUnhandledKind(operation)
    }
  }

  private mainChangeScopes(
    operation: Extract<AgentTeamOperation, { kind:
      'team/main-message-posted'
      | 'team/main-stream-read'
      | 'team/main-attention-changed'
    }>,
  ): readonly AgentTeamChangeScope[] {
    switch (operation.kind) {
      case 'team/main-message-posted':
        return [{ kind: 'project', projectRef: operation.data.message.projectRef }]
      case 'team/main-stream-read':
        return []
      case 'team/main-attention-changed':
        return [{ kind: 'project', projectRef: operation.data.project.projectRef }]
      default:
        return assertUnhandledKind(operation)
    }
  }

  private reminderChangeScopes(
    operation: Extract<AgentTeamOperation, { kind:
      'team/reminder-raised'
      | 'team/member-reminder-created'
      | 'team/member-reminder-raised'
      | 'team/member-reminder-consumed'
      | 'team/member-reminder-cancelled'
    }>,
  ): readonly AgentTeamChangeScope[] {
    switch (operation.kind) {
      case 'team/reminder-raised': {
        const task = this.state.tasks.get(operation.data.taskRef)
        return task === undefined ? [] : [{ kind: 'thread', threadRef: task.threadRef }]
      }
      case 'team/member-reminder-created':
      case 'team/member-reminder-raised':
      case 'team/member-reminder-consumed':
      case 'team/member-reminder-cancelled':
        // A Member reminder belongs to no Thread and no Project, but the Human's
        // Member detail renders it, so the whole Workspace catalog refetches.
        return [{ kind: 'workspace', workspaceId: operation.data.workspaceId }]
      default:
        return assertUnhandledKind(operation)
    }
  }

  private workerChangeScopes(
    operation: Extract<AgentTeamOperation, { kind:
      'team/worker-started'
      | 'team/worker-settled'
      | 'team/worker-steer-admitted'
      | 'team/worker-steer-recorded'
    }>,
  ): readonly AgentTeamChangeScope[] {
    switch (operation.kind) {
      case 'team/worker-started':
      case 'team/worker-settled':
        // A Thread-bound run writes one public fact into that Thread, so an open
        // Thread and its Project refetch. A Project-only run projects nothing:
        // its result reaches the initiator's own session and no shared view.
        return operation.data.activity === undefined ? []
          : [{ kind: 'project', projectRef: operation.data.activity.projectRef }, { kind: 'thread', threadRef: operation.data.activity.threadRef }]
      case 'team/worker-steer-admitted':
      case 'team/worker-steer-recorded':
        // A steer receipt is the private answer to the caller that already has
        // the execution ref. It writes no Thread fact, revision, or Worker row.
        return []
      default:
        return assertUnhandledKind(operation)
    }
  }

  private subscriptionChangeScopes(
    operation: Extract<AgentTeamOperation, { kind:
      'team/subscription-created'
      | 'team/subscription-updated'
      | 'team/subscription-paused'
      | 'team/subscription-resumed'
      | 'team/subscription-deleted'
      | 'team/subscription-webhook-reset'
      | 'team/subscription-baseline'
      | 'team/subscription-events-accepted'
      | 'team/subscription-event-published'
    }>,
  ): readonly AgentTeamChangeScope[] {
    switch (operation.kind) {
      case 'team/subscription-created':
      case 'team/subscription-updated':
      case 'team/subscription-paused':
      case 'team/subscription-resumed':
      case 'team/subscription-deleted':
      case 'team/subscription-webhook-reset':
        return [{ kind: 'project', projectRef: operation.data.subscription.projectRef }]
      case 'team/subscription-baseline':
      case 'team/subscription-events-accepted':
        // Baselines change the Project's subscription deduplication waterline,
        // not a Thread fact; acceptance changes its pending events.
        return [{ kind: 'project', projectRef: operation.data.projectRef }]
      case 'team/subscription-event-published':
        return [{ kind: 'project', projectRef: operation.data.projectRef }]
      default:
        return assertUnhandledKind(operation)
    }
  }

  /** Members whose Inbox projection may have changed; the Host notifies only live ones. */
  affectedMembersOf(operation: AgentTeamOperation): readonly AgentTeamMemberId[] {
    const members = new Set<AgentTeamMemberId>()
    const delta = this.attentionDelta(operation)
    if (delta !== undefined) {
      for (const attention of delta.attention.set) members.add(attention.memberId)
      for (const key of delta.attention.removed) members.add(key.memberId)
      for (const marker of delta.directMarkers.added) members.add(marker.memberId)
      for (const marker of delta.directMarkers.removed) members.add(marker.memberId)
      for (const marker of delta.activityMarkers.added) members.add(marker.memberId)
      for (const marker of delta.activityMarkers.removed) members.add(marker.memberId)
      for (const marker of delta.reminderMarkers?.added ?? []) members.add(marker.memberId)
      for (const marker of delta.reminderMarkers?.removed ?? []) members.add(marker.memberId)
      for (const marker of delta.memberReminderMarkers?.added ?? []) members.add(marker.memberId)
      for (const marker of delta.memberReminderMarkers?.removed ?? []) members.add(marker.memberId)
      for (const marker of delta.mainMarkers?.added ?? []) members.add(marker.memberId)
      for (const marker of delta.mainMarkers?.removed ?? []) members.add(marker.memberId)
    }
    for (const threadRef of this.touchedThreadRefs(operation)) {
      for (const follower of this.state.attentionByThread.get(threadRef) ?? []) members.add(follower)
    }
    if (operation.kind === 'team/member-workspace-joined' || operation.kind === 'team/member-workspace-left') members.add(operation.data.memberId)
    // Ordinary Main stream sources wake everyone whose Main stream Attention
    // covers that stream, and nobody else: a new Task does not — the others
    // read it off the board. Without this the wake only follows inbox deltas,
    // so an Attention-covered reader's unread grows with no commit ever
    // notifying them. An owner's row is derived rather than stored, so the
    // owner ids join the stored rows here.
    if (operation.kind === 'team/main-message-posted'
      || (operation.kind === 'team/thread-started' && operation.data.task === undefined)
      || operation.kind === 'team/project-owner-added'
      || operation.kind === 'team/project-owner-removed'
      || operation.kind === 'team/project-owner-responsibility-updated') {
      const sender = operation.actor.kind === 'host' ? undefined : operation.actor.memberId
      const projectRef = operation.kind === 'team/main-message-posted' ? operation.data.message.projectRef : operation.data.projectRef
      for (const memberId of this.mainStreamRecipientsFrom(this.state, projectRef)) {
        if (sender === undefined || memberId !== sender) members.add(memberId)
      }
    }
    // A subscription record is a Main stream entry like any other: it wakes the
    // readers whose Main stream Attention covers that stream. A published event
    // additionally carries a marker for every owner, which the inbox delta above
    // already turned into a recipient.
    if (operation.kind === 'team/subscription-created' || operation.kind === 'team/subscription-updated'
      || operation.kind === 'team/subscription-paused' || operation.kind === 'team/subscription-resumed'
      || operation.kind === 'team/subscription-deleted' || operation.kind === 'team/subscription-webhook-reset'
      || operation.kind === 'team/subscription-event-published') {
      const projectRef = 'projectRef' in operation.data
        ? operation.data.projectRef
        : operation.data.subscription.projectRef
      for (const memberId of this.mainStreamRecipientsFrom(this.state, projectRef)) members.add(memberId)
    }
    if (operation.actor.kind === 'member') members.add(operation.actor.memberId)
    return [...members]
  }

  private touchedThreadRefs(operation: AgentTeamOperation): readonly AgentTeamThreadRef[] {
    switch (operation.kind) {
      case 'team/message-sent':
      case 'team/thread-replied':
        return [operation.data.message.threadRef]
      case 'team/thread-started':
        return [operation.data.anchor.threadRef]
      case 'team/thread-promoted':
        return [operation.data.activity.threadRef]
      case 'team/claim-created':
      case 'team/claim-done':
      case 'team/claim-released':
      case 'team/task-changed':
      case 'team/task-accountable-changed':
      case 'team/thread-attention-changed':
        return [operation.data.thread.threadRef]
      case 'team/main-attention-changed':
        return []
      case 'team/worker-started':
      case 'team/worker-settled':
        return operation.data.activity === undefined ? [] : [operation.data.activity.threadRef]
      case 'team/worker-steer-admitted':
      case 'team/worker-steer-recorded':
        return []
      case 'team/project-member-removed':
      case 'team/project-archived':
      case 'team/member-removed':
      case 'team/member-archived':
      case 'team/member-workspace-left':
        return operation.data.activities.map(activity => activity.threadRef)
      case 'team/initialized':
      case 'team/project-created':
      case 'team/project-updated':
      case 'team/member-added':
      case 'team/member-workspace-joined':
      case 'team/member-suspended':
      case 'team/member-resumed':
      case 'team/member-session-restarted':
      case 'team/member-context-cleared':
      case 'team/member-session-renewed':
      case 'team/member-session-rolled-over':
      case 'team/member-session-recycled':
      case 'team/member-updated':
      case 'team/member-extra-tool-grants-staged':
      case 'team/project-member-added':
      case 'team/thread-read':
      case 'team/reminder-raised':
      case 'team/main-message-posted':
      case 'team/main-stream-read':
      case 'team/dm-sent':
      case 'team/rules-version-adopted':
      case 'team/project-owner-added':
      case 'team/project-owner-removed':
      case 'team/project-owner-responsibility-updated':
      case 'team/subscription-created':
      case 'team/subscription-updated':
      case 'team/subscription-paused':
      case 'team/subscription-resumed':
      case 'team/subscription-deleted':
      case 'team/subscription-webhook-reset':
      case 'team/subscription-baseline':
      case 'team/subscription-events-accepted':
      case 'team/subscription-event-published':
      case 'team/member-reminder-created':
      case 'team/member-reminder-raised':
      case 'team/member-reminder-consumed':
      case 'team/member-reminder-cancelled':
        return []
      default:
        return assertUnhandledKind(operation)
    }
  }

  private replay(): void {
    const replayed = this.replayValidation(this.rawSortedRecords())
    this.validationCursor = replayed.cursor
    for (const operation of replayed.normalized) this.applyAndAdvanceProjectionVersion(operation)
  }

  private newValidationCursor(): AgentTeamValidationCursor {
    return {
      projection: emptyProjection(), operationIds: new Set(), requestIds: new Set(), refs: new Set(),
      occurrences: new Map(), instants: new Map(), processed: [],
    }
  }

  /**
   * Extend the repair maps over records the cursor has not seen. A
   * normalizing record may stamp a fact's time from a Message that lands later
   * in the same batch, so the maps always cover the whole range being checked
   * before the first record in it is normalized.
   */
  private extendValidationMaps(cursor: AgentTeamValidationCursor, records: readonly [AgentTeamOperationId, AgentTeamOperation][]): void {
    for (const [, operation] of records) {
      cursor.instants.set(operation.sequence, operation.occurredAt)
      if (operation.kind === 'team/message-sent' || operation.kind === 'team/thread-replied') {
        cursor.occurrences.set(operation.data.message.messageRef, operation.data.message.occurredAt ?? operation.occurredAt)
      }
    }
  }

  /**
   * Normalize one durable record the way `sortedRecords` did: repair legacy
   * shapes against the scratch projection as it stands before this record, so
   * a cleanup repair sees the same state its validator will.
   */
  private normalizeReplayRecord(cursor: AgentTeamValidationCursor, operation: AgentTeamOperation): AgentTeamOperation {
    const projection = cursor.projection
    return this.repairLegacyProjectCleanup(this.repairLegacyMainStreamRead(this.repairLegacyMainAttentionGrantOverwrite(this.repairLegacyMainAttentionGrant(this.repairLegacyAttentionSource(this.normalizeOperation(operation, cursor.occurrences, cursor.instants), projection)), projection), projection), projection)
  }

  /**
   * Validate and apply one record against the cursor's scratch projection. The
   * record must be the one immediately after the cursor's processed prefix:
   * its sequence, its chain link, and both id sets are judged against it. On
   * success the cursor advances past this record and the normalized form is
   * returned.
   */
  private validateRecord(cursor: AgentTeamValidationCursor, key: AgentTeamOperationId, operation: AgentTeamOperation): AgentTeamOperation {
    const normalized = this.normalizeReplayRecord(cursor, operation)
    const sequence = cursor.processed.length + 1
    if (key !== normalized.operationId) throw new Error(`agent-team operation key '${key}' differs from record id '${normalized.operationId}'`)
    if (normalized.sequence !== sequence) throw new Error(`agent-team ledger expected sequence ${sequence}, found ${normalized.sequence}`)
    if (normalized.previousOperationId !== (cursor.processed.at(-1)?.[0] ?? null)) throw new Error(`agent-team operation ${sequence} has a broken previous-operation link`)
    if (cursor.operationIds.has(normalized.operationId)) throw new Error(`agent-team ledger repeats operation id '${normalized.operationId}'`)
    if (cursor.requestIds.has(normalized.requestId)) throw new Error(`agent-team ledger repeats request id '${normalized.requestId}'`)
    if (sequence === 1) this.assertInitializationRecord(normalized)
    else this.validateOperation(normalized, cursor.projection, cursor.refs)
    this.applyTo(cursor.projection, normalized)
    cursor.operationIds.add(normalized.operationId)
    cursor.requestIds.add(normalized.requestId)
    cursor.processed.push([key, operation])
    return normalized
  }

  /** Run the whole record range through one fresh cursor; the caller keeps it for the next incremental pass. */
  private replayValidation(records: readonly [AgentTeamOperationId, AgentTeamOperation][]): {
    readonly cursor: AgentTeamValidationCursor
    readonly normalized: AgentTeamOperation[]
  } {
    const cursor = this.newValidationCursor()
    this.extendValidationMaps(cursor, records)
    return { cursor, normalized: records.map(([key, operation]) => this.validateRecord(cursor, key, operation)) }
  }

  private validateOperation(operation: AgentTeamOperation, projection: Projection, refs: Set<string>): void {
    const human = projection.ordered[0]
    if (human === undefined || human.kind !== 'team/initialized') throw new Error('agent-team ledger has no Human Member')
    const humanMemberId = human.data.humanMemberId
    const assertHuman = (): void => {
      // memberId is the durable Human authority; the handle is display-only
      // and may carry a configured name (old records carry the historic
      // literal), so replay never judges it here.
      if (operation.actor.kind !== 'human' || actorMemberId() !== humanMemberId) {
        throw new Error(`agent-team operation ${operation.sequence} has invalid Human authority`)
      }
    }
    const actorMemberId = (): AgentTeamMemberId => {
      if (operation.actor.kind === 'host') throw new Error(`agent-team operation ${operation.sequence} has no Member actor`)
      return operation.actor.memberId
    }
    const assertMember = (): AgentTeamAgentMember => {
      if (operation.actor.kind !== 'member') throw new Error(`agent-team operation ${operation.sequence} requires Member authority`)
      const member = projection.members.get(actorMemberId())
      if (member === undefined || member.state !== 'enabled' || member.handle !== operation.actor.handle) {
        throw new Error(`agent-team operation ${operation.sequence} has invalid Member authority`)
      }
      return member
    }
    if (operation.kind === 'team/initialized') throw new Error('agent-team initialization must be first')
    if (REPLACED_AT_V2_KINDS.includes(operation.kind) && projection.rulesVersion >= 2) {
      throw new Error(`agent-team operation ${operation.sequence} (${operation.kind}) is not written under rules version ${projection.rulesVersion}`)
    }
    if (V2_ONLY_KINDS.includes(operation.kind) && projection.rulesVersion < 2) {
      throw new Error(`agent-team operation ${operation.sequence} (${operation.kind}) needs rules version 2; its segment runs version ${projection.rulesVersion}`)
    }
    if (V6_ONLY_KINDS.includes(operation.kind) && projection.rulesVersion < 6) {
      throw new Error(`agent-team operation ${operation.sequence} (${operation.kind}) needs rules version 6; its segment runs version ${projection.rulesVersion}`)
    }
    if (V7_ONLY_KINDS.includes(operation.kind) && projection.rulesVersion < 7) {
      throw new Error(`agent-team operation ${operation.sequence} (${operation.kind}) needs rules version 7; its segment runs version ${projection.rulesVersion}`)
    }
    if (V8_ONLY_KINDS.includes(operation.kind) && projection.rulesVersion < 8) {
      throw new Error(`agent-team operation ${operation.sequence} (${operation.kind}) needs rules version 8; its segment runs version ${projection.rulesVersion}`)
    }
    if (V13_ONLY_KINDS.includes(operation.kind) && projection.rulesVersion < 13) {
      throw new Error(`agent-team operation ${operation.sequence} (${operation.kind}) needs rules version 13; its segment runs version ${projection.rulesVersion}`)
    }
    // A caller's steer request id may also be the id of the continuation it
    // opens. No other record may reuse that id while a steer admission owns it.
    const admittedSteer = projection.workerSteerRequests.get(operation.requestId)
    if (admittedSteer !== undefined && operation.kind !== 'team/worker-started') {
      throw this.requestCollisionError(operation.requestId)
    }
    if (operation.kind === 'team/worker-started') {
      const workerVersionProblem = workerVersion7Problem(operation.data.execution, projection.rulesVersion)
      if (workerVersionProblem !== undefined) throw new Error(workerVersionProblem)
    }
    if (operation.kind === 'team/worker-settled') {
      const workerVersionProblem = workerVersion7Problem(operation.data.execution, projection.rulesVersion)
      if (workerVersionProblem !== undefined) throw new Error(workerVersionProblem)
    }
    switch (operation.kind) {
      case 'team/project-created':
      case 'team/project-owner-added':
      case 'team/project-owner-removed':
      case 'team/project-owner-responsibility-updated':
      case 'team/project-updated':
      case 'team/project-member-added':
      case 'team/project-member-removed':
      case 'team/project-archived':
        return this.validateProjectOperation(operation, projection, refs, assertHuman, actorMemberId)
      case 'team/member-added':
      case 'team/member-suspended':
      case 'team/member-resumed':
      case 'team/member-session-restarted':
      case 'team/member-context-cleared':
      case 'team/member-session-renewed':
      case 'team/member-session-recycled':
      case 'team/member-session-rolled-over':
      case 'team/member-updated':
      case 'team/member-extra-tool-grants-staged':
      case 'team/member-workspace-joined':
      case 'team/member-workspace-left':
      case 'team/member-removed':
      case 'team/member-archived':
        return this.validateMemberOperation(operation, projection, refs, assertHuman, assertMember)
      case 'team/rules-version-adopted':
        return this.validateRulesVersionOperation(operation, projection)
      case 'team/thread-attention-changed':
      case 'team/thread-read':
      case 'team/thread-promoted':
      case 'team/thread-started':
      case 'team/message-sent':
      case 'team/thread-replied':
        return this.validateThreadOperation(operation, projection, refs, assertHuman, actorMemberId, assertMember)
      case 'team/main-attention-changed':
      case 'team/main-message-posted':
      case 'team/main-stream-read':
        return this.validateMainOperation(operation, projection, refs, assertHuman, actorMemberId, assertMember)
      case 'team/claim-created':
      case 'team/claim-done':
      case 'team/claim-released':
        return this.validateClaimOperation(operation, projection, refs, assertHuman, actorMemberId, assertMember)
      case 'team/task-accountable-changed':
      case 'team/task-changed':
        return this.validateTaskOperation(operation, projection, refs, assertHuman, actorMemberId, assertMember)
      case 'team/reminder-raised':
      case 'team/member-reminder-created':
      case 'team/member-reminder-raised':
      case 'team/member-reminder-consumed':
      case 'team/member-reminder-cancelled':
        return this.validateReminderOperation(operation, projection, refs, assertHuman, actorMemberId, assertMember, humanMemberId)
      case 'team/subscription-created':
      case 'team/subscription-updated':
      case 'team/subscription-paused':
      case 'team/subscription-resumed':
      case 'team/subscription-deleted':
      case 'team/subscription-webhook-reset':
      case 'team/subscription-baseline':
      case 'team/subscription-events-accepted':
      case 'team/subscription-event-published':
        return this.validateSubscriptionOperation(operation, projection, refs)
      case 'team/worker-started':
      case 'team/worker-settled':
      case 'team/worker-steer-admitted':
      case 'team/worker-steer-recorded':
        return this.validateWorkerOperation(operation, projection, refs, assertMember)
      case 'team/dm-sent':
        return this.validateDirectMessageOperation(operation, projection, assertMember)
      default:
        assertUnhandledKind(operation)
    }
  }

  private validateProjectOperation(
    operation: Extract<AgentTeamOperation, { kind:
      'team/project-created'
      | 'team/project-owner-added'
      | 'team/project-owner-removed'
      | 'team/project-owner-responsibility-updated'
      | 'team/project-updated'
      | 'team/project-member-added'
      | 'team/project-member-removed'
      | 'team/project-archived'
    }>,
    projection: Projection,
    refs: Set<string>,
    assertHuman: () => void,
    actorMemberId: () => AgentTeamMemberId,
  ): void {
    if (operation.kind === 'team/project-created') {
      assertHuman()
      const { project, memberIds } = operation.data
      if (projection.projects.has(project.projectRef) || project.createdAtSequence !== operation.sequence || project.workspaceId !== operation.data.workspaceId) throw new Error('invalid Project creation')
      this.addRef(refs, project.projectRef)
      const unique = new Set(memberIds)
      if (unique.size !== memberIds.length) throw new Error('invalid initial Project members')
      for (const memberId of memberIds) {
        const member = projection.members.get(memberId)
        if (member === undefined || !this.participatesInFrom(projection, member.memberId, project.workspaceId) || member.state !== 'enabled') throw new Error('invalid initial Project Member')
      }
      return
    }
    if (operation.kind === 'team/project-owner-added' || operation.kind === 'team/project-owner-removed') {
      assertHuman()
      const problem = this.projectOwnerChangeProblem(projection, operation.kind, operation.data)
      if (problem !== undefined) throw new Error(`agent-team operation ${operation.sequence}: ${problem}`)
      // A grant records the responsibility it was written with, already trimmed
      // and inside the bound; an absent one is older than version 8 or blank.
      if (operation.kind === 'team/project-owner-added' && operation.data.responsibility !== undefined
        && !isStoredOwnerResponsibilityText(operation.data.responsibility)) throw new Error('invalid Project owner responsibility')
      const { activity } = operation.data
      if (activity.projectRef !== operation.data.projectRef || activity.memberId !== operation.data.memberId
        || activity.kind !== (operation.kind === 'team/project-owner-added' ? 'owner-added' : 'owner-removed')
        || activity.actor !== actorMemberId() || activity.sequence !== operation.sequence || activity.occurredAt !== operation.occurredAt) {
        throw new Error('invalid Project owner activity')
      }
      this.addRef(refs, activity.activityRef)
      const returned = operation.kind === 'team/project-owner-removed'
        ? this.accountabilityReturnsFrom(projection, operation.data.memberId, operation.sequence, new Set([operation.data.projectRef]), projection.rulesVersion >= 3)
        : { transfers: [], tasks: [], threads: [], markers: [] }
      const ownerInbox = this.ownerActivityInboxDelta(activity)
      // The grant writes a row only for a Member not already following the
      // stream. A ledger written by a build that overwrote unconditionally
      // replays as the row it actually stored, so both shapes stay valid.
      const alreadyFollowing = operation.kind === 'team/project-owner-added'
        && this.mainAttentionForFrom(projection, operation.data.memberId, operation.data.projectRef) !== undefined
      const grantedMainAttention = operation.kind === 'team/project-owner-added' && !alreadyFollowing
        ? [this.startMainAttention(operation.data.memberId, operation.data.projectRef, operation.sequence, 'project-owner')] : []
      const endedMainAttention = operation.kind === 'team/project-owner-removed'
        ? this.grantedMainAttentionEnds(projection, operation.data.memberId, operation.data.projectRef) : []
      const expectedInbox = this.inboxDelta([], [], [], [], returned.markers, [], ownerInbox.mainMarkers?.added ?? [], [], [], [], grantedMainAttention, endedMainAttention)
      // A withdrawal written before it ended the grant's own Attention replays as
      // the row it stored, so that shape stays valid beside the current one.
      const legacyInbox = this.inboxDelta([], [], [], [], returned.markers, [], ownerInbox.mainMarkers?.added ?? [], [], [], [], grantedMainAttention)
      const transfers = operation.kind === 'team/project-owner-removed' ? operation.data.transfers : []
      if (!this.sameInboxDelta(operation.data.inbox, expectedInbox, transfers)
        && !this.sameInboxDelta(operation.data.inbox, legacyInbox, transfers)) throw new Error('invalid Project owner inbox projection')
      this.validateInboxDelta(operation.data.inbox, projection, refs, [], [], transfers, [], [activity])
      if (operation.kind === 'team/project-owner-removed') {
        this.validateAccountabilityReturns(operation.data, returned, projection, refs)
      }
      return
    }
    if (operation.kind === 'team/project-owner-responsibility-updated') {
      assertHuman()
      const problem = this.projectOwnerChangeProblem(projection, operation.kind, operation.data)
      if (problem !== undefined) throw new Error(`agent-team operation ${operation.sequence}: ${problem}`)
      // '' is the recorded way to say unspecified, so a stored value is either
      // that or text that was trimmed and fits the bound when it was written.
      if (operation.data.responsibility !== '' && !isStoredOwnerResponsibilityText(operation.data.responsibility)) {
        throw new Error('invalid Project owner responsibility')
      }
      const { activity } = operation.data
      if (activity.projectRef !== operation.data.projectRef || activity.memberId !== operation.data.memberId
        || activity.kind !== 'owner-responsibility-updated'
        || activity.actor !== actorMemberId() || activity.sequence !== operation.sequence || activity.occurredAt !== operation.occurredAt) {
        throw new Error('invalid Project owner activity')
      }
      this.addRef(refs, activity.activityRef)
      const ownerInbox = this.ownerActivityInboxDelta(activity)
      if (!this.sameInboxDelta(operation.data.inbox, ownerInbox, [])) throw new Error('invalid Project owner inbox projection')
      this.validateInboxDelta(operation.data.inbox, projection, refs, [], [], [], [], [activity])
      return
    }
    if (operation.kind === 'team/project-updated') {
      assertHuman()
      const prior = projection.projects.get(operation.data.project.projectRef)
      if (prior === undefined || prior.workspaceId !== operation.data.workspaceId
        || operation.data.project.workspaceId !== prior.workspaceId || operation.data.project.createdAtSequence !== prior.createdAtSequence
        || operation.data.project.state !== prior.state) {
        throw new Error('invalid Project update')
      }
      return
    }
    if (operation.kind === 'team/project-member-added') {
      assertHuman()
      const project = projection.projects.get(operation.data.projectRef)
      const member = projection.members.get(operation.data.memberId)
      if (project === undefined || member === undefined || !this.participatesInFrom(projection, member.memberId, project.workspaceId) || operation.data.workspaceId !== project.workspaceId || projection.memberships.get(project.projectRef)?.has(member.memberId)) throw new Error('invalid Project membership')
      return
    }
    if (operation.kind === 'team/project-member-removed') {
      assertHuman()
      const project = projection.projects.get(operation.data.projectRef)
      const member = projection.members.get(operation.data.memberId)
      if (project === undefined || member === undefined || operation.data.workspaceId !== project.workspaceId
        || !this.participatesInFrom(projection, member.memberId, project.workspaceId) || !projection.memberships.get(project.projectRef)?.has(member.memberId)) throw new Error('invalid Project membership removal')
      const threadRefs = new Set([...projection.threads.keys()].filter(threadRef => this.projectRefForThreadFrom(projection, threadRef) === project.projectRef))
      this.validateReleaseCleanup(operation.data, projection, member.memberId, threadRefs, operation.sequence, refs, new Set([project.projectRef]))
      return
    }
    if (operation.kind === 'team/project-archived') {
      assertHuman()
      const prior = projection.projects.get(operation.data.project.projectRef)
      if (prior === undefined || prior.state !== 'active' || operation.data.project.state !== 'archived'
        || operation.data.project.workspaceId !== prior.workspaceId || operation.data.workspaceId !== prior.workspaceId
        || operation.data.project.name !== prior.name || operation.data.project.description !== prior.description
        || operation.data.project.createdAtSequence !== prior.createdAtSequence) throw new Error('invalid Project archival')
      const threadRefs = new Set([...projection.threads.keys()].filter(threadRef => this.projectRefForThreadFrom(projection, threadRef) === prior.projectRef))
      this.validateReleaseCleanup(operation.data, projection, undefined, threadRefs, operation.sequence, refs, new Set([prior.projectRef]))
      return
    }
  }

  private validateMemberOperation(
    operation: Extract<AgentTeamOperation, { kind:
      'team/member-added'
      | 'team/member-suspended'
      | 'team/member-resumed'
      | 'team/member-session-restarted'
      | 'team/member-context-cleared'
      | 'team/member-session-renewed'
      | 'team/member-session-recycled'
      | 'team/member-session-rolled-over'
      | 'team/member-updated'
      | 'team/member-extra-tool-grants-staged'
      | 'team/member-workspace-joined'
      | 'team/member-workspace-left'
      | 'team/member-removed'
      | 'team/member-archived'
    }>,
    projection: Projection,
    refs: Set<string>,
    assertHuman: () => void,
    assertMember: () => AgentTeamAgentMember,
  ): void {
    if (operation.kind === 'team/member-added') {
      assertHuman()
      const { member, projectRefs, managerExtraToolsRequestDigest } = operation.data
      if ((member.extraToolGrants !== undefined || managerExtraToolsRequestDigest !== undefined) && projection.rulesVersion < 13) {
        throw new Error(`per-member extra tool grants need rules version 13; its segment runs version ${projection.rulesVersion}`)
      }
      if (projection.members.has(member.memberId) || new Set(projectRefs).size !== projectRefs.length) throw new Error('invalid Member creation')
      this.addRef(refs, member.memberId)
      for (const projectRef of projectRefs) {
        const project = projection.projects.get(projectRef)
        if (project === undefined || project.workspaceId !== member.workspaceId) throw new Error('invalid initial Member Project')
      }
      return
    }
    if (operation.kind === 'team/member-suspended' || operation.kind === 'team/member-resumed') {
      assertHuman()
      const prior = projection.members.get(operation.data.member.memberId)
      const expected = operation.kind === 'team/member-suspended' ? 'enabled' : 'suspended'
      const next = operation.kind === 'team/member-suspended' ? 'suspended' : 'enabled'
      if (prior === undefined || prior.state !== expected || operation.data.member.state !== next || !this.sameMemberIdentity(prior, operation.data.member)) throw new Error('invalid Member lifecycle transition')
      return
    }
    if (operation.kind === 'team/member-session-restarted') {
      assertHuman()
      const prior = projection.members.get(operation.data.member.memberId)
      // The restart records the unchanged Member: same identity, still enabled.
      if (prior === undefined || prior.state !== 'enabled' || !this.sameMemberIdentity(prior, operation.data.member)) throw new Error('invalid Member restart')
      return
    }
    if (operation.kind === 'team/member-context-cleared') {
      assertHuman()
      const prior = projection.members.get(operation.data.member.memberId)
      if (prior === undefined || prior.state !== 'enabled' || !this.sameMemberIdentity(prior, operation.data.member)) throw new Error('invalid Member context clear')
      return
    }
    if (operation.kind === 'team/member-session-renewed') {
      assertHuman()
      const prior = projection.members.get(operation.data.member.memberId)
      // The renewal moves exactly the sessionId: the prior Member must be
      // enabled on the recorded previous Session, and every other fact must
      // carry over unchanged.
      if (prior === undefined || prior.state !== 'enabled'
        || prior.sessionId !== operation.data.previousSessionId
        || operation.data.member.sessionId === operation.data.previousSessionId
        || !this.sameMemberFacts(prior, operation.data.member)) throw new Error('invalid Member session renewal')
      return
    }
    if (operation.kind === 'team/member-session-recycled') {
      if (operation.actor.kind !== 'host' || operation.actor.handle !== 'agent-team') throw new Error('invalid Member session recycling authority')
      const prior = projection.members.get(operation.data.member.memberId)
      if (prior === undefined || prior.state !== 'enabled'
        || prior.sessionId !== operation.data.previousSessionId
        || operation.data.member.sessionId !== operation.data.newSessionId
        || operation.data.member.sessionId === operation.data.previousSessionId
        || !this.sameMemberFacts(prior, operation.data.member)) throw new Error('invalid Member session recycling')
      return
    }
    if (operation.kind === 'team/member-session-rolled-over') {
      // The rollover's business actor is the calling Member itself; the Host
      // only executes the recorded transition. Authorization is self-scoped:
      // the actor must be the enabled target Member on its currently bound
      // Session, and the recorded transition moves exactly the sessionId.
      const actorMember = assertMember()
      const prior = projection.members.get(operation.data.member.memberId)
      if (actorMember.memberId !== operation.data.member.memberId) throw new Error('rolled-over Member must match its actor')
      if (prior === undefined || prior.state !== 'enabled'
        || prior.sessionId !== operation.data.previousSessionId
        || operation.data.member.sessionId !== operation.data.newSessionId
        || operation.data.member.sessionId === operation.data.previousSessionId
        || !this.sameMemberFacts(prior, operation.data.member)) throw new Error('invalid Member session rollover')
      if (operation.data.sourceSessionId !== undefined && operation.data.sourceThroughSeq === undefined) throw new Error('rolled-over checkpoint seed requires a through sequence')
      if (operation.data.sourceThroughSeq !== undefined && operation.data.sourceSessionId === undefined) throw new Error('rolled-over through sequence requires a source Session')
      if ((operation.data.checkpointRef !== undefined) !== (operation.data.sourceSessionId !== undefined)) throw new Error('rolled-over checkpoint fields must appear together')
      return
    }
    if (operation.kind === 'team/member-updated') {
      assertHuman()
      const prior = projection.members.get(operation.data.member.memberId)
      if ((operation.data.member.extraToolGrants !== undefined || operation.data.managerExtraToolsRequestDigest !== undefined) && projection.rulesVersion < 13) {
        throw new Error(`per-member extra tool grants need rules version 13; its segment runs version ${projection.rulesVersion}`)
      }
      if (prior === undefined || prior.state === 'inactive' || prior.state === 'archived' || operation.data.member.state !== prior.state
        || operation.data.member.sessionId !== prior.sessionId || operation.data.member.workspaceId !== prior.workspaceId
        || operation.data.member.presetId !== prior.presetId
        || operation.data.member.privateMemoryPath !== prior.privateMemoryPath) throw new Error('invalid Member update')
      // The renamed handle must stay unique among the live Members sharing any Workspace participation.
      const normalized = operation.data.member.handle.normalize('NFKC').trim().toLowerCase()
      for (const other of projection.members.values()) {
        if (other.memberId !== prior.memberId && other.state !== 'inactive' && this.participationOverlapFrom(projection, other.memberId, prior.memberId)
          && other.handle.normalize('NFKC').trim().toLowerCase() === normalized) throw new Error('invalid Member update handle')
      }
      if (normalized === this.humanHandle.normalize('NFKC').trim().toLowerCase()) throw new Error('invalid Member update handle')
      return
    }
    if (operation.kind === 'team/member-extra-tool-grants-staged') {
      assertHuman()
      const { memberIds } = operation.data
      if (memberIds.length === 0 || new Set(memberIds).size !== memberIds.length) throw new Error('invalid staged extra tool grants')
      for (const memberId of memberIds) {
        const member = projection.members.get(memberId)
        if (member === undefined || member.state === 'inactive' || member.state === 'archived') {
          throw new Error('invalid staged extra tool grants Member')
        }
      }
      return
    }
    if (operation.kind === 'team/member-workspace-joined') {
      assertHuman()
      const member = projection.members.get(operation.data.memberId)
      if (member === undefined || member.state === 'inactive' || member.state === 'archived'
        || this.participatesInFrom(projection, member.memberId, operation.data.workspaceId)) throw new Error('invalid Workspace join')
      this.assertHandleAvailableFrom(projection, operation.data.workspaceId, member.handle)
      return
    }
    if (operation.kind === 'team/member-workspace-left') {
      assertHuman()
      const member = projection.members.get(operation.data.memberId)
      if (member === undefined || member.state === 'inactive' || member.state === 'archived'
        || operation.data.workspaceId === member.workspaceId
        || !this.participatesInFrom(projection, member.memberId, operation.data.workspaceId)) throw new Error('invalid Workspace leave')
      const threadRefs = this.workspaceThreadRefsFrom(projection, operation.data.workspaceId)
      this.validateReleaseCleanup(operation.data, projection, member.memberId, threadRefs, operation.sequence, refs, this.workspaceProjectRefsFrom(projection, operation.data.workspaceId))
      return
    }
    if (operation.kind === 'team/member-removed') {
      assertHuman()
      const prior = projection.members.get(operation.data.member.memberId)
      if (prior === undefined || prior.state === 'inactive' || operation.data.member.state !== 'inactive' || !this.sameMemberIdentity(prior, operation.data.member)) throw new Error('invalid Member removal')
      const threadRefs = new Set(projection.threads.keys())
      this.validateReleaseCleanup(operation.data, projection, prior.memberId, threadRefs, operation.sequence, refs, undefined)
      return
    }
    if (operation.kind === 'team/member-archived') {
      assertHuman()
      const prior = projection.members.get(operation.data.member.memberId)
      if (prior === undefined || (prior.state !== 'enabled' && prior.state !== 'suspended') || operation.data.member.state !== 'archived' || !this.sameMemberIdentity(prior, operation.data.member)) throw new Error('invalid Member archival')
      const threadRefs = new Set(projection.threads.keys())
      this.validateReleaseCleanup(operation.data, projection, prior.memberId, threadRefs, operation.sequence, refs, undefined)
      return
    }
  }

  private validateRulesVersionOperation(
    operation: Extract<AgentTeamOperation, { kind: 'team/rules-version-adopted' }>,
    projection: Projection,
  ): void {
    if (operation.kind === 'team/rules-version-adopted') {
      if (operation.actor.kind !== 'host' || operation.actor.handle !== 'agent-team') throw new Error('invalid rules version authority')
      const { version } = operation.data
      if (version <= projection.rulesVersion) throw new Error(`agent-team operation ${operation.sequence} adopts rules version ${version} after version ${projection.rulesVersion}`)
      if (version > this.rulesVersion) {
        throw new Error(`agent-team ledger adopted rules version ${version}, but this build implements up to ${this.rulesVersion}; open it with a newer release`)
      }
      return
    }
  }

  private validateThreadOperation(
    operation: Extract<AgentTeamOperation, { kind:
      'team/thread-attention-changed'
      | 'team/thread-read'
      | 'team/thread-promoted'
      | 'team/thread-started'
      | 'team/message-sent'
      | 'team/thread-replied'
    }>,
    projection: Projection,
    refs: Set<string>,
    assertHuman: () => void,
    actorMemberId: () => AgentTeamMemberId,
    assertMember: () => AgentTeamAgentMember,
  ): void {
    if (operation.kind === 'team/thread-attention-changed') {
      const actor = operation.actor.kind === 'member' ? assertMember() : (assertHuman(), undefined)
      if (operation.actor.kind === 'host' || operation.data.memberId !== operation.actor.memberId) throw new Error('Attention operation has wrong actor')
      const thread = projection.threads.get(operation.data.thread.threadRef)
      const task = operation.data.task
      const currentTask = thread?.taskRef === undefined ? undefined : projection.tasks.get(thread.taskRef)
      const projectRef = thread === undefined ? undefined : this.projectRefForThreadFrom(projection, thread.threadRef)
      if (thread === undefined || projectRef === undefined || !this.sameThread(thread, operation.data.thread)
        || (task === undefined ? currentTask !== undefined : currentTask === undefined || !this.sameTask(currentTask, task) || thread.taskRef !== task.taskRef)
        || (actor !== undefined && !this.participatesInProjectWorkspaceFrom(projection, projectRef, actor.memberId))) throw new Error('invalid Attention operation')
      const current = this.attentionForFrom(projection, operation.data.memberId, thread.threadRef)
      if ((operation.data.action === 'follow' && ((projection.rulesVersion < 4 && task?.resolution === 'closed') || current !== undefined))
        || (operation.data.action === 'unfollow' && (current === undefined || (task !== undefined && this.hasActiveClaimFrom(projection, operation.data.memberId, task.taskRef))))) {
        throw new Error('invalid Attention transition')
      }
      const expected = operation.data.action === 'follow'
        ? this.inboxDelta([this.followAttentionFrom(projection, operation.data.memberId, thread.threadRef, 'self')])
        : this.inboxDelta([], [{ memberId: operation.data.memberId, threadRef: thread.threadRef }], [], this.frozenMarkerSnapshot(projection, operation.data.memberId, thread.threadRef))
      if (!isDeepStrictEqual(operation.data.inbox, expected)) throw new Error('invalid Attention projection')
      this.validateInboxDelta(operation.data.inbox, projection, refs)
      return
    }
    if (operation.kind === 'team/thread-read') {
      if (operation.actor.kind === 'member') assertMember(); else assertHuman()
      const data = operation.data
      if (operation.actor.kind === 'host' || data.memberId !== operation.actor.memberId) throw new Error('Thread read has wrong actor')
      const target = threadReadTargetOf(data)
      if (isThreadReadSnapshot(data)) this.validateLegacyThreadReadSnapshot(data, projection, target)
      else this.validateThreadReadReceipt(data, projection, target)
      this.validateInboxDelta(data.inbox, projection, refs)
      return
    }
    if (operation.kind === 'team/thread-promoted') {
      const promoter = operation.actor.kind === 'member' && projection.rulesVersion >= 2 ? assertMember() : (assertHuman(), undefined)
      const { activity, task, thread } = operation.data
      const priorThread = projection.threads.get(thread.threadRef)
      const projectRef = priorThread === undefined ? undefined : this.projectRefForThreadFrom(projection, thread.threadRef)
      if (priorThread === undefined || priorThread.taskRef !== undefined || projection.tasks.has(task.taskRef)
        || projectRef === undefined || task.projectRef !== projectRef
        || projection.projects.get(projectRef)?.workspaceId !== operation.data.workspaceId
        || operation.data.baseRevision !== priorThread.revision
        || task.status !== 'todo' || task.resolution !== 'open'
        || thread.revision !== operation.sequence || task.threadRef !== thread.threadRef || thread.taskRef !== task.taskRef
        || !this.sameThread(thread, { ...priorThread, taskRef: task.taskRef, revision: operation.sequence })
        || activity.kind !== 'promote' || activity.sequence !== operation.sequence || activity.actor !== actorMemberId()
        || activity.taskRef !== task.taskRef || activity.threadRef !== thread.threadRef) throw new Error('invalid Thread promotion')
      if (promoter !== undefined && !this.isProjectOwnerFrom(projection, projectRef, actorMemberId())) throw new Error('invalid Thread promotion: not a Project owner')
      if (task.sourceMainRefs !== undefined) throw new Error('invalid Main sources on promotion')
      const expectedAccountable = promoter?.memberId ?? AGENT_TEAM_HUMAN_MEMBER_ID
      if (projection.rulesVersion >= 10 && (!this.startAccountableIsValidFrom(projection, projectRef, task.accountable) || task.sourceThreadRefs.length !== 0)) throw new Error('invalid Task accountability on promotion')
      if (projection.rulesVersion >= 2 && projection.rulesVersion < 10 && (task.accountable !== expectedAccountable || task.sourceThreadRefs.length !== 0)) throw new Error('invalid Task accountability on promotion')
      if (projection.rulesVersion < 2 && (task.accountable !== AGENT_TEAM_HUMAN_MEMBER_ID || task.sourceThreadRefs.length !== 0)) throw new Error('invalid legacy Task defaults')
      this.addRef(refs, task.taskRef)
      this.addRef(refs, activity.activityRef)
      const expectedInbox = projection.rulesVersion >= 2
        ? this.responsibilityInboxDeltaFrom(projection, task, activity, actorMemberId(), true)
        : this.promoteThreadInboxFrom(projection, activity, thread.threadRef)
      if (!isDeepStrictEqual(operation.data.inbox, expectedInbox)) throw new Error('invalid Promotion inbox projection')
      this.validateInboxDelta(operation.data.inbox, projection, refs, [], [], [activity])
      return
    }
    if (operation.kind === 'team/thread-started') {
      const actor = operation.actor.kind === 'member' ? assertMember() : (assertHuman(), undefined)
      const { anchor, task, thread, projectRef, kind, mentions, activity: storedActivity } = operation.data
      const project = projection.projects.get(projectRef)
      if (project === undefined || project.workspaceId !== operation.data.workspaceId || project.state === 'archived'
        || anchor.projectRef !== projectRef || anchor.sender !== actorMemberId() || !anchor.topLevel
        || anchor.sequence !== operation.sequence || anchor.occurredAt !== operation.occurredAt
        || thread.revision !== operation.sequence || anchor.threadRef !== thread.threadRef || projection.threads.has(thread.threadRef)
        || (kind === 'task') !== (task !== undefined)
        || (task === undefined ? anchor.taskRef !== undefined || thread.taskRef !== undefined
          : anchor.taskRef !== task.taskRef || thread.taskRef !== task.taskRef || task.threadRef !== thread.threadRef
            || task.projectRef !== projectRef || task.status !== 'todo' || task.resolution !== 'open' || projection.tasks.has(task.taskRef))) {
        throw new Error('invalid Thread start')
      }
      if (actor !== undefined && !this.isProjectOwnerFrom(projection, projectRef, actorMemberId())) throw new Error('invalid Thread start: not a Project owner')
      if (task?.sourceMainRefs !== undefined) this.validateMainSources(projection, projectRef, task.sourceMainRefs)
      if (task !== undefined && (task.sourceThreadRefs.some(threadRef => {
        const source = projection.threads.get(threadRef)
        return source === undefined || source.taskRef !== undefined || this.projectRefForThreadFrom(projection, threadRef) !== projectRef
      }) || new Set(task.sourceThreadRefs).size !== task.sourceThreadRefs.length)) throw new Error('invalid Task source Threads')
      // The unreleased 06/07 dev builds of this train started Tasks without
      // the creation activity and with the discussion's plain inbox; a Task
      // without an activity is exactly that shape, replayed as it was written.
      const legacyTaskStart = task !== undefined && storedActivity === undefined
      // From version 10 a start names any accountable a transfer could reach. Before it, an Agent Task creator is the
      // accountable and the Human may name an enabled Project owner or itself.
      if (task !== undefined && !legacyTaskStart && projection.rulesVersion >= 10) {
        if (!this.startAccountableIsValidFrom(projection, projectRef, task.accountable)) throw new Error('invalid Task accountable')
      } else if (task !== undefined && !legacyTaskStart) {
        const validAccountable = actor !== undefined
          ? task.accountable === actorMemberId()
          : task.accountable === AGENT_TEAM_HUMAN_MEMBER_ID
            || (projection.members.get(task.accountable)?.state === 'enabled' && this.isProjectOwnerFrom(projection, projectRef, task.accountable))
        if (!validAccountable) throw new Error('invalid Task accountable')
      } else if (task !== undefined && task.accountable !== AGENT_TEAM_HUMAN_MEMBER_ID
        && !this.isProjectOwnerFrom(projection, projectRef, task.accountable)) throw new Error('invalid Task accountable')
      this.addRef(refs, thread.threadRef)
      if (task !== undefined) this.addRef(refs, task.taskRef)
      this.addRef(refs, anchor.messageRef)
      this.validateMentions(mentions, anchor, projection)
      const taskActivity = storedActivity
      if (!legacyTaskStart && (task === undefined) !== (taskActivity === undefined)) throw new Error('invalid Task creation activity')
      if (taskActivity !== undefined && (task === undefined || taskActivity.kind !== 'promote' || taskActivity.taskRef !== task.taskRef
        || taskActivity.threadRef !== thread.threadRef || taskActivity.sequence !== operation.sequence || taskActivity.actor !== actorMemberId())) throw new Error('invalid Task creation activity')
      const expected = taskActivity === undefined
        ? this.messageInboxDelta(anchor, anchor.sender, mentions, [this.startAttention(anchor.sender, thread.threadRef, operation.sequence, 'thread-author')])
        : this.inboxDeltaForTaskResponsibility(projection, task!, taskActivity, anchor, mentions)
      if (!isDeepStrictEqual(operation.data.inbox, expected)) throw new Error('invalid Thread start inbox projection')
      this.validateInboxDelta(operation.data.inbox, projection, refs, [thread.threadRef], [anchor], taskActivity === undefined ? [] : [taskActivity])
      return
    }
    if (operation.kind === 'team/message-sent' || operation.kind === 'team/thread-replied') {
      const actor = operation.actor.kind === 'member' ? assertMember() : (assertHuman(), undefined)
      const { message, task, thread } = operation.data
      const project = projection.projects.get(message.projectRef)
      if (project === undefined || project.workspaceId !== operation.data.workspaceId || message.sender !== actorMemberId()
        || message.sequence !== operation.sequence || thread.revision !== operation.sequence
        || message.threadRef !== thread.threadRef
        || (task === undefined ? message.taskRef !== undefined || thread.taskRef !== undefined
          : message.taskRef !== task.taskRef || thread.taskRef !== task.taskRef || task.threadRef !== thread.threadRef || task.projectRef !== project.projectRef)
        || (actor !== undefined && !this.participatesInProjectWorkspaceFrom(projection, project.projectRef, actor.memberId))) throw new Error('invalid Message operation')
      if (operation.kind === 'team/message-sent') {
        if (!message.topLevel || projection.threads.has(thread.threadRef) || (task !== undefined && projection.tasks.has(task.taskRef))) {
          throw new Error('invalid top-level Message operation')
        }
        this.addRef(refs, thread.threadRef)
        if (task !== undefined) this.addRef(refs, task.taskRef)
      } else {
        const priorThread = projection.threads.get(thread.threadRef)
        const priorTask = task === undefined ? undefined : projection.tasks.get(task.taskRef)
        if (message.topLevel || priorThread === undefined || operation.data.baseRevision !== priorThread.revision
          || priorThread.taskRef !== thread.taskRef
          || (task === undefined ? priorTask !== undefined : priorTask === undefined || !this.sameTask(priorTask, task))) {
          throw new Error('invalid Thread reply')
        }
        if (projection.rulesVersion >= 2 && actor !== undefined && !this.canWriteProjectFrom(projection, project.projectRef, actor.memberId)) {
          throw new Error('invalid Thread reply: not a Project member')
        }
      }
      this.addRef(refs, message.messageRef)
      this.validateMentions(operation.data.mentions, message, projection)
      this.validateInboxDelta(operation.data.inbox, projection, refs, [thread.threadRef], [message])
      this.validateMessageInbox(operation, projection)
      return
    }
  }

  private validateMainOperation(
    operation: Extract<AgentTeamOperation, { kind: 'team/main-attention-changed' | 'team/main-message-posted' | 'team/main-stream-read' }>,
    projection: Projection,
    refs: Set<string>,
    assertHuman: () => void,
    actorMemberId: () => AgentTeamMemberId,
    assertMember: () => AgentTeamAgentMember,
  ): void {
    if (operation.kind === 'team/main-attention-changed') {
      const actor = operation.actor.kind === 'member' ? assertMember() : (assertHuman(), undefined)
      if (operation.actor.kind === 'host' || operation.data.memberId !== operation.actor.memberId) throw new Error('Main stream Attention operation has wrong actor')
      const project = projection.projects.get(operation.data.project.projectRef)
      if (project === undefined || project.workspaceId !== operation.data.project.workspaceId || project.name !== operation.data.project.name
        || project.state !== operation.data.project.state
        || (actor !== undefined && !this.participatesInProjectWorkspaceFrom(projection, project.projectRef, actor.memberId))) {
        throw new Error('invalid Main stream Attention operation')
      }
      const current = this.mainAttentionForFrom(projection, operation.data.memberId, project.projectRef)
      if ((operation.data.action === 'follow' && current !== undefined)
        || (operation.data.action === 'unfollow' && current === undefined)) throw new Error('invalid Main stream Attention transition')
      // The Human's row is derived from owning the Project, so it can never end
      // and an unfollow naming it is a shape this build refuses to write. A
      // ledger holding one from an earlier build replays as the no-op it was,
      // because the derived row still stands and the delta removed nothing.
      if (operation.data.action === 'unfollow' && operation.data.memberId === AGENT_TEAM_HUMAN_MEMBER_ID
        && (operation.data.inbox.mainAttention?.removed.length ?? 0) > 0) throw new Error('invalid Main stream Attention projection')
      const stored = projection.mainAttention.get(mainAttentionKey(operation.data.memberId, project.projectRef))
      const expected = operation.data.action === 'follow'
        ? this.inboxDelta([], [], [], [], [], [], [], [], [], [], [this.startMainAttention(operation.data.memberId, project.projectRef, (this.mainSourcesFrom(projection, project.projectRef).at(-1)?.sequence ?? 0) + 1, 'self')], [])
        : this.inboxDelta([], [], [], [], [], [], [], [], [], [], [], stored === undefined ? [] : [{ memberId: operation.data.memberId, projectRef: project.projectRef }])
      if (!isDeepStrictEqual(operation.data.inbox, expected)) throw new Error('invalid Main stream Attention projection')
      this.validateInboxDelta(operation.data.inbox, projection, refs)
      return
    }
    if (operation.kind === 'team/main-message-posted') {
      const actor = operation.actor.kind === 'member' ? assertMember() : (assertHuman(), undefined)
      const { message, mentions } = operation.data
      const project = projection.projects.get(message.projectRef)
      if (project === undefined || project.workspaceId !== operation.data.workspaceId || project.state === 'archived'
        || message.sender !== actorMemberId() || message.sequence !== operation.sequence || message.occurredAt !== operation.occurredAt
        || (actor !== undefined && !this.canWriteProjectFrom(projection, project.projectRef, actor.memberId))) throw new Error('invalid Main stream Message')
      const parentSource = message.replyToMessageRef === undefined ? undefined : projection.mainSourceByRef.get(message.replyToMessageRef)
      if (message.replyToMessageRef !== undefined && (parentSource?.kind !== 'message' || parentSource.message.projectRef !== project.projectRef
        || (parentSource.message.sender !== message.sender && !mentions.includes(parentSource.message.sender)))) throw new Error('invalid Main stream reply target')
      this.addRef(refs, message.messageRef)
      this.validateMentions(mentions, message, projection)
      if (!isDeepStrictEqual(operation.data.inbox, this.mainMessageInboxDelta(message, mentions))) throw new Error('invalid Main stream inbox projection')
      this.validateInboxDelta(operation.data.inbox, projection, refs, [], [], [], [message])
      return
    }
    if (operation.kind === 'team/main-stream-read') {
      const actor = operation.actor.kind === 'member' ? assertMember() : (assertHuman(), undefined)
      const { projectRef, memberId, readThroughSequence } = operation.data
      const project = projection.projects.get(projectRef)
      if (project === undefined || project.workspaceId !== operation.data.workspaceId || project.state === 'archived'
        || memberId !== actorMemberId() || readThroughSequence > this.mainHeadFrom(projection, projectRef)
        || (actor !== undefined && !this.canReadProjectFrom(projection, projectRef, actor.memberId))) throw new Error('invalid Main stream read')
      const expected = this.prepareMainReadFrom(projection, memberId, projectRef, readThroughSequence)
      if (!isDeepStrictEqual(operation.data.inbox, expected.inbox)
        && !this.isLegacySubscriptionEventReadAdvance(projection, memberId, projectRef, readThroughSequence, operation.data.inbox, expected)) {
        throw new Error('invalid Main stream read receipt')
      }
      this.validateInboxDelta(operation.data.inbox, projection, refs)
      return
    }
  }

  private validateClaimOperation(
    operation: Extract<AgentTeamOperation, { kind: 'team/claim-created' | 'team/claim-done' | 'team/claim-released' }>,
    projection: Projection,
    refs: Set<string>,
    assertHuman: () => void,
    actorMemberId: () => AgentTeamMemberId,
    assertMember: () => AgentTeamAgentMember,
  ): void {
    if (operation.kind === 'team/claim-created' || operation.kind === 'team/claim-done' || operation.kind === 'team/claim-released') {
      const actor = operation.actor.kind === 'member' ? assertMember() : (assertHuman(), undefined)
      const { task, thread, claim, activity } = operation.data
      const priorTask = projection.tasks.get(task.taskRef)
      const priorThread = projection.threads.get(thread.threadRef)
      if (priorTask === undefined || priorThread === undefined || priorThread.revision !== operation.data.baseRevision
        || !this.sameTaskIdentity(priorTask, task) || task.threadRef !== thread.threadRef || task.taskRef !== thread.taskRef
        || thread.revision !== operation.sequence || activity.sequence !== operation.sequence || activity.actor !== actorMemberId()
        || activity.taskRef !== task.taskRef || activity.threadRef !== thread.threadRef || activity.claimRef !== claim.claimRef
        || (actor !== undefined && !this.participatesInProjectWorkspaceFrom(projection, task.projectRef, actor.memberId))) throw new Error('invalid Claim operation')
      const creates = operation.kind === 'team/claim-created'
      const expectedKind = creates ? 'claim' : operation.kind === 'team/claim-done' ? 'done' : 'release'
      if (activity.kind !== expectedKind || claim.taskRef !== task.taskRef || claim.threadRef !== thread.threadRef) throw new Error('invalid Claim activity')
      if (operation.actor.kind !== 'member') throw new Error('invalid Claim authority')
      if ((creates && projection.claims.has(claim.claimRef))
        || (creates && claim.owner !== actorMemberId()) || (creates && claim.state !== 'active')) throw new Error('invalid Claim creation')
      if (creates && projection.rulesVersion >= 2 && !this.canWriteProjectFrom(projection, task.projectRef, actorMemberId())) throw new Error('invalid Claim creation: not a Project member')
      const previousClaim = projection.claims.get(claim.claimRef)
      if (!creates && (previousClaim === undefined || previousClaim.state !== 'active' || !this.sameClaimIdentity(previousClaim, claim)
        || (operation.actor.kind === 'member' && previousClaim.owner !== operation.actor.memberId)
        || claim.state !== (operation.kind === 'team/claim-done' ? 'done' : 'released'))) throw new Error('invalid Claim transition')
      const expectedStatus = this.deriveResolvedTaskStatus(task, claimsForTaskWith(projection, task.taskRef, claim))
      if (task.status !== expectedStatus) throw new Error('invalid Claim Task status')
      this.addRef(refs, activity.activityRef)
      if (creates) this.addRef(refs, claim.claimRef)
      const expectedInbox = creates && !this.isFollowingFrom(projection, thread.threadRef, actorMemberId())
        ? this.inboxDelta([this.startAttention(actorMemberId(), thread.threadRef, operation.sequence, 'claim')])
        : this.inboxDelta()
      const projectedTask = { ...task, status: expectedStatus }
      const withResponsibility = projection.rulesVersion >= 2
        ? this.inboxDelta(expectedInbox.attention.set, [], [], [], this.responsibilityActivityRecipientsFrom(projection, projectedTask, actorMemberId())
          .map(memberId => Object.freeze({ memberId, threadRef: thread.threadRef, activityRef: activity.activityRef, sequence: operation.sequence })))
        : expectedInbox
      // The unreleased 06/07 dev builds recorded claim transitions without
      // the responsibility markers; either inbox is the one that era could
      // have written, so replay accepts both.
      if (!isDeepStrictEqual(operation.data.inbox, withResponsibility) && !isDeepStrictEqual(operation.data.inbox, expectedInbox)) {
        throw new Error('invalid Claim inbox projection')
      }
      this.validateInboxDelta(operation.data.inbox, projection, refs, [], [], [activity])
      return
    }
  }

  private validateTaskOperation(
    operation: Extract<AgentTeamOperation, { kind: 'team/task-accountable-changed' | 'team/task-changed' }>,
    projection: Projection,
    refs: Set<string>,
    assertHuman: () => void,
    actorMemberId: () => AgentTeamMemberId,
    assertMember: () => AgentTeamAgentMember,
  ): void {
    if (operation.kind === 'team/task-accountable-changed') {
      const actor = operation.actor.kind === 'member' ? assertMember() : (assertHuman(), undefined)
      const { task, thread, activity } = operation.data
      const priorTask = projection.tasks.get(task.taskRef)
      const priorThread = projection.threads.get(thread.threadRef)
      if (priorTask === undefined || priorThread === undefined || priorThread.revision !== operation.data.baseRevision
        || !this.sameTask({ ...priorTask, accountable: task.accountable }, task) || !this.sameThread(thread, { ...priorThread, revision: operation.sequence })
        || activity.kind !== 'transfer' || activity.actor !== actorMemberId() || activity.sequence !== operation.sequence
        || activity.taskRef !== task.taskRef || activity.threadRef !== thread.threadRef || activity.from !== priorTask.accountable
        || activity.to !== task.accountable || task.accountable === priorTask.accountable
        || (actor !== undefined && (priorTask.resolution !== 'open' || priorTask.accountable !== actor.memberId))
        || !this.transferTargetIsValidFrom(projection, task)) {
        throw new Error('invalid Task accountable transfer')
      }
      this.addRef(refs, activity.activityRef)
      const attention = task.accountable === actorMemberId() || this.isFollowingFrom(projection, thread.threadRef, task.accountable) ? []
        : [this.followAttentionFrom(projection, task.accountable, thread.threadRef, 'accountable')]
      const ended = this.accountableFollowEndsFrom(projection, priorTask.accountable, task.taskRef, thread.threadRef)
      const expected = this.inboxDelta(attention, ended, [], [], [{ memberId: task.accountable, threadRef: thread.threadRef, activityRef: activity.activityRef, sequence: operation.sequence }])
      if (!isDeepStrictEqual(operation.data.inbox, expected)) throw new Error('invalid Task transfer inbox')
      this.validateInboxDelta(operation.data.inbox, projection, refs, [], [], [activity])
      return
    }
    if (operation.kind === 'team/task-changed') {
      if (projection.rulesVersion >= 2) {
        if (operation.actor.kind === 'member') assertMember(); else assertHuman()
      } else assertHuman()
      const { task, thread, activity } = operation.data
      const actor = actorMemberId()
      const priorTask = projection.tasks.get(task.taskRef)
      const priorThread = projection.threads.get(thread.threadRef)
      if (priorTask === undefined || priorThread === undefined || priorThread.revision !== operation.data.baseRevision
        || task.threadRef !== thread.threadRef || !this.sameThread(thread, { ...priorThread, revision: operation.sequence })
        || activity.sequence !== operation.sequence || activity.actor !== actorMemberId()
        || activity.taskRef !== task.taskRef || activity.threadRef !== thread.threadRef) throw new Error('invalid Task operation')
      if (activity.kind === 'reopen' && !this.accountableIsValidFrom(projection, priorTask)) throw new Error('invalid Task accountable on reopen')
      if (projection.rulesVersion >= 2 && operation.actor.kind === 'member') {
        if (activity.kind === 'accept' && !this.canVerifyTaskFrom(projection, task, actor)) throw new Error('invalid Agent acceptance authority')
        if (activity.kind !== 'accept' && task.accountable !== actor) throw new Error('invalid accountable Task authority')
      }
      const expectedResolution = taskResolutionForAction(activity.kind)
      const expectedStatus = this.deriveResolvedTaskStatus({ taskRef: task.taskRef, resolution: expectedResolution }, operation.data.claims)
      const expectedCompletedClaimRefs = operation.data.claims
        .filter(claim => projection.claims.get(claim.claimRef)?.state === 'active' && claim.state === 'done')
        .map(claim => claim.claimRef)
      // New-shape accepts carry the acceptance discriminator: every done
      // Claim at commit time, sorted. Legacy accepts without it keep
      // completed-only wake semantics as recorded.
      const expectedAcceptedClaimRefs = operation.data.claims
        .filter(claim => claim.state === 'done')
        .map(claim => claim.claimRef)
        .sort((left, right) => left.localeCompare(right))
      if (task.resolution !== expectedResolution || task.status !== expectedStatus
        || (activity.kind !== 'close' && activity.releasedClaimRefs !== undefined)
        || (activity.kind !== 'accept' && activity.completedClaimRefs !== undefined)
        || (activity.kind !== 'accept' && activity.acceptedClaimRefs !== undefined)
        || (activity.kind !== 'reopen' && activity.refollowedMembers !== undefined)
        || (activity.kind === 'close' && !this.sameList(activity.releasedClaimRefs ?? [], operation.data.claims
          .filter(claim => projection.claims.get(claim.claimRef)?.state === 'active' && claim.state === 'released')
          .map(claim => claim.claimRef)))
        || !this.sameList(activity.completedClaimRefs ?? [], expectedCompletedClaimRefs)
        || (activity.kind === 'accept' && activity.acceptedClaimRefs !== undefined
          && !this.sameList(activity.acceptedClaimRefs, expectedAcceptedClaimRefs))
        || (activity.refollowedMembers !== undefined && !this.sameList(activity.refollowedMembers,
          priorTask.accountable !== actor && !this.isFollowingFrom(projection, thread.threadRef, priorTask.accountable) ? [priorTask.accountable] : []))) {
        throw new Error('invalid Task state transition')
      }
      const priorClaims = [...(projection.claimsByTask.get(task.taskRef) ?? [])].sort((left, right) => left.claimRef.localeCompare(right.claimRef))
      const operationClaims = [...operation.data.claims].sort((left, right) => left.claimRef.localeCompare(right.claimRef))
      if (priorClaims.length !== operationClaims.length || priorClaims.some((claim, index) => claim.claimRef !== operationClaims[index]?.claimRef)) throw new Error('invalid Task Claim set')
      for (const claim of operationClaims) {
        const previousClaim = projection.claims.get(claim.claimRef)
        if (previousClaim === undefined || !this.sameClaimIdentity(previousClaim, claim)) throw new Error('invalid Task Claim identity')
        const legal = activity.kind === 'close'
          ? (previousClaim.state === 'active' ? claim.state === 'released' : claim.state === previousClaim.state)
          : activity.kind === 'accept'
            ? (previousClaim.state === 'active' ? claim.state === 'done' : claim.state === previousClaim.state)
            : claim.state === previousClaim.state
        if (!legal) throw new Error('invalid Task Claim transition')
      }
      this.addRef(refs, activity.activityRef)
      const expectedInbox = activity.kind === 'close'
        ? this.closeThreadInboxFrom(projection, activity, thread.threadRef)
        : activity.kind === 'reopen'
          ? this.reopenThreadInboxFrom(projection, activity, thread.threadRef)
          : this.withReminderCleanup(this.acceptThreadInboxFrom(projection, activity, thread.threadRef,
            activity.acceptedClaimRefs !== undefined ? activity.acceptedClaimRefs : expectedCompletedClaimRefs), projection, thread.threadRef)
      if (!isDeepStrictEqual(operation.data.inbox, expectedInbox)) throw new Error('invalid Task inbox projection')
      this.validateInboxDelta(operation.data.inbox, projection, refs, [], [], [activity])
      return
    }
  }

  private validateReminderOperation(
    operation: Extract<AgentTeamOperation, { kind:
      'team/reminder-raised'
      | 'team/member-reminder-created'
      | 'team/member-reminder-raised'
      | 'team/member-reminder-consumed'
      | 'team/member-reminder-cancelled'
    }>,
    projection: Projection,
    refs: Set<string>,
    assertHuman: () => void,
    actorMemberId: () => AgentTeamMemberId,
    assertMember: () => AgentTeamAgentMember,
    humanMemberId: AgentTeamMemberId,
  ): void {
    if (operation.kind === 'team/reminder-raised') {
      if (operation.actor.kind !== 'host') throw new Error('invalid Task reminder authority')
      const { taskRef, kind, recipient, baselineSequence, inbox } = operation.data
      const task = projection.tasks.get(taskRef)
      const thread = task === undefined ? undefined : projection.threads.get(task.threadRef)
      const project = task === undefined ? undefined : projection.projects.get(task.projectRef)
      const marker = inbox.reminderMarkers?.added[0]
      const key = reminderEpisodeKey(taskRef, kind, recipient, baselineSequence)
      if (task === undefined || thread === undefined || project === undefined || project.workspaceId !== operation.data.workspaceId
        || (kind === 'review-backlog' ? task.status !== 'in_review' : task.status !== 'in_progress')
        || projection.reminderEpisodes.has(key) || baselineSequence >= operation.sequence
        || !projection.occurredAtBySequence.has(baselineSequence)
        || (kind === 'review-backlog'
          ? projection.taskStatusBaselines.get(taskRef)?.sequence !== baselineSequence
          : baselineSequence !== Math.max(projection.factsByThread.get(task.threadRef)?.at(-1)?.sequence ?? 0,
            ...(projection.claimsByTask.get(taskRef) ?? []).filter(claim => claim.state === 'active')
              .map(claim => projection.claimCreatedSequenceByRef.get(claim.claimRef) ?? 0)))
        || (recipient !== humanMemberId && (projection.members.get(recipient)?.state === undefined || !this.participatesInFrom(projection, recipient, project.workspaceId)))
        || marker === undefined || inbox.reminderMarkers?.added.length !== 1 || inbox.reminderMarkers.removed.length !== 0
        || !isDeepStrictEqual(marker, { memberId: recipient, threadRef: task.threadRef, taskRef, kind, baselineSequence, sequence: operation.sequence })
        || !isDeepStrictEqual(inbox, this.inboxDelta([], [], [], [], [], [], [], [], [marker]))) {
        throw new Error('invalid Task reminder projection')
      }
      this.validateInboxDelta(inbox, projection, refs)
      return
    }
    if (operation.kind === 'team/member-reminder-created') {
      const member = assertMember()
      const { reminder } = operation.data
      if (reminder.memberId !== member.memberId || projection.memberReminders.has(reminder.reminderRef)
        || reminder.state !== 'active' || !reminderScheduleIsSound(reminder.schedule)
        || !reminderRefIsStorable(reminder.reminderRef)
        || !Number.isFinite(Date.parse(reminder.createdAt))
        || characterLength(reminder.note) > MAX_REMINDER_NOTE_CHARACTERS || reminder.note.trim() === ''
        || reminder.reminderRef === '' || this.activeMemberReminderCountFrom(projection, member.memberId) > MAX_ACTIVE_REMINDERS_PER_MEMBER) {
        throw new Error('invalid Member reminder creation')
      }
      return
    }
    if (operation.kind === 'team/member-reminder-raised') {
      if (operation.actor.kind !== 'host') throw new Error('invalid Member reminder authority')
      const { memberId, reminderRef, scheduledAt, inbox } = operation.data
      const reminder = projection.memberReminders.get(reminderRef)
      const previous = projection.memberReminderOccurrences.get(reminderRef)
      const added = inbox.memberReminderMarkers?.added ?? []
      const removed = inbox.memberReminderMarkers?.removed ?? []
      const member = projection.members.get(memberId)
      const stored = projection.memberReminderMarkers.get(memberReminderMarkerKey({ memberId, reminderRef }))
      const at = Date.parse(scheduledAt)
      const previousAt = previous === undefined ? undefined : Date.parse(previous.scheduledAt)
      if (reminder === undefined || reminder.memberId !== memberId || reminder.state !== 'active'
        || member === undefined || (member.state !== 'enabled' && member.state !== 'suspended')
        || !Number.isFinite(at) || !reminderScheduleIsSound(reminder.schedule)
        || (reminder.schedule.kind === 'once' && previous !== undefined)
        || (previousAt !== undefined && at < previousAt)
        || added.length === 0 || removed.length > 1
        || added.some(marker => marker.memberId !== memberId || marker.reminderRef !== reminderRef || marker.sequence !== operation.sequence)
        || (stored === undefined) !== (removed.length === 0)
        || removed.some(marker => marker.memberId !== memberId || marker.reminderRef !== reminderRef
          || !isDeepStrictEqual(projection.memberReminderMarkers.get(memberReminderMarkerKey(marker)), marker))
        || inbox.reminderMarkers !== undefined || inbox.mainMarkers !== undefined) {
        throw new Error('invalid Member reminder occurrence')
      }
      this.validateInboxDelta(inbox, projection, refs)
      return
    }
    if (operation.kind === 'team/member-reminder-consumed') {
      if (operation.actor.kind !== 'host') throw new Error('invalid Member reminder authority')
      const { memberId, reminderRef, inbox } = operation.data
      const occurrence = projection.memberReminderOccurrences.get(reminderRef)
      const removed = inbox.memberReminderMarkers?.removed ?? []
      const marker = projection.memberReminderMarkers.get(`${memberId}|${reminderRef}`)
      if (occurrence === undefined || occurrence.memberId !== memberId || occurrence.consumedSequence !== undefined
        || marker === undefined || removed.length !== 1 || (inbox.memberReminderMarkers?.added.length ?? 0) !== 0
        || !isDeepStrictEqual(removed[0], marker)) {
        throw new Error('invalid Member reminder consumption')
      }
      this.validateInboxDelta(inbox, projection, refs)
      return
    }
    if (operation.kind === 'team/member-reminder-cancelled') {
      const { memberId, reminderRef, reminder, inbox } = operation.data
      const current = projection.memberReminders.get(reminderRef)
      const marker = projection.memberReminderMarkers.get(`${memberId}|${reminderRef}`)
      const removed = inbox.memberReminderMarkers?.removed ?? []
      const added = inbox.memberReminderMarkers?.added ?? []
      // The Member that owns the reminder withdraws it; the Human may withdraw any.
      if (operation.actor.kind === 'member') {
        if (actorMemberId() !== memberId) throw new Error('invalid Member reminder cancellation authority')
      } else assertHuman()
      if (current === undefined || current.state !== 'active' || current.memberId !== memberId
        || reminder.reminderRef !== reminderRef || reminder.memberId !== memberId || reminder.state !== 'cancelled'
        || !isDeepStrictEqual({ ...current, state: 'cancelled' }, reminder)
        || removed.length > 1 || added.length !== 0
        || (marker === undefined) !== (removed.length === 0)
        || (marker !== undefined && removed.length === 1 && !isDeepStrictEqual(removed[0], marker))) {
        throw new Error('invalid Member reminder cancellation')
      }
      this.validateInboxDelta(inbox, projection, refs)
      return
    }
  }

  private validateWorkerOperation(
    operation: Extract<AgentTeamOperation, { kind:
      'team/worker-started'
      | 'team/worker-settled'
      | 'team/worker-steer-admitted'
      | 'team/worker-steer-recorded'
    }>,
    projection: Projection,
    refs: Set<string>,
    assertMember: () => AgentTeamAgentMember,
  ): void {
    if (operation.kind === 'team/worker-started') {
      const actor = assertMember()
      const { execution, activity } = operation.data
      const steer = projection.workerSteerRequests.get(operation.requestId)
      if (steer !== undefined && (steer.aliasOf !== undefined || steer.workerRef !== execution.workerRef
        || steer.continuedFrom !== execution.continuedFrom || steer.instruction !== execution.task
        || steer.initiatedBy !== execution.initiatedBy || steer.workspaceId !== operation.data.workspaceId)) {
        throw new Error('invalid Worker start for an admitted steer')
      }
      const project = projection.projects.get(execution.projectRef)
      if (project === undefined || project.workspaceId !== operation.data.workspaceId || project.state === 'archived'
        || execution.initiatedBy !== actor.memberId || !this.isProjectOwnerFrom(projection, project.projectRef, actor.memberId)
        || execution.startedAt !== operation.occurredAt || projection.workerExecutions.has(execution.workerRef)
        || execution.task.trim() === '' || execution.cwd.trim() === '') throw new Error('invalid Worker start')
      this.assertWorkerBindingFrom(projection, project.projectRef, execution)
      this.assertWorkerContinuationFrom(projection, execution)
      this.addRef(refs, execution.workerRef)
      if (execution.threadRef === undefined) {
        if (activity !== undefined) throw new Error('invalid Worker start activity')
        return
      }
      if (activity === undefined || activity.kind !== 'worker_started' || activity.threadRef !== execution.threadRef
        || activity.projectRef !== execution.projectRef || activity.workerRef !== execution.workerRef
        || activity.engine !== execution.engine || activity.actor !== execution.initiatedBy
        || activity.taskRef !== execution.taskRef || activity.sequence !== operation.sequence) {
        throw new Error('invalid Worker start activity')
      }
      this.addRef(refs, activity.activityRef)
      return
    }
    if (operation.kind === 'team/worker-settled') {
      if (operation.actor.kind !== 'host' || operation.actor.handle !== HOST_ACTOR.handle) throw new Error('invalid Worker settlement authority')
      const { execution: settlement, activity, inbox } = operation.data
      const prior = projection.workerExecutions.get(settlement.workerRef)
      const project = prior === undefined ? undefined : projection.projects.get(prior.projectRef)
      if (prior === undefined || prior.state !== 'running' || project === undefined
        || project.workspaceId !== operation.data.workspaceId || settlement.settledAt !== operation.occurredAt
        || settlement.workerRef !== prior.workerRef) throw new Error('invalid Worker settlement')
      this.assertWorkerSettlementFrom(projection, prior, settlement)
      if (prior.threadRef === undefined) {
        if (activity !== undefined || inbox.activityMarkers.added.length > 0
          || inbox.activityMarkers.removed.length > 0) throw new Error('invalid Worker settlement projection')
      } else {
        const reason = workerRunReasonOf(settlement)
        if (activity === undefined || activity.kind !== 'worker_settled' || activity.threadRef !== prior.threadRef
          || activity.projectRef !== prior.projectRef || activity.workerRef !== prior.workerRef || activity.engine !== prior.engine
          || activity.actor !== prior.initiatedBy || activity.taskRef !== prior.taskRef || activity.sequence !== operation.sequence
          || activity.state !== settlement.state || activity.reason !== reason) throw new Error('invalid Worker settlement activity')
        this.addRef(refs, activity.activityRef)
        const marker = this.canReadProjectFrom(projection, prior.projectRef, prior.initiatedBy)
          ? Object.freeze({ memberId: prior.initiatedBy, threadRef: activity.threadRef, activityRef: activity.activityRef, sequence: operation.sequence })
          : undefined
        const expected = this.inboxDelta([], [], [], [], marker === undefined ? [] : [marker], [])
        if (!isDeepStrictEqual(inbox, expected)) throw new Error('invalid Worker settlement inbox projection')
      }
      this.validateInboxDelta(inbox, projection, refs, [], [], activity === undefined ? [] : [activity])
      return
    }
    if (operation.kind === 'team/worker-steer-admitted') {
      const actor = assertMember()
      const { requestId, workspaceId, workerRef, instruction, initiatedBy, continuedFrom, aliasOf } = operation.data
      if (initiatedBy !== actor.memberId || instruction.trim() === '' || instruction !== instruction.trim()
        || !this.participatesInFrom(projection, initiatedBy, workspaceId)
        || projection.workerSteerRequests.has(requestId) || projection.byRequest.has(requestId)) {
        throw new Error('invalid Worker steer admission')
      }
      const admission: Omit<AgentTeamWorkerSteerAdmissionWrite, 'actor'> = { requestId, workspaceId, workerRef,
        instruction, initiatedBy, ...(continuedFrom === undefined ? {} : { continuedFrom }),
        ...(aliasOf === undefined ? {} : { aliasOf }) }
      this.workerSteerReceivingExecution(admission, projection)
      if (aliasOf === undefined) {
        const prior = this.workerSteerCanonicalAdmissionsFor(admission, projection)
        if (prior.some(candidate => candidate.outcome?.kind !== 'refused')) {
          throw new Error('Worker steer admission repeats an instruction without a refusal')
        }
      } else {
        const alias = this.workerSteerAliasTarget(admission, projection)
        if (alias.outcome?.kind === 'refused') throw new Error('invalid refused Worker steer alias')
      }
      return
    }
    if (operation.kind === 'team/worker-steer-recorded') {
      if (operation.actor.kind !== 'host' || operation.actor.handle !== HOST_ACTOR.handle) {
        throw new Error('invalid Worker steer outcome authority')
      }
      const admission = projection.workerSteerRequests.get(operation.data.admissionRequestId)
      if (admission === undefined || admission.aliasOf !== undefined || admission.outcome !== undefined) {
        throw new Error('invalid Worker steer outcome')
      }
      this.assertWorkerSteerOutcome(admission, operation.data.outcome, projection)
      return
    }
  }

  private validateDirectMessageOperation(
    operation: Extract<AgentTeamOperation, { kind: 'team/dm-sent' }>,
    projection: Projection,
    assertMember: () => AgentTeamAgentMember,
  ): void {
    if (operation.kind === 'team/dm-sent') {
      const sender = assertMember()
      const recipient = projection.members.get(operation.data.recipientMemberId)
      if (recipient === undefined || !this.participatesInFrom(projection, recipient.memberId, operation.data.workspaceId)
        || recipient.state !== 'enabled' || recipient.memberId === AGENT_TEAM_HUMAN_MEMBER_ID
        || operation.data.senderMemberId !== sender.memberId
        || operation.data.recipientMemberId === sender.memberId
        || operation.data.body.trim() === '' || operation.data.body !== operation.data.body.trim()) {
        throw new Error('invalid DM operation')
      }
      return
    }
  }

  /**
   * Validation of one operation's Inbox delta against the projection it was
   * derived from.
   *
   * Direct marker references resolve through the replay-derived Message index:
   * this runs once per inbox-carrying record, so a rescan of the Message list
   * here would make every record cost the whole ledger. The index is written by
   * the same fact appends that build `factsByThread`, so a lookup sees exactly
   * the records replayed before this one and can never reach a Message that
   * arrives later — which is why the operation's own entity, not yet in the
   * projection, needs the `additional*` fallbacks. The commit path resolved the
   * projection first and then its own record, and that precedence is kept.
   */
  private validateInboxDelta(
    delta: AgentTeamInboxDelta,
    projection: Projection,
    _refs: Set<string>,
    additionalThreadRefs: readonly AgentTeamThreadRef[] = [],
    additionalMessages: readonly AgentTeamMessage[] = [],
    additionalActivities: readonly AgentTeamActivity[] = [],
    additionalMainMessages: readonly AgentTeamMainMessage[] = [],
    additionalMainActivities: readonly AgentTeamMainActivity[] = [],
    additionalMainEvents: readonly AgentTeamSubscriptionEventPublished[] = [],
  ): void {
    const attentionKeys = new Set<string>()
    for (const attention of delta.attention.set) {
      if ((!projection.threads.has(attention.threadRef) && !additionalThreadRefs.includes(attention.threadRef)) || attention.startSequence < 1
        || attention.readThroughSequence < attention.startSequence - 1) {
        throw new Error('invalid Attention delta')
      }
      const key = this.attentionKey(attention.memberId, attention.threadRef)
      if (attentionKeys.has(key)) throw new Error('repeated Attention delta')
      attentionKeys.add(key)
    }
    for (const key of delta.attention.removed) {
      if (attentionKeys.has(this.attentionKey(key.memberId, key.threadRef))) throw new Error('conflicting Attention delta')
    }
    const mainAttentionKeys = new Set<string>()
    for (const attention of delta.mainAttention?.set ?? []) {
      const key = mainAttentionKey(attention.memberId, attention.projectRef)
      if (mainAttentionKeys.has(key)) throw new Error('repeated Main stream Attention delta')
      mainAttentionKeys.add(key)
      // A Main stream Attention period starts at a sequence the stream has not
      // reached yet, so `startSequence` can exceed the current head by one.
      if (attention.startSequence < 1 || attention.readThroughSequence < attention.startSequence - 1) {
        throw new Error('invalid Main stream Attention delta')
      }
    }
    for (const key of delta.mainAttention?.removed ?? []) {
      if (mainAttentionKeys.has(mainAttentionKey(key.memberId, key.projectRef))) throw new Error('conflicting Main stream Attention delta')
    }
    const markerKeys = new Set<string>()
    for (const marker of delta.directMarkers.added) {
      const key = this.directMarkerKey(marker)
      if (markerKeys.has(key) || projection.directMarkers.has(key)) throw new Error('invalid direct marker addition')
      markerKeys.add(key)
      const message = projection.messagesByRef.get(marker.messageRef) ?? additionalMessages.find(candidate => candidate.messageRef === marker.messageRef)
      if (message === undefined || message.threadRef !== marker.threadRef || message.sequence !== marker.sequence
        || !this.validMentionTarget(projection, message.projectRef, marker.memberId)) throw new Error('invalid direct marker addition')
    }
    for (const marker of delta.directMarkers.removed) {
      const key = this.directMarkerKey(marker)
      if (markerKeys.has(key) || !projection.directMarkers.has(key)) throw new Error('invalid direct marker removal')
      markerKeys.add(key)
      const current = projection.directMarkers.get(key)!
      const message = projection.messagesByRef.get(marker.messageRef) ?? additionalMessages.find(candidate => candidate.messageRef === marker.messageRef)
      if (!isDeepStrictEqual(current, marker) || message === undefined || message.threadRef !== marker.threadRef
        || message.sequence !== marker.sequence || !this.validMentionTarget(projection, message.projectRef, marker.memberId)) {
        throw new Error('invalid direct marker removal')
      }
    }
    const activityMarkerKeys = new Set<string>()
    for (const marker of delta.activityMarkers.added) {
      const key = this.activityMarkerKey(marker)
      // Every activity marker is minted for the activity the same record
      // carries (promotion, close, reopen, acceptance), and a removal never
      // looks an activity up, so this record's own list is the whole
      // resolution space: scanning recorded activities would add nothing.
      const activity = additionalActivities.find(candidate => candidate.activityRef === marker.activityRef)
      if (activityMarkerKeys.has(key) || projection.activityMarkers.has(key) || activity === undefined
        || activity.threadRef !== marker.threadRef || activity.sequence !== marker.sequence) throw new Error('invalid activity marker addition')
      activityMarkerKeys.add(key)
    }
    for (const marker of delta.activityMarkers.removed) {
      const key = this.activityMarkerKey(marker)
      if (activityMarkerKeys.has(key) || !isDeepStrictEqual(projection.activityMarkers.get(key), marker)) {
        throw new Error('invalid activity marker removal')
      }
      activityMarkerKeys.add(key)
    }
    const reminderKeys = new Set<string>()
    for (const marker of delta.reminderMarkers?.added ?? []) {
      const key = reminderMarkerKey(marker)
      if (reminderKeys.has(key) || projection.reminderMarkers.has(key)) throw new Error('invalid Task reminder marker addition')
      reminderKeys.add(key)
    }
    for (const marker of delta.reminderMarkers?.removed ?? []) {
      const key = reminderMarkerKey(marker)
      if (reminderKeys.has(key) || !isDeepStrictEqual(projection.reminderMarkers.get(key), marker)) throw new Error('invalid Task reminder marker removal')
      reminderKeys.add(key)
    }
    const removedMemberReminderKeys = new Set<string>()
    for (const marker of delta.memberReminderMarkers?.removed ?? []) {
      const key = memberReminderMarkerKey(marker)
      if (!isDeepStrictEqual(projection.memberReminderMarkers.get(key), marker)) throw new Error('invalid Member reminder marker removal')
      removedMemberReminderKeys.add(key)
    }
    const memberReminderKeys = new Set<string>()
    for (const marker of delta.memberReminderMarkers?.added ?? []) {
      const key = memberReminderMarkerKey(marker)
      // One marker per reminder: an addition either opens the key or replaces the
      // marker this same record removes, and never stacks a second one.
      if (memberReminderKeys.has(key) || (projection.memberReminderMarkers.has(key) && !removedMemberReminderKeys.has(key))) {
        throw new Error('invalid Member reminder marker addition')
      }
      memberReminderKeys.add(key)
    }
    const mainKeys = new Set<string>()
    for (const marker of delta.mainMarkers?.added ?? []) {
      const key = mainMarkerKey(marker)
      // A Main stream marker always points at the Message, Activity, or published event its own record carries.
      const target = 'messageRef' in marker
        ? additionalMainMessages.find(candidate => candidate.messageRef === marker.messageRef)
        : 'activityRef' in marker
          ? additionalMainActivities.find(candidate => candidate.activityRef === marker.activityRef)
          : additionalMainEvents.find(candidate => candidate.eventRef === marker.eventRef)
      if (mainKeys.has(key) || projection.mainMarkers.has(key) || target === undefined || target.projectRef !== marker.projectRef
        || target.sequence !== marker.sequence || !this.validMentionTarget(projection, marker.projectRef, marker.memberId)) throw new Error('invalid Main stream marker addition')
      mainKeys.add(key)
    }
    for (const marker of delta.mainMarkers?.removed ?? []) {
      const key = mainMarkerKey(marker)
      if (mainKeys.has(key) || !isDeepStrictEqual(projection.mainMarkers.get(key), marker)) throw new Error('invalid Main stream marker removal')
      mainKeys.add(key)
    }
  }

  /**
   * Replay validation of one departure's release snapshot against the
   * projection it was derived from. `memberId` scopes everything to a single
   * departing Member; `undefined` validates every owner, which is what
   * archiving a whole Project releases. The two scopes differ in exactly four
   * ways, all of them visible here rather than spread over two copies:
   *
   * 1. released Claims are owner-filtered for a Member, unfiltered for a Project;
   * 2. Activities group per (owner, Thread) with owners sorted, which for a
   *    single departing Member collapses to one Activity per Thread — the shape
   *    the commit path writes;
   * 3. the inbox cleanup covers the departing Member's Attention and markers, or
   *    every Member's on the archived Project's Threads;
   * 4. the failure message names which of the two paths lost its cleanup.
   */
  private validateReleaseCleanup(
    data: AgentTeamProjectMemberRemovedOperation['data'] | AgentTeamMemberRemovedOperation['data']
      | AgentTeamMemberArchivedOperation['data'] | AgentTeamProjectArchivedOperation['data']
      | AgentTeamMemberWorkspaceLeftOperation['data'],
    projection: Projection,
    memberId: AgentTeamMemberId | undefined,
    threadRefs: ReadonlySet<AgentTeamThreadRef>,
    sequence: number,
    refs: Set<string>,
    projectRefs: ReadonlySet<AgentTeamProjectRef> | undefined,
  ): void {
    const releasedClaims = [...projection.claims.values()]
      .filter(claim => (memberId === undefined || claim.owner === memberId) && claim.state === 'active' && threadRefs.has(claim.threadRef))
      .map(claim => Object.freeze({ ...claim, state: 'released' as const }))
    if (data.claims.length !== releasedClaims.length || data.claims.some((claim, index) => {
      const expected = releasedClaims[index]
      return expected === undefined || !this.sameClaim(expected, claim)
    })) throw new Error('invalid released Claim projection')

    // One Activity per (owner, Thread), owners sorted like the commit path.
    const byOwner = new Map<AgentTeamMemberId, Map<AgentTeamThreadRef, AgentTeamClaim[]>>()
    for (const claim of releasedClaims) {
      const byThread = byOwner.get(claim.owner) ?? new Map<AgentTeamThreadRef, AgentTeamClaim[]>()
      byOwner.set(claim.owner, byThread)
      byThread.set(claim.threadRef, [...(byThread.get(claim.threadRef) ?? []), claim])
    }
    const expectedActivities = [...byOwner.keys()].sort().flatMap(owner =>
      [...byOwner.get(owner)!.entries()].map(([threadRef, claims]) => ({
        kind: 'claims_released' as const, taskRef: claims[0]!.taskRef, threadRef, actor: owner, sequence,
        claimRefs: claims.map(claim => claim.claimRef).sort(),
      })))
    if (data.activities.length !== expectedActivities.length || data.activities.some((activity, index) => {
      const expected = expectedActivities[index]
      return expected === undefined || activity.kind !== expected.kind || activity.taskRef !== expected.taskRef
        || activity.threadRef !== expected.threadRef || activity.actor !== expected.actor || activity.sequence !== expected.sequence
        || !this.sameList(activity.claimRefs, expected.claimRefs)
    })) throw new Error('invalid released Claim activities')
    for (const claim of data.claims) {
      const prior = projection.claims.get(claim.claimRef)
      if (prior === undefined) throw new Error('invalid released Claim reference')
    }
    for (const activity of data.activities) this.addRef(refs, activity.activityRef)

    const projectedClaims = new Map(projection.claims)
    for (const claim of releasedClaims) projectedClaims.set(claim.claimRef, claim)
    const expectedTasks = [...new Set(releasedClaims.map(claim => claim.taskRef))].map(taskRef => {
      const task = projection.tasks.get(taskRef)!
      return Object.freeze({ ...task, status: this.deriveResolvedTaskStatus(task, projectedClaims.values()) })
    })
    const expectedThreads = expectedActivities.map(activity => {
      const thread = projection.threads.get(activity.threadRef)!
      return Object.freeze({ ...thread, revision: sequence })
    })
    if (projection.rulesVersion < 2 && (!isDeepStrictEqual(data.tasks, expectedTasks) || !isDeepStrictEqual(data.threads, expectedThreads))) {
      throw new Error('invalid released Claim Task or Thread projection')
    }

    const expectedAttention = [...projection.attention.values()]
      .filter(attention => (memberId === undefined || attention.memberId === memberId) && threadRefs.has(attention.threadRef))
      .map(attention => ({ memberId: attention.memberId, threadRef: attention.threadRef }))
    const expectedMarkers = [...projection.directMarkers.values()]
      .filter(marker => (memberId === undefined || marker.memberId === memberId) && threadRefs.has(marker.threadRef))
    const expectedActivityMarkers = [...projection.activityMarkers.values()]
      .filter(marker => (memberId === undefined || marker.memberId === memberId) && threadRefs.has(marker.threadRef))
    const expectedReminderMarkers = [...projection.reminderMarkers.values()]
      .filter(marker => (memberId === undefined || marker.memberId === memberId) && threadRefs.has(marker.threadRef))
    if (projection.rulesVersion < 2) {
      const expectedInbox = this.inboxDelta([], expectedAttention, [], expectedMarkers, [], expectedActivityMarkers, [], this.mainMarkersToClear(projection, memberId, projectRefs), [], [])
      if (!isDeepStrictEqual(data.inbox, expectedInbox)) throw new Error('invalid Member inbox cleanup')
      this.validateInboxDelta(data.inbox, projection, refs)
      return
    }
    const returned = this.accountabilityReturnsForCleanup(projection, memberId, sequence, projectRefs)
    const { tasks: mergedTasks, threads: mergedThreads } = this.mergeResponsibilityReturn(expectedTasks, expectedThreads, returned, projection.rulesVersion)
    if (!isDeepStrictEqual(data.tasks, mergedTasks) || !isDeepStrictEqual(data.threads, mergedThreads)) throw new Error('invalid released Claim Task or Thread projection')
    this.validateAccountabilityReturns(data, returned, projection, refs)
    const expectedInbox = this.inboxDelta([], expectedAttention, [], expectedMarkers,
      returned.markers, expectedActivityMarkers, [], this.mainMarkersToClear(projection, memberId, projectRefs), [], expectedReminderMarkers)
    if (!this.sameInboxDelta(data.inbox, expectedInbox, data.transfers)) {
      throw new Error(memberId === undefined ? 'invalid Project archival inbox cleanup' : 'invalid Member inbox cleanup')
    }
    this.validateInboxDelta(data.inbox, projection, refs, [], [], [...data.activities, ...data.transfers])
  }

  /**
   * Inbox deltas minted by a departure carry the freshly generated activity
   * refs of its transfer Activities, so replay compares business fields and
   * matches each such marker's ref against the transfer recorded beside it.
   */
  private sameInboxDelta(actual: AgentTeamInboxDelta, expected: AgentTeamInboxDelta, transfers: readonly AgentTeamActivity[]): boolean {
    const byKey = new Map(transfers.map(activity => [`${activity.threadRef}:${activity.sequence}`, activity]))
    const normalize = (delta: AgentTeamInboxDelta): AgentTeamInboxDelta => ({
      ...delta,
      activityMarkers: {
        ...delta.activityMarkers,
        added: delta.activityMarkers.added.map(marker => byKey.has(`${marker.threadRef}:${marker.sequence}`)
          ? { ...marker, activityRef: `transfer:${marker.threadRef}:${marker.sequence}` as AgentTeamActivityRef } : marker),
      },
    })
    if (!isDeepStrictEqual(normalize(actual), normalize(expected))) return false
    for (const marker of actual.activityMarkers.added) {
      const transfer = byKey.get(`${marker.threadRef}:${marker.sequence}`)
      if (transfer !== undefined && marker.activityRef !== transfer.activityRef) return false
    }
    return true
  }

  private accountabilityReturnsForCleanup(projection: Projection, memberId: AgentTeamMemberId | undefined, sequence: number,
    projectRefs: ReadonlySet<AgentTeamProjectRef> | undefined) {
    const members = memberId !== undefined ? [memberId] : this.accountableMembersInScopeFrom(projection, projectRefs)
    const returns = members.map(accountable => this.accountabilityReturnsFrom(projection, accountable, sequence, projectRefs))
    return { transfers: returns.flatMap(item => item.transfers), tasks: returns.flatMap(item => item.tasks),
      threads: returns.flatMap(item => item.threads), markers: returns.flatMap(item => item.markers) }
  }

  /**
   * Every Member that owes a Task inside a scope nothing will be left to hand it to: a Project being archived, or a
   * Member leaving. Version 2 ranged over owner grants, which cannot see a Task handed to a plain member; version 3
   * ranges over the Tasks themselves.
   */
  private accountableMembersInScopeFrom(projection: Projection,
    projectRefs: ReadonlySet<AgentTeamProjectRef> | undefined): readonly AgentTeamMemberId[] {
    if (projection.rulesVersion < 3) return [...new Set([...projection.owners.values()].flatMap(owners => [...owners.keys()]))].sort()
    const members = new Set<AgentTeamMemberId>()
    for (const task of projection.tasks.values()) {
      if (task.resolution !== 'open' || task.accountable === AGENT_TEAM_HUMAN_MEMBER_ID) continue
      if (projectRefs !== undefined && !projectRefs.has(task.projectRef)) continue
      members.add(task.accountable)
    }
    return [...members].sort()
  }

  private validateAccountabilityReturns(
    data: { readonly transfers: readonly AgentTeamTaskActivity[] },
    expected: { readonly transfers: readonly AgentTeamTaskActivity[] },
    projection: Projection,
    refs: Set<string>,
  ): void {
    if (data.transfers.length !== expected.transfers.length || data.transfers.some((activity, index) => {
      const other = expected.transfers[index]
      return other === undefined || activity.kind !== other.kind || activity.taskRef !== other.taskRef || activity.threadRef !== other.threadRef
        || activity.actor !== other.actor || activity.sequence !== other.sequence || activity.from !== other.from || activity.to !== other.to
    })) throw new Error('invalid accountable return to Human')
    for (const activity of data.transfers) {
      const task = projection.tasks.get(activity.taskRef)
      if (activity.kind !== 'transfer' || activity.from !== task?.accountable || activity.to !== AGENT_TEAM_HUMAN_MEMBER_ID
        || activity.actor !== AGENT_TEAM_HUMAN_MEMBER_ID || activity.threadRef !== task?.threadRef) throw new Error('invalid accountable transfer Activity')
      this.addRef(refs, activity.activityRef)
    }
  }

  /**
   * Replay validation of one subscription record. Every judgement re-derives
   * what the commit path derived: the Project state, the owner standing, the
   * definition rules, the revision arithmetic, the deduplication waterline, and
   * the frozen recipient markers of a publication.
   */
  private validateSubscriptionOperation(operation: Extract<AgentTeamOperation, { kind: `team/subscription-${string}` }>,
    projection: Projection, refs: Set<string>): void {
    const at = `agent-team operation ${operation.sequence} (${operation.kind})`
    const data = operation.data
    // A lifecycle record names its Project through the subscription it carries; every other one carries it directly.
    const projectRef = 'projectRef' in data ? data.projectRef : data.subscription.projectRef
    const project = projection.projects.get(projectRef)
    if (project === undefined || project.workspaceId !== data.workspaceId) throw new Error(`${at} names a Project outside its Workspace`)
    if (project.state !== 'active') throw new Error(`${at} changes an archived Project's subscriptions`)
    const human = projection.ordered[0]
    if (human === undefined || human.kind !== 'team/initialized') throw new Error('agent-team ledger has no Human Member')
    let actor: AgentTeamMemberId | undefined
    const ownerActor = (): AgentTeamMemberId => {
      if (actor !== undefined) return actor
      if (operation.actor.kind === 'human') {
        if (operation.actor.memberId !== human.data.humanMemberId) throw new Error(`${at} has invalid Human authority`)
        actor = operation.actor.memberId
        return actor
      }
      if (operation.actor.kind !== 'member') throw new Error(`${at} needs a Human or Agent Member actor`)
      const member = projection.members.get(operation.actor.memberId)
      if (member === undefined || member.state !== 'enabled' || member.handle !== operation.actor.handle) {
        throw new Error(`${at} has invalid Member authority`)
      }
      if (projection.owners.get(projectRef)?.has(member.memberId) !== true) {
        throw new Error(`${at} was written by a Member who does not own the Project`)
      }
      actor = member.memberId
      return actor
    }
    if (operation.kind === 'team/subscription-created' || operation.kind === 'team/subscription-updated'
      || operation.kind === 'team/subscription-paused' || operation.kind === 'team/subscription-resumed'
      || operation.kind === 'team/subscription-deleted' || operation.kind === 'team/subscription-webhook-reset') {
      const { subscription, activity } = operation.data
      const prior = projection.subscriptions.get(subscription.subscriptionRef)
      const definition = subscriptionDefinitionProblem(subscription)
      if (definition !== undefined) throw new Error(`${at}: ${definition}`)
      if (subscription.projectRef !== projectRef) throw new Error(`${at} stores a subscription of another Project`)
      // Events are addressed from version 5 on. The stored set must be canonical
      // (sorted, unique) and name only Members of this Project at this commit;
      // an older segment never carried the field, and inventing one there would
      // reroute events the record itself sent to the owners.
      const addressed = (subscription as { readonly notify?: readonly AgentTeamMemberId[] | undefined }).notify
      if (addressed !== undefined) {
        if (!isDeepStrictEqual([...addressed].sort(), addressed) || new Set(addressed).size !== addressed.length) {
          throw new Error(`${at} stores subscription recipients in no canonical order`)
        }
        for (const memberId of addressed) {
          if (!this.notifyRecipientLiveFrom(projection, projectRef, memberId)) {
            throw new Error(`${at} addresses an event to a Member outside the Project`)
          }
        }
      }
      // The address exists exactly as long as the trigger asks for one; a record
      // that disagrees would make the entry resolve a token nothing can post to.
      if ((subscription.webhook !== undefined) !== (subscription.triggers.webhook === true)) {
        throw new Error(`${at} arms a webhook address its triggers do not ask for`)
      }
      // The Host pauses a subscription itself once runs keep failing. That is
      // the one lifecycle line with no Member behind it, so it records no actor.
      const hostPause = operation.kind === 'team/subscription-paused' && operation.actor.kind === 'host'
      if (hostPause && (operation.actor.handle !== HOST_ACTOR.handle || subscription.pausedReason !== 'failures')) {
        throw new Error(`${at} has no authority to pause this subscription`)
      }
      const actorId = hostPause ? undefined : ownerActor()
      const kind = operation.kind === 'team/subscription-created' ? 'subscription-created'
        : operation.kind === 'team/subscription-updated' ? 'subscription-updated'
          : operation.kind === 'team/subscription-paused' ? 'subscription-paused'
            : operation.kind === 'team/subscription-resumed' ? 'subscription-resumed'
              : operation.kind === 'team/subscription-deleted' ? 'subscription-deleted' : 'subscription-webhook-reset'
      let expectedReason: 'manual' | 'failures' | undefined
      if (operation.kind === 'team/subscription-created') {
        if (prior !== undefined) throw new Error(`${at} recreates an existing subscription`)
        this.addRef(refs, subscription.subscriptionRef)
        if (subscription.revision !== 1 || subscription.state !== 'active' || subscription.pausedReason !== undefined
          || subscription.createdBy !== actorId || subscription.createdAt !== operation.occurredAt) {
          throw new Error(`${at} stores an invalid initial subscription state`)
        }
        const ids = subscriptionIdsProblem(operation.data.baselineIds)
        if (ids !== undefined) throw new Error(`${at}: ${ids}`)
        if (subscription.webhook !== undefined
          && (subscription.webhook.generation !== 1 || subscription.webhook.armedAt !== operation.occurredAt)) {
          throw new Error(`${at} arms an initial webhook address outside its first generation`)
        }
      } else {
        if (prior === undefined) throw new Error(`${at} changes a subscription that does not exist`)
        const sameFacts = prior.projectRef === subscription.projectRef && prior.createdBy === subscription.createdBy
          && prior.createdAt === subscription.createdAt
        if (operation.kind === 'team/subscription-updated') {
          if (!sameFacts || prior.revision !== operation.data.previousRevision || subscription.revision !== prior.revision + 1
            || subscription.state !== prior.state || subscription.pausedReason !== prior.pausedReason) {
            throw new Error(`${at} does not move exactly the revision of its prior state`)
          }
          if (prior.webhook === undefined) {
            if (subscription.webhook !== undefined
              && (subscription.webhook.generation !== 1 || subscription.webhook.armedAt !== operation.occurredAt)) {
              throw new Error(`${at} arms an initial webhook address outside its first generation`)
            }
          } else if (!isDeepStrictEqual(subscription.webhook, prior.webhook)) {
            // Only a reset moves an address; an edit keeps the one it has or drops
            // it with the trigger, so an accepted delivery never loses its target.
            throw new Error(`${at} moves a webhook address outside a reset`)
          }
        } else if (operation.kind === 'team/subscription-webhook-reset') {
          const priorArm = prior.webhook
          const arm = subscription.webhook
          if (!sameFacts || prior.revision !== subscription.revision || subscription.state !== prior.state
            || subscription.pausedReason !== prior.pausedReason) {
            throw new Error(`${at} does not reset the address of its prior state`)
          }
          if (priorArm === undefined || arm === undefined || arm.generation !== priorArm.generation + 1
            || operation.data.previousGeneration !== priorArm.generation || arm.armedAt !== operation.occurredAt) {
            throw new Error(`${at} does not arm exactly the next webhook address generation`)
          }
          if (arm.tokenHash === priorArm.tokenHash) throw new Error(`${at} keeps the token it resets`)
          if (subscription.name !== prior.name || !isDeepStrictEqual(subscription.triggers, prior.triggers)
            || !isDeepStrictEqual(subscription.script, prior.script)
            || !isDeepStrictEqual(subscription.credentials, prior.credentials)) {
            throw new Error(`${at} changes more than the webhook address`)
          }
        } else if (operation.kind === 'team/subscription-paused') {
          if (!sameFacts || prior.revision !== subscription.revision || prior.state !== 'active'
            || subscription.state !== 'paused'
            || (subscription.pausedReason !== 'manual' && subscription.pausedReason !== 'failures')) {
            throw new Error(`${at} does not pause an active subscription`)
          }
          expectedReason = subscription.pausedReason
        } else if (operation.kind === 'team/subscription-resumed') {
          if (!sameFacts || prior.revision !== subscription.revision || prior.state !== 'paused'
            || subscription.state !== 'active' || subscription.pausedReason !== undefined) {
            throw new Error(`${at} does not resume a paused subscription`)
          }
        } else if (operation.kind === 'team/subscription-deleted') {
          if (!sameFacts || prior.revision !== subscription.revision || subscription.state !== 'deleted'
            || subscription.pausedReason !== undefined) {
            throw new Error(`${at} does not delete the subscription it names`)
          }
        }
      }
      if (activity.projectRef !== subscription.projectRef || activity.subscriptionRef !== subscription.subscriptionRef
        || activity.subscriptionName !== subscription.name || activity.kind !== kind
        || activity.revision !== subscription.revision || activity.actor !== actorId
        || activity.sequence !== operation.sequence || activity.occurredAt !== operation.occurredAt
        || activity.reason !== expectedReason) {
        throw new Error(`${at} has an invalid subscription activity`)
      }
      if (operation.kind === 'team/subscription-paused' && operation.data.inbox !== undefined) {
        // The recipients are the Project's owners as they stood at this commit,
        // the Human included: the Host freezes them here, never at read time.
        const owners = [human.data.humanMemberId, ...(projection.owners.get(projectRef)?.keys() ?? [])].sort()
        const notified = operation.data.inbox.mainMarkers?.added ?? []
        if (!isDeepStrictEqual(notified.map(marker => marker.memberId).sort(), owners)
          || notified.some(marker => marker.projectRef !== projectRef || marker.sequence !== operation.sequence
            || !('activityRef' in marker) || marker.activityRef !== activity.activityRef)) {
          throw new Error(`${at} does not notify exactly the Project owners`)
        }
      }
      this.addRef(refs, activity.activityRef)
      return
    }
    if (operation.kind === 'team/subscription-baseline') {
      ownerActor()
      const target = projection.subscriptions.get(operation.data.subscriptionRef)
      if (target === undefined || target.projectRef !== projectRef) throw new Error(`${at} names a subscription of another Project`)
      if (target.state === 'deleted') throw new Error(`${at} appends to a deleted subscription`)
      const problem = subscriptionIdsProblem(operation.data.ids)
      if (problem !== undefined) throw new Error(`${at}: ${problem}`)
      const known = new Set(projection.subscriptionBaselines.get(target.subscriptionRef) ?? [])
      for (const entry of projection.subscriptionEvents.get(target.subscriptionRef) ?? []) known.add(entry.event.id)
      const repeated = operation.data.ids.find(id => known.has(id))
      if (repeated !== undefined) throw new Error(`${at} appends id '${repeated}', which the subscription already knows`)
      return
    }
    const subscription = projection.subscriptions.get(operation.data.subscriptionRef)
    if (subscription === undefined || subscription.projectRef !== projectRef) throw new Error(`${at} names a subscription of another Project`)
    if (subscription.state === 'deleted') throw new Error(`${at} runs after the subscription was deleted`)
    const accepted = projection.subscriptionEvents.get(subscription.subscriptionRef) ?? []
    if (operation.kind === 'team/subscription-events-accepted') {
      if (operation.data.subscriptionRevision < 1 || operation.data.subscriptionRevision > subscription.revision) {
        throw new Error(`${at} names a revision this subscription never had`)
      }
      if (!isScriptHash(operation.data.scriptHash)) throw new Error(`${at} names a malformed script hash`)
      const ranRevision = projection.subscriptionScriptHistory.get(subscription.subscriptionRef)?.get(operation.data.subscriptionRevision)
      if (ranRevision !== operation.data.scriptHash) {
        throw new Error(`${at} pairs revision ${operation.data.subscriptionRevision} with a script that revision never carried`)
      }
      const pending = accepted.filter(entry => entry.publishedSequence === undefined).length
      if (pending + operation.data.events.length > SUBSCRIPTION_PENDING_MAX) throw new Error(`${at} crosses the unpublished ceiling`)
      const known = new Set(projection.subscriptionBaselines.get(subscription.subscriptionRef) ?? [])
      for (const entry of accepted) known.add(entry.event.id)
      const problem = subscriptionRunEventsProblem(operation.data.events, known)
      if (problem !== undefined) throw new Error(`${at}: ${problem}`)
      return
    }
    if (operation.kind !== 'team/subscription-event-published') throw new Error(`${at} is not a subscription record`)
    if (operation.data.subscriptionName !== subscription.name) throw new Error(`${at} names the subscription differently than it stood`)
    const source = accepted.find(entry => entry.acceptedSequence === operation.data.acceptedSequence && entry.event.id === operation.data.eventId)
    if (source === undefined) throw new Error(`${at} publishes an event it never accepted`)
    if (source.publishedSequence !== undefined) throw new Error(`${at} publishes an event twice`)
    const eventRef = `event:${operation.sequence}` as AgentTeamSubscriptionEventRef
    const published: AgentTeamSubscriptionEventPublished = Object.freeze({ eventRef,
      projectRef: subscription.projectRef, subscriptionRef: subscription.subscriptionRef, subscriptionName: subscription.name,
      event: source.event, acceptedSequence: source.acceptedSequence, sequence: operation.sequence, occurredAt: operation.occurredAt })
    const recipients = projection.rulesVersion >= 5
      ? subscription.notify.filter(memberId => this.notifyRecipientLiveFrom(projection, projectRef, memberId))
      : [human.data.humanMemberId, ...([...projection.owners.get(projectRef)?.keys() ?? []].sort())]
    const expected = this.inboxDelta([], [], [], [], [], [], recipients.map(memberId => Object.freeze({ memberId,
      projectRef: subscription.projectRef, eventRef, sequence: operation.sequence })))
    if (!isDeepStrictEqual(operation.data.inbox, expected)) {
      // Version 9 shipped both enabled-only and read-gate writers without a rules bump.
      const legacyRecipients = recipients.filter(memberId => memberId === AGENT_TEAM_HUMAN_MEMBER_ID
        || projection.members.get(memberId)?.state === 'enabled')
      const legacyExpected = this.inboxDelta([], [], [], [], [], [], legacyRecipients.map(memberId => Object.freeze({ memberId,
        projectRef: subscription.projectRef, eventRef, sequence: operation.sequence })))
      if (projection.rulesVersion !== 9 || !isDeepStrictEqual(operation.data.inbox, legacyExpected)) {
        throw new Error(`${at} does not mark exactly the event recipients of this subscription`)
      }
    }
    this.validateInboxDelta(operation.data.inbox, projection, refs, [], [], [], [], [], [published])
    this.addRef(refs, eventRef)
  }

  private validateMessageInbox(operation: AgentTeamMessageSentOperation | AgentTeamThreadRepliedOperation, projection: Projection): void {
    const { message, mentions } = operation.data
    const mentionedAgents = mentions.filter(memberId => projection.members.has(memberId))
    const v2 = projection.rulesVersion >= 2
    // Top-level mentions are open to every actor; only a Member reply may not
    // pull an unfollowed Member into an existing Thread. Version 2 has no such invitation rule.
    if (!v2 && operation.actor.kind === 'member' && operation.kind === 'team/thread-replied'
      && mentionedAgents.some(memberId => !this.everParticipatedFrom(projection, message.threadRef, memberId))) {
      throw new Error('invalid Agent mention projection')
    }
    if (v2 && message.replyToMessageRef !== undefined) {
      const parent = projection.messagesByRef.get(message.replyToMessageRef)
      if (parent === undefined || parent.threadRef !== message.threadRef
        || (parent.sender !== message.sender && !mentions.includes(parent.sender))) throw new Error('invalid Message reply target')
    }
    const started = v2 ? []
      : operation.kind === 'team/message-sent'
        ? [this.startAttention(message.sender, message.threadRef, message.sequence, 'mention'),
          ...mentionedAgents.map(memberId => this.startAttention(memberId, message.threadRef, message.sequence, 'mention'))]
        : mentionedAgents.filter(memberId => !this.isFollowingFrom(projection, message.threadRef, memberId))
          .map(memberId => this.startAttention(memberId, message.threadRef, message.sequence, 'mention'))
    const markers = mentions.map(memberId => Object.freeze({ memberId, threadRef: message.threadRef,
      messageRef: message.messageRef, sequence: message.sequence }))
    const expected = this.inboxDelta(started, [], markers)
    if (!isDeepStrictEqual(operation.data.inbox, expected)) throw new Error('invalid Message inbox projection')
  }

  private validateMentions(
    mentions: readonly AgentTeamMemberId[],
    message: Pick<AgentTeamMessage, 'sender' | 'projectRef'>,
    projection: Projection,
  ): void {
    if (mentions.includes(message.sender) || !this.sameList(mentions, [...new Set(mentions)].sort())) throw new Error('invalid Message mentions')
    for (const memberId of mentions) if (!this.validMentionTarget(projection, message.projectRef, memberId)) throw new Error('invalid Message mention target')
  }

  private validMentionTarget(projection: Projection, projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId): boolean {
    if (memberId === AGENT_TEAM_HUMAN_MEMBER_ID) return true
    const member = projection.members.get(memberId)
    const projectWorkspaceId = projection.projects.get(projectRef)?.workspaceId
    return member !== undefined && member.state !== 'inactive' && member.state !== 'archived'
      && projectWorkspaceId !== undefined && this.participatesInFrom(projection, memberId, projectWorkspaceId)
  }

  /**
   * Apply one committed operation to the live projection, then advance the
   * version shared-projection consumers compare against — but only when the
   * operation invalidated a scope somebody could refetch. Private read progress
   * and audit-only records (`changeScopesOf` derives no scope for them) leave it
   * where it was, so one Member's Thread read cannot make a parked Client
   * believe that something it watches changed.
   */
  private applyAndAdvanceProjectionVersion(operation: AgentTeamOperation): void {
    const repaired = this.applyTo(this.state, operation)
    // Linked views only extend non-empty scopes. Replay needs the version, not the subscriber list.
    const scopes = this.directChangeScopes(operation)
    if (repaired || scopes === undefined || scopes.length !== 0) this.projectionVersion = operation.sequence
  }

  private applyTo(target: Projection, operation: AgentTeamOperation): boolean {
    target.ordered.push(operation)
    target.occurredAtBySequence.set(operation.sequence, operation.occurredAt)
    target.byRequest.set(operation.requestId, operation)
    target.byOperation.set(operation.operationId, operation)
    if (operation.kind === 'team/initialized') return false
    if (isAuditOnlyOperation(operation)) return false
    switch (operation.kind) {
      case 'team/project-created':
      case 'team/project-owner-added':
      case 'team/project-owner-responsibility-updated':
      case 'team/project-owner-removed':
      case 'team/project-updated':
      case 'team/project-member-added':
      case 'team/project-member-removed':
      case 'team/project-archived':
        this.applyProjectOperation(target, operation)
        return false
      case 'team/member-added':
      case 'team/member-suspended':
      case 'team/member-resumed':
      case 'team/member-session-renewed':
      case 'team/member-session-recycled':
      case 'team/member-session-rolled-over':
      case 'team/member-updated':
      case 'team/member-extra-tool-grants-staged':
      case 'team/member-workspace-joined':
      case 'team/member-workspace-left':
      case 'team/member-removed':
      case 'team/member-archived':
        this.applyMemberOperation(target, operation)
        return false
      case 'team/rules-version-adopted':
        return this.applyRulesVersionOperation(target, operation)
      case 'team/thread-promoted':
      case 'team/message-sent':
      case 'team/thread-replied':
      case 'team/thread-started':
      case 'team/thread-attention-changed':
      case 'team/thread-read':
        this.applyThreadOperation(target, operation)
        return false
      case 'team/main-message-posted':
      case 'team/main-stream-read':
      case 'team/main-attention-changed':
        this.applyMainOperation(target, operation)
        return false
      case 'team/claim-created':
      case 'team/claim-done':
      case 'team/claim-released':
        this.applyClaimOperation(target, operation)
        return false
      case 'team/task-changed':
      case 'team/task-accountable-changed':
        this.applyTaskOperation(target, operation)
        return false
      case 'team/reminder-raised':
      case 'team/member-reminder-created':
      case 'team/member-reminder-cancelled':
      case 'team/member-reminder-raised':
      case 'team/member-reminder-consumed':
        this.applyReminderOperation(target, operation)
        return false
      case 'team/subscription-created':
      case 'team/subscription-updated':
      case 'team/subscription-paused':
      case 'team/subscription-resumed':
      case 'team/subscription-deleted':
      case 'team/subscription-webhook-reset':
      case 'team/subscription-baseline':
      case 'team/subscription-events-accepted':
      case 'team/subscription-event-published':
        this.applySubscriptionOperation(target, operation)
        return false
      case 'team/worker-started':
      case 'team/worker-steer-admitted':
      case 'team/worker-steer-recorded':
      case 'team/worker-settled':
        this.applyWorkerOperation(target, operation)
        return false
      default:
        assertUnhandledKind(operation)
    }
  }

  private applyProjectOperation(
    target: Projection,
    operation: Extract<AgentTeamOperation, { kind:
      'team/project-created'
      | 'team/project-owner-added'
      | 'team/project-owner-responsibility-updated'
      | 'team/project-owner-removed'
      | 'team/project-updated'
      | 'team/project-member-added'
      | 'team/project-member-removed'
      | 'team/project-archived'
    }>,
  ): void {
    if (operation.kind === 'team/project-created') {
      target.projects.set(operation.data.project.projectRef, operation.data.project)
      target.memberships.set(operation.data.project.projectRef, new Set(operation.data.memberIds))
      return
    }
    if (operation.kind === 'team/project-owner-added') {
      const owners = target.owners.get(operation.data.projectRef) ?? new Map<AgentTeamMemberId, ProjectOwnerRecord>()
      owners.set(operation.data.memberId, Object.freeze({ since: operation.sequence,
        ...(operation.data.responsibility === undefined ? {} : { responsibility: operation.data.responsibility }) }))
      target.owners.set(operation.data.projectRef, owners)
      this.recordNamed(target, operation.data.projectRef, [operation.data.memberId])
      this.appendMainActivity(target, operation.data.activity)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
    if (operation.kind === 'team/project-owner-responsibility-updated') {
      // Only the text the grant answers for changes: the sequence that made the
      // Member an owner, its Main stream attention and its history stay as they
      // were, which is why this is not a withdrawal followed by a new grant.
      const owners = target.owners.get(operation.data.projectRef)
      const current = owners?.get(operation.data.memberId)
      if (owners !== undefined && current !== undefined) {
        owners.set(operation.data.memberId, Object.freeze({ since: current.since,
          ...(operation.data.responsibility === '' ? {} : { responsibility: operation.data.responsibility }) }))
      }
      this.recordNamed(target, operation.data.projectRef, [operation.data.memberId])
      this.appendMainActivity(target, operation.data.activity)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
    if (operation.kind === 'team/project-owner-removed') {
      target.owners.get(operation.data.projectRef)?.delete(operation.data.memberId)
      // A removed owner was named in this Project's Main stream, so it stays a member.
      this.recordNamed(target, operation.data.projectRef, [operation.data.memberId])
      this.appendMainActivity(target, operation.data.activity)
      this.applyReleaseSnapshot(target, operation, { ...operation.data, claims: [], activities: [] }, operation.occurredAt)
      return
    }
    if (operation.kind === 'team/project-updated') {
      target.projects.set(operation.data.project.projectRef, operation.data.project)
      return
    }
    if (operation.kind === 'team/project-member-added') {
      this.addMembership(target, operation.data.projectRef, operation.data.memberId)
      return
    }
    if (operation.kind === 'team/project-member-removed') {
      target.memberships.get(operation.data.projectRef)?.delete(operation.data.memberId)
      this.applyReleaseSnapshot(target, operation, operation.data, operation.occurredAt)
      return
    }
    if (operation.kind === 'team/project-archived') {
      // Archival keeps Memberships: hidden state, not departure — a future
      // restore returns every Member to the Project. Visibility filters by
      // project state instead.
      target.projects.set(operation.data.project.projectRef, operation.data.project)
      this.applyReleaseSnapshot(target, operation, operation.data, operation.occurredAt)
      return
    }
  }

  private applyMemberOperation(
    target: Projection,
    operation: Extract<AgentTeamOperation, { kind:
      'team/member-added'
      | 'team/member-suspended'
      | 'team/member-resumed'
      | 'team/member-session-renewed'
      | 'team/member-session-recycled'
      | 'team/member-session-rolled-over'
      | 'team/member-updated'
      | 'team/member-extra-tool-grants-staged'
      | 'team/member-workspace-joined'
      | 'team/member-workspace-left'
      | 'team/member-removed'
      | 'team/member-archived'
    }>,
  ): void {
    if (operation.kind === 'team/member-added') {
      target.members.set(operation.data.member.memberId, operation.data.member)
      // Creation seeds the first Workspace participation; member.workspaceId
      // stays the default Workspace the Session roots in, immutable after add.
      target.participations.set(operation.data.member.memberId, new Set([operation.data.member.workspaceId]))
      for (const projectRef of operation.data.projectRefs) this.addMembership(target, projectRef, operation.data.member.memberId)
      return
    }
    if (operation.kind === 'team/member-suspended' || operation.kind === 'team/member-resumed') {
      target.members.set(operation.data.member.memberId, operation.data.member)
      return
    }
    if (operation.kind === 'team/member-session-renewed') {
      target.members.set(operation.data.member.memberId, operation.data.member)
      target.sessionTransitions.set(operation.data.member.memberId, { previousSessionId: operation.data.previousSessionId })
      return
    }
    if (operation.kind === 'team/member-session-recycled') {
      target.members.set(operation.data.member.memberId, operation.data.member)
      target.sessionTransitions.set(operation.data.member.memberId, {
        previousSessionId: operation.data.previousSessionId,
        ...(operation.data.inputFromSeq === undefined ? {} : { inputFromSeq: operation.data.inputFromSeq }),
      })
      return
    }
    if (operation.kind === 'team/member-session-rolled-over') {
      target.members.set(operation.data.member.memberId, operation.data.member)
      target.sessionTransitions.set(operation.data.member.memberId, { previousSessionId: operation.data.previousSessionId })
      return
    }
    if (operation.kind === 'team/member-updated') {
      target.members.set(operation.data.member.memberId, operation.data.member)
      return
    }
    if (operation.kind === 'team/member-extra-tool-grants-staged') {
      const { profileName, configId, grantId, memberIds } = operation.data
      for (const memberId of memberIds) {
        const prior = target.members.get(memberId)
        if (prior === undefined) continue
        target.members.set(memberId, addStagedGrantToMember(prior, profileName, configId, grantId))
      }
      return
    }
    if (operation.kind === 'team/member-workspace-joined') {
      const workspaces = target.participations.get(operation.data.memberId) ?? new Set<WorkspaceId>()
      workspaces.add(operation.data.workspaceId)
      target.participations.set(operation.data.memberId, workspaces)
      return
    }
    if (operation.kind === 'team/member-workspace-left') {
      target.participations.get(operation.data.memberId)?.delete(operation.data.workspaceId)
      // Departure ends Project memberships inside the left Workspace — unlike
      // archival, which keeps them hidden for a possible restore.
      for (const project of target.projects.values()) {
        if (project.workspaceId !== operation.data.workspaceId) continue
        target.memberships.get(project.projectRef)?.delete(operation.data.memberId)
        target.owners.get(project.projectRef)?.delete(operation.data.memberId)
      }
      this.applyReleaseSnapshot(target, operation, operation.data, operation.occurredAt)
      return
    }
    if (operation.kind === 'team/member-removed') {
      target.members.set(operation.data.member.memberId, operation.data.member)
      for (const membership of target.memberships.values()) membership.delete(operation.data.member.memberId)
      for (const owners of target.owners.values()) owners.delete(operation.data.member.memberId)
      this.dropMainAttention(target, operation.data.member.memberId)
      this.applyReleaseSnapshot(target, operation, operation.data, operation.occurredAt)
      return
    }
    if (operation.kind === 'team/member-archived') {
      // Archival keeps Memberships: hidden state, not departure — a future
      // restore returns the Member to its Projects. Visibility filters by
      // member state instead. Ownership is a responsibility, not membership: it ends here.
      target.members.set(operation.data.member.memberId, operation.data.member)
      for (const owners of target.owners.values()) owners.delete(operation.data.member.memberId)
      this.dropMainAttention(target, operation.data.member.memberId)
      this.applyReleaseSnapshot(target, operation, operation.data, operation.occurredAt)
      return
    }
  }

  private applyRulesVersionOperation(
    target: Projection,
    operation: Extract<AgentTeamOperation, { kind: 'team/rules-version-adopted' }>,
  ): boolean {
    const previous = target.rulesVersion
    target.rulesVersion = operation.data.version
    if (previous >= 12 || target.rulesVersion < 12) return false
    // A later transfer may have carried the stale status forward. Replay those records exactly,
    // then reconcile once at the boundary, using the adoption as the new reminder baseline.
    let repaired = false
    for (const task of target.tasks.values()) {
      if (task.status !== 'in_progress' || task.resolution !== 'open') continue
      const status = this.deriveTaskStatus(task.taskRef, target.claimsByTask.get(task.taskRef) ?? [])
      if (status !== task.status) {
        this.recordTaskSnapshot(target, task.taskRef, Object.freeze({ ...task, status }), operation.sequence)
        repaired = true
      }
    }
    return repaired
  }

  private applyThreadOperation(
    target: Projection,
    operation: Extract<AgentTeamOperation, { kind:
      'team/thread-promoted'
      | 'team/message-sent'
      | 'team/thread-replied'
      | 'team/thread-started'
      | 'team/thread-attention-changed'
      | 'team/thread-read'
    }>,
  ): void {
    if (operation.kind === 'team/thread-promoted') {
      this.appendActivityFact(target, operation.data.activity, operation.occurredAt)
      this.recordTaskSnapshot(target, operation.data.task.taskRef, operation.data.task, operation.sequence)
      target.threads.set(operation.data.thread.threadRef, operation.data.thread)
      this.recordTaskNumber(target, operation.data.task)
      this.recordAttentionObservations(target, operation, operation.data.inbox)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
    if (operation.kind === 'team/message-sent' || operation.kind === 'team/thread-replied') {
      const { message, mentions } = operation.data
      this.recordMentions(target, message.messageRef, message.projectRef, mentions)
      this.appendMessageFact(target, message, mentions, message.occurredAt ?? operation.occurredAt)
      if (operation.data.task !== undefined) this.recordTaskSnapshot(target, operation.data.task.taskRef, operation.data.task, operation.sequence)
      target.threads.set(operation.data.thread.threadRef, operation.data.thread)
      if (message.topLevel) {
        target.projectRefByThread.set(message.threadRef, message.projectRef)
        // The anchor is the Thread's first topLevel Message; a later topLevel
        // Message must not displace it.
        if (!target.anchorByThread.has(message.threadRef)) target.anchorByThread.set(message.threadRef, message)
      }
      // Only message-sent mints a Task ordinal; thread-replied may echo the
      // Task without renumbering it.
      if (operation.kind === 'team/message-sent' && operation.data.task !== undefined) this.recordTaskNumber(target, operation.data.task)
      if (operation.kind === 'team/message-sent') this.appendMainSource(target, message.projectRef, { kind: 'thread', sequence: message.sequence, threadRef: message.threadRef, unreadable: false })
      this.recordAttentionObservations(target, operation, operation.data.inbox)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
    if (operation.kind === 'team/thread-started') {
      const { anchor, mentions, task, thread } = operation.data
      this.recordMentions(target, anchor.messageRef, anchor.projectRef, mentions)
      this.appendMessageFact(target, anchor, mentions, anchor.occurredAt ?? operation.occurredAt)
      if (operation.data.activity !== undefined) this.appendActivityFact(target, operation.data.activity, operation.occurredAt)
      if (task !== undefined) {
        this.recordTaskSnapshot(target, task.taskRef, task, operation.sequence)
        this.recordTaskNumber(target, task)
        for (const ref of [...task.sourceThreadRefs, ...(task.sourceMainRefs ?? [])]) {
          const links = target.tasksBySource.get(ref) ?? []
          links.push(task.taskRef)
          target.tasksBySource.set(ref, links)
        }
      }
      target.threads.set(thread.threadRef, thread)
      target.projectRefByThread.set(anchor.threadRef, anchor.projectRef)
      target.anchorByThread.set(anchor.threadRef, anchor)
      this.appendMainSource(target, anchor.projectRef, { kind: 'thread', sequence: anchor.sequence, threadRef: anchor.threadRef,
        unreadable: operation.data.kind === 'discussion', hidden: task !== undefined && task.sourceThreadRefs.length > 0 })
      this.recordAttentionObservations(target, operation, operation.data.inbox)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
    if (operation.kind === 'team/thread-attention-changed' || operation.kind === 'team/thread-read') {
      this.recordAttentionObservations(target, operation, operation.data.inbox)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
  }

  private applyMainOperation(
    target: Projection,
    operation: Extract<AgentTeamOperation, { kind: 'team/main-message-posted' | 'team/main-stream-read' | 'team/main-attention-changed' }>,
  ): void {
    if (operation.kind === 'team/main-message-posted') {
      const { message, mentions } = operation.data
      this.recordMentions(target, message.messageRef, message.projectRef, mentions)
      this.appendMainSource(target, message.projectRef, { kind: 'message', sequence: message.sequence, message })
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
    if (operation.kind === 'team/main-stream-read') {
      // The reader's own Main stream Attention row is the watermark: the delta
      // carries it, so replay re-derives the same standing without an owner test.
      // The Human's attention is derived, so its read watermark is the one piece
      // the projection stores.
      if (operation.data.memberId === AGENT_TEAM_HUMAN_MEMBER_ID) {
        const floor = this.humanMainAttentionFrom(target, operation.data.projectRef)?.readThroughSequence ?? 0
        target.humanMainWatermarks.set(operation.data.projectRef, Math.max(floor, operation.data.readThroughSequence))
      }
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
    if (operation.kind === 'team/main-attention-changed') {
      // A Main stream Attention row is private state, not an observation log:
      // only the delta moves, so replay re-derives the same standing.
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
  }

  private applyClaimOperation(
    target: Projection,
    operation: Extract<AgentTeamOperation, { kind: 'team/claim-created' | 'team/claim-done' | 'team/claim-released' }>,
  ): void {
    if (operation.kind === 'team/claim-created' || operation.kind === 'team/claim-done' || operation.kind === 'team/claim-released') {
      if (operation.kind === 'team/claim-created') target.claimCreatedSequenceByRef.set(operation.data.claim.claimRef, operation.sequence)
      this.upsertClaimKeepingPosition(target, operation.data.claim)
      this.appendActivityFact(target, operation.data.activity, operation.occurredAt)
      this.recordTaskSnapshot(target, operation.data.task.taskRef, operation.data.task, operation.sequence)
      target.threads.set(operation.data.thread.threadRef, operation.data.thread)
      this.recordAttentionObservations(target, operation, operation.data.inbox)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
  }

  private applyTaskOperation(
    target: Projection,
    operation: Extract<AgentTeamOperation, { kind: 'team/task-changed' | 'team/task-accountable-changed' }>,
  ): void {
    if (operation.kind === 'team/task-changed' || operation.kind === 'team/task-accountable-changed') {
      if (operation.kind === 'team/task-changed') for (const claim of operation.data.claims) this.upsertClaimKeepingPosition(target, claim)
      this.appendActivityFact(target, operation.data.activity, operation.occurredAt)
      this.recordTaskSnapshot(target, operation.data.task.taskRef, operation.data.task, operation.sequence)
      target.threads.set(operation.data.thread.threadRef, operation.data.thread)
      this.recordAttentionObservations(target, operation, operation.data.inbox)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
  }

  private applyReminderOperation(
    target: Projection,
    operation: Extract<AgentTeamOperation, { kind:
      'team/reminder-raised'
      | 'team/member-reminder-created'
      | 'team/member-reminder-cancelled'
      | 'team/member-reminder-raised'
      | 'team/member-reminder-consumed'
    }>,
  ): void {
    if (operation.kind === 'team/reminder-raised') {
      const key = reminderEpisodeKey(operation.data.taskRef, operation.data.kind, operation.data.recipient, operation.data.baselineSequence)
      target.reminderEpisodes.set(key, operation)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
    if (operation.kind === 'team/member-reminder-created') {
      target.memberReminders.set(operation.data.reminder.reminderRef, operation.data.reminder)
      return
    }
    if (operation.kind === 'team/member-reminder-cancelled') {
      target.memberReminders.set(operation.data.reminder.reminderRef, operation.data.reminder)
      target.memberReminderOccurrences.delete(operation.data.reminderRef)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
    if (operation.kind === 'team/member-reminder-raised') {
      const { memberId, reminderRef, scheduledAt } = operation.data
      const reminder = target.memberReminders.get(reminderRef)
      // A fresh occurrence starts unconsumed, whatever the occurrence it replaced did.
      target.memberReminderOccurrences.set(reminderRef, { reminderRef, memberId, scheduledAt, raisedSequence: operation.sequence })
      if (reminder !== undefined && reminder.schedule.kind === 'once') {
        target.memberReminders.set(reminderRef, { ...reminder, state: 'done' })
      }
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
    if (operation.kind === 'team/member-reminder-consumed') {
      const previous = target.memberReminderOccurrences.get(operation.data.reminderRef)
      if (previous !== undefined) {
        target.memberReminderOccurrences.set(operation.data.reminderRef, { ...previous, consumedSequence: operation.sequence })
      }
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
  }

  private applySubscriptionOperation(
    target: Projection,
    operation: Extract<AgentTeamOperation, { kind:
      'team/subscription-created'
      | 'team/subscription-updated'
      | 'team/subscription-paused'
      | 'team/subscription-resumed'
      | 'team/subscription-deleted'
      | 'team/subscription-webhook-reset'
      | 'team/subscription-baseline'
      | 'team/subscription-events-accepted'
      | 'team/subscription-event-published'
    }>,
  ): void {
    if (operation.kind === 'team/subscription-created' || operation.kind === 'team/subscription-updated'
      || operation.kind === 'team/subscription-paused' || operation.kind === 'team/subscription-resumed'
      || operation.kind === 'team/subscription-deleted' || operation.kind === 'team/subscription-webhook-reset') {
      const { activity } = operation.data
      const subscription = this.subscriptionWithNotify(operation.data.subscription)
      // The creation order is the list order; an update must not move its row.
      if (!target.subscriptions.has(subscription.subscriptionRef)) {
        const refs = target.subscriptionsByProject.get(subscription.projectRef) ?? []
        refs.push(subscription.subscriptionRef)
        target.subscriptionsByProject.set(subscription.projectRef, refs)
      }
      target.subscriptions.set(subscription.subscriptionRef, subscription)
      if (operation.kind === 'team/subscription-resumed') {
        target.subscriptionResumeSequences.set(subscription.subscriptionRef, operation.sequence)
      }
      const history = target.subscriptionScriptHistory.get(subscription.subscriptionRef) ?? new Map<number, string>()
      history.set(subscription.revision, subscription.script.sha256)
      target.subscriptionScriptHistory.set(subscription.subscriptionRef, history)
      // Creation is the one entry point of the waterline besides an explicit re-baseline.
      if (operation.kind === 'team/subscription-created' && operation.data.baselineIds.length > 0) {
        target.subscriptionBaselines.set(subscription.subscriptionRef, new Set(operation.data.baselineIds))
      }
      this.appendMainActivity(target, activity)
      if (operation.kind === 'team/subscription-paused' && operation.data.inbox !== undefined) {
        this.applyInboxDelta(target, operation.data.inbox)
      }
      return
    }
    if (operation.kind === 'team/subscription-baseline') {
      const baseline = target.subscriptionBaselines.get(operation.data.subscriptionRef) ?? new Set<string>()
      for (const id of operation.data.ids) baseline.add(id)
      target.subscriptionBaselines.set(operation.data.subscriptionRef, baseline)
      return
    }
    if (operation.kind === 'team/subscription-events-accepted') {
      const accepted = target.subscriptionEvents.get(operation.data.subscriptionRef) ?? []
      for (const event of operation.data.events) {
        const entry: AgentTeamSubscriptionEventAccepted = Object.freeze({ acceptedSequence: operation.sequence, event,
          subscriptionRevision: operation.data.subscriptionRevision, scriptHash: operation.data.scriptHash, acceptedAt: operation.occurredAt })
        accepted.push(entry)
        target.acceptedEventsBySequence.set(`${operation.sequence}|${event.id}`, { subscriptionRef: operation.data.subscriptionRef, event: entry })
      }
      target.subscriptionEvents.set(operation.data.subscriptionRef, accepted)
      return
    }
    if (operation.kind === 'team/subscription-event-published') {
      const accepted = target.subscriptionEvents.get(operation.data.subscriptionRef) ?? []
      const position = accepted.findIndex(entry => entry.acceptedSequence === operation.data.acceptedSequence && entry.event.id === operation.data.eventId)
      if (position !== -1) accepted[position] = Object.freeze({ ...accepted[position]!, publishedSequence: operation.sequence })
      const event = accepted[position]?.event
      if (event === undefined) throw new Error('agent-team replay published an event it never accepted')
      const published: AgentTeamSubscriptionEventPublished = Object.freeze({
        eventRef: `event:${operation.sequence}` as AgentTeamSubscriptionEventRef,
        projectRef: operation.data.projectRef, subscriptionRef: operation.data.subscriptionRef,
        subscriptionName: operation.data.subscriptionName, event,
        acceptedSequence: operation.data.acceptedSequence, sequence: operation.sequence, occurredAt: operation.occurredAt })
      this.appendMainSource(target, operation.data.projectRef, { kind: 'subscription-event', sequence: operation.sequence, published })
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
  }

  private applyWorkerOperation(
    target: Projection,
    operation: Extract<AgentTeamOperation, { kind:
      'team/worker-started'
      | 'team/worker-steer-admitted'
      | 'team/worker-steer-recorded'
      | 'team/worker-settled'
    }>,
  ): void {
    if (operation.kind === 'team/worker-started') {
      target.workerExecutions.set(operation.data.execution.workerRef,
        Object.freeze({ ...operation.data.execution, state: 'running' }))
      if (operation.data.activity !== undefined) this.appendActivityFact(target, operation.data.activity, operation.occurredAt)
      return
    }
    if (operation.kind === 'team/worker-steer-admitted') {
      target.workerSteerRequests.set(operation.data.requestId, this.workerSteerAdmissionOf(operation))
      return
    }
    if (operation.kind === 'team/worker-steer-recorded') {
      const admission = target.workerSteerRequests.get(operation.data.admissionRequestId)
      if (admission === undefined) throw new Error('agent-team replay recorded an outcome for a steer it never admitted')
      target.workerSteerRequests.set(admission.requestId, Object.freeze({ ...admission, outcome: operation.data.outcome }))
      return
    }
    if (operation.kind === 'team/worker-settled') {
      const prior = target.workerExecutions.get(operation.data.execution.workerRef)
      if (prior === undefined) throw new Error('agent-team replay settled a Worker run it never recorded')
      const { state, settledAt, nativeSessionId, nativeTurnId, nativeTurnIds, nativeInputIds,
        nativeStorage, stage, output, diagnostic } = operation.data.execution
      target.workerExecutions.set(prior.workerRef, Object.freeze({ ...prior, state, settledAt,
        ...(nativeSessionId === undefined ? {} : { nativeSessionId }),
        ...(nativeTurnId === undefined ? {} : { nativeTurnId }),
        ...(nativeTurnIds === undefined ? {} : { nativeTurnIds: Object.freeze([...nativeTurnIds]) }),
        ...(nativeInputIds === undefined ? {} : { nativeInputIds: Object.freeze([...nativeInputIds]) }),
        ...(nativeStorage === undefined ? {} : { nativeStorage }),
        ...(stage === undefined ? {} : { stage }),
        ...(output === undefined ? {} : { output }),
        ...(diagnostic === undefined ? {} : { diagnostic }) }))
      if (operation.data.activity !== undefined) this.appendActivityFact(target, operation.data.activity, operation.occurredAt)
      this.applyInboxDelta(target, operation.data.inbox)
      return
    }
  }

  /**
   * Replay the departure snapshot a releasing operation carries. The listed
   * order is replay semantics: an Activity references a Claim, and the inbox
   * delta reads the Tasks and Threads. Each caller still applies its own
   * identifying writes (member, membership, project) around this call.
   */
  private applyReleaseSnapshot(
    target: Projection,
    operation: AgentTeamOperation,
    data: AgentTeamReleaseSnapshot,
    occurredAt: string,
  ): void {
    this.applyReleasedClaims(target, data.claims)
    this.applyReleasedActivities(target, [...data.activities, ...data.transfers], occurredAt)
    this.applyReleasedTargets(target, data.tasks, data.threads, operation.sequence)
    this.applyReleasedInbox(target, operation, data.inbox)
  }

  private applyReleasedClaims(target: Projection, claims: readonly AgentTeamClaim[]): void {
    for (const claim of claims) this.upsertClaimKeepingPosition(target, claim)
  }

  private applyReleasedActivities(target: Projection, activities: readonly AgentTeamActivity[], occurredAt: string): void {
    for (const activity of activities) this.appendActivityFact(target, activity, occurredAt)
  }

  private applyReleasedTargets(target: Projection, tasks: readonly AgentTeamTask[], threads: readonly AgentTeamThread[], sequence: number): void {
    for (const task of tasks) this.recordTaskSnapshot(target, task.taskRef, task, sequence)
    for (const thread of threads) target.threads.set(thread.threadRef, thread)
  }

  private applyReleasedInbox(target: Projection, operation: AgentTeamOperation, inbox: AgentTeamInboxDelta): void {
    this.recordAttentionObservations(target, operation, inbox)
    this.applyInboxDelta(target, inbox)
  }

  /** Facts arrive in ledger sequence order, so global and per-thread lists stay sorted by append only. */
  private appendMessageFact(
    target: Pick<Projection, 'orderedFacts' | 'factsByThread' | 'messageCountByThread' | 'messagesByRef' | 'threadsByWriter'>,
    message: AgentTeamMessage,
    mentions: readonly AgentTeamMemberId[],
    occurredAt: string,
  ): void {
    const fact: AgentTeamThreadFact = Object.freeze({ kind: 'message', sequence: message.sequence, message, mentions, occurredAt })
    target.orderedFacts.push(fact)
    const facts = target.factsByThread.get(message.threadRef) ?? []
    facts.push(fact)
    target.factsByThread.set(message.threadRef, facts)
    target.messageCountByThread.set(message.threadRef, (target.messageCountByThread.get(message.threadRef) ?? 0) + 1)
    // The ref index is written in this same step, so it is exactly the set of
    // replayed Messages: a validator lookup can never reach a later record.
    target.messagesByRef.set(message.messageRef, message)
    // Participation is indexed per writer as the fact lands, so the Human
    // recent slice asks who wrote where without scanning the whole ledger.
    const written = target.threadsByWriter.get(message.sender) ?? new Set<AgentTeamThreadRef>()
    written.add(message.threadRef)
    target.threadsByWriter.set(message.sender, written)
  }

  private appendActivityFact(target: Pick<Projection, 'orderedFacts' | 'factsByThread'>, activity: AgentTeamActivity, occurredAt: string): void {
    const fact: AgentTeamThreadFact = Object.freeze({ kind: 'activity', sequence: activity.sequence, activity, occurredAt })
    target.orderedFacts.push(fact)
    const facts = target.factsByThread.get(activity.threadRef) ?? []
    facts.push(fact)
    target.factsByThread.set(activity.threadRef, facts)
  }

  /** Display ordinals are a per-Project creation counter; the workspace filter happens at read time. */
  private recordTaskNumber(target: Projection, task: AgentTeamTask): void {
    const ordinal = (target.taskCountByProject.get(task.projectRef) ?? 0) + 1
    target.taskCountByProject.set(task.projectRef, ordinal)
    target.taskNumberByTask.set(task.taskRef, ordinal)
  }

  /** One shared bucket for a Task's Claims, created on first write. */
  private claimBucketFor(target: Projection, taskRef: AgentTeamTaskRef): AgentTeamClaim[] {
    const bucket = target.claimsByTask.get(taskRef)
    if (bucket !== undefined) return bucket
    const created: AgentTeamClaim[] = []
    target.claimsByTask.set(taskRef, created)
    return created
  }

  /**
   * Write one Claim into the projection and its Task bucket, keeping the
   * position a Claim already holds: read projections paginate by bucket order,
   * so an update must not move its Claim to the end.
   */
  private upsertClaimKeepingPosition(target: Projection, claim: AgentTeamClaim): void {
    target.claims.set(claim.claimRef, claim)
    const bucket = this.claimBucketFor(target, claim.taskRef)
    const known = bucket.findIndex(entry => entry.claimRef === claim.claimRef)
    if (known === -1) bucket.push(claim); else bucket[known] = claim
  }

  /**
   * Replay-order Attention observations, appended from committed Inbox deltas
   * only (the hypothetical read projection applies its delta directly).
   *
   * Removals are evaluated before sets, exactly like the scan's loop order. A
   * removal records only when Attention existed, and a set records unless it is
   * the Thread-creating Message (initial Attention) or merely advances the same
   * follow's watermark.
   */
  private recordAttentionObservations(target: Projection, operation: AgentTeamOperation, delta: AgentTeamInboxDelta): void {
    if (delta.attention.removed.length === 0 && delta.attention.set.length === 0) return
    const retired = this.recordUnfollowObservations(target, operation, delta.attention.removed)
    this.recordFollowObservations(target, operation, delta.attention.set, retired)
  }

  /** Append one `unfollow` per removal that had Attention to end; returns the keys that ended. */
  private recordUnfollowObservations(
    target: Projection,
    operation: AgentTeamOperation,
    removed: AgentTeamInboxDelta['attention']['removed'],
  ): ReadonlySet<string> {
    const retired = new Set<string>()
    for (const key of removed) {
      retired.add(this.attentionKey(key.memberId, key.threadRef))
      if (!target.attention.has(this.attentionKey(key.memberId, key.threadRef))) continue
      this.appendObservation(target, key.threadRef, { sequence: operation.sequence, memberId: key.memberId, action: 'unfollow' })
    }
    return retired
  }

  /** Append one `follow` for each set that starts a new Attention rather than restating an existing one. */
  private recordFollowObservations(
    target: Projection,
    operation: AgentTeamOperation,
    set: AgentTeamInboxDelta['attention']['set'],
    retired: ReadonlySet<string>,
  ): void {
    for (const next of set) {
      const prior = retired.has(this.attentionKey(next.memberId, next.threadRef)) ? undefined : target.attention.get(this.attentionKey(next.memberId, next.threadRef))
      if (operation.kind === 'team/message-sent' || operation.kind === 'team/thread-started' || (prior !== undefined && prior.startSequence === next.startSequence)) continue
      this.appendObservation(target, next.threadRef, { sequence: operation.sequence, memberId: next.memberId, action: 'follow' })
    }
  }

  private appendObservation(target: Projection, threadRef: AgentTeamThreadRef, observation: AgentTeamAttentionObservation): void {
    const observations = target.observationsByThread.get(threadRef) ?? []
    observations.push(Object.freeze(observation))
    target.observationsByThread.set(threadRef, observations)
  }

  private applyInboxDelta(target: Projection, delta: AgentTeamInboxDelta): void {
    for (const key of delta.attention.removed) {
      target.attention.delete(this.attentionKey(key.memberId, key.threadRef))
      const followers = target.attentionByThread.get(key.threadRef)
      if (followers !== undefined) {
        followers.delete(key.memberId)
        if (followers.size === 0) target.attentionByThread.delete(key.threadRef)
      }
      const threads = target.attentionThreadsByMember.get(key.memberId)
      if (threads !== undefined) {
        threads.delete(key.threadRef)
        if (threads.size === 0) target.attentionThreadsByMember.delete(key.memberId)
      }
    }
    for (const attention of delta.attention.set) {
      target.attention.set(this.attentionKey(attention.memberId, attention.threadRef), attention)
      const followers = target.attentionByThread.get(attention.threadRef) ?? new Set<AgentTeamMemberId>()
      followers.add(attention.memberId)
      target.attentionByThread.set(attention.threadRef, followers)
      const threads = target.attentionThreadsByMember.get(attention.memberId) ?? new Set<AgentTeamThreadRef>()
      threads.add(attention.threadRef)
      target.attentionThreadsByMember.set(attention.memberId, threads)
    }
    for (const marker of delta.directMarkers.removed) {
      target.directMarkers.delete(this.directMarkerKey(marker))
      this.removeBucketedMarker(target.directMarkersByMember, marker.memberId, marker.threadRef, this.directMarkerKey(marker), candidate => this.directMarkerKey(candidate))
    }
    for (const marker of delta.directMarkers.added) {
      target.directMarkers.set(this.directMarkerKey(marker), marker)
      this.insertBucketedMarker(target.directMarkersByMember, marker.memberId, marker.threadRef, marker)
    }
    for (const marker of delta.activityMarkers.removed) {
      target.activityMarkers.delete(this.activityMarkerKey(marker))
      this.removeBucketedMarker(target.activityMarkersByMember, marker.memberId, marker.threadRef, this.activityMarkerKey(marker), candidate => this.activityMarkerKey(candidate))
    }
    for (const marker of delta.activityMarkers.added) {
      target.activityMarkers.set(this.activityMarkerKey(marker), marker)
      this.insertBucketedMarker(target.activityMarkersByMember, marker.memberId, marker.threadRef, marker)
    }
    for (const marker of delta.reminderMarkers?.removed ?? []) {
      target.reminderMarkers.delete(reminderMarkerKey(marker))
      this.removeBucketedMarker(target.reminderMarkersByMember, marker.memberId, marker.threadRef, reminderMarkerKey(marker), reminderMarkerKey)
    }
    for (const marker of delta.reminderMarkers?.added ?? []) {
      target.reminderMarkers.set(reminderMarkerKey(marker), marker)
      this.insertBucketedMarker(target.reminderMarkersByMember, marker.memberId, marker.threadRef, marker)
    }
    for (const marker of delta.memberReminderMarkers?.removed ?? []) {
      target.memberReminderMarkers.delete(memberReminderMarkerKey(marker))
      this.removeBucketedMarker(target.memberReminderMarkersByMember, marker.memberId, marker.reminderRef, memberReminderMarkerKey(marker), memberReminderMarkerKey)
    }
    for (const marker of delta.memberReminderMarkers?.added ?? []) {
      target.memberReminderMarkers.set(memberReminderMarkerKey(marker), marker)
      this.insertBucketedMarker(target.memberReminderMarkersByMember, marker.memberId, marker.reminderRef, marker)
    }
    for (const marker of delta.mainMarkers?.removed ?? []) {
      target.mainMarkers.delete(mainMarkerKey(marker))
      this.removeBucketedMarker(target.mainMarkersByMember, marker.memberId, marker.projectRef, mainMarkerKey(marker), candidate => mainMarkerKey(candidate))
    }
    for (const marker of delta.mainMarkers?.added ?? []) {
      target.mainMarkers.set(mainMarkerKey(marker), marker)
      this.insertBucketedMarker(target.mainMarkersByMember, marker.memberId, marker.projectRef, marker)
    }
    for (const key of delta.mainAttention?.removed ?? []) {
      target.mainAttention.delete(mainAttentionKey(key.memberId, key.projectRef))
    }
    for (const attention of delta.mainAttention?.set ?? []) {
      target.mainAttention.set(mainAttentionKey(attention.memberId, attention.projectRef), attention)
    }
  }

  /** Structured mentions per Message, and the Project-wide set that feeds rules-version-2 membership. */
  private recordMentions(target: Projection, messageRef: AgentTeamMessageRef, projectRef: AgentTeamProjectRef, mentions: readonly AgentTeamMemberId[]): void {
    target.mentionsByMessage.set(messageRef, Object.freeze([...mentions]))
    this.recordNamed(target, projectRef, mentions)
  }

  private recordNamed(target: Projection, projectRef: AgentTeamProjectRef, memberIds: readonly AgentTeamMemberId[]): void {
    if (memberIds.length === 0) return
    const named = target.mentionedByProject.get(projectRef) ?? new Set<AgentTeamMemberId>()
    for (const memberId of memberIds) named.add(memberId)
    target.mentionedByProject.set(projectRef, named)
  }

  private recordTaskSnapshot(target: Projection, taskRef: AgentTeamTaskRef, task: AgentTeamTask, sequence: number): void {
    const previous = target.tasks.get(taskRef)
    target.tasks.set(taskRef, task)
    if (previous?.status !== task.status) target.taskStatusBaselines.set(taskRef, { status: task.status, sequence })
  }

  private appendMainSource(target: Projection, projectRef: AgentTeamProjectRef, source: MainSource): void {
    const sources = target.mainSourcesByProject.get(projectRef) ?? []
    sources.push(source)
    target.mainSourcesByProject.set(projectRef, sources)
    if (source.kind === 'message') target.mainSourceByRef.set(source.message.messageRef, source)
    if (source.kind === 'activity') target.mainSourceByRef.set(source.activity.activityRef, source)
    if (source.kind === 'subscription-event') target.mainSourceByRef.set(source.published.eventRef, source)
  }

  private appendMainActivity(target: Projection, activity: AgentTeamMainActivity): void {
    this.appendMainSource(target, activity.projectRef, { kind: 'activity', sequence: activity.sequence, activity })
  }

  /** Departure ends every Main stream Attention this Member holds, as it ends its Thread Attention. */
  private dropMainAttention(target: Projection, memberId: AgentTeamMemberId): void {
    for (const key of target.mainAttention.keys()) {
      if (key.startsWith(`${memberId}|`)) target.mainAttention.delete(key)
    }
  }

  /** Insert into the Member's Thread bucket keeping the sequence order the read path must see. */
  private insertBucketedMarker<K extends string, M extends { readonly sequence: number }>(
    index: Map<AgentTeamMemberId, Map<K, M[]>>,
    memberId: AgentTeamMemberId,
    threadRef: K,
    marker: M,
  ): void {
    const threads = index.get(memberId) ?? new Map<K, M[]>()
    index.set(memberId, threads)
    const bucket = threads.get(threadRef) ?? []
    threads.set(threadRef, bucket)
    let position = bucket.length
    while (position > 0 && bucket[position - 1]!.sequence > marker.sequence) position -= 1
    bucket.splice(position, 0, marker)
  }

  private removeBucketedMarker<K extends string, M>(
    index: Map<AgentTeamMemberId, Map<K, M[]>>,
    memberId: AgentTeamMemberId,
    threadRef: K,
    key: string,
    identityOf: (marker: M) => string,
  ): void {
    const threads = index.get(memberId)
    const bucket = threads?.get(threadRef)
    if (bucket === undefined) return
    const position = bucket.findIndex(item => identityOf(item) === key)
    if (position >= 0) bucket.splice(position, 1)
    if (bucket.length === 0) {
      threads!.delete(threadRef)
      if (threads!.size === 0) index.delete(memberId)
    }
  }

  private prepareRead(memberId: AgentTeamMemberId, workspaceId: WorkspaceId, request: { threadRef?: AgentTeamThreadRef | undefined; taskRef?: AgentTeamTaskRef | undefined; selectedThroughSequence?: number | undefined }): PreparedRead {
    return this.prepareReadFrom(this.state, memberId, workspaceId, request)
  }

  /**
   * The Thread's head: the sequence of its last public fact. Every fact an
   * unread batch can carry sits at or below it, which is what makes it the
   * bound a confirmation may reach. It is deliberately not `thread.revision`:
   * that number fences Thread writes and moves only with the operations that
   * revise Thread state, so a fact that revises none — a bound Worker run's
   * start or ending — legitimately sits past it.
   */
  private threadHeadFrom(projection: Projection, threadRef: AgentTeamThreadRef): number {
    return this.threadFactsFrom(projection, threadRef).at(-1)?.sequence ?? 0
  }

  /** Validate one Host-selected confirmation bound against the Thread it targets. */
  private threadReadSelection(head: number, selected: number | undefined): number | undefined {
    if (selected === undefined) return undefined
    if (!Number.isInteger(selected) || selected < 0) throw new Error('selectedThroughSequence must be a non-negative integer')
    if (selected > head) throw new Error(`selectedThroughSequence ${selected} exceeds Thread head ${head}`)
    return selected
  }

  /**
   * Derive the durable receipt of one Thread read from a prior projection: the
   * Thread it targeted, the watermark it reaches, the Attention row it writes
   * and the Inbox delta it consumes. This is the whole durable content of a
   * receipt-shaped read and the only thing `validateRecord` re-derives for
   * one; the picture derivation below builds on the same result, so the two can
   * never drift.
   */
  private prepareReadReceiptFrom(projection: Projection, memberId: AgentTeamMemberId, workspaceId: WorkspaceId, request: { threadRef?: AgentTeamThreadRef | undefined; taskRef?: AgentTeamTaskRef | undefined; selectedThroughSequence?: number | undefined }): PreparedReadReceipt {
    const { task, thread, projectRef } = this.threadContextFrom(projection, workspaceId, request)
    if (memberId !== AGENT_TEAM_HUMAN_MEMBER_ID) {
      const member = projection.members.get(memberId)
      if (member === undefined || !this.participatesInProjectWorkspaceFrom(projection, projectRef, member.memberId)) {
        throw new Error(`Agent Member '${memberId}' is not authorized for Project '${projectRef}'`)
      }
      // Version-1 read receipts predate Project membership as a read gate.
      if (projection.rulesVersion >= 2) this.requireProjectReadActorFrom(projection, { kind: 'member', memberId, handle: member.handle }, projectRef)
    }
    const selectedThroughSequence = this.threadReadSelection(this.threadHeadFrom(projection, thread.threadRef), request.selectedThroughSequence)
    const attention = this.attentionForFrom(projection, memberId, thread.threadRef)
    const unread = this.unreadForFrom(projection, memberId, thread.threadRef)
    // The default batch is fixed at 20. A Host selection only takes a prefix of
    // that batch, so a continuing reader can never skip an incomplete fact or
    // reach past the bounded batch in one read.
    const batch = selectedThroughSequence === undefined
      ? unread.slice(0, 20)
      : unread.slice(0, 20).filter(item => item.fact.sequence <= selectedThroughSequence)
    // Direct markers are sparse acknowledgements, not part of the contiguous
    // follower watermark. Consuming an old marker after a later follow must
    // never move that watermark backwards.
    const ordinaryUnread = batch.filter(item => item.fact.sequence >= (attention?.startSequence ?? Number.MAX_SAFE_INTEGER)
      && this.visibleToFollower(item.fact, memberId))
    const readThroughSequence = Math.max(attention?.readThroughSequence ?? 0, ordinaryUnread.at(-1)?.fact.sequence ?? 0)
    const nextAttention = attention === undefined || readThroughSequence === attention.readThroughSequence ? []
      : [Object.freeze({ ...attention, readThroughSequence })]
    const consumedDirectMarkers = new Set(batch.flatMap(item => item.direct && item.fact.kind === 'message'
      ? [this.directMarkerKey({ memberId, threadRef: thread.threadRef, messageRef: item.fact.message.messageRef })] : []))
    const consumed = this.frozenMarkerSnapshot(projection, memberId, thread.threadRef)
      .filter(marker => consumedDirectMarkers.has(this.directMarkerKey(marker)))
    const activityMarkers = this.activityMarkersForFrom(projection, memberId, thread.threadRef)
      .filter(marker => batch.some(item => item.fact.kind === 'activity' && item.fact.activity.activityRef === marker.activityRef))
    // A selection that confirms no fact must not spend a Task reminder it never
    // reached. An unread-free read still confirms reminders as before, and a
    // selection that reaches at least one fact confirms them normally.
    const withholdsMarkers = selectedThroughSequence !== undefined && batch.length === 0 && unread.length > 0
    const reminderMarkers = withholdsMarkers ? [] : this.reminderMarkersForFrom(projection, memberId, thread.threadRef)
    const inbox = this.inboxDelta(nextAttention, [], [], consumed, [], activityMarkers, [], [], [], reminderMarkers)
    return Object.freeze({ ...(task === undefined ? {} : { task }), thread, unread, batch,
      ...(selectedThroughSequence === undefined ? {} : { selectedThroughSequence }),
      reminders: this.remindersFor(memberId, thread.threadRef),
      ...(attention === undefined ? {} : { attentionBefore: attention }), readThroughSequence,
      ...(attention === undefined ? {} : { attention: nextAttention[0] ?? attention }),
      consumedDirectMarkers: Object.freeze(consumed), inbox })
  }

  /** Derive the only legal durable result of one Thread read from a prior projection. */
  private prepareReadFrom(projection: Projection, memberId: AgentTeamMemberId, workspaceId: WorkspaceId, request: { threadRef?: AgentTeamThreadRef | undefined; taskRef?: AgentTeamTaskRef | undefined; selectedThroughSequence?: number | undefined }): PreparedRead {
    const receipt = this.prepareReadReceiptFrom(projection, memberId, workspaceId, request)
    const { task, thread } = receipt
    const anchor = this.threadAnchorFrom(projection, thread.threadRef)
    // The first read of a Thread after following also shows the bounded
    // background that preceded the follow, so a reader sees what they joined.
    const firstRead = receipt.attentionBefore !== undefined && receipt.attentionBefore.readThroughSequence < receipt.attentionBefore.startSequence
    const unreadFactKeys = new Set(receipt.unread.map(item => this.threadFactKey(item.fact)))
    const background = firstRead
      ? this.threadFactsFrom(projection, thread.threadRef)
        .filter((fact): fact is Extract<AgentTeamThreadFact, { kind: 'message' }> => fact.kind === 'message'
          && fact.sequence < receipt.attentionBefore!.startSequence)
        .map(fact => Object.freeze({ kind: 'message' as const, sequence: fact.sequence, message: fact.message,
          mentions: projection.mentionsByMessage.get(fact.message.messageRef) ?? [],
          occurredAt: this.occurredAtForFactFrom(projection, fact.sequence, fact.message.occurredAt) }))
        .filter(fact => !unreadFactKeys.has(this.threadFactKey(fact))).slice(-12)
      : []
    const combined = [...background.map(fact => this.readFactFrom(projection, memberId, fact, false)), ...receipt.batch]
      .sort((left, right) => left.fact.sequence - right.fact.sequence)
    const remainingUnreadCount = this.remainingUnreadAfter(projection, memberId, receipt)
    // What this bounded read leaves behind it: the Thread facts that precede the
    // watermark it reaches, which is where this reader now stands in the Thread
    // and how much of it that position has never shown it. Anchoring on the
    // watermark rather than on the response's own oldest fact is what keeps a
    // returning reader honest — the background window starts at the Thread's
    // first fact whenever the Thread is short enough to fit it, so measuring
    // from the response would report nothing behind a reader that has in fact
    // never read the Thread. Derived from the projection the read resolved
    // against, like every other field of this picture, so a replay re-derives
    // the same number.
    const earlierFactCount = this.threadFactsFrom(projection, thread.threadRef)
      .filter(fact => fact.sequence < receipt.readThroughSequence).length
    return Object.freeze({ ...receipt, reader: memberId, claims: task === undefined ? Object.freeze([]) : this.claimsForTaskFrom(projection, task.taskRef), anchor,
      anchorMentions: projection.mentionsByMessage.get(anchor.messageRef) ?? [],
      facts: Object.freeze(combined), remainingUnreadCount, earlierFactCount })
  }

  private readFactFrom(projection: Projection, memberId: AgentTeamMemberId, fact: AgentTeamThreadFact, unread: boolean): AgentTeamThreadReadFact {
    // A direct fact is one the reader was personally summoned to: a mention
    // marker on a Message, or the activity marker a responsibility event
    // minted for their role. Both render as the Inbox's direct class.
    const direct = fact.kind === 'message'
      ? projection.directMarkers.has(this.directMarkerKey({ memberId, threadRef: fact.message.threadRef,
        messageRef: fact.message.messageRef, sequence: fact.sequence }))
      : projection.activityMarkers.has(this.activityMarkerKey({ memberId, threadRef: fact.activity.threadRef,
        activityRef: fact.activity.activityRef, sequence: fact.sequence }))
    return Object.freeze({ fact, unread, direct })
  }

  private unreadFor(memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): readonly AgentTeamThreadReadFact[] {
    const readSet = this.notificationReadSet
    if (readSet?.memberId === memberId && readSet.facts.has(threadRef)) return readSet.facts.get(threadRef)!
    const facts = this.unreadForFrom(this.state, memberId, threadRef)
    if (readSet?.memberId === memberId) readSet.facts.set(threadRef, facts)
    return facts
  }

  private unreadForFrom(projection: Projection, memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): readonly AgentTeamThreadReadFact[] {
    const facts = this.threadFactsFrom(projection, threadRef)
    if (facts.length === 0) return EMPTY_READ_FACTS
    const attention = this.attentionForFrom(projection, memberId, threadRef)
    const directMarkers = this.frozenMarkerSnapshot(projection, memberId, threadRef)
    const activityMarkers = this.activityMarkersForFrom(projection, memberId, threadRef)
    let minSequence = attention === undefined
      ? Number.POSITIVE_INFINITY
      : Math.max(attention.startSequence, attention.readThroughSequence + 1)
    for (const marker of directMarkers) {
      if (marker.sequence < minSequence) minSequence = marker.sequence
    }
    for (const marker of activityMarkers) {
      if (marker.sequence < minSequence) minSequence = marker.sequence
    }
    if (minSequence === Number.POSITIVE_INFINITY || facts[facts.length - 1]!.sequence < minSequence) {
      return EMPTY_READ_FACTS
    }
    const directKeys = directMarkers.length === 0
      ? EMPTY_STRING_SET
      : new Set(directMarkers.map(marker => this.directMarkerKey(marker)))
    const activityKeys = activityMarkers.length === 0
      ? EMPTY_STRING_SET
      : new Set(activityMarkers.map(marker => this.activityMarkerKey(marker)))
    const startIndex = firstIndexWithSequenceAtLeast(facts, minSequence)
    const result: AgentTeamThreadReadFact[] = []
    for (let index = startIndex; index < facts.length; index += 1) {
      const fact = facts[index]!
      if (this.isUnreadFact(fact, memberId, threadRef, attention, directKeys, activityKeys)) {
        result.push(this.readFactFrom(projection, memberId, fact, true))
      }
    }
    return result.length === 0 ? EMPTY_READ_FACTS : Object.freeze(result)
  }

  /**
   * The single authority on "this fact is unread for this reader". The picture
   * derivation and the remaining-count derivation both go through it, so the
   * count a read reports can never disagree with the facts it lists. Marker
   * membership arrives as key sets: the caller may be looking at a state the
   * projection has not applied yet.
   */
  private isUnreadFact(
    fact: AgentTeamThreadFact,
    memberId: AgentTeamMemberId,
    threadRef: AgentTeamThreadRef,
    attention: AgentTeamThreadAttention | undefined,
    directKeys: ReadonlySet<string>,
    activityKeys: ReadonlySet<string>,
  ): boolean {
    const marker = fact.kind === 'message' && directKeys.size > 0 && directKeys.has(this.directMarkerKey({ memberId, threadRef,
      messageRef: fact.message.messageRef, sequence: fact.sequence }))
    const activityMarker = fact.kind === 'activity' && activityKeys.size > 0 && activityKeys.has(this.activityMarkerKey({ memberId, threadRef,
      activityRef: fact.activity.activityRef, sequence: fact.sequence }))
    const ordinary = attention !== undefined && fact.sequence >= attention.startSequence
      && fact.sequence > attention.readThroughSequence && this.visibleToFollower(fact, memberId)
    return marker || activityMarker || ordinary
  }

  /**
   * Unread count once this read's own Inbox delta has been applied, derived
   * without materializing a hypothetical projection. The delta can only touch
   * the reader's own Attention row and its own marker keys in one Thread, and
   * every lookup in `isUnreadFact` is scoped to that same (member, Thread)
   * pair, so the post-delta state is the Attention row the receipt already
   * derived plus those marker keys with the delta's own removals and additions
   * applied.
   */
  private remainingUnreadAfter(projection: Projection, memberId: AgentTeamMemberId, receipt: PreparedReadReceipt): number {
    const threadRef = receipt.thread.threadRef
    const priorDirect = this.frozenMarkerSnapshot(projection, memberId, threadRef)
    const directKeys = new Set(priorDirect.map(marker => this.directMarkerKey(marker)))
    for (const marker of receipt.inbox.directMarkers.removed) directKeys.delete(this.directMarkerKey(marker))
    for (const marker of receipt.inbox.directMarkers.added) directKeys.add(this.directMarkerKey(marker))
    const priorActivity = this.activityMarkersForFrom(projection, memberId, threadRef)
    const activityKeys = new Set(priorActivity.map(marker => this.activityMarkerKey(marker)))
    for (const marker of receipt.inbox.activityMarkers.removed) activityKeys.delete(this.activityMarkerKey(marker))
    for (const marker of receipt.inbox.activityMarkers.added) activityKeys.add(this.activityMarkerKey(marker))
    let count = this.liveReminderMarkersFrom(projection, memberId, threadRef)
      .filter(marker => !receipt.inbox.reminderMarkers?.removed.some(removed => reminderMarkerKey(removed) === reminderMarkerKey(marker))).length
    for (const marker of receipt.inbox.reminderMarkers?.added ?? []) {
      if (!this.reminderMarkersForFrom(projection, memberId, threadRef).some(current => reminderMarkerKey(current) === reminderMarkerKey(marker))) count += 1
    }
    const facts = this.threadFactsFrom(projection, threadRef)
    if (facts.length === 0) return count
    let minSequence = receipt.attention === undefined
      ? Number.POSITIVE_INFINITY
      : Math.max(receipt.attention.startSequence, receipt.attention.readThroughSequence + 1)
    if (directKeys.size > 0) {
      for (const marker of priorDirect) {
        if (marker.sequence < minSequence && directKeys.has(this.directMarkerKey(marker))) minSequence = marker.sequence
      }
      for (const marker of receipt.inbox.directMarkers.added) {
        if (marker.sequence < minSequence) minSequence = marker.sequence
      }
    }
    if (activityKeys.size > 0) {
      for (const marker of priorActivity) {
        if (marker.sequence < minSequence && activityKeys.has(this.activityMarkerKey(marker))) minSequence = marker.sequence
      }
      for (const marker of receipt.inbox.activityMarkers.added) {
        if (marker.sequence < minSequence) minSequence = marker.sequence
      }
    }
    if (minSequence === Number.POSITIVE_INFINITY || facts[facts.length - 1]!.sequence < minSequence) return count
    const startIndex = firstIndexWithSequenceAtLeast(facts, minSequence)
    for (let index = startIndex; index < facts.length; index += 1) {
      if (this.isUnreadFact(facts[index]!, memberId, threadRef, receipt.attention, directKeys, activityKeys)) count += 1
    }
    return count
  }

  private visibleToFollower(fact: AgentTeamThreadFact, memberId: AgentTeamMemberId): boolean {
    const sender = fact.kind === 'message' ? fact.message.sender : fact.activity.actor
    return sender !== memberId
  }

  private threadFacts(threadRef: AgentTeamThreadRef): readonly AgentTeamThreadFact[] {
    return this.threadFactsFrom(this.state, threadRef)
  }

  private threadFactsFrom(projection: Projection, threadRef: AgentTeamThreadRef): readonly AgentTeamThreadFact[] {
    return projection.factsByThread.get(threadRef) ?? []
  }

  /**
   * Check a receipt against its own independent derivation: the progress it
   * claims and the Inbox delta it consumed, nothing else. The picture and the
   * unread count left behind are projection state a replay re-derives for the
   * surfaces that need them, not content of this record. The Task ref is
   * derived rather than copied back, so a Task Thread read cannot drop the Task
   * it belongs to and shrink its own claim unchecked.
   */
  private validateThreadReadReceipt(
    data: Extract<AgentTeamThreadReadData, { threadRef: AgentTeamThreadRef }>,
    projection: Projection,
    target: { readonly threadRef?: AgentTeamThreadRef | undefined; readonly taskRef?: AgentTeamTaskRef | undefined },
  ): void {
    const expected = this.prepareReadReceiptFrom(projection, data.memberId, data.workspaceId, {
      ...target,
      ...(data.selectedThroughSequence === undefined ? {} : { selectedThroughSequence: data.selectedThroughSequence }),
    })
    const expectedData = Object.freeze({ workspaceId: data.workspaceId, memberId: data.memberId, threadRef: data.threadRef,
      ...(expected.task === undefined ? {} : { taskRef: expected.task.taskRef }),
      readThroughSequence: expected.readThroughSequence,
      ...(expected.selectedThroughSequence === undefined ? {} : { selectedThroughSequence: expected.selectedThroughSequence }),
      inbox: expected.inbox })
    if (!isDeepStrictEqual(data, expectedData)) throw new Error('invalid Thread read receipt')
  }

  /**
   * Check a pre-receipt snapshot against the same derivation that wrote it. That
   * shape is frozen: a field added to a read afterwards, like the orientation
   * count, is deliberately not compared, because no stored record carries it and
   * expecting one would reject every ledger written before the field existed.
   */
  private validateLegacyThreadReadSnapshot(
    data: AgentTeamThreadReadSnapshot,
    projection: Projection,
    target: { readonly threadRef?: AgentTeamThreadRef | undefined; readonly taskRef?: AgentTeamTaskRef | undefined },
  ): void {
    const expected = this.prepareReadFrom(projection, data.memberId, data.workspaceId, target)
    const expectedData = Object.freeze({ workspaceId: data.workspaceId, memberId: data.memberId,
      ...(expected.task === undefined ? {} : { task: expected.task }), thread: expected.thread, claims: expected.claims, anchor: expected.anchor,
      anchorMentions: expected.anchorMentions, facts: expected.facts,
      readThroughSequence: expected.readThroughSequence, remainingUnreadCount: expected.remainingUnreadCount,
      ...(expected.attention === undefined ? {} : { attention: expected.attention }), inbox: expected.inbox })
    // Snapshot reads predate responsibility events, so their activity facts
    // were flagged direct by the mention-only rule of the era that wrote them;
    // replay judges those flags by that rule, not by today's.
    const eraDirect = <T extends { readonly fact: { readonly kind: string }; readonly direct: boolean }>(facts: readonly T[]): readonly T[] =>
      facts.map(entry => (entry.fact.kind === 'activity' && entry.direct ? { ...entry, direct: false } : entry))
    const stripSource = (snapshot: AgentTeamThreadReadSnapshot): unknown => ({
      ...snapshot,
      ...(snapshot.attention === undefined ? {} : { attention: (() => {
        const { source: _source, ...attention } = snapshot.attention
        return attention
      })() }),
      inbox: { ...snapshot.inbox, attention: { ...snapshot.inbox.attention,
        set: snapshot.inbox.attention.set.map(attention => {
          const { source: _source, ...rest } = attention
          return rest
        }) } },
    })
    const stored = stripSource({ ...data, facts: eraDirect(data.facts) })
    const derived = stripSource({ ...expectedData, facts: eraDirect(expectedData.facts) })
    if (!isDeepStrictEqual(stored, derived)) {
      throw new Error('invalid Thread read projection')
    }
  }

  private occurredAtForFactFrom(projection: Projection, sequence: number, fallback?: string | undefined): string {
    if (fallback !== undefined) return fallback
    return projection.occurredAtBySequence.get(sequence) ?? ''
  }

  private messageInboxDelta(
    message: AgentTeamMessage,
    sender: AgentTeamMemberId,
    mentions: readonly AgentTeamMemberId[],
    attention: readonly AgentTeamThreadAttention[],
  ): AgentTeamInboxDelta {
    const markers = mentions.map(memberId => Object.freeze({ memberId, threadRef: message.threadRef,
      messageRef: message.messageRef, sequence: message.sequence }))
    return this.inboxDelta(attention, [], markers)
  }

  private closeThreadInbox(activity: AgentTeamTaskActivity, threadRef: AgentTeamThreadRef): AgentTeamInboxDelta {
    return this.closeThreadInboxFrom(this.state, activity, threadRef)
  }

  private closeThreadInboxFrom(projection: Projection, activity: AgentTeamTaskActivity, threadRef: AgentTeamThreadRef): AgentTeamInboxDelta {
    const recipients = new Set([...projection.attention.values()]
      .filter(attention => attention.threadRef === threadRef && attention.memberId !== activity.actor)
      .map(attention => attention.memberId))
    const removed = activity.kind === 'close' ? [...projection.attention.values()].filter(attention => attention.threadRef === threadRef)
      .map(attention => Object.freeze({ memberId: attention.memberId, threadRef: attention.threadRef })) : []
    const activityMarkers = [...recipients].map(memberId => Object.freeze({ memberId, threadRef,
      activityRef: activity.activityRef, sequence: activity.sequence }))
    return this.inboxDelta([], removed, [], activity.kind === 'close' ? [...projection.directMarkers.values()].filter(marker => marker.threadRef === threadRef) : [],
      activityMarkers, activity.kind === 'close' ? [...projection.activityMarkers.values()].filter(marker => marker.threadRef === threadRef) : [],
      [], [], [], activity.kind === 'close' ? [...projection.reminderMarkers.values()].filter(marker => marker.threadRef === threadRef) : [])
  }

  private withReminderCleanup(delta: AgentTeamInboxDelta, projection: Projection, threadRef: AgentTeamThreadRef): AgentTeamInboxDelta {
    const removed = [...projection.reminderMarkers.values()].filter(marker => marker.threadRef === threadRef)
    return removed.length === 0 ? delta : Object.freeze({ ...delta, reminderMarkers: Object.freeze({ added: Object.freeze([]), removed: Object.freeze(removed) }) })
  }

  /**
   * Acceptance notifies every done Claim owner, pre-finished (the normal
   * flow) and atomically completed (early acceptance) alike, through activity
   * markers regardless of whether they still follow the Thread. The actor
   * never notifies itself. Legacy records without the acceptance
   * discriminator keep completed-only wake semantics on replay.
   */
  private acceptThreadInbox(activity: AgentTeamTaskActivity, threadRef: AgentTeamThreadRef, acceptedOwners: readonly AgentTeamMemberId[]): AgentTeamInboxDelta {
    if (acceptedOwners.length === 0) return this.inboxDelta()
    const recipients = [...new Set(acceptedOwners)].filter(memberId => memberId !== activity.actor)
    const markers = recipients.map(memberId => Object.freeze({ memberId, threadRef,
      activityRef: activity.activityRef, sequence: activity.sequence }))
    return this.inboxDelta([], [], [], [], markers)
  }

  private acceptThreadInboxFrom(projection: Projection, activity: AgentTeamTaskActivity, threadRef: AgentTeamThreadRef, claimRefs: readonly AgentTeamClaimRef[]): AgentTeamInboxDelta {
    if (claimRefs.length === 0) return this.inboxDelta()
    const owners = claimRefs.map(claimRef => projection.claims.get(claimRef)?.owner).filter(owner => owner !== undefined)
    return this.acceptThreadInbox(activity, threadRef, owners)
  }

  private reopenThreadInbox(activity: AgentTeamTaskActivity, threadRef: AgentTeamThreadRef): AgentTeamInboxDelta {
    return this.reopenThreadInboxFrom(this.state, activity, threadRef)
  }

  private reopenThreadInboxFrom(projection: Projection, activity: AgentTeamTaskActivity, threadRef: AgentTeamThreadRef): AgentTeamInboxDelta {
    const recipients = new Set([...projection.activityMarkers.values()]
      .filter(marker => marker.threadRef === threadRef).map(marker => marker.memberId))
    // The accountable owns the Task's revival regardless of Attention: a
    // close cleared their follow, so the marker is their direct wake.
    if (projection.rulesVersion >= 2) {
      const task = [...projection.tasks.values()].find(candidate => candidate.threadRef === threadRef)
      if (task !== undefined && task.accountable !== activity.actor) recipients.add(task.accountable)
    }
    const markers = [...recipients].map(memberId => Object.freeze({ memberId, threadRef,
      activityRef: activity.activityRef, sequence: activity.sequence }))
    const attention = activity.refollowedMembers === undefined ? []
      : activity.refollowedMembers.map(memberId => this.followAttentionFrom(projection, memberId, threadRef, 'accountable'))
    return this.inboxDelta(attention, [], [], [], markers)
  }

  private promoteThreadInbox(activity: AgentTeamTaskActivity, threadRef: AgentTeamThreadRef): AgentTeamInboxDelta {
    return this.promoteThreadInboxFrom(this.state, activity, threadRef)
  }

  private promoteThreadInboxFrom(projection: Projection, activity: AgentTeamTaskActivity, threadRef: AgentTeamThreadRef): AgentTeamInboxDelta {
    const markers = [...projection.attention.values()]
      .filter(attention => attention.threadRef === threadRef && attention.memberId !== activity.actor)
      .map(attention => Object.freeze({ memberId: attention.memberId, threadRef,
        activityRef: activity.activityRef, sequence: activity.sequence }))
    return this.inboxDelta([], [], [], [], markers)
  }

  /** `projectRefs` scopes the Main stream markers a departure clears; undefined means every Project. */
  private removeMemberThreadInbox(memberId: AgentTeamMemberId, threadRefs: ReadonlySet<AgentTeamThreadRef>, projectRefs?: ReadonlySet<AgentTeamProjectRef>): AgentTeamInboxDelta {
    return this.removeMemberThreadInboxFrom(this.state, memberId, threadRefs, projectRefs)
  }

  private removeMemberThreadInboxFrom(projection: Projection, memberId: AgentTeamMemberId, threadRefs: ReadonlySet<AgentTeamThreadRef>, projectRefs?: ReadonlySet<AgentTeamProjectRef>): AgentTeamInboxDelta {
    const removed = [...projection.attention.values()].filter(attention => attention.memberId === memberId && threadRefs.has(attention.threadRef))
      .map(attention => Object.freeze({ memberId, threadRef: attention.threadRef }))
    const markers = [...projection.directMarkers.values()].filter(marker => marker.memberId === memberId && threadRefs.has(marker.threadRef))
    const activityMarkers = [...projection.activityMarkers.values()].filter(marker => marker.memberId === memberId && threadRefs.has(marker.threadRef))
    const reminders = [...projection.reminderMarkers.values()].filter(marker => marker.memberId === memberId && threadRefs.has(marker.threadRef))
    return this.inboxDelta([], removed, [], markers, [], activityMarkers, [], this.mainMarkersToClear(projection, memberId, projectRefs), [], reminders)
  }

  /** Live Main stream markers a departure clears, in sequence order so write and replay derive the same list. */
  private mainMarkersToClear(projection: Projection, memberId: AgentTeamMemberId | undefined, projectRefs: ReadonlySet<AgentTeamProjectRef> | undefined): readonly AgentTeamMainMarker[] {
    return [...projection.mainMarkers.values()]
      .filter(marker => (memberId === undefined || marker.memberId === memberId) && (projectRefs === undefined || projectRefs.has(marker.projectRef)))
      .sort((left, right) => left.sequence - right.sequence || mainMarkerKey(left).localeCompare(mainMarkerKey(right)))
  }

  /** Attention and marker cleanup for EVERY Member on the given Threads. */
  private projectArchivalInbox(threadRefs: ReadonlySet<AgentTeamThreadRef>, projectRef: AgentTeamProjectRef): AgentTeamInboxDelta {
    return this.projectArchivalInboxFrom(this.state, threadRefs, projectRef)
  }

  private projectArchivalInboxFrom(projection: Projection, threadRefs: ReadonlySet<AgentTeamThreadRef>, projectRef: AgentTeamProjectRef): AgentTeamInboxDelta {
    const removed = [...projection.attention.values()].filter(attention => threadRefs.has(attention.threadRef))
      .map(attention => Object.freeze({ memberId: attention.memberId, threadRef: attention.threadRef }))
    const markers = [...projection.directMarkers.values()].filter(marker => threadRefs.has(marker.threadRef))
    const activityMarkers = [...projection.activityMarkers.values()].filter(marker => threadRefs.has(marker.threadRef))
    const reminders = [...projection.reminderMarkers.values()].filter(marker => threadRefs.has(marker.threadRef))
    return this.inboxDelta([], removed, [], markers, [], activityMarkers, [], this.mainMarkersToClear(projection, undefined, new Set([projectRef])), [], reminders)
  }

  private inboxDelta(
    set: readonly AgentTeamThreadAttention[] = [],
    removed: readonly AgentTeamThreadAttentionKey[] = [],
    addedMarkers: readonly AgentTeamDirectMarker[] = [],
    removedMarkers: readonly AgentTeamDirectMarker[] = [],
    addedActivityMarkers: readonly AgentTeamActivityMarker[] = [],
    removedActivityMarkers: readonly AgentTeamActivityMarker[] = [],
    addedMainMarkers: readonly AgentTeamMainMarker[] = [],
    removedMainMarkers: readonly AgentTeamMainMarker[] = [],
    addedReminderMarkers: readonly AgentTeamReminderMarker[] = [],
    removedReminderMarkers: readonly AgentTeamReminderMarker[] = [],
    setMainAttention: readonly AgentTeamMainAttention[] = [],
    removedMainAttention: readonly AgentTeamMainAttentionKey[] = [],
    addedMemberReminderMarkers: readonly AgentTeamMemberReminderMarker[] = [],
    removedMemberReminderMarkers: readonly AgentTeamMemberReminderMarker[] = [],
  ): AgentTeamInboxDelta {
    return Object.freeze({
      attention: Object.freeze({ set: Object.freeze(set), removed: Object.freeze(removed) }),
      directMarkers: Object.freeze({ added: Object.freeze(addedMarkers), removed: Object.freeze(removedMarkers) }),
      activityMarkers: Object.freeze({ added: Object.freeze(addedActivityMarkers), removed: Object.freeze(removedActivityMarkers) }),
      ...(addedReminderMarkers.length === 0 && removedReminderMarkers.length === 0 ? {}
        : { reminderMarkers: Object.freeze({ added: Object.freeze(addedReminderMarkers), removed: Object.freeze(removedReminderMarkers) }) }),
      // Absent unless it changes something, so every delta written before Member reminders existed keeps its stored bytes.
      ...(addedMemberReminderMarkers.length === 0 && removedMemberReminderMarkers.length === 0 ? {}
        : { memberReminderMarkers: Object.freeze({ added: Object.freeze(addedMemberReminderMarkers), removed: Object.freeze(removedMemberReminderMarkers) }) }),
      // Absent unless it changes something: a rules-version-1 delta keeps its stored bytes.
      ...(addedMainMarkers.length === 0 && removedMainMarkers.length === 0 ? {}
        : { mainMarkers: Object.freeze({ added: Object.freeze(addedMainMarkers), removed: Object.freeze(removedMainMarkers) }) }),
      // Absent unless it changes something, so every delta written before Main stream Attention existed keeps its stored bytes.
      ...(setMainAttention.length === 0 && removedMainAttention.length === 0 ? {}
        : { mainAttention: Object.freeze({ set: Object.freeze(setMainAttention), removed: Object.freeze(removedMainAttention) }) }),
    })
  }

  /** A delta that moves only Member reminder markers; every other family stays untouched. */
  private memberReminderInboxDelta(
    added: readonly AgentTeamMemberReminderMarker[] = [],
    removed: readonly AgentTeamMemberReminderMarker[] = [],
  ): AgentTeamInboxDelta {
    return this.inboxDelta([], [], [], [], [], [], [], [], [], [], [], [], added, removed)
  }

  /** A Thread Attention period starting at `startSequence`, established by `source`. */
  private startAttention(memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef, startSequence: number, source: AgentTeamAttentionSource): AgentTeamThreadAttention {
    return Object.freeze({ memberId, threadRef, startSequence, readThroughSequence: Math.max(0, startSequence - 1), source })
  }

  /** A Thread Attention period starting after everything the Thread holds now, so it inherits no backlog. */
  private followAttention(memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef, source: AgentTeamAttentionSource): AgentTeamThreadAttention {
    return this.followAttentionFrom(this.state, memberId, threadRef, source)
  }

  private followAttentionFrom(projection: Projection, memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef, source: AgentTeamAttentionSource): AgentTeamThreadAttention {
    const tail = this.threadFactsFrom(projection, threadRef).at(-1)?.sequence ?? 1
    return this.startAttention(memberId, threadRef, tail + 1, source)
  }

  private currentTail(threadRef: AgentTeamThreadRef): number {
    return this.threadFacts(threadRef).at(-1)?.sequence ?? 1
  }

  /**
   * A Main stream Attention period anchored at `sequence`: the reader saw
   * everything before it and nothing after. An explicit follow anchors at the
   * stream's current tail, so a new follower inherits no backlog; an ownership
   * grant anchors at the grant itself.
   */
  private startMainAttention(memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef, sequence: number, source: AgentTeamAttentionSource): AgentTeamMainAttention {
    return Object.freeze({ memberId, projectRef, startSequence: sequence, readThroughSequence: Math.max(0, sequence - 1), source })
  }

  /**
   * The Human's Main stream Attention, derived rather than stored: the Human
   * owns every Project without a stored grant, so its Main stream attention is
   * the one identity-derived fact that survives — it starts at the Project's
   * creation and is advanced only by its own reads. Every other Member's comes
   * from its own durable row.
   */
  private humanMainAttentionFrom(projection: Projection, projectRef: AgentTeamProjectRef): AgentTeamMainAttention | undefined {
    const project = projection.projects.get(projectRef)
    if (project === undefined) return undefined
    const readThrough = Math.max(project.createdAtSequence - 1, projection.humanMainWatermarks.get(projectRef) ?? 0)
    return Object.freeze({ memberId: AGENT_TEAM_HUMAN_MEMBER_ID, projectRef, startSequence: project.createdAtSequence, readThroughSequence: readThrough, source: 'project-owner' as const })
  }

  private mainAttentionForFrom(projection: Projection, memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef): AgentTeamMainAttention | undefined {
    return memberId === AGENT_TEAM_HUMAN_MEMBER_ID
      ? this.humanMainAttentionFrom(projection, projectRef)
      : projection.mainAttention.get(mainAttentionKey(memberId, projectRef))
  }

  /**
   * The Main stream Attention row a withdrawn ownership grant created, or nothing.
   * Only `project-owner` rows end with the grant: a Member that followed on its
   * own holds a `self` row, and that following — with its read progress — is not
   * the grant's to end. The Human's derived row is never stored, and the Human is
   * never removed as owner.
   */
  private grantedMainAttentionEnds(projection: Projection, memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef): readonly AgentTeamMainAttentionKey[] {
    const stored = projection.mainAttention.get(mainAttentionKey(memberId, projectRef))
    return stored?.source === 'project-owner' ? [Object.freeze({ memberId, projectRef })] : []
  }

  private isFollowingMainFrom(projection: Projection, projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId): boolean {
    return this.mainAttentionForFrom(projection, memberId, projectRef) !== undefined
  }

  /** Whether one Member's Main stream Attention covers this Project — the standing a notice or a view states. */
  isFollowingMain(memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef): boolean {
    return this.isFollowingMainFrom(this.state, projectRef, memberId)
  }

  /**
   * Whether a transfer away retires the previous accountable's own Thread
   * follow. Version 9 ends only the follow the responsibility itself
   * established — an `accountable` row — so a `self` follow, and any row held
   * while the Member still owns an active Claim on the Task, stays. The
   * Human's Attention is never a stored row, and earlier segments end nothing.
   */
  private accountableFollowEndsFrom(projection: Projection, priorAccountable: AgentTeamMemberId, taskRef: AgentTeamTaskRef,
    threadRef: AgentTeamThreadRef): readonly AgentTeamThreadAttentionKey[] {
    if (projection.rulesVersion < 9 || priorAccountable === AGENT_TEAM_HUMAN_MEMBER_ID) return []
    const stored = projection.attention.get(this.attentionKey(priorAccountable, threadRef))
    if (stored?.source !== 'accountable' || this.hasActiveClaimFrom(projection, priorAccountable, taskRef)) return []
    return [Object.freeze({ memberId: priorAccountable, threadRef })]
  }

  /**
   * Everyone whose Main stream Attention covers one Project: the stored rows
   * plus the Human, whose row is derived from owning the Project. Membership is
   * re-checked, because a row survives the departure that should have ended it
   * and a departed Member must not be woken for a stream it can no longer read.
   */
  private mainStreamRecipientsFrom(projection: Projection, projectRef: AgentTeamProjectRef): readonly AgentTeamMemberId[] {
    if (!projection.projects.has(projectRef)) return []
    const found = new Set<AgentTeamMemberId>([AGENT_TEAM_HUMAN_MEMBER_ID])
    for (const attention of projection.mainAttention.values()) {
      if (attention.projectRef !== projectRef) continue
      if (!this.canReadProjectFrom(projection, projectRef, attention.memberId)) continue
      found.add(attention.memberId)
    }
    return [...found]
  }

  private attentionFor(memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): AgentTeamThreadAttention | undefined {
    return this.attentionForFrom(this.state, memberId, threadRef)
  }

  private attentionForFrom(projection: Projection, memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): AgentTeamThreadAttention | undefined {
    return projection.attention.get(this.attentionKey(memberId, threadRef))
  }

  private isFollowing(threadRef: AgentTeamThreadRef, memberId: AgentTeamMemberId): boolean {
    return this.attentionFor(memberId, threadRef) !== undefined
  }

  private isFollowingFrom(projection: Projection, threadRef: AgentTeamThreadRef, memberId: AgentTeamMemberId): boolean {
    return this.attentionForFrom(projection, memberId, threadRef) !== undefined
  }

  private directMarkersFor(memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): readonly AgentTeamDirectMarker[] {
    return this.frozenMarkerSnapshot(this.state, memberId, threadRef)
  }

  /** One Member's live Inbox markers for one Thread, snapshotted so a caller cannot freeze the live bucket's array. */
  private frozenMarkerSnapshot(projection: Projection, memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): readonly AgentTeamDirectMarker[] {
    const markers = projection.directMarkersByMember.get(memberId)?.get(threadRef)
    return markers === undefined ? [] : Object.freeze([...markers])
  }

  private reminderMarkersForFrom(projection: Projection, memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): readonly AgentTeamReminderMarker[] {
    const markers = projection.reminderMarkersByMember.get(memberId)?.get(threadRef)
    return markers === undefined ? [] : Object.freeze([...markers])
  }

  /** Current conditions decide whether a durable reminder still deserves a row or a wake; stale markers stay stored until a Task read or lifecycle cleanup. */
  private liveReminderMarkersFrom(projection: Projection, memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): readonly AgentTeamReminderMarker[] {
    return this.reminderMarkersForFrom(projection, memberId, threadRef).filter(marker => {
      const task = projection.tasks.get(marker.taskRef)
      const episode = projection.reminderEpisodes.get(reminderEpisodeKey(marker.taskRef, marker.kind, memberId, marker.baselineSequence))
      if (task === undefined || task.resolution !== 'open' || this.visibleProject(projection.projects.get(task.projectRef)) === undefined) return false
      if (marker.kind === 'review-backlog') {
        return task.status === 'in_review'
          && projection.taskStatusBaselines.get(task.taskRef)?.sequence === marker.baselineSequence
          && this.verifierOfFrom(projection, task) === memberId
      }
      return task.status === 'in_progress' && marker.memberId === task.accountable
        && (projection.factsByThread.get(task.threadRef)?.at(-1)?.sequence ?? 0) <= marker.baselineSequence
        && (episode?.sequence ?? marker.sequence) === marker.sequence
    })
  }

  private remindersFor(memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): readonly import('./types/requests-results.ts').AgentTeamInboxReminder[] {
    return Object.freeze(this.liveReminderMarkersFrom(this.state, memberId, threadRef).map(marker => Object.freeze({
      taskRef: marker.taskRef, kind: marker.kind, recipient: marker.memberId, baselineSequence: marker.baselineSequence,
      sequence: marker.sequence, occurredAt: this.state.occurredAtBySequence.get(marker.sequence) ?? '',
    })))
  }

  private activityMarkersForFrom(projection: Projection, memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): readonly AgentTeamActivityMarker[] {
    const markers = projection.activityMarkersByMember.get(memberId)?.get(threadRef)
    return markers === undefined ? [] : Object.freeze([...markers])
  }


  private assertMentionTargets(project: AgentTeamProject, recipients: readonly AgentTeamMemberId[]): void {
    for (const memberId of recipients) {
      if (memberId === AGENT_TEAM_HUMAN_MEMBER_ID) continue
      const member = this.requireMember(memberId)
      if (member.state === 'inactive' || member.state === 'archived' || !this.participatesIn(member.memberId, project.workspaceId)) {
        throw new Error(`Agent Member '${memberId}' is not authorized for Project '${project.projectRef}'`)
      }
    }
  }

  private requireRulesVersion2(what: string): void {
    if (this.state.rulesVersion < 2) throw new Error(`${what} needs rules version 2; this ledger runs version ${this.state.rulesVersion}`)
  }

  private requireProjectReadActor(actor: AgentTeamHumanActor | AgentTeamMemberActor, projectRef: AgentTeamProjectRef): void {
    this.requireProjectReadActorFrom(this.state, actor, projectRef)
  }

  private requireProjectReadActorFrom(projection: Projection, actor: AgentTeamHumanActor | AgentTeamMemberActor, projectRef: AgentTeamProjectRef): void {
    if (actor.kind === 'member' && !this.canReadProjectFrom(projection, projectRef, actor.memberId)) {
      throw new Error(this.projectAccessProblem(projection, actor, projectRef, 'read'))
    }
  }

  private requireProjectWriteActor(actor: AgentTeamHumanActor | AgentTeamMemberActor, projectRef: AgentTeamProjectRef): void {
    this.requireProjectWriteActorFrom(this.state, actor, projectRef)
  }

  private requireProjectWriteActorFrom(projection: Projection, actor: AgentTeamHumanActor | AgentTeamMemberActor, projectRef: AgentTeamProjectRef): void {
    if (actor.kind === 'member' && !this.canWriteProjectFrom(projection, projectRef, actor.memberId)) {
      throw new Error(this.projectAccessProblem(projection, actor, projectRef, 'write'))
    }
  }

  /** The refusal a failed Project access gate states: membership for the segments that gated on it, participation and standing from version 9 on. */
  private projectAccessProblem(projection: Projection, actor: AgentTeamMemberActor, projectRef: AgentTeamProjectRef, access: 'read' | 'write'): string {
    if (projection.rulesVersion < 9) {
      return `Agent Member '${actor.handle}' is not a member of Project '${projectRef}' (not_project_member) — ${recoveryFor('not_project_member').sentence({ projectRef })}`
    }
    const member = projection.members.get(actor.memberId)
    const reason = member === undefined || !this.participatesInFrom(projection, actor.memberId, projection.projects.get(projectRef)?.workspaceId ?? ('' as WorkspaceId))
      ? `does not participate in the Workspace of Project '${projectRef}'`
      : `is ${member.state}, and only an enabled Member may ${access === 'read' ? 'read' : 'write'} here`
    return `Agent Member '${actor.handle}' ${reason} (not_project_member) — ${recoveryFor('not_project_member').sentence({ projectRef })}`
  }

  /**
   * Who a new Task — started or promoted — is accountable to. Version 10 accepts exactly the targets a transfer
   * reaches, so naming the accountable at creation is the same move as creating and transferring. Earlier segments
   * keep their rule: an Agent names only itself, a Human start names an enabled Project owner or itself, and a
   * promotion records its promoter, which is the one shape their replay accepts.
   */
  private resolveStartAccountable(projectRef: AgentTeamProjectRef, actor: AgentTeamHumanActor | AgentTeamMemberActor,
    requested: AgentTeamMemberId | undefined, verb: 'starting' | 'promoting'): AgentTeamMemberId {
    const creator = actor.kind === 'member' ? actor.memberId : AGENT_TEAM_HUMAN_MEMBER_ID
    if (requested === undefined) return creator
    if (this.state.rulesVersion >= 10) {
      return requested === AGENT_TEAM_HUMAN_MEMBER_ID ? requested : this.resolveTransferTarget(projectRef, requested)
    }
    if ((actor.kind === 'member' || verb === 'promoting') && requested !== creator) {
      throw new Error(`Before rules version 10 the ${actor.kind === 'member' ? 'Agent' : 'Human'} ${verb} a Task is its accountable (accountable_target_invalid) — ${recoveryFor('accountable_target_invalid').sentence({})}`)
    }
    return this.resolveAccountable(projectRef, actor, requested)
  }

  private resolveAccountable(projectRef: AgentTeamProjectRef, actor: AgentTeamHumanActor | AgentTeamMemberActor, requested?: AgentTeamMemberId): AgentTeamMemberId {
    const accountable = requested ?? (actor.kind === 'member' ? actor.memberId : AGENT_TEAM_HUMAN_MEMBER_ID)
    if (accountable !== AGENT_TEAM_HUMAN_MEMBER_ID) {
      const member = this.requireMember(accountable)
      if (member.state !== 'enabled' || !this.isProjectOwnerFrom(this.state, projectRef, accountable)) {
        throw new Error(`Task accountable '${member.handle}' must be an enabled Project owner or the Human (accountable_target_invalid) — ${recoveryFor('accountable_target_invalid').sentence({})}`)
      }
    }
    return accountable
  }

  /**
   * Who a transfer may hand a Task to — and, from version 10, who a new Task may name. It asks whether the target
   * still takes part in the Project, not whether it owns it; following the Thread is never part of it.
   */
  private resolveTransferTarget(projectRef: AgentTeamProjectRef, requested: AgentTeamMemberId): AgentTeamMemberId {
    const member = this.requireMember(requested)
    if (member.state !== 'enabled' || !this.takesPartInProjectFrom(this.state, projectRef, requested)) {
      throw new Error(`Task accountable '${member.handle}' must be an enabled Member of this Workspace or the Human (accountable_target_invalid) — ${recoveryFor('accountable_target_invalid').sentence({})}`)
    }
    return requested
  }

  private validateTaskSources(projectRef: AgentTeamProjectRef, requested?: readonly AgentTeamThreadRef[]): readonly AgentTeamThreadRef[] {
    const sourceThreadRefs = Object.freeze([...new Set(requested ?? [])])
    if (sourceThreadRefs.length !== (requested?.length ?? 0)) throw new Error('sourceThreadRefs contains duplicate Threads')
    for (const threadRef of sourceThreadRefs) {
      const thread = this.state.threads.get(threadRef)
      if (thread === undefined || thread.taskRef !== undefined || this.projectRefForThreadFrom(this.state, threadRef) !== projectRef) {
        throw new Error(`source Thread '${threadRef}' must be a discussion in the Task's Project`)
      }
    }
    return sourceThreadRefs
  }

  private heldTaskClaimFrom(projection: Projection, taskRef: AgentTeamTaskRef, memberId: AgentTeamMemberId): boolean {
    return (projection.claimsByTask.get(taskRef) ?? []).some(claim => claim.owner === memberId)
  }

  /**
   * Whether this Task still has somewhere to be accountable: the Human, or a Member who still takes part in the
   * Project. Version 2 asked for an owner grant, which stranded a Task handed to a plain member and a Task kept by
   * a former owner who still takes part.
   */
  private accountableIsValidFrom(projection: Projection, task: AgentTeamTask): boolean {
    if (task.accountable === AGENT_TEAM_HUMAN_MEMBER_ID) return true
    if (projection.rulesVersion < 3) return this.isProjectOwnerFrom(projection, task.projectRef, task.accountable)
    return projection.members.get(task.accountable)?.state === 'enabled'
      && this.takesPartInProjectFrom(projection, task.projectRef, task.accountable)
  }

  /**
   * Who may verify this Task as an Agent: a Project owner, or the accountable the Task was handed to, and never
   * anyone who ever held a Claim on it. The Human decides separately, because the Human is not an Agent actor.
   */
  private canVerifyTaskFrom(projection: Projection, task: AgentTeamTask, memberId: AgentTeamMemberId): boolean {
    if (this.heldTaskClaimFrom(projection, task.taskRef, memberId)) return false
    return this.isProjectOwnerFrom(projection, task.projectRef, memberId)
      || (projection.rulesVersion >= 3 && task.accountable === memberId)
  }

  /** A version-10 Task creation's accountable: the Human, or an enabled Member a transfer could reach. */
  private startAccountableIsValidFrom(projection: Projection, projectRef: AgentTeamProjectRef, accountable: AgentTeamMemberId): boolean {
    if (accountable === AGENT_TEAM_HUMAN_MEMBER_ID) return true
    return projection.members.get(accountable)?.state === 'enabled' && this.takesPartInProjectFrom(projection, projectRef, accountable)
  }

  /** The target a committed transfer landed on, judged by the rules the segment that wrote it ran under. */
  private transferTargetIsValidFrom(projection: Projection, task: AgentTeamTask): boolean {
    if (task.accountable === AGENT_TEAM_HUMAN_MEMBER_ID) return true
    if (projection.members.get(task.accountable)?.state !== 'enabled') return false
    return projection.rulesVersion >= 3
      ? this.takesPartInProjectFrom(projection, task.projectRef, task.accountable)
      : this.isProjectOwnerFrom(projection, task.projectRef, task.accountable)
  }

  /** The one Member this Task's review belongs to: its accountable when that Member may verify, otherwise the Human. */
  private verifierOfFrom(projection: Projection, task: AgentTeamTask): AgentTeamMemberId {
    if (task.accountable === AGENT_TEAM_HUMAN_MEMBER_ID) return task.accountable
    return projection.members.get(task.accountable)?.state === 'enabled'
      && this.canVerifyTaskFrom(projection, task, task.accountable) ? task.accountable : AGENT_TEAM_HUMAN_MEMBER_ID
  }

  /**
   * Who a Task change's responsibility marker reaches. Version 2 named the accountable, or the Human when that
   * accountable had ever held a Claim — a suspended accountable was still the member the change concerned.
   * Version 3 asks who can verify, which also moves a marker off an accountable that can no longer act. Each
   * version answers for the records it wrote, so a captured version 2 segment still replays onto its own member.
   */
  private responsibilityActivityRecipientsFrom(projection: Projection, task: AgentTeamTask, actor: AgentTeamMemberId): readonly AgentTeamMemberId[] {
    const recipients = new Set<AgentTeamMemberId>()
    if (task.status === 'in_review') {
      if (projection.rulesVersion < 3) {
        const accountableHeld = this.heldTaskClaimFrom(projection, task.taskRef, task.accountable)
        recipients.add(task.accountable === AGENT_TEAM_HUMAN_MEMBER_ID || !accountableHeld ? task.accountable : AGENT_TEAM_HUMAN_MEMBER_ID)
      } else recipients.add(this.verifierOfFrom(projection, task))
    } else if (task.status === 'todo') recipients.add(task.accountable)
    recipients.delete(actor)
    return [...recipients]
  }

  private mergeResponsibilityReturn(
    tasks: readonly AgentTeamTask[],
    threads: readonly AgentTeamThread[],
    returned: { readonly tasks: readonly AgentTeamTask[]; readonly threads: readonly AgentTeamThread[] },
    rulesVersion: number,
  ): { readonly tasks: readonly AgentTeamTask[]; readonly threads: readonly AgentTeamThread[] } {
    const taskMap = new Map(tasks.map(task => [task.taskRef, task]))
    for (const task of returned.tasks) {
      // Older records copied the pre-release Task over the status computed from the remaining Claims.
      const released = taskMap.get(task.taskRef)
      taskMap.set(task.taskRef, rulesVersion >= 12 && released !== undefined
        ? Object.freeze({ ...released, accountable: task.accountable }) : task)
    }
    const threadMap = new Map(threads.map(thread => [thread.threadRef, thread]))
    for (const thread of returned.threads) threadMap.set(thread.threadRef, thread)
    return { tasks: [...taskMap.values()], threads: [...threadMap.values()] }
  }

  private *openResponsibilities(projection: Projection, memberId: AgentTeamMemberId): Iterable<AgentTeamTask> {
    for (const task of projection.tasks.values()) {
      if (task.accountable === memberId && task.resolution === 'open') yield task
    }
  }

  /**
   * The responsibility a departing Member gives back to the Human, one transfer per open Task.
   * `keepWhenStillMember` is the owner-grant question: losing the grant is not leaving the Project, so a Member
   * that still takes part keeps its Tasks, and only the Member whose participation ends hands them back.
   */
  private accountabilityReturnsFrom(projection: Projection, memberId: AgentTeamMemberId, sequence: number,
    projectRefs?: ReadonlySet<AgentTeamProjectRef>, keepWhenStillMember: boolean = false): {
    readonly transfers: readonly AgentTeamTaskActivity[]
    readonly tasks: readonly AgentTeamTask[]
    readonly threads: readonly AgentTeamThread[]
    readonly markers: readonly AgentTeamActivityMarker[]
  } {
    const transfers: AgentTeamTaskActivity[] = []
    const tasks: AgentTeamTask[] = []
    const threads: AgentTeamThread[] = []
    const markers: AgentTeamActivityMarker[] = []
    for (const task of this.openResponsibilities(projection, memberId)) {
      if (projectRefs !== undefined && !projectRefs.has(task.projectRef)) continue
      if (keepWhenStillMember && this.takesPartInProjectFrom(projection, task.projectRef, memberId, true)) continue
      const activity: AgentTeamTaskActivity = Object.freeze({ activityRef: this.ref('activity'), kind: 'transfer', taskRef: task.taskRef,
        threadRef: task.threadRef, actor: AGENT_TEAM_HUMAN_MEMBER_ID, from: memberId, to: AGENT_TEAM_HUMAN_MEMBER_ID, sequence })
      transfers.push(activity)
      tasks.push(Object.freeze({ ...task, accountable: AGENT_TEAM_HUMAN_MEMBER_ID }))
      threads.push(Object.freeze({ ...projection.threads.get(task.threadRef)!, revision: sequence }))
      markers.push(Object.freeze({ memberId: AGENT_TEAM_HUMAN_MEMBER_ID, threadRef: task.threadRef, activityRef: activity.activityRef, sequence }))
    }
    return { transfers, tasks, threads, markers }
  }

  private responsibilityInboxDeltaFrom(projection: Projection, task: AgentTeamTask, activity: AgentTeamTaskActivity,
    actor: AgentTeamMemberId, follow: boolean = false): AgentTeamInboxDelta {
    const recipients = new Set(this.responsibilityActivityRecipientsFrom(projection, task, actor))
    for (const attention of projection.attention.values()) {
      if (attention.threadRef === task.threadRef && attention.memberId !== actor) recipients.add(attention.memberId)
    }
    const attention = follow && task.accountable !== actor && !this.isFollowingFrom(projection, task.threadRef, task.accountable)
      ? [this.startAttention(task.accountable, task.threadRef, activity.sequence, 'accountable')] : []
    return this.inboxDelta(attention, [], [], [], [...recipients].map(memberId => Object.freeze({ memberId, threadRef: task.threadRef, activityRef: activity.activityRef, sequence: activity.sequence })))
  }

  private inboxDeltaForTaskResponsibility(projection: Projection, task: AgentTeamTask, activity: AgentTeamTaskActivity,
    anchor: AgentTeamMessage, mentions: readonly AgentTeamMemberId[] = []): AgentTeamInboxDelta {
    const attention = [this.startAttention(anchor.sender, task.threadRef, activity.sequence, 'thread-author')]
    if (task.accountable !== anchor.sender && !this.isFollowingFrom(projection, task.threadRef, task.accountable)) attention.push(this.startAttention(task.accountable, task.threadRef, activity.sequence, 'accountable'))
    const markers = mentions.map(memberId => Object.freeze({ memberId, threadRef: task.threadRef, messageRef: anchor.messageRef, sequence: activity.sequence }))
    const responsible = task.accountable === anchor.sender ? [] : [Object.freeze({ memberId: task.accountable, threadRef: task.threadRef, activityRef: activity.activityRef, sequence: activity.sequence })]
    return this.inboxDelta(attention, [], markers, [], responsible)
  }

  private requireProjectOwnerActor(actor: AgentTeamActor, projectRef: AgentTeamProjectRef): void {
    if (actor.kind === 'host') throw new Error(`a subscription write needs a Human or Agent Member actor (project_owner_required) — ${recoveryFor('project_owner_required').sentence({ projectRef })}`)
    if (actor.kind === 'member' && !this.isProjectOwnerFrom(this.state, projectRef, actor.memberId)) {
      throw new Error(`Only a Project owner can do this in Project '${projectRef}' (project_owner_required) — ${recoveryFor('project_owner_required').sentence({ projectRef })}`)
    }
  }

  /** The Human owns every Project; an Agent owns it from its grant until the grant ends. */
  private isProjectOwnerFrom(projection: Projection, projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId): boolean {
    if (memberId === AGENT_TEAM_HUMAN_MEMBER_ID) return projection.projects.has(projectRef)
    return projection.owners.get(projectRef)?.has(memberId) === true
  }

  private mainSourcesFrom(projection: Projection, projectRef: AgentTeamProjectRef): readonly MainSource[] {
    return projection.mainSourcesByProject.get(projectRef) ?? []
  }

  private mainHeadFrom(projection: Projection, projectRef: AgentTeamProjectRef): number {
    const sources = this.mainSourcesFrom(projection, projectRef)
    for (let index = sources.length - 1; index >= 0; index -= 1) {
      const source = sources[index]!
      if (source.kind !== 'thread' || source.hidden !== true) return source.sequence
    }
    return 0
  }

  private mainProducerFrom(projection: Projection, source: MainSource): AgentTeamMemberId | undefined {
    if (source.kind === 'message') return source.message.sender
    if (source.kind === 'activity') return source.activity.actor
    // A published event belongs to a script, not to the Member who created the subscription.
    if (source.kind === 'subscription-event') return undefined
    return projection.anchorByThread.get(source.threadRef)?.sender
  }

  /**
   * One reader's unread Main stream, oldest first. Ordinary unread comes from the
   * reader's own Main stream Attention: whatever the stream holds after that
   * period's read watermark, minus what the reader produced. There is no
   * identity-derived ordinary unread, so a reader who does not follow the Main
   * stream has markers alone — exactly as a Thread reader who does not follow it.
   * Task cards and earlier-version Thread anchors are never unread.
   */
  private mainUnreadFrom(projection: Projection, memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef): readonly MainUnreadItem[] {
    const found = new Map<number, MainUnreadItem>()
    const attention = this.mainAttentionForFrom(projection, memberId, projectRef)
    if (attention !== undefined) {
      const floor = attention.readThroughSequence
      const sources = this.mainSourcesFrom(projection, projectRef)
      for (let index = sources.length - 1; index >= 0 && sources[index]!.sequence > floor; index -= 1) {
        const source = sources[index]!
        if (source.kind === 'thread' && !source.unreadable) continue
        // A published event is addressed intelligence, not Project news: it
        // stays on the timeline for every reader (the stream remains auditable)
        // and only its recipients' markers may interrupt anyone.
        if (source.kind === 'subscription-event') continue
        if (this.mainProducerFrom(projection, source) === memberId) continue
        found.set(source.sequence, { source, ordinary: true, direct: false })
      }
    }
    for (const marker of projection.mainMarkersByMember.get(memberId)?.get(projectRef) ?? []) {
      const source = projection.mainSourceByRef.get(mainMarkerSourceRef(marker))
      if (source !== undefined) found.set(source.sequence, { source, ordinary: found.get(source.sequence)?.ordinary ?? false, direct: true })
    }
    return Object.freeze([...found.values()].sort((left, right) => left.source.sequence - right.source.sequence))
  }

  private mainStandingFrom(projection: Projection, memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef): AgentTeamMainStreamStanding {
    const unread = this.mainUnreadFrom(projection, memberId, projectRef)
    return Object.freeze({ following: this.isFollowingMainFrom(projection, projectRef, memberId),
      head: this.mainHeadFrom(projection, projectRef), unreadCount: unread.length,
      directCount: unread.filter(item => item.direct).length,
      markers: Object.freeze([...projection.mainMarkersByMember.get(memberId)?.get(projectRef) ?? []]) })
  }

  /**
   * Standing as it will read once a Main stream read through `readThrough`
   * commits, derived without materializing the committed delta. Only this
   * reader's ordinary unread and markers up to the bound can change.
   */
  private mainStandingAfterRead(memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef, readThrough: number): AgentTeamMainStreamStanding {
    const remaining = this.mainUnreadFrom(this.state, memberId, projectRef).filter(item => item.source.sequence > readThrough)
    return Object.freeze({ following: this.isFollowingMainFrom(this.state, projectRef, memberId),
      head: this.mainHeadFrom(this.state, projectRef), unreadCount: remaining.length,
      directCount: remaining.filter(item => item.direct).length,
      markers: Object.freeze([...this.state.mainMarkersByMember.get(memberId)?.get(projectRef) ?? []]
        .filter(marker => marker.sequence > readThrough)) })
  }

  /**
   * The only legal durable result of reading through `readThrough`: the markers it consumes, and whether the
   * reader's own Main stream Attention watermark moves. The watermark itself is replayed from the operation,
   * so the delta carries the Attention row and the markers alone.
   */
  private prepareMainReadFrom(projection: Projection, memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef, readThrough: number): {
    readonly advances: boolean
    readonly consumed: readonly AgentTeamMainMarker[]
    readonly inbox: AgentTeamInboxDelta
  } {
    const unread = this.mainUnreadFrom(projection, memberId, projectRef)
    const attention = this.mainAttentionForFrom(projection, memberId, projectRef)
    const advances = attention !== undefined && readThrough > attention.readThroughSequence
      && unread.some(item => item.ordinary && item.source.sequence <= readThrough)
    const consumed = Object.freeze((projection.mainMarkersByMember.get(memberId)?.get(projectRef) ?? []).filter(marker => marker.sequence <= readThrough))
    // The Human's Attention is derived rather than stored, so its read advances
    // the stored watermark instead of a delta row; every other Member's row is
    // carried by the delta so replay re-derives the same standing.
    const inbox = memberId === AGENT_TEAM_HUMAN_MEMBER_ID
      ? this.inboxDelta([], [], [], [], [], [], [], consumed)
      : advances && attention !== undefined
        ? this.inboxDelta([], [], [], [], [], [], [], consumed, [], [], [Object.freeze({ ...attention, readThroughSequence: readThrough })])
        : this.inboxDelta([], [], [], [], [], [], [], consumed)
    return Object.freeze({ advances, consumed, inbox })
  }

  /**
   * A receipt dev builds of this train wrote while a published event still
   * counted as Project news: that event alone advanced the reader's watermark.
   * The current model gives a marker-only read no watermark to move, so the
   * stored receipt is the one this build derives plus the standing row the old
   * model moved. Only that exact shape is accepted, and it replays as written —
   * the records after it were written against the watermark it set.
   */
  private isLegacySubscriptionEventReadAdvance(projection: Projection, memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef,
    readThrough: number, inbox: AgentTeamInboxDelta, expected: { readonly advances: boolean; readonly consumed: readonly AgentTeamMainMarker[] }): boolean {
    // The Human's standing is derived rather than stored, so only a Member's receipt can carry the row.
    if (memberId === AGENT_TEAM_HUMAN_MEMBER_ID || expected.advances) return false
    const advanced = inbox.mainAttention?.set ?? []
    if (advanced.length !== 1 || (inbox.mainAttention?.removed.length ?? 0) !== 0) return false
    const attention = this.mainAttentionForFrom(projection, memberId, projectRef)
    if (attention === undefined || readThrough <= attention.readThroughSequence) return false
    // The row is this reader's own standing moved to this read, and nothing else.
    if (!isDeepStrictEqual(advanced[0], { ...attention, readThroughSequence: readThrough })) return false
    // Only an event could have advanced it: every other source in the window is
    // ordinary unread, which this build would advance on too.
    const eventAdvanced = this.mainSourcesFrom(projection, projectRef).some(source => source.kind === 'subscription-event'
      && source.sequence > attention.readThroughSequence && source.sequence <= readThrough)
    if (!eventAdvanced) return false
    return isDeepStrictEqual(inbox, this.inboxDelta([], [], [], [], [], [], [], expected.consumed, [], [], advanced))
  }

  /** The newest page through `readThrough` a read answers with, plus any older entry whose marker the read consumes, so no marker is cleared unseen. */
  private mainReadPage(memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef, consumed: readonly AgentTeamMainMarker[], readThrough: number): readonly AgentTeamMainTimelineEntry[] {
    const sources = this.mainSourcesFrom(this.state, projectRef)
      .filter(source => source.sequence <= readThrough && (source.kind !== 'thread' || source.hidden !== true))
    const marked = new Set(consumed.map(marker => this.state.mainSourceByRef.get(mainMarkerSourceRef(marker))?.sequence))
    const page = sources.filter((source, index) => index >= sources.length - MAIN_READ_PAGE_SIZE || marked.has(source.sequence))
    return this.mainEntries(page, this.mainUnreadFrom(this.state, memberId, projectRef))
  }

  private mainReadResult(memberId: AgentTeamMemberId, projectRef: AgentTeamProjectRef, readThrough: number,
    consumed: readonly AgentTeamMainMarker[], receipt?: AgentTeamOperationReceipt): AgentTeamMainStreamReadResult {
    return Object.freeze({ ...(receipt === undefined ? {} : { receipt }), projectRef, readThroughSequence: readThrough,
      entries: this.mainReadPage(memberId, projectRef, consumed, readThrough), consumedMarkers: consumed,
      standing: this.mainStandingFrom(this.state, memberId, projectRef) })
  }

  private mainEntries(sources: readonly MainSource[], unread: readonly MainUnreadItem[]): readonly AgentTeamMainTimelineEntry[] {
    const flags = new Map(unread.map(item => [item.source.sequence, item.direct]))
    return Object.freeze(sources.map(source => this.mainEntry(source, flags.has(source.sequence), flags.get(source.sequence) === true)))
  }

  private taskMainSource(projection: Projection, projectRef: AgentTeamProjectRef, ref: AgentTeamTaskMainRef) {
    const source = projection.mainSourceByRef.get(ref)
    if (source?.kind === 'message' && source.message.projectRef === projectRef) return source
    if (source?.kind === 'subscription-event' && source.published.projectRef === projectRef) return source
    throw new Error(`source '${ref}' must be a Main message or published event in the Task's Project`)
  }

  private validateMainSources(projection: Projection, projectRef: AgentTeamProjectRef, refs: readonly AgentTeamTaskMainRef[]): void {
    if (!Array.isArray(refs) || new Set(refs).size !== refs.length) throw new Error('sourceMainRefs must be a list of distinct Main refs')
    if (refs.length && projection.rulesVersion < 11) throw new Error('Main sources require rules version 11')
    for (const ref of refs) this.taskMainSource(projection, projectRef, ref)
  }

  private taskSources(task: AgentTeamTask): readonly AgentTeamTaskSource[] {
    const sources: AgentTeamTaskSource[] = []
    for (const ref of task.sourceThreadRefs) {
      const anchor = this.threadAnchor(ref)
      const taskRef = this.state.threads.get(ref)?.taskRef
      sources.push({ kind: 'thread', ref, sequence: anchor.sequence, preview: boundedOpeningLine(anchor.body, GIST_SOURCE_MAX_CHARACTERS),
        ...(taskRef === undefined ? {} : { taskRef }) })
    }
    for (const ref of task.sourceMainRefs ?? []) {
      const source = this.taskMainSource(this.state, task.projectRef, ref)
      const body = source.kind === 'message' ? source.message.body : source.published.event.title
      sources.push({ kind: source.kind, ref, sequence: source.sequence, preview: boundedOpeningLine(body, GIST_SOURCE_MAX_CHARACTERS) })
    }
    return Object.freeze(sources)
  }

  private mainSourceCards(ref: AgentTeamTaskMainRef) {
    return this.state.tasksBySource.has(ref) ? { taskCards: this.derivedTaskCards(ref) } : {}
  }

  private mainEntry(source: MainSource, unread: boolean, direct: boolean): AgentTeamMainTimelineEntry {
    if (source.kind === 'subscription-event') {
      return Object.freeze({ kind: 'subscription-event', sequence: source.sequence, occurredAt: source.published.occurredAt, unread, direct, event: source.published,
        ...this.mainSourceCards(source.published.eventRef) })
    }
    if (source.kind === 'activity') {
      return Object.freeze({ kind: 'activity', sequence: source.sequence, occurredAt: source.activity.occurredAt, unread, direct, activity: source.activity })
    }
    if (source.kind === 'thread') {
      const card = this.mainThreadCard(source.threadRef)
      return Object.freeze({ kind: 'thread-card', sequence: source.sequence, occurredAt: card.anchor.occurredAt, unread, direct, card })
    }
    const parentRef = source.message.replyToMessageRef
    const parent = parentRef === undefined ? undefined : this.state.mainSourceByRef.get(parentRef)
    const replyTo = parent?.kind === 'message'
      ? Object.freeze({ sender: this.printableSender(parent.message.sender), excerpt: boundedOpeningLine(parent.message.body, GIST_SOURCE_MAX_CHARACTERS) })
      : undefined
    return Object.freeze({ kind: 'message', sequence: source.sequence, occurredAt: source.message.occurredAt, unread, direct,
      ...this.mainSourceCards(source.message.messageRef),
      message: source.message, mentions: this.state.mentionsByMessage.get(source.message.messageRef) ?? [],
      ...(replyTo === undefined ? {} : { replyTo }) })
  }

  /** A card is the current state of its Thread, rebuilt on every read; it keeps no copy of the Thread's progress. */
  private mainThreadCard(threadRef: AgentTeamThreadRef): AgentTeamMainThreadCard {
    const thread = this.state.threads.get(threadRef)!
    const anchor = this.threadAnchor(threadRef)
    const facts = this.threadFacts(threadRef)
    const writers: AgentTeamMemberId[] = []
    let replyCount = 0
    for (const fact of facts) {
      if (fact.kind !== 'message') continue
      if (fact.message.messageRef !== anchor.messageRef) replyCount += 1
      if (!writers.includes(fact.message.sender)) writers.push(fact.message.sender)
    }
    const newest = facts.at(-1)!
    const task = thread.taskRef === undefined ? undefined : this.state.tasks.get(thread.taskRef)
    const reviewRecipient = task && this.reviewRecipient(task)
    return Object.freeze({
      threadRef, anchor: Object.freeze({ messageRef: anchor.messageRef, sender: anchor.sender,
        preview: boundedOpeningLine(anchor.body, GIST_SOURCE_MAX_CHARACTERS), sequence: anchor.sequence, occurredAt: anchor.occurredAt }),
      ...(task === undefined ? {} : { task: Object.freeze({ taskRef: task.taskRef, taskNumber: this.state.taskNumberByTask.get(task.taskRef) ?? 0,
        status: task.status, resolution: task.resolution, accountable: task.accountable, liveClaimOwners: this.liveClaimOwners(task),
        ...(reviewRecipient === undefined ? {} : { reviewRecipient }) }) }),
      replyCount, participants: Object.freeze(writers.map(memberId => this.memberActor(memberId))),
      newestSequence: newest.sequence, newestOccurredAt: newest.occurredAt, newestActor: this.inboxActorFor(newest),
    })
  }

  private printableSender(memberId: AgentTeamMemberId): string {
    return memberId === AGENT_TEAM_HUMAN_MEMBER_ID ? AGENT_TEAM_HUMAN_HANDLE : this.state.members.get(memberId)?.handle ?? memberId
  }

  private mainUnreadRequired(projectRef: AgentTeamProjectRef, unread: readonly MainUnreadItem[]): AgentTeamMainUnreadRequired {
    return Object.freeze({ kind: 'main_unread_required', projectRef, unreadCount: unread.length,
      directCount: unread.filter(item => item.direct).length, head: this.mainHeadFrom(this.state, projectRef),
      entries: this.mainEntries(unread.slice(-MAIN_READ_PAGE_SIZE).map(item => item.source), unread) })
  }

  /** The Agent whose ownership changed learns of it through a Main stream marker. */
  private ownerActivityInboxDelta(activity: AgentTeamOwnerActivity): AgentTeamInboxDelta {
    const marker: AgentTeamMainActivityMarker = Object.freeze({ memberId: activity.memberId, projectRef: activity.projectRef,
      activityRef: activity.activityRef, sequence: activity.sequence })
    return this.inboxDelta([], [], [], [], [], [], [marker])
  }

  private mainMessageInboxDelta(message: AgentTeamMainMessage, mentions: readonly AgentTeamMemberId[]): AgentTeamInboxDelta {
    const markers: AgentTeamMainMessageMarker[] = mentions.map(memberId => Object.freeze({ memberId, projectRef: message.projectRef,
      messageRef: message.messageRef, sequence: message.sequence }))
    return this.inboxDelta([], [], [], [], [], [], markers)
  }

  /** A Main stream reply answers a Main stream Message of the same Project; a Thread Message is never a target. */
  private requireMainReplyParent(ref: AgentTeamMessageRef | undefined, projectRef: AgentTeamProjectRef): AgentTeamMainMessage | undefined {
    if (ref === undefined) return undefined
    const source = this.state.mainSourceByRef.get(ref)
    if (source?.kind === 'message') {
      if (source.message.projectRef !== projectRef) throw new Error(`reply target '${ref}' belongs to another Project`)
      return source.message
    }
    const reason = this.state.messagesByRef.has(ref) ? 'is a Thread Message, and the Main stream answers only Main stream Messages'
      : `is not a recorded Message${this.unknownRefHint(ref, 'message', 'Message')}`
    throw new Error(`reply target '${ref}' ${reason} — ${recoveryFor('reply_target_unknown').sentence({ refused: `'${ref}'` })}`)
  }

  private mainPostResult(operation: AgentTeamMainMessagePostedOperation): AgentTeamPostMainMessageCommittedResult {
    return Object.freeze({ kind: 'committed', receipt: this.receipt(operation), message: operation.data.message,
      markers: operation.data.inbox.mainMarkers?.added ?? [] })
  }

  private startThreadResult(operation: AgentTeamThreadStartedOperation): AgentTeamStartThreadResult {
    return Object.freeze({ kind: 'committed', receipt: this.receipt(operation), message: operation.data.anchor,
      ...(operation.data.task === undefined ? {} : { task: operation.data.task }), thread: operation.data.thread,
      attention: operation.data.inbox.attention.set, directMarkers: operation.data.inbox.directMarkers.added })
  }

  private assertSameMainMessage(operation: AgentTeamOperation, request: AgentTeamAuthorizedPostMainMessageRequest, recipients: readonly AgentTeamMemberId[]): asserts operation is AgentTeamMainMessagePostedOperation {
    if (operation.kind !== 'team/main-message-posted' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.message.projectRef !== request.projectRef
      || operation.data.message.body !== request.body.trim() || !this.sameList(operation.data.mentions, recipients)
      || operation.data.message.replyToMessageRef !== request.replyToMessageRef
      || !this.sameList(operation.data.message.attachments?.map(attachment => attachment.attachmentId) ?? [],
        request.resolvedAttachments?.map(attachment => attachment.attachmentId) ?? [])) this.throwRequestCollision(request.requestId)
  }

  private assertSameThreadStart(operation: AgentTeamOperation, request: AgentTeamAuthorizedStartThreadRequest, recipients: readonly AgentTeamMemberId[]): asserts operation is AgentTeamThreadStartedOperation {
    if (operation.kind !== 'team/thread-started' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.projectRef !== request.projectRef
      || operation.data.kind !== request.kind || operation.data.anchor.body !== request.body.trim()
      || (operation.data.task?.accountable ?? undefined) !== (request.kind === 'task' ? request.accountable ?? (request.actor.kind === 'member' ? request.actor.memberId : AGENT_TEAM_HUMAN_MEMBER_ID) : undefined)
      || !this.sameList(operation.data.task?.sourceMainRefs ?? [], request.sourceMainRefs ?? [])
      || !this.sameList(operation.data.task?.sourceThreadRefs ?? [], request.kind === 'task' ? request.sourceThreadRefs ?? [] : [])
      || !this.sameList(operation.data.mentions, recipients)
      || !this.sameList(operation.data.anchor.attachments?.map(attachment => attachment.attachmentId) ?? [],
        request.resolvedAttachments?.map(attachment => attachment.attachmentId) ?? [])) this.throwRequestCollision(request.requestId)
  }

  private assertSameMainRead(operation: AgentTeamOperation, request: AgentTeamAuthorizedMainStreamReadRequest, projectRef: AgentTeamProjectRef): asserts operation is AgentTeamMainStreamReadOperation {
    if (operation.kind !== 'team/main-stream-read' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.projectRef !== projectRef
      || (request.readThroughSequence !== undefined && operation.data.readThroughSequence !== request.readThroughSequence)) this.throwRequestCollision(request.requestId)
  }

  private unreadRequired(task: AgentTeamTask | undefined, thread: AgentTeamThread, unread: readonly AgentTeamThreadReadFact[]): AgentTeamUnreadRequired {
    return Object.freeze({ kind: 'unread_required', ...(task === undefined ? {} : { taskRef: task.taskRef }), threadRef: thread.threadRef,
      revision: thread.revision, unreadCount: unread.length, directCount: unread.filter(item => item.direct).length,
      facts: unread })
  }

  private staleRevision(actorMemberId: AgentTeamMemberId, task: AgentTeamTask | undefined, thread: AgentTeamThread, expectedRevision: number): AgentTeamStaleRevision {
    const relation = this.revisionRelationTo(thread, expectedRevision)
    const staleTokenKind = relation === 'reached' ? undefined : relation === 'known-absent' ? 'unrecognized' : 'unknown'
    return Object.freeze({ kind: 'stale_revision', ...(task === undefined ? {} : { taskRef: task.taskRef }), threadRef: thread.threadRef,
      expectedRevision, revision: thread.revision,
      ...(staleTokenKind === undefined ? {} : { staleTokenKind }),
      facts: this.factsAfter(actorMemberId, thread.threadRef, expectedRevision) })
  }

  /**
   * How the token a stale writer used relates to this Thread's revisions.
   *
   * `before-first-fact` is a token from before this Thread existed — the writer
   * may simply have read it a moment too early. `known-absent` is a token this
   * Thread's revisions skipped over: the writer copied it from another Thread or
   * invented it, so the way out names that instead of pointing at facts that
   * were never missed. `reached` means the revision really was a point this
   * Thread passed, so the write is a plain race.
   */
  private revisionRelationTo(thread: AgentTeamThread, expectedRevision: number): 'before-first-fact' | 'known-absent' | 'reached' {
    const facts = this.threadFactsFrom(this.state, thread.threadRef)
    const first = facts[0]?.sequence
    if (first === undefined || expectedRevision < first) return 'before-first-fact'
    return facts.some(fact => fact.sequence === expectedRevision) ? 'reached' : 'known-absent'
  }

  /**
   * The facts committed strictly after `sequence` — the increment a stale
   * writer never saw. `unread_required` already carries its own batch through
   * `unreadFor`; this is the revision gate's equivalent, where the missed
   * facts are simply those past the obsolete token. `unread` is true by
   * construction (the writer's token predates them) and `direct` resolves
   * through the same marker lookup a read uses, so the two surfaces can never
   * disagree about which facts were aimed at this reader.
   */
  private factsAfter(memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef, sequence: number): readonly AgentTeamThreadReadFact[] {
    const projection = this.state
    const result: AgentTeamThreadReadFact[] = []
    for (const fact of this.threadFactsFrom(projection, threadRef)) {
      if (fact.sequence <= sequence) continue
      result.push(this.readFactFrom(projection, memberId, fact, true))
    }
    return Object.freeze(result)
  }

  /**
   * Assemble the departure snapshot every releasing entry persists. The four
   * entries differ in scope (which Claims release, whose Attention and markers
   * clear), in the shape of their release Activities (per owner and Thread for a
   * Project, one per Thread for a Member), and in the responsibility-return
   * range; those differences are arguments here, not branches in the callers.
   *
   * Pure by contract: it reads the live projection through the existing helpers
   * and returns a frozen snapshot. It never writes a table, never advances the
   * projection, and never mints an operation — each entry still owns its
   * operation kind, its primary entity's state change, and the membership
   * difference that makes archive a hidden state and remove a real departure.
   */
  private buildReleaseSnapshot(input: {
    /** Claims this entry releases, already filtered by scope. */
    readonly claims: readonly AgentTeamClaim[]
    /** Claims projected as released, so a Task's status derives from the post-release set. */
    readonly projected: ReadonlyMap<AgentTeamClaimRef, AgentTeamClaim>
    /** Release Activities, already grouped and ordered the way this entry writes them. */
    readonly activities: readonly AgentTeamClaimsReleasedActivity[]
    /** The Member whose open Tasks return to the Human; `undefined` validates every owner, which is what archiving a Project releases. */
    readonly memberId: AgentTeamMemberId | undefined
    /** Project scoping the responsibility return; `undefined` searches every Project. */
    readonly projectRefs: ReadonlySet<AgentTeamProjectRef> | undefined
    readonly sequence: number
    /** Attention and marker cleanup for the departing scope. */
    readonly cleanup: AgentTeamInboxDelta
  }): AgentTeamReleaseSnapshot {
    const returned = this.accountabilityReturnsForCleanup(this.state, input.memberId, input.sequence, input.projectRefs)
    const { tasks, threads } = this.mergeResponsibilityReturn(
      this.tasksForClaims(input.claims, input.projected),
      this.threadsForActivities(input.activities),
      returned,
      this.state.rulesVersion,
    )
    // The responsibility return carries its own activity markers, so they are
    // the only ones added here; every other bucket is the entry's own cleanup.
    const inbox = this.inboxDelta([], input.cleanup.attention.removed, [], input.cleanup.directMarkers.removed,
      returned.markers, input.cleanup.activityMarkers.removed, [], input.cleanup.mainMarkers?.removed ?? [],
      [], input.cleanup.reminderMarkers?.removed ?? [])
    // The caller's array is copied, not frozen in place: the snapshot is what the
    // operation data and the released result both hand out, so the copy is what
    // keeps a caller from editing committed Claim records through the array it
    // passed in. Every other bucket is already built here from frozen parts.
    return Object.freeze({
      claims: Object.freeze([...input.claims]),
      activities: input.activities,
      transfers: returned.transfers,
      tasks,
      threads,
      inbox,
    })
  }

  private releaseSummaries(
    claims: readonly AgentTeamClaim[],
    actor: AgentTeamMemberId,
    sequence: number,
  ): readonly AgentTeamClaimsReleasedActivity[] {
    const byThread = new Map<AgentTeamThreadRef, AgentTeamClaim[]>()
    for (const claim of claims) {
      const grouped = byThread.get(claim.threadRef) ?? []
      grouped.push(claim)
      byThread.set(claim.threadRef, grouped)
    }
    return Object.freeze([...byThread.entries()].map(([threadRef, grouped]) => Object.freeze({ activityRef: this.ref('activity'),
      kind: 'claims_released' as const, taskRef: grouped[0]!.taskRef, threadRef, actor, sequence,
      claimRefs: Object.freeze(grouped.map(claim => claim.claimRef).sort()) })))
  }

  private threadsForActivities(activities: readonly AgentTeamClaimsReleasedActivity[]): readonly AgentTeamThread[] {
    return Object.freeze(activities.map(activity => Object.freeze({ ...this.requireThread(activity.threadRef), revision: activity.sequence })))
  }

  private claimsForTask(taskRef: AgentTeamTaskRef): readonly AgentTeamClaim[] {
    return this.claimsForTaskFrom(this.state, taskRef)
  }

  private claimsForTaskFrom(projection: Projection, taskRef: AgentTeamTaskRef): readonly AgentTeamClaim[] {
    return Object.freeze([...(projection.claimsByTask.get(taskRef) ?? [])])
  }

  private claimsForVisibleTasks(tasks: readonly AgentTeamTask[]): readonly AgentTeamClaim[] {
    return Object.freeze(tasks.flatMap(task => [...(this.state.claimsByTask.get(task.taskRef) ?? [])]))
  }

  private tasksForClaims(claims: readonly AgentTeamClaim[], projected: ReadonlyMap<AgentTeamClaimRef, AgentTeamClaim>): readonly AgentTeamTask[] {
    return Object.freeze([...new Set(claims.map(claim => claim.taskRef))].map(taskRef => {
      const task = this.state.tasks.get(taskRef)!
      return Object.freeze({ ...task, status: this.deriveResolvedTaskStatus(task, projected.values()) })
    }))
  }

  /** Resolve one Task's Thread for a workspace-authorized actor; Member actors must belong to the Task's Project. */
  private threadForActor(actor: AgentTeamHumanActor | AgentTeamMemberActor, workspaceId: WorkspaceId, taskRef: AgentTeamTaskRef,
    access: 'read' | 'write' = 'write'): { readonly task: AgentTeamTask; readonly thread: AgentTeamThread } {
    const task = this.requireTask(workspaceId, taskRef)
    const thread = this.requireThread(task.threadRef)
    this.assertThreadProjectActive(task.projectRef)
    if (this.state.rulesVersion >= 2) {
      if (access === 'read') this.requireProjectReadActor(actor, task.projectRef)
      else this.requireProjectWriteActor(actor, task.projectRef)
    } else if (actor.kind === 'member') this.requireMemberProject(this.requireMember(actor.memberId), task.projectRef)
    return { task, thread }
  }

  /**
   * Business outcomes that defer a thread write: unread work first, then a
   * stale revision.
   *
   * The unread gate has a second chance before it refuses: when every unread
   * fact is already on this Member's model-visible surface in full, the model
   * has genuinely read the content, and refusing the write would buy nothing
   * but a round-trip. That exemption writes no ledger state — no watermark
   * advance, no marker consumed — it only declines to refuse this one write,
   * so the durable "has this been read" answer stays exactly what it was.
   */
  private deferredThreadWrite(actorMemberId: AgentTeamMemberId, task: AgentTeamTask | undefined, thread: AgentTeamThread, baseRevision: number): AgentTeamUnreadRequired | AgentTeamStaleRevision | undefined {
    const unread = this.unreadFor(actorMemberId, thread.threadRef)
    if (unread.length > 0 && !this.visibleSurfaceExempts(actorMemberId, unread, thread.threadRef)) return this.unreadRequired(task, thread, unread)
    if (baseRevision !== thread.revision) return this.staleRevision(actorMemberId, task, thread, baseRevision)
    return undefined
  }

  /**
   * Whether every unread fact is already on this Member's visible surface.
   * Fail-closed in every direction: an absent probe, an empty answer, or one
   * fact the surface cannot show means the write is not exempt. The probe is
   * the Host's, because the surface is runtime state the ledger never holds.
   */
  private visibleSurfaceExempts(memberId: AgentTeamMemberId, unread: readonly AgentTeamThreadReadFact[], threadRef: AgentTeamThreadRef): boolean {
    const probe = this.areFactsVisible
    if (probe === undefined) return false
    return probe(memberId, unread, threadRef)
  }

  /** Commit projections shared by the Message-sent and Thread-replied results. */
  private committedMessageResult(operation: AgentTeamThreadRepliedOperation, undelivered: readonly AgentTeamMemberId[] = []) {
    return { kind: 'committed' as const, receipt: this.receipt(operation), message: operation.data.message,
      ...(operation.data.task === undefined ? {} : { task: operation.data.task }), thread: operation.data.thread, attention: operation.data.inbox.attention.set,
      directMarkers: operation.data.inbox.directMarkers.added,
      ...(undelivered.length === 0 ? {} : { undeliveredMentions: undelivered }) }
  }

  private threadAnchor(threadRef: AgentTeamThreadRef): AgentTeamMessage {
    return this.threadAnchorFrom(this.state, threadRef)
  }

  private threadAnchorFrom(projection: Projection, threadRef: AgentTeamThreadRef): AgentTeamMessage {
    const anchor = projection.anchorByThread.get(threadRef)
    if (anchor === undefined) throw new Error(`Thread '${threadRef}' has no anchor Message`)
    return anchor
  }

  private threadFactKey(fact: AgentTeamThreadFact): string {
    return fact.kind === 'message' ? `message:${fact.message.messageRef}` : `activity:${fact.activity.activityRef}`
  }

  /**
   * Display numbers for Tasks: one counter per home Project, in creation
   * order. This is the single numbering authority — Project cards, Thread
   * headings, cross-project ref resolution, and inbox renders all show the
   * ordinal the Task holds inside its own Project. The ordinals are derived
   * at replay time (`taskNumberByTask`); this read only filters them to one
   * Workspace.
   */
  private taskNumbers(workspaceId: WorkspaceId): Map<AgentTeamTaskRef, number> {
    const numbers = new Map<AgentTeamTaskRef, number>()
    for (const [taskRef, taskNumber] of this.state.taskNumberByTask) {
      const task = this.state.tasks.get(taskRef)
      if (task === undefined || this.state.projects.get(task.projectRef)?.workspaceId !== workspaceId) continue
      numbers.set(taskRef, taskNumber)
    }
    return numbers
  }

  private hasActiveClaim(memberId: AgentTeamMemberId, taskRef: AgentTeamTaskRef): boolean {
    return this.hasActiveClaimFrom(this.state, memberId, taskRef)
  }

  private hasActiveClaimFrom(projection: Projection, memberId: AgentTeamMemberId, taskRef: AgentTeamTaskRef): boolean {
    const claims = projection.claimsByTask.get(taskRef)
    if (claims === undefined) return false
    for (const claim of claims) {
      if (claim.owner === memberId && claim.state === 'active') return true
    }
    return false
  }

  private deriveResolvedTaskStatus(task: Pick<AgentTeamTask, 'taskRef' | 'resolution'>, claims: Iterable<AgentTeamClaim>): AgentTeamTask['status'] {
    return task.resolution === 'accepted' ? 'done' : task.resolution === 'closed' ? 'closed' : this.deriveTaskStatus(task.taskRef, claims)
  }

  private deriveTaskStatus(taskRef: AgentTeamTaskRef, claims: Iterable<AgentTeamClaim>): AgentTeamTask['status'] {
    let hasDone = false
    for (const claim of claims) {
      if (claim.taskRef !== taskRef) continue
      if (claim.state === 'active') return 'in_progress'
      if (claim.state === 'done') hasDone = true
    }
    return hasDone ? 'in_review' : 'todo'
  }

  private setMemberState(request: AgentTeamAuthorizedSetMemberStateRequest, state: 'enabled' | 'suspended', options?: { readonly authorize?: () => void }): Promise<AgentTeamLedgerResult<AgentTeamDurableMemberResult>> {
    return this.enqueue(async () => {
      const existing = this.state.byRequest.get(request.requestId)
      if (existing !== undefined) {
        this.assertSameMemberState(existing, request, state)
        return this.resolved(this.memberResult(existing))
      }
      options?.authorize?.()
      this.assertHumanActor(request.actor)
      const member = this.requireMember(request.memberId)
      const prior = state === 'suspended' ? 'enabled' : 'suspended'
      if (member.state !== prior) throw new Error(`Agent Member '${member.memberId}' is already ${member.state}`)
      const next = Object.freeze({ ...member, state })
      const operation: AgentTeamMemberSuspendedOperation | AgentTeamMemberResumedOperation = state === 'suspended'
        ? Object.freeze({ ...this.operationBase(request, this.nextSequence()), kind: 'team/member-suspended', data: Object.freeze({ member: next }) })
        : Object.freeze({ ...this.operationBase(request, this.nextSequence()), kind: 'team/member-resumed', data: Object.freeze({ member: next }) })
      return this.commitOperation(operation, () => this.memberResult(operation))
    })
  }

  private assertActorForWorkspace(actor: AgentTeamHumanActor | AgentTeamMemberActor, workspaceId: WorkspaceId): AgentTeamHumanActor | AgentTeamMemberActor {
    if (actor.kind === 'human') {
      this.assertHumanActor(actor)
      return actor
    }
    const member = this.assertMemberActor(actor)
    if (!this.participatesIn(member.memberId, workspaceId)) throw new Error('Member cannot mutate another Workspace')
    return actor
  }

  private assertHumanActor(actor: AgentTeamActor): void {
    const initialization = this.initialization()
    // memberId is the durable Human authority; the handle is display-only.
    if (actor.kind !== 'human' || actor.memberId !== initialization.data.humanMemberId) {
      throw new Error('agent-team operation lacks Human authority')
    }
  }

  private assertMemberActor(actor: AgentTeamMemberActor): AgentTeamAgentMember {
    const member = this.requireMember(actor.memberId)
    if (member.state !== 'enabled' || member.handle !== actor.handle) throw new Error('agent-team operation lacks enabled Member authority')
    return member
  }

  /** Shortest accepted UUID abbreviation after the branded prefix. */
  private static readonly MIN_REF_UUID_PREFIX = 6

  private isRefAbbreviationTail(tail: string): boolean {
    return tail.length >= AgentTeamLedger.MIN_REF_UUID_PREFIX && /^[0-9a-f]+$/i.test(tail)
  }

  /**
   * Full map key for one branded ref, tolerating a unique UUID abbreviation.
   * Exact refs win; an abbreviated ref (prefix plus at least 6 hex chars,
   * hyphens ignored) resolves only when it matches exactly one key. Returns
   * undefined for unknown or ambiguous refs so lenient callers can degrade
   * without throwing.
   */
  private uniqueRefKey<TKey extends string>(map: ReadonlyMap<TKey, unknown>, ref: string, prefix: string): TKey | undefined {
    if (map.has(ref as TKey)) return ref as TKey
    const tail = ref.startsWith(`${prefix}:`) ? ref.slice(prefix.length + 1).replaceAll('-', '') : undefined
    if (tail === undefined || !this.isRefAbbreviationTail(tail)) return undefined
    const lower = tail.toLowerCase()
    const candidates = [...map.keys()].filter(key => key.slice(prefix.length + 1).replaceAll('-', '').startsWith(lower))
    return candidates.length === 1 ? candidates[0] : undefined
  }

  /** uniqueRefKey with the established unknown/ambiguous error contract and hints. */
  private requireRefKey<TKey extends string>(map: ReadonlyMap<TKey, unknown>, ref: string, prefix: string, label: string): TKey {
    const key = this.uniqueRefKey(map, ref, prefix)
    if (key !== undefined) return key
    const tail = ref.startsWith(`${prefix}:`) ? ref.slice(prefix.length + 1).replaceAll('-', '') : undefined
    if (tail !== undefined && this.isRefAbbreviationTail(tail)) {
      const lower = tail.toLowerCase()
      const candidates = [...map.keys()].filter(candidate => candidate.slice(prefix.length + 1).replaceAll('-', '').toLowerCase().startsWith(lower))
      if (candidates.length > 1) {
        throw new Error(`ambiguous ${label} ref '${ref}' matches ${candidates.map(candidate => `'${candidate}'`).join(', ')} — ${recoveryFor('ambiguous_ref').sentence({ refused: `'${ref}'` })}`)
      }
    }
    throw new Error(`unknown ${label} ref '${ref}'${this.unknownRefHint(ref, prefix, label)} — ${recoveryFor('unknown_ref').sentence({ refused: `${label} '${ref}'` })}`)
  }

  /** Agents strip the branded prefix or abbreviate UUIDs when echoing refs; point at the fix instead of a bare lookup failure. */
  private unknownRefHint(ref: string, prefix: string, label: string): string {
    if (!ref.startsWith(`${prefix}:`)) {
      return ` A ${label} ref must start with '${prefix}:'; reuse the full ref exactly as returned by Team tools ('${prefix}:${ref}').`
    }
    const tail = ref.slice(prefix.length + 1).replaceAll('-', '')
    return this.isRefAbbreviationTail(tail)
      ? ` No ${label} matches this UUID prefix; reuse the full ref exactly as returned by Team tools.`
      : ` A ${label} ref needs at least 6 hex characters after '${prefix}:', or the full ref exactly as returned by Team tools.`
  }

  private requireTask(workspaceId: WorkspaceId, taskRef: AgentTeamTaskRef): AgentTeamTask {
    const task = this.state.tasks.get(this.requireRefKey(this.state.tasks, taskRef, 'task', 'Task'))
    if (task === undefined) throw new Error(`unknown Task ref '${taskRef}'${this.unknownRefHint(taskRef, 'task', 'Task')}`)
    if (this.state.projects.get(task.projectRef)?.workspaceId !== workspaceId) throw new Error(`Task '${taskRef}' does not belong to Workspace '${workspaceId}'`)
    return task
  }

  private requireThread(threadRef: AgentTeamThreadRef): AgentTeamThread {
    const thread = this.state.threads.get(this.requireRefKey(this.state.threads, threadRef, 'thread', 'Thread'))
    if (thread === undefined) throw new Error(`unknown Thread ref '${threadRef}'${this.unknownRefHint(threadRef, 'thread', 'Thread')}`)
    return thread
  }

  private projectRefForThread(threadRef: AgentTeamThreadRef): AgentTeamProjectRef | undefined {
    return this.projectRefForThreadFrom(this.state, threadRef)
  }

  /**
   * The Project one read resolves against, or undefined when it is not on Team
   * read surfaces at all.
   *
   * Archival removes a Project and everything it owns from every read: its
   * Threads, Tasks, Claims, and Messages stop resolving, and participation ends
   * with it. This is the single definition of that rule for reads; writes use
   * `requireActiveProject`, and Thread-scoped writes `assertThreadProjectActive`.
   */
  private visibleProject(project: AgentTeamProject | undefined): AgentTeamProject | undefined {
    return project?.state === 'archived' ? undefined : project
  }

  private projectRefForThreadFrom(projection: Projection, threadRef: AgentTeamThreadRef): AgentTeamProjectRef | undefined {
    return projection.projectRefByThread.get(threadRef)
  }

  private threadContextForActor(
    actor: AgentTeamHumanActor | AgentTeamMemberActor,
    workspaceId: WorkspaceId,
    request: { threadRef?: AgentTeamThreadRef | undefined; taskRef?: AgentTeamTaskRef | undefined },
    access: 'read' | 'write' = 'write',
  ): { readonly task?: AgentTeamTask; readonly thread: AgentTeamThread; readonly projectRef: AgentTeamProjectRef } {
    const resolved = this.threadContextFrom(this.state, workspaceId, request)
    if (actor.kind === 'member') {
      if (this.state.rulesVersion >= 2) {
        if (access === 'read') this.requireProjectReadActor(actor, resolved.projectRef)
        else this.requireProjectWriteActor(actor, resolved.projectRef)
      } else this.requireMemberProject(this.requireMember(actor.memberId), resolved.projectRef)
    }
    return resolved
  }

  private threadContextFrom(
    projection: Projection,
    workspaceId: WorkspaceId,
    request: { threadRef?: AgentTeamThreadRef | undefined; taskRef?: AgentTeamTaskRef | undefined },
  ): { readonly task?: AgentTeamTask; readonly thread: AgentTeamThread; readonly projectRef: AgentTeamProjectRef } {
    if (request.threadRef === undefined && request.taskRef === undefined) throw new Error('Thread addressing requires threadRef or taskRef')
    let thread: AgentTeamThread | undefined
    let task: AgentTeamTask | undefined
    if (request.threadRef !== undefined) {
      const threadKey = this.requireRefKey(projection.threads, request.threadRef, 'thread', 'Thread')
      thread = projection.threads.get(threadKey)
      if (thread === undefined) throw new Error(`unknown Thread ref '${request.threadRef}'${this.unknownRefHint(request.threadRef, 'thread', 'Thread')}`)
      task = thread.taskRef === undefined ? undefined : projection.tasks.get(thread.taskRef)
    }
    if (request.taskRef !== undefined) {
      const taskKey = this.requireRefKey(projection.tasks, request.taskRef, 'task', 'Task')
      const byTask = projection.tasks.get(taskKey)
      if (byTask === undefined) throw new Error(`unknown Task ref '${request.taskRef}'${this.unknownRefHint(request.taskRef, 'task', 'Task')}`)
      if (task !== undefined && task.taskRef !== byTask.taskRef) throw new Error(`Task '${request.taskRef}' does not belong to Thread '${request.threadRef}'`)
      if (thread !== undefined && byTask.threadRef !== thread.threadRef) throw new Error(`Task '${request.taskRef}' does not belong to Thread '${thread.threadRef}'`)
      task = byTask
      thread = projection.threads.get(byTask.threadRef)
      if (thread === undefined) throw new Error(`unknown Thread ref '${byTask.threadRef}'`)
    }
    if (thread === undefined) throw new Error('unknown Thread')
    const projectRef = this.projectRefForThreadFrom(projection, thread.threadRef)
    if (projectRef === undefined) throw new Error(`Thread '${thread.threadRef}' has no Project`)
    if (projection.projects.get(projectRef)?.workspaceId !== workspaceId) throw new Error(`Thread '${thread.threadRef}' does not belong to Workspace '${workspaceId}'`)
    // Replay stays honest: operations predating the archival resolve against
    // the then-active Project because replay applies in sequence.
    if (projection.projects.get(projectRef)?.state === 'archived') {
      throw new Error(`Project '${projectRef}' is archived and no longer accepts Team work`)
    }
    if (task !== undefined && task.projectRef !== projectRef) throw new Error(`Task '${task.taskRef}' does not belong to Thread '${thread.threadRef}'`)
    return { ...(task === undefined ? {} : { task }), thread, projectRef }
  }

  private requireProject(workspaceId: WorkspaceId, projectRef: AgentTeamProjectRef): AgentTeamProject {
    const project = this.state.projects.get(this.requireRefKey(this.state.projects, projectRef, 'project', 'Project'))
    if (project === undefined) throw new Error(`unknown Project ref '${projectRef}'${this.unknownRefHint(projectRef, 'project', 'Project')}`)
    if (project.workspaceId !== workspaceId) throw new Error(`Project '${projectRef}' does not belong to Workspace '${workspaceId}'`)
    return project
  }

  /** Guard for every mutating or Project-scoped surface flow: archived Projects reject. */
  private requireActiveProject(workspaceId: WorkspaceId, projectRef: AgentTeamProjectRef): AgentTeamProject {
    const project = this.requireProject(workspaceId, projectRef)
    if (project.state === 'archived') throw new Error(`Project '${projectRef}' is archived and no longer accepts Team work`)
    return project
  }

  /** Thread-mutation guard: the Project owning the Thread must still be active. */
  private assertThreadProjectActive(projectRef: AgentTeamProjectRef): void {
    if (this.state.projects.get(projectRef)?.state === 'archived') {
      throw new Error(`Project '${projectRef}' is archived and no longer accepts Team work`)
    }
  }

  requireMember(memberId: AgentTeamMemberId): AgentTeamAgentMember {
    const member = this.state.members.get(this.requireRefKey(this.state.members, memberId, 'member', 'Agent Member'))
    if (member === undefined) throw new Error(`unknown Agent Member '${memberId}'`)
    return member
  }

  /**
   * Live-side write gate for a Member acting in a Project: participation in the
   * Workspace that owns the Project. Joining the Project is not a prerequisite —
   * a Member who works in this Workspace can reply, claim, follow and read here.
   */
  private requireMemberProject(member: AgentTeamAgentMember, projectRef: AgentTeamProjectRef): void {
    const project = this.state.projects.get(projectRef)
    if (project === undefined || !this.participatesIn(member.memberId, project.workspaceId)) {
      throw new Error(`Agent Member '${member.memberId}' is not authorized for Project '${projectRef}'`)
    }
  }

  /**
   * Replay-side write authorization for one Project's operations:
   * participation in the Workspace that owns the Project. Project membership
   * is a Human-side organisation and is not a write gate, but historical
   * operations were checked against it; every actor that passed the
   * membership form also participates, so this form never rejects a record
   * the membership form accepted.
   */
  private participatesInProjectWorkspaceFrom(projection: Projection, projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId): boolean {
    const workspaceId = projection.projects.get(projectRef)?.workspaceId
    return workspaceId !== undefined && this.participatesInFrom(projection, memberId, workspaceId)
  }

  /**
   * Whether a Member took part in a Project under the rules a replayed segment
   * ran with — the visibility question version 9 retired, kept verbatim so a
   * historical ledger still replays under it. It derives from taking part in
   * any Thread of the Project, or from an explicit membership the record
   * carries; `canReadProjectFrom` and `canWriteProjectFrom` reach it only for
   * a segment running rules below version 9.
   */
  private isProjectMemberFrom(projection: Projection, projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId,
    withoutOwnerGrant: boolean = false): boolean {
    // Deriving stays inside the Workspace boundary: a Member who has left the
    // Workspace stops seeing its Projects even though the Threads it wrote
    // there are still on the record.
    if (memberId === AGENT_TEAM_HUMAN_MEMBER_ID) return false
    const project = projection.projects.get(projectRef)
    if (project === undefined || !this.participatesInFrom(projection, memberId, project.workspaceId)) return false
    if (projection.rulesVersion >= 2) {
      // Version 2 widens membership to owners and anyone ever named in the Project, and drops departed Members,
      // enrolled ones included: the rule intersects every source with the Member lifecycle (spec §2).
      const state = projection.members.get(memberId)?.state
      if (state === 'inactive' || state === 'archived') return false
      // `withoutOwnerGrant` answers what participation is left once one owner grant ends: a Member who is a
      // Project owner only because of that grant stops being a member when the grant does.
      if (!withoutOwnerGrant && projection.owners.get(projectRef)?.has(memberId) === true) return true
      if (projection.mentionedByProject.get(projectRef)?.has(memberId) === true) return true
      if (projection.memberships.get(projectRef)?.has(memberId) === true) return true
    } else if (projection.memberships.get(projectRef)?.has(memberId) === true) {
      return true
    }
    for (const threadRef of this.projectThreadRefsFrom(projection, projectRef)) {
      if (this.everParticipatedFrom(projection, threadRef, memberId)) return true
    }
    return false
  }

  /**
   * The read gate one segment runs under. Before version 9 that is Project
   * membership in all its derived forms; from version 9 on it is only
   * participation in the Project's Workspace while the Member is not inactive
   * or archived — Project membership, mentions and Thread history no longer
   * decide who may look. The Human reads every Project through ownership, as
   * before, so this predicate answers for Agent Members alone and callers keep
   * exempting the Human explicitly.
   */
  private canReadProjectFrom(projection: Projection, projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId): boolean {
    if (projection.rulesVersion < 9) return this.isProjectMemberFrom(projection, projectRef, memberId)
    if (memberId === AGENT_TEAM_HUMAN_MEMBER_ID) return false
    const project = projection.projects.get(projectRef)
    if (project === undefined) return false
    const state = projection.members.get(memberId)?.state
    if (state === 'inactive' || state === 'archived') return false
    return this.participatesInFrom(projection, memberId, project.workspaceId)
  }

  /**
   * The write gate one segment runs under: a Main stream post, a Thread reply,
   * a Claim, a follow or an unfollow. Before version 9 it is Project
   * membership; from version 9 on it is participation in the Project's
   * Workspace while the Member is enabled — a suspended Member still reads but
   * no longer writes.
   */
  private canWriteProjectFrom(projection: Projection, projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId): boolean {
    if (projection.rulesVersion < 9) return this.isProjectMemberFrom(projection, projectRef, memberId)
    if (memberId === AGENT_TEAM_HUMAN_MEMBER_ID) return false
    const project = projection.projects.get(projectRef)
    if (project === undefined) return false
    return projection.members.get(memberId)?.state === 'enabled'
      && this.participatesInFrom(projection, memberId, project.workspaceId)
  }

  /**
   * Whether a Member's standing lets a Task responsibility land or stay on them:
   * version 9 asks only that an enabled Member still participates in the
   * Project's Workspace; earlier segments keep the membership question.
   */
  private takesPartInProjectFrom(projection: Projection, projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId,
    withoutOwnerGrant: boolean = false): boolean {
    if (projection.rulesVersion >= 9) {
      const project = projection.projects.get(projectRef)
      return project !== undefined && this.participatesInFrom(projection, memberId, project.workspaceId)
    }
    return this.isProjectMemberFrom(projection, projectRef, memberId, withoutOwnerGrant)
  }

  /** Every Thread of the Project, taskful or taskless — the scope both cleanup validators replay against. */
  private projectThreadRefs(projectRef: AgentTeamProjectRef): Set<AgentTeamThreadRef> {
    return this.projectThreadRefsFrom(this.state, projectRef)
  }

  private projectThreadRefsFrom(projection: Projection, projectRef: AgentTeamProjectRef): Set<AgentTeamThreadRef> {
    return new Set([...projection.threads.keys()].filter(threadRef => this.projectRefForThreadFrom(projection, threadRef) === projectRef))
  }

  /** The Workspace authorization question: does this Member participate in this Workspace. */
  participatesIn(memberId: AgentTeamMemberId, workspaceId: WorkspaceId): boolean {
    return this.participatesInFrom(this.state, memberId, workspaceId)
  }

  private participatesInFrom(projection: Projection, memberId: AgentTeamMemberId, workspaceId: WorkspaceId): boolean {
    return projection.participations.get(memberId)?.has(workspaceId) === true
  }

  /** Every Workspace the Member participates in: the default first, then the rest sorted. */
  workspacesOf(memberId: AgentTeamMemberId): readonly WorkspaceId[] {
    return Object.freeze(this.workspacesOfFrom(this.state, memberId))
  }

  private workspacesOfFrom(projection: Projection, memberId: AgentTeamMemberId): WorkspaceId[] {
    const member = projection.members.get(memberId)
    if (member === undefined) return []
    const rest = [...(projection.participations.get(memberId) ?? new Set<WorkspaceId>())]
      .filter(workspaceId => workspaceId !== member.workspaceId).sort()
    return [member.workspaceId, ...rest]
  }

  /** Whether two Members share at least one Workspace participation — the handle-uniqueness scope. */
  private participationOverlapFrom(projection: Projection, leftMemberId: AgentTeamMemberId, rightMemberId: AgentTeamMemberId): boolean {
    const left = projection.participations.get(leftMemberId)
    const right = projection.participations.get(rightMemberId)
    if (left === undefined || right === undefined) return false
    for (const workspaceId of left) if (right.has(workspaceId)) return true
    return false
  }

  /** Every Thread in the Workspace — the scope a Workspace leave replays its cleanup against. */
  private workspaceThreadRefs(workspaceId: WorkspaceId): Set<AgentTeamThreadRef> {
    return this.workspaceThreadRefsFrom(this.state, workspaceId)
  }

  private workspaceProjectRefsFrom(projection: Projection, workspaceId: WorkspaceId): Set<AgentTeamProjectRef> {
    return new Set([...projection.projects.values()].filter(project => project.workspaceId === workspaceId).map(project => project.projectRef))
  }

  private workspaceThreadRefsFrom(projection: Projection, workspaceId: WorkspaceId): Set<AgentTeamThreadRef> {
    return new Set([...projection.threads.keys()].filter(threadRef => {
      const projectRef = this.projectRefForThreadFrom(projection, threadRef)
      return projectRef !== undefined && projection.projects.get(projectRef)?.workspaceId === workspaceId
    }))
  }

  private assertJoinableMember(workspaceId: WorkspaceId, memberId: AgentTeamMemberId): void {
    const member = this.requireMember(memberId)
    if (!this.participatesIn(memberId, workspaceId)) throw new Error(`Agent Member '${memberId}' does not participate in Workspace '${workspaceId}'`)
    if (member.state !== 'enabled') throw new Error(`Agent Member '${memberId}' is ${member.state}; only enabled Members can join a Project`)
  }

  private normalizeUnique<T extends string>(values: readonly T[] | undefined, label: string): readonly T[] {
    const unique = new Set(values ?? [])
    if (unique.size !== (values?.length ?? 0)) throw new Error(`${label} contains duplicate Member refs`)
    return Object.freeze([...unique].sort())
  }

  /**
   * The membership list one new Project records: version 9 stores none, since
   * membership no longer gates anything; earlier segments keep honoring the
   * caller's list so a pre-9 ledger still creates the members it always could.
   */
  private initialProjectMemberIds(request: AgentTeamAuthorizedCreateProjectRequest): readonly AgentTeamMemberId[] {
    if (this.state.rulesVersion >= 9) return Object.freeze([])
    return this.normalizeUnique(request.memberIds, 'initial Project members')
  }

  /**
   * Names a Message body may address in one Project: every live Member who
   * participates in the Project's Workspace plus the Human. A name outside this
   * set stays prose, which is what keeps an incidental name-drop from reaching
   * someone the Workspace cannot deliver to.
   *
   * Participation, not Project membership, is the boundary: Project membership
   * is a Human-side organisation of the Workspace, so a Member who works in
   * this Workspace is addressable here without first being enrolled in the
   * Project. `@all` is narrower than this set — see `allRecipientsFor`.
   *
   * The Human is reachable under two names: the current display handle and the
   * permanent `human` alias, so a rename never silently orphans `@human`
   * (matching ignores case, and chips render the display name either way).
   * The alias yields when another candidate already answers to it, so one
   * written name never notifies two different Members; enrollment reserves the
   * literal, so that yield only ever covers data predating the reservation.
   */
  private mentionCandidatesFor(projectRef: AgentTeamProjectRef): readonly AgentTeamBodyMentionCandidate[] {
    const workspaceId = this.state.projects.get(projectRef)?.workspaceId
    const candidates: AgentTeamBodyMentionCandidate[] = [{ memberId: AGENT_TEAM_HUMAN_MEMBER_ID, handle: this.humanHandle }]
    for (const member of this.state.members.values()) {
      if (member.state === 'inactive' || member.state === 'archived') continue
      if (workspaceId === undefined || !this.participatesIn(member.memberId, workspaceId)) continue
      candidates.push({ memberId: member.memberId, handle: member.handle })
    }
    return this.withHumanAlias(candidates)
  }

  /**
   * The Member set `@all` stands for in one Project: the Members who take part
   * in that Project plus the Human. Deliberately narrower than the names a body
   * may address — a Member can be named by hand from anywhere in the Workspace,
   * while `@all` only reaches the people already in this conversation.
   */
  private allRecipientsFor(projectRef: AgentTeamProjectRef): readonly AgentTeamMemberId[] {
    const memberIds: AgentTeamMemberId[] = [AGENT_TEAM_HUMAN_MEMBER_ID]
    for (const member of this.state.members.values()) {
      if (member.state === 'inactive' || member.state === 'archived') continue
      if (!this.canReadProjectFrom(this.state, projectRef, member.memberId)) continue
      memberIds.push(member.memberId)
    }
    return Object.freeze(memberIds.sort())
  }

  private withHumanAlias(candidates: readonly AgentTeamBodyMentionCandidate[]): readonly AgentTeamBodyMentionCandidate[] {
    const taken = candidates.some(candidate => candidate.handle.normalize('NFKC').trim().toLowerCase() === AGENT_TEAM_HUMAN_HANDLE)
    if (taken || this.humanHandle.normalize('NFKC').trim().toLowerCase() === AGENT_TEAM_HUMAN_HANDLE) return Object.freeze([...candidates])
    return Object.freeze([...candidates, { memberId: AGENT_TEAM_HUMAN_MEMBER_ID, handle: AGENT_TEAM_HUMAN_HANDLE }])
  }

  /**
   * Resolve the Message one reply answers, inside the Thread being written.
   *
   * The ref is checked against the ledger's own Message index instead of being
   * trusted: a ref from another Thread would render as a quote of a
   * conversation this reader cannot follow, and an unknown ref would render as
   * a dangling quote. Both are refused at write time, so every stored reply has
   * a parent a reader can actually be taken to.
   */
  private requireReplyParent(request: AgentTeamAuthorizedReplyRequest, threadRef: AgentTeamThreadRef): AgentTeamMessage | undefined {
    const ref = request.replyToMessageRef
    if (ref === undefined) return undefined
    const parent = this.state.messagesByRef.get(ref)
    if (parent === undefined) throw new Error(`reply target '${ref}' is not a recorded Message${this.unknownRefHint(ref, 'message', 'Message')} — ${recoveryFor('reply_target_unknown').sentence({ refused: `'${ref}'` })}`)
    if (parent.threadRef !== threadRef) throw new Error(`reply target '${ref}' belongs to another Thread`)
    return parent
  }

  /**
   * The recipient set one write delivers to. The body is the sole authority on
   * mentions: the `@Handle` scan below is the only thing a caller can name with,
   * and it is the same scan for an Agent and for Human input typed by hand. The
   * one input besides the body is `answered`, the parent Message's author, whom
   * a reply reaches the way a mention does.
   */
  private deliveryRecipientsFor(
    sender: AgentTeamMemberId,
    projectRef: AgentTeamProjectRef,
    body: string,
    answered: readonly AgentTeamMemberId[],
  ): readonly AgentTeamMemberId[] {
    const candidates = this.mentionCandidatesFor(projectRef)
    const resolution = resolveBodyMentions(body, candidates, sender)
    // `@all` stands for its expansion as of this write: the Member set is
    // snapshotted into the recipient list, so a later roster change cannot
    // retroactively alter what this operation delivered. It expands to the
    // Project's own participants, not to every name the body could address.
    const authored = resolution.all && this.state.rulesVersion < 2 ? this.allRecipientsFor(projectRef) : resolution.memberIds
    const merged = new Set([...answered, ...authored])
    merged.delete(sender)
    return Object.freeze([...merged].sort())
  }

  /**
   * Whether one Member has ever held Attention on one Thread. Committed Inbox
   * deltas append a follow/unfollow observation, and the live index covers the
   * Thread-creating Message whose initial Attention is never observed — so the
   * two together answer "was this Member ever part of this Thread" without
   * adding a second durable authority.
   */
  private everParticipated(threadRef: AgentTeamThreadRef, memberId: AgentTeamMemberId): boolean {
    return this.everParticipatedFrom(this.state, threadRef, memberId)
  }

  private everParticipatedFrom(projection: Projection, threadRef: AgentTeamThreadRef, memberId: AgentTeamMemberId): boolean {
    if (this.isFollowingFrom(projection, threadRef, memberId)) return true
    return (projection.observationsByThread.get(threadRef) ?? []).some(observation => observation.memberId === memberId)
  }

  /**
   * Split the Agent recipients an existing Thread cannot deliver to: those the
   * body named that the Thread has never carried. The send still commits — a
   * text mention must never fail the write — and the author is told through the
   * result, because inviting a Member into an existing Thread stays a Human
   * decision.
   */
  private undeliverableRecipients(
    actor: AgentTeamHumanActor | AgentTeamMemberActor,
    threadRef: AgentTeamThreadRef,
    recipients: readonly AgentTeamMemberId[],
  ): readonly AgentTeamMemberId[] {
    if (actor.kind !== 'member') return Object.freeze([])
    return Object.freeze(recipients.filter(memberId => this.state.members.has(memberId) && !this.everParticipated(threadRef, memberId)))
  }

  private normalizeDirection(direction: string): string {
    return direction.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
  }

  private assertHandleAvailable(workspaceId: WorkspaceId, handle: string, exceptMemberId?: AgentTeamMemberId): void {
    this.assertHandleAvailableFrom(this.state, workspaceId, handle, exceptMemberId)
  }

  private assertHandleAvailableFrom(projection: Projection, workspaceId: WorkspaceId, handle: string, exceptMemberId?: AgentTeamMemberId): void {
    const normalized = handle.normalize('NFKC').trim().toLowerCase()
    if ([...projection.members.values()].some(member => member.memberId !== exceptMemberId && member.state !== 'inactive'
      && this.participatesInFrom(projection, member.memberId, workspaceId)
      && member.handle.normalize('NFKC').trim().toLowerCase() === normalized)) {
      throw new Error(`Agent Member handle '${handle}' is already active in Workspace '${workspaceId}'`)
    }
    // The human display name shares the @ namespace: an agent handle colliding
    // with it would make body mentions ambiguous, so it is reserved globally.
    // The ledger's runtime humanHandle is the single source; replay uses the
    // Host-synced value, and the default equals the historic literal.
    // The historic literal itself is reserved permanently alongside it: `@human`
    // is the documented permanent alias for the Human, so it must never belong
    // to an agent even after a rename moves the display name elsewhere.
    const humanNormalized = this.humanHandle.normalize('NFKC').trim().toLowerCase()
    if (humanNormalized !== '' && normalized === humanNormalized) {
      throw new Error(`Agent Member handle '${handle}' collides with the human display name`)
    }
    if (normalized === AGENT_TEAM_HUMAN_HANDLE) {
      throw new Error(`Agent Member handle '${handle}' collides with the reserved human alias`)
    }
  }

  private assertModelSelection(model: AgentTeamUpdateMemberRequest['model']): void {
    if (model === undefined || model === null) return
    if (model.provider.trim() === '' || model.model.trim() === '') throw new Error('member model selection must name a provider route and a model id')
  }

  /**
   * Capability allow-list entries are exact identifiers (skill names,
   * reserved tool names); only whitespace-only values are rejected. Unknown
   * names are intent, not errors — committing must stay replayable across
   * Harness upgrades, so divergence is derived at activation instead.
   */
  private assertCapabilities(capabilities: AgentTeamUpdateMemberRequest['capabilities']): void {
    for (const surface of [capabilities?.tools?.allow, capabilities?.skills?.allow]) {
      if (surface === undefined) continue
      if (surface.some(name => name.trim() === '')) throw new Error('capability allow-list names must not be empty')
    }
  }

  private initialization(): AgentTeamInitializedOperation {
    const operation = this.state.ordered[0]
    if (operation === undefined) throw new Error('agent-team ledger is not initialized')
    this.assertInitializationRecord(operation)
    return operation
  }

  private assertInitializationRecord(operation: AgentTeamOperation): asserts operation is AgentTeamInitializedOperation {
    if (operation.kind !== 'team/initialized' || operation.sequence !== 1 || operation.previousOperationId !== null
      || operation.actor.kind !== 'human' || operation.actor.memberId !== operation.data.humanMemberId) {
      throw new Error('agent-team initialization operation has an invalid payload')
    }
  }

  private assertSameInitialization(operation: AgentTeamOperation, request: AgentTeamInitializeRequest): asserts operation is AgentTeamInitializedOperation {
    if (operation.kind !== 'team/initialized' || !this.sameActor(operation.actor, request.actor) || operation.data.humanMemberId !== request.humanMemberId) this.throwRequestCollision(request.requestId)
  }

  private assertSameProjectCreation(operation: AgentTeamOperation, request: AgentTeamAuthorizedCreateProjectRequest, memberIds: readonly AgentTeamMemberId[]): asserts operation is AgentTeamProjectCreatedOperation {
    if (operation.kind !== 'team/project-created' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.project.name !== request.name.trim()
      || operation.data.project.description !== request.description.trim()
      || (this.state.rulesVersion < 9 && !this.sameList(operation.data.memberIds, memberIds))) this.throwRequestCollision(request.requestId)
  }

  private assertSameMemberAdd(operation: AgentTeamOperation, request: AgentTeamAuthorizedAddMemberRequest): asserts operation is AgentTeamMemberAddedOperation {
    if (operation.kind !== 'team/member-added') this.throwRequestCollision(request.requestId)
    const storedDigest = operation.data.managerExtraToolsRequestDigest
    const requestDigest = request.managerExtraToolsRequestDigest
    const digestMismatch = (storedDigest !== undefined || requestDigest !== undefined) && storedDigest !== requestDigest
    const extraToolGrantsMismatch = storedDigest === undefined && requestDigest === undefined
      && !isDeepStrictEqual(operation.data.member.extraToolGrants ?? undefined, freezeExtraToolGrantScopes(request.member.extraToolGrants).extraToolGrants)
    if (!this.sameActor(operation.actor, request.actor)
      || operation.data.member.workspaceId !== request.workspaceId || operation.data.member.handle !== request.handle.trim()
      || operation.data.member.description !== request.description.trim() || operation.data.member.presetId !== request.presetId.trim()
      || !isDeepStrictEqual(operation.data.member.model ?? undefined, request.member.model ?? undefined)
      || !isDeepStrictEqual(operation.data.member.capabilities ?? undefined, request.member.capabilities ?? undefined)
      || digestMismatch
      || extraToolGrantsMismatch
      || !this.sameList(operation.data.projectRefs, this.normalizeUnique(request.projectRefs, 'initial Member Projects'))) this.throwRequestCollision(request.requestId)
  }

  private assertSameMemberState(operation: AgentTeamOperation, request: AgentTeamAuthorizedSetMemberStateRequest, state: 'enabled' | 'suspended'): asserts operation is AgentTeamMemberSuspendedOperation | AgentTeamMemberResumedOperation {
    const kind = state === 'suspended' ? 'team/member-suspended' : 'team/member-resumed'
    if (operation.kind !== kind || !this.sameActor(operation.actor, request.actor) || operation.data.member.memberId !== request.memberId) this.throwRequestCollision(request.requestId)
  }

  private assertSameMemberSessionRecycled(operation: AgentTeamOperation, request: AgentTeamAuthorizedRecycleMemberSessionRequest): asserts operation is AgentTeamMemberSessionRecycledOperation {
    if (operation.kind !== 'team/member-session-recycled' || !this.sameActor(operation.actor, request.actor)
      || operation.data.member.memberId !== request.memberId || operation.data.member.sessionId !== request.newSessionId
      || operation.data.previousSessionId !== request.previousSessionId
      || operation.data.inputFromSeq !== request.inputFromSeq) this.throwRequestCollision(request.requestId)
  }

  private assertSameProjectUpdate(operation: AgentTeamOperation, request: AgentTeamAuthorizedUpdateProjectRequest): asserts operation is AgentTeamProjectUpdatedOperation {
    if (operation.kind !== 'team/project-updated' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.project.projectRef !== request.projectRef
      // Only fields the request states are comparable: an absent one keeps the
      // stored value, and a later edit to a field this request left alone must
      // not turn its replay into a collision.
      || (request.name !== undefined && operation.data.project.name !== request.name.trim())
      || (request.description !== undefined && operation.data.project.description !== request.description.trim())) this.throwRequestCollision(request.requestId)
  }

  private assertSameMemberUpdate(operation: AgentTeamOperation, request: AgentTeamAuthorizedUpdateMemberRequest): asserts operation is AgentTeamMemberUpdatedOperation {
    if (operation.kind !== 'team/member-updated') this.throwRequestCollision(request.requestId)
    const storedDigest = operation.data.managerExtraToolsRequestDigest
    const requestDigest = request.managerExtraToolsRequestDigest
    const digestMismatch = (storedDigest !== undefined || requestDigest !== undefined) && storedDigest !== requestDigest
    const extraToolGrantsMismatch = storedDigest === undefined && requestDigest === undefined
      && request.extraToolGrantIds !== undefined && (request.extraToolGrantScope === undefined
        || !this.sameList(
          grantIdsForMemberScope(operation.data.member.extraToolGrants, request.extraToolGrantScope),
          normalizeExtraToolGrantIds(request.extraToolGrantIds),
        ))
    const serviceSubscriptionsMismatch = storedDigest === undefined && requestDigest === undefined
      && request.extraToolServiceSubscriptions !== undefined && (request.extraToolGrantScope === undefined
        || !isDeepStrictEqual(
          serviceSubscriptionsForMemberScope(operation.data.member.extraToolGrants, request.extraToolGrantScope),
          normalizeServiceSubscriptions(request.extraToolServiceSubscriptions),
        ))
    if (!this.sameActor(operation.actor, request.actor)
      || operation.data.member.memberId !== request.memberId
      // Only fields the request actually states are comparable: an absent one
      // means "keep the stored value", which the record cannot distinguish from
      // a request that stated the same value — and a later edit to a field this
      // request left alone must not turn its replay into a collision.
      || (request.handle !== undefined && operation.data.member.handle !== request.handle.trim())
      || (request.description !== undefined && operation.data.member.description !== request.description.trim())
      || (request.model !== undefined && !isDeepStrictEqual(operation.data.member.model ?? undefined, request.model ?? undefined))
      || (request.capabilities !== undefined && !isDeepStrictEqual(operation.data.member.capabilities ?? undefined, request.capabilities ?? undefined))
      || digestMismatch
      || extraToolGrantsMismatch
      || serviceSubscriptionsMismatch) this.throwRequestCollision(request.requestId)
  }

  private assertSameProjectJoin(operation: AgentTeamOperation, request: AgentTeamAuthorizedJoinProjectRequest): asserts operation is AgentTeamProjectMemberAddedOperation {
    if (operation.kind !== 'team/project-member-added' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.projectRef !== request.projectRef || operation.data.memberId !== request.memberId) this.throwRequestCollision(request.requestId)
  }

  private assertSameProjectMemberRemoval(operation: AgentTeamOperation, request: AgentTeamAuthorizedRemoveProjectMemberRequest): asserts operation is AgentTeamProjectMemberRemovedOperation {
    if (operation.kind !== 'team/project-member-removed' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.projectRef !== request.projectRef || operation.data.memberId !== request.memberId) this.throwRequestCollision(request.requestId)
  }

  private assertSameWorkspaceJoin(operation: AgentTeamOperation, request: AgentTeamAuthorizedJoinWorkspaceRequest): asserts operation is AgentTeamMemberWorkspaceJoinedOperation {
    if (operation.kind !== 'team/member-workspace-joined' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.memberId !== request.memberId) this.throwRequestCollision(request.requestId)
  }

  private assertSameWorkspaceLeave(operation: AgentTeamOperation, request: AgentTeamAuthorizedLeaveWorkspaceRequest): asserts operation is AgentTeamMemberWorkspaceLeftOperation {
    if (operation.kind !== 'team/member-workspace-left' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.memberId !== request.memberId) this.throwRequestCollision(request.requestId)
  }

  private assertSameProjectArchival(operation: AgentTeamOperation, request: AgentTeamAuthorizedArchiveProjectRequest): asserts operation is AgentTeamProjectArchivedOperation {
    if (operation.kind !== 'team/project-archived' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.project.projectRef !== request.projectRef) this.throwRequestCollision(request.requestId)
  }

  private assertSameDm(operation: AgentTeamOperation, request: AgentTeamAuthorizedDmRequest): asserts operation is AgentTeamDmSentOperation {
    if (operation.kind !== 'team/dm-sent' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId
      || operation.data.senderMemberId !== request.actor.memberId
      || operation.data.recipientMemberId !== request.recipientMemberId
      || operation.data.body !== request.body.trim()) this.throwRequestCollision(request.requestId)
  }

  private dmResult(operation: AgentTeamDmSentOperation): AgentTeamDmResult {
    return Object.freeze({ receipt: this.receipt(operation), recipient: this.requireMember(operation.data.recipientMemberId) })
  }

  private assertSameReply(operation: AgentTeamOperation, request: AgentTeamAuthorizedReplyRequest, recipients: readonly AgentTeamMemberId[]): asserts operation is AgentTeamThreadRepliedOperation {
    if (operation.kind !== 'team/thread-replied' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId
      || (request.threadRef !== undefined && operation.data.thread.threadRef !== request.threadRef)
      || (request.taskRef !== undefined && operation.data.task?.taskRef !== request.taskRef)
      || (request.threadRef === undefined && request.taskRef === undefined)
      || operation.data.message.body !== request.body.trim() || operation.data.baseRevision !== request.baseRevision
      || operation.data.message.replyToMessageRef !== request.replyToMessageRef
      || !this.sameList(operation.data.message.attachments?.map(attachment => attachment.attachmentId) ?? [],
        request.resolvedAttachments?.map(attachment => attachment.attachmentId) ?? [])
      || !this.sameList(operation.data.mentions, recipients)) this.throwRequestCollision(request.requestId)
  }

  private assertSamePromotion(operation: AgentTeamOperation, request: AgentTeamAuthorizedPromoteThreadRequest): asserts operation is AgentTeamThreadPromotedOperation {
    if (operation.kind !== 'team/thread-promoted' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId
      || operation.data.thread.threadRef !== request.threadRef
      || operation.data.baseRevision !== request.baseRevision
      || (operation.data.task.accountable ?? AGENT_TEAM_HUMAN_MEMBER_ID) !== (request.accountable ?? (request.actor.kind === 'member' ? request.actor.memberId : AGENT_TEAM_HUMAN_MEMBER_ID))) {
      this.throwRequestCollision(request.requestId)
    }
  }

  private assertSameClaim(operation: AgentTeamOperation, request: AgentTeamAuthorizedClaimRequest): asserts operation is AgentTeamClaimChangedOperation {
    const kind = request.action === 'claim' ? 'team/claim-created' : request.action === 'done' ? 'team/claim-done' : 'team/claim-released'
    if (operation.kind !== kind || !this.sameActor(operation.actor, request.actor) || operation.data.workspaceId !== request.workspaceId
      || operation.data.task.taskRef !== request.taskRef || operation.data.baseRevision !== request.baseRevision
      || (request.action === 'claim' ? operation.data.claim.direction !== request.direction?.trim() : operation.data.claim.claimRef !== request.claimRef)) this.throwRequestCollision(request.requestId)
  }

  private assertSameTask(operation: AgentTeamOperation, request: AgentTeamAuthorizedTaskRequest): asserts operation is AgentTeamTaskChangedOperation {
    if (operation.kind !== 'team/task-changed' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId || operation.data.task.taskRef !== request.taskRef
      || operation.data.baseRevision !== request.baseRevision || operation.data.activity.kind !== request.action) this.throwRequestCollision(request.requestId)
  }

  private assertSameRemoval(operation: AgentTeamOperation, request: AgentTeamAuthorizedRemoveMemberRequest): asserts operation is AgentTeamMemberRemovedOperation {
    if (operation.kind !== 'team/member-removed' || !this.sameActor(operation.actor, request.actor)
      || operation.data.member.memberId !== request.memberId) this.throwRequestCollision(request.requestId)
  }

  private assertSameArchival(operation: AgentTeamOperation, request: AgentTeamAuthorizedArchiveMemberRequest): asserts operation is AgentTeamMemberArchivedOperation {
    if (operation.kind !== 'team/member-archived' || !this.sameActor(operation.actor, request.actor)
      || operation.data.member.memberId !== request.memberId) this.throwRequestCollision(request.requestId)
  }

  /** A replayed Attention request must address the same scope it first wrote, whichever face it used. */
  private assertSameAttention(operation: AgentTeamOperation, request: AgentTeamAuthorizedThreadAttentionRequest): void {
    if (operation.kind === 'team/main-attention-changed') {
      if (request.projectRef === undefined || !this.sameActor(operation.actor, request.actor)
        || operation.data.workspaceId !== request.workspaceId
        || operation.data.project.projectRef !== request.projectRef
        || operation.data.action !== request.action) this.throwRequestCollision(request.requestId)
      return
    }
    if (operation.kind !== 'team/thread-attention-changed' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId
      || (request.threadRef !== undefined && operation.data.thread.threadRef !== request.threadRef)
      || (request.taskRef !== undefined && operation.data.task?.taskRef !== request.taskRef)
      || (request.threadRef === undefined && request.taskRef === undefined)
      || operation.data.action !== request.action) this.throwRequestCollision(request.requestId)
  }

  private assertSameThreadRead(operation: AgentTeamOperation, request: AgentTeamAuthorizedThreadReadRequest): asserts operation is AgentTeamThreadReadOperation {
    if (operation.kind !== 'team/thread-read' || !this.sameActor(operation.actor, request.actor)
      || operation.data.workspaceId !== request.workspaceId
      || (request.threadRef !== undefined && threadReadTargetOf(operation.data).threadRef !== request.threadRef)
      || (request.taskRef !== undefined && threadReadTargetOf(operation.data).taskRef !== request.taskRef)
      // A computed selection is not part of the request payload; only an
      // explicit one has to match the stored receipt.
      || (request.selectedThroughSequence !== undefined
        && request.selectedThroughSequence !== (isThreadReadSnapshot(operation.data) ? undefined : operation.data.selectedThroughSequence))
      || (request.threadRef === undefined && request.taskRef === undefined)) this.throwRequestCollision(request.requestId)
  }

  private sameTask(left: AgentTeamTask, right: AgentTeamTask): boolean {
    return this.sameTaskIdentity(left, right) && left.status === right.status && left.resolution === right.resolution
      && (left.accountable ?? AGENT_TEAM_HUMAN_MEMBER_ID) === (right.accountable ?? AGENT_TEAM_HUMAN_MEMBER_ID)
  }

  private sameTaskIdentity(left: AgentTeamTask, right: AgentTeamTask): boolean {
    return left.taskRef === right.taskRef && left.projectRef === right.projectRef && left.threadRef === right.threadRef
      && this.sameList(left.sourceThreadRefs ?? [], right.sourceThreadRefs ?? [])
      && this.sameList(left.sourceMainRefs ?? [], right.sourceMainRefs ?? [])
  }

  private sameClaim(left: AgentTeamClaim, right: AgentTeamClaim): boolean {
    return this.sameClaimIdentity(left, right) && left.state === right.state
  }

  private sameClaimIdentity(left: AgentTeamClaim, right: AgentTeamClaim): boolean {
    return left.claimRef === right.claimRef && left.taskRef === right.taskRef && left.threadRef === right.threadRef
      && left.owner === right.owner && left.direction === right.direction && left.normalizedDirection === right.normalizedDirection
  }

  private sameThread(left: AgentTeamThread, right: AgentTeamThread): boolean {
    return left.threadRef === right.threadRef && left.taskRef === right.taskRef && left.revision === right.revision
  }

  private sameMemberIdentity(left: AgentTeamAgentMember, right: AgentTeamAgentMember): boolean {
    return left.sessionId === right.sessionId && this.sameMemberFacts(left, right)
  }

  private sameMemberFacts(left: AgentTeamAgentMember, right: AgentTeamAgentMember): boolean {
    return left.memberId === right.memberId && left.workspaceId === right.workspaceId
      && left.handle === right.handle && left.description === right.description && left.presetId === right.presetId
      && isDeepStrictEqual(left.model ?? undefined, right.model ?? undefined)
      && isDeepStrictEqual(left.extraToolGrants ?? undefined, right.extraToolGrants ?? undefined)
      && left.privateMemoryPath === right.privateMemoryPath
  }

  private sameActor(left: AgentTeamActor, right: AgentTeamActor): boolean {
    if (left.kind !== right.kind || left.handle !== right.handle) return false
    if (left.kind === 'host') return true
    return right.kind !== 'host' && left.memberId === right.memberId
  }

  private sameList<T>(left: readonly T[], right: readonly T[]): boolean {
    return left.length === right.length && left.every((value, index) => value === right[index])
  }

  private attentionKey(memberId: AgentTeamMemberId, threadRef: AgentTeamThreadRef): string {
    return `${memberId}\u0000${threadRef}`
  }

  private directMarkerKey(marker: Pick<AgentTeamDirectMarker, 'memberId' | 'threadRef' | 'messageRef'> & Partial<Pick<AgentTeamDirectMarker, 'sequence'>>): string {
    return `${marker.memberId}\u0000${marker.threadRef}\u0000${marker.messageRef}`
  }

  private activityMarkerKey(marker: Pick<AgentTeamActivityMarker, 'memberId' | 'threadRef' | 'activityRef'> & Partial<Pick<AgentTeamActivityMarker, 'sequence'>>): string {
    return `${marker.memberId}\u0000${marker.threadRef}\u0000${marker.activityRef}`
  }

  private addMembership(target: Pick<Projection, 'memberships'>, projectRef: AgentTeamProjectRef, memberId: AgentTeamMemberId): void {
    const members = target.memberships.get(projectRef) ?? new Set<AgentTeamMemberId>()
    members.add(memberId)
    target.memberships.set(projectRef, members)
  }

  private addRef(refs: Set<string>, ref: string): void {
    if (refs.has(ref)) throw new Error(`agent-team ledger repeats entity ref '${ref}'`)
    refs.add(ref)
  }

  private throwRequestCollision(requestId: AgentTeamRequestId): never {
    throw this.requestCollisionError(requestId)
  }

  private requestCollisionError(requestId: AgentTeamRequestId): Error {
    return new Error(`agent-team request id '${requestId}' was reused with a different operation or payload`)
  }

  private projectResult(operation: AgentTeamProjectCreatedOperation): AgentTeamCreateProjectResult {
    return Object.freeze({ receipt: this.receipt(operation), project: operation.data.project, memberIds: operation.data.memberIds })
  }

  private projectOwnerResult(operation: AgentTeamProjectOwnerAddedOperation | AgentTeamProjectOwnerRemovedOperation
    | AgentTeamProjectOwnerResponsibilityUpdatedOperation): AgentTeamProjectOwnerResult {
    return Object.freeze({ receipt: this.receipt(operation), projectRef: operation.data.projectRef, ownerIds: this.projectOwnerIds(operation.data.projectRef) })
  }

  private projectUpdateResult(operation: AgentTeamProjectUpdatedOperation): AgentTeamUpdateProjectResult {
    return Object.freeze({ receipt: this.receipt(operation), project: operation.data.project })
  }

  private memberResult(operation: AgentTeamMemberAddedOperation | AgentTeamMemberSuspendedOperation | AgentTeamMemberResumedOperation | AgentTeamMemberSessionRecycledOperation | AgentTeamMemberUpdatedOperation): AgentTeamDurableMemberResult {
    return Object.freeze({ receipt: this.receipt(operation), member: operation.data.member })
  }

  private joinResult(operation: AgentTeamProjectMemberAddedOperation): AgentTeamJoinProjectResult {
    return Object.freeze({ receipt: this.receipt(operation), projectRef: operation.data.projectRef, memberId: operation.data.memberId })
  }

  private projectMemberRemovalResult(operation: AgentTeamProjectMemberRemovedOperation): AgentTeamRemoveProjectMemberResult {
    return Object.freeze({ receipt: this.receipt(operation), projectRef: operation.data.projectRef, memberId: operation.data.memberId,
      releasedClaims: operation.data.claims, removedAttention: operation.data.inbox.attention.removed })
  }

  private workspaceJoinResult(operation: AgentTeamMemberWorkspaceJoinedOperation): AgentTeamJoinWorkspaceResult {
    return Object.freeze({ receipt: this.receipt(operation), memberId: operation.data.memberId, workspaceId: operation.data.workspaceId })
  }

  private workspaceLeaveResult(operation: AgentTeamMemberWorkspaceLeftOperation): AgentTeamLeaveWorkspaceResult {
    return Object.freeze({ receipt: this.receipt(operation), memberId: operation.data.memberId, workspaceId: operation.data.workspaceId,
      releasedClaims: operation.data.claims, removedAttention: operation.data.inbox.attention.removed })
  }

  private projectArchivalResult(operation: AgentTeamProjectArchivedOperation): AgentTeamArchiveProjectResult {
    return Object.freeze({ receipt: this.receipt(operation), project: operation.data.project,
      releasedClaims: operation.data.claims })
  }

  private replyResult(operation: AgentTeamThreadRepliedOperation, undelivered: readonly AgentTeamMemberId[] = []): Extract<AgentTeamReplyResult, { kind: 'committed' }> {
    return Object.freeze(this.committedMessageResult(operation, undelivered))
  }

  private claimResult(operation: AgentTeamClaimChangedOperation): Extract<AgentTeamClaimResult, { kind: 'committed' }> {
    const attention = operation.data.inbox.attention.set.find(candidate => candidate.memberId === operation.data.claim.owner)
    const base = { kind: 'committed' as const, receipt: this.receipt(operation), activity: operation.data.activity,
      claim: operation.data.claim, task: operation.data.task, thread: operation.data.thread }
    return attention === undefined ? Object.freeze(base) : Object.freeze({ ...base, attention })
  }

  private taskResult(operation: AgentTeamTaskChangedOperation): Extract<AgentTeamTaskResult, { kind: 'committed' }> {
    return Object.freeze({ kind: 'committed', receipt: this.receipt(operation), activity: operation.data.activity,
      task: operation.data.task, thread: operation.data.thread, claims: operation.data.claims })
  }

  private transferTaskResult(operation: AgentTeamTaskAccountableChangedOperation): AgentTeamTransferTaskResult {
    return Object.freeze({ kind: 'committed', receipt: this.receipt(operation), activity: operation.data.activity,
      task: operation.data.task, thread: operation.data.thread })
  }

  private attentionResult(operation: AgentTeamThreadAttentionChangedOperation): AgentTeamThreadAttentionResult {
    return Object.freeze({ receipt: this.receipt(operation), ...(operation.data.task === undefined ? {} : { task: operation.data.task }), thread: operation.data.thread,
      ...(operation.data.inbox.attention.set[0] === undefined ? {} : { attention: operation.data.inbox.attention.set[0] }) })
  }

  /**
   * A Main stream Attention change answers with the Project it addressed and the
   * row now standing, so the caller can state the scope without a Thread ref.
   */
  private mainAttentionResult(operation: AgentTeamMainAttentionChangedOperation, attention: AgentTeamMainAttention | undefined): AgentTeamMainAttentionResult {
    return Object.freeze({ receipt: this.receipt(operation), project: operation.data.project,
      ...(attention === undefined ? {} : { attention }) })
  }

  private promotionResult(operation: AgentTeamThreadPromotedOperation): Extract<AgentTeamPromoteThreadResult, { kind: 'committed' }> {
    return Object.freeze({ kind: 'committed', receipt: this.receipt(operation), activity: operation.data.activity,
      task: operation.data.task, thread: operation.data.thread })
  }

  /**
   * The Thread picture a read answers with, derived from the projection the
   * read resolved against. Committed reads, no-op reads and retries all share
   * this one derivation, so a read that writes nothing still returns the same
   * Attention, facts, watermark and unread count a committed one would.
   */
  private readPicture(prepared: PreparedRead): Omit<AgentTeamThreadReadResult, 'receipt'> {
    return Object.freeze({ ...this.threadTaskContext(prepared.task, prepared.reader), thread: prepared.thread,
      claims: prepared.claims, anchor: prepared.anchor, anchorMentions: prepared.anchorMentions, facts: prepared.facts,
      readThroughSequence: prepared.readThroughSequence, remainingUnreadCount: prepared.remainingUnreadCount,
      earlierFactCount: prepared.earlierFactCount,
      ...(prepared.attention === undefined ? {} : { attention: prepared.attention }),
      consumedDirectMarkers: prepared.inbox.directMarkers.removed, reminders: prepared.reminders })
  }

  private receipt(operation: AgentTeamOperation): AgentTeamOperationReceipt {
    return Object.freeze({ operationId: operation.operationId, requestId: operation.requestId, sequence: operation.sequence, occurredAt: operation.occurredAt })
  }

  private removalResult(operation: AgentTeamMemberRemovedOperation): AgentTeamRemoveMemberResult {
    return Object.freeze({ receipt: this.receipt(operation), member: operation.data.member,
      releasedClaims: operation.data.claims, removedAttention: operation.data.inbox.attention.removed })
  }

  private archivalResult(operation: AgentTeamMemberArchivedOperation): AgentTeamArchiveMemberResult {
    return Object.freeze({ receipt: this.receipt(operation), member: operation.data.member,
      releasedClaims: operation.data.claims, removedAttention: operation.data.inbox.attention.removed })
  }

  private operationBase(request: { readonly requestId: AgentTeamRequestId; readonly actor: AgentTeamActor }, sequence: number) {
    return { sequence, operationId: this.createOperationId(), requestId: request.requestId, occurredAt: this.createOccurredAt(),
      actor: freezeActor(request.actor), previousOperationId: this.state.ordered.at(-1)?.operationId ?? null }
  }

  private async commitOperation<T>(operation: AgentTeamOperation, resultOf: () => T): Promise<AgentTeamLedgerResult<T>> {
    await this.table.put(operation.operationId, operation)
    this.applyAndAdvanceProjectionVersion(operation)
    return this.committed(resultOf())
  }

  private nextSequence(): number {
    if (this.state.ordered.length === 0) throw new Error('agent-team ledger is not initialized')
    return this.state.ordered.length + 1
  }

  private ref(kind: 'project'): AgentTeamProjectRef
  private ref(kind: 'message'): AgentTeamMessageRef
  private ref(kind: 'task'): AgentTeamTaskRef
  private ref(kind: 'thread'): AgentTeamThreadRef
  private ref(kind: 'claim'): AgentTeamClaimRef
  private ref(kind: 'activity'): AgentTeamActivityRef
  private ref(kind: 'subscription'): AgentTeamSubscriptionRef
  private ref(kind: 'project' | 'message' | 'task' | 'thread' | 'claim' | 'activity' | 'subscription') {
    return this.createRef(kind)
  }

  private committed<T>(value: T): AgentTeamLedgerResult<T> { return Object.freeze({ value, committed: true }) }
  private resolved<T>(value: T): AgentTeamLedgerResult<T> { return Object.freeze({ value, committed: false }) }

  /** Durable records in ledger order, unnormalized: normalization is replay work, done record by record against the scratch projection. */
  private rawSortedRecords(): Array<[AgentTeamOperationId, AgentTeamOperation]> {
    return [...this.table.entries()].sort((left, right) => left[1].sequence - right[1].sequence)
  }

  /**
   * Before Attention recorded its cause, inbox rows omitted `source`. Backfill
   * only missing sources in memory so these records still match the rows replay
   * validation derives; already-recorded causes must not be overwritten.
   */
  private repairLegacyAttentionSource(operation: AgentTeamOperation, projection: Projection): AgentTeamOperation {
    const inbox = 'inbox' in operation.data ? operation.data.inbox : undefined
    if (inbox === undefined) return operation
    const threadRows = inbox.attention.set.filter(attention => attention.source === undefined)
    const mainRows = (inbox.mainAttention?.set ?? []).filter(attention => attention.source === undefined)
    if (threadRows.length === 0 && mainRows.length === 0) return operation
    const fallback = this.legacyAttentionSourceOf(operation, projection)
    const withThread = (attention: AgentTeamThreadAttention): AgentTeamThreadAttention => (
      attention.source === undefined ? { ...attention, source: fallback } : attention)
    const withMain = (attention: AgentTeamMainAttention): AgentTeamMainAttention => (
      attention.source === undefined ? { ...attention, source: fallback } : attention)
    const repaired = {
      ...inbox,
      attention: { ...inbox.attention, set: inbox.attention.set.map(withThread) },
      ...(inbox.mainAttention === undefined ? {} : { mainAttention: { ...inbox.mainAttention, set: inbox.mainAttention.set.map(withMain) } }),
    }
    return { ...operation, data: { ...operation.data, inbox: repaired } } as typeof operation
  }

  /**
   * Pre-source rows need the cause implied by their operation and prior follow.
   * Rules 1 Messages could establish mention Attention; rules 2 Messages cannot.
   * The `self` fallback avoids inventing a grant or mention for an unknown cause.
   */
  private legacyAttentionSourceOf(operation: AgentTeamOperation, projection: Projection): AgentTeamAttentionSource {
    switch (operation.kind) {
      case 'team/project-owner-added':
        return 'project-owner'
      case 'team/claim-created':
        return 'claim'
      case 'team/task-changed':
        // A reopen re-establishes its accountable's Attention; close and accept
        // end it instead of starting it, so only a refollow is attributable.
        return 'accountable'
      case 'team/message-sent':
      case 'team/thread-replied':
        // Version 1 delivered Attention through the mention rule, which is the
        // only source version 2 no longer produces.
        return projection.rulesVersion >= 2 ? 'self' : 'mention'
      case 'team/thread-attention-changed':
      case 'team/main-attention-changed':
        return 'self'
      case 'team/thread-read': {
        const target = threadReadTargetOf(operation.data)
        return this.attentionForFrom(projection, operation.data.memberId, target.threadRef)?.source ?? 'self'
      }
      case 'team/main-stream-read':
        return this.mainAttentionForFrom(projection, operation.data.memberId, operation.data.projectRef)?.source ?? 'self'
      case 'team/thread-started':
        return 'thread-author'
      case 'team/task-accountable-changed':
        return 'accountable'
      default:
        return 'self'
    }
  }

  /**
   * Pre-Main-Attention owner grants stored a Main marker without a follow row.
   * Restore the implicit owner follow so these grants still validate. Only the
   * exact marker-only delta qualifies; other omissions must still fail validation.
   */
  private repairLegacyMainAttentionGrant(operation: AgentTeamOperation): AgentTeamOperation {
    if (operation.kind !== 'team/project-owner-added') return operation
    const { inbox, memberId, projectRef } = operation.data
    if (inbox.mainAttention !== undefined) return operation
    const granted = [this.startMainAttention(memberId, projectRef, operation.sequence, 'project-owner')]
    const legacy = this.inboxDelta([], [], [], [], [], [], inbox.mainMarkers?.added ?? [])
    if (!isDeepStrictEqual(inbox, legacy)) return operation
    return { ...operation, data: { ...operation.data, inbox: this.inboxDelta([], [], [], [], [], [], inbox.mainMarkers?.added ?? [], [], [], [], granted) } }
  }

  /**
   * Early Main-Attention grants reset an existing follow to the grant sequence,
   * losing its read watermark. Drop only that exact reset row so replay keeps
   * the prior follow's progress; a first grant must still establish its own row.
   */
  private repairLegacyMainAttentionGrantOverwrite(operation: AgentTeamOperation, projection: Projection): AgentTeamOperation {
    if (operation.kind !== 'team/project-owner-added') return operation
    const { inbox, memberId, projectRef } = operation.data
    const set = inbox.mainAttention?.set ?? []
    if (set.length !== 1) return operation
    if (this.mainAttentionForFrom(projection, memberId, projectRef) === undefined) return operation
    const overwrite = [this.startMainAttention(memberId, projectRef, operation.sequence, 'project-owner')]
    if (!isDeepStrictEqual(set, overwrite)) return operation
    return { ...operation, data: { ...operation.data,
      inbox: this.inboxDelta([], [], [], [], [], [], inbox.mainMarkers?.added ?? [], [], [], [], [], []) } }
  }

  /**
   * Pre-Main-Attention reads stored consumed markers and `readThroughSequence`,
   * not a follow row. Restore that row for advancing Agent reads so their read
   * progress survives; only the exact old marker-only receipt qualifies.
   */
  private repairLegacyMainStreamRead(operation: AgentTeamOperation, projection: Projection): AgentTeamOperation {
    if (operation.kind !== 'team/main-stream-read') return operation
    const { inbox, memberId, projectRef, readThroughSequence } = operation.data
    if (memberId === AGENT_TEAM_HUMAN_MEMBER_ID || inbox.mainAttention !== undefined) return operation
    const attention = this.mainAttentionForFrom(projection, memberId, projectRef)
    if (attention === undefined) return operation
    if (!isDeepStrictEqual(inbox, this.inboxDelta([], [], [], [], [], [], [], inbox.mainMarkers?.removed ?? []))) return operation
    // A read that advanced nothing is a shape this build still writes: a read
    // consuming only markers leaves the watermark alone, so repairing it would
    // mint a row the current replay expectation refuses.
    if (!this.prepareMainReadFrom(projection, memberId, projectRef, readThroughSequence).advances) return operation
    const advanced = Object.freeze({ ...attention, readThroughSequence: Math.max(attention.readThroughSequence, readThroughSequence) })
    return { ...operation, data: { ...operation.data,
      inbox: this.inboxDelta([], [], [], [], [], [], [], inbox.mainMarkers?.removed ?? [], [], [], [advanced]) } }
  }

  /**
   * Before taskless-Thread cleanup, Project archival and member removal used
   * only Task-backed Threads. Expand only that exact old inbox so these records
   * still validate without accepting arbitrary missing cleanup as legacy data.
   */
  private repairLegacyProjectCleanup(operation: AgentTeamOperation, projection: Projection): AgentTeamOperation {
    if (operation.kind === 'team/project-archived') {
      const projectRef = operation.data.project.projectRef
      const expected = this.projectArchivalInboxFrom(projection, this.projectThreadRefsFrom(projection, projectRef), projectRef)
      if (!isDeepStrictEqual(operation.data.inbox, expected)
        && isDeepStrictEqual(operation.data.inbox, this.projectArchivalInboxFrom(projection, this.legacyProjectThreadRefs(projection, projectRef), projectRef))) {
        return { ...operation, data: { ...operation.data, inbox: expected } }
      }
      return operation
    }
    if (operation.kind === 'team/project-member-removed') {
      const { projectRef, memberId } = operation.data
      const expected = this.removeMemberThreadInboxFrom(projection, memberId, this.projectThreadRefsFrom(projection, projectRef), new Set([projectRef]))
      if (!isDeepStrictEqual(operation.data.inbox, expected)
        && isDeepStrictEqual(operation.data.inbox, this.removeMemberThreadInboxFrom(projection, memberId, this.legacyProjectThreadRefs(projection, projectRef), new Set([projectRef])))) {
        return { ...operation, data: { ...operation.data, inbox: expected } }
      }
      return operation
    }
    return operation
  }

  /** Reproduce the Task-only cleanup era's scope to distinguish old omissions from forged inboxes. */
  private legacyProjectThreadRefs(projection: Projection, projectRef: AgentTeamProjectRef): Set<AgentTeamThreadRef> {
    return new Set([...projection.tasks.values()].filter(task => task.projectRef === projectRef).map(task => task.threadRef))
  }

  /**
   * Before Message/fact timestamps, Thread-read snapshots stored bare anchors
   * and facts. Resolve their instants from originating operations so old reads
   * still validate. Slim receipts carry no snapshots and must pass through;
   * normalization never writes either stored format back.
   */
  private normalizeOperation(operation: AgentTeamOperation, occurrences: Map<AgentTeamMessageRef, string>, instants: Map<number, string>): AgentTeamOperation {
    if (operation.kind !== 'team/thread-read' || !isThreadReadSnapshot(operation.data)) return operation
    const data = operation.data
    const stamp = (message: AgentTeamStoredMessage): AgentTeamMessage => (
      message.occurredAt === undefined
        ? { ...message, occurredAt: occurrences.get(message.messageRef) ?? operation.occurredAt }
        : { ...message, occurredAt: message.occurredAt }
    )
    const stampEnvelope = (envelope: AgentTeamStoredThreadFact): AgentTeamThreadFact => envelope.kind === 'message'
      ? { kind: 'message', sequence: envelope.sequence, message: stamp(envelope.message), mentions: envelope.mentions,
        occurredAt: envelope.occurredAt ?? envelope.message.occurredAt ?? occurrences.get(envelope.message.messageRef) ?? operation.occurredAt }
      : { kind: 'activity', sequence: envelope.sequence, activity: envelope.activity,
        occurredAt: envelope.occurredAt ?? instants.get(envelope.sequence) ?? operation.occurredAt }
    const facts = data.facts.map((fact): AgentTeamThreadReadFact => (
      { ...fact, fact: stampEnvelope(fact.fact) }
    ))
    return { ...operation, data: { ...data, anchor: stamp(data.anchor), facts } }
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.operationTail.then(operation)
    this.operationTail = result.then(() => {}, () => {})
    return result
  }
}
