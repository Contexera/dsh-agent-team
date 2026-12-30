/** Remote contracts for composer attachments, the Human profile and avatar, sidebar order, environment and tool catalog. */
import type { WorkspaceId } from "@deepseek-ai/dsh-workspace"
<<<<<<< HEAD
import type { AgentTeamAttachmentId, AgentTeamMemberId, AgentTeamMemberServiceSubscription, AgentTeamRequestId } from "./entities.ts"
||||||| parent of 4c1d2552 (feat: let agents have their own picture)
import type { AgentTeamAttachmentId, AgentTeamRequestId } from "./entities.ts"
=======
import type { AgentTeamAttachmentId, AgentTeamMemberId, AgentTeamRequestId } from "./entities.ts"
>>>>>>> 4c1d2552 (feat: let agents have their own picture)

/** Upload one composer attachment into the Team attachment cache. */
export interface AgentTeamPutAttachmentRequest {
  readonly requestId: AgentTeamRequestId
  readonly workspaceId: WorkspaceId
  readonly name: string
  readonly mediaType?: string | undefined
  readonly bytesBase64: string
}

export interface AgentTeamPutAttachmentResult {
  readonly attachmentId: AgentTeamAttachmentId
  /** Absolute path members read the bytes from; stable for the cache lifetime. */
  readonly path: string
  readonly name: string
  readonly byteSize: number
  readonly mediaType: string
}

/** Read one uploaded attachment back for client-side display. */
export interface AgentTeamGetAttachmentRequest {
  readonly attachmentId: AgentTeamAttachmentId
}

export interface AgentTeamGetAttachmentResult {
  readonly name: string
  readonly mediaType: string
  readonly byteSize: number
  readonly bytesBase64: string
}

/** Native desktop action for one cached attachment; both use the Host's own file associations. */
export type AgentTeamAttachmentAction = 'open' | 'reveal'

/** Open or reveal one cached attachment in the serving desktop's default application or file manager. */
export interface AgentTeamOpenAttachmentRequest {
  readonly attachmentId: AgentTeamAttachmentId
  /** Defaults to `open`; `reveal` shows the file in the file manager instead. */
  readonly action?: AgentTeamAttachmentAction | undefined
  /** A handler id previously returned by `attachmentApplications`; omitted uses the OS default handler. */
  readonly application?: string | undefined
}

export interface AgentTeamOpenAttachmentResult {
  /** False when the Host has no desktop opener (for example a headless Linux server); failed opens reject instead. */
  readonly opened: boolean
}

/** List the OS handlers currently registered for one cached attachment. */
export interface AgentTeamAttachmentApplicationsRequest {
  readonly attachmentId: AgentTeamAttachmentId
}

/** One OS-registered handler for a cached attachment, mirroring the Host file-association metadata. */
export interface AgentTeamAttachmentApplication {
  readonly id: string
  readonly name: string
  readonly default: boolean
  /** PNG or SVG data URL, or null when the desktop supplies no icon. */
  readonly icon: string | null
}

/** Human profile read: name + avatar reference + version footnote facts. */
export interface AgentTeamHumanProfileRequest {
}

export interface AgentTeamHumanProfileResult {
  readonly name: string
  readonly avatarRef?: string | undefined
  /** Opaque Host-instance plus settings-revision fence; return it verbatim on the next profile write. */
  readonly settingsFence?: string | undefined
  /** Bundle version shown in the settings footnote. */
  readonly version: string
  /** Repository home the footnote links to. */
  readonly repoUrl: string
  /** A newer published release, when known. Best-effort and cached Host-side (npm `latest`, 12 h TTL, silent on failure); absent until a background refresh observes one. */
  readonly latestVersion?: string | undefined
}

/**
 * Read of the Human's own sidebar row order: one map from `<workspaceId>|projects`
 * or `<workspaceId>|agents` to the refs in the order the Human dragged them.
 * Presentation only; no Agent tool reads or writes it.
 */
export interface AgentTeamSidebarOrderRequest {
}

