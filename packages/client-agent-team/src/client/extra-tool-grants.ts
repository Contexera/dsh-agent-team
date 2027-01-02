/**
 * Team settings' extra tool-name grant pool editor.
 *
 * The Host Remote (`extraToolGrants` / `mutateExtraToolGrants`) is the durable
 * authority for approvals, scope changes, revocations, and shared-to-per-member
 * transitions. This controller holds only the browser view state, search filter,
 * and pending conversion preview.
 * @module @contexera/dsh-agent-team/client/extra-tool-grants
 */

import { useSyncExternalStore } from 'react'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type {
  AgentTeamExtraToolGrantView,
  AgentTeamExtraToolGrantsResult,
  AgentTeamExtraToolMemberSummary,
  AgentTeamMcpApprovalAttribution,
  AgentTeamMcpServerView,
  AgentTeamMcpServiceSummary,
  AgentTeamMemberId,
  AgentTeamMutateExtraToolGrantsRequest,
  AgentTeamMutateExtraToolGrantsResult,
  AgentTeamProbeMcpServerRequest,
  AgentTeamProbeMcpServerResult,
} from '@contexera/dsh-agent-team/types'

export function isGrantUnavailable(grant: AgentTeamExtraToolGrantView): boolean {
  return !!grant.serviceRetired || (!grant.registered && !grant.onDemand)
}

export function grantAvailabilityLabel(
  grant: AgentTeamExtraToolGrantView,
  t: (key: 'extraToolsMcpServiceRetired' | 'extraToolsOnDemandBadge' | 'extraToolsOfflineBadge') => string,
): string {
  if (grant.serviceRetired) return t('extraToolsMcpServiceRetired')
  if (grant.onDemand) return t('extraToolsOnDemandBadge')
  return grant.registered ? '' : t('extraToolsOfflineBadge')
}

export interface ExtraToolGrantsRemote {
  load(): Promise<RemoteResult<AgentTeamExtraToolGrantsResult>>
  mutate(request: AgentTeamMutateExtraToolGrantsRequest): Promise<RemoteResult<AgentTeamMutateExtraToolGrantsResult>>
  probeMcpServer?(request: AgentTeamProbeMcpServerRequest): Promise<RemoteResult<AgentTeamProbeMcpServerResult>>
}

export interface ExtraToolGrantsDeps {
  readonly remote: ExtraToolGrantsRemote
}

export type ExtraToolListStatus = 'loading' | 'ready' | 'error'

export type ExtraToolNotice =
  | { readonly kind: 'saved' }
  | { readonly kind: 'rejected'; readonly message: string }
  | { readonly kind: 'failed'; readonly message: string }
  | {
    readonly kind: 'conflict'
    readonly message: string
    readonly latestGrants?: readonly AgentTeamExtraToolGrantView[] | undefined
    readonly reloadFailure?: string | undefined
  }

export interface ExtraToolConvertPreview {
  readonly name: string
  readonly sourceFence: string
  readonly retainMemberIds: readonly AgentTeamMemberId[]
}

export interface ExtraToolGrantsState {
  readonly status: ExtraToolListStatus
  readonly error?: string | undefined
  readonly writable: boolean
  readonly profileScopeAvailable: boolean
  readonly settingsFence?: string | undefined
  readonly configId: string
  readonly catalog: readonly string[]
  readonly grants: readonly AgentTeamExtraToolGrantView[]
  readonly members: readonly AgentTeamExtraToolMemberSummary[]
  readonly mcpManagerAvailable: boolean
  readonly mcpServers: readonly AgentTeamMcpServerView[]
  readonly mcpServices: readonly AgentTeamMcpServiceSummary[]
  readonly probingServer?: string | undefined
  readonly search: string
  readonly saving: boolean
  readonly awaitingReview: boolean
  readonly pendingConvert?: ExtraToolConvertPreview | undefined
  readonly notice?: ExtraToolNotice | undefined
}

export function extraToolGrantsLocked(state: ExtraToolGrantsState): boolean {
  return state.status !== 'ready' || !state.writable || state.settingsFence === undefined || state.saving || state.probingServer !== undefined || state.awaitingReview
}

export interface ExtraToolGrantsFace {
  getSnapshot(): ExtraToolGrantsState
  subscribe(listener: () => void): () => void
  load(): void
  setSearch(text: string): void
  approve(name: string, scope?: 'member' | 'shared', mcp?: AgentTeamMcpApprovalAttribution): void
  revoke(name: string): void
  shareAll(name: string): void
  confirmAttribution(name: string, serverName: string, rawName: string): void
  retireService(serviceId: string): void
  probeMcpServer(serverName: string): void
  beginConvertToMember(name: string): void
  toggleRetainMember(memberId: AgentTeamMemberId): void
  cancelConvert(): void
  confirmConvert(): void
  acknowledgeConflict(): void
}

