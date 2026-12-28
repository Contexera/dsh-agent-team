/**
 * Host-owned Team manager Session lifecycle. One runtime exists per Host and
 * owns the private per-Workspace pointer store, per-Workspace serialized
 * operation chains, and one current Agent handle per active Workspace. A
 * successor is prepared under its Workspace's chain and becomes current only
 * at publication. It never creates a Member identity, reads Member policy, or
 * writes Team ledger facts.
 * @module @contexera/dsh-agent-team/manager-session
 */

import { randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import {
  installModelSelection,
  type Agent,
  type AgentHandle,
  type AgentOptions,
} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-api-workspace-controller'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { Workspace, WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { setSandboxMode } from '@deepseek-ai/dsh-sandbox-policy'
import type { MemberSkillProviderMount } from './member-skills.ts'
import {
  initializeWorkspaceManagerAssets,
  workspaceManagerMemoryDirectory,
} from './private-assets.ts'
import { mountMemberSkillProvider } from './member-skills.ts'
import {
  sessionFailureOf,
  type StoredSessionFailure,
  type StoredSessionInspection,
  type StoredSessionReader,
} from './stored-session-reader.ts'
import type { ManagerSessionPointer, ManagerSessionStoreLike } from './manager-session-store.ts'
import {
  installManagerToolPolicy,
  MANAGER_SESSION_PRESET_ID,
  MANAGER_SESSION_TITLE,
  type ManagerToolPolicy,
} from './manager-tool-policy.ts'
import type {
  AgentTeamManagerDiagnostic,
  AgentTeamManagerDiagnosticClass,
  AgentTeamManagerSessionResult,
} from './types.ts'

import { failureMessage } from './recovery.ts'
type RecoverStoredPointer<Result> = () => Result | Promise<Result>

/** The default Workspace as the Host Controller resolved it. */
export interface ManagerWorkspaceValue {
  readonly workspaceId: WorkspaceId
  readonly path: string
}

/**
 * The read-only skills shipped with the bundle for the manager, resolved beside
 * the built module. It is a sibling of the Member core skills, never the same
 * directory: a manager skill must not enter a Member catalog and vice versa.
 */
export const MANAGER_BUNDLED_SKILLS_DIRECTORY = resolve(dirname(fileURLToPath(import.meta.url)), '../manager-skills')

/** Everything the manager runtime consumes from the Host composition. */
export interface ManagerSessionRuntimeDeps {
  readonly ctx: Context
  readonly store: ManagerSessionStoreLike
  readonly reader: Pick<StoredSessionReader, 'read'>
  /** Shared manager directory whose `skills/` subdirectory is mounted for every Workspace's manager. */
  readonly managerPrivateRoot: string
  /** Optional resolver for one Workspace's isolated `memory.md` and `notes/` directory. */
  readonly managerMemoryRoot?: ((workspaceId: WorkspaceId) => string) | undefined
  /** Scanned before the writable private directory, so a same-name private skill never shadows a shipped one. */
  readonly managerBundledSkillsRoot: string
  readonly defaultAgentOptions: () => AgentOptions
  readonly initializeDefaultWorkspace: (signal: AbortSignal) => Promise<ManagerWorkspaceValue | undefined>
}

interface ManagerGeneration {
  readonly workspaceId: WorkspaceId
  readonly handle: AgentHandle
  readonly policy: ManagerToolPolicy
  readonly skills: MemberSkillProviderMount | undefined
}

/** A pointer read that either yielded a value or already prepared the failure result. */
type PointerRead =
  | { readonly ok: true; readonly pointer: ManagerSessionPointer | undefined }
  | { readonly ok: false; readonly result: AgentTeamManagerSessionResult }

type PointerListRead =
  | { readonly ok: true; readonly pointers: readonly ManagerSessionPointer[] }
  | { readonly ok: false; readonly result: AgentTeamManagerSessionResult }

/**
 * The Host's manager Session runtime. Operations on one Workspace serialize
 * through that Workspace's chain while different Workspaces progress
 * independently; the guard reads the in-memory handle map and re-checks the
 * durable per-Workspace pointer before authorizing any call.
 */
export class ManagerSessionRuntime {
  private readonly tails = new Map<WorkspaceId, Promise<void>>()
  private defaultTail: Promise<void> = Promise.resolve()
  private legacyMigration: Promise<void> = Promise.resolve()
  private legacyMigrationClaimed = false
  private readonly current = new Map<WorkspaceId, ManagerGeneration>()
  private readonly workspaceByAgent = new WeakMap<Agent, WorkspaceId>()
  private disposed = false
  private disposal: Promise<void> | undefined
  private readonly abort = new AbortController()

  constructor(private readonly deps: ManagerSessionRuntimeDeps) {}

  /**
   * Restore every registered per-Workspace manager Session at Host startup.
   * Missing or archived pointers are left untouched for the next open to
   * replace; no Session is created during boot.
   */
  preRestore(): Promise<AgentTeamManagerSessionResult | undefined> {
    return this.enqueueDefault(async () => {
      await Promise.all(this.tails.values())
      if (this.disposed) throw new Error('Team manager runtime is disposed')
      const listed = this.listPointers()
      if (!listed.ok) return listed.result
      if (listed.pointers.length === 0) return undefined
      const results = await Promise.all(listed.pointers.map(entry =>
        this.enqueueReporting(entry.workspaceId, () => this.preRestoreLocked(entry.workspaceId))))
      const failures = results.filter(result => result?.status === 'unavailable')
      if (failures.length > 0) {
        for (const extra of failures.slice(1)) {
          this.warn(`additional manager Session pre-restore failure (${extra.diagnostic.class}): ${extra.diagnostic.detail}`)
        }
        return failures[0]
      }
      return results.find(result => result !== undefined)
    })
  }

  /** Ensure one Workspace's durable manager pointer resolves to a usable live Session. */
  open(workspaceId?: WorkspaceId): Promise<AgentTeamManagerSessionResult> {
    if (workspaceId !== undefined) {
      return this.enqueueReporting(workspaceId, () => this.openLocked(workspaceId))
    }
    return this.enqueueDefault(async () => {
      let fallback: Workspace | undefined
      try {
        fallback = await this.workspaceForDefaultCreation()
      } catch (error) {
        return this.unavailable('workspace-unavailable', failureMessage(error))
      }
      if (fallback === undefined) return Object.freeze({ status: 'no-workspace' })
      return this.enqueueReporting(fallback.id, () => this.openLocked(fallback.id))
    })
  }

  /** Replace a Workspace's current Session only while it is still the caller-observed pointer. */
  newConversation(expectedSessionId: SessionId, workspaceId?: WorkspaceId): Promise<AgentTeamManagerSessionResult> {
    if (workspaceId !== undefined) {
      return this.enqueue(workspaceId, () => this.newConversationLocked(workspaceId, expectedSessionId))
    }
    return this.enqueueDefault(async () => {
      const resolved = await this.resolveWorkspaceForReplacement(expectedSessionId)
      if (!resolved.ok) return resolved.result
      return this.enqueue(resolved.workspaceId, () => this.newConversationLocked(resolved.workspaceId, expectedSessionId))
    })
  }

  /** Current and replaced manager Sessions remain Team-owned; an unreadable lineage cannot authorize ordinary reuse. */
  ownsSession(sessionId: SessionId): boolean {
    if (this.disposed) throw new Error('Team manager runtime is disposed')
    return this.deps.store.ownedSessionIds().includes(sessionId)
  }

  /**
   * Resolve the Workspace whose live, currently registered manager this exact
   * Agent is. A tool handler and context plugin ask this themselves:
   * `ownsSession` answers lineage, which a replaced generation still satisfies,
   * so it cannot authorize a call on its own.
   */
  managerWorkspaceForAgent(agent: Agent): WorkspaceId | undefined {
    if (this.disposed) return undefined
    const workspaceId = this.workspaceByAgent.get(agent)
    if (workspaceId === undefined) return undefined
    if (this.current.get(workspaceId)?.handle.agent !== agent) return undefined
    try {
      if (this.deps.store.read(workspaceId)?.sessionId !== agent.id) return undefined
    } catch {
      return undefined
    }
    return this.compositionIsManager(agent) && !this.isArchived(agent.id) ? workspaceId : undefined
  }

  /** Whether this exact Agent is the live, currently registered manager for its Workspace. */
  isCurrentManagerAgent(agent: Agent): boolean {
    return this.managerWorkspaceForAgent(agent) !== undefined
  }

  /** Host teardown: stop every live manager handle and release its policy before the domain closes. */
  async dispose(): Promise<void> {
    if (this.disposal !== undefined) return this.disposal
    this.disposed = true
    this.abort.abort({ kind: 'disposed' })
    this.disposal = Promise.all([this.defaultTail, ...this.tails.values()]).then(async () => {
      await Promise.all(this.tails.values())
      const active = [...this.current.values()]
      this.current.clear()
      await Promise.all(active.map(generation => this.stopGeneration(generation, 'current manager Session disposal failed')))
    })
    return this.disposal
  }

  private enqueueDefault<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.defaultTail.then(async () => {
      if (this.disposed) throw new Error('Team manager runtime is disposed')
      return operation()
    })
    this.defaultTail = run.then(() => {}, () => {})
    return run
  }

  private newConversationLocked(
    targetWorkspaceId: WorkspaceId,
    expectedSessionId: SessionId,
  ): Promise<AgentTeamManagerSessionResult> {
    try {
      const read = this.readPointer(targetWorkspaceId)
      if (!read.ok) return Promise.resolve(read.result)
      const pointer = read.pointer
      // Unlike open and startup, the replacement request propagates async failures.
      if (pointer === undefined) return this.replaceLocked(targetWorkspaceId, undefined)
      if (pointer.sessionId !== expectedSessionId) return this.currentStatusLocked(targetWorkspaceId, pointer)
      return this.replaceLocked(targetWorkspaceId, pointer)
    } catch (error) {
      return Promise.resolve(this.unavailable('runtime', failureMessage(error)))
    }
  }

  private enqueue<T>(workspaceId: WorkspaceId, operation: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(workspaceId) ?? Promise.resolve()
    const run = previous.then(async () => {
      if (this.disposed) throw new Error('Team manager runtime is disposed')
      return operation()
    })
    const settled = run.then(() => {}, () => {})
    this.tails.set(workspaceId, settled)
    void settled.then(() => {
      if (this.tails.get(workspaceId) === settled) this.tails.delete(workspaceId)
    })
    return run
  }

  private enqueueReporting<T>(
    workspaceId: WorkspaceId,
    operation: () => Promise<T>,
  ): Promise<T | AgentTeamManagerSessionResult> {
    return this.enqueue(workspaceId, async () => {
      try {
        return await operation()
      } catch (error) {
        return this.unavailable('runtime', failureMessage(error))
      }
    })
  }

  private async resolveWorkspaceForReplacement(
    expectedSessionId: SessionId,
  ): Promise<{ readonly ok: true; readonly workspaceId: WorkspaceId } | { readonly ok: false; readonly result: AgentTeamManagerSessionResult }> {
    const listed = this.listPointers()
    if (!listed.ok) return listed
    const exact = listed.pointers.find(pointer => pointer.sessionId === expectedSessionId)
      ?? listed.pointers.find(pointer => pointer.previousSessionIds?.includes(expectedSessionId))
    if (exact !== undefined) return { ok: true, workspaceId: exact.workspaceId }
    let fallback: Workspace | undefined
    try {
      fallback = await this.workspaceForDefaultCreation()
    } catch (error) {
      return { ok: false, result: this.unavailable('workspace-unavailable', failureMessage(error)) }
    }
    if (fallback !== undefined) {
      const defaultPointer = listed.pointers.find(pointer => pointer.workspaceId === fallback.id)
      if (defaultPointer !== undefined) return { ok: true, workspaceId: defaultPointer.workspaceId }
    }
    if (listed.pointers.length > 0) return { ok: true, workspaceId: listed.pointers[0]!.workspaceId }
    if (fallback === undefined) return { ok: false, result: Object.freeze({ status: 'no-workspace' }) }
    return { ok: true, workspaceId: fallback.id }
  }

  private registeredAgent(workspaceId: WorkspaceId, pointer: ManagerSessionPointer): Agent | undefined {
    const agent = this.current.get(workspaceId)?.handle.agent
    return agent?.id === pointer.sessionId ? agent : undefined
  }

  private liveStatus(pointer: ManagerSessionPointer, agent: Agent): AgentTeamManagerSessionResult {
    return this.compositionIsManager(agent)
      ? this.ready(pointer)
      : this.unavailable(
        'preset-composition',
        'the live manager Agent has lost its team-manager composition',
        pointer.sessionId,
      )
  }

  private async preRestoreLocked(workspaceId: WorkspaceId): Promise<AgentTeamManagerSessionResult | undefined> {
    const read = this.readPointer(workspaceId)
    if (!read.ok) return read.result
    const pointer = read.pointer
    if (pointer === undefined || this.isArchived(pointer.sessionId)) return undefined
    const agent = this.registeredAgent(workspaceId, pointer)
    if (agent !== undefined) return this.liveStatus(pointer, agent)
    return this.resolveStoredPointer(workspaceId, pointer, {
      archived: () => undefined,
      missing: () => undefined,
      outsideMessage: 'the registered manager Session is already live outside the manager runtime',
    })
  }

  private async openLocked(workspaceId: WorkspaceId): Promise<AgentTeamManagerSessionResult> {
    const read = this.readPointer(workspaceId)
    if (!read.ok) return read.result
    const pointer = read.pointer
    if (pointer === undefined) return this.replaceLocked(workspaceId, undefined)
    const agent = this.registeredAgent(workspaceId, pointer)
    if (agent !== undefined) {
      if (this.isArchived(pointer.sessionId)) return this.replaceLocked(workspaceId, pointer)
      return this.liveStatus(pointer, agent)
    }
    return this.resolveStoredPointer(workspaceId, pointer, {
      archived: () => this.replaceLocked(workspaceId, pointer),
      missing: () => this.replaceLocked(workspaceId, pointer),
      outsideMessage: 'the registered manager Session is already live outside the manager runtime',
    })
  }

  /**
   * Report the pointer a stale replacement observed without creating another
   * Session. Missing and unreadable pointers stay distinct so a damaged log is
   * never silently replaced by a stale caller.
   */
  private async currentStatusLocked(
    workspaceId: WorkspaceId,
    pointer: ManagerSessionPointer,
  ): Promise<AgentTeamManagerSessionResult> {
    const agent = this.registeredAgent(workspaceId, pointer)
    if (agent !== undefined) {
      if (this.isArchived(pointer.sessionId)) {
        return this.unavailable('runtime', 'the current manager Session was archived', pointer.sessionId)
      }
      return this.liveStatus(pointer, agent)
    }
    return this.resolveStoredPointer(workspaceId, pointer, {
      archived: () => this.unavailable('runtime', 'the current manager Session was archived', pointer.sessionId),
      missing: () => this.unavailable(
        'session-unreadable',
        'the current manager Session is missing; reopen the destination to replace it',
        pointer.sessionId,
      ),
      outsideMessage: 'the current manager Session is live outside the manager runtime',
    })
  }

  /** The caller decides whether an archived or missing pointer can be replaced. */
  private async resolveStoredPointer<Recovery extends AgentTeamManagerSessionResult | undefined>(
    workspaceId: WorkspaceId,
    pointer: ManagerSessionPointer,
    options: {
      readonly archived: RecoverStoredPointer<Recovery>
      readonly missing: RecoverStoredPointer<Recovery>
      readonly outsideMessage: string
    },
  ): Promise<AgentTeamManagerSessionResult | Recovery> {
    if (this.isArchived(pointer.sessionId)) return await options.archived()
    if (this.liveOutsideManager(workspaceId, pointer.sessionId)) {
      return this.unavailable('session-unreadable', options.outsideMessage, pointer.sessionId)
    }
    const stored = await this.deps.reader.read(pointer.sessionId, this.abort.signal)
    if (this.disposed) return this.unavailable('runtime', 'Team manager runtime is disposed', pointer.sessionId)
    if (!stored.ok) {
      if (stored.failure.kind === 'missing') return await options.missing()
      return this.readFailure(stored.failure)
    }
    return this.resumeLocked(workspaceId, pointer, stored.inspection, options)
  }

  private async resumeLocked<Recovery extends AgentTeamManagerSessionResult | undefined>(
    workspaceId: WorkspaceId,
    pointer: ManagerSessionPointer,
    inspection: StoredSessionInspection,
    recovery: {
      readonly archived: RecoverStoredPointer<Recovery>
      readonly missing: RecoverStoredPointer<Recovery>
    },
  ): Promise<AgentTeamManagerSessionResult | Recovery> {
    if (this.isArchived(pointer.sessionId)) return recovery.archived()
    const workspace = await this.workspaceForExisting(pointer, inspection)
    if (workspace === undefined) {
      if (!await this.anyUsableWorkspace()) return Object.freeze({ status: 'no-workspace' })
      return this.unavailable(
        'workspace-unavailable',
        'the registered manager Session no longer has a matching usable Workspace',
        pointer.sessionId,
      )
    }
    try {
      await this.provisionWorkspaceAssets(workspace.id)
    } catch (error) {
      return this.unavailable('runtime', `manager private assets could not be provisioned: ${failureMessage(error)}`, pointer.sessionId)
    }

    let installed: ManagerGeneration
    try {
      installed = await this.activate({ persisted: true, sessionId: pointer.sessionId, workspace })
    } catch (error) {
      if (sessionFailureOf(error, pointer.sessionId)?.kind === 'missing') return recovery.missing()
      return this.activationFailure('session-resume', error, pointer.sessionId)
    }

    if (this.disposed) {
      await this.disposeCandidate(installed)
      return this.unavailable('runtime', 'Team manager runtime is disposed', pointer.sessionId)
    }
    try {
      await workspace.attachSession(pointer.sessionId)
    } catch (error) {
      await this.disposeCandidate(installed)
      return this.activationFailure('session-attach', error, pointer.sessionId)
    }
    if (this.disposed) {
      await this.disposeCandidate(installed)
      return this.unavailable('runtime', 'Team manager runtime is disposed', pointer.sessionId)
    }

    const previous = this.publish(workspaceId, installed)
    this.nameSession(installed.handle.agent, workspace)
    await this.disposeRetired(previous)
    return this.ready({ sessionId: pointer.sessionId, workspaceId: workspace.id })
  }

  /**
   * Create, attach, persist, and publish one successor for `workspaceId`.
   * Nothing before the pointer write is visible as that Workspace's current
   * manager; a failure there disposes (and, for an unpublished fresh Session,
   * best-effort archives) the candidate while the old pointer and handle stay
   * untouched.
   */
  private async replaceLocked(
    workspaceId: WorkspaceId,
    previousPointer: ManagerSessionPointer | undefined,
  ): Promise<AgentTeamManagerSessionResult> {
    const workspace = await this.workspaceForTarget(workspaceId)
    if (workspace === undefined) {
      if (!await this.anyUsableWorkspace()) return Object.freeze({ status: 'no-workspace' })
      return this.unavailable(
        'workspace-unavailable',
        `Workspace '${workspaceId}' is not available for the Team manager`,
      )
    }

    const sessionId = `agent-team-manager-${randomUUID()}` as SessionId
    let installed: ManagerGeneration
    try {
      await this.provisionWorkspaceAssets(workspace.id)
      installed = await this.activate({ persisted: false, sessionId, workspace })
    } catch (error) {
      await this.archiveFailedFreshSession(sessionId)
      return this.activationFailure('session-create', error, sessionId)
    }

    try {
      if (this.isArchived(sessionId)) {
        throw new ManagerSetupError('the successor manager Session was archived before attach')
      }
      await workspace.attachSession(sessionId)
      if (this.isArchived(sessionId)) {
        throw new ManagerSetupError('the successor manager Session was archived before pointer persistence')
      }
    } catch (error) {
      await this.rollbackCandidate(installed, 'the successor manager Session could not be prepared')
      if (error instanceof ManagerSetupError) return this.unavailable('runtime', failureMessage(error), sessionId)
      return this.activationFailure('session-attach', error, sessionId)
    }

    if (this.disposed) {
      await this.rollbackCandidate(installed, 'the Team manager runtime was disposed before pointer persistence')
      return this.unavailable('runtime', 'Team manager runtime is disposed', sessionId)
    }

    const nextPointer: ManagerSessionPointer = Object.freeze({
      sessionId,
      workspaceId: workspace.id,
      previousSessionIds: Object.freeze([
        ...previousPointer?.previousSessionIds ?? [],
        ...previousPointer === undefined ? [] : [previousPointer.sessionId],
      ]),
    })
    let persisted: boolean
    try {
      persisted = await this.deps.store.writeIfExpected(workspace.id, previousPointer?.sessionId, nextPointer)
    } catch (error) {
      await this.rollbackCandidate(installed, 'the manager pointer write failed')
      return this.unavailable('pointer-persist', failureMessage(error), sessionId)
    }
    if (!persisted) {
      await this.rollbackCandidate(installed, 'the manager pointer changed before persistence')
      const current = this.readPointer(workspace.id)
      if (!current.ok) return current.result
      return current.pointer === undefined
        ? this.unavailable('pointer-persist', 'the manager pointer changed while persisting the successor', sessionId)
        : this.currentStatusLocked(workspace.id, current.pointer)
    }

    const previous = this.publish(workspace.id, installed)
    this.nameSession(installed.handle.agent, workspace)
    if (this.isArchived(sessionId)) {
      await this.disposeRetired(previous)
      return this.unavailable('runtime', 'the successor manager Session was archived after pointer persistence', sessionId)
    }
    await this.disposeRetired(previous)
    await this.archiveRetired(previous)
    return this.ready(nextPointer)
  }

  private async activate(input: {
    readonly persisted: boolean
    readonly sessionId: SessionId
    readonly workspace: Workspace
  }): Promise<ManagerGeneration> {
    let installedPolicy: ManagerToolPolicy | undefined
    const targetWorkspaceId = input.workspace.id
    const setup = async (agentCtx: Context, agent: Agent) => {
      try {
        await this.deps.ctx.agentPresets.mount(agentCtx, MANAGER_SESSION_PRESET_ID)
        if (!this.compositionIsManager(agent)) {
          throw new Error(`expected the isolated '${MANAGER_SESSION_PRESET_ID}' preset`)
        }
        installedPolicy = installManagerToolPolicy(agentCtx, agent, {
          ctx: this.deps.ctx,
          isCurrentAgent: subject => this.current.get(targetWorkspaceId)?.handle.agent === subject,
          pointerSessionId: () => this.deps.store.read(targetWorkspaceId)?.sessionId,
          isArchived: sessionId => this.isArchived(sessionId),
        })
        installModelSelection(agentCtx)
      } catch (error) {
        throw new ManagerSetupError(failureMessage(error), { cause: error })
      }
      return {
        commit: () => {
          const logged = agent.session.ownEvents().toReversed().find(event => event.type === 'sandbox/mode')
          if (logged?.data.mode !== 'danger-full-access') setSandboxMode(agent.session, 'danger-full-access')
        },
      }
    }

    const workspacePath = this.workspaceMainDirectory(input.workspace)
    if (!input.persisted && workspacePath === undefined) {
      throw new ManagerSetupError(`Workspace '${targetWorkspaceId}' has no configured directory`)
    }
    let handle: AgentHandle
    try {
      handle = input.persisted
        ? await this.deps.ctx.agents.resume({
          resumeSessionId: input.sessionId,
          agentOptions: this.deps.defaultAgentOptions(),
          setup,
          signal: this.abort.signal,
        })
        : await this.deps.ctx.agents.create({
          sessionId: input.sessionId,
          meta: {
            // Creation and attach share this exact Workspace main directory.
            cwd: workspacePath!,
            agentPreset: MANAGER_SESSION_PRESET_ID,
          },
          agentOptions: this.deps.defaultAgentOptions(),
          setup,
          signal: this.abort.signal,
        })
    } catch (error) {
      installedPolicy?.dispose()
      throw error
    }
    if (installedPolicy === undefined) {
      await handle.dispose()
      throw new ManagerSetupError('the manager tool policy was not installed')
    }
    try {
      const skills = mountMemberSkillProvider(handle.agent.ctx, this.deps.ctx.agentPresets, {
        skillsDirectory: join(this.deps.managerPrivateRoot, 'skills'),
        bundledSkillsDirectory: this.deps.managerBundledSkillsRoot,
        initialSelection: undefined,
      })
      return { workspaceId: targetWorkspaceId, handle, policy: installedPolicy, skills }
    } catch (error) {
      try {
        await handle.dispose()
        installedPolicy.dispose()
      } catch {
        // Leave the denying guard installed while the unpublished handle is
        // still live.
      }
      throw error
    }
  }

  private workspaceMainDirectory(workspace: Workspace): string | undefined {
    return this.deps.ctx.workspaceRegistry.environments.get(workspace.defaultEnvironmentId)?.resources[0]?.path
  }

  private async isWorkspaceAvailable(workspace: Workspace): Promise<boolean> {
    const main = this.deps.ctx.workspaceRegistry.environments.get(workspace.defaultEnvironmentId)?.resources[0]
    if (main === undefined) return false
    return (await this.deps.ctx.workspaceRegistry.environments.unavailable([main])).length === 0
  }

  private async workspaceForTarget(workspaceId: WorkspaceId): Promise<Workspace | undefined> {
    const workspace = this.deps.ctx.workspaceRegistry.get(workspaceId)
    if (workspace === undefined) return undefined
    return await this.isWorkspaceAvailable(workspace) ? workspace : undefined
  }

  private async workspaceForDefaultCreation(): Promise<Workspace | undefined> {
    let preferred: ManagerWorkspaceValue | undefined
    try {
      preferred = await this.deps.initializeDefaultWorkspace(this.abort.signal)
    } catch (error) {
      throw new Error(`default Workspace initialization failed: ${failureMessage(error)}`, { cause: error })
    }
    const candidates: Array<{ readonly workspaceId: WorkspaceId }> = [
      ...(preferred === undefined ? [] : [{ workspaceId: preferred.workspaceId }]),
      ...this.deps.ctx.workspaceRegistry.list().map(workspace => ({ workspaceId: workspace.id })),
    ]
    const seen = new Set<WorkspaceId>()
    for (const candidate of candidates) {
      if (seen.has(candidate.workspaceId)) continue
      seen.add(candidate.workspaceId)
      const workspace = this.deps.ctx.workspaceRegistry.get(candidate.workspaceId)
      if (workspace === undefined) continue
      if (!await this.isWorkspaceAvailable(workspace)) continue
      return workspace
    }
    return undefined
  }

  /** A resumed Session belongs only to the Workspace its pointer names, and only while that main directory is still its stored cwd. */
  private async workspaceForExisting(
    pointer: ManagerSessionPointer,
    inspection: StoredSessionInspection,
  ): Promise<Workspace | undefined> {
    const cwd = inspection.header.cwd
    if (cwd === undefined) return undefined
    const recorded = this.deps.ctx.workspaceRegistry.get(pointer.workspaceId)
    return recorded !== undefined && this.workspaceMainDirectory(recorded) === cwd && await this.isWorkspaceAvailable(recorded) ? recorded : undefined
  }

  private async anyUsableWorkspace(): Promise<boolean> {
    for (const workspace of this.deps.ctx.workspaceRegistry.list()) {
      if (await this.isWorkspaceAvailable(workspace)) return true
    }
    return false
  }

  private publish(workspaceId: WorkspaceId, installed: ManagerGeneration): ManagerGeneration | undefined {
    const previous = this.current.get(workspaceId)
    // The old Agent for this Workspace loses authorization here, before its handle stops.
    this.current.set(workspaceId, installed)
    this.workspaceByAgent.set(installed.handle.agent, workspaceId)
    return previous
  }

  /** Release a candidate that never became current; archive only an unpublished fresh Session. */
  private async rollbackCandidate(installed: ManagerGeneration, detail: string): Promise<void> {
    const sessionId = installed.handle.agent.id
    await this.disposeCandidate(installed)
    if (this.isArchived(sessionId)) return
    try {
      await this.deps.ctx.workspaceRegistry.archiveSession(sessionId, { stopActivity: true })
    } catch (error) {
      this.warn(`${detail}; the unpublished candidate was not archived: ${failureMessage(error)}`)
    }
  }

  /** Hide a failed never-published creation when its Session log actually landed. */
  private async archiveFailedFreshSession(sessionId: SessionId): Promise<void> {
    if (this.isArchived(sessionId)) return
    try {
      const stored = await this.deps.reader.read(sessionId)
      if (!stored.ok && stored.failure.kind === 'missing') return
      await this.deps.ctx.workspaceRegistry.archiveSession(sessionId, { stopActivity: true })
    } catch (error) {
      this.warn(`failed manager Session creation could not be archived: ${failureMessage(error)}`)
    }
  }

  private disposeCandidate(installed: ManagerGeneration): Promise<void> {
    return this.stopGeneration(installed, 'candidate manager Session disposal failed')
  }

  private disposeRetired(previous: ManagerGeneration | undefined): Promise<void> {
    return previous === undefined
      ? Promise.resolve()
      : this.stopGeneration(previous, 'retired manager Session disposal failed after the successor was current')
  }

  private async stopGeneration(generation: ManagerGeneration, warning: string): Promise<void> {
    try {
      // A handle that fails to stop still needs its guard to deny execution.
      await generation.handle.dispose()
      generation.policy.dispose()
      generation.skills?.dispose()
    } catch (error) {
      this.warn(`${warning}: ${failureMessage(error)}`)
    }
  }

  /** Archive the replaced Session without deleting its log or rolling back the published successor. */
  private async archiveRetired(previous: ManagerGeneration | undefined): Promise<void> {
    if (previous === undefined) return
    const sessionId = previous.handle.agent.id
    if (this.isArchived(sessionId)) return
    try {
      await this.deps.ctx.workspaceRegistry.archiveSession(sessionId, { stopActivity: true })
    } catch (error) {
      this.warn(`retired manager Session archival failed after the successor was current: ${failureMessage(error)}`)
    }
  }

  private memoryRootFor(workspaceId: WorkspaceId): string {
    return this.deps.managerMemoryRoot?.(workspaceId)
      ?? workspaceManagerMemoryDirectory(dirname(this.deps.managerPrivateRoot), workspaceId)
  }

  private provisionWorkspaceAssets(workspaceId: WorkspaceId): Promise<void> {
    const run = async (): Promise<void> => {
      let migrateFromLegacy = false
      if (!this.legacyMigrationClaimed) {
        try {
          const legacyWorkspaceId = this.deps.store.legacyPointerWorkspaceId?.()
          migrateFromLegacy = legacyWorkspaceId === workspaceId
            || (legacyWorkspaceId === undefined && this.deps.store.list().length === 0)
        } catch {
          // Pointer errors are surfaced through pointer reads; skip opportunistic legacy file migration.
        }
      }
      await initializeWorkspaceManagerAssets(this.memoryRootFor(workspaceId), {
        sharedRoot: this.deps.managerPrivateRoot,
        migrateFromLegacy,
      })
      if (migrateFromLegacy) this.legacyMigrationClaimed = true
    }
    if (this.legacyMigrationClaimed) return run()
    // Serialize the first legacy-migration check across Workspaces so concurrent opens cannot race on shared legacy files.
    const next = this.legacyMigration.then(run, run)
    this.legacyMigration = next.then(() => undefined, () => undefined)
    return next
  }

  /** A default title is cosmetic: an explicit user rename wins, while a titled Workspace clarifies which manager this Session is. */
  private nameSession(agent: Agent, workspace: Workspace): void {
    const sessionTitle = this.deps.ctx.get('sessionTitle')
    if (sessionTitle === undefined) return
    const workspaceTitle = workspace.title?.trim()
    const targetTitle = workspaceTitle !== undefined && workspaceTitle !== ''
      ? `${MANAGER_SESSION_TITLE} · ${workspaceTitle}`
      : MANAGER_SESSION_TITLE
    try {
      const existing = sessionTitle.get(agent.session)?.title
      if (existing !== undefined && existing !== MANAGER_SESSION_TITLE) return
      if (existing === targetTitle) return
      sessionTitle.rename(agent.session, targetTitle)
    } catch {
      // The composition may carry no session-title service, or the rename races its disposal.
    }
  }

  private readPointer(workspaceId: WorkspaceId): PointerRead {
    try {
      return { ok: true, pointer: this.deps.store.read(workspaceId) }
    } catch (error) {
      return { ok: false, result: this.unavailable('pointer-read', failureMessage(error)) }
    }
  }

  private listPointers(): PointerListRead {
    try {
      return { ok: true, pointers: this.deps.store.list() }
    } catch (error) {
      return { ok: false, result: this.unavailable('pointer-read', failureMessage(error)) }
    }
  }

  private compositionIsManager(agent: Agent): boolean {
    try {
      return this.deps.ctx.agentPresets.composedPreset(agent.ctx) === MANAGER_SESSION_PRESET_ID
    } catch {
      return false
    }
  }

  private liveOutsideManager(workspaceId: WorkspaceId, sessionId: SessionId): boolean {
    const live = this.deps.ctx.agents.get(sessionId)
    return live !== undefined && live !== this.current.get(workspaceId)?.handle.agent
  }

  private isArchived(sessionId: SessionId): boolean {
    return this.deps.ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)
  }

  private readFailure(failure: StoredSessionFailure): AgentTeamManagerSessionResult {
    const diagnosticClass: AgentTeamManagerDiagnosticClass = failure.kind === 'refused'
      ? 'session-refused'
      : 'session-unreadable'
    return this.unavailable(
      diagnosticClass,
      failure.kind === 'refused' ? failure.detail : `${failure.kind}: ${failure.detail}`,
      failure.sessionId,
      failure.location,
    )
  }

  private activationFailure(
    fallback: AgentTeamManagerDiagnosticClass,
    error: unknown,
    sessionId: SessionId,
  ): AgentTeamManagerSessionResult {
    const stored = sessionFailureOf(error, sessionId)
    if (stored !== undefined) return this.readFailure(stored)
    const detail = failureMessage(error)
    if (error instanceof ManagerSetupError) {
      const wrapped = error.cause ?? error
      const inner = sessionFailureOf(wrapped, sessionId)
      if (inner !== undefined) return this.readFailure(inner)
      if (detail.includes('Workspace') || detail.includes('workspace')) {
        return this.unavailable('workspace-unavailable', detail, sessionId)
      }
      return this.unavailable('preset-composition', detail, sessionId)
    }
    if (fallback === 'session-attach' || (detail.includes('workspace') && detail.includes('attach'))) {
      return this.unavailable('session-attach', detail, sessionId)
    }
    return this.unavailable(fallback, detail, sessionId)
  }

  private ready(input: ManagerSessionPointer): AgentTeamManagerSessionResult {
    return Object.freeze({ status: 'ready', sessionId: input.sessionId, workspaceId: input.workspaceId })
  }

  private unavailable(
    diagnosticClass: AgentTeamManagerDiagnosticClass,
    detail: string,
    sessionId?: SessionId,
    location?: AgentTeamManagerDiagnostic['location'],
  ): AgentTeamManagerSessionResult {
    return Object.freeze({
      status: 'unavailable',
      diagnostic: Object.freeze({
        class: diagnosticClass,
        detail,
        ...(sessionId === undefined ? {} : { sessionId }),
        ...(location === undefined ? {} : { location }),
        occurredAt: new Date().toISOString(),
      }),
    })
  }

  private warn(message: string): void {
    this.deps.ctx.logger.warn(`agent-team manager: ${message}`)
  }
}

class ManagerSetupError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ManagerSetupError'
  }
}