export interface AgentTeamSidebarOrderResult {
  readonly lists: Readonly<Record<string, readonly string[]>>
}

/** Replace one list's saved order; the Host judges the key and the refs, then answers with the whole map. */
export interface AgentTeamSidebarOrderWriteRequest {
  readonly key: string
  readonly refs: readonly string[]
}

/** Local environment read: how the running DSH compares to the declared support line. */
export interface AgentTeamEnvironmentRequest {
}

/** `undetermined` answers every fact this Host cannot establish (unreadable runtime version, unstated support range) and is never a guessed verdict; the two causes are indistinguishable to the reader and recorded only in `reason`. */
export type AgentTeamEnvironmentVerdict = 'ok' | 'out-of-range' | 'undetermined'

/** Declared DSH support line, stated in words by the page rather than as a range string. */
export interface AgentTeamEnvironmentSupportRange {
  /** Lower bound of the declared range, which is also the certified baseline. */
  readonly lower: string
  /** Exclusive upper bound of the declared range. */
  readonly upper: string
}

export interface AgentTeamEnvironmentResult {
  readonly verdict: AgentTeamEnvironmentVerdict
  /** Host-side diagnostic behind an `undetermined` verdict; not rendered as user copy. */
  readonly reason?: string | undefined
  readonly bundleVersion?: string | undefined
  /** The running DSH version the page states it is running; distinct from `certifiedDshVersion`, the line this bundle declares. */
  readonly dshVersion?: string | undefined
  /** Lower bound of the declared range: the certified, actually-tested DSH line. */
  readonly certifiedDshVersion?: string | undefined
  readonly supportRange?: AgentTeamEnvironmentSupportRange | undefined
}

/**
 * Discovery read of global and live Member-scoped tool registrations. It names
 * tools the profile could grant; it is not a step-admission snapshot and never
 * claims which plugin registered a name.
 */
export interface AgentTeamToolCatalogRequest {
}

export interface AgentTeamToolCatalogResult {
  /** Exact names only, sorted for stable display, with Team-owned names removed. */
  readonly names: readonly string[]
}

/** Human display-name write against the settings revision the page read. */
export interface AgentTeamSetHumanProfileRequest {
  readonly name: string
  readonly expectedFence: string
}

/** Resolved Human profile after a write. */
export interface AgentTeamSetHumanProfileResult {
  readonly name: string
  readonly avatarRef?: string | undefined
  readonly settingsFence?: string | undefined
}

/** Prepare and commit one replacement avatar as a single settings intent. */
export interface AgentTeamPutHumanAvatarRequest {
  readonly name: string
  readonly mediaType?: string | undefined
  readonly bytesBase64: string
  readonly expectedFence: string
}

export interface AgentTeamPutHumanAvatarResult {
  readonly name: string
  readonly avatarRef?: string | undefined
  readonly settingsFence?: string | undefined
}

/** Read one human avatar back for client-side display. */
export interface AgentTeamGetHumanAvatarRequest {
  readonly avatarRef: string
}

export interface AgentTeamGetHumanAvatarResult {
  readonly name: string
  readonly mediaType: string
  readonly byteSize: number
  readonly bytesBase64: string
}

/** Replace the profile's avatar reference with the explicit no-avatar sentinel. */
export interface AgentTeamRemoveHumanAvatarRequest {
  readonly expectedFence: string
}

export interface AgentTeamRemoveHumanAvatarResult {
  readonly name: string
  readonly avatarRef?: string | undefined
  readonly settingsFence?: string | undefined
}

export type AgentTeamExtraToolGrantSource = 'legacy-shared' | 'pool-shared' | 'pool-member'

export type AgentTeamMcpObservedMode = 'on-demand' | 'eager' | 'unknown'