type MutableState = { -readonly [K in keyof ExtraToolGrantsState]: ExtraToolGrantsState[K] }

const INITIAL: ExtraToolGrantsState = Object.freeze({
  status: 'loading',
  writable: false,
  profileScopeAvailable: false,
  configId: '',
  catalog: Object.freeze([]),
  grants: Object.freeze([]),
  members: Object.freeze([]),
  mcpManagerAvailable: false,
  mcpServers: Object.freeze([]),
  mcpServices: Object.freeze([]),
  search: '',
  saving: false,
  awaitingReview: false,
})

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function failureCodeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const code = Reflect.get(error, 'code')
  return typeof code === 'string' ? code : undefined
}

/**
 * Host-driven extra tool grant controller. Every mutation sends the latest
 * Host `settingsFence`; a conflict reloads fresh Host state, invalidates any
 * stale conversion preview, and requires explicit Human review before another write.
 */
export class ExtraToolGrantsController implements ExtraToolGrantsFace {
  private readonly store: SnapshotStore<MutableState>
  private loadGeneration = 0

  constructor(private readonly deps: ExtraToolGrantsDeps) {
    this.store = createSnapshotStore(INITIAL as MutableState, { flush: 'sync' })
  }

  readonly getSnapshot = (): ExtraToolGrantsState => this.store.getSnapshot()

  readonly subscribe = (listener: () => void): (() => void) => this.store.subscribe(listener)

  readonly load = (): void => {
    const state = this.getSnapshot()
    if (state.saving || state.probingServer !== undefined) return
    const generation = ++this.loadGeneration
    this.store.set({
      ...state,
      status: 'loading',
      error: undefined,
      notice: state.awaitingReview ? state.notice : undefined,
    })
    void Promise.resolve().then(() => this.deps.remote.load()).then(
      (response) => {
        if (generation !== this.loadGeneration) return
        if (!response.ok) {
          this.store.set({
            ...this.getSnapshot(),
            status: 'error',
            error: response.error.message,
            writable: false,
            settingsFence: undefined,
            pendingConvert: undefined,
          })
          return
        }
        this.acceptSnapshot(response.value)
      },
      (error: unknown) => {
        if (generation !== this.loadGeneration) return
        this.store.set({
          ...this.getSnapshot(),
          status: 'error',
          error: messageOf(error),
          writable: false,
          settingsFence: undefined,
          pendingConvert: undefined,
        })
      },
    )
  }

  readonly setSearch = (text: string): void => {
    this.store.update((draft) => { draft.search = text })
  }

  readonly approve = (name: string, scope: 'member' | 'shared' = 'member', mcp?: AgentTeamMcpApprovalAttribution): void => {
    this.runMutation({ kind: 'approve', name, scope, ...(mcp === undefined ? {} : { mcp }) })
  }

  readonly revoke = (name: string): void => {
    this.runMutation({ kind: 'revoke', name })
  }

  readonly shareAll = (name: string): void => {
    this.runMutation({ kind: 'set-scope', name, scope: 'shared' })
  }

  readonly confirmAttribution = (name: string, serverName: string, rawName: string): void => {
    this.runMutation({ kind: 'confirm-attribution', name, serverName, rawName })
  }

  readonly retireService = (serviceId: string): void => {
    this.runMutation({ kind: 'retire-service', serviceId })
  }

  readonly probeMcpServer = (serverName: string): void => {
    const state = this.getSnapshot()
    if (this.deps.remote.probeMcpServer === undefined || state.status !== 'ready' || state.saving || state.awaitingReview || state.probingServer !== undefined) return
    this.store.set({ ...state, probingServer: serverName, notice: undefined })
    void Promise.resolve().then(() => this.deps.remote.probeMcpServer!({ serverName })).then(
      (response) => {
        if (!response.ok) {
          this.store.set({
            ...this.getSnapshot(),
            probingServer: undefined,
            notice: { kind: 'failed', message: response.error.message },
          })
          return
        }
        this.acceptSnapshot(response.value.grants, 'probe')
      },
      (error: unknown) => {
        this.store.set({
          ...this.getSnapshot(),
          probingServer: undefined,
          notice: { kind: 'failed', message: messageOf(error) },
        })
      },
    )
  }

  readonly beginConvertToMember = (name: string): void => {
    const state = this.getSnapshot()
    if (extraToolGrantsLocked(state) || !state.profileScopeAvailable || state.settingsFence === undefined) return
    this.store.set({
      ...state,
      pendingConvert: Object.freeze({
        name,
        sourceFence: state.settingsFence,
        retainMemberIds: Object.freeze([]),
      }),
      notice: undefined,
    })
  }