export interface AgentTeamMcpDiscoveredTool {
  readonly rawName: string
  readonly publicName: string
  /** Empty string when unloaded and only raw name was returned by probe. */
  readonly description: string
  readonly registered: boolean
  /** True when multiple probed MCP servers map to this same publicName. */
  readonly ambiguous: boolean
  readonly ambiguousWith?: readonly string[] | undefined
  readonly eligible: boolean
  readonly ineligibleReason?: 'baseline' | 'reserved' | 'loader' | undefined
  /** True when this tool name was previously approved or revoked in this profile, so approving it is a re-approval skipped by existing subscriptions. */
  readonly previouslyRevokedOrApproved?: boolean | undefined
  /** Active/suspended Member IDs subscribed to this server's active service who will immediately receive this tool on first approval. */
  readonly subscriberMemberIds?: readonly AgentTeamMemberId[] | undefined
}

export interface AgentTeamMcpServerView {
  readonly serverName: string
  readonly configured: boolean
  readonly connectionState: string
  /** Never fabricated from `list()`; inferred only from live observed registrations. */
  readonly observedMode: AgentTeamMcpObservedMode
  /** Active stable service identity in this profile when already confirmed. */
  readonly serviceId?: string | undefined
  readonly probed: boolean
  readonly probedAt?: string | undefined
  readonly probeOk?: boolean | undefined
  readonly probeTruncated?: boolean | undefined
  readonly probeError?: string | undefined
  readonly probeStage?: string | undefined
  readonly tools: readonly AgentTeamMcpDiscoveredTool[]
}

export interface AgentTeamMcpServiceSummary {
  readonly serviceId: string
  readonly serverName: string
  readonly createdRevision: number
  readonly retiredRevision?: number | undefined
  readonly active: boolean
  readonly managed: boolean
  readonly connectionState?: string | undefined
}

export interface AgentTeamExtraToolGrantView {
  readonly name: string
  readonly source: AgentTeamExtraToolGrantSource
  /** Present for pool entries; absent for legacy #82 shared entries. */
  readonly grantId?: string | undefined
  /** Monotonic approval revision for pool entries. */
  readonly approvedRevision?: number | undefined
  /** Whether this exact name is currently registered in the Host discovery catalog. */
  readonly registered: boolean
  /** A verified service currently offers a loader or an eager definition for this grant. */
  readonly onDemand?: boolean | undefined
  /** Whether this exact name is a known or active preset baseline tool. */
  readonly isBaseline: boolean
  /** Non-archived, non-inactive Members currently assigned this pool-member grantId in this profile scope. */
  readonly assignedMemberIds: readonly AgentTeamMemberId[]
  /** Verified stable MCP service identifier when confirmed by the Human. */
  readonly serviceId?: string | undefined
  /** Managed MCP server name resolved from `serviceId`, when known. */
  readonly serverName?: string | undefined
  /** True when the grant's `serviceId` has been retired. */
  readonly serviceRetired?: boolean | undefined
  /** Raw tool name within that MCP service when confirmed by the Human. */
  readonly rawName?: string | undefined
}

export interface AgentTeamExtraToolMemberSummary {
  readonly memberId: AgentTeamMemberId
  readonly handle: string
  readonly state: 'enabled' | 'suspended'
  readonly workspaceId: WorkspaceId
  readonly workspaceIds: readonly WorkspaceId[]
  /** Active pool-member grantIds directly assigned to this Member in this profile scope. */
  readonly personalGrantIds: readonly string[]
  /** Confirmed verified MCP service subscriptions for this Member in this profile scope. */
  readonly serviceSubscriptions?: readonly AgentTeamMemberServiceSubscription[] | undefined
  /** Active pool-member grantIds currently granted to this Member via active service subscriptions. */
  readonly subscribedGrantIds?: readonly string[] | undefined
  /** Active pool-member grantIds skipped by subscriptions until re-confirmed (and not directly assigned). */
  readonly pendingReapprovalGrantIds?: readonly string[] | undefined
}

/** Host-authoritative read of this profile's extra tool grants, discovery catalog, and per-Member assignments. */
export interface AgentTeamExtraToolGrantsRequest {
}