  readonly toggleRetainMember = (memberId: AgentTeamMemberId): void => {
    const state = this.getSnapshot()
    const preview = state.pendingConvert
    if (preview === undefined || extraToolGrantsLocked(state)) return
    const next = new Set(preview.retainMemberIds)
    if (next.has(memberId)) next.delete(memberId)
    else next.add(memberId)
    this.store.set({
      ...state,
      pendingConvert: Object.freeze({
        ...preview,
        retainMemberIds: Object.freeze([...next]),
      }),
    })
  }

  readonly cancelConvert = (): void => {
    const state = this.getSnapshot()
    if (state.saving || state.pendingConvert === undefined) return
    this.store.set({ ...state, pendingConvert: undefined })
  }

  readonly confirmConvert = (): void => {
    const state = this.getSnapshot()
    const preview = state.pendingConvert
    if (preview === undefined || extraToolGrantsLocked(state)) return
    this.runMutation(
      { kind: 'convert-to-member', name: preview.name, retainMemberIds: preview.retainMemberIds },
      preview.sourceFence,
    )
  }

  readonly acknowledgeConflict = (): void => {
    const state = this.getSnapshot()
    if (!state.awaitingReview || state.status !== 'ready' || state.notice?.kind !== 'conflict' || state.notice.latestGrants === undefined) return
    this.store.set({
      ...state,
      awaitingReview: false,
      notice: undefined,
    })
  }

  private runMutation(action: AgentTeamMutateExtraToolGrantsRequest['action'], fenceOverride?: string): void {
    const state = this.getSnapshot()
    const expectedFence = fenceOverride ?? state.settingsFence
    if (extraToolGrantsLocked(state) || expectedFence === undefined) return
    this.store.set({ ...state, saving: true, notice: undefined })
    void Promise.resolve().then(() => this.deps.remote.mutate({ expectedFence, action })).then(
      (response) => {
        if (!response.ok) {
          if (response.error.code === 'settings/conflict') {
            void this.recoverConflict(response.error.message)
            return
          }
          this.store.set({
            ...this.getSnapshot(),
            saving: false,
            notice: response.error.code === 'settings/rejected'
              ? { kind: 'rejected', message: response.error.message }
              : { kind: 'failed', message: response.error.message },
          })
          return
        }
        this.acceptSnapshot(response.value, 'saved')
      },
      (error: unknown) => {
        this.store.set({
          ...this.getSnapshot(),
          saving: false,
          notice: {
            kind: failureCodeOf(error) === 'settings/rejected' ? 'rejected' : 'failed',
            message: messageOf(error),
          },
        })
      },
    )
  }

  private async recoverConflict(message: string): Promise<void> {
    const generation = ++this.loadGeneration
    this.store.set({
      ...this.getSnapshot(),
      saving: false,
      awaitingReview: true,
      pendingConvert: undefined,
      notice: { kind: 'conflict', message },
    })
    try {
      const response = await this.deps.remote.load()
      if (generation !== this.loadGeneration) return
      if (!response.ok) throw new Error(response.error.message)
      this.acceptSnapshot(response.value)
    } catch (error) {
      if (generation !== this.loadGeneration) return
      this.store.set({
        ...this.getSnapshot(),
        status: 'error',
        error: messageOf(error),
        settingsFence: undefined,
        pendingConvert: undefined,
        notice: {
          kind: 'conflict',
          message,
          reloadFailure: messageOf(error),
        },
      })
    }
  }

  private acceptSnapshot(value: AgentTeamExtraToolGrantsResult, source: 'read' | 'probe' | 'saved' = 'read'): void {
    const state = this.getSnapshot()
    const conflict = state.awaitingReview && state.notice?.kind === 'conflict' ? state.notice : undefined
    const pendingConvert = source !== 'saved' && state.pendingConvert !== undefined && state.pendingConvert.sourceFence === value.settingsFence
      ? state.pendingConvert
      : undefined
    this.store.set({
      ...state,
      status: 'ready',
      error: undefined,
      writable: value.writable,
      profileScopeAvailable: value.profileScopeAvailable,
      settingsFence: value.settingsFence,
      configId: value.configId,
      catalog: Object.freeze([...value.catalog]),
      grants: Object.freeze([...value.grants]),
      members: Object.freeze([...value.members]),
      mcpManagerAvailable: value.mcpManagerAvailable ?? false,
      mcpServers: Object.freeze([...(value.mcpServers ?? [])]),
      mcpServices: Object.freeze([...(value.mcpServices ?? [])]),
      saving: false,
      probingServer: undefined,
      awaitingReview: conflict !== undefined,
      pendingConvert,
      notice: source === 'saved' ? { kind: 'saved' } : conflict === undefined ? undefined : {
        kind: 'conflict',
        message: conflict.message,
        latestGrants: Object.freeze([...value.grants]),
      },
    })
  }
}

/** Subscribe one settings section to the Host-backed grant controller. */
export function useExtraToolGrants(face: ExtraToolGrantsFace): ExtraToolGrantsState {
  return useSyncExternalStore(face.subscribe, face.getSnapshot, face.getSnapshot)
}