export interface AgentTeamExtraToolGrantsResult {
  readonly settingsFence?: string | undefined
  readonly writable: boolean
  /** False when the Host cannot confirm the current profile name; per-member writes are refused while false. */
  readonly profileScopeAvailable: boolean
  readonly profileName?: string | undefined
  readonly configId: string
  /** Current monotonic revision of this profile's grant pool (`0` before first pool write). */
  readonly poolRevision?: number | undefined
  readonly catalog: readonly string[]
  readonly grants: readonly AgentTeamExtraToolGrantView[]
  readonly members: readonly AgentTeamExtraToolMemberSummary[]
  /** Whether DSH's optional `mcpManager` service is mounted on this Host. */
  readonly mcpManagerAvailable?: boolean | undefined
  /** Managed MCP servers visible via `mcpManager.list()` plus any explicit Human probe snapshots. */
  readonly mcpServers?: readonly AgentTeamMcpServerView[] | undefined
  /** Confirmed stable MCP service identities in this profile's grant pool (consumed by Web and service subscriptions). */
  readonly mcpServices?: readonly AgentTeamMcpServiceSummary[] | undefined
}

export interface AgentTeamMcpApprovalAttribution {
  readonly serverName: string
  readonly rawName: string
}

export type AgentTeamMutateExtraToolGrantsAction =
  | {
    readonly kind: 'approve'
    readonly name: string
    readonly scope?: 'member' | 'shared' | undefined
    /** Human-confirmed MCP attribution; Host verifies probe evidence and exact `publicToolName(serverName, rawName) === name`. */
    readonly mcp?: AgentTeamMcpApprovalAttribution | undefined
  }
  | { readonly kind: 'revoke'; readonly name: string }
  | { readonly kind: 'set-scope'; readonly name: string; readonly scope: 'shared' }
  | { readonly kind: 'convert-to-member'; readonly name: string; readonly retainMemberIds: readonly AgentTeamMemberId[] }
  | {
    readonly kind: 'confirm-attribution'
    readonly name: string
    readonly serverName: string
    readonly rawName: string
  }
  | { readonly kind: 'retire-service'; readonly serviceId: string }

/** Human write to the profile's extra tool grant pool and legacy shared list, fenced by settings revision. */
export interface AgentTeamMutateExtraToolGrantsRequest {
  readonly expectedFence: string
  readonly action: AgentTeamMutateExtraToolGrantsAction
}

export interface AgentTeamMutateExtraToolGrantsResult extends AgentTeamExtraToolGrantsResult {
  /** Newly minted approval ID when an approve, set-scope, convert-to-member, or confirm-attribution created one. */
  readonly mintedGrantId?: string | undefined
  /** Stable MCP service ID created or resolved by the mutation, when applicable. */
  readonly serviceId?: string | undefined
}

/** Explicit Human-triggered probe of one managed MCP server (never run automatically on page load or Manager query). */
export interface AgentTeamProbeMcpServerRequest {
  readonly serverName: string
}

export interface AgentTeamProbeMcpServerResult {
  readonly server: AgentTeamMcpServerView
  readonly grants: AgentTeamExtraToolGrantsResult
}

/** Store or replace one Member's avatar. */
export interface AgentTeamPutMemberAvatarRequest {
  readonly memberId: AgentTeamMemberId
  readonly name: string
  readonly mediaType?: string | undefined
  readonly bytesBase64: string
}

export interface AgentTeamPutMemberAvatarResult {
  readonly memberId: AgentTeamMemberId
}

export interface AgentTeamGetMemberAvatarRequest {
  readonly memberId: AgentTeamMemberId
}

/** `avatar` is absent for a Member without an avatar. */
export interface AgentTeamGetMemberAvatarResult {
  readonly avatar?: { readonly mediaType: string; readonly bytesBase64: string } | undefined
}

export interface AgentTeamRemoveMemberAvatarRequest {
  readonly memberId: AgentTeamMemberId
}

export interface AgentTeamRemoveMemberAvatarResult {
  readonly memberId: AgentTeamMemberId
}
